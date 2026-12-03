#!/usr/bin/env node
// ADR lifecycle fitness function (ADR-0009).
//
// Runs the mechanical ADR checks on every ADR in a directory and reports each
// finding at a severity set by the ADR's lifecycle state:
//   Proposed                                   -> INFO
//   Accepted/Amended, within the curing period  -> WARN
//   Accepted/Amended, after the curing period   -> FAIL (exit 1)
//   Superseded/Deprecated/Rejected/Reclassified -> INFO
// A broken supersession back-link takes the successor's severity.
//
// Judgment checks (scope, feature smell) are not here: they belong to the
// adr-reviewer agent. No dependencies; reads files only; never writes.
//
// Usage: node fitness/adr-lifecycle.mjs [--adr-dir DIR | --file PATH]
//          [--curing-days N] [--since YYYY-MM-DD] [--today YYYY-MM-DD]
//
// --file PATH checks one ADR (issue #109, used by hooks/adr-posttooluse.sh).
// It reads the file's directory so supersession links resolve, prints only
// findings about that file, and prints nothing at all when it is clean.
// Env:   ADR_FITNESS_CURING_DAYS, ADR_FITNESS_SINCE (flags win).

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

const DAY = 86_400_000;
const SKIP = new Set(['readme.md', 'index.md', 'template.md', '0000-template.md', 'toc.md']);
const LEVEL_RANK = { INFO: 0, WARN: 1, FAIL: 2 };

function parseArgs(argv) {
  const opts = {
    adrDir: null,
    file: null,
    curingDays: Number(process.env.ADR_FITNESS_CURING_DAYS || 30),
    since: process.env.ADR_FITNESS_SINCE || null,
    today: new Date().toISOString().slice(0, 10),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (k === '--adr-dir') { opts.adrDir = v; i += 1; }
    else if (k === '--file') { opts.file = v; i += 1; }
    else if (k === '--curing-days') { opts.curingDays = Number(v); i += 1; }
    else if (k === '--since') { opts.since = v; i += 1; }
    else if (k === '--today') { opts.today = v; i += 1; }
    else throw new Error(`unknown argument: ${k}`);
  }
  if (opts.file) opts.adrDir = dirname(resolve(opts.file));
  if (!opts.adrDir) {
    opts.adrDir = existsSync('.adr-dir') ? readFileSync('.adr-dir', 'utf8').split('\n')[0].trim() : 'docs/adr';
  }
  if (!Number.isFinite(opts.curingDays) || opts.curingDays < 0) throw new Error('--curing-days must be a number >= 0');
  return opts;
}

const toTime = (d) => Date.parse(`${d}T00:00:00Z`);

