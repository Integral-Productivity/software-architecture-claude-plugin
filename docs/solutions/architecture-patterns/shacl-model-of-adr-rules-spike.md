---
title: "Spike: a SHACL model of the ADR rules finds no real gap the code rules miss"
date: 2026-12-02
category: architecture-patterns
module: software-architecture plugin / fitness/adr-lifecycle.mjs
problem_type: spike_result
component: tooling
severity: low
applies_when:
  - "Someone proposes an ontology (OWL, SHACL, RDF) to check ADR or radar records"
  - "Adding a relation rule (supersession, constraint, status transition) to adr-lifecycle.mjs"
related_components:
  - fitness_functions
  - hooks
tags:
  - adr
  - shacl
  - ontology
  - fitness-function
  - spike
---

# Spike: a SHACL model of the ADR rules (issue #111)

**Recommendation: drop the ontology toolchain. Keep the rules in code, and adapt
the code with the two gaps below.**

The question was whether a machine-checkable model of the `CONCEPTS.md`
relations finds problems in ADR records that the hand-written rules in
`fitness/adr-lifecycle.mjs` miss. Spike time: about two hours. The spike code
(a Python extractor from ADR markdown to RDF, and a SHACL shapes file run with
pySHACL 0.40) was throwaway and is not in the repository.

## 1. The rules, tagged door or ledger

| Rule in `adr-lifecycle.mjs` | Kind |
|---|---|
| Status is one of the seven lifecycle states | Door (shape) |
| Status has a date | Door (shape) |
| A `Provenance:` line exists and names a work-item ID | Door (shape) |
| Context, Decision and Consequences sections exist | Door (shape) |
| An Accepted or Amended ADR has Revisit triggers | Door (shape, conditional on state) |
| A Superseded ADR names a successor that exists | Ledger (relation) |
| The successor links back | Ledger (relation) |
| Severity follows the lifecycle and the curing period | Neither: a time policy on findings |

Five of seven checks are shape rules. Only two are relations.

## 2. The model

Shapes for every rule above, plus four relation rules the code does not have:

1. An ADR that says it supersedes X, while X is not marked Superseded.
2. No supersession cycle (`supersededBy+` back to itself).
3. A Superseded ADR whose successor is Proposed, Rejected or Deprecated.
4. A supersession that names an ADR ID not in the directory.

## 3. Results

Run on this repository's `docs/adr/` (11 ADRs) and on
software-architecture-excellence `docs/adr/` (30 ADRs, `SAE-` prefix).

- **Shape rules:** the model and the code found the same gaps (missing
  `Provenance:` lines and Revisit triggers on the SAE ADRs). No difference.
- **Relation rules:** the model reported 19 relation findings across both directories. All 19 were
  false positives of the extractor, not record errors. ADR prose says
  "Extended, not superseded", "Supersedes nothing", "Partially superseded" and
  "When accepted, this ADR supersedes one clause of". A line-level extractor
  reads each of these as a full supersession.
- **Cost:** 340 to 400 ms per run against about 40 ms for the code, and two
  Python dependencies (rdflib, pySHACL). The hooks' rules are no dependencies
  and under 1 second; the code fits, the model does not.

The hard part is extraction from prose, not checking. A SHACL engine checks a
graph well, but the graph is only as good as the extractor, and the extractor is
the same regular-expression work the code already does.

## 4. What the spike did surface

Two real gaps, both found by writing the model, not by running it:

1. **Prefixed ADR IDs are never resolved.** `adr-lifecycle.mjs` finds a
   successor only by a four-digit number (`ADR-0010`, `0010-…md`). An ADR set
   with a prefix (`SAE-002`, `STD-014`) cannot pass the supersession check: a
   correct `Superseded … by [SAE-002](SAE-002-y.md)` is reported as "names no
   successor". The model used the full ID, so it did not have this bug.
   Context Sources in `ARCHITECTURE.md` already name each source's prefix.
2. **Partial supersession has no vocabulary.** `CONCEPTS.md` and the
   lifecycle know only whole-ADR supersession. Real records supersede one
   clause, or extend without superseding. Neither the code nor the skill says
   how to write that so a check can read it.

## Recommendation

- **Drop** OWL or SHACL as a runtime for the fitness function or the hooks.
- **Adapt** the code: resolve supersession by full ID with the prefixes from
  Context Sources, and add the cheap relation rules 1 and 2 from section 2
  once gap 1 is fixed.
- **Decide** a written form for partial supersession and extension before
  any rule checks it.

Revisit if ADR metadata moves into structured front matter: then extraction is
trivial, and a shapes language becomes a fair option to compare again.
