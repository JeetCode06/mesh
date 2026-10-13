#!/usr/bin/env bash
# Fails when the repository contains a forbidden term.
#
# The terms themselves are never stored in the repository. They come from:
#   - NAME_GUARD_PATTERN          one extended regex (CI secret), or
#   - .name-guard                 a git-ignored local file, one regex per line;
#                                 lines starting with "allow-email:" list the
#                                 only identities allowed to author commits.
#   - NAME_GUARD_ALLOWED_EMAILS   space/comma separated, overrides the file.
#
# Without a pattern the guard prints a notice and passes, so contributors who
# do not have the list are not blocked. Set NAME_GUARD_REQUIRED=1 to make a
# missing pattern an error (CI on the main branch does this).
#
# Usage:
#   scripts/name-guard.sh staged          index contents, paths, commit identity
#   scripts/name-guard.sh tree            every tracked file and path
#   scripts/name-guard.sh msg <file>      a commit message file
#   scripts/name-guard.sh history [rev]   messages and identities of all commits
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
list="$root/.name-guard"

pattern="${NAME_GUARD_PATTERN:-}"
if [[ -z "$pattern" && -f "$list" ]]; then
  pattern="$(grep -v -e '^#' -e '^allow-email:' -e '^[[:space:]]*$' "$list" | paste -sd'|' -)"
fi

allowed="${NAME_GUARD_ALLOWED_EMAILS:-}"
if [[ -z "$allowed" && -f "$list" ]]; then
  allowed="$(sed -n 's/^allow-email:[[:space:]]*//p' "$list" | paste -sd' ' -)"
fi
allowed="${allowed//,/ }"

if [[ -z "$pattern" ]]; then
  if [[ "${NAME_GUARD_REQUIRED:-0}" == "1" ]]; then
    echo "name-guard: no pattern configured (NAME_GUARD_PATTERN or .name-guard)" >&2
    exit 2
  fi
  echo "name-guard: no pattern configured, skipping" >&2
  exit 0
fi

fail=0
report() { echo "name-guard: $1" >&2; fail=1; }

email_allowed() {
  [[ -z "$allowed" ]] && return 0
  local e
  for e in $allowed; do [[ "${1,,}" == "${e,,}" ]] && return 0; done
  return 1
}

check_ident() {
  # $1 = label, $2 = "Name <email>"
  local ident="$2" email
  email="$(sed -n 's/.*<\(.*\)>.*/\1/p' <<<"$ident")"
  if grep -qiE "$pattern" <<<"$ident"; then report "$1 identity matches a forbidden term"; fi
  if ! email_allowed "$email"; then report "$1 email is not on the allow-list"; fi
}

mode="${1:-tree}"
case "$mode" in
  staged)
    if git grep --cached -qiIE "$pattern" -- . 2>/dev/null; then
      git grep --cached -liIE "$pattern" -- . | sed 's/^/  in file: /' >&2
      report "staged content matches a forbidden term"
    fi
    if git diff --cached --name-only | grep -qiE "$pattern"; then
      report "a staged path matches a forbidden term"
    fi
    check_ident author "$(git var GIT_AUTHOR_IDENT | sed 's/ [0-9]* [-+][0-9]*$//')"
    check_ident committer "$(git var GIT_COMMITTER_IDENT | sed 's/ [0-9]* [-+][0-9]*$//')"
    ;;
  tree)
    if git grep -qiIE "$pattern" -- . 2>/dev/null; then
      git grep -liIE "$pattern" -- . | sed 's/^/  in file: /' >&2
      report "tracked content matches a forbidden term"
    fi
    if git ls-files | grep -qiE "$pattern"; then
      report "a tracked path matches a forbidden term"
    fi
    ;;
  msg)
    if grep -v '^#' "${2:?message file required}" | grep -qiE "$pattern"; then
      report "commit message matches a forbidden term"
    fi
    if grep -qiE '^co-authored-by:' "$2"; then
      report "commit message has a co-author trailer"
    fi
    ;;
  history)
    rev="${2:-HEAD}"
    if git log --format='%B' "$rev" | grep -qiE "$pattern"; then
      report "a commit message in history matches a forbidden term"
    fi
    while IFS='|' read -r an ae cn ce; do
      check_ident "commit author" "$an <$ae>"
      check_ident "commit committer" "$cn <$ce>"
    done < <(git log --format='%an|%ae|%cn|%ce' "$rev" | sort -u)
    ;;
  *)
    echo "usage: $0 staged|tree|msg <file>|history [rev]" >&2
    exit 2
    ;;
esac

exit "$fail"
