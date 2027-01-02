# Evidence for simulating one adult beginner, 2D digital art, one year

Gathered 2027-01-02 by web search.

How each line was checked:
- **[page]** = the source page itself was opened and read (through a fetch tool that summarises it).
- **[abstract]** = only an abstract, repository record or listing was read.
- **[second-hand]** = seen only in a search summary or another author's quotation; the original was not opened.
- **[model]** = worked out here from stated assumptions. Not a finding.
- **[guess]** = no good evidence found; a judgement in line with trade opinion.

## 1. Hours to "junior, could be hired"

**No controlled study was found that measures hours from adult beginner to hireable artist, in total or per skill.**

| Source | What it says | Check | Trust |
|---|---|---|---|
| Game Developer article | 20 h a week for 6 months (about 520 h) takes someone from nothing to "a beginner"; no figure for junior or per skill | [page] | low, one author's opinion |
| ImagineFX 2015, "Become a pro in 10,000 hours" | one artist got a first junior concept job after roughly 7,000 h | [second-hand], page refused access | low, one anecdote |
| officeconsumer.com | 2,000-4,000 h of focused drawing before work looks professional, credited to art educators | [second-hand], credit not verified | very low |
| New Masters Academy | two-year full-time course at 35-40 h a week; about 2,500-3,800 h at an assumed 36-48 weeks a year | [second-hand] + [model] | moderate for the workload; does not show graduates are hireable |
| Classical ateliers (Florence, Cecil; Safehouse gives 30-40 h a week) | about three years full time; about 3,200-4,300 h at an assumed 36 weeks a year | [second-hand] + [model] | moderate for the workload, different trade goal |
| Noah Bradley's own account | hobbyist about 2003, career choice 2006, first paid work about 2009-10; no hours given | [page] | anecdote |

**Working range: 2,000-4,000 h, centre 3,000. Plausible outer range 1,500-7,000. [guess]**

### Split by skill area [guess, all rows]

| Area | Hours to junior |
|---|---|
| Construction and form | 250-500 |
| Perspective | 150-350 |
| Figure and anatomy | 400-800 |
| Value and light | 150-300 |
| Colour | 150-300 |
| Composition | 150-300 |
| Digital painting and software | 300-600 |
| Character design | 250-500 |
| Props and environments | 250-500 |
| **Sum** | **2,050-4,150** |

The split was chosen to add up to the working range, so the sum does not confirm it. The areas overlap (a character painting trains figure, value and colour). Someone who specialises can go lighter on one of the last two rows.

### Shape of the curve

- Newell and Rosenbloom 1981: a power function fitted all 15 data sets better than an exponential. [second-hand]
- Heathcote, Brown and Mewhort 2000: over 40 data sets, the exponential fitted better in every unaveraged set; the power law is partly an effect of averaging. [second-hand]
- For ONE person the exponential is therefore the better-supported form.
- Both laws describe speed on a single repeated task. Using them for quality of artwork is an assumption. No published rate constant for drawing was found.

### Share of the way from beginner to junior [model]

- Power: share = (h / H)^b
- Exponential: share = (1 - e^(-h/T)) / (1 - e^(-H/T))
- H = hours to junior. All parameter values are [guess].

| Hours | Exp., H 3000, T 1000 | Exp., H 3000, T 1500 | Power, H 3000, b 0.5 | Power, H 3000, b 0.7 | Power, H 3000, b 0.4 | Use: range (centre) |
|---|---|---|---|---|---|---|
| 100 | 10% | 7% | 18% | 9% | 26% | 7-26% (14%) |
| 200 | 19% | 14% | 26% | 15% | 34% | 14-34% (22%) |
| 300 | 27% | 21% | 32% | 20% | 40% | 20-40% (28%) |
| 400 | 35% | 27% | 37% | 24% | 45% | 24-45% (34%) |
| 600 | 48% | 38% | 45% | 32% | 53% | 32-53% (43%) |

The range covers curve shape only, at H = 3,000. With b 0.5, moving H to 2,000 or 4,000 shifts 300 h to 39% or 27%, and 600 h to 55% or 39%.

"Share" is distance travelled, not an exam mark and not a chance of being hired.

### Drawing studies and individual spread

- Chamberlain et al. 2021: 42 art students, an introductory drawing course, three measurements over five months; representational drawing improved. The record gives no hours or effect size. [abstract]
- Schlegel et al. 2015: 17 taught against 18 untaught undergraduates, about three months; observational figure sketching improved, perceptual ability did not change significantly. One summary gives 11 weeks at 4 h (about 44 taught hours). [second-hand]
- So tens of taught hours bring a measurable gain. That says nothing about how near it is to junior.
- Macnamara et al. 2014: deliberate practice explains 26% of variance in games, 21% music, 18% sports, 4% education, under 1% professions; later authors dispute this as too low. [second-hand] People with equal hours will differ widely.

