---
name: trace-post-visibility
description: Trace the path a post takes through X's For You pipeline and find where it could be dropped, hidden or ranked down. Use when someone thinks they're shadowbanned, asks why a post isn't shown, or wants to know what a label does.
---

# Trace where a post can be stopped

Walk the post through the pipeline in order and report every place it could stop, with the file that does it.

## Steps

1. Ask for what you need and don't have: is it an original, reply, quote or repost; how old is it; does the viewer follow the author; is there media; does the author have labels in X's Under the Hood report at x.com/i/jf/under_the_hood.
2. Call `overview`, then `get_stage` for `sources`. A post no source returns is never scored. Followed accounts come from Thunder; everyone else comes from retrieval.
3. Call `get_stage` for `filters`. For each one that could apply, call `read_file` on its path and check the real condition. Names can mislead.
4. Check scoring: `get_params` with `oon`, `diversity` and `weight`.
5. Check visibility. Call `search_code` for the label's name under `visibility-filtering/`, then read the rule. Note whether it drops the post for everyone or only for people who don't follow the author.
6. Report the stops in pipeline order. For each: the component, its condition, whether this post meets it, and what would confirm it.

## Rules

- Being ranked low and being removed are different systems. Ranking sets the order; visibility filtering decides whether a post can be shown at all. Say which one you mean.
- "Shadowban" isn't a term in the code. Name the actual label, rule or filter.
- You can see the rules but not the account. Say "this would drop it if the author has label X", unless the person confirmed the label.
- Don't help anyone evade spam or abuse enforcement. Explain what a rule does and point to the appeal route.
