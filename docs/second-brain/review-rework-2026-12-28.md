# Daily review rework (2026-12-28)

The user: "optimised the scoring system (daily review), improve the retry system. Make sure the idea, field, collection is properly group and have level, it follow abhingause curve base repetition", and "design a quick log system where a question can be summarise using 2-4 words. this is to ensure usebility ( easy to use) make revoew easy too".

No database change: every rule below reads columns that exist.

## 1. Spacing: the forgetting curve decides (core)

R(t) = 0.9^(t / S). S, the days a card is remembered at 90%, is `baseline(level) x Idea.ease`. So `ease` is the card's own memory strength against its level's normal interval.

- On-time clean recall: next interval is the next level's, as before (`ease` x 1.02, up to 1.8).
- Late clean recall: S grows by how low R had fallen: S' = S x (1 + (rung ratio - 1) x G), G = (e^(1.02(1-R)) - 1) / (e^0.102 - 1). `ease` may reach 4 this way; above 1.8 it eases back 10% per on-time recall.
- Miss (first of a due cycle): S falls to max(1, min(0.3 S, 2((S+1)^0.3 - 1))) days: L1 to L3 1 d, L4 2 d, L7 3 d, L12 7 d, L20 19 d. A right retry comes back after that.
- Rebuilding: while `ease` < 0.7 a clean recall triples S (never past the level's own interval) and holds the level (rise kind `recover`). Then rises resume.
- From L8 two clean recalls raise a level; the first comes back after the full interval, no longer half of it (kind `confirm`).

## 2. Levels and lateness

- A late right answer after the nightly job took levels: levels and points come back, the interval grows, but the level does not rise this time (kind `late`). One level behind an on-time answer.
- A second miss within 6 hours of the day's lapse is a retry, even across 04:00.
- Domain level: also "held by five": k = the level of the 5th-best live idea; if k < 12 the Domain's level is at most max(1, k). Fewer than five live ideas: at most 1. No live ideas: 0.

## 3. Score

- A relearn or a rebuild pays 0.3 of the price (points and mastery points). Missing a card never pays more than recalling it that day.
- The day's score is first-try recall: cards right on their FIRST answer that day / distinct cards answered. "Recall today 13 of 15"; 30 days against the 90% target.
- The quest counts distinct cards, not answers.
- The session's points are net: gains, given back, taken.
- Phone answers obey the same due check as the web.

## 4. Retry

- RETRY_GAP = 4 other cards between a miss and its retry; more due cards are pulled in as spacers. None left: it is kept as "to retry", not asked at once.
- Retries survive leaving and reloading: today's missed cards are loaded again as retries.

## 5. Grouping

Two words everywhere: Field, and Topic (a Domain). Collections (Book, Actionable, Proposal) get a level worked out when read. An idea can be moved; a Topic or Field renamed; two Topics merged.

## 6. Quick log

Every idea has a label of 2 to 4 words (`Idea.title`). It names the subject and never gives the answer away. You can log an idea by typing only 2 to 4 words.

## Settled by the review of the change (2026-12-28)

- Levels are never forgotten faster than at ease 0.6: a miss brings a card back in days, but does not make weeks away cost it five levels.
- Only a first miss pulls due cards in to fill the gap; a retry missed again waits for the recap, so a session can't keep growing.
- An idea archived, deleted, moved or merged away leaves no "Fell from" on its Topic (leveling.ts levelsAfterMove).
- A few words the model answers with nothing usable, twice, are left for the user ("Add an answer"): no third paid call.
- A short question typed without its mark ("what is inflation") waits for an answer, like one with it.
- Collections sit under Fields on the Brain home, with their level.