## 2. Keeping and losing: facts against skill

### Facts

Savings on relearning after one learning session (Murre and Dros 2015, Table 3) [page]:

| Gap | Ebbinghaus 1880 | Dros 2015 |
|---|---|---|
| 20 min | 58% | 47% |
| 1 hour | 44% | 37% |
| 9 hours | 36% | 28% |
| 1 day | 34% | 32% |
| 2 days | 28% | 23% |
| 6 days | 25% | 17% |
| 31 days | 21% | 4% |

High trust for the shape. Limits: one person in each study, nonsense syllables, and "savings" is relearning time saved, not percent recalled. Meaningful, reviewed material should fade more slowly.

**Cepeda et al. 2008** (over 1,350 people, facts): the best gap between two study sessions was about 20-40% of a 1-week test delay, falling to about 5-10% of a 1-year delay. [abstract] High trust for facts; not tested on drawing.

### Skill

- **2025 meta-analysis, Psychological Bulletin** (1,344 effects, 457 reports): loss grows about 0.08 SD a month for accuracy and 0.06 for speed and mixed measures. Half of the initial gain is gone after about 6.5 months (accuracy), 11 (mixed), 13 (speed). [abstract] Best available number.
- **Arthur et al. 1998**: loss from d about -0.1 within a day to about -1.4 after more than 365 days without use; physical tasks lose less than cognitive by close to half an SD; accuracy tasks d -1.00 against speed -0.32. [second-hand] The table by interval could not be read. The "92%" quoted with it is best taken as a place in the distribution, not as 92% of skill kept (this reading is mine).
- **Fleishman and Parker 1962**: continuous tracking skill kept very well over gaps of up to 24 months. [second-hand] A NASA review warns that the advantage of continuous over procedural tasks may be superficial.

Share of the GAIN lost with no practice [model: exponential decay, half-life 6.5-13 months]:

| Gap | Skill lost | Facts: first-learning savings lost |
|---|---|---|
| 1 week | 1-2% | 75-83% (6 days) |
| 4 weeks | 5-9% | 79-96% (31 days) |
| 12 weeks | 14-26% | no data point |

The two columns use different measures. Compare the direction, not the exact ratio.

**No retention study of drawing skill was found.** Drawing mixes motor control (slow loss), accuracy judgement (middling) and rules or software steps (closer to facts). Applying the skill half-life to it is a [guess].

### Spacing and skill

- Donovan and Radosevich 1999: 63 studies, 112 effects, mean weighted effect 0.46 for spaced over massed practice. [second-hand]
- Motor subset: 40 effects, mean d 0.76, as reported by a later piano study. [page for the later study]
- The benefit shrinks as tasks become more complex. [second-hand] Exact values by complexity were not verified.
- The piano study itself found no spacing effect, at lags of only 0-15 minutes. [page]
- Expect a clear spacing gain for simple drills and a small or uncertain one for whole paintings.

## 3. Feedback and self-correction

- **Wisniewski, Zierer and Hattie 2020** (435 studies) [page]: overall d 0.48 (0.44-0.51). Reward or punishment only 0.24; corrective 0.46; high-information 0.99 (0.82-1.15). Physical outcomes 0.63 (0.34-0.92, k = 19). 17% of effects were negative. Very mixed results (I-squared 83%).
- **Self-assessment meta-analysis (Yan et al. 2021)**: g 0.66 when others also give explicit feedback, 0.21 when they do not. [second-hand]
- **Peer assessment meta-analysis**: peer g 0.31, self g 0.23, no significant difference. [second-hand]
- **New York arts classes, randomised**: criteria-based self and peer assessment d 0.26 across dance, music, theatre and visual art. [second-hand] Nearest to this case, but school pupils.

Trust: high that feedback helps, moderate on size, low on size for adult drawing.

Value of one practice hour, set against an hour with informed critique = 1.0 [guess; no study gives this conversion]:

| Condition | Multiplier |
|---|---|
| Regular critique from a skilled artist | 1.0 |
| Self-correction against a reference or checklist | 0.7-0.9 |
| Practice with no check | 0.5-0.75 |

## 4. How much of a planned session is spent on task

**No study was found that logs planned against actual practice time for working adults learning art.** Nearest evidence:

