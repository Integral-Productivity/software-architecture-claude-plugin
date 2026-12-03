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

// ---------------------------------------------------------------------------
// Issue #119: supersession by full ID, including prefixed IDs.
// Issue #120: partial supersession and extension as two-way relation lines.
// ---------------------------------------------------------------------------

const ON = ['--today', '2026-11-13'];
const SUPERSESSION = /supersed|successor|link back/i; // "supersession cycle" is caught by "supersed"

test('Scenario: A prefixed Superseded ADR resolves its successor by full ID', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by [SAE-002](SAE-002-y.md)', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes: [SAE-001](SAE-001-x.md)' }),
    },
    ON,
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, SUPERSESSION);
});

test('A successor named by ID only, with no link, still resolves', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by SAE-002', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes: SAE-001' }),
    },
    ON,
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, SUPERSESSION);
});

test('Scenario: A prefixed successor that does not link back is reported', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by SAE-002', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE }),
    },
    ON,
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*SAE-001-x\.md: .*SAE-002-y\.md does not link back/m);
  assert.doesNotMatch(r.out, /names no successor/);
});

test('A prefixed ID does not resolve to a numeric file with the same number', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by SAE-002', provenance: GOOD_PROVENANCE }),
      '0002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes: SAE-001' }),
    },
    ON,
  );
  assert.match(r.out, /SAE-001-x\.md: Superseded but names no successor/);
});

test('An ID is matched by number value, so SAE-2 and SAE-002 are one ADR', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by SAE-2', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes: SAE-1' }),
    },
    ON,
  );
  assert.doesNotMatch(r.out, SUPERSESSION);
});

test('Scenario: An accepted ADR says it supersedes an ADR that is not Superseded', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes: [SAE-001](SAE-001-x.md)' }),
    },
    ON,
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^FAIL .*SAE-002-y\.md: says it supersedes SAE-001-x\.md, but that ADR's status is not Superseded/m);
});

test('Scenario: A Proposed ADR may name the ADR it will supersede on acceptance', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Proposed 2026-11-01', provenance: GOOD_PROVENANCE, extra: 'Supersedes: [SAE-001](SAE-001-x.md)' }),
    },
    ON,
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, SUPERSESSION);
});

test('Prose that only mentions supersession is not read as a Supersedes line', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Accepted 2026-10-02', provenance: GOOD_PROVENANCE, extra: 'Supersedes nothing; see SAE-001 for the context.\n\nSupersedes one clause of\n[SAE-001](SAE-001-x.md).' }),
    },
    ON,
  );
  assert.doesNotMatch(r.out, /says it supersedes/);
});

test('Scenario: A supersession cycle is reported', () => {
  const r = run(
    {
      'SAE-001-x.md': adr({ status: 'Superseded 2026-10-02 by [SAE-002](SAE-002-y.md)', provenance: GOOD_PROVENANCE }),
      'SAE-002-y.md': adr({ status: 'Superseded 2026-10-03 by [SAE-001](SAE-001-x.md)', provenance: GOOD_PROVENANCE }),
    },
    ON,
  );
  assert.match(r.out, /SAE-001-x\.md: .*supersession cycle: SAE-001-x\.md -> SAE-002-y\.md -> SAE-001-x\.md/);
});

test('A three-ADR supersession cycle is reported once per member', () => {
  const r = run(
    {
      '0001-a.md': adr({ status: 'Superseded 2026-10-02 by [ADR-0002](0002-b.md)', provenance: GOOD_PROVENANCE }),
      '0002-b.md': adr({ status: 'Superseded 2026-10-03 by [ADR-0003](0003-c.md)', provenance: GOOD_PROVENANCE }),
      '0003-c.md': adr({ status: 'Superseded 2026-10-04 by [ADR-0001](0001-a.md)', provenance: GOOD_PROVENANCE }),
    },
    ON,
  );
  assert.equal((r.out.match(/supersession cycle/g) || []).length, 3, r.out);
});

