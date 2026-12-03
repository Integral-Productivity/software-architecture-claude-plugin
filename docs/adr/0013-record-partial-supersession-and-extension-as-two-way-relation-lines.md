# 13. Record partial supersession and extension as two-way relation lines

Date: 2026-12-03

## Status

Proposed 2026-12-03

Provenance: [Integral-Productivity/software-architecture-claude-plugin#120](https://github.com/Integral-Productivity/software-architecture-claude-plugin/issues/120),
[Integral-Productivity/software-architecture-claude-plugin#119](https://github.com/Integral-Productivity/software-architecture-claude-plugin/issues/119)

Extends: [ADR-0009](0009-bind-adr-rule-severity-to-lifecycle-state-and-require-provenance.md)
(adds relation checks to the lifecycle fitness function it decided).

Constrained by: [ADR-0006](0006-scope-adrs-to-architecture-and-load-higher-levels-in-panarchical-order.md)
(ADR lifecycle states).

## Context

The lifecycle states (ADR-0006) cover whole replacement only: an ADR is
Superseded, or it is not. Real ADR sets also replace one clause of a decision,
or add to a decision without replacing any of it. With no written form for
these, authors improvised: one ADR says "Partially superseded … by", its
successor says "Supersedes one clause of", another says "Extended … by" and
its partner says "Extends" with no colon. The lifecycle fitness function
(ADR-0009) could read none of them, so a one-ended relation, or a cycle of
supersessions, passed unseen.

The same function matched a successor by a four-digit number only, so an ADR
set with a prefix (`SAE-002`, `STD-014`) could not pass the supersession check
at all.

The form chosen is a contract: every consumer repository writes its ADRs to it
and runs the check against it in CI. Changing it later means rewriting those
ADRs.

## Decision

Partial supersession and extension are **relations, not lifecycle states**.
An ADR keeps its own state line (Accepted, Amended, …). Each relation is a
dated line in `## Status`, under the state line, recorded at both ends:

| Relation | Newer ADR | Older ADR |
|---|---|---|
| Whole supersession | `Supersedes: X` | state `Superseded <date> by Y` |
| Partial supersession | `Partially supersedes: X` | `Partially superseded <date> by Y` |
| Extension | `Extends: X` | `Extended <date> by Y` |

X and Y are links or full IDs. IDs match by prefix and number value.

`fitness/adr-lifecycle.mjs` checks, at the severity ADR-0009 sets:

1. An Accepted or Amended ADR that says `Supersedes:` X, where X is not
   Superseded.
2. A cycle of `Superseded … by` links, reported on each member.
3. A partial supersession or extension with one end missing, reported on the
   ADR that lacks its line.
4. A relation written as the state line, with a hint.

### Options considered

- **New lifecycle states** ("Partially superseded", "Extended"). Rejected: an
  ADR that is partly replaced still binds for the rest, so the state would
  hide that it is in force, and every tool that reads states would need two
  more.
- **Free prose, checked by the reviewer agent only.** Rejected: the one-ended
  relations this ADR is about are mechanical gaps, and ADR-0009 puts
  mechanical checks in the fitness function.
- **Relation lines, two-way** (chosen). The state stays truthful; the check
  stays mechanical.

## Consequences

- Existing ADRs written in the improvised forms get findings until they are
  rewritten to the standard lines. In this repository, ADR-0002 and ADR-0005
  lacked their "Extended … by" lines and were fixed in the same change.
- A Proposed ADR may name the ADR it will supersede or extend; the other end
  is required only after acceptance. When this ADR is accepted, ADR-0009 needs
  an "Extended <date> by" line.
- A prose sentence that starts with "Supersedes" but names no ADR is not read
  as a relation, so authors can still write ordinary sentences in `## Status`.
- The reviewer agent keeps judgment calls, such as whether a change is really
  partial or a full supersession.

## Revisit triggers

- A consumer needs a relation that is not in the table (for example
  "Deviates from" checked at both ends).
- Findings from rule 3 are mostly false positives in a consumer repository
  for two consecutive audits.
