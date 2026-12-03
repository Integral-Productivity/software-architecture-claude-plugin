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
| Accepted/Amended → Superseded | A new ADR whose status says `Supersedes ADR-NNN`; the old status says `Superseded by ADR-MMM` with the date. `adr new -s NNN <title>` does both. |
| Accepted/Amended → Deprecated | Reason and date; name any fitness function to remove. |
| Any → Reclassified | The new home (path or link) and date. Keep the number; never renumber. |

## Relations between ADRs: written forms

Write each relation as one sentence in the `## Status` section, under the
state line. Name the other ADR by a link or by its full ID (`ADR-0010`,
`SAE-002`; any prefix works). `fitness/adr-lifecycle.mjs` reads these forms
and checks both ends. For a partial supersession, the newer ADR must say
"Supersedes part of" the older one: a mention or a link elsewhere is not
enough. `Supersedes:` with a colon reads the same as `Supersedes`.

| Relation | Newer ADR says | Older ADR says | Older ADR's state |
|---|---|---|---|
| Full supersession | `Supersedes [SAE-002](SAE-002-x.md).` | `Superseded YYYY-MM-DD by [SAE-009](SAE-009-y.md).` (the state line) | Superseded |
| Partial supersession | `Supersedes part of [SAE-015](SAE-015-x.md): <the part>.` | `Partially superseded YYYY-MM-DD by [SAE-016](SAE-016-y.md): <the part>. The rest is unchanged.` | Unchanged (Accepted or Amended) |
| Extension | `Extends [SAE-002](SAE-002-x.md).` | `Extended by [SAE-010](SAE-010-y.md).` (optional) | Unchanged |
| None | `Supersedes nothing.` | — | Unchanged |

Rules:

- Keep the state line first. A "Partially superseded" line is a relation,
  not a state: an ADR whose first Status line is "Partially superseded" has
  no recognised status. The check adds a hint for it, and for "Extended"
  written the same way.
- Name the part precisely ("Decision part 2", "the client overlay clause").
  The part that is replaced no longer binds; the rest of the older ADR does.
- Use partial supersession when a newer ADR replaces or narrows one clause.
  Use extension when a newer ADR adds scope the older ADR did not cover and
  changes none of it. Use an amendment (`### Amendment YYYY-MM-DD`) when the
  ADR's own owner adds to it in place.
- A Proposed ADR may write "When accepted, this ADR supersedes part of
  …". The older ADR gets its "Partially superseded" line on acceptance.
- If partial supersessions leave little of the older ADR in force,
  supersede it in full instead.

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
