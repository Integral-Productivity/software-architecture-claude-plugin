# The ledger check on ADR writes (issue #109).
#
# Hook 10 (adr-pretooluse.sh) is the door: it puts the ADR practice in front of
# the agent before it writes. Hook 11 (adr-posttooluse.sh) is the ledger: after
# the write it runs the adr-lifecycle rules (ADR-0009) on that one file and
# returns the findings to the agent. It warns only; it never blocks.
#
# Scenarios are covered by tests that name them: the single-file mode in
# test/adr-fitness.test.mjs, the hook in test/hooks.test.mjs.

Feature: The agent sees the lifecycle findings for an ADR right after it writes it

  Background:
    Given a repository with a docs/adr directory

  Scenario: A clean ADR gets no feedback
    Given docs/adr/0001-x.md is Accepted, dated, has a "Provenance:" line and every required section
    When the agent writes docs/adr/0001-x.md
    Then the ledger hook prints nothing

  Scenario: A missing provenance line is reported to the agent
    Given docs/adr/0001-x.md has no "Provenance:" line
    When the agent writes docs/adr/0001-x.md
    Then the agent is told the ADR names no tracked work item
    And the hook does not block the write

  Scenario: A broken supersession back-link is reported on the successor
    Given docs/adr/0001-x.md is Superseded by ADR-0002
    And docs/adr/0002-y.md does not link back to ADR-0001
    When the agent writes docs/adr/0002-y.md
    Then the agent is told 0002-y.md does not link back to 0001-x.md

  Scenario: The single-file mode reports only the named file
    Given docs/adr/0001-x.md and docs/adr/0002-y.md both have findings
    When the fitness function runs with --file docs/adr/0002-y.md
    Then only findings about 0002-y.md are printed

  Scenario: A file outside the ADR directory is ignored
    When the agent writes docs/notes/0001-x.md
    Then the ledger hook prints nothing
