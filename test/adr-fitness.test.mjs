// Lifecycle-bound ADR fitness function (ADR-0009).
//
// Each test names the scenario it covers in docs/scenarios/adr-fitness.feature.
// Every test writes throwaway ADRs into its own temp directory and runs
// fitness/adr-lifecycle.mjs with a fixed --today, so no test depends on the clock.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib/repo.mjs';

const SCRIPT = join(ROOT, 'fitness', 'adr-lifecycle.mjs');
const GOOD_PROVENANCE = 'Provenance: Integral-Productivity/example#12';

function adr({ status, provenance = '', revisit = true, extra = '' }) {
  return [
    '# 1. Example decision',
    '',
    'Date: 2026-05-27',
    '',
    '## Status',
    '',
    status,
    '',
    provenance,
    extra,
    '',
    '## Context',
    '',
    'Why.',
    '',
    '## Decision',
    '',
    'What.',
    '',
    '## Consequences',
    '',
    'So what.',
    revisit ? '\n## Revisit triggers\n\n- When X.\n' : '',
  ].join('\n');
}

function run(files, args = []) {
  const dir = mkdtempSync(join(tmpdir(), 'adr-fitness-'));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  const res = spawnSync(process.execPath, [SCRIPT, '--adr-dir', dir, '--curing-days', '30', ...args], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: '' },
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

test('Scenario: A Proposed ADR reports its findings as info', () => {
  const r = run({ '0001-x.md': adr({ status: 'Proposed 2026-11-01' }) }, ['--today', '2026-12-31']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^INFO .*0001-x\.md: .*[Pp]rovenance/m);
  assert.doesNotMatch(r.out, /^(WARN|FAIL) /m);
});

test('Scenario: A newly Accepted ADR warns during the curing period', () => {
  const r = run({ '0001-x.md': adr({ status: 'Accepted 2026-11-20' }) }, ['--today', '2026-12-01']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^WARN .*0001-x\.md: .*[Pp]rovenance/m);
  assert.match(r.out, /19 days? (left|remain)/);
});

test('Scenario: An Accepted ADR fails once the curing period has elapsed', () => {
  const r = run({ '0001-x.md': adr({ status: 'Accepted 2026-10-01' }) }, ['--today', '2026-11-13']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*0001-x\.md: .*[Pp]rovenance/m);
});

test('Scenario: Existing ADRs are not failed on the day the rule is adopted', () => {
  const r = run(
    { '0001-x.md': adr({ status: 'Accepted 2026-05-27' }) },
    ['--today', '2026-11-20', '--since', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^WARN .*0001-x\.md/m);
});

test('An Accepted status with no date uses the Date line, and reports the missing status date', () => {
  const r = run({ '0001-x.md': adr({ status: 'Accepted', provenance: GOOD_PROVENANCE }) }, ['--today', '2026-11-13']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*0001-x\.md: .*status has no date/m);
});

test('Scenario: A finished ADR stays at info', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Superseded 2026-11-01 by [ADR-0002](0002-y.md)' }),
      '0002-y.md': adr({ status: 'Proposed 2026-11-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes [ADR-0001](0001-x.md).' }),
    },
    ['--today', '2026-12-31'],
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^INFO .*0001-x\.md: .*[Pp]rovenance/m);
});

