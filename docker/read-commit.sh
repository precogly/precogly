#!/bin/sh
# Prints the commit that is checked out, read from a .git folder's own files.
# Prints nothing when it isn't known, such as in a source zip or a git worktree:
# no commit is better than a wrong one.
#
#   sh read-commit.sh <the .git folder>
head=$(cat "$1/HEAD" 2>/dev/null)
case "$head" in
  "ref: "*)
    ref=${head#ref: }
    commit=$(cat "$1/$ref" 2>/dev/null) ||
      commit=$(awk -v ref="$ref" '$2 == ref { print $1 }' "$1/packed-refs" 2>/dev/null)
    ;;
  *) commit=$head ;;
esac
printf '%s\n' "$commit" | grep -E '^[0-9a-f]{40}$' || true
