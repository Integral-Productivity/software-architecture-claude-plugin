# The end-of-session reminder (issue #135).
#
# Hook 4 (stop.sh) reminds the practitioner to capture architectural decisions
# with /software-architecture:decide. Claude Code runs Stop hooks after every
# turn, not only when the session closes, and a plugin installed from two
# sources (a marketplace and a claude.ai sync) registers the hook twice.
#
# Scenarios are covered by tests that name them in test/hooks.test.mjs.

Feature: The decision-capture reminder appears at most once per session

  Background:
    Given a git repository with uncommitted changes

  Scenario: The first Stop of a session shows the reminder
    When the session stops for the first time
    Then the practitioner sees the reminder once, as a system message
    And the reminder does not continue the conversation

  Scenario: Later Stops in the same session stay silent
    Given the reminder was shown earlier in this session
    When the session stops again
    Then the hook prints nothing

  Scenario: Two installed copies of the plugin show one reminder
    Given the plugin is loaded from two sources
    When both copies of the Stop hook run for the same Stop event
    Then exactly one copy prints the reminder

  Scenario: A new session gets its own reminder
    Given the reminder was shown in another session
    When this session stops for the first time
    Then the practitioner sees the reminder

  Scenario: The opt-out still silences the hook
    Given SA_PLUGIN_HOOKS is set and does not contain "stop"
    When the session stops
    Then the hook prints nothing