test('Scenario: A complete Accepted ADR has no findings', () => {
  const r = run({ '0001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }) }, ['--today', '2026-11-13']);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /^(INFO|WARN|FAIL) /m);
});

test('Scenario: Provenance must name a tracked work item by ID', () => {
  const r = run(
    { '0001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: 'Provenance: a chat thread with Kraig' }) },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /names no GitHub issue, Productboard entity or GlassFrog project/);
});

for (const [label, line] of [
  ['GitHub issue URL', 'Provenance: https://github.com/Integral-Productivity/example/issues/12'],
  ['Productboard URL', 'Provenance: https://integralproductivity.productboard.com/detail/MTpQbUVudGl0eTo2NzE2NDk5NC0yMDQx'],
  ['Productboard entity ID', 'Provenance: Productboard feature MTpQbUVudGl0eTo2NzE2NDk5NC0yMDQxLTQ2NTU='],
  ['GlassFrog project', 'Provenance: GlassFrog project 12345678'],
]) {
  test(`Provenance accepts a ${label}`, () => {
    const r = run({ '0001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: line }) }, ['--today', '2026-11-13']);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /[Pp]rovenance/);
  });
}

test('Scenario: A Superseded ADR must link to a successor that links back', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Superseded 2026-10-01 by [ADR-0002](0002-y.md)', provenance: GOOD_PROVENANCE }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*0001-x\.md: .*0002-y\.md does not link back/m);
});

test('Missing Revisit triggers on an Accepted ADR is a finding', () => {
  const r = run(
    { '0001-x.md': adr({ status: 'Accepted 2026-11-10', provenance: GOOD_PROVENANCE, revisit: false }) },
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /^WARN .*0001-x\.md: .*Revisit triggers/m);
});

test('A "Revisit when" heading counts as revisit triggers', () => {
  const body = adr({ status: 'Accepted 2026-11-10', provenance: GOOD_PROVENANCE, revisit: false }) + '\n## Revisit when\n\n- X.\n';
  const r = run({ '0001-x.md': body }, ['--today', '2026-11-13']);
  assert.doesNotMatch(r.out, /Revisit triggers/);
});

test('Index and template files are skipped', () => {
  const r = run({ 'README.md': '# ADRs\n', 'template.md': '# Title\n' }, ['--today', '2026-11-13']);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /^(INFO|WARN|FAIL) /m);
});

test('GitHub Actions annotations are emitted when running in Actions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'adr-fitness-'));
  writeFileSync(join(dir, '0001-x.md'), adr({ status: 'Accepted 2026-10-01' }));
  const res = spawnSync(process.execPath, [SCRIPT, '--adr-dir', dir, '--today', '2026-11-13'], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: 'true' },
  });
  assert.match(res.stdout, /^::error file=.*0001-x\.md::/m);
});

// --- Single-file mode (issue #109, docs/scenarios/adr-ledger.feature) --------
//
// `--file PATH` checks one ADR. It still reads the ADR's directory, so a
// supersession back-link can be resolved, but prints only findings about that
// file. A clean file prints nothing, so a hook can stay silent.

function runFile(files, target, args = []) {
  const dir = mkdtempSync(join(tmpdir(), 'adr-fitness-'));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  const res = spawnSync(process.execPath, [SCRIPT, '--file', join(dir, target), '--curing-days', '30', ...args], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: '' },
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

test('Scenario: The single-file mode reports only the named file', () => {
  const r = runFile(
    {
      '0001-x.md': adr({ status: 'Proposed 2026-11-01' }),
      '0002-y.md': adr({ status: 'Proposed 2026-11-01' }),
    },
    '0002-y.md',
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^INFO .*0002-y\.md: .*[Pp]rovenance/m);
  assert.doesNotMatch(r.out, /0001-x\.md/);
});

test('Scenario: A clean ADR gets no feedback (single-file mode prints nothing)', () => {
  const r = runFile({ '0001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }) }, '0001-x.md', ['--today', '2026-11-13']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out, '');
});

test('Scenario: A broken supersession back-link is reported on the successor', () => {
  const r = runFile(
    {
      '0001-x.md': adr({ status: 'Superseded 2026-10-01 by [ADR-0002](0002-y.md)', provenance: GOOD_PROVENANCE }),
      '0002-y.md': adr({ status: 'Accepted 2026-11-10', provenance: GOOD_PROVENANCE }),
    },
    '0002-y.md',
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /0002-y\.md: .*does not link back to 0001-x\.md/m);
});

test('Single-file mode fails like the directory run when the file is past its curing period', () => {
  const r = runFile({ '0001-x.md': adr({ status: 'Accepted 2026-10-01' }) }, '0001-x.md', ['--today', '2026-11-13']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*0001-x\.md: .*[Pp]rovenance/m);
});

test('Single-file mode on a missing file exits 0 silently', () => {
  const r = runFile({}, '0009-missing.md', ['--today', '2026-11-13']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out, '');
});

// --- Supersession by full ID (issue #119) -------------------------------------

test('Scenario: A prefixed Superseded ADR resolves its successor by full ID', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by [SAE-002](SAE-002-y.md)', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes [SAE-001](SAE-001-x.md).' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /names no successor|does not link back/);
});

test('A prefixed successor named without a link is resolved by its ID', () => {
  const r = run(
    {
      'STD-014-x.md': adr({ status: 'Superseded 2026-10-02 by STD-15', provenance: GOOD_PROVENANCE }),
      'STD-015-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes STD-014.' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /names no successor|does not link back/);
});

test('Scenario: A prefixed successor that does not link back is reported', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by SAE-002', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*SAE-001-x\.md: .*SAE-002-y\.md does not link back/m);
});

test('A Superseded ADR whose successor is missing is still reported', () => {
  const r = run(
    { 'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by SAE-009', provenance: GOOD_PROVENANCE }) },
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /SAE-001-x\.md: .*names no successor/);
});

test('Scenario: An ADR that supersedes an ADR still in force is reported', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes [ADR-0001](0001-x.md).' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*0002-y\.md: .*supersedes 0001-x\.md, which is not marked Superseded/m);
});

test('A Proposed ADR may say it supersedes an ADR that is still in force', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE }),
      '0002-y.md': adr({ status: 'Proposed 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes [ADR-0001](0001-x.md) on acceptance.' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.doesNotMatch(r.out, /not marked Superseded/);
});

