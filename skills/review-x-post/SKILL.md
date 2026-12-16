---
name: review-x-post
description: Review or draft a post for X against the ranking code that is live today. Use when someone asks whether a post will do well, wants a draft improved, or asks why a post underperformed.
---

# Review a post against the algorithm

Judge the draft against the current code, not against growth folklore. Every claim you make about ranking needs a value or a file you looked up in this conversation.

## Steps

1. Call `get_params` with `weight` and a limit of 60. Use the vm-ranker values; that is the ranking service. Note any that changed in the last month.
2. Work out which actions this draft could lead one reader to take: reply, quote, share, dwell, open a link, follow. Pick the one or two it is really built for.
3. Check what could stop it before scoring. Call `get_stage` with `filters` and then `post-filters`. Age, reposts and replies to people who don't follow the author, and repeats are the usual causes.
4. Check the author's position. Call `get_params` with `oon` for posts shown to non-followers, and with `diversity` for several posts close together.
5. Give the verdict: the action it's built for, what works, and the one change that would help most. Then give a rewrite in the author's own voice.

## Rules

- A weight multiplies one viewer's predicted probability of an action. It is not an exchange rate between counts. Never write "a reply is worth N likes" or "a report cancels N likes".
- Positive weights don't make bait work. The model learns from what each viewer really does, and "not interested", mute, block and report all carry large negative weights.
- Say what the code can't tell you. The trained model's predictions for this viewer, the Grox prompts and some spam rules aren't public, so never promise reach or a number of views.
- If something people often repeat, such as a link penalty, isn't in the code, say you searched with `search_code` and didn't find it.
