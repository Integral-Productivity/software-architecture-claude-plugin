---
title: Revisit an accepted ADR - Design note
type: design-note
date: 2026-12-02
status: open
---

# Revisit an accepted ADR - Design note

Provenance: [#116](https://github.com/Integral-Productivity/software-architecture-claude-plugin/issues/116).

This is a design note, not an ADR. A draft ADR-0012 was written for this
choice and then reclassified before it was committed: it passes the scope
test's gate 1 (it sets a boundary between two components) but fails gate 2,
because the choice is easy to reverse (one pull request removes a command and
an agent). The architectural part, the command surface organized by lifecycle
job, belongs in a later ADR of its own (issue #116, candidate 3).

## Problem

The plugin helps a user create a decision (`decide`, `adopt`, `trade-off`),
check the form of the ADR set (`adr-audit`, `adr-reviewer`) and check a diff
against it (`review`). It does not help a user test whether one Accepted ADR
still holds:

- No entry point names the job.
- The only premise check is the portfolio row "Fired trigger". It tests only
  the triggers the author wrote in advance.
- The document reviewer checks form, not whether the decision still holds.
- A review that changes nothing leaves no record.

## Chosen design (owner, 2026-12-02)

Revisiting one Accepted ADR is its own job, separate from auditing the set.

1. A `revisit` command takes one ADR.
2. It extracts the premises from Context, Decision and Options as checkable
   claims.
3. It gathers evidence since the acceptance date: newer ADRs here and in
   Context Sources, radar ring changes, fitness results that cite the ADR, and
   git activity in the governed paths.
4. A new read-only challenger agent, in its own context, rates each premise
   Holds, Weakened, Broken or Unknown, with evidence.
5. It re-scores the original options with today's forces.
6. It returns one outcome: Reaffirm, Amend, Supersede or Deprecate. It never
   edits an Accepted Decision.
7. `adr-audit` hands fired triggers and doubted premises to `revisit`.

## Options weighed

| Dimension | A. Revisit job with challenger (chosen) | B. Deep mode in `adr-audit` | C. Guidance only |
|---|---|---|---|
| Findable by a user who wants to challenge an ADR | Yes | Partly | No |
| Keeps form and substance review apart | Yes | No | n/a |
| Independent of the session's framing | Yes | Only with an agent | No |
| Components added | Command, agent, reference | Flag, reference | Reference |

## Open items

- Gherkin scenario in `docs/scenarios/` before the command (BDD first).
- Premises become checkable only when the ADR anatomy has an Assumptions
  section and a `Last reviewed:` line. That is a contract change and an ADR
  candidate (issue #116, candidate 2).
- Run the self-org plugin's design checklist on the new surface when it is
  shared (self-org-claude-plugin#490).
