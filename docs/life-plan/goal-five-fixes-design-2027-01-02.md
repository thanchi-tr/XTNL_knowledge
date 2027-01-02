# The five faults of the manager's half year: what was built

2027-01-03. On branch `year-goals-exam-c`, not live. The trial is in `year-goal-manager-trial-2027-01-02.md`.
Built with free tests only: **no prompt below has been tried on the real AI yet**.

## In short

| # | Fault in the trial | What is there now |
|---|---|---|
| 1 | The year's money for steps ran out long before December | The reader's own correction is used at once; a dull step goes back once at the most; batches are paced so there are steps in December |
| 2 | Whole skills were put off, though they only need time | One small thing a week may be started now, and each month brings cards of one thing kept for later |
| 3 | Long days held more than fits | "Ran out of time" after a step; said twice, days hold 70 % until things fit again |
| 4 | Some monthly tests couldn't be passed as written | A test hangs on what the person does; where their own record shows it can't be met, other words are offered, and they choose |
| 5 | The hardest part was taught least | The month says how a judgement is made, in order; its steps go through that order; the reader looks for it |

## 1. Money

- **The reader's correction is used at once.** Two blind judges on 19 recorded cases: 17 of 18 corrections put the fault right, 18 of 18 were sound. Only what could do harm is still written again by the writer first.
- **A dull step goes back once**, never when a later step starts from it, and never when money is short. Four of a batch at the most.
- **Pacing** (`purseOf` in `src/lib/year-goal.ts`): the months and quarters to come are set aside first. When the rest doesn't reach for every step, the main goal has one batch in each month before anything else; what is left after that is shared, a side goal at half the weight of the main one. The price of a step is learnt from what the goal's own steps did cost.
- **When money is short** a quarter's plan is read over once, not three times (the year's own plan still three times). Three goals' plans read three times each cost as much as all their steps. One step alone is not written again (it costs as much as six). Changed days, changed hours, an ache and days that hold too much are always written anew.
- **Days without a step of their own** take turns with what went well, this month's first, and the month's spare. Where few went well or nobody said, those nobody spoke of come too, then the hard ones. What hurt, was too easy, or wasn't got through never comes again that way. What is made is made once: there the days between go on with what comes next to show.
- **A body's session** on such a day is worked out like the written ones and run easy. It is never longer than its day where the goal's figure is no distance (a faster 5 km, a weight), and never under the shortest of the last four weeks. Before, a faster 5 km led to sessions of fourteen hours by December, and a runner of Sundays only withered to half a kilometre. A test whose figure is a weight or a time is no longer held against minutes of running: those goals had no test before July.
- Steps nobody can afford to read over are not begun. A goal set up in December for next year takes nothing from this one.
- **The limits are as they were**: US$9 a year for steps, US$12 in all, for one user over all goals.

A whole year, night by night, with answers as long and plans read as often as the real ones (`scripts/year-goal-money.ts`, no AI is called). Days of the main goal with a step of its own:

| Goals | Old code, at most | New code, same limits | Steps may use all of the US$12 |
|---|---|---|---|
| One goal, every day | 96 of 351, none after 11 April | 291 of 351, to the end of December | 349 |
| Main 4 days a week, two side goals | 39 of 194, none after 16 March | 102 of 194, to the end of December | 154 |
| Main every day, two side goals | 59 of 349, none after 6 March | 93 of 349, to December | 230 |
| Main every day, a runner and a language | not run | 79 of 349, to December; the runner gets from 5 to 21 km | not run |

"At most": the old code was run with plans counted as read once. A side goal has a step of its own on about a quarter to two fifths of its days, and some months have none.

So the steps last now, but with three goals the present limit can't pay for a new step every day. Letting the steps use all of the US$12 would more than double them in the worst case, and the whole year stayed under US$12 in that run. That is the user's choice to make, not the code's.

## 2. What is kept for later years

- **`early`** (FRAME): mostly nothing. At most one thing, only when it grows with the calendar alone and a later start can't make up for it. Once a week, 5 to 10 minutes, on the week's longest day; every fourth week it is looked back on. Shown before the goal starts, and can be unticked. Nothing with money or a signature in it. Never for a body or a habit.
- **`beside`** (MONTH): one topic of 4 or 5 cards from one thing kept for later, in turn, chosen by code. Main goal only. No step is for it.

## 3. Days that hold too much

"Too hard" is not "too long": 35 of the trial's 47 steps were called hard. So there is a tap of its own, "Ran out of time". Two of the last four, and not both of the last two finished: days hold 70 % (never under 30 minutes), and the waiting steps are written anew for that. The day after an unfinished step says to finish that one first if today's needs it. An ache comes first, and time is never taken off twice. Not for a body or a habit.

## 4. Tests that can't be passed

- At the source: SIZE, FRAME, YEAR, PLAN and MONTH may not let a test depend on what a source, a thing or another person may not have.
- While it runs: MONTH may offer other words, only when the person's own record says so, the thing isn't there to be had (not that it was hard), the words stand in a proof, no figure changes, and nothing about safety, time, help, or doing it from memory or in one go is touched. **The app never changes a test by itself.** Taken, every copy that is still ahead changes together, and the plan is not written again.

## 5. The hardest part

A rule that gave it more hours was dropped: the failed plan would have passed it. What was missing was the how. Now the month's method says in which order a judgement is made, steps go through that order on a case, the count is checked against the person's own record, and the reader sends back a bare "pick one". The first try of a proof and the last run before it are left out of this: there the person chooses alone on purpose.

## What the reviews found

Three reviews of the code above, each finding tried out before it counted: 32 in the first, 18 in the second, 10 in a short third. All are put right but one that only the real AI can answer: the prompts have to be examined on it again. The serious ones were all in a body's sessions, and one was older than this work:

- **After an ache.** Weeks of small sessions in pain counted as training, so the day after "well again" could bring the month's whole test. Now it starts again from half of what was done before the ache and takes as long as it hurt, a week at the least, to get back. In the first week there is no hard session and no test. While it hurts, sessions shrink to a quarter and stay there.
- **The day before a test** has no long or hard session, and a test waits a day after one.
- **"Another: it's too hard"** on a day of code's own gives 70 % of the session, run easy. It gave the same one back.
- The week's long day always has its share left ("Long run, 0 km").
- The weekly small thing for a later year is refused when it tells the person to spend, in any common words, and no longer when it only guesses about money.

`scripts/year-goal-days.ts` lives 240 years of a body and a few of the other kinds day by day: no single day shows such faults. Each fix was taken out again to see its test fail.

Still so: a body goal whose days all lie beside another body goal's hard days stays easy and holds its distance, so its tests stop opening when they ask for more. The app knows an ache by the sessions made small for it: one with none of them is not seen.

## What no fix here reaches

Nobody but the person checks the work. That is most of the gap to a tutor (72 against the app's 48).