- Rosen et al. 2013: 263 school and university students watched for 15 minutes at home; about 65% of the time on schoolwork, under 6 minutes before switching. [second-hand; the 65% is from a press article]
- Wong et al. 2022, meta-analysis: about 30% off-task thought during educational activities. [second-hand]
- Exercise programmes, older adults in trials: on average 80% of prescribed sessions done, range 60-98%. [second-hand] Trial volunteers, so probably flattering.
- Buehler et al. 1994: thesis predicted at 33.9 days, took 55.5; about 30% finished within their prediction. [second-hand] Shows optimism in planning, not focus.

| Quantity | Range | Basis |
|---|---|---|
| On task within a session that happens | 65-85%, centre 75% | floor from Rosen; the top assumes hands-on drawing holds attention better [guess] |
| Planned sessions that happen | 60-85%, centre 75% | borrowed from exercise [guess] |
| Both together | 39-72%, centre 56% | product [model] |

**For this trial** the person is stated to learn and revise on time, so sessions held = 100%. Apply only the 65-85% within-session factor. Do not also deduct the 30% for mind wandering: it overlaps with off-task time.

## What could not be confirmed

- Full text of Arthur 1998, Donovan and Radosevich 1999, and Heathcote 2000 came back unreadable or empty.
- Clock hours for concept-art schools (FZD, Gnomon, ArtCenter) were not found.
- Nothing measured supports the per-skill hours, the curve parameters for art, or the feedback multipliers.

## Sources

- Game Developer: https://gamedeveloper.com/art/tools-resources-and-strategies-to-world-class-concept-art-skills
- ImagineFX: https://www.pressreader.com/australia/imagine-fx/20151106/282879434620528
- officeconsumer.com: page titled "how long does it take to become an illustrator w examples faqs"
- New Masters Academy: https://go.nma.art/2-year
- Florence Academy: https://www.florenceacademyofart.edu/?p=33870
- Charles Cecil Studios: https://charlescecilstudios.com/full-time/
- Safehouse Atelier: https://thesafehouseatelier.blogspot.ca/
- Noah Bradley: https://noahbradley.com/how-i-became-an-artist/
- Newell and Rosenbloom 1981, chapter: https://www.taylorfrancis.com/books/9781315712796/chapters/10.4324/9781315712796-11
- Power law of practice, overview: https://en.wikipedia.org/wiki/Power_law_of_practice
- Heathcote et al. 2000: https://link.springer.com/article/10.3758/BF03196105
- Chamberlain et al. 2021: https://research.gold.ac.uk/id/eprint/25885
- Schlegel et al. 2015, Dartmouth summary: https://home.dartmouth.edu/news/2015/07/dartmouth-study-shows-taking-art-course-rewires-your-brain
- Macnamara et al. 2014: https://pubmed.ncbi.nlm.nih.gov/24986855/
- Murre and Dros 2015: https://pmc.ncbi.nlm.nih.gov/articles/PMC4492928
- Cepeda et al. 2008: https://pubmed.ncbi.nlm.nih.gov/19076480/
- Skill decay meta-analysis 2025: https://ifp.nyu.edu/2025/meta-analyses-systematic-reviews/bul0000481/ (PubMed 40455501)
- Arthur et al. 1998, quoted at: https://www.econlib.org/archives/2016/01/forgetting_the.html
- Skill retention review citing Fleishman and Parker (MITRE): https://www.mitre.org/sites/default/files/2021-11/pr-16-3426-lessons-lost-the-doing-review-skill-retention-research.pdf
- NASA retention review: https://ntrs.nasa.gov/api/citations/19730001425/downloads/19730001425.pdf
- Donovan and Radosevich 1999: https://www.gwern.net/docs/spaced-repetition/1999-donovan.pdf
- Piano spacing study: https://pmc.ncbi.nlm.nih.gov/articles/PMC5553926
- Wisniewski et al. 2020: https://pmc.ncbi.nlm.nih.gov/articles/PMC6987456
- Yan et al. 2021, self-assessment: https://informahealthcare.com/doi/full/10.1080/02602938.2021.2012644
- Peer assessment meta-analysis: https://link.springer.com/article/10.1007/s10648-019-09510-3
- Arts formative assessment, New York: https://core.ac.uk/download/230538326.pdf
- Rosen et al. 2013, summary: https://www.fullerton.edu/learn/interesting-articles/multitasking-while-studying.php
- Wong et al. 2022: https://experts.umn.edu/en/publications/task-unrelated-thought-during-educational-activities-a-meta-analy/
- Exercise adherence review 2022: seen in search results only; the exact paper was not pinned down
- Buehler et al. 1994: https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf
