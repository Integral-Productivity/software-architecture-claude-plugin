---
title: "A Stop-hook reminder repeated after every turn and once per installed copy"
date: 2026-12-07
category: integration-issues
module: software-architecture plugin / hooks/stop.sh
problem_type: integration_issue
component: tooling
severity: medium
tags: [hooks, stop, additionalContext, systemMessage, duplicate-install, session-marker]
applies_when:
  - "A hook should speak once per session, but Claude Code fires its event after every turn"
  - "A plugin may be loaded from two sources (a marketplace and a claude.ai sync)"
  - "Choosing between hookSpecificOutput.additionalContext and systemMessage on Stop"
related_components:
  - development_workflow
---

# A Stop-hook reminder repeated after every turn and once per installed copy

Issue #135, fixed in PR #136 (release 0.7.1).

## Symptom

The "Before closing this session" reminder printed twice after every turn in a
dirty git worktree.

## Causes

1. **Stop runs after every turn**, not once at session close. A check for
   "dirty worktree" alone is true on almost every turn.
2. **Two installed copies.** The plugin was loaded from a marketplace and from
   the claude.ai account sync. Claude Code does not deduplicate a plugin's hooks
   across two installs, so the script ran twice per Stop.
3. **`additionalContext` on Stop continues the conversation.** The hooks
   reference says Stop accepts `hookSpecificOutput.additionalContext` "for
   non-error feedback that continues the conversation". So each reminder also
   started another model turn. `systemMessage` is shown to the user and ends
   nothing.

## Fix

- Claim a marker with `mkdir "$ROOT/$SESSION_KEY"`, keyed on `session_id` from
  the hook payload. `mkdir` is atomic, so of two copies running at the same
  moment exactly one succeeds and prints; every later run in the session fails
  the `mkdir` and exits silently. Sanitize the id (`tr -c 'A-Za-z0-9_-' '_'`)
  so a hostile value cannot leave the marker directory.
- Emit `{"systemMessage": ...}` instead of `additionalContext`.
- Test the race directly: spawn two copies at once with the same session id,
  several rounds, and assert exactly one prints
  (`test/hooks.test.mjs`, `docs/scenarios/stop-reminder.feature`).

## Not fixed by this

Every other hook still runs twice when a plugin is installed twice. Remove the
duplicate install; the marker only hides the symptom for Stop.