test('Scenario: A partial supersession written in the standard form is clean, and is not read as full supersession', () => {
  const r = run(
    {
      'SAE-015-x.md': adr({
        status: 'Accepted 2026-10-01',
        provenance: GOOD_PROVENANCE,
        extra: 'Partially superseded 2026-10-01 by [SAE-016](SAE-016-y.md): the file-location clause.',
      }),
      'SAE-016-y.md': adr({
        status: 'Accepted 2026-10-01',
        provenance: GOOD_PROVENANCE,
        extra: 'Partially supersedes: [SAE-015](SAE-015-x.md): the file-location clause.',
      }),
    },
    ON,
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, SUPERSESSION);
  assert.doesNotMatch(r.out, /partial|names no successor|no recognised status/i);
});

test('Scenario: A partial supersession with only one end recorded is reported', () => {
  const r = run(
    {
      'SAE-015-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
      'SAE-016-y.md': adr({
        status: 'Accepted 2026-10-01',
        provenance: GOOD_PROVENANCE,
        extra: 'Partially supersedes: [SAE-015](SAE-015-x.md): the file-location clause.',
      }),
    },
    ON,
  );
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /SAE-015-x\.md: .*no "Partially superseded <date> by SAE-016-y\.md" line/);
});

test('A partial supersession recorded only on the superseded ADR is reported on the superseder', () => {
  const r = run(
    {
      'SAE-015-x.md': adr({
        status: 'Accepted 2026-10-01',
        provenance: GOOD_PROVENANCE,
        extra: 'Partially superseded 2026-10-01 by [SAE-016](SAE-016-y.md): the file-location clause.',
      }),
      'SAE-016-y.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
    },
    ON,
  );
  assert.match(r.out, /SAE-016-y\.md: .*no "Partially supersedes: SAE-015-x\.md" line/);
});

test('Scenario: An extension written in the standard form is clean', () => {
  const r = run(
    {
      'SAE-019-x.md': adr({
        status: 'Accepted 2026-10-01',
        provenance: GOOD_PROVENANCE,
        extra: 'Extended 2026-10-28 by [SAE-025](SAE-025-y.md).',
      }),
      'SAE-025-y.md': adr({ status: 'Accepted 2026-10-28', provenance: GOOD_PROVENANCE, extra: 'Extends: [SAE-019](SAE-019-x.md).' }),
    },
    ON,
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /extend/i);
});

test('Scenario: An extension recorded only on the extended ADR is reported', () => {
  const r = run(
    {
      'SAE-019-x.md': adr({
        status: 'Accepted 2026-10-01',
        provenance: GOOD_PROVENANCE,
        extra: 'Extended 2026-10-28 by [SAE-025](SAE-025-y.md).',
      }),
      'SAE-025-y.md': adr({ status: 'Accepted 2026-10-28', provenance: GOOD_PROVENANCE }),
    },
    ON,
  );
  assert.match(r.out, /SAE-025-y\.md: .*no "Extends: SAE-019-x\.md" line/);
});

test('A Proposed ADR may say it extends an ADR that does not yet record it', () => {
  const r = run(
    {
      'SAE-019-x.md': adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }),
      'SAE-025-y.md': adr({ status: 'Proposed 2026-11-01', provenance: GOOD_PROVENANCE, extra: 'Extends: [SAE-019](SAE-019-x.md).' }),
    },
    ON,
  );
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /extend/i);
});

test('Scenario: A partial supersession written as the state line gets a hint', () => {
  const r = run(
    {
      'SAE-015-x.md': adr({ status: 'Partially superseded 2026-10-01 by [SAE-016](SAE-016-y.md)', provenance: GOOD_PROVENANCE }),
    },
    ON,
  );
  assert.match(r.out, /SAE-015-x\.md: .*"Partially superseded" is a relation line under the state line, not a state/);
});

test('In single-file mode, a missing counterpart line on another ADR is shown on the named file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'adr-fitness-'));
  writeFileSync(join(dir, 'SAE-015-x.md'), adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE }));
  writeFileSync(
    join(dir, 'SAE-016-y.md'),
    adr({ status: 'Accepted 2026-10-01', provenance: GOOD_PROVENANCE, extra: 'Partially supersedes: [SAE-015](SAE-015-x.md).' }),
  );
  const res = spawnSync(process.execPath, [SCRIPT, '--file', join(dir, 'SAE-016-y.md'), '--curing-days', '30', ...ON], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: '' },
  });
  assert.match(res.stdout, /SAE-016-y\.md: .*SAE-015-x\.md/);
});
