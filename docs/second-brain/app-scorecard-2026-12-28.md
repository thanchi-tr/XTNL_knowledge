# Scorecard for the app without Gemini (fixed 2026-12-28, before the review was run)

The user's bar: "deploy a worker to chdck review the app make sure other aspect of the app( that does not call llm gemini) is at least 90% sc9re."

## What is marked

Eight areas. Anything a model writes (card text, sizing, roadmap drafts, goal plans) is left out; how the app behaves around it (waiting, failing, undo) is in.

1. Today: tasks, habits, week, capture, streak
2. Work: boards, customers, call-backs, reminders
3. Brain: library, fields, topics, collections, notes, search
4. Review: hub, session, retry, recap, encounters
5. Body: train, mood and stress check-in, strength log, runs
6. Places
7. You: level, traits, skills, loadout, mall, moments, stats, the roadmap page without its model calls
8. Shell and engine: navigation, shortcuts, settings, notifications, the nightly job, settlement, the mobile API

The Android app's own Kotlin code is reviewed as a note, not marked: it can't be run here without the phone.

## Criteria

| # | Criterion | Weight | Marked by |
|---|---|---|---|
| 1 | Works correctly | 30 | confirmed defects |
| 2 | Data is safe: nothing lost, doubled or half written | 20 | confirmed defects |
| 3 | Easy to use: few steps, plain words, every state says what to do | 20 | confirmed defects |
| 4 | Fits a 344 px phone, and works by keyboard and screen reader | 15 | confirmed defects, plus a measured sweep of every page |
| 5 | Loads fast | 10 | code: live median of 5 loads per page. 100 at 0.8 s (the user's own bar), 0 at 2.4 s |
| 6 | One look, one set of words | 5 | confirmed defects |

Criteria 1, 2, 3, 4 and 6 start at 100 and lose 25 for a high defect, 8 for a medium, 2 for a low one, never below 0. A defect counts once, on the criterion it hurts most, and only after a second reviewer confirmed it.

- high: common use gives a wrong result, loses something, or can't be finished
- medium: a real case most users would meet in a month, with a way round it
- low: small, rare or cosmetic

An area's score is the weighted sum. The app's score is the mean of the eight. It passes at 90 or more with no area under 80.

After fixing, new reviewers look again without seeing the first list, and that second score is the one reported.
