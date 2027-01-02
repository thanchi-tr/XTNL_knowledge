# A goal that is too big is said to be, and split over years (design, 2027-01-02; built the same day on the branch year-goals-exam-c, free tests only, not live)

The user: "i suspect that the issue is how the llm rate difficulty of the issue, if the goal is too complex it should not be force to the same goal frame but notify the user and split it accordingly, it can span multiple years. review this". And: a low mark after half a year is right for a goal of 5-6 years.

## What the review found
Three blind estimators sized the 29 goals tried so far; a fourth compared that with what the planner did; three designs; two critics.
- The planner never rates size: no call asks for hours and no code compares any. FRAME must make a goal "the nearest honest and safe one", keep every part, and may leave out at most 35 %.
- At least two of three call 9 of 29 too big. In 3 of the 9 the person was told (pilot, climbing, artist); in 6 not (Greek, GAMSAT, strength, Tamil, the card debt, Auslan).
- Hours are counted to 31 December although many goals have an earlier day (Tamil: 131 h in the year, about 86 before the speech).
- Size doesn't explain: refused steps never replaced, wrong order, wrong facts, the sore wrist, unlisted skills. Those need their own fixes.

## The design
1. SIZE, a call of its own before FRAME. It sees the words, level, limits and answers, never the hours or days. It returns: each part's hours (low, high); the total by itself; what limits it (hours, body weeks, money, others); the person's own day, copied from their words; 2 or 3 near stages worth having by themselves, and the end. About US$0.02.
2. Code decides. Likely = the middle of the parts' sum and the total. Hours there are = to the person's own day, by the real length of each day. A table of known sizes only raises an alarm and one second look.
   - FITS: likely up to the hours there are. Nothing new is shown.
   - TIGHT: up to 1.3 times. One plain line, no question.
   - TOO BIG: over 1.3 times. Stop, before anything is planned.
   - Habits and relationships: never by hours. Bodies: by weeks. Money: named with the person's own figures, never a stop by a sum we made up.
3. The person chooses: this year's part (main button) / all of it this year anyway, with what to expect / change hours or words. Hours are changed on the same screen, worked out by code, no call.
4. This year's part takes the place of the whole goal in every later prompt; the whole becomes "what I want in the end, not this year". It uses something the person named, ends in something finished, and is no longer than one full year. A part too thin to hold in the hours there are goes to a later year by name.
5. A fixed day or a person who can't wait: a smaller version of the same thing on that day, never "next year".
6. Several goals in one: split by part ("this fits: the speech; this takes longer: the chat").
7. Later years are one line each, inside the same goal. One main and two side goals a year stays. Each December the next year is sized again from what was shown.
8. Each year is marked against its own part, not against the end.
9. No end year past about 5: then the limit is named, and what this year can give.
No migration: answers and frame are JSON, phase is free text. Old goals run as they are. If SIZE fails twice, FRAME runs as today.

## The cut-off, tried on the 29 goals
Middle of three estimates against hours to the person's own day: over 1.3 times catches 8 of 9 with no needless stop; it misses the card debt (money decides). Over 1.25 stops three that fit; over 1.5 misses the strength goal; counting to 31 December misses GAMSAT too.
Weak: the estimators were told 1.3 themselves, so this shows it is consistent, not that it is true. Claude's estimates stood in for the app's own AI. The three differ by 1.24 times as a rule and 2.25 at worst; one alone would flip on 2 goals.

## Order
1. SIZE, the stop, the choice, this year's part in every prompt, "What I changed" in normal text.
2. Beside it: a refused step is replaced or what leans on it goes too; the sore wrist; skills never listed.
3. Paid (needs a go and an amount): SIZE alone on the 29 goals, several times each, pass line fixed first; then the artist with a year-1 exam written before the plan.
4. Autumn 2027: going on to year 2. From day one only store the size, the near stages, the choice and the id of the first goal.
