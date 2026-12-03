# Lifecycle-bound ADR fitness function (ADR-0009, issues #84 and #85).
#
# Each scenario is covered by a test in test/adr-fitness.test.mjs that names it.

Feature: The severity of an ADR's findings follows its lifecycle state

  Background:
    Given the curing period is 30 days
    And an ADR has no "Provenance:" line

  Scenario: A Proposed ADR reports its findings as info
    Given the ADR status is "Proposed 2026-11-01"
    When the fitness function runs on 2026-12-31
    Then the finding is reported as info
    And the run passes

  Scenario: A newly Accepted ADR warns during the curing period
    Given the ADR status is "Accepted 2026-11-20"
    When the fitness function runs on 2026-12-01
    Then the finding is reported as warn
    And the warning says how many days remain before it fails
    And the run passes

  Scenario: An Accepted ADR fails once the curing period has elapsed
    Given the ADR status is "Accepted 2026-10-01"
    When the fitness function runs on 2026-11-13
    Then the finding is reported as fail
    And the run fails

  Scenario: Existing ADRs are not failed on the day the rule is adopted
    Given the ADR status is "Accepted 2026-05-27"
    And the rule was adopted in the repository on 2026-11-13
    When the fitness function runs on 2026-11-20
    Then the finding is reported as warn

  Scenario: A finished ADR stays at info
    Given the ADR status is "Superseded 2026-11-01 by ADR-0009"
    When the fitness function runs on 2026-12-31
    Then the finding is reported as info

  Scenario: A complete Accepted ADR has no findings
    Given the ADR has a provenance line naming a GitHub issue
    And it has Context, Decision, Consequences and Revisit triggers sections
    And its status is "Accepted 2026-10-01"
    When the fitness function runs on 2026-11-13
    Then there are no findings
    And the run passes

  Scenario: Provenance must name a tracked work item by ID
    Given the ADR provenance line names only "a chat thread"
    When the fitness function runs
    Then it reports that provenance names no GitHub issue, Productboard entity or GlassFrog project

  Scenario: A Superseded ADR must link to a successor that links back
    Given the ADR status is "Superseded 2026-11-01 by ADR-0009"
    And ADR-0009 does not link back to it
    When the fitness function runs
    Then it reports the missing back-link at the successor's severity

  # Issue #119: supersession resolves by full ID, so a prefixed ADR set
  # (SAE-002, STD-014) passes the same checks as a numeric one.

  Scenario: A prefixed Superseded ADR resolves its successor by full ID
    Given ADR "SAE-001" has status "Superseded 2026-10-02 by [SAE-002](SAE-002-y.md)"
    And ADR "SAE-002" says "Supersedes: [SAE-001](SAE-001-x.md)"
    When the fitness function runs
    Then there is no supersession finding

  Scenario: A prefixed successor that does not link back is reported
    Given ADR "SAE-001" has status "Superseded 2026-10-02 by SAE-002"
    And ADR "SAE-002" does not link back to it
    When the fitness function runs
    Then it reports that SAE-002 does not link back

  Scenario: An accepted ADR says it supersedes an ADR that is not Superseded
    Given ADR "SAE-002" is Accepted and says "Supersedes: SAE-001"
    And ADR "SAE-001" is still Accepted
    When the fitness function runs
    Then it reports that SAE-002 supersedes an ADR whose status is not Superseded

  Scenario: A Proposed ADR may name the ADR it will supersede on acceptance
    Given ADR "SAE-002" is Proposed and says "Supersedes: SAE-001"
    And ADR "SAE-001" is still Accepted
    When the fitness function runs
    Then there is no supersession finding

  Scenario: A supersession cycle is reported
    Given ADR "SAE-001" is Superseded by SAE-002
    And ADR "SAE-002" is Superseded by SAE-001
    When the fitness function runs
    Then it reports a supersession cycle

  # Issue #120: partial supersession and extension have a written form that
  # the check reads. Neither is a lifecycle state: the ADR keeps its state
  # line, and the relation is a dated line under it, linked at both ends.

  Scenario: A partial supersession written in the standard form is clean, and is not read as full supersession
    Given ADR "SAE-015" is Accepted with the line "Partially superseded 2026-10-01 by [SAE-016](SAE-016-y.md): the file-location clause"
    And ADR "SAE-016" is Accepted with the line "Partially supersedes: [SAE-015](SAE-015-x.md): the file-location clause"
    When the fitness function runs
    Then there are no relation findings
    And SAE-015 is not treated as Superseded

  Scenario: A partial supersession with only one end recorded is reported
    Given ADR "SAE-016" is Accepted with the line "Partially supersedes: [SAE-015](SAE-015-x.md)"
    And ADR "SAE-015" has no "Partially superseded" line
    When the fitness function runs
    Then it reports that SAE-015 lacks the partial-supersession line

  Scenario: An extension written in the standard form is clean
    Given ADR "SAE-019" is Accepted with the line "Extended 2026-10-28 by [SAE-025](SAE-025-y.md)"
    And ADR "SAE-025" is Accepted with the line "Extends: [SAE-019](SAE-019-x.md)"
    When the fitness function runs
    Then there are no relation findings

  Scenario: An extension recorded only on the extended ADR is reported
    Given ADR "SAE-019" is Accepted with the line "Extended 2026-10-28 by [SAE-025](SAE-025-y.md)"
    And ADR "SAE-025" has no "Extends:" line
    When the fitness function runs
    Then it reports that SAE-025 lacks the extension line

  Scenario: A partial supersession written as the state line gets a hint
    Given an ADR whose first status line is "Partially superseded 2026-10-01 by SAE-016"
    When the fitness function runs
    Then it reports that partial supersession is a relation line under the state line, not a state
