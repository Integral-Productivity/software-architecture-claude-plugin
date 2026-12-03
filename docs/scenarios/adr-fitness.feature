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

  # Issue #119: supersession is resolved by full ADR ID, with or without a prefix.

  Scenario: A prefixed Superseded ADR resolves its successor by full ID
    Given the ADR "SAE-001" has status "Superseded 2026-10-02 by [SAE-002](SAE-002-y.md)"
    And "SAE-002" says "Supersedes [SAE-001](SAE-001-x.md)"
    When the fitness function runs
    Then it reports no missing successor and no missing back-link

  Scenario: A prefixed successor that does not link back is reported
    Given the ADR "SAE-001" has status "Superseded 2026-10-02 by SAE-002"
    And "SAE-002" does not link back to it
    When the fitness function runs
    Then it reports the missing back-link at the successor's severity

  Scenario: An ADR that supersedes an ADR still in force is reported
    Given an Accepted ADR says "Supersedes ADR-0001"
    And ADR-0001 is still Accepted
    When the fitness function runs
    Then it reports that ADR-0001 is not marked Superseded

  Scenario: A supersession cycle is reported
    Given ADR-0001 is "Superseded by ADR-0002"
    And ADR-0002 is "Superseded by ADR-0001"
    When the fitness function runs
    Then it reports a supersession cycle

  # Issue #120: partial supersession and extension have a written form the
  # check can read (skills/architecture-decision-records/references/lifecycle.md).

  Scenario: A two-way partial supersession has no findings
    Given ADR-0001 is Accepted and says "Partially superseded 2026-10-01 by [ADR-0002](0002-y.md): Decision part 2."
    And ADR-0002 is Accepted and says "Supersedes part of [ADR-0001](0001-x.md): Decision part 2."
    When the fitness function runs
    Then it reports no supersession finding
    And ADR-0001 keeps its Accepted severity

  Scenario: A partial successor that does not link back is reported
    Given ADR-0001 says "Partially superseded 2026-10-01 by ADR-0002"
    And ADR-0002 does not link back to it
    When the fitness function runs
    Then it reports the missing back-link at the successor's severity

  Scenario: A partial supersession the older ADR does not record is reported
    Given an Accepted ADR says "Supersedes part of ADR-0001"
    And ADR-0001 has no "Partially superseded … by" line naming it
    When the fitness function runs
    Then it reports that ADR-0001 does not record the partial supersession

  Scenario: An extension is not read as supersession
    Given an Accepted ADR says "Extends [ADR-0001](0001-x.md)"
    And ADR-0001 is still Accepted
    When the fitness function runs
    Then it reports no supersession finding

  # Follow-up to #119 and #120: gaps found by comparing with the stopped PR #125.

  Scenario: "Supersedes:" with a colon is read like "Supersedes"
    Given ADR "SAE-002" is Accepted and says "Supersedes: [SAE-001](SAE-001-x.md)"
    And ADR "SAE-001" is still Accepted
    When the fitness function runs
    Then it reports that SAE-002 supersedes an ADR that is not marked Superseded

  Scenario: A partial successor that only mentions the older ADR is reported
    Given ADR-0001 says "Partially superseded 2026-10-01 by [ADR-0002](0002-y.md)"
    And ADR-0002 links to ADR-0001 but has no "Supersedes part of" line
    When the fitness function runs
    Then it reports that ADR-0002 has no "Supersedes part of" line naming ADR-0001

  Scenario: A relation written as the first Status line gets a hint
    Given an ADR whose first Status line is "Partially superseded" or "Extended"
    When the fitness function runs
    Then it reports no recognised status, with a hint to write the state line first
