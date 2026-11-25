#!/usr/bin/env sh
# Usage: bun run check 0001
# Runs that lesson's tests, then type-checks that lesson's folder.
# Both must be green: the types ARE part of the exercise in Effect.
LESSON="${1:?usage: bun run check <lesson number, e.g. 0001>}"
TMP=".tsconfig.check.json"
printf '{ "extends": "./tsconfig.json", "include": ["src/%s"] }\n' "$LESSON" > "$TMP"

echo "── tests ──────────────────────────────"
bun test "src/$LESSON"; TESTS=$?
echo "── types ──────────────────────────────"
npx tsc -p "$TMP"; TYPES=$?
rm -f "$TMP"

[ $TESTS -eq 0 ] && echo "✓ tests" || echo "✗ tests"
[ $TYPES -eq 0 ] && echo "✓ types" || echo "✗ types"
[ $TESTS -eq 0 ] && [ $TYPES -eq 0 ]
