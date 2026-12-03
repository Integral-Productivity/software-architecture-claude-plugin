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
// ADRs are matched by full ID (issue #119): a filename "SAE-002-x.md" is
// SAE-002, "0002-x.md" is ADR-0002, and a reference is a link to a file in the
// directory or an ID token such as SAE-002 or ADR-0002. Numbers compare by
// value, so SAE-2 and SAE-002 are one ADR; a prefix never matches another.
//
// Relation lines (issue #120) sit in the Status section under the state line,
// each at the start of a line, and must be recorded at both ends:
//   Supersedes: X                   <-> X is "Superseded <date> by" this ADR
//   Partially supersedes: X         <-> X has "Partially superseded <date> by" it
//   Extends: X                      <-> X has "Extended <date> by" it
// Partial supersession and extension are relations, not lifecycle states: the
// ADR keeps its own state line. A supersession cycle is reported on each member.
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

// --- IDs and references (#119) -------------------------------------------

const ID_TOKEN = /\b([A-Z][A-Za-z]*)-(\d+)\b/g;
const keyOf = (prefix, num) => `${(prefix || '').toUpperCase() === 'ADR' ? '' : (prefix || '').toUpperCase()}|${Number(num)}`;

function fileKey(f) {
  const m = f.match(/^(?:([A-Za-z]+)-)?(\d+)(?=[-.])/);
  return m ? keyOf(m[1], m[2]) : null;
}

