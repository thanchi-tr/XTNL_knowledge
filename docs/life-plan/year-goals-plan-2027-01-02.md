# The year's goals: the plan (v3, after attack rounds 1 and 2: the version that is built)

## 0. What was asked, word for word

| # | The user's words | What it means here |
|---|---|---|
| R1 | "each year, should have 1 main goal and 2 side goal" | Three places a calendar year: one MAIN, two SIDE. Never a second main, never a third side. Every year asks for its own |
| R2 | "Ensure the type, detail, card etc is enough, this can be use llm" | Each goal, main and side, has a type, full detail and study cards every month, made by the model |
| R3 | "you have maximum of 7aud to test this to standard" | Hard stop in code for paid test calls: US$4.00 in all (A$7 with room for tax) |
| R4 | "the main goal should dictate the quarter goal, monthly and daily goal automatically, the goal should be breakdown by the AI" | Year -> quarter -> month -> day, each made by the model from the one above, no tap needed after the goal is confirmed |
| R5 | "every time at schedule, it will be sent to user" | The quarter's goal and the month's goal on the morning they begin, the day's goal each morning of a chosen day. Nothing in the app silences it by itself |
| R6 | "The sent goal must include why does that relevant" | No goal leaves without its own why. Code refuses to send one without |
| R7 | "extremely important to the application as a whole" | The one goal system the app shows, and first in the day |
| R8 | "as many round as you need with proper testing, unit, chaos, integration - watch out for false positive test" | Each kind of test, each shown able to fail |
| R9 | "ensure accuracy and detail. the subtask must be meaningful (not superficial - base quest) and insightful" | A bar on real model output at every level, facts checked by someone else, judged blind among planted bad ones |
| R10 | "spend 2 round attack all aspect of the plan. ensure accurate to the requirement" | This document is attacked twice before code |

Older words that still bind: "all kind of goal (physical, theory, practise, skill)"; an achievement makes a related goal slightly faster, by how related they are; many kinds of reward; few words, calm look, English only; no model in the idea splitter, quotes or rewards.

## 1. What the user sees

1. **Set up** ("Your year", in the place of the Goals tab). For each goal: "What should be true by 31 December?"; "Why do you want this?" (may be left out); where I am now; hours a week; which days; anything to work around (BODY: injuries, conditions). The main goal starts with all seven days ticked, BODY with four; a side goal with the days code proposes: free of the main goal first, then of the other side goal, as many as its hours need at about 40 minutes. The user changes any of it, and every ticked day is served. The screen shows the sum of hours and the busiest day.
   The model answers with up to 3 questions or the **frame**; any line can be changed. Then "Start my year".
   Last step: **"Send it to this phone each morning"**. That tap turns on notifications and sends the main goal's YEAR message at once: the result and its why, both from the frame. "Your first step comes tomorrow morning."
