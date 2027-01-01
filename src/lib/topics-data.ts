/**
 * The 24 topics of the collection, as data: names, ranks, the words that lead to a topic, and eight objects each. topics.ts
 * reads it; no client file may import either (a check walks them). Put together once from the drawings' own files and the
 * word lists that were tried on 338 names; from here on this file is the source.
 *
 *   words   lower case, no accents. A word has ONE owner in the whole file. "path" is matched last of all
 *   not     phrases that hold a word of this topic and mean something else: only that word is passed over
 *   pieces  five found in chests, then three won by doing, in this order. The shelf pictures are cut in this order
 *   TRAPS   phrases that mean another topic than their words do; "none": the whole phrase is passed over
 *   WEAK    words looked at only when nothing else in the text matched
 *
 * An id is stored in rows and receipts: add at the end, never rename or remove one (scripts/collection-check.ts holds the list).
 */
import type { TopicId } from "./collection-types";

export interface PieceData {
  id: string;
  name: string;
  how: "chest" | "doing";
  /** At most 100 letters. */
  fact: string;
}
export interface TopicData {
  id: TopicId;
  name: string;
  /** What its objects are made of, and what they are in the second finish. */
  wood: string;
  stone: string;
  ranks: readonly [string, string, string, string, string, string];
  words: string;
  not: string;
  pieces: readonly PieceData[];
}

