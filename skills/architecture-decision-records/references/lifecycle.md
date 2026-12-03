# Lifecycle of one ADR

An ADR is immutable in its decision and mutable in its status (Nygard 2011).
Each state below has a dated status line.

## States

| State | Meaning |
|---|---|
| Proposed | Drafted; open for review. Not yet binding. |
| Accepted | The decision holds. Binding at its governance level. |
| Amended | Accepted, with dated additive amendments that keep its direction. |
| Superseded | Replaced by a newer ADR, named on the status line. |
| Deprecated | No longer applies, and nothing replaces it (the thing it governed is gone). |
| Rejected | A Proposed decision that was not taken. Keep it: it records an option weighed. |
| Reclassified | Failed the scope test. The record moved to its proper home; the file stays as a pointer. |

## Transitions

| From → To | Needs |
|---|---|
| Proposed → Accepted | Quality checklist passes; the person with authority at this level accepts; acceptance date. |
| Proposed → Rejected | Reason and date. |
| Accepted → Amended | A dated `### Amendment YYYY-MM-DD` section that adds, and does not reverse, the decision. If it reverses or narrows the decision, supersede instead. |
| Accepted/Amended → Superseded | A new ADR with the line `Supersedes: [ADR-NNN](…)`; the old ADR's state line becomes `Superseded YYYY-MM-DD by [ADR-MMM](…)`. `adr new -s NNN <title>` does both. |
| Accepted/Amended → Deprecated | Reason and date; name any fitness function to remove. |
| Any → Reclassified | The new home (path or link) and date. Keep the number; never renumber. |

## Relations between ADRs

A relation is not a state. The ADR keeps its own state line, and the relation
is a separate line under it in `## Status`, recorded at both ends. Write each
line at the start of a line, with the other ADR as a link or a full ID
(`ADR-0004`, `SAE-016`):

| Relation | On the newer ADR | On the older ADR |
|---|---|---|
| Whole supersession | `Supersedes: [X](…)` | state line `Superseded YYYY-MM-DD by [Y](…)` |
| Partial supersession: one clause or part is replaced, the rest stands | `Partially supersedes: [X](…): <the part>` | `Partially superseded YYYY-MM-DD by [Y](…): <the part>` |
| Extension: adds to the decision without replacing any of it | `Extends: [X](…)` | `Extended YYYY-MM-DD by [Y](…)` |

`fitness/adr-lifecycle.mjs` reads these lines:

- An ADR that is Accepted or Amended and says `Supersedes:` X fails if X is not
  Superseded. A Proposed ADR may name the ADR it will supersede on acceptance.
- A partial supersession or an extension must be recorded at both ends. The
  finding goes on the ADR that lacks its line. The newer ADR's line is checked
  once it is Accepted; the older ADR's line is always checked.
- A chain of `Superseded … by` links that returns to its start is a cycle, and
  each member is reported.
- `Partially superseded` or `Extended` written as the first status line gets a
  hint: write the state first.

IDs match by full ID, number by value: `SAE-2` is `SAE-002`, and `SAE-002` is
never `ADR-0002`. A prose line such as "Supersedes nothing." or "Supersedes one
clause of" is not a relation line, because no ID or link follows the keyword.

## On every transition

1. Update both ends of each link.
2. Review the revisit triggers. A trigger that fired is the usual reason to
   supersede.
3. Find fitness functions and code comments that cite the ADR
   (`grep -r "ADR-NNN"`), and update or remove them.
4. If the ADR is cited as `Constrained by:` in a lower-level repository,
   tell the user which repositories are affected.

## Revisit triggers keep an ADR alive

A trigger is specific and measurable: "if p95 latency exceeds 300 ms for a
week, evaluate a read replica". Check triggers in the portfolio audit. An
Accepted ADR with no trigger is a lifecycle defect.