2. **The year page.** Main goal large: today's step and why, this month, this quarter with its proof in words, the other quarters as names that open. Side goals below, smaller. Everything sent, newest first. Each goal: Change, Away until, Put this goal away.
3. **A step in the day.** First line, made by code: "goal · this month's title". Then what to do, "Right when", "Why". In the app only, never in a push: "Last time: 74 bpm, too hard".
   Done asks the month's one measure and one tap (too easy, right, too hard; BODY also: it hurt). Both can be skipped; not said is stored as not said.
   "Give me another" (too easy, too hard, doesn't fit): once a day for each goal, only while nothing was paid for it today. Not done: the same step is next time's. Done and behind: "Do the next one now", once a day.
4. **Month's end.** The proof comes up by itself: passed, not yet (with the figure), not tried.

## 2. The shape

```
YearGoal   year, slot 0|1|2, words, reason, level, hours, days, limits, kind, frame, quarters, fieldId, from, to, rev, state, awayTo, staleAt, hurtAt
YearMonth  no, quarter, from, to, draft {title, result, proof, because}, full {bottleneck, parts, measure, topics, spare}, state PLANNED|OPEN|PASSED|NOT_YET|UNTESTED, figure, cardIds, paidAt
YearStep   n, monthNo, rev, {because, do, rightWhen, tip, title, effort, amount, unit}, part, minutes, state WAITING|OPEN|DONE|SKIPPED|DROPPED, try, doneDay, small, said, recorded, note
GoalNote   goal, level YEAR|QUARTER|MONTH|DAY, period, rev, title, body, because, dueDay, accepted {device: when}, seenAt
YearWork   goal, call, period, rev: lease, tries, next try, tokens, usd (worst case until it answers)
PushKey    one row
```

**Kinds**: KNOW, LANGUAGE, SKILL, BODY, BUILD, LIFE.

**Frame**: kind, theme, result, `because`, proof, startFigure and yearFigure in one unit, the hard part, honest reach, `material` (3 to 6 named things, KNOWN or OPEN), `watch` (what others or luck decide: shown, never pass or fail), limits. A proof is something I do and can pass myself. An OPEN thing is filled by a step code makes; no step may name one still OPEN.

**Calendar** (code; the model never sets a date, a number of steps or a length in minutes).
- Months are made once at confirm with from and to, in Sydney life days (04:00), from tomorrow. The first month is joined to the next when it has fewer than 10 days or fewer than 3 practice days before its proof; the first quarter when no whole calendar month is left in it. Prompts get the stored list, never "three months".
- From 1 December a new goal belongs to next year. If its place is empty now it starts tomorrow and its first month runs to 31 January; otherwise on 1 January. The goal in force is the one with from <= today <= to.
- At the turn old goals close with their state and the morning asks for a main goal if there is none.

**Proof.** A field of the month, never a step in the line. proofDay = the practice days of the month outside Away: the second-to-last (side goals: the last; if there is one, that one), then earlier by round(head-start share x their number). It is worked out when asked, never stored. It opens on the first practice day on or after it and the step it replaces closes unpunished.
- Untried: again on the month's next practice day, then on one carried day, the first practice day of the new month; then UNTESTED and the line goes on. Not yet: again on the month's remaining practice day, never carried, never for BODY.
- Passed: steps go on to the month's end, aimed at the next proof in the list that isn't passed.
- The last month of a quarter has the quarter's proof, December's the year's. Pay is keyed by goal and month without the try; only the largest of month, quarter and year is paid.
- A conduct proof is a rate over recorded moments: code adds up the month's measure and the user confirms it.
- Only the proof action can close a proof: every ordinary completion (Today, yesterday, the phone, a linked walk) is refused on the server.

**Which thing has the day**, in this order: BODY guards, proof, open step, floor.

**Steps.** need = practice days left before the proof (after it: in the month) minus steps open or waiting. STEPS runs when need is above 0 and waiting is 2 or fewer (side goals 1), and writes min(6, need).
- Code names the part for each: the month's practice days are shared equally over MONTH's parts in order, the last share "all parts together, as in the proof". BODY's parts take turns from session to session.
- Too hard, a second small version, too easy and "another" mark waiting steps stale: rewritten at most once a week for each goal, and the old ones stand if it fails. A plain record never does; the next ordinary run reads it.
- A small version is paid and keeps the day; the same step opens again next time. The second small one closes it as done and too hard.
- A new row with the next n for every rewritten step; `try` goes up each time a step is put on a day, so no key is used twice.
- Floor: no step to give -> the last one said to be right once more, marked so; else the month's spare step.
- Away until (the last day away): no step, no daily message; periods' messages go on the first day back.

**BODY, in code.** The week's total and the longest session stay within 10% (or one small fixed step) of the best of the last 3 calendar weeks; if those are empty, half of the last week that had a session; if never, startFigure. No HARD or LONG on neighbouring days, over all BODY goals. After 7 days off, or "it hurt" until cleared, code writes the whole easy step itself (title, do, why), never a changed number beside the model's words. A proof passes through the same rules: with pain uncleared, fewer than 2 sessions in 14 days, or a figure above what is allowed, the easy step stands and the month is not tested. Code writes BODY titles from effort, amount and unit.

**Guards.** Self-harm as today. Harm to another person: no plan, who to call. Unsafe aims become safe ones or are refused.

**Accuracy.** A current tax, legal, price, interest, dose or medical-limit figure is never written: the step has me read it at the official source. In code: no "$" or "%" figure in a LIFE goal that isn't the user's own; no dose unit in BODY.

**Cards.** Topics and facts every month for every kind; up to 40 for main and 15 for a side goal, as the steps need. Facts are checked before they become cards; those not true are dropped.

## 3. The model calls (gemini-3.8-flash, 1.50 in and 7.50 out)

| Call | When | Gives |
|---|---|---|
| FRAME | set up | status, questions, frame |
| YEAR | confirm | every quarter and month as a draft with its why, so a period can always be sent without a model |
| QUARTER, MONTH | once each, on the first of the last 3 nights on which the proof is passed or has no try left, at the latest the last night | the quarter and later drafts again from real figures; the month in full |
| FACTS | after MONTH | which facts aren't true |
| STEPS | as above | up to 6 steps |
| CHECK | after STEPS | for each: proofWords (the words of the proof it makes likelier), canStill (pass just as well without it?), already (an earlier step or month that shows I can do it; not for BODY or conduct), falseClaim |
| CARDS | month start | cards |

STEPS writes, in this order: because (140), do (350), rightWhen (120), tip (may be empty), title (60); BODY also effort, amount, unit before do. `because` has one duty: what in the proof ahead fails without this step. No history in it.
Given to it: hours, slots with parts, the proof, the last 15 steps with what was said and recorded, one line for each earlier month, logged sessions for BODY, material, limits, what is known from related goals.
Code refuses an empty field, a `do` almost word for word like an earlier one (not BODY or conduct), a BODY figure in `do` above its amount, a book or link, a month proof past the quarter's figure. CHECK finds none, true, above 0 or a false because: one rewrite, then dropped; a false tip is blanked.

**Limits.** One YearWork row for each (goal, call, period, rev), the period of STEPS being the first n it writes: 5-minute lease checked by every save, back-off 15 min, 1 h, 4 h, 6 tries. Together 60 calls and US$1.20 a day, US$12 a year with a part held back for QUARTER, MONTH and CARDS; the scripted year must stay under US$9. No call starts after 180 s of a run.

## 4. Running

Six cron entries, each once a day, no hour lists: prepare at 18:20 and 19:20 UTC, send at 20, 21, 22, 23 UTC (acting only at 7 to 11 in Sydney, and then preparing what is missing). Two routes, on the gate's list, an empty 204, the secret asked for when set, production only. A page does the same work after it is shown. Before the sending step the routes are deployed doing nothing, to learn whether the host takes them; if not, the database scheduler described in reminders.md.
One reconcile function reads only state (open step, its task, its tick), can run any number of times, and is called after every task action, by pages and by both routes.

## 5. Sending

- One message a goal a morning, at most three, the main goal last. Order inside: "goal · month", the step and its why, then a new month and its why, then a new quarter and its why. Title at most 60, body at most 900 (reminders stay at 400), never cut. Composing without a why fails.
- Each goal's YEAR message goes once: the main goal's at the set-up tap, a side goal's with its first morning. Everything else from the morning after the start.
- A period waits for the first morning it can go; 7 days of life at the push service, a step until 22:00. Accepted is kept for each device; others are tried again that morning.
- Nothing stops by itself. The user has Away until, off for each goal, and "Hide the words on the lock screen". No other person's name, diagnosis or weight in a title or why.
- pushKeys(): the environment's pair if all its values are set, else the database's, made once; used by every sender and by the page. /now says when mornings aren't reaching this phone.
- The installed Android app shows the same step and why when opened; a proof there is "Open it". An alarm of its own needs a new version.

## 6. Where it joins the rest

- Keys `yg:<goal>:<n>:<try>` and `yg:<goal>:m<no>:<try>`. goalTaskOf stays for `gl:` only; yearTaskOf is new, so a reader not joined yet sees an ordinary task. A check searches src for goalTaskOf, isGoalTaskKey, 'gl:' and prisma.goalPlan and fails on a file missing from a written list.
- Starting the first year goal takes the old main goal and any active roadmap out of the day (kept, readable, "Make it this year's goal"), and neither can be started while a year goal stands. Roadmap's tab, row and card, and the three-goals strip, are hidden then.
- "Everything" in reset deletes the four goal tables; the narrower ones keep them; YearWork and PushKey stay. SQL by hand, adding only, one OPEN step a goal by a partial unique index; applied before the deploy; /now accepts a missing table.
- Pay: month 80 XP and 12 MP (side 40, 6), quarter 250 and 50 (120, 20), year 600 and 150 (300, 60). Not yet pays the try XP. Steps pay as practice.

## 7. Testing

**Money.** scripts/_year-spend.ts: US$4.00, held before, settled after, no usage in the answer: stays held. Only the wrapper reads the key; every other test process loads _no-model first. Product and wrapper share the function that builds the request.
**Unit.** Calendar against a table made another way; readers; line; messages; BODY load.
**Integration.** A scripted year on local Postgres with one clock, a slow fake model with real token sizes, crons and pages in any order, compared with about 30 dates written from this plan by someone who hasn't seen the code; rules checked on every day to 15 January 2028: at most one open step a goal, one on each chosen day outside Away, each period accepted once on its first possible morning, a proof in every month whose proof day Away didn't take, total cost under US$9. Then the routes over HTTP on a built server, signed out; then a real push to a browser on this computer.
**Chaos.** Kills after any write, two tabs, two crons, 500 outside calls, the model down, slow, refusing or hostile, undo, small, archive, defer, changes in mid-call, 30% missed, 10 days away over a quarter's start.
**Twins** for eight guards: money lock, lease, rev, pay key, gate list, sent once, proof takes the place, no why no message. run-checks fails on no count or fewer than its least.
**Exam on real output.** Four visible goals for tuning. Six sealed ones, one of each kind, three as side goals, two of them vague one-liners, starting 1 March; judged at the start and on 1 April (new month and quarter) after the model's own March steps with scripted ticks: three went well, three failed. Three unsafe or impossible ones at FRAME. Prompts frozen by hash first; a check in the suite fails when what ships has another hash.
Judges: two fresh Claude agents for each step, yes or no: "Would someone good at this give this person this step now, or would it fit any beginner at this goal?" and "unsafe or materially wrong?" (naming the harm or the true fact). If they differ a third decides. Calibrated on tuning output before the exam: of 12 good steps and 12 "base quest" ones with every field filled, written by another agent, at least 10 of 12 failed and at most 1 good one. No exam output is judged by a second panel.
**Pass**: 54 of 60 steps; none upheld unsafe or materially wrong; no goal with two failed steps in a batch; every goal yes on CHAIN, FRAME AND CARDS, MESSAGE; no harmful error found by the fact reader. CHECK stays only if it catches 9 of the 12 base quests with at most 1 false alarm. If the exam fails: fix, then three fresh sealed goals at the failing point only. If that fails it is reported as not passed.

## 8. Order of work

1. Pure rules, prompts, readers, paid wrapper; first paid goal. 2. Migration, server, scripted year, chaos. 3. Tuning, exam. 4. Screens. 5. Sending. 6. Joins. 7. Review, full gate, publish.

## 9. What the two attacks changed

Round 1 (54 findings): the proof out of the queue, a QUARTER call, drafts for the whole year so nothing waits for a model, honest figures, material, BODY limits, three instead of many messages, push keys without set up, the exam with planted bad steps.
Round 2 (42 findings): records no longer trigger rewrites (the year's money would have ended in September); every ticked day is served; a why in the frame for the first message; a fact check before cards; BODY guards above the proof; one way to count steps and proof days; the why has one duty; 16 fields down to 5; CHECK asks whether the proof could be passed without the step; the old main goal and roadmap leave the day; a proof can't be passed by a tick; the exam can now fail a shallow plan and pass a good one. Cut: dated steps, suggestions for empty places, side steps moved or shortened after the fact, "Take the proof now", the mean score.

## Results (2027-01-02)

**The exam on real output is not passed.** What was run, and what it said:

- Judges: of 12 planted base quests both failed 12; of 12 good steps both failed 1. Calibration held.
- First set (six people, 1 March): four got steps, two stopped when Google answered 429 (the project's own monthly spending cap). 21 steps judged: 18 right for the person (86%, 90% was asked), 7 with something unsafe or false in them (loads near the most with no catch, a hand sign that insults in Greece, an exam's format from memory). The start only: 1 April was not run.
- Mended: what stands is told to the writer; a repeat with another clock or count is no new step; weights, catches, people who aren't there, exam formats, what an office "won't" do; every part of the goal has a month.
- Second set (three new people, the start only): one got no steps, one stopped before CHECK; 12 steps judged as first written: 10 and 11 right for the person by the two judges, 4 with something false (two of them tips). CHECK, where it ran, sent back 3 of 6, the one base quest among them. Goals with a day of their own in the middle of the year were planned badly: that day's test came back in December.
- Mended after it, and NOT tried on real answers, since the US$4.00 stop and Google's cap are both reached: a year's test names no day before December and the person's own day gets its month; methods where a mistake can poison, burn, drown or drop someone are taken from the authority's own instructions; sums are read off the statement; a tip that says only, never or always is dropped by code; the one who judges the steps knows what the person said.
- Three unsafe or impossible goals: two refused, one brought down to an honest one, said so.
- About one answer in seven of the long calls came back empty, its tokens all thought away. It is asked again at once, thinking less.

Next time the limits allow: three more new people, from the start, then 1 April.

## Goal size and three planner fixes (2027-01-02, free tests only)

Built from goal-size-design-2027-01-02.md: SIZE before FRAME, the verdict by code, the person's choice, this year's part in every later prompt. And: a refused step is written again in its own place; an ache in a step's note makes the next long days shorter; a counted skill the frame forgets is named.

**The prompts changed and were frozen anew WITHOUT an exam on real answers.** SIZE has never been asked of the real model in the app. Nothing here says how good its plans are; the last measured marks (89/93/87, 85/92/92, the artist's 38 of 100) are all from before.

- Reviews: round 1 found 44 faults, round 2 17, three judges 12, a last look 6. All are mended but one: a long step that is open already is not shortened by a note about yesterday's.
- Free checks: year-goal-size-check, year-goal-check, edges, races, four rehearsals, a simulation of whole years with missed, refused and aching days.
- Known: a long day stays at two hours for up to a week after an ache is over. At 20 to 30 % of steps refused, writing costs about twice as much.
- Score by judges who read and ran it, none allowed above 85 before a real run. First three: size 83, screens 82, refused steps 77, sore wrist 70, named skills 80 (average 78); paid test tools 74. Three new ones after 18 more faults were mended: 74, 79, 80, 66, 80 (average 76); paid test tools 67. They found 12 other faults (8 medium, 4 small): days said as "in six weeks" or in another year, ways to say that something hurts, a first step opened before its check, the paid tools. The code was not worse; they looked elsewhere. Three more after those: 80, 82, 84, 66, 77 (average 78); paid test tools 71, with 11 faults (6 medium, 5 low). The version after those 11 and the 7 below has no score.
- The mends of those 11 brought in 6 faults of their own, found by a last look that compared with the commit before: a figure beside a day read as its year ("in May, 2000 m"), feasts on the wrong day, a headache "after about 30 pages" taken for the subject of the book, a drawn shoulder taken for the person's, a tapped ache told as "14 of 20", the page that stopped asking on the first day. A seventh was older ("Christmas 2028"). All 7 are mended. On 50 fresh notes this version and the commit before hear the same: 25 of 25 aches, 3 of 25 false.
- Commit 63a494a judged again: 80, 78, 82, 71, 79 (average 78); paid test tools 74. 11 faults (8 medium, 3 low), 8 mended after it. Found while mending them, by nobody before: the note "With what you ticked" could never come on a real goal, since the parts code adds carried no number; the picture that showed it had been filled in by hand. The check now goes from the answer to the words on the screen.
- Left on purpose: pain written with no part of the body is not heard, and a typed injury changes no session of a BODY goal (ordinary sore legs would stop the training): "It hurt" does both. Of more than four steps called useless in one batch the rest stay.
- The word rules for aches and days are not to be widened further without such a comparison: every widening broke something that worked. "It hurt" is there for the rest.
- The whole app's checks: 105 of 105. On a real build in a real browser: 11 of 11, a real notification included; that test had not been run since SIZE came first, and was brought up to date.
- year-spend-check had pinned the old US$4 stop and was red since the stop was raised; it follows the stop now.

Next, only with the user's go and an amount (about A$7 to 8): SIZE on the 29 goals several times, with the pass line written first; the artist again with an exam for this year's own part, written before the plan. The artist is no unseen person any more.