test('"Supersedes neither" names no superseded ADR', () => {
  const r = run(
    {
      'SAE-002-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE }),
      'SAE-010-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Extends [SAE-002](SAE-002-x.md). Supersedes neither.' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /not marked Superseded/);
});

test('Scenario: A supersession cycle is reported', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Superseded 2026-10-01 by [ADR-0002](0002-y.md)', provenance: GOOD_PROVENANCE, extra: 'Supersedes [ADR-0002](0002-y.md).' }),
      '0002-y.md': adr({ status: 'Superseded 2026-10-01 by [ADR-0001](0001-x.md)', provenance: GOOD_PROVENANCE, extra: 'Supersedes [ADR-0001](0001-x.md).' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /0001-x\.md: .*supersession cycle: 0001-x\.md -> 0002-y\.md -> 0001-x\.md/);
});

// --- Partial supersession and extension (issue #120) --------------------------

test('Scenario: A two-way partial supersession has no findings', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE, extra: 'Partially superseded 2026-10-01 by\n[ADR-0002](0002-y.md): Decision part 2. The rest is unchanged.' }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes part of [ADR-0001](0001-x.md): Decision part 2.' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /^(INFO|WARN|FAIL) /m);
});

test('Scenario: A partial successor that does not link back is reported', () => {
  const r = run(
    {
      'SAE-015-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE, extra: 'Partially superseded 2026-10-01 by SAE-016: Decision part 2.' }),
      'SAE-016-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*SAE-015-x\.md: .*partial successor SAE-016-y\.md does not link back/m);
});

test('A partial successor that does not exist is reported', () => {
  const r = run(
    { '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE, extra: 'Partially superseded 2026-10-01 by ADR-0009.' }) },
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /0001-x\.md: .*Partially superseded but names no successor ADR/);
});

test('Scenario: A partial supersession the older ADR does not record is reported', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes part of [ADR-0001](0001-x.md): Decision part 2.' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*0002-y\.md: .*supersedes part of 0001-x\.md, which has no "Partially superseded/m);
  assert.doesNotMatch(r.out, /not marked Superseded/);
});

test('Scenario: An extension is not read as supersession', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE, extra: 'Extended by [ADR-0002](0002-y.md).' }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Extends [ADR-0001](0001-x.md). Supersedes nothing.' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /^(INFO|WARN|FAIL) /m);
});

test('A "Partially superseded" line before the state line is not a recognised status', () => {
  const r = run(
    { '0001-x.md': adr({ status: 'Partially superseded 2026-10-01 by ADR-0002.\n\nAccepted 2026-09-01', provenance: GOOD_PROVENANCE }) },
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /no recognised status/);
});

// Gaps found by comparing with the stopped PR #125 (follow-up to #119 and #120).

test('Scenario: "Supersedes:" with a colon is read like "Supersedes"', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes: [SAE-001](SAE-001-x.md)' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /SAE-002-y\.md: .*supersedes SAE-001-x\.md, which is not marked Superseded/);
});

test('A prefixed ID never resolves to a file with another prefix or none', () => {
  const r = run(
    {
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes [ADR-0001](0001-x.md).' }),
      '0001-x.md': adr({ status: 'Superseded 2026-10-01 by SAE-002', provenance: GOOD_PROVENANCE }),
    },
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /0001-x\.md: .*names no successor ADR/);
});

test('Scenario: A partial successor that only mentions the older ADR is reported', () => {
  const r = run(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE, extra: 'Partially superseded 2026-10-01 by [ADR-0002](0002-y.md): Decision part 2.' }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Related to [ADR-0001](0001-x.md).' }),
    },
    ['--today', '2026-11-13'],
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /0001-x\.md: .*partial successor 0002-y\.md has no "Supersedes part of" line naming this ADR/);
});

test('Scenario: A relation written as the first Status line gets a hint', () => {
  for (const word of ['Partially superseded', 'Extended']) {
    const r = run(
      { '0001-x.md': adr({ status: `${word} 2026-10-01 by ADR-0002.\n\nAccepted 2026-09-01`, provenance: GOOD_PROVENANCE }) },
      ['--today', '2026-11-13'],
    );
    assert.match(r.out, new RegExp(`no recognised status.*"${word}" is a relation line: write the state line first`));
  }
});

test('In single-file mode, a partial successor that only mentions the older ADR is told what line it lacks', () => {
  const r = runFile(
    {
      '0001-x.md': adr({ status: 'Accepted 2026-09-01', provenance: GOOD_PROVENANCE, extra: 'Partially superseded 2026-10-01 by [ADR-0002](0002-y.md): Decision part 2.' }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Related to [ADR-0001](0001-x.md).' }),
    },
    '0002-y.md',
    ['--today', '2026-11-13'],
  );
  assert.match(r.out, /0002-y\.md: has no "Supersedes part of" line naming 0001-x\.md/);
  assert.doesNotMatch(r.out, /does not link back/);
});
