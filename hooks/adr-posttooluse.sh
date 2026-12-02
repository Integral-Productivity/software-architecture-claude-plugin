#!/usr/bin/env bash
#
# Hook 11: PostToolUse (Write, Edit, MultiEdit) — ADR ledger check (issue #109)
#
# Hook 10 (adr-pretooluse.sh) is the door: it puts the ADR practice in front of
# the agent before it writes. This hook is the ledger: after a write to an ADR
# file it runs the lifecycle rules of fitness/adr-lifecycle.mjs (ADR-0009) on
# that one file and returns the findings to the agent as context.
#
# Warn mode: it never blocks and never undoes the write. A PostToolUse hook
# cannot undo a write anyway; the file is local and the agent can fix it.
# It exits 0 silently on no match, bad input, a clean ADR, or a missing jq or
# node. The file path goes to node as one argument; nothing is executed.
#
# Opt-out: SA_PLUGIN_HOOKS not containing "adr-ledger".

set -euo pipefail

if [[ -n "${SA_PLUGIN_HOOKS:-}" ]]; then
  if ! [[ ",$SA_PLUGIN_HOOKS," == *",adr-ledger,"* ]]; then
    exit 0
  fi
fi

command -v jq >/dev/null 2>&1 || exit 0
command -v node >/dev/null 2>&1 || exit 0

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FITNESS="${SCRIPT_DIR}/../fitness/adr-lifecycle.mjs"
[[ -f "$FITNESS" ]] || exit 0

INPUT="$(cat)"
TOOL_NAME="$(jq -r '.tool_name // empty' <<<"$INPUT" 2>/dev/null || true)"
case "$TOOL_NAME" in
  Write|Edit|MultiEdit) ;;
  *) exit 0 ;;
esac

CWD="$(jq -r '.cwd // empty' <<<"$INPUT" 2>/dev/null || true)"
CWD="${CWD:-$PWD}"
FILE_PATH="$(jq -r '.tool_input.file_path // empty' <<<"$INPUT" 2>/dev/null || true)"
[[ -z "$FILE_PATH" ]] && exit 0
[[ "$FILE_PATH" == /* ]] || FILE_PATH="$CWD/$FILE_PATH"
[[ "$FILE_PATH" == *.md && -f "$FILE_PATH" ]] || exit 0

BASE_LOWER="$(tr '[:upper:]' '[:lower:]' <<<"${FILE_PATH##*/}")"
case "$BASE_LOWER" in
  readme.md|index.md|template.md|0000-template.md|toc.md) exit 0 ;;
esac

# Same ADR-file test as Hook 10: a docs/adr|adrs|decisions path, or the
# directory named in the repository's .adr-dir.
find_root() {
  local dir="$1"
  while [[ -n "$dir" && "$dir" != "/" ]]; do
    if [[ -e "$dir/.git" ]]; then
      printf '%s' "$dir"
      return 0
    fi
    dir="${dir%/*}"
  done
  return 0
}

IS_ADR=false
if [[ "$FILE_PATH" =~ /docs/(adr|adrs|decisions)/[^/]+$ ]]; then
  IS_ADR=true
else
  ROOT="$(find_root "${FILE_PATH%/*}")"
  if [[ -n "$ROOT" && -f "$ROOT/.adr-dir" ]]; then
    ADR_DIR="$(head -n1 "$ROOT/.adr-dir" | tr -d '\r')"
    ADR_DIR="${ADR_DIR%/}"
    if [[ -n "$ADR_DIR" && "${FILE_PATH%/*}" == "$ROOT/$ADR_DIR" ]]; then
      IS_ADR=true
    fi
  fi
fi
[[ "$IS_ADR" == "true" ]] || exit 0

# Run from the ADR's directory so paths print short. GITHUB_ACTIONS is cleared
# so the output is plain lines, not CI annotations.
# macOS has no `timeout` by default, so the limit is used only where it
# exists. The ${a[@]+...} form keeps an empty array safe under bash 3.2.
LIMIT=()
command -v timeout >/dev/null 2>&1 && LIMIT=(timeout 2)
FINDINGS="$(cd "${FILE_PATH%/*}" && GITHUB_ACTIONS='' ${LIMIT[@]+"${LIMIT[@]}"} node "$FITNESS" --file "$FILE_PATH" 2>/dev/null | head -n 20 || true)"
[[ -z "$FINDINGS" ]] && exit 0

MESSAGE="📒 **ADR ledger check**: the lifecycle rules (\`fitness/adr-lifecycle.mjs\`, ADR-0009) found these gaps in the ADR you just wrote. Fix them now, or say why not. INFO is advice for a Proposed or finished ADR; WARN fails CI after the curing period; FAIL already fails CI.
${FINDINGS}"

jq -n --arg msg "$MESSAGE" '{
  "hookSpecificOutput": {
    "hookEventName": "PostToolUse",
    "additionalContext": $msg
  }
}'