function section(text, name) {
  const re = new RegExp(`^##\\s+${name}\\s*$([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'mi');
  const m = text.match(re);
  return m ? m[1] : null;
}

function parseStatus(text) {
  const body = section(text, 'Status');
  if (body === null) return { state: null, date: null, line: '' };
  const line = body.split('\n').map((l) => l.trim()).find((l) => l.length > 0) || '';
  const m = line.match(/^(Proposed|Accepted|Amended|Superseded|Deprecated|Rejected|Reclassified)\b/i);
  const date = (line.match(/\b(\d{4}-\d{2}-\d{2})\b/) || [])[1] || null;
  return { state: m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : null, date, line, body };
}

const ID_PATTERNS = [
  /[\w.-]+\/[\w.-]+#\d+/, // owner/repo#N
  /github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/,
  /productboard\.com\/\S+/i,
  /\bpb:[A-Za-z]+:\S+/,
  /\bMTpQbUVudGl0eT[A-Za-z0-9+/=]+/, // Productboard entity ID
  /glassfrog\.com\/\S*project\S*\d/i,
  /glassfrog\s+project\s*[:#]?\s*(\d{3,}|[\w-]*\d[\w-]*)/i,
];

function provenanceFinding(text) {
  const line = text.split('\n').find((l) => /^\s*Provenance:/i.test(l));
  if (!line) return 'no "Provenance:" line naming a tracked work item (GitHub issue, Productboard entity or GlassFrog project)';
  if (!ID_PATTERNS.some((re) => re.test(line))) {
    return 'Provenance names no GitHub issue, Productboard entity or GlassFrog project by ID';
  }
  return null;
}

function severityFor(status, headerDate, opts) {
  if (status.state === 'Accepted' || status.state === 'Amended') {
    const accepted = status.date || headerDate;
    if (!accepted) return { level: 'FAIL', note: '' };
    let start = toTime(accepted);
    if (opts.since && toTime(opts.since) > start) start = toTime(opts.since);
    const cureEnd = start + opts.curingDays * DAY;
    const today = toTime(opts.today);
    if (today < cureEnd) {
      const left = Math.ceil((cureEnd - today) / DAY);
      return { level: 'WARN', note: ` (${left} day${left === 1 ? '' : 's'} left in the curing period)` };
    }
    return { level: 'FAIL', note: '' };
  }
  return { level: status.state ? 'INFO' : 'WARN', note: '' };
}

// ADR IDs (issue #119). A file `0010-x.md` has the ID ADR-10; a file
// `SAE-002-x.md` has the ID SAE-2. Leading zeros do not count, so `ADR-0010`,
// `ADR-10` and `SAE-002` all resolve. Any upper-case prefix works; none is
// hard-coded.
const FILE_ID = /^(?:([A-Za-z]+)-)?(\d+)-/;
const LINK_REF = /\]\(([^)\s#]+\.md)(?:#[^)]*)?\)/g;
const ID_REF = /\b([A-Z]+)-(\d+)\b/g;

const idKey = (prefix, num) => `${(prefix || 'ADR').toUpperCase()}-${Number(num)}`;

function indexIds(files) {
  const ids = new Map();
  for (const f of files) {
    const m = f.match(FILE_ID);
    if (m) ids.set(idKey(m[1], m[2]), f);
  }
  ids.files = new Set(files);
  return ids;
}

// Every ADR in the set that `text` names, by link or by ID, in order of appearance.
function refs(text, ids) {
  const found = [];
  for (const m of text.matchAll(LINK_REF)) {
    const f = basename(m[1]);
    if (ids.files.has(f)) found.push([m.index, f]);
  }
  for (const m of text.matchAll(ID_REF)) {
    const f = ids.get(idKey(m[1], m[2]));
    if (f) found.push([m.index, f]);
  }
  return found.sort((x, y) => x[0] - y[0]).map(([, f]) => f);
}

const firstRef = (text, self, ids) => refs(text, ids).find((f) => f !== self) || null;
const refersTo = (text, target, ids) => refs(text, ids).includes(target);

// ADRs this one says it supersedes outright: "Supersedes" followed directly by
// an ADR link or ID (an optional colon is allowed), in the Status section. "Supersedes neither" and
// "supersedes one clause of" name no whole ADR, so they do not count.
function supersededBy(text, self, ids) {
  const status = section(text, 'Status') || '';
  const out = new Set();
  for (const m of status.matchAll(/\b[Ss]upersedes:?\s+(\[[^\]]*\]\([^)]*\)|[A-Z]+-\d+)/g)) {
    const f = firstRef(m[1], self, ids);
    if (f) out.add(f);
  }
  return [...out];
}

// Partial supersession (issue #120). The older ADR keeps its state line and
// adds "Partially superseded YYYY-MM-DD by <ADR>: <the part>."; the newer ADR
// says "Supersedes part of <ADR>: <the part>." Both live in the Status section.
const PARTIAL_BY = /\b[Pp]artially superseded\b[^\[A-Za-z]*\bby\s+(\[[^\]]*\]\([^)]*\)|[A-Z]+-\d+)/g;
const PART_OF = /\b[Ss]upersedes part of\s+(\[[^\]]*\]\([^)]*\)|[A-Z]+-\d+)/g;

function relationRefs(text, re, self, ids) {
  const status = section(text, 'Status') || '';
  const out = { found: [], missing: 0 };
  for (const m of status.matchAll(re)) {
    const f = firstRef(m[1], self, ids);
    if (f) out.found.push(f); else out.missing += 1;
  }
  return out;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dir = opts.adrDir;
  const target = opts.file ? basename(opts.file) : null;
  if (target && (!existsSync(opts.file) || SKIP.has(target.toLowerCase()) || !target.endsWith('.md'))) return 0;
  if (!existsSync(dir)) {
    console.log(`No ADR directory at ${dir}; nothing to check.`);
    return 0;
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.md') && !SKIP.has(f.toLowerCase())).sort();
  const ids = indexIds(files);
  const adrs = new Map();
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');
    const headerDate = (text.match(/^Date:\s*(\d{4}-\d{2}-\d{2})/m) || [])[1] || null;
    const status = parseStatus(text);
    adrs.set(f, { text, headerDate, status, severity: severityFor(status, headerDate, opts) });
  }

  const findings = [];
  const add = (file, level, msg, succ = null) => findings.push({ file, level, msg, succ });

  for (const [f, a] of adrs) {
    const { level, note } = a.severity;
    const at = (msg) => add(f, level, `${msg}${note}`);
    if (!a.status.state) {
      const relation = a.status.line.match(/^(Partially superseded|Extended)\b/i);
      const hint = relation ? `; "${relation[1]}" is a relation line: write the state line first` : '';
      at(`no recognised status (Proposed, Accepted, Amended, Superseded, Deprecated, Rejected, Reclassified) under "## Status"${hint}`);
    }
    else if (!a.status.date) at('status has no date (write e.g. "Accepted 2026-11-13")');
    const prov = provenanceFinding(a.text);
    if (prov) at(prov);
    for (const name of ['Context', 'Decision', 'Consequences']) {
      if (section(a.text, name) === null) at(`missing "## ${name}" section`);
    }
    if ((a.status.state === 'Accepted' || a.status.state === 'Amended') && section(a.text, 'Revisit[^\\n]*') === null) {
      at('missing "## Revisit triggers" section');
    }
    if (a.status.state === 'Superseded') {
      const by = a.status.body.slice(a.status.body.search(/Superseded/i));
      const succ = firstRef(by, f, ids);
      if (!succ) {
        at('Superseded but names no successor ADR that exists in this directory');
      } else {
        a.successor = succ;
        const s = adrs.get(succ);
        if (!refersTo(s.text, f, ids)) {
          add(f, s.severity.level, `successor ${succ} does not link back to this ADR${s.severity.note}`, { file: succ, note: s.severity.note });
        }
      }
    }
  }

  // Relation rules across the set (issue #119).
  for (const [f, a] of adrs) {
    const { level, note } = a.severity;
    if (a.status.state === 'Accepted' || a.status.state === 'Amended') {
      for (const old of supersededBy(a.text, f, ids)) {
        if (adrs.get(old).status.state !== 'Superseded') {
          add(f, level, `supersedes ${old}, which is not marked Superseded${note}`);
        }
      }
    }
    const partial = relationRefs(a.text, PARTIAL_BY, f, ids);
    if (partial.missing) add(f, level, `Partially superseded but names no successor ADR that exists in this directory${note}`);
    for (const succ of partial.found) {
      const s = adrs.get(succ);
      if (!refersTo(s.text, f, ids)) {
        add(f, s.severity.level, `partial successor ${succ} does not link back to this ADR${s.severity.note}`, { file: succ, note: s.severity.note });
      } else if (!relationRefs(s.text, PART_OF, succ, ids).found.includes(f)) {
        // A mention is not enough: the successor must say which ADR it partly replaces.
        add(f, s.severity.level, `partial successor ${succ} has no "Supersedes part of" line naming this ADR${s.severity.note}`,
          { file: succ, note: s.severity.note, msg: `has no "Supersedes part of" line naming ${f}, which names this ADR as its partial successor${s.severity.note}` });
      }
    }
    if (a.status.state === 'Accepted' || a.status.state === 'Amended') {
      for (const old of relationRefs(a.text, PART_OF, f, ids).found) {
        if (!relationRefs(adrs.get(old).text, PARTIAL_BY, old, ids).found.includes(f)) {
          add(f, level, `supersedes part of ${old}, which has no "Partially superseded … by" line naming this ADR${note}`);
        }
      }
    }
    if (a.successor) {
      const path = [f];
      let cur = a.successor;
      while (cur && !path.includes(cur)) { path.push(cur); cur = adrs.get(cur).successor; }
      if (cur === f) add(f, level, `supersession cycle: ${[...path, f].join(' -> ')}${note}`);
    }
  }

  let shown = findings;
  if (target) {
    // One file: its own findings, plus a broken back-link seen from the successor's side.
    shown = findings.flatMap((x) => {
      if (x.file === target) return [x];
      if (x.succ && x.succ.file === target) {
        const msg = x.succ.msg || `does not link back to ${x.file}, which names this ADR as its successor${x.succ.note}`;
        return [{ file: target, level: x.level, msg }];
      }
      return [];
    });
  }

  const gha = process.env.GITHUB_ACTIONS === 'true';
  for (const x of shown) {
    const path = relative(process.cwd(), join(dir, x.file)) || x.file;
    if (gha) {
      const kind = { INFO: 'notice', WARN: 'warning', FAIL: 'error' }[x.level];
      console.log(`::${kind} file=${path}::${x.msg}`);
    } else {
      console.log(`${x.level} ${path}: ${x.msg}`);
    }
  }
  const worst = shown.reduce((m, x) => Math.max(m, LEVEL_RANK[x.level]), -1);
  if (target) return worst === LEVEL_RANK.FAIL ? 1 : 0;
  const counts = ['INFO', 'WARN', 'FAIL'].map((l) => `${findings.filter((x) => x.level === l).length} ${l.toLowerCase()}`);
  console.log(`ADR lifecycle fitness: ${adrs.size} ADRs, ${counts.join(', ')} (curing period ${opts.curingDays} days).`);
  return worst === LEVEL_RANK.FAIL ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (err) {
  console.error(`adr-lifecycle: ${err.message}`);
  process.exitCode = 2;
}
