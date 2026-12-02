// The plugin teaches agents the radar's ring names, so its shipped text must
// use the current ones: Adopt, Trial, Assess, Caution. Thoughtworks renamed
// the outermost ring from Hold to Caution (Technology Radar Vol. 34). A stray
// "Hold" ring in a skill, command, agent or hook teaches the retired name
// again in every session that loads the plugin.
//
// The check matches the capital ring name only in ring contexts: a heading,
// a bold label, a quoted value, "Hold ring", "at Hold", or next to another
// ring name. The English verb ("hold") and "on hold" never match. A line may
// name the old ring on purpose when it marks it as history on the same line:
// "Hold, now Caution", "formerly Hold" or "retired name".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT, hookFiles, markdownFiles } from './lib/repo.mjs';

const OTHER_RING = '(?:Adopt|Trial|Assess|Caution)';
const JOINER = String.raw`\s*(?:,\s*and|,|/|↔|→|->|and|or|\|)\s*`;

const RING_NAME_PATTERNS = [
  /^\s*#{1,6}\s+Hold\s*$/,
  /\*\*Hold\*\*/,
  /(['"`])Hold\1/,
  /\bHold[- ](?:ring|row|rows|entry|entries|placement|adoptions?)\b/,
  /\b(?:at|on|to) Hold\b/,
  new RegExp(`\\b${OTHER_RING}${JOINER}Hold\\b`),
  new RegExp(`\\bHold${JOINER}${OTHER_RING}\\b`),
  /\|\s*Hold\s*[|(]/,
];

const HISTORY_MARKERS = [/\bnow Caution\b/, /\bformerly Hold\b/, /\bretired (?:ring )?name\b/i];

export function findRetiredRingNames(content) {
  const hits = [];
  content.split('\n').forEach((text, index) => {
    if (HISTORY_MARKERS.some((m) => m.test(text))) return;
    if (RING_NAME_PATTERNS.some((p) => p.test(text))) hits.push({ line: index + 1, text: text.trim() });
  });
  return hits;
}

/** Every file the plugin ships or steers agents with. Plans, ADRs and tests keep their history. */
function shippedFiles() {
  const skillsDir = join(ROOT, 'skills');
  const skillDocs = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.md')) skillDocs.push(path);
    }
  };
  if (existsSync(skillsDir)) walk(skillsDir);
  const rootDocs = ['README.md', 'CONCEPTS.md', 'STRATEGY.md']
    .map((name) => join(ROOT, name))
    .filter((p) => existsSync(p));
  return [...skillDocs, ...markdownFiles('commands'), ...markdownFiles('agents'), ...hookFiles(), ...rootDocs];
}

test('the ring-name matcher flags the retired name only in ring contexts', () => {
  for (const line of [
    '## Hold',
    '| **Hold** | Proceed with caution |',
    'Ring: <Adopt|Trial|Assess|Hold|Not on radar>',
    '(Adopt / Trial / Assess / Hold)',
    'Flag any Hold-ring dependency',
    'a technology moving to Hold',
    'if ($2 == "Hold") section = $2',
  ]) {
    assert.equal(findRetiredRingNames(line).length, 1, `expected a hit in: ${line}`);
  }
  for (const line of [
    'Hooks hold no state across sessions.',
    'The purchase is on hold.',
    '## Caution',
    'Thoughtworks kept ESB in its outer ring (Hold, now Caution) since 2010.',
    '**Hold** is the retired name of the Caution ring.',
  ]) {
    assert.deepEqual(findRetiredRingNames(line), [], `expected no hit in: ${line}`);
  }
});

test('no shipped skill, command, agent, hook or root doc uses Hold as a ring name', () => {
  const offenders = shippedFiles().flatMap((path) =>
    findRetiredRingNames(readFileSync(path, 'utf8')).map((h) => `${relative(ROOT, path)}:${h.line}: ${h.text}`),
  );
  assert.deepEqual(offenders, [], `retired ring name still in use:\n${offenders.join('\n')}`);
});
