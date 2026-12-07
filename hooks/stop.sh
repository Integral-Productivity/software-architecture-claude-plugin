#!/usr/bin/env bash
#
# Hook 4: Stop — end-of-session decision sweep reminder
#
# Emits the decision-capture reminder at most once per session: if the
# session made architectural decisions, capture via /software-architecture:decide.
#
# Claude Code runs Stop hooks after every turn, and a plugin loaded from two
# sources (for example a marketplace install and a claude.ai sync) runs this
# script twice per Stop. A marker directory keyed on session_id is claimed with
# `mkdir`, which is atomic: the first copy on the first qualifying Stop wins and
# prints; every later run in that session, from either copy, stays silent
# (issue #135, docs/scenarios/stop-reminder.feature).
#
# The reminder goes to the practitioner as `systemMessage`. On Stop,
# `hookSpecificOutput.additionalContext` continues the conversation so the
# model acts on it, which turned one reminder into an extra turn.
#
# Opt-out: SA_PLUGIN_HOOKS not containing "stop".

set -euo pipefail

if [[ -n "${SA_PLUGIN_HOOKS:-}" ]]; then
  if ! [[ ",$SA_PLUGIN_HOOKS," == *",stop,"* ]]; then
    exit 0
  fi
fi

command -v jq >/dev/null 2>&1 || exit 0

PAYLOAD="$(cat || true)"

# Only fire when actually in a git repo (otherwise the suggestion is noise)
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  exit 0
fi

# Only fire when there's been meaningful change in the worktree
CHANGED_LINES=$(git diff --shortstat HEAD 2>/dev/null | grep -oE '[0-9]+ (insertion|deletion)' | head -1 || true)
NEW_FILES=$(git status --porcelain 2>/dev/null | grep -cE '^\?\?' || true)

if [[ -z "$CHANGED_LINES" && "$NEW_FILES" -eq 0 ]]; then
  exit 0
fi

# Claim this session's reminder. Without a session_id there is nothing to key
# on, so the hook keeps its old once-per-Stop behaviour.
SESSION_ID="$(printf '%s' "$PAYLOAD" | jq -r '.session_id // empty' 2>/dev/null || true)"
SESSION_KEY="$(printf '%s' "$SESSION_ID" | tr -c 'A-Za-z0-9_-' '_')"
if [[ -n "$SESSION_ID" ]]; then
  MARKER_ROOT="${SA_STOP_MARKER_DIR:-${TMPDIR:-/tmp}/sa-stop}"
  mkdir -p "$MARKER_ROOT" 2>/dev/null || true
  if ! mkdir "$MARKER_ROOT/$SESSION_KEY" 2>/dev/null; then
    exit 0
  fi
fi

MESSAGE="🏁 Before closing this session — if architectural decisions were made (new services, dependency changes, structural refactors, contract changes) that pass the ADR scope test, capture them via \`/software-architecture:decide\` so the reasoning isn't lost. Do not turn a worklog, plan or lesson into an ADR. Use \`/software-architecture:review\` to check the diff against existing ADRs and fitness functions."

jq -n --arg msg "$MESSAGE" '{ "systemMessage": $msg }'
