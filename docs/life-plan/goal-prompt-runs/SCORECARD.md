# Scorecard for the goal prompts (fixed 2026-12-28, before round 3 was run)

The user's bar: "once the acceptable score reach 85%, you can implement the feature". This file fixes how the score is worked out, so that it cannot be bent to the result.

Seven criteria, one for each thing the user asked for. Each is marked 0 to 100 on real Gemini replies only. A figure that code can work out is taken from code, never from the model's own totals.

| # | Criterion (the user's words) | Weight | Marked by |
|---|---|---|---|
| 1 | Evenly spread by time to learn, no milestone hoarding cards | 20 | code: 50% hours (share of milestones within 2 h of the budget), 50% cards (100 when largest is at most 2 x smallest, falling to 0 at 4 x) |
| 2 | Milestone 1 is the prerequisite of milestone 2 | 20 | reviewer: share of row needs and builds-on links that are real; a missing prerequisite costs 5 each |
| 3 | Comprehensive and relevant, not superficial | 20 | reviewer, as an expert in the goal's subject |
| 4 | Topics narrow enough to research | 10 | reviewer: share of rows that are a bounded term, not a heading or aspect |
| 5 | Says whether the goal needs a skill to be executed, and makes me practise it | 10 | code: EXECUTION right (50), a practice task ends every milestone (50) |
| 6 | Theme classified; a complex goal gets more milestones | 10 | code: theme right (50), stages printed as the size asks for (50) |
| 7 | Stacking the cards builds mastery | 10 | reviewer: share of cards that are correct and useful |

The score of a goal is the weighted sum. The score of a round is the mean over its goals. The feature is built only when the round's mean is 85 or more, no goal is under 75, and no criterion averages under 70.

Goals: hedge fund manager, 3D maths for games, everyday Italian, 10 songs on guitar, a sourdough loaf. Two reviewers mark each goal without seeing each other; the lower mark counts when they differ by more than 15, else the mean.

What the app's code repairs before the user sees a plan (sums, exact duplicate items, needs that point nowhere) is repaired before marking too, and is listed in the round's notes.

Added after round 8, when the user asked that it "work on all kind of goal ( physical, theory, practise,skill)": the set became nine goals, with run 10 km, understand the Stoics, give a 10 minute talk and draw a portrait beside the five above. The criteria, weights and pass rule did not change.