// Every ADR in the directory that `text` refers to, in order of first mention.
function refsIn(text, index) {
  const hits = [];
  const linkRe = /\]\(\s*(?:\.\/)?([^)\s#]+?\.md)(?:#[^)]*)?\s*\)/g;
  for (const m of text.matchAll(linkRe)) {
    const f = basename(m[1]);
    if (index.files.has(f)) hits.push([m.index, f]);
  }
  for (const m of text.matchAll(ID_TOKEN)) {
    const f = index.byKey.get(keyOf(m[1], m[2]));
    if (f) hits.push([m.index, f]);
  }
  return [...new Set(hits.sort((a, b) => a[0] - b[0]).map(([, f]) => f))];
}

// --- Relation lines (#120) -----------------------------------------------

const REF_AHEAD = String.raw`(?=\[|[A-Z][A-Za-z]*-\d|\d+-[\w-]*\.md)`;
const RELATIONS = {
  supersedes: new RegExp(String.raw`^(?:[-*]\s+)?Supersedes:?\s+${REF_AHEAD}(.*)$`, 'i'),
  partiallySupersedes: new RegExp(String.raw`^(?:[-*]\s+)?Partially supersedes:?\s+${REF_AHEAD}(.*)$`, 'i'),
  extends: new RegExp(String.raw`^(?:[-*]\s+)?Extends:?\s+${REF_AHEAD}(.*)$`, 'i'),
  partiallySupersededBy: /^(?:[-*]\s+)?Partially superseded\b.*?\bby\b(.*)$/i,
  extendedBy: /^(?:[-*]\s+)?Extended\b.*?\bby\b(.*)$/i,
};

function parseRelations(statusBody, self, index) {
  const rel = Object.fromEntries(Object.keys(RELATIONS).map((k) => [k, []]));
  for (const raw of (statusBody || '').split('\n')) {
    const line = raw.trim();
    for (const [k, re] of Object.entries(RELATIONS)) {
      const m = line.match(re);
      if (m) rel[k].push(...refsIn(m[1], index).filter((f) => f !== self));
    }
  }
  return rel;
}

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
  const adrs = new Map();
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');
    const headerDate = (text.match(/^Date:\s*(\d{4}-\d{2}-\d{2})/m) || [])[1] || null;
    const status = parseStatus(text);
    adrs.set(f, { text, headerDate, status, severity: severityFor(status, headerDate, opts) });
  }
  const index = { files: new Set(adrs.keys()), byKey: new Map() };
  for (const f of adrs.keys()) {
    const k = fileKey(f);
    if (k && !index.byKey.has(k)) index.byKey.set(k, f);
  }
  for (const [f, a] of adrs) {
    a.refs = refsIn(a.text, index);
    a.rel = parseRelations(a.status.body, f, index);
    if (a.status.state === 'Superseded') {
      const byPart = (a.status.line.match(/\bby\b(.*)$/i) || [])[1];
      a.successor = (byPart ? refsIn(byPart, index) : []).find((x) => x !== f)
        || refsIn(a.status.body, index).find((x) => x !== f) || null;
    }
  }

  const findings = [];
  // `other` lets single-file mode show a finding about another ADR on the named file.
  const add = (file, level, msg, other = null) => findings.push({ file, level, msg, other });
  const live = (a) => a.status.state === 'Accepted' || a.status.state === 'Amended';

  for (const [f, a] of adrs) {
    const { level, note } = a.severity;
    const at = (msg) => add(f, level, `${msg}${note}`);
    if (!a.status.state) at('no recognised status (Proposed, Accepted, Amended, Superseded, Deprecated, Rejected, Reclassified) under "## Status"');
    else if (!a.status.date) at('status has no date (write e.g. "Accepted 2026-11-13")');
    const prov = provenanceFinding(a.text);
    if (prov) at(prov);
    for (const name of ['Context', 'Decision', 'Consequences']) {
      if (section(a.text, name) === null) at(`missing "## ${name}" section`);
    }
    if ((a.status.state === 'Accepted' || a.status.state === 'Amended') && section(a.text, 'Revisit[^\\n]*') === null) {
      at('missing "## Revisit triggers" section');
    }
    const misplaced = a.status.line.match(/^(Partially superseded|Extended)\b/i);
    if (misplaced) {
      at(`"${misplaced[1]}" is a relation line under the state line, not a state; write the state first (e.g. "Accepted 2026-10-01") and the relation on the next line`);
    }
    if (a.status.state === 'Superseded') {
      const succ = a.successor;
      if (!succ) {
        at('Superseded but names no successor ADR that exists in this directory');
      } else {
        const s = adrs.get(succ);
        if (!s.refs.includes(f)) {
          add(f, s.severity.level, `successor ${succ} does not link back to this ADR${s.severity.note}`,
            { file: succ, msg: `does not link back to ${f}, which names this ADR as its successor${s.severity.note}` });
        }
      }
    }
    // An ADR that is in force says it supersedes X: X must already be Superseded.
    if (live(a)) {
      for (const x of a.rel.supersedes) {
        if (adrs.get(x).status.state !== 'Superseded') {
          at(`says it supersedes ${x}, but that ADR's status is not Superseded`);
        }
      }
    }
    // Both ends of a partial supersession or an extension (#120).
    const pairs = [
      ['partiallySupersedes', 'partiallySupersededBy', 'Partially supersedes:', 'Partially superseded <date> by', 'partially supersedes'],
      ['extends', 'extendedBy', 'Extends:', 'Extended <date> by', 'extends'],
    ];
    for (const [fwd, back, fwdForm, backForm, verb] of pairs) {
      if (live(a)) {
        for (const x of a.rel[fwd]) {
          const t = adrs.get(x);
          if (!t.rel[back].includes(f)) {
            add(x, t.severity.level, `no "${backForm} ${f}" line, but ${f} says it ${verb} this ADR${t.severity.note}`,
              { file: f, msg: `${x} has no "${backForm} ${f}" line to match this ADR's "${fwdForm}" line${t.severity.note}` });
          }
        }
      }
      for (const x of a.rel[back]) {
        const t = adrs.get(x);
        if (!t.rel[fwd].includes(f)) {
          add(x, t.severity.level, `no "${fwdForm} ${f}" line, but ${f} says this ADR ${verb} it${t.severity.note}`,
            { file: f, msg: `${x} has no "${fwdForm} ${f}" line to match this ADR's "${backForm}" line${t.severity.note}` });
        }
      }
    }
  }

  // Supersession cycles: follow Superseded -> successor from each ADR.
  for (const [f, a] of adrs) {
    const path = [f];
    let cur = a.successor;
    while (cur && !path.includes(cur)) {
      path.push(cur);
      cur = adrs.get(cur).successor;
    }
    if (cur === f) {
      const { level, note } = a.severity;
      add(f, level, `supersession cycle: ${[...path, f].join(' -> ')}${note}`);
    }
  }

  let shown = findings;
  if (target) {
    // One file: its own findings, plus findings on another ADR that this file's lines caused.
    shown = findings.flatMap((x) => {
      if (x.file === target) return [x];
      if (x.other && x.other.file === target) return [{ file: target, level: x.level, msg: x.other.msg }];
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
