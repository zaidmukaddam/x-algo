---
name: explain-algo-change
description: Explain what changed in X's algorithm and what it means, from the actual diffs. Use when someone asks what's new, what changed this week, whether a rumoured change is real, or wants a changelog or a post about an update.
---

# Explain a change to the algorithm

Upstream publishes almost every weekday, nearly always under the same commit message, so the diff is the record. Read it before you explain it.

## Steps

1. Call `get_changes`. Pass `since` for a period, `system` for one area, or `sha` for one commit.
2. Start with parameter values that changed. For each one worth mentioning, call `get_params` with its name to see the earlier values. A value that moved and moved back is an experiment, not a direction.
3. For code changes, call `get_diff` on the files that matter. Skip generated files, tests and renames.
4. Check the feature is on. A new component often ships behind a parameter that is `false` or `0`. Search for its switch with `get_params`, and say so if it's off.
5. Write it up: what changed, old value to new value with the date, what it affects, and how sure you are.

## Rules

- Quote the commit hash and date for every change.
- Keep "the code changed" apart from "this is why". Upstream rarely gives reasons, so mark yours as a guess.
- `vm-ranker/params.rs` is the ranking service; `home-mixer/params/param.rs` holds its local fallback. If only one of them changed, say which.
- Published values are defaults synced from production. Experiments under about 10% of traffic may not appear at all.
- To check a rumour, search for it. If nothing is there, the answer is "it isn't in the published code", not "it's false".