export const TOPICS: readonly TopicData[] = [
  {
    id: "money", name: "Money and markets", wood: "Agarwood", stone: "Malachite",
    ranks: ["Saver", "Budgeter", "Planner", "Investor", "Analyst", "Portfolio Manager"],
    words: "money, finance, financial, personal finance, corporate finance, investing, investment, investments, investor, stock market, stocks, shares, dividend, dividends, bonds, etf, etfs, index fund, index funds, mutual fund, portfolio, trading, trader, forex, options trading, futures trading, technical analysis, fundamental analysis, crypto, cryptocurrency, bitcoin, budget, budgeting, savings, savings account, pension, superannuation, retirement fund, mortgage, loan, loans, debt, credit card, credit score, interest rate, interest rates, compound interest, inflation, economics, economy, microeconomics, macroeconomics, econometrics, monetary policy, accounting, accountant, bookkeeping, tax, taxes, tax return, taxation, audit, valuation, balance sheet, cash flow, banking, investment banking, fintech, wealth, cfa, cpa, acca, frm exam, net worth, emergency fund, central bank, exchange rate, options pricing, options and futures, fund manager, black-scholes, letters to shareholders, pay, bill, bills, bank, insurance, invest, house deposit, debts, derivatives pricing, derivatives trading, salary, expenses, financial modelling, financial model",
    not: "soup stocks, chicken stocks, laughing stocks, chemical bonds, hydrogen bonds, covalent bonds, ionic bonds, family bonds, budget hotel, budget airline, budget recipes, energy audit, security audit",
    pieces: [
      { id: "piggy-bank", name: "Piggy bank", how: "chest", fact: "Money that grows 7 percent a year doubles in about 10 years." },
      { id: "coin-purse", name: "Coin purse", how: "chest", fact: "Before clothes had sewn-in pockets, people in Europe carried coins in purses hung from the belt." },
      { id: "gold-bars", name: "Gold bars", how: "chest", fact: "Gold is so dense that a central bank bar, about the size of a brick, weighs around 12.4 kilograms." },
      { id: "safe", name: "Safe", how: "chest", fact: "Fireproof safes have a filling that gives off steam when hot, which keeps the papers inside cool." },
      { id: "coin-stack", name: "Coin stack", how: "chest", fact: "Grooves were cut into the edges of coins so people could see if any silver had been clipped off." },
      { id: "coin-balance", name: "Coin balance", how: "doing", fact: "The pound of money began as a weight: 240 silver pennies were made from one pound of silver." },
      { id: "bull", name: "Market bull", how: "doing", fact: "A long rise in prices is called a bull market, a name traders have used since the early 1700s." },
      { id: "bear", name: "Market bear", how: "doing", fact: "A bear market is usually counted from a fall of 20 percent or more below the last high." },
    ],
  },
  {
    id: "business", name: "Business and sales", wood: "Macassar ebony", stone: "Banded onyx",
    ranks: ["Trainee", "Seller", "Dealmaker", "Team Lead", "Founder", "Chief Executive"],
    words: "payroll, business, businesses, business plan, business model, small business, startup, startups, entrepreneur, entrepreneurs, entrepreneurship, founder, sales, selling, salesperson, sales call, sales pitch, pitch deck, cold call, cold calls, cold calling, cold email, prospecting, lead generation, leads, crm, client, clients, client meeting, customer, customers, customer service, customer success, marketing, digital marketing, content marketing, email marketing, seo, advertising, branding, market research, negotiation, negotiating, management, project management, product management, operations management, supply chain, logistics, procurement, ecommerce, e-commerce, online store, retail, wholesale, b2b, mba, consulting, consultant, stakeholder, stakeholders, kpi, kpis, okr, okrs, human resources, recruitment, recruiting, invoice, invoices, invoicing, proposal, quotation, revenue, franchise, freelancing, side hustle, scrum, six sigma, case interview, job interview, interview, promotion, promoted, cv, cover letter, resume, networking, presentation, presentations, public speaking, speech, slides, sell, career, job application, meeting, meetings",
    not: "time management, pain management, weight management, waste management, database management, memory management, marriage proposal, research proposal, thesis proposal, show business, none of my business, sales tax",
    pieces: [
      { id: "briefcase", name: "Briefcase", how: "chest", fact: "Double-entry bookkeeping, set out in a book printed in 1494, is still how companies keep accounts." },
      { id: "price-tag", name: "Price tag", how: "chest", fact: "Fixed prices spread through shops in the 1800s; before that, most buyers haggled over each item." },
      { id: "counter-bell", name: "Counter bell", how: "chest", fact: "A counter bell needs no power: pressing the button makes a small hammer strike the metal dome." },
      { id: "telephone", name: "Desk telephone", how: "chest", fact: "On most dial phones each number was sent as clicks: dialing 5 broke the current five times." },
      { id: "megaphone", name: "Megaphone", how: "chest", fact: "A plain cone makes a voice carry farther by steering the sound forward instead of letting it spread." },
      { id: "cash-register", name: "Cash register", how: "doing", fact: "James Ritty, who ran a saloon in Ohio, patented a cash register in 1879 to stop staff stealing." },
      { id: "shopfront", name: "Shopfront", how: "doing", fact: "A shop awning does more than decorate: its shade keeps sunlight from fading the goods on show." },
      { id: "container-ship", name: "Container ship", how: "doing", fact: "In 1956 one of the first container ships, the Ideal X, left the port of Newark with 58 containers." },
    ],
  },
  {
    id: "tech", name: "Computing and AI", wood: "Bog oak", stone: "Labradorite",
    ranks: ["Tinkerer", "Coder", "Builder", "Engineer", "Architect", "Inventor"],
    words: "computing, computer, computers, computer science, programming, programmer, coding, code review, coder, software, software engineering, developer, web development, app development, frontend, front-end, backend, back-end, full stack, devops, python, javascript, typescript, java, rust, golang, c++, c#, php, html, css, sql, react, node.js, next.js, django, git, github, api, apis, algorithm, algorithms, data structures, leetcode, database, databases, machine learning, deep learning, artificial intelligence, ai, llm, neural network, neural networks, computer vision, natural language processing, prompt engineering, data science, data engineering, big data, cloud computing, aws, azure, docker, kubernetes, linux, operating systems, cybersecurity, cyber security, ethical hacking, cryptography, robotics, robot, arduino, raspberry pi, microcontroller, compiler, debugging, unit tests, ccna, comptia, data scientist, gaming pc, blender 3d, code, app, bug, excel, spreadsheet, website, laptop, language model, vibe coding",
    not: "python snake, ball python, monty python, java coffee, remove rust, rust stains, developer solution, property developer, chain react, computer desk, child developer, computer glasses",
    pieces: [
      { id: "mouse", name: "Computer mouse", how: "chest", fact: "The first computer mouse, built in 1964, was a small wooden box that rolled on two metal wheels." },
      { id: "floppy-disk", name: "Floppy disk", how: "chest", fact: "The first floppy disks, from 1971, were 8 inches wide and held only about 80 kilobytes." },
      { id: "computer", name: "Desktop computer", how: "chest", fact: "In 1947 engineers found a real moth stuck in a computer and taped it into their logbook." },
      { id: "game-controller", name: "Game controller", how: "chest", fact: "Tennis for Two, a game from 1958, was played on an oscilloscope with hand-held controllers." },
      { id: "punched-card", name: "Punched card", how: "chest", fact: "Punched cards told looms which pattern to weave in the early 1800s, long before they fed computers." },
      { id: "chip", name: "Computer chip", how: "doing", fact: "A processor the size of a fingernail can hold billions of tiny switches called transistors." },
      { id: "robot", name: "Robot", how: "doing", fact: "The word robot comes from a Czech play of 1920, and is based on a word for forced labour." },
      { id: "robot-arm", name: "Robot arm", how: "doing", fact: "The first factory robot arm started work in 1961 at a car plant, lifting hot metal parts." },
    ],
  },
  {
    id: "maths", name: "Maths and logic", wood: "Karelian birch", stone: "White marble",
    ranks: ["Counter", "Solver", "Reasoner", "Prover", "Theorist", "Mathematician"],
    words: "maths, math, mathematics, mathematical, mathematician, arithmetic, mental arithmetic, times tables, multiplication, long division, fractions, decimals, percentages, algebra, linear algebra, abstract algebra, equations, quadratic equations, simultaneous equations, polynomials, logarithm, logarithms, geometry, trigonometry, trig, calculus, precalculus, derivative, derivatives, integrals, differentiation, differential equations, vectors, matrix, matrices, eigenvalues, topology, number theory, prime numbers, set theory, group theory, graph theory, game theory, combinatorics, permutations, probability, statistics, bayesian, regression analysis, hypothesis testing, theorem, theorems, proofs, mathematical proof, logic, formal logic, propositional logic, logic puzzle, logic puzzles, truth table, truth tables, discrete maths, discrete math, real analysis, complex analysis, complex numbers, numerical analysis, linear programming, sudoku, maths olympiad, gcse maths, sat math, geogebra, abacus, chess",
    not: "financial derivatives, credit derivatives, chemical equations, the matrix, cell differentiation, product differentiation, extracellular matrix, matrix organisation, logic board, network topology, dental calculus, viral vectors, disease vectors",
    pieces: [
      { id: "abacus", name: "Abacus", how: "chest", fact: "The word calculate comes from the Latin for pebble, because people once counted with small stones." },
      { id: "set-square", name: "Set square", how: "chest", fact: "A triangle with sides of 3, 4 and 5 always has a perfect right angle, a trick builders still use." },
      { id: "protractor", name: "Protractor", how: "chest", fact: "A circle has 360 degrees, a choice usually traced to Babylonian astronomers who counted in sixties." },
      { id: "tower-of-hanoi", name: "Tower of Hanoi", how: "chest", fact: "Moving a tower of 64 discs by the rules takes more than 18 billion billion moves." },
      { id: "die", name: "Die", how: "chest", fact: "The numbers on opposite faces of an ordinary six-sided die add up to seven." },
      { id: "compasses", name: "Pair of compasses", how: "doing", fact: "At 18, Gauss proved that a regular 17-sided shape can be drawn with only compasses and a ruler." },
      { id: "trefoil-knot", name: "Trefoil knot", how: "doing", fact: "The trefoil is the simplest knot in a closed loop that can never be undone without cutting." },
      { id: "dodecahedron", name: "Dodecahedron", how: "doing", fact: "Only five convex solids have identical regular faces meeting alike at every corner; this is one." },
    ],
  },
  {
    id: "science", name: "Science", wood: "Green sandalwood", stone: "Fluorite",
    ranks: ["Observer", "Lab Hand", "Experimenter", "Investigator", "Researcher", "Lead Scientist"],
    words: "science, sciences, physics, chemistry, biology, biochemistry, microbiology, genetics, genome, botany, zoology, ecology, evolutionary biology, natural selection, neuroscience, biotechnology, thermodynamics, electromagnetism, quantum, relativity, optics, kinematics, newtonian, inorganic chemistry, physical chemistry, analytical chemistry, chemical reaction, chemical bonding, periodic table, stoichiometry, titration, spectroscopy, chromatography, photosynthesis, mitosis, meiosis, molecule, molecules, atoms, enzyme, enzymes, bacteria, laboratory, lab report, lab notebook, microscope, petri dish, pipette, test tube, hypothesis, scientific method, scientific paper, stem cell, dna, rna, crispr, particle physics, nuclear physics, fluid mechanics, food web, science fair, entomology, scientist, lab",
    not: "science fiction, social science, sports science, library science, management science, quantum computing, quantum leap, chemistry with my partner",
    pieces: [
      { id: "conical-flask", name: "Conical flask", how: "chest", fact: "Its sloping sides and narrow neck let a liquid be swirled fast without spilling." },
      { id: "magnet", name: "Horseshoe magnet", how: "chest", fact: "Cut a magnet in half and each half has its own north and south pole." },
      { id: "burner", name: "Bunsen burner", how: "chest", fact: "Opening the air hole turns a soft yellow flame into a hotter blue one." },
      { id: "pea-pod", name: "Pea pod", how: "chest", fact: "Gregor Mendel found the first rules of heredity by growing about 28,000 pea plants." },
      { id: "glass-prism", name: "Glass prism", how: "chest", fact: "A prism bends violet light more than red, which spreads white light into a band of colours." },
      { id: "microscope", name: "Microscope", how: "doing", fact: "Antonie van Leeuwenhoek saw bacteria in the 1670s with a microscope that had only one lens." },
      { id: "retort", name: "Glass retort", how: "doing", fact: "Vapour rises from the bulb, cools in the long neck and drips out as a purer liquid." },
      { id: "dna", name: "DNA model", how: "doing", fact: "Stretched out, the DNA in one human cell would be about two metres long." },
    ],
  },
  {
    id: "space", name: "Space and the Earth", wood: "Silver harewood", stone: "Lapis lazuli",
    ranks: ["Stargazer", "Sky Watcher", "Field Observer", "Surveyor", "Astronomer", "Mission Lead"],
    words: "outer space, space exploration, space science, space station, space mission, space telescope, spacewalk, astronomy, astrophysics, cosmology, astronaut, spacecraft, spaceflight, rocket science, rocketry, rocket, satellite, satellites, orbit, orbital mechanics, solar system, planet, planets, planetary science, galaxy, galaxies, stargazing, star map, night sky, constellation, constellations, telescope, observatory, black hole, black holes, exoplanet, exoplanets, meteor shower, lunar, eclipse, moon phases, comet, asteroid, earth science, earth sciences, geology, geography, geophysics, volcano, volcanoes, earthquake, earthquakes, seismology, plate tectonics, mineralogy, minerals, fossil, fossils, palaeontology, paleontology, oceanography, meteorology, climate science, climatology, atmospheric science, glacier, glaciers, cartography, gis, remote sensing, hydrology, astrophotography, stars",
    not: "lunar new year, satellite office, satellite tv, rocket salad, rocket stove, fossil watch, galaxy phone, galaxy watch, eclipse ide, vitamins and minerals, comet cleaner, orbit sprinkler",
    pieces: [
      { id: "rocket", name: "Rocket", how: "chest", fact: "A rocket carries its own oxygen, so its engine can burn where there is no air." },
      { id: "helmet", name: "Space helmet", how: "chest", fact: "A thin layer of gold on a spacewalk visor protects the eyes from the Sun's glare." },
      { id: "globe", name: "Globe", how: "chest", fact: "The Earth leans about 23.4 degrees, and that tilt is what gives us seasons." },
      { id: "ammonite", name: "Ammonite fossil", how: "chest", fact: "Ammonites died out about 66 million years ago, in the same event as the last big dinosaurs." },
      { id: "saturn", name: "Saturn", how: "chest", fact: "Saturn is less dense than water, the only planet in the solar system that is." },
      { id: "telescope", name: "Telescope", how: "doing", fact: "In 1610 Galileo used a small telescope to find four moons circling Jupiter." },
      { id: "observatory", name: "Observatory", how: "doing", fact: "An observatory dome turns so that its open slit can follow a star across the sky." },
      { id: "satellite", name: "Satellite", how: "doing", fact: "A satellite 35,786 km above the equator takes one day per orbit, so it seems to hang still." },
    ],
  },
  {
    id: "making", name: "Building and repair", wood: "Olive wood", stone: "Hawk's eye",
    ranks: ["Handy", "Tinkerer", "Maker", "Builder", "Craftsperson", "Master Builder"],
    words: "diy, woodwork, woodworking, carpentry, joinery, cabinet making, furniture making, wood carving, woodturning, whittling, metalwork, metalworking, welding, soldering, blacksmithing, machining, lathe, plumbing, electrician, electrical wiring, bricklaying, masonry, pour concrete, concrete mix, plastering, drywall, tiling, roofing, flooring, insulation, renovation, home improvement, home repair, car repair, bike repair, car maintenance, bike maintenance, engine rebuild, mechanic, mechanical engineering, civil engineering, structural engineering, construction site, building construction, power tools, hand tools, toolbox, workbench, workshop project, handsaw, screwdriver, power drill, cordless drill, drill bit, hammer, spanner, wrench, pliers, sandpaper, sanding, varnish, put up shelves, build shelves, assemble furniture, flat pack, leaky tap, fix the tap, fix the door, 3d printing, cnc, model making, upholstery, repair, tradesman, leaking tap, kitchen renovation, tyre, door handle, assemble, paint the fence, paint the wall, bookshelf, timber, build a shelf, fix the bike, fix my bike, carve",
    not: "hammer curl, hammer curls, hammer throw, hammer out, muscle repair, tissue repair, dna repair, credit repair, repair a relationship, repair our friendship, wrench in the works",
    pieces: [
      { id: "handsaw", name: "Handsaw", how: "chest", fact: "Saw teeth lean left and right in turn, so the cut is wider than the blade and does not jam." },
      { id: "spanner", name: "Spanner", how: "chest", fact: "The open jaw is set at about 15 degrees, so flipping it over helps in tight corners." },
      { id: "pliers", name: "Pliers", how: "chest", fact: "Long handles are levers: a light squeeze becomes a much stronger grip at the jaws." },
      { id: "tape-measure", name: "Tape measure", how: "chest", fact: "The end hook is loose on purpose: it slides by its own thickness, so both ways measure true." },
      { id: "trowel", name: "Bricklayer's trowel", how: "chest", fact: "Cement hardens by reacting with water, not by drying out, so it can even set under water." },
      { id: "hand-plane", name: "Hand plane", how: "doing", fact: "A sharp hand plane can take a shaving thinner than a sheet of paper." },
      { id: "anvil", name: "Anvil", how: "doing", fact: "The rounded horn is for bending hot metal into curves; the flat face is for hammering it." },
      { id: "g-clamp", name: "G-clamp", how: "doing", fact: "One full turn moves the screw by just one thread, which is how it presses so hard." },
    ],
  },
  {
    id: "medicine", name: "Body and medicine", wood: "Red sandalwood", stone: "Carnelian",
    ranks: ["First Aider", "Carer", "Clinic Hand", "Practitioner", "Senior Clinician", "Consultant"],
    words: "medicine, medical, human body, anatomy, physiology, pathology, pathophysiology, pharmacology, pharmacy, pharmacist, nursing, nurse, surgery, surgical, dentistry, dental, orthodontics, cardiology, neurology, neuroanatomy, dermatology, paediatrics, pediatrics, psychiatry, oncology, radiology, immunology, epidemiology, haematology, hematology, anaesthesia, anesthesia, obstetrics, physiotherapy, physical therapy, occupational therapy, osteopathy, midwifery, paramedic, first aid, cpr, triage, patient care, patient history, clinical skills, clinical placement, diagnosis, symptoms, disease, diseases, vaccine, vaccines, antibiotics, drug interactions, blood pressure, bones, skeleton, muscle anatomy, nervous system, immune system, mcat, ucat, gamsat, usmle, plab, nclex, osce, veterinary, public health, vet, doctor, gp, hospital, clinic, vitamins, vitamin, medication, tablets, physio, stop smoking, quit smoking, heart rate, checkup, check-up, blood test, optometrist, skincare",
    not: "medical bill, medical bills, medical insurance, dental appointment, dental floss, take my medicine, pick up medicine, skeleton code, skeleton argument, bare bones, code surgery, network diagnosis, car diagnosis, diagnosis of a bug, medicine ball",
    pieces: [
      { id: "lungs", name: "Lungs", how: "chest", fact: "The right lung has three lobes and the left has two, which leaves room for the heart." },
      { id: "molar", name: "Molar tooth", how: "chest", fact: "Tooth enamel is the hardest substance in the human body." },
      { id: "mortar", name: "Mortar and pestle", how: "chest", fact: "Grinding a tablet gives it more surface, so the powder dissolves faster." },
      { id: "syringe", name: "Syringe", how: "chest", fact: "The word vaccine comes from the Latin for cow, after the cowpox used in the first one." },
      { id: "thigh-bone", name: "Thigh bone", how: "chest", fact: "The thigh bone is the longest and strongest bone in the human body." },
      { id: "stethoscope", name: "Stethoscope", how: "doing", fact: "Early stethoscopes, two hundred years ago, were plain wooden tubes held to the chest." },
      { id: "brain", name: "Human brain", how: "doing", fact: "Your brain is about 2 percent of your weight but uses about 20 percent of your energy." },
      { id: "heart", name: "Human heart", how: "doing", fact: "A resting heart beats about 100,000 times in a single day." },
    ],
  },
  {
    id: "mind", name: "Mind and people", wood: "Mysore sandalwood", stone: "Amethyst",
    ranks: ["Observer", "Listener", "Interviewer", "Counsellor", "Psychologist", "Professor of Mind"],
    words: "psychology, psychologist, psychotherapy, therapy, therapist, counselling, counseling, counsellor, cognitive, cognition, cbt, neuropsychology, behaviour, behavior, behavioural, behavioral, behaviorism, emotions, emotional intelligence, empathy, personality, attachment theory, mental health, anxiety, depression, trauma, self-esteem, self-awareness, motivation, cognitive bias, biases, psychometrics, dsm-5, freud, jung, piaget, sociology, social psychology, child development, developmental psychology, group dynamics, interpersonal, relationships, parenting, friendship, small talk, active listening, conflict resolution, persuasion, body language, people skills, social skills, leadership, mentoring, anthropology, social work, couples therapy, public speaking anxiety, procrastination psychology, philosophy, ethics, stoicism, listener",
    not: "gene therapy, radiation therapy, great depression, tropical depression, head trauma, entity relationships, table relationships, database relationships, behavior driven, undefined behavior, undefined behaviour, wave behaviour",
    pieces: [
      { id: "theatre-masks", name: "Theatre masks", how: "chest", fact: "The word person comes from the Latin persona, the mask an actor wore on stage." },
      { id: "couch", name: "Therapy couch", how: "chest", fact: "Sigmund Freud's famous couch was a gift from a grateful patient around 1890." },
      { id: "shape-board", name: "Shape board", how: "chest", fact: "Boards like this have tested thinking without using words for more than 100 years." },
      { id: "mirror", name: "Hand mirror", how: "chest", fact: "Chimpanzees can recognise themselves in a mirror; most animals react as if to a stranger." },
      { id: "tin-cans", name: "Tin can telephone", how: "chest", fact: "The voice travels along the string as vibrations, so it only works while the string is pulled tight." },
      { id: "maze", name: "Maze", how: "doing", fact: "An early maze for rats, built around 1900, was modelled on the hedge maze at Hampton Court." },
      { id: "mapped-head", name: "Mapped head", how: "doing", fact: "Reading character from bumps on the skull was hugely popular in the 1800s, and wrong." },
      { id: "face-vase", name: "Face vase", how: "doing", fact: "Look at the edges: people see a vase or two faces, but not both at the same moment." },
    ],
  },
  {
    id: "language", name: "Languages", wood: "Huon pine", stone: "Turquoise",
    ranks: ["Beginner", "Speaker", "Conversationalist", "Translator", "Interpreter", "Polyglot"],
    words: "language, languages, vocabulary, vocab, grammar, pronunciation, conjugation, verb, verbs, noun, nouns, adjectives, tenses, phrasebook, phrases, linguistics, phonetics, phonology, etymology, idioms, mother tongue, language exchange, speaking english, english lesson, translation, translator, interpreting, bilingual, fluency, native speaker, accent reduction, sign language, auslan, asl, ielts, toefl, jlpt, hsk, topik, dele, delf, duolingo, spanish, french, german, italian, portuguese, dutch, russian, arabic, hindi, japanese, korean, chinese, mandarin, cantonese, vietnamese, thai, indonesian, turkish, greek, latin, swedish, polish language, danish, norwegian, english grammar, hiragana, katakana, kanji, hanzi, pinyin, hangul, esl, words, speak english",
    not: "programming language, query language, markup language, machine language, assembly language, french fries, french toast, french press, thai food, german shepherd, greek mythology, latin dance, protein translation",
    pieces: [
      { id: "parrot", name: "Parrot", how: "chest", fact: "Alex, an African grey parrot, learned to name about 50 different objects in English." },
      { id: "sign-hand", name: "Signing hand", how: "chest", fact: "There are more than 100 sign languages, each with its own grammar and vocabulary." },
      { id: "cassette", name: "Lesson cassette", how: "chest", fact: "Cassettes arrived in 1963 and let learners replay one sentence as often as they liked." },
      { id: "dictionary", name: "Dictionary", how: "chest", fact: "The first English dictionary explained in English was printed in 1604, with about 2,500 words." },
      { id: "card-ring", name: "Word cards", how: "chest", fact: "Pulling a word out of memory strengthens it more than reading the same word again." },
      { id: "headset", name: "Interpreter's headset", how: "doing", fact: "At the Nuremberg trials in 1945, headsets let the court follow in four languages at once." },
      { id: "rosetta-stone", name: "Rosetta Stone", how: "doing", fact: "It carries one decree in three scripts, which helped scholars read Egyptian hieroglyphs again." },
      { id: "wax-phonograph", name: "Wax phonograph", how: "doing", fact: "In 1890 a wax phonograph recorded the Passamaquoddy language, one of the first field recordings." },
    ],
  },
  {
    id: "writing", name: "Reading and writing", wood: "Fragrant rosewood", stone: "Snowflake obsidian",
    ranks: ["Reader", "Note-taker", "Writer", "Essayist", "Editor", "Author"],
    words: "copywriting, writing, reading list, reading log, reading comprehension, speed reading, book club, literature, literary, novel, novels, novella, fiction, nonfiction, non-fiction, short story, short stories, poem, poems, poetry, sonnet, prose, essay, essays, thesis, dissertation, manuscript, first draft, second draft, proofread, proofreading, copy editing, copyediting, screenplay, screenwriting, playwriting, storytelling, journaling, journalling, journalism, journalist, blog post, blogging, newsletter, memoir, biography, autobiography, handwriting, penmanship, typing speed, touch typing, punctuation, paragraph, paragraphs, literacy, literary criticism, book review, author, publishing, bookbinding, typewriter, fountain pen, library book, nanowrimo, creative writing, read, reading, write, book, books, chapter, pages, blog, library",
    not: "writing code, writing tests, writing sql, financial literacy, digital literacy, data literacy, novel coronavirus, novel virus, novel compound, option writing, writing off debt",
    pieces: [
      { id: "quill", name: "Quill and ink", how: "chest", fact: "Most writing quills were cut from the wing feathers of geese." },
      { id: "scroll", name: "Scroll", how: "chest", fact: "The word paper comes from papyrus, the plant that Egyptians made their scrolls from." },
      { id: "book-row", name: "Row of books", how: "chest", fact: "Many medieval libraries chained books to the shelves, because each one was so costly to make." },
      { id: "spectacles", name: "Reading glasses", how: "chest", fact: "The first eyeglasses, made in Italy in the late 1200s, helped older people go on reading." },
      { id: "card-cabinet", name: "Library card cabinet", how: "chest", fact: "In 1791 officials in France listed library books on the blank backs of playing cards." },
      { id: "nib", name: "Pen nib", how: "doing", fact: "The narrow slit in a nib draws ink down to the paper by capillary action." },
      { id: "typewriter", name: "Typewriter", how: "doing", fact: "The QWERTY order of today's keyboards comes from typewriters of the 1870s." },
      { id: "press", name: "Printing press", how: "doing", fact: "Around 1450 in Mainz, Johannes Gutenberg was printing with movable metal type." },
    ],
  },
  {
    id: "history", name: "History and law", wood: "Ziricote", stone: "Red jasper",
    ranks: ["Witness", "Researcher", "Archivist", "Advocate", "Historian", "Judge"],
    words: "history, historical, historian, prehistory, ancient rome, ancient greece, ancient egypt, roman empire, medieval, middle ages, renaissance, reformation, industrial revolution, french revolution, world war, cold war, civil war, colonialism, dynasty, archaeology, archaeologist, archaeological, archive, archives, genealogy, family tree, ancestry, historiography, primary sources, law, laws, lawyer, solicitor, barrister, legal, legislation, statute, statutes, jurisprudence, constitution, constitutional, case law, court case, courtroom, supreme court, high court, judge, jury, tort, torts, contract law, criminal law, property law, family law, human rights, moot court, mooting, litigation, lsat, bar exam, criminology, civics, roman, rome, emperor, empire, political science, politics, civilisation",
    not: "browser history, git history, purchase history, medical history, order history, search history, law of cosines, law of sines, power law, ohm s law, newton s laws, moore s law, laws of motion, laws of thermodynamics, zip archive",
    pieces: [
      { id: "gavel", name: "Gavel", how: "chest", fact: "Judges in England and Wales do not use gavels, even though many films show them doing so." },
      { id: "amphora", name: "Amphora", how: "chest", fact: "Many amphoras had a pointed base, so that they could be packed tightly in a ship's hold." },
      { id: "column", name: "Greek column", how: "chest", fact: "Many Greek columns swell very slightly along the shaft, a curve called entasis." },
      { id: "bronze-helmet", name: "Bronze helmet", how: "chest", fact: "Greek smiths could hammer a whole Corinthian helmet out of a single sheet of bronze." },
      { id: "ballot-box", name: "Ballot box", how: "chest", fact: "Voters in Victoria, Australia, used secret ballots printed by the government as early as 1856." },
      { id: "scales", name: "Balance scales", how: "doing", fact: "Egyptians were weighing goods on balance scales more than 4,000 years ago." },
      { id: "charter", name: "Sealed charter", how: "doing", fact: "King John did not sign Magna Carta in 1215; it was made official with his wax seal." },
      { id: "longship", name: "Longship", how: "doing", fact: "Viking longships needed only about a metre of water, so they could travel far up rivers." },
    ],
  },
  {
    id: "art", name: "Drawing and design", wood: "Amboyna burl", stone: "Chrysocolla",
    ranks: ["Observer", "Sketcher", "Colourist", "Illustrator", "Designer", "Artist"],
    words: "calligraphy, drawing, sketch, sketching, sketchbook, painting, watercolour, watercolor, oil paint, oil painting, acrylics, gouache, pastels, charcoal, life drawing, figure drawing, gesture drawing, still life, perspective drawing, colour theory, color theory, typography, lettering, illustration, illustrator, graphic design, logo design, web design, ui design, ux design, product design, interior design, fashion design, industrial design, poster design, character design, figma, photoshop, indesign, procreate, digital art, concept art, pixel art, art history, fine art, art class, art portfolio, design portfolio, linocut, printmaking, screen printing, ceramics, pottery, sculpture, sculpting, origami, manga, cartooning, crosshatching, paintbrush, easel, wireframe, moodboard, sketchnotes, draw, paint, design",
    not: "drawing conclusions, drawing pin, drawing blood, drawing straws, painting the fence, painting the house, painting the walls, painting quote, sketch comedy, charcoal grill, charcoal bbq, charcoal tablets, engineering drawing",
    pieces: [
      { id: "paint-tube", name: "Paint tube", how: "chest", fact: "The painter John Goffe Rand patented the squeezable metal paint tube in 1841." },
      { id: "brush", name: "Round brush", how: "chest", fact: "Kolinsky sable brushes are made with hair from the tail of a weasel, not from a sable." },
      { id: "craft-knife", name: "Craft knife", how: "chest", fact: "The snap-off knife blade, invented in Japan in 1956, was inspired by a bar of chocolate." },
      { id: "desk-lamp", name: "Desk lamp", how: "chest", fact: "The balanced spring desk lamp was invented by George Carwardine, a car engineer, in 1932." },
      { id: "swatches", name: "Colour swatches", how: "chest", fact: "The same grey looks darker on white than on black, an effect called simultaneous contrast." },
      { id: "palette", name: "Paint palette", how: "doing", fact: "Paints absorb light, so mixing many colours together drifts toward dark brown or grey." },
      { id: "easel", name: "Easel", how: "doing", fact: "The word easel comes from the Dutch word ezel, which means donkey." },
      { id: "mannequin", name: "Artist's figure", how: "doing", fact: "An average adult stands about seven and a half heads tall, a common guide in figure drawing." },
    ],
  },
  {
    id: "music", name: "Music", wood: "Fragrant rosewood", stone: "Blue agate",
    ranks: ["Listener", "Player", "Band Member", "Soloist", "Composer", "Conductor"],
    words: "music, piano, guitar, violin, viola, cello, flute, clarinet, oboe, saxophone, trumpet, trombone, ukulele, banjo, harmonica, drums, drumming, double bass, bass guitar, singing, sing, vocals, choir, karaoke, songwriting, song, songs, music theory, sight reading, ear training, major scale, minor scale, pentatonic, arpeggios, chords, chord progression, counterpoint, solfege, metronome, sheet music, ableton, logic pro, fl studio, music production, beatmaking, djing, synth, synthesizer, orchestra, symphony, band practice, band rehearsal, jam session, concerto, sonata, nocturne, jazz, abrsm, fingerpicking, strumming, recital, setlist, opera, by heart, chord, dance, dancing, ballet, salsa, concert, scales, rap",
    not: "face the music, piano movers, opera browser, opera mini, jazz up, jazz hands, swan song, sing the praises, song dynasty, trumpet vine, piano wire, brake drums, champagne flute, viola seedlings",
    pieces: [
      { id: "tuning-fork", name: "Tuning fork", how: "chest", fact: "The tuning fork was invented in 1711 by John Shore, an English trumpeter." },
      { id: "metronome", name: "Metronome", how: "chest", fact: "Beethoven was one of the first major composers to put metronome speeds in his scores." },
      { id: "snare-drum", name: "Snare drum", how: "chest", fact: "The buzz of a snare drum comes from wires stretched across its lower skin." },
      { id: "microphone", name: "Studio microphone", how: "chest", fact: "A dynamic microphone works like a loudspeaker in reverse, turning movement into a signal." },
      { id: "trumpet", name: "Trumpet", how: "chest", fact: "Each valve on a trumpet opens extra tubing, and the longer tube gives a lower note." },
      { id: "violin", name: "Violin", how: "doing", fact: "The small wooden post hidden inside a violin is called its soul in French and Italian." },
      { id: "grand-piano", name: "Grand piano", how: "doing", fact: "A grand piano has 88 keys but around 230 strings, because most notes use two or three." },
      { id: "harp", name: "Concert harp", how: "doing", fact: "A concert harp has 47 strings and seven pedals, one pedal for each note name." },
    ],
  },
  {
    id: "film", name: "Photo and film", wood: "Purpleheart", stone: "Gold-veined black marble",
    ranks: ["Framer", "Photographer", "Editor", "Camera Lead", "Cinematographer", "Director"],
    words: "photography, photographer, photoshoot, photo shoot, photo editing, photo walk, photo essay, lightroom, darkroom, 35mm, 35 mm film, dslr, mirrorless, aperture, shutter speed, depth of field, exposure triangle, camera, tripod, prime lens, zoom lens, macro lens, bokeh, long exposure, time lapse, timelapse, cinematography, cinematographer, filmmaking, film making, film school, film editing, film festival, film history, film studies, film theory, film review, film club, video editing, video shoot, videography, premiere pro, davinci resolve, final cut, after effects, colour grading, color grading, storyboard, short film, documentary, movie, movies, cinema, drone footage, b roll, stop motion, gimbal, mise en scene, youtube video, photo, photos, film, films, tv series, netflix",
    not: "speed camera, reversing camera, ip camera, camera trap, after effects of, documentary evidence, documentary credit, aperture synthesis, synthetic aperture, user storyboard, final cut of",
    pieces: [
      { id: "clapperboard", name: "Clapperboard", how: "chest", fact: "The clap of a clapperboard gives the editor one sharp sound to line up with the picture." },
      { id: "film-reel", name: "Film reel", how: "chest", fact: "Cinema settled on 24 frames a second when sound arrived in the late 1920s, and still uses it." },
      { id: "film-roll", name: "Film roll", how: "chest", fact: "Still cameras borrowed 35 mm film from the cinema, which had used it since the 1890s." },
      { id: "aperture", name: "Aperture blades", how: "chest", fact: "Closing the aperture by one full stop halves the light that reaches the film or sensor." },
      { id: "studio-light", name: "Studio light", how: "chest", fact: "The ridged Fresnel lens in many studio lights was first developed for lighthouses." },
      { id: "cine-camera", name: "Cine camera", how: "doing", fact: "The Lumiere brothers' machine of 1895 could film, print and project." },
      { id: "twin-lens", name: "Twin-lens camera", how: "doing", fact: "On a twin-lens camera the upper lens is for the eye and the lower lens takes the picture." },
      { id: "view-camera", name: "View camera", how: "doing", fact: "On the glass screen of a view camera, the scene appears upside down." },
    ],
  },
  {
    id: "cooking", name: "Cooking and food", wood: "Olive wood", stone: "Sardonyx",
    ranks: ["Taster", "Kitchen Hand", "Home Cook", "Line Cook", "Sous Chef", "Head Chef"],
    words: "cooking, cook, baking, bake, recipe, recipes, meal prep, batch cooking, knife skills, sourdough, bread, pastry, cake, cookies, pizza, pasta, risotto, curry, stew, soup, stir fry, wok, grilling, roasting, roast chicken, braising, kimchi, pickling, barbecue, bbq, butchery, culinary, culinary arts, cuisine, chef, cookbook, dinner, lunch, breakfast, dessert, sauce, chicken stock, casserole, lasagne, lasagna, ramen, sushi, dumplings, tacos, omelette, salad, marinade, seasoning, frying pan, air fryer, slow cooker, food hygiene, food safety, food science, cheese making, wine tasting, barista, latte art, espresso, kitchen skills, meal, meals, coffee, korean cooking, italian cooking, french cooking, thai cooking, vietnamese cooking, japanese cooking",
    not: "cooking the books, cookies policy, cookie banner cookies, session cookies, browser cookies, tracking cookies, bread and butter, bread board circuit, piece of cake, beautiful soup, soup kitchen, lunch meeting, cook islands, captain cook, curry howard",
    pieces: [
      { id: "whisk", name: "Balloon whisk", how: "chest", fact: "Whisking unfolds the proteins in egg white, and they link up into walls that hold the air." },
      { id: "rolling-pin", name: "Rolling pin", how: "chest", fact: "Classic puff pastry is rolled out and folded six times, which makes hundreds of layers." },
      { id: "kettle-barbecue", name: "Kettle barbecue", how: "chest", fact: "Closing the vents of a kettle barbecue starves the coals of air and cools the fire." },
      { id: "iron-pan", name: "Cast iron pan", how: "chest", fact: "The dark coat on a cast iron pan is oil that heat has turned into a hard film." },
      { id: "steamer", name: "Bamboo steamer", how: "chest", fact: "Steam gives up a large amount of heat when it turns back to water on the food." },
      { id: "casserole-pot", name: "Casserole pot", how: "doing", fact: "Long, gentle, moist heat turns the tough collagen in meat into soft gelatine." },
      { id: "kitchen-scales", name: "Kitchen scales", how: "doing", fact: "One cup of flour can weigh quite different amounts, so many bakers measure by weight." },
      { id: "chef-hat", name: "Chef's hat", how: "doing", fact: "The tall chef's hat is called a toque, a French word for a hat without a brim." },
    ],
  },
  {
    id: "strength", name: "Strength", wood: "Zebrawood", stone: "Bloodstone",
    ranks: ["First Rep", "Regular", "Lifter", "Strong Lifter", "Plate Loader", "Iron Veteran"],
    words: "strength, strength training, weightlifting, weight lifting, powerlifting, bodybuilding, calisthenics, resistance training, gym, gym session, workout, squat, squats, deadlift, deadlifts, bench press, overhead press, shoulder press, leg press, military press, push up, push ups, pushups, press ups, pull up, pull ups, pullups, chin ups, dips, lunges, plank, planks, sit ups, crunches, core workout, dumbbell, dumbbells, barbell, barbells, kettlebell, kettlebells, weight plates, resistance band, resistance bands, gymnastic rings, biceps, triceps, glutes, hamstrings, quads, hypertrophy, progressive overload, one rep max, reps, clean and jerk, snatch lift, bicep curls, leg day, grip strength, muscle mass, crossfit, handstand, muscle, muscles, home gym, weights, weight training, lift weights",
    not: "strength of materials, tensile strength, compressive strength, acid strength, signal strength, strength of evidence, field strength, sales reps, openai gym, wood plank, wooden planks, chips and dips, jungle gym",
    pieces: [
      { id: "kettlebell", name: "Kettlebell", how: "chest", fact: "In Russia kettlebells are still counted in poods, an old unit of about 16 kilograms." },
      { id: "dumbbell", name: "Dumbbell", how: "chest", fact: "Ancient Greek athletes trained and jumped with hand weights called halteres, much like dumbbells." },
      { id: "plate", name: "Weight plate", how: "chest", fact: "Competition plates from 10 to 25 kilograms are all 450 millimetres across, whatever they weigh." },
      { id: "gripper", name: "Hand gripper", how: "chest", fact: "The main muscles that close your fingers sit in the forearm, not in the hand." },
      { id: "belt", name: "Lifting belt", how: "chest", fact: "A lifting belt gives the stomach muscles a wall to push against, which stiffens the trunk." },
      { id: "rings", name: "Gymnast's rings", how: "doing", fact: "The inside of a competition gymnastics ring is only 18 centimetres across." },
      { id: "globe-bar", name: "Globe barbell", how: "doing", fact: "Many old globe barbells were hollow, so sand or lead shot could be poured in to add weight." },
      { id: "bench", name: "Weight bench", how: "doing", fact: "A bench press is shared work for the chest, the front of the shoulders and the triceps." },
    ],
  },
  {
    id: "running", name: "Running and walking", wood: "Snakewood", stone: "Sunstone",
    ranks: ["First Mile", "Steady Walker", "Runner", "Distance Runner", "Hill Runner", "Marathoner"],
    words: "running, run a marathon, runner, runners, run club, jog, jogging, jogger, parkrun, marathon, half marathon, ultramarathon, ultra marathon, triathlon, 5k, 10k, couch to 5k, 5 km, 10 km, long run, easy run, tempo run, morning run, evening run, trail run, trail running, fun run, go for a run, sprint intervals, sprinting, sprinter, interval run, fartlek, running shoes, running form, running cadence, treadmill, walking, walk, walks, daily walk, dog walk, power walking, nordic walking, race walking, hike, hikes, hiking, hiker, hiking boots, trekking, trek, bushwalk, bushwalking, rambling, thru hike, steps a day, 10000 steps, step count, step counter, pedometer, cross country, athletics track, starting blocks, race day",
    not: "running a server, running water, running code, running a meeting, walk through, random walk, save 5k, price hike, rate hike, star trek, save 10k",
    pieces: [
      { id: "boot", name: "Walking boot", how: "chest", fact: "In walking the body swings over each straight leg like an upside-down pendulum, which saves energy." },
      { id: "stopwatch", name: "Stopwatch", how: "chest", fact: "Hand timing gives faster times than electronic timing, because people react late to the start." },
      { id: "backpack", name: "Trail pack", how: "chest", fact: "A hip belt moves much of a pack's weight off the shoulders and onto the hips and legs." },
      { id: "bottle", name: "Running bottle", how: "chest", fact: "Hard running on a hot day can cost the body more than a litre of sweat in an hour." },
      { id: "cap", name: "Running cap", how: "chest", fact: "On a hot run most of the body's cooling comes from sweat drying on the skin." },
      { id: "shoe", name: "Running shoe", how: "doing", fact: "Each running stride has a moment with both feet in the air; in walking one foot is always down." },
      { id: "track", name: "Running track", how: "doing", fact: "Lanes on a track start in a stagger because each lane further out is a longer way round." },
      { id: "medal", name: "Finisher's medal", how: "doing", fact: "The marathon distance of 42.195 kilometres was first run at the London Olympics of 1908." },
    ],
  },
  {
    id: "sport", name: "Sport", wood: "Padauk", stone: "Garnet",
    ranks: ["Newcomer", "Team Player", "Regular Starter", "Playmaker", "Captain", "Champion"],
    words: "sport, sports, football, football match, soccer, futsal, basketball, netball, volleyball, beach volleyball, tennis, table tennis, ping pong, badminton, squash court, pickleball, padel, cricket, cricket match, baseball, softball, rugby, afl, handball, water polo, field hockey, ice hockey, hockey, golf, golf swing, golf course, swim, swimming, swimmer, freestyle stroke, breaststroke, backstroke, front crawl, butterfly stroke, cycling, bike ride, road bike, mountain biking, rowing, kayaking, surfing, skateboarding, skiing, snowboarding, ice skating, figure skating, gymnastics, boxing, kickboxing, judo, karate, taekwondo, jiu jitsu, bouldering, rock climbing, fencing lesson, archery, lacrosse, penalty kick, free throw, referee, climbing, climb, bike, ski, surf, martial arts, ride",
    not: "web surfing, surfing the web, channel surfing, boxing day, boxing up, vw golf, carbon cycling, nutrient cycling, water cycling, spoil sport, sports car, sports jacket, cricket flour",
    pieces: [
      { id: "shuttlecock", name: "Shuttlecock", how: "chest", fact: "A feather shuttlecock is made from 16 overlapping feathers set in a cork base." },
      { id: "football", name: "Football", how: "chest", fact: "The classic football is sewn from 32 panels: 12 pentagons and 20 hexagons." },
      { id: "whistle", name: "Referee's whistle", how: "chest", fact: "Many modern referee whistles have no ball inside, so they cannot jam or freeze." },
      { id: "glove", name: "Boxing glove", how: "chest", fact: "Gloves became part of boxing's written rules with the Queensberry Rules of 1867." },
      { id: "hoop", name: "Basketball hoop", how: "chest", fact: "The first basketball games, in 1891, were played with two peach baskets as the goals." },
      { id: "skate", name: "Ice skate", how: "doing", fact: "The oldest known ice skates were made from the leg bones of animals such as horses." },
      { id: "racket", name: "Tennis racket", how: "doing", fact: "Natural gut tennis strings are made from cow intestine, and some players still use them." },
      { id: "trophy", name: "Winner's cup", how: "doing", fact: "Winners at the ancient games in Athens were given large painted jars full of olive oil." },
    ],
  },
  {
    id: "nature", name: "Garden and nature", wood: "Green sandalwood", stone: "Jade",
    ranks: ["Seed Sower", "Sprout Tender", "Gardener", "Green Thumb", "Head Gardener", "Naturalist"],
    words: "garden, gardens, gardening, gardener, horticulture, botanical garden, botanic garden, vegetable garden, veggie patch, vegetable patch, flower bed, flower beds, raised bed, raised beds, houseplant, houseplants, indoor plants, pot plants, repot, repotting, seedling, seedlings, sow seeds, plant seeds, plant a tree, tree planting, native plants, compost, composting, mulch, mulching, potting mix, topsoil, weeding, pull weeds, prune, pruning, secateurs, wheelbarrow, watering can, water the plants, lawn, mow the lawn, greenhouse, bonsai, orchid, orchids, succulents, herb garden, tomato plants, fruit trees, orchard, permaculture, birdwatching, bird watching, birding, wildlife, wildflowers, mycology, mushroom foraging, foraging, beekeeping, butterflies, nature walk, nature reserve, tomatoes, plants, flowers, herbs, weeds, trees, seeds, bees",
    not: "greenhouse gas, greenhouse gases, greenhouse effect, greenhouse emissions, beer garden, madison square garden, decision tree pruning, garden leave, prune git branches, neural network pruning, model pruning, social butterflies",
    pieces: [
      { id: "watering-can", name: "Watering can", how: "chest", fact: "The part of a watering can with the small holes, which makes a gentle rain, is called the rose." },
      { id: "trowel", name: "Hand trowel", how: "chest", fact: "A single gram of healthy soil can hold hundreds of millions of bacteria." },
      { id: "wheelbarrow", name: "Wheelbarrow", how: "chest", fact: "Wheelbarrows were at work in China about a thousand years before they were common in Europe." },
      { id: "mushroom", name: "Mushroom", how: "chest", fact: "A mushroom is only the fruit of a fungus; the rest lives out of sight as fine threads." },
      { id: "acorn", name: "Acorn", how: "chest", fact: "Jays bury acorns for winter and leave some behind, and many new oaks grow from them." },
      { id: "beehive", name: "Woven beehive", how: "doing", fact: "A honey bee that finds good flowers dances in the hive to show the others where they are." },
      { id: "butterfly", name: "Butterfly", how: "doing", fact: "Butterflies can taste with their feet, which helps them find the right leaf for their eggs." },
      { id: "ginkgo", name: "Ginkgo leaf", how: "doing", fact: "Leaves very like those of today's ginkgo are found in rocks from the time of the dinosaurs." },
    ],
  },
  {
    id: "home", name: "Home", wood: "Koa", stone: "Rhodonite",
    ranks: ["Settler", "Tidy Hand", "Housekeeper", "Homemaker", "Fixer", "Head of the House"],
    words: "home, house, household, housework, housekeeping, homemaking, chores, chore, cleaning, declutter, decluttering, tidy, tidying, laundry, ironing, washing machine, dishwasher, dishes, vacuum, vacuuming, mop, mopping, sweep, dusting, bathroom, bedroom, living room, laundry room, garage, attic, wardrobe, furniture, ikea, home maintenance, handyman, plumber, light bulb, wallpaper, renovate, home decor, curtains, carpet, moving house, new flat, apartment, lease, landlord, tenancy, rent, house hunting, rubbish, bins, recycling, pest control, smoke alarm, spring clean, vegetables, milk, mattress, feed the cat, feed the dog, clean, wash, kitchen, groceries, grocery, shopping, set the table, bed sheets, make the bed, make bed, fridge, sofa, drawing room, toilet, windows",
    not: "data cleaning, home row, home page, home run, white house, house of cards, home workout, rent seeking, carpet python, house party, publishing house, clearing house, home key, home advantage",
    pieces: [
      { id: "flat-iron", name: "Flat iron", how: "chest", fact: "Old flat irons were called sad irons, because sad once meant heavy or solid." },
      { id: "clothes-peg", name: "Clothes peg", how: "chest", fact: "The clothes peg with a spring was patented in 1853 by David Smith of Vermont." },
      { id: "claw-bath", name: "Claw-foot bath", how: "chest", fact: "The white coat of an old iron bath is glass, melted onto the metal to keep out rust." },
      { id: "tap", name: "Water tap", how: "chest", fact: "A tap that drips once a second wastes thousands of litres of water in a year." },
      { id: "broom", name: "Corn broom", how: "chest", fact: "The Shakers are credited with the flat broom, which sweeps a wider path than a round one." },
      { id: "rocking-chair", name: "Rocking chair", how: "doing", fact: "Many early rocking chairs were ordinary chairs with curved runners added to the legs." },
      { id: "tall-clock", name: "Longcase clock", how: "doing", fact: "In 1656 the pendulum cut a clock's error from about 15 minutes a day to about 15 seconds." },
      { id: "wood-stove", name: "Wood stove", how: "doing", fact: "An open fire sends most of its heat up the chimney; a closed stove keeps far more in the room." },
    ],
  },
  {
    id: "places", name: "Places and travel", wood: "Amboyna burl", stone: "Larimar",
    ranks: ["Day Tripper", "Visitor", "Traveller", "Explorer", "Navigator", "World Traveller"],
    words: "museum, backpacking, travel, travelling, traveling, trip, road trip, day trip, holiday, vacation, itinerary, flight, flights, airport, airline, boarding pass, passport, visa application, luggage, suitcase, packing list, hotel, hostel, airbnb, accommodation, sightseeing, tourism, tourist, tour guide, travel guide, guidebook, camping, campsite, national park, lookout, beach, island, gallery visit, landmark, city break, weekend away, getaway, train trip, train ticket, ferry, cruise, road map, places to visit, places, bucket list, jet lag, travel insurance, currency exchange, new city, new cafe, restaurant visit, explore the city, overseas, abroad, capitals, visit, catch the train, plane, explore, picnic",
    not: "time travel, travelling wave, flight of stairs, island of stability, round trip time, trip hazard, trip switch, travelling salesman, flight mode, flight simulator, fight or flight, decimal places, heat island, landmark case, currency exchange rate model",
    pieces: [
      { id: "suitcase", name: "Suitcase", how: "chest", fact: "Suitcases with wheels are recent: Bernard Sadow's patent for one was granted in 1972." },
      { id: "binoculars", name: "Binoculars", how: "chest", fact: "In 8x42 binoculars, things look 8 times closer and each front lens is 42 mm wide." },
      { id: "plane", name: "Airliner", how: "chest", fact: "A wing lifts a plane by pushing air downwards as it moves forward." },
      { id: "balloon", name: "Hot-air balloon", how: "chest", fact: "People first flew freely in 1783, in a hot-air balloon over Paris." },
      { id: "lighthouse", name: "Lighthouse", how: "chest", fact: "A lens of stepped glass rings bends a lighthouse lamp into a beam that can be seen over 30 km away." },
      { id: "camper-van", name: "Camper van", how: "doing", fact: "A pop-up roof gives a camper van standing room without adding height on the road." },
      { id: "steam-engine", name: "Steam engine", how: "doing", fact: "Railways needed shared timetables, so towns gave up their own sun time for standard time." },
      { id: "tall-ship", name: "Tall ship", how: "doing", fact: "Ships' speed is given in knots because sailors counted knots on a rope let out behind." },
    ],
  },
  {
    id: "calm", name: "Calm", wood: "Mysore sandalwood", stone: "Rose quartz",
    ranks: ["First Breath", "Quiet Sitter", "Steady Breather", "Calm Mind", "Still Water", "Deep Calm"],
    words: "mindfulness, calm, calmness, meditation, meditate, mindful, breathing, breathwork, deep breath, box breathing, relax, relaxation, relaxing, stress, stress relief, stress management, worry, overthinking, burnout, self care, wellbeing, well-being, gratitude journal, gratitude, gratitude list, sleep, sleep hygiene, bedtime, wind down, nap, insomnia, rest day, digital detox, screen break, quiet time, body scan, yoga nidra, grounding, emotional regulation, anger management, patience, slow down, stillness, inner peace, headspace, unwind, self compassion, yoga, stretch, stretching, pilates, incense, pray, prayer, church, bible, go to bed, early night, breathe, sauna, bath",
    not: "stress test, stress testing, stress strain, shear stress, word stress, oxidative stress, sleep mode, thread sleep, grounding wire, electrical grounding, breathing apparatus",
    pieces: [
      { id: "candle", name: "Candle", how: "chest", fact: "A candle burns its wax as a gas, so the smoke of a candle just blown out can catch fire." },
      { id: "hot-water-bottle", name: "Hot water bottle", how: "chest", fact: "Warm hands and feet help you fall asleep, because they let the body's core cool down." },
      { id: "stones", name: "Balanced stones", how: "chest", fact: "A balanced stone rests on at least three tiny points of contact, like the legs of a stool." },
      { id: "wind-chime", name: "Wind chime", how: "chest", fact: "Chime tubes hang best from a point 22 percent down, which stays still while they ring." },
      { id: "hammock", name: "Hammock", how: "chest", fact: "In a 2011 sleep study, people napping in a gently rocking bed fell asleep faster." },
      { id: "sand-timer", name: "Sand timer", how: "doing", fact: "Sand runs through an hourglass at a steady rate, however much is left on top." },
      { id: "teapot", name: "Teapot", how: "doing", fact: "Black, green and oolong tea all come from the same plant, Camellia sinensis." },
      { id: "bonsai", name: "Bonsai", how: "doing", fact: "A bonsai is not a dwarf species: it is a normal tree kept small by pruning roots and branches." },
    ],
  },
  {
    id: "path", name: "Your own path", wood: "Agarwood", stone: "Azurite",
    ranks: ["Starter", "Walker", "Scout", "Guide", "Pathfinder", "Trailblazer"],
    words: "personal growth, self improvement, self growth, self development, personal development, life goals, life goal, life plan, new habit, habits, habit, habit tracker, routine, morning routine, evening routine, new year, resolution, resolutions, milestone, milestones, side project, passion project, personal project, hobby, hobbies, discipline, self discipline, willpower, confidence, self confidence, life purpose, core values, vision board, five year plan, weekly review, monthly review, yearly review, self reflection, daily reflection, time management, procrastination, productivity, focus time, decision making, goal setting, life balance, comfort zone, new skill, mentor, life lessons, life admin, volunteer, volunteering",
    not: "screen resolution, image resolution, dispute resolution, routine blood test, routine maintenance, workout routine, dance routine, skincare routine, academic discipline, confidence interval, confidence level, milestone payment, labour productivity",
    pieces: [
      { id: "lantern", name: "Storm lantern", how: "chest", fact: "The glass round a lantern's flame keeps wind out and draws air up, so it burns brighter." },
      { id: "campfire", name: "Campfire", how: "chest", fact: "Hot air rises from a fire and draws fresh air in at the base, which keeps the flames fed." },
      { id: "map", name: "Folded map", how: "chest", fact: "Every flat map bends the truth: a round Earth cannot be laid flat without stretching." },
      { id: "signpost", name: "Signpost", how: "chest", fact: "The word mile comes from the Latin for a thousand paces, each pace being two steps." },
      { id: "rucksack", name: "Rucksack", how: "chest", fact: "The word rucksack is German: Rücken means back and Sack means bag, so it is a bag for the back." },
      { id: "compass", name: "Compass", how: "doing", fact: "A compass needle points along the Earth's magnetic field, not at the exact North Pole." },
      { id: "key", name: "Old key", how: "doing", fact: "The falling pins inside a door lock are an idea thousands of years old, first made in wood." },
      { id: "ships-wheel", name: "Ship's wheel", how: "doing", fact: "Before ships had wheels, large ones were steered with a long lever called a whipstaff." },
    ],
  },
];

export const TRAPS: Readonly<Partial<Record<TopicId | "none", string>>> = {
  none: "running late, running out, run out of, running costs, in laws, law of attraction, office space, parking space, disk space, leads to, react to, shares with, open house, on the house, full house, home by, drive home, go home, bank holiday, holiday pay, garden city, lunch with, dinner with, running total, draw up, draw money, book a, book an, book the, book in, book my, pay attention, space out, river bank, food bank, power bank, read the meter, write off, visit my, visit mum, visit dad, visit grandma, clean up, design review, design meeting, heavy lift, sing along, ride home, photo id, screen reading, mind reading, meter reading, write to, write back",
  business: "run a business, running a business, sales funnel, book a meeting",
  money: "hedge fund, home loan, draw a salary, house price, house prices, share price, bull market, bear market",
  tech: "race condition, training data, email client, rust programming, home server, home assistant, space bar, play store, app store, security camera, clean up the code, book a server",
  making: "rust stain, rust removal",
  home: "book a cleaner, clean up the kitchen, write to the landlord",
  path: "work from home, rocket league, visit friends",
  nature: "hedge trimming, trim the hedge",
  history: "business law, space race",
  medicine: "dentist, weight loss, book the dentist, book a doctor, draw blood",
  science: "organic chemistry",
  music: "house music",
  strength: "muscle up",
  film: "marathon of",
  places: "java island, book flights, book a flight, book a hotel",
};

export const WEAK = "pay, read, reading, write, book, books, pages, chapter, author, clean, wash, shopping, visit, explore, draw, design, ride, meeting, meetings, sell, career, interview, presentation, slides, home, house, app, code, lab, plane, bath, kitchen, windows, photo, photos, film, films, camera, trip, client, clients, customer, customers, leads, management";
