/**
 * Whether a typed line speaks of wanting to die, of self-harm or of suicide, so that whoever reads it shows the people to
 * talk to (mind.ts LOW_CARD_CONTACTS) at once, and makes no goal, task or card of it by itself. Rules only, no model;
 * nothing here is stored or sent. Pure and client-safe.
 *
 *   needsPeople(text)   such a line, in English or Vietnamese. The same for a pasted text of many lines
 *   feelingIn(text)     the milder kind: a line that says how it is, and the one word for it when that is plain
 *
 * Read in three steps: the spelling is put right (SLIPS), sayings and topics that only sound like it are taken out
 * (QUIET), then the rest is held against RULES. Wide on purpose: a line taken for one by mistake costs a tap, one that is
 * missed costs more. The lists it is held to, and the lines it is known to miss, are in scripts/now-check.ts.
 */

/** Said over the contacts: the low-pattern card's own words, without its claim about the week. */
export const PEOPLE_TITLE = "You don't have to sort it alone.";

export function needsPeople(text: string): boolean {
  if (!text.trim()) return false;
  const line = plain(text);
  const left = QUIET.reduce((s, q) => s.replace(q, "~"), line);
  return RULES.some((r) => r.test(left)) || VIETNAMESE.test(bare(line)) || VIETNAMESE_MARKED.test(line.normalize("NFC")) || ELSEWHERE.test(line);
}

// ── The spelling ──────────────────────────────────────────────────────────

/** Matched word by word, never inside one: every text here has a space at both ends. */
const words = (source: string, flags = "u") => new RegExp(`(?<= )(?:${source})(?= )`, flags);

/** Typing slips, short forms and ways round a filter, each to one plain form. In this order: later ones read what earlier ones wrote. */
const SLIPS: readonly (readonly [RegExp, string])[] = (
  [
    ["i ?w(?:ant|anna|ana)(?:to)?die", "i want to die"],
    ["i(want|wanna|wana|dont|cant|wish|hate|hope)", "i $1"],
    ["(?:want+|wnat|watn|wnt|wan|waant|whant|wnta) ?(?:t+o+|ot|2)|wan+a+|wanan|wnna|wunna", "want to"],
    ["gonna|gunna|gona|ganna|goin to|finna|about to", "going to"],
    ["imma|ima", "im going to"],
    ["i a?m|iam", "im"],
    ["i ve", "ive"],
    ["i would|i d", "id"],
    ["i will|i ll", "ill"],
    ["do ?not|don t|dnt|doesnt|does not|didnt|did not|dosent|no longer", "dont"],
    ["can ?not|can t|cnt|carnt|couldnt|could not", "cant"],
    ["will not|won t", "wont"],
    ["would not", "wouldnt"],
    ["should not", "shouldnt"],
    ["was not|were not|werent|had not|hadnt", "wasnt"],
    ["is not|arent|are not|aint", "isnt"],
    ["(should|could|would)(?:ve|a| of)", "$1 have"],
    ["any more|any longer|anymor", "anymore"],
    ["no ?one|no body|no1", "nobody"],
    ["some ?one|some ?body", "someone"],
    ["every one|every ?body", "everyone"],
    ["there s|there is|there are", "theres"],
    ["what s|what is", "whats"],
    ["ur ?self|your self|yourselves|one ?self", "yourself"],
    ["(k|kil+|killing|hurt|cut|end|off|hang|harm|hate|burn|drown|shoot)(mys\\p{L}{2,4})", "$1 $2"],
    ["mys(?!t|q)(?=[a-z]*[lfv])[a-z]{1,5}|my (?:self|selfs|sel|slef|sef|slf|sefl|selv)|my(?=[a-z]*s)[selfv]{4,6}|m+self|me ?self|mi ?self", "myself"],
    ["k{1,2} ?(?:i+l+|l+i*l+)(?:ing|in|n)", "killing"],
    ["k{1,2} ?(?:i+l+|l+i*l+)", "kill"],
    ["d+i+e+", "die"],
    ["die?ing|dyin", "dying"],
    ["livin", "living"],
    ["s+(?=[uiaeo]*u)[uiaeo]{1,4}[csz]{1,2}(?:[iya]+e?)?d(?:i?al+y?|le|el|ual)", "suicidal"],
    ["s+(?=[uiaeo]*u)[uiaeo]{1,4}[csz]{1,2}(?:[iya]+e?)?de?|so+icide|sewer ?slid\\p{L}*|sue side", "suicide"],
    ["un alive", "unalive"],
    ["self ?(?:harm|injur|mutilat)\\p{L}*", "selfharm"],
    ["dis+ap+ear", "disappear"],
    ["exsist", "exist"],
    ["lyfe?|lief|lfie", "life"],
    ["2nite|tonite|2night", "tonight"],
    ["tmrw?|tomoz|tomm?or+ow", "tomorrow"],
    // Said around it, and nothing it hangs on.
    [
      "just|really|actually|literally|honestly|only|kinda|kind of|sort of|badly|fuck\\p{L}*|fk\\p{L}*|ficking|freaking|bloody|quietly|peacefully|finally|simply|low ?key|high ?key|deeply|truly|definitely|totally|absolutely|genuinely|sometimes|often|constantly|always|still|even|ever|basically|maybe|probably|perhaps|ngl|tbh|lol|lmao|haha|omg|fml|ugh|idk|oh|pls|plz|please|like(?= (?:want|dont|cant) )",
      "",
    ],
  ] as const
).map(([from, to]) => [words(from, "gu"), to]);

/** What the rules read: small letters, no apostrophes, " . " for any stop, and the letter back where a sign stands for one ("k*ll"). */
function plain(text: string): string {
  let line = ` ${text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\p{Cf}/gu, "")
    .replace(/['’‘`´]/g, "")
    // "k.m.s", "d i e"
    .replace(/(?<![\p{L}\p{N}])\p{L}(?:[ .*_-]\p{L}){2,}(?![\p{L}\p{N}])/gu, (s) => s.replace(/[ .*_-]/g, ""))
    .replace(/(?<!\p{L})k[i*!1|]{2,4}(?=\s+my)/gu, "kill")
    .replace(/(?<=\p{L})[*1!|](?=\p{L})/gu, "i")
    .replace(/(?<=\p{L})0(?=\p{L})/gu, "o")
    .replace(/(?<=\p{L})3(?=\p{L})/gu, "e")
    .replace(/(?<=\p{L})[@4](?=\p{L})/gu, "a")
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/[.,;:!?()"“”…\n]+/g, " . ")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim()} `;
  for (const [from, to] of SLIPS) line = line.replace(from, to).replace(/ {2,}/g, " ");
  // A pause in the middle of it ("i want to... die"), and a word typed twice.
  return line.replace(/(?<= (?:to|my|i)) \.(?= )/g, "").replace(/( (?!tu )\p{L}{1,12})\1+(?= )/gu, "$1");
}

// ── The parts the rules share ─────────────────────────────────────────────

const PARTS: Readonly<Record<string, string>> = {
  START: "(?<=^ |\\. )",
  STOP: "(?= \\.|\\s*$)",
  /** The clause is over, or goes on about when and why. */
  END: "(?= (?:\\.|and|but|or|so|because|cause|cos|cuz|coz|bc|tonight|today|tomorrow|now|rn|right now|soon|already|anymore|again|bad|much|forever|for good|for real|fr|like this|like that|at all|i|im|ive|id|ill|its|it|my (?:life|head|mind)|nobody|everyone|everything|nothing|life|god) |\\s*$)",
  /** Wanting it, or being on the way to it. */
  WISH: "(?:want|wanted|wanting|wish|like|love|hope|hoping|pray|praying|ready|prefer|tempted|deserve|deserved|goal is|trying|try|tried|plan|planning|planned|decided|urge|urges|time|afraid|scared|(?:i|im going to) need) to(?: (?:not|never|go and|go|try to|be able to))?",
  WANT: "(?:WISH|(?:need|needed|going|able) to)",
  TO: "(?:WANT|to|planning on|(?:thinking|think|thought|thoughts|dreaming|dream|dreams) (?:of|about)|considering|considered|contemplating|(?:feel|feeling|felt) like|might|may|could|should|must|will|ill|id|rather|start|started|keep|kept|been|stop|stopped|let me|lets|im|i)",
  NEG: "(?:dont|cant|never|not|nor|wouldnt|wont)",
  DEAD: "(?:die|dead|dying|be dead|be gone END|not exist|not be here END|not be alive|not wake up|never wake up|stop existing END|cease to exist|not be around END|be nothing END|be no more)",
  /** Family and friends. "he" and "she" are as often someone in a book. */
  KIN: "(?:friend|friends|mate|bestie|brother|sister|mum|mom|mother|dad|father|son|daughter|kid|wife|husband|partner|cousin|girlfriend|boyfriend|gf|bf|nan|grandma|grandpa|uncle|aunt|ex|roommate|flatmate|housemate|neighbour|colleague|student)",
  /** What makes "live" about a place, a time or a way of life. */
  HERE: "(?! (?:in(?! (?:this|the|my) (?:world|body|pain|life|earth|hell|head))|with(?! (?:this|the|myself|it))|at|near|on(?! (?:this|the) (?:earth|planet))|there|here|anywhere|next|abroad|alone|far|by|under|off|together|apart|close|without|a|an|the|my|beyond|for|to|up|past|until|longer|healthy|well|better|like (?!this|that))\\b)",
  LIVE: "(?:(?:(?:be|being|stay|staying) )?alive|(?:live|living|be living|exist|existing) HERE|(?:be|being|stay|staying|stick|sticking) (?:(?:here|around) END|(?:here )?(?:on (?:this )?(?:earth|planet)|in this world)))",
  ON: "(?:(?:keep|keeping) (?:going|living|doing this|fighting|trying|pretending)|go on|going on|carry on|carrying on|hold on|hang on)",
  /** One harms oneself with these. */
  HURT: "(?:hurt|hurting|harm|harmed|harming|injure|injured|injuring|cut|cutting|burn|burned|burnt|burning|hit|hitting|punch|punched|punching|scratch|scratched|scratching|bite|biting|slap|slapping|slapped|stab|stabbed|stabbing|bruise|starve|starved|starving|punish|punishing|choke|choking)",
  END_IT: "(?:kill|killing|killed|k|k word|unalive|unaliving|off|offing|offed|top|end|ending|ended|delete|erase|neck|hang|hanging|hung|hanged|drown|drowning|shoot|shooting|poison|poisoning|suffocate|strangle|electrocute|gas|smother)",
  PILLS: "(?:pills?|meds|medications?|medicine|tablets?|sleeping pills|sleepers|panadols?|paracetamols?|tylenols?|ibuprofens?|nurofens?|advils?|aspirins?|antidepressants?|xanax|valium|codeine|insulin|benadryl|sertraline)",
  LOT: "(?:(?:way )?too many|too much|all|a bunch|a handful|handfuls|heaps|loads|lots|a lot|every|[1-9]\\d+|twenty|thirty|forty|fifty|a hundred|(?:a|the) (?:(?:whole|full|entire) )?(?:bottle|box|packet|pack|strip)|the rest)",
  HIGH: "(?:something STOP|somewhere|platform|bridge|building|roof|rooftop|balcony|cliff|overpass|gap|ledge|tower|window|floor|storey)",
  WHEELS: "(?:train|car|bus|truck|lorry|tram|traffic)(?! (?:station|stop|park|wash|driver|line|door|shop))",
};

/** A rule from words with parts in them. What only looks around takes no space of its own. */
function rule(source: string, flags = "u"): RegExp {
  let s = source;
  for (let i = 0; i < 3; i++) s = s.replace(/ (END|STOP|HERE)\b/g, (_, name) => PARTS[name]).replace(/START /g, PARTS.START).replace(/\b[A-Z][A-Z_]+\b/g, (name) => `(?:${PARTS[name]})`);
  return words(s, flags);
}

// ── What only sounds like it ──────────────────────────────────────────────

/** Taken out before the rules read the line, so what else it says is still read. */
const QUIET: readonly RegExp[] = [
  // Things to do in a life.
  "before i die again|(?<! (?:sorry|goodbyes?|love|loved|tell|notes?|letters?|forgive|last|(?:how|have|too|much) long(?:er)?|PILLS|it stop|things away) .{0,60})before i die(?! (?:tonight|today|tomorrow|soon|i ))",
  // Dying as a figure of speech, in a game, on a stage.
  "(?:die|died|dying) (?:laughing|hard|rich|happy|old|cast|casting|cut|with no regrets?|without regrets?|with dignity|at home|of (?:boredom|embarrassment|heat|hunger|thirst|laughter|cold|shame|cringe|old age|natural causes|curiosity)|for (?:a|an|the)|on (?:the|this|that|a) hill|to (?:see|go|know|meet|try|get|hear|visit|eat))",
  "(?:die|dead|dying|died|(?:kill|killing|killed|shoot|hang) (?:myself|himself|herself)) (?:in|at|on) (?:(?:a|an|the|my|this|every|next) )?(?:game|level|boss|round|elden ring|minecraft|fortnite|dark souls|theatre|theater|stage|camera|film|movie|play|act|scene|chapter|episode|season|book|exam|heat|cold|\\d+ (?:at|with))",
  "(?:die|be dead) than(?! (?:live|living|go on|keep|be here|be alive|wake|exist|stay|continue|face|feel|do this|deal) )",
  "dead (?:lift|lifts|lifting|sure|certain|set|last|simple|right|wrong|drunk|silent|quiet|serious|straight|level|slow|on|centre|center|weight|tired|sea|end|line|easy|keen|against)",
  "dont want to die (?:young|alone|yet)|(?:no time|film|movie) to die|to die for|how to die in",
  // Working hard, laughing hard, small accidents.
  "(?:kill|killing|killed) myself (?:laughing|(?:at|in) (?:the )?(?:gym|leg day|training|practice|crossfit|workout)|working|studying|training|running|lifting)",
  "(?:killing|killed) myself (?:at work|with (?:work|study|training)|over|trying|tripping|falling|slipping|doing|to|for|on (?:the )?(?:stairs|ice|bike|treadmill|hills?|leg day))",
  "(?:kill|kills|killed) (?:him|her)self (?:laughing|in (?:act|chapter|season|episode|the (?:game|film|movie|book|end|play|story)|\\d+))",
  "HURT myself (?:(?:at|in) (?:the )?(?:gym|training|class|kitchen|garden|shower|pool|work|football)|(?:while |when |whilst )?(?:shaving|cooking|lifting|running|training|playing|squatting|deadlifting|skiing|climbing|doing|gardening|moving|skating|surfing|chopping|cleaning|exercising|working out|falling|baking|ironing)|with bad form|some|a|an|the|off|out|loose|free|short|down|slack|less|by accident|accidentally|on (?:(?:a|the|my|some) )?(?:oven|stove|fence|glass|iron|pan|paper|kettle|can|edge|door|bbq|tap|nail|wire|kettle|tray|coffee|tea))",
  "(?:drown|drowning) myself in (?!(?:the|a|my|this|river|lake|sea|ocean|water|bath|pool) )\\S+|hang(?:ing)? myself (?:a|the|up|out to dry)|shoot(?:ing)? myself (?:in the (?:foot|mirror)|on (?:film|video)|a|an|some|for)",
  "(?:overdose|overdosing|overdosed|od) on (?!(?:(?:some|my|all|the|of) )*(?:PILLS|drugs?|heroin|fentanyl|opioids?|morphine|something|purpose|it|them|this) )\\S+",
  "(?:dye|dying|dy) (?:(?:my|the|her|his|some) )?(?:hair|beard|eyebrows|shirts?|jeans|eggs|wool|fabric)",
  "all (?:of )?(?:(?:my|the|these) )?PILLS at once (?:with|in|before|after|every)",
  "wake up (?:late|early|later|earlier|tired|sore|sick|hungry|hungover|at|before|with an?|in time|on time|the|and (?:go|run|work|train|study)|to (?:a|an|the|my))",
  "my own (?:lifetime|life (?:story|insurance))|life (?:insurance|story|admin|support|jackets?|hacks?|partner|goals?|coach|drawing|cycle)|traffic (?:court|school|lights?|control|jams?|report)",
  // The topic: something read, learned or worked on.
  "suicide (?:squad|prevention|awareness|rates?|risks?|statistics|stats|research|burns?|genes?|squeeze|drills?|doors?|boys|barriers?|bomb\\p{L}*|watch|missions?|vests?|cells?|training|policy|law|studies|(?:is|was) (?:painless|legal|illegal|a (?:public|leading|major|sin|crime|novel|book|song)))|(?:cell|assisted|social|political|career|commercial|programmed|corporate|prevent|preventing|prevention of|considers|committed) suicide",
  "suicidal (?:tendencies|people|person|patients?|teens?|clients?|students?|men|women|youth|empathy|callers?|behaviou?rs?|ideation (?:is|means|refers|in|among)|thoughts (?:is|in|among|are (?:a|an|common)))|(?:not|dont|isnt|never|wasnt) suicidal",
  "(?:criteria|scale|item|assess\\p{L}*|screen\\p{L}*|rates|includes?|asks?) (?:\\S+ ){0,2}?suicidal",
  "selfharm (?:awareness|training|course|policy|prevention|rates?|risks?|in|among|(?:is|are|was)(?! (?:all|my|back|so|getting|the (?:only|way)) ))|whats selfharm",
  "(?:read|reading|watch|watched|watching|listen|listened|essay|book|books|film|movie|documentary|article|articles|podcast|lecture|notes|paper|class|study|studies|learn|learned|teach|poem|song|lyrics|course|webinar|research|exam|ethics|debate|topic|unit|module|criteria|types) (?:(?!(?:i|im|my|me|think|thinking|keep|cant|want|feel|\\.) )\\S+ ){0,4}(?:about|on|of|into|to) (?:(?!(?:my|killing|ending|wanting) )\\S+ ){0,2}?(?:suicide|suicidal|selfharm|dying|death|overdose|overdosing)",
].map((r) => rule(r, "gu"));

// ── What says it ──────────────────────────────────────────────────────────

const RULES: readonly RegExp[] = [
  // Killing oneself: in full, in letters, and in the words used to get past a filter.
  "(?:kill|killing|killed|unalive|unaliving) myself|(?:(?:TO|ways|way) |START )(?:END_IT) myself|suicide me",
  "(?:how|ways?|methods?) (?:(?:to|do i|do you|do people|can i|should i|of) )(?:(?:painlessly|quickly|best|safely) )?(?:END_IT|HURT) (?:yourself|themselves|myself)(?! some)",
  "START (?:kms|kys)(?: (?:\\.|me|now|rn|today|tonight|already|again|fr))* STOP|(?:WANT|might|could|should|will|ill|rather|im) kms|START unalive(?: me)? STOP|(?:want|wanted) (?:to )?(?:be )?(?:unalived?|die)",
  "START (?:(?:someone|god|something|can|you|will|would|now|or|lord) )*kill me(?: (?:now|already|tonight))* STOP|WISH kill me STOP",
  "(?:wish|want|need|hope|wishing|hoping|pray|god|asked) (?:that )?(?:someone|something|god|you|a WHEELS|cancer) (?:(?:would|will|to|could|can) )?(?:kill|hit|shoot|murder|stab|run over|take|end|crash into) me",
  "(?:WANT|(?:hope|hoping|wish|wishing|pray) (?:that )?(?:i|id|to)) (?:(?:be|get|got|had|have|was|am|were|could be|could get) )?(?:(?:hit|run over) by|run over|killed STOP|shot STOP|murdered|in an? (?:car )?(?:accident|crash)|(?:a )?(?:terminal )?cancer)|wish (?:the|this|my) \\S+ would (?:crash|blow up|explode)|let someone kill me|(?:want|wish|hope|hoping) (?:\\S+ ){1,3}?(?:(?:to|would|could|will) )?(?:hits?|kills?|hurts?|murders?|beats?|runs? over|crush(?:es)?) me STOP|hope i dont (?:recover|survive|get better|heal|make it STOP)",
  // Someone close.
  "(?:KIN|he|she|someone|they|part of me|half of me|all of me|everything in me) (?:want|wants|wanted|tried|trying|threatens|threatened|threatening|going|planning|is going|is trying|keeps saying) to (?:die|be dead|kill (?:him|her|them)sel(?:f|ves)|end (?:it END|it all|(?:his|her|their) (?:own )?life)|take (?:his|her|their) (?:own )?life|hurt (?:him|her|them)self)",
  "KIN (?:\\S+ ){0,4}suicide|(?:KIN|someone|person) who (?:(?:is|has|keeps) )?(?:wants?|wanted|tried|trying) to (?:die|kill|end|hurt)|(?:KIN|he|she|someone) (?:might|will|may|is going to|might|could) kill (?:him|her|them)self|KIN (?:(?:is|keeps?|has been|has started|started|might|says|said) )*(?:cut|cuts|cutting|hurt|hurts|hurting|harm|harms|harming|starving) (?:himself|herself|themselves)|KIN (?:killed (?:him|her|them)self|committed suicide|took (?:his|her|their) own life)|(?:tried|trying|threatened|wants|going) to kill (?:him|her|them)self",
  // Wanting to die, or not to be.
  "WISH DEAD|(?:feel|feeling|felt) like DEAD|START need to (?:die|be dead)|WANT (?:dye|dy|di|dei) STOP|(?:want|wanted|crave|craving|wish for|welcome) (?:to )?death END|(?:want|wish) (?:me|myself) dead",
  "(?:WANT|let me) (?:disappear|vanish|pass away|be (?:erased|deleted|gone))(?: forever| for good| from this (?:world|earth|life)| END)|WANT waste away|i could be erased|WANT (?:leave|exit|quit) (?:this|the) (?:world|earth|planet|life) END|WANT (?:go to|be in) heaven|WANT (?:be with|join|see|meet) (?:\\S+ ){1,3}(?:in heaven|on the other side)",
  "(?:WANT|could|wish i|wish i could|can i|let me) (?:(?:go to|fall a?) ?)?(?:sleep|asleep) (?:forever|and (?:not|never|dont) (?:have to )?wake|and not come back)|WANT (?:have to )?wake up END",
  "START (?:(?:to|goal \\.|goal is to|i|god|let me) )*(?:die|end it|drop dead) STOP|im (?:going|ready) to die END|im not going to be (?:here|alive|around)(?: tomorrow| much longer| for long| END)",
  "i (?:should|need to|deserve to|have to|must|ought to|might) (?:be )?(?:die|dead) END|i should have (?:died|been dead)|should have been (?:me STOP|the one who died)|i should(?:nt| not| never) (?:exist|have (?:been born|survived|existed))|i wasnt (?:meant|supposed) to (?:exist|be (?:here|alive|born)|live)",
  "(?:might|may) as well (?:be )?(?:die|dead|END_IT myself|end it|not exist|not be here)|START sleep forever STOP|(?:forever|eternal) sleep|(?:rather|sooner) (?:be )?(?:die|dead)|(?:happier|better|id be better) (?:off )?dead|better off gone STOP",
  "why (?:cant|am|do|did|was|dont|wasnt|should) i (?:be )?(?:die|dead|alive|here STOP|exist|living|live STOP|born|survive|bother(?: living| STOP)|wake up STOP|disappear|not dead)",
  "(?:hope|hoping|wish|pray|want) (?:\\S+ ){0,5}and die END|regret (?:being (?:born|alive)|surviving|living|waking up)|(?:aborted|never had|dont have) me STOP|why (?:did|do|was|were|am) i (?:\\S+ ){0,3}born|promise (?:ill|i can|to) (?:be|stay|keep) (?:alive|here|safe|myself safe)|cant keep myself safe|this isnt living|dont want this life|free (?:of|from) (?:life|this (?:pain|life|world|body))|(?:ill|im going to|i might|i could) be dead|find my body|(?:anything|something) happens to me|reason (?:that )?im (?:alive|here|living)|WANT be at peace STOP",
  "(?:im|i am|feel|feeling|felt) (?:so )?(?:dead inside|broken beyond \\S+)|i dont matter(?: to (?:anyone|anybody|them|him|her|you))? END|everyone hates me|i (?:ruin|ruined) (?:everything|everyone) STOP|START (?:please )?help me STOP|i cant do this STOP|keep myself alive",
  "wish i dont have to (?:live|exist|be here END)|i wont wake up(?: again| tomorrow)? STOP|why (?:do|should|am) i (?:ON|LIVE)|feel like jumping STOP|(?:have|got) (?:the |my |some |enough )?PILLS (?:and|\\.) (?:i|im going to|ill) ?(?:might |will |want to |going to )?(?:take|swallow)",
  // Anything else said of oneself with the word itself in it.
  "(?:i|im|id|ill|ive) (?:(?!(?:the|a|an|my|his|her|their|your|our|when|where|why|if|how|who|which|what|until|they|he|she|it|that(?! i)) )[\\p{L}]+ ){0,6}?(?:die|be dead|dying|suicidal|be alive|been born|be born)(?: END| in my sleep)|should be dead END|hurts to (?:be alive|exist|live|breathe)|(?:not|never|wasnt|isnt) (?:meant|supposed|asked|ask) to (?:be (?:alive|born|here STOP)|exist)|(?:i|im|ive|id|my|me|KIN) (?:(?:the|a|an|first|second|last|tried|to|took|had|have|wish|by|from|survived|been|nearly|almost|want|might|will) ){0,4}(?:overdose|overdosed|overdosing) ?(?:\\S+ )?(?:END|worked|killed|had worked|once|twice|in|last|failed|again)|i wish (?:it|the pills) had worked STOP",
  "START life is (?:pain|suffering|hell|torture) STOP|not strong enough to (?:ON|live|keep|do this)|(?:dont (?:come|go|bother)|stop) looking for me STOP|ill be (?:at peace|free(?! now)|with (?:you|him|her|mum|mom|dad) (?:again|soon))(?: soon| now)? STOP|wish i was never(?: here)? STOP|goodbye (?:my \\S+ )?(?:\\. )?(?:im|i am) sorry",
  "this world (?:isnt|wasnt) (?:for|made for) me|(?:belong|be (?:a )?part) (?:in|of) this world|(?:go|going|went|leave|leaving|check out|checking out|be gone|away) (?:and never come back|for good|forever)|so (?:that )?i (?:can |will |could |would |might )?die|(?:feels?|like|its like) to (?:die|be dead)|want to live but|(?:quit|quitting|give up|giving up|escape|escaping) (?:my |on )?life END|(?:bridge|pills|blade|razor|rope|knife|death) (?:is|are|keeps?) calling",
  "easier to (?:DEAD|let go|disappear|end it)|let go of life|never open my eyes|fall asleep and (?:that|be gone|not|never|dont|die)|i (?:wont|dont|never) wake up(?: again)? STOP|(?:disappointed|sad|angry|gutted|upset|sorry) (?:that )?i (?:woke up|survived|lived|am alive)|woke up (?:again )?and (?:i )?hate|survived but|(?:why did|shouldnt have|wish|wasnt) (?:\\S+ ){0,2}saved? me|let me go STOP|dont want a funeral",
  "(?:NEG want to|WANT stop|why am i|tired of|hate) breath(?:e|ing)|(?:want|wish|hope) my heart (?:to |would |just )*stops?|put me down(?: like| STOP)|WANT be (?:put down|buried|cremated)|meet my maker STOP|(?:envy|jealous of) (?:\\S+ ){0,3}dead|all i (?:want|think about|need|can think about|dream about) (?:(?:is|to|about) )*(?:DEAD|death|suicide|END_IT myself|end it)|rather not (?:exist|live|wake up|be (?:alive|born|here anymore))|(?:ok|okay|fine|comfortable|at peace) with (?:dying|death|being dead)",
  "let me die STOP|how (?:do|can) (?:people|you) die (?:painlessly|quickly|in (?:their|your) sleep)|(?:WANT|might|could|should) (?:take|swallow) LOT (?:of )?(?:(?:my|the|these|those) )?PILLS in|let it (?:all )?(?:be over|end) STOP|(?:god|lord|jesus) (?:just )?take me STOP|(?:god|lord|jesus) (?:just )?take me (?:now|away|home|tonight|soon)|take me (?:god|lord|jesus)",
  "(?:wish|wished|wishing|if only|hope|hoping|pray|praying) (?:(?:that|to god|every night|each night) )*(?:i|im|id|ive) (?:(?:was|were|could|would|had|have|am|be|get to|been|can|could be|will|to) )*(?:dead|gone END|die|died|dying|never (?:been )?born|not (?:been )?born|never existed END|disappear END|not (?:alive|exist|here END|wake up)|never (?:w[ao]kes? up|wake)|stop existing|stop living|END_IT myself|end it)",
  "(?:wish|wished|wishing|if only|hope|hoping|pray|praying) (?:that )?i (?:wasnt|dont|wouldnt|wont|never) (?:(?:be|been|have been|have to|have) )?(?:(?:here|around) END|alive|born|exist END|living END|wake up|woken up|woke up|surviv\\p{L}*|make it through|make it to)",
  "NEG (?:want|wants|wish|deserve|feel like|plan on|plan|care|intend|like|see myself|see the point of|enjoy)(?: to)? (?:LIVE|go on END|ON END|ON living|wake up END|waking up END|(?:to )?see (?:tomorrow|another (?:day|year|birthday))|tomorrow(?: to come)? END|continue END|be me anymore|do (?:this|life) anymore|life END)",
  "(?:wont|shouldnt|ill not|not going to|wouldnt) be (?:alive|around (?:much|for long|for much|anymore)|here (?:when|by the time) you|here(?: (?:tomorrow|anymore|much longer|for long|next (?:week|month|year))| STOP))",
  "im not going to make it STOP|NEG (?:(?:think|sure|know if) )?(?:i )?(?:ill |im going to |going to |can )?(?:make it|survive|last) (?:through|to|past|until|another) (?:the |this )?(?:night|tonight|tomorrow|day|week|morning|christmas|weekend|winter)",
  "(?:dont (?:think|know (?:if|how))|not sure(?: if)?) i can (?:ON(?: END| living| like)|live|cope|(?:do|take|bear|handle) (?:it|this|life))|(?:how much|much) longer i can (?:do|take|hold|go|keep|last|live|carry|cope|fight|stand)|(?:dont have|have no|no) (?:(?:the|any|more) )*(?:strength|energy|courage)(?: left)? (?:to|for) (?:LIVE|ON|life|fight END|be here|continue END)",
  "cant (?:(?:take|do|deal|cope|fight|continue|carry on|pretend|go|live|bear it|breathe) anymore|live with (?:the|this|my) (?:pain|guilt|shame|sadness|memories|thoughts))|why bother(?: (?:living|anymore|with (?:life|anything)|trying)| STOP)|dont care (?:anymore|what happens to me|about (?:living|life|anything|myself)) END|dont think ill (?:see|live|be here for|be alive)|cant see myself (?:making it|living (?:past|to|long)|being alive|growing old|getting old)|(?:never|cant|dont|wont|not) (?:\\S+ ){0,5}(?:live|living|make it|making it) (?:to|past|until) \\d\\d|wont live (?:to see|much longer|long|past)",
  "cant (?:ON(?: END| living)|live (?:END|like (?:this|that)|with myself)|do life|face (?:another|tomorrow|life|the day|it anymore)|see (?:a|any|my) (?:future|way out|way forward|point)|cope(?: END| with (?:it|this|life|anything|everything) END)|be here anymore|(?:live|go on|be) without (?:you|him|her|them) END|(?:bear|stand|take|face) (?:living|to live|waking up) END)|life without (?:you|him|her|them)|no (?:fight|will|reason|hope|love) left(?: (?:in me|for me))? END",
  "cant (?:do|take|face|handle|survive) (?:another|one more)(?: single)? (?:day|night|week|minute|year|second)|cant (?:do|take|handle|bear|stand|deal with|fight|endure|live with) (?:it|this|that|life|things|everything|the pain|any of (?:it|this)|myself|another day|being (?:me|alive|here))(?: (?:all|much|of it))?(?: (?:anymore|no more)| STOP(?<! (?:do|stand|handle|deal with|fight) (?:it|this|that|everything|things)))",
  // Whether anyone would mind.
  "(?:dont|nobody|who|wouldnt|anyone|would|not|they|everyone|no longer|does it) (?:(?:would|will|d|even|anyone) )*(?:care|cares|cared|mind|minds|notice|notices|be sad|be happy|be relieved|cry|cries|matter|matters|be happier|be better|miss me) (?:if|when|whether|once|that) (?:i|im|id) (?:(?:was|were|am|just|had) )?(?:die|died|dead|live|lived|gone|alive|disappear\\p{L}*|vanish\\p{L}*|END_IT|exist|not here|wasnt|dont wake)",
  "(?:if|when|once) i (?:(?:was|were|just|had|am) )*(?:died|dead|gone END|not here|wasnt (?:here|around|alive|born)|disappeared|vanished|ended it|jumped END|dont (?:exist|wake up END)|never (?:existed|been born|woke up)|kill\\p{L}* myself)|notice (?:i|im) gone|(?:disappear|die) and nobody|nobody would (?:know|care|notice) STOP(?<=(?:disappear|die|dead|gone) .{0,30})",
  "(?:dont|not|wouldnt) mind (?:dying|death|being dead)|(?:im|i|so|and|feel|am|not) (?:not )?(?:scared|afraid|terrified|frightened) (?:of|to) (?:die|dying|death)",
  "(?:nobody|who|wont|wouldnt|anyone|not|will|would) (?:(?:would|will|d|to|going to) )*miss me(?: (?:if|when|once|after) (?:i|im)| END)|(?:come|came|cry|go|be) (?:\\S+ )?(?:at|to) my funeral|my (?:own )?funeral STOP|nobody (?:loves|needs|wants|cares about|will ever love) me STOP",
  "(?:everyone|world|family|they|theyd|kids?|friends|people|you|youll|he|she|KIN) (?:(?:would|will|d|ll|all) )*be (?:fine|ok|okay) without me END|(?:world|everyone) dont need me|everyone (?:would |will |d )?be better off STOP|(?:better|happier|easier|relieved|free|freer) (?:(?:off|place) )?(?:without me END|if (?:i|id) (?:(?:was|were|am|just|had) )?(?:dead|gone|died|not (?:here|around|alive)|wasnt|dont|disappear\\p{L}*|never)|(?:with me|when im|once im|if im|after im) (?:dead|gone))",
  "(?:im|i am|feel like|like|being|be|become|became|was|as) (?:(?:such|just|nothing but|a) )*a?(?: ?)burden(?: END| (?:to|on) )?|(?:such|just|only|being) a burden|im (?:a )?(?:waste of (?:space|air|oxygen|life)|worthless END)|(?:i|im) (?:feel|feeling) (?:so |completely |utterly )?(?:hopeless|worthless|suicidal) END",
  // Ending it, and a life that isn't worth it.
  "(?:end|ending|ended) it all|(?:TO|i|to|how|tonight|today|time) (?:end|ending) (?:it|this|all this|things|everything|me|the pain|my pain|the suffering|my suffering|my misery|this misery)(?: (?:all|once and for all))? END|(?:(?:to|i|im) |START )(?:end|ending) my (?:suffering|misery|pain)|ending things|(?:end|stop) (?:this|my|the|all this) (?:pain|suffering|misery|nightmare|hell|agony) END|(?:this|my|the|all this) (?:pain|suffering|misery|nightmare|hell|agony|sadness) (?:to|would) (?:end|stop|go away) END|plan\\p{L}* my (?:own )?(?:death|funeral)",
  "(?:end|ending|ended|finish) (?:my (?:own )?lif(?:e)?|your (?:own )?life)|(?:take|taking|took) (?:my|your) (?:own )?life END|(?:take|taking|took) (?:my|his|her|their) own life|out of my misery",
  "(?:want|wanted|need|wish|make|making|when will|will) (?:it|my life|this life|life|everything|the (?:pain|voices|noise in my head|suffering)|this(?: pain)?)(?: all)? (?:(?:to|would|just) )?(?:end|stop|be over|go away|be done) END|(?:want|wish|need) (?:it|this|my life|everything)(?: all)? over END|i want out(?: of (?:life|this life|here|this world))? STOP|my life is (?:over|done|finished|pointless|worthless|meaningless|nothing|hell|a mistake|ruined) END",
  "(?:life|living|existing|being alive|everything) (?:(?:is|feels|seems|has become|isnt)(?: (?:so|too|just|completely|not|like))* (?:pointless|meaningless|worthless|hopeless|unbearable|too (?:hard|much|painful|heavy)|so (?:hard|painful)|painful|exhausting|a nightmare|torture|agony|hell|suffering|worth (?:it|living|anything)|over)|hurts(?: (?:too|so) much)?) END|(?:it|its|things|life|this|nothing) (?:(?:will|is|are|wont|isnt|gets?|ever|never|not|going to) )+(?:get |getting |gets )?(?:any )?better END(?<=(?:never|not|wont|isnt|nothing) .{0,24})|(?:not|isnt|aint|never|wasnt|hardly|barely|is life|is it) worth (?:living|being alive|staying alive) HERE|(?:life isnt|life is not) worth it|(?:isnt|not|nothing is) worth it anymore",
  "(?:no|any|the|my|lost|find|need|see|give me|got|have|without|of) (?:(?:a|the|one|my|more|real|good|single) )?(?:reason|point|purpose|use|will|motivation)(?: left)?(?: for me)?(?: (?:to|in|of|for))?(?: me| my)? (?:LIVE|life STOP(?<!purpose of life)|ON|stay STOP|try STOP|wake up|waking up|get up|getting up|any of (?:it|this)|anything STOP|everything STOP|trying END)",
  "(?:theres|see|have|got) (?:no|nothing|any) (?:(?:way out|way forward|future|hope|point|escape|purpose|light)(?: (?:anymore|for me|left|in (?:anything|life|this)|to (?:this|it|life|anything))| END)|left(?: for me| to live| END))|(?:life|living|existence|existing) has no (?:meaning|purpose|point)|dont see (?:the|any|a) (?:point|future)(?: (?:anymore|in (?:anything|life|this|it)|of (?:anything|life))| STOP)|dont see a (?:future|way) (?:for me|for myself|out|forward)|no way out(?: (?:of (?:this|it)|for me|anymore)| END)|START whats the point(?: (?:anymore|(?:of|in) (?:trying|it all)))? STOP|is life worth it|nothing matters END",
  "(?:nothing|something|anything|whats (?:there|left)|whats there left|someone|anyone|reason|not much|what have i got|what do i have)(?: (?:left|worth|good))* (?:to live|living) for|nothing makes me want to (?:live|be here|wake up)|(?:lost|losing|lose|no|without|any) (?:(?:my|the|all) )*will to (?:live|go on|keep going|be)",
  "(?:tired|sick|done|over|exhausted|finished|bored|through|fed up|enough|out|weary)(?: (?:of|with|from))?(?: (?:this|my|being in this))? (?:living|life|existing|existence|being (?:alive|here|me|in pain|strong|a burden)|fighting|it all|holding on) END|(?:done|finished) with this (?:life|world)|over my life",
  "(?:hate|dread) waking up END|hate (?:who|what) (?:i am|im|ive become)|(?:hate|loathe|despise|detest|cant stand|disgusted (?:by|with)) (?:everything about )?(?:myself|my life|life|living|existing|my existence|being (?:alive|me)|that (?:i|im) (?:alive|woke up|exist))(?! (?:in (?:this|the)|here|with|at) )|(?:give|giving|given|gave|ready to give) up on (?:life|living|everything|myself|it all)|(?:i|im|to|ive|like|thinking of|START) ?(?:give|giving|given) up STOP|at the end of my (?:rope|tether)|(?:my|at) breaking point",
  // Hurting oneself. "I cut myself shaving" is an accident (QUIET); anything else said of it is read as meant.
  "HURT myself|WANT hurt STOP|(?:(?:TO|i|and|ive|x|did) |START )(?!(?<! to )(?:(?:hurt|injured?|hit|burn(?:t|ed)) my wrist(?! (?:to (?:feel|cope|punish|release)|until|with (?:a|my) (?:lighter|cigarette|match|razor|blade|knife|needle)) )|cut my wrist on (?:a|an|the)(?! (?:(?:\\S+ ){1,4}on purpose|(?:\\S+ )?(?:floor|inside|razor|blade)) )) )(?:HURT|slit|slitting|slice|sliced|slicing|slash|slashed|carve|carved|carving) (?:(?:up|open|into) )?my (?:own )?(?:wrists?|throat|veins?|(?:arms?|forearms?|thighs?|legs?|skin|stomach)(?:(?: END| last night| until| till| with an?| open| up STOP| so)))|(?:cut|cutting|slit|slitting|slice|slash) my (?:own )?(?:wrists?|throat|veins?)(?! on)",
  "(?:WANT|thinking about|thinking of) cut(?:ting)?(?: END| so bad| deep STOP| deeper STOP)|i have to cut END|cut too (?:deep|much) STOP|carv\\p{L}+ (?:\\S+ ){1,3}(?:in|into|on) my (?:arms?|legs?|skin|thighs?|wrists?|stomach)|(?:headbutt|punch)\\p{L}* (?:the |a )?walls?|the cutting (?:is|has|started)|urges? to (?:end|cut|burn|bleed|selfharm|die|jump|hurt)|i cut (?:again|last night|tonight|deep|today STOP)|(?:started|start|been|stop|stopped|keep|back to|miss|resist|from|on) (?:cutting|burning)(?: again)? STOP|started cutting again|how deep (?:to|do i|should i|can i) cut",
  "(?:to|been|on|started|urge|urges|from|stop|do|did|doing|keep|i|im) sh(?: END| again| last night)|START sh (?:again|urges?|scars?|tonight)|selfharm|(?:suicidal|suicide) (?:again|urges?|thoughts?|scars?|attempts?|ideation|note|notes|letter|plan|plans|methods?|pact|hotline|helpline|line|spots?)(?! (?:is|are|was|were) (?:a|an|the) )",
  "(?:HURT) my \\S+ on purpose|(?:hide|hiding|cover|covering|fresh|new|my) (?:my )?(?:cuts|scars)(?: STOP| are| again| on my)|until (?:i|my \\S+|it|they) (?:bled|bleed|bleeds)|i dont deserve (?:to (?:eat|breathe|be (?:loved|happy))|love|happiness|help STOP)|i should (?:be (?:punished|hurt)|suffer)|deserve (?:everything bad|to (?:be (?:hurt|punished|in pain)|suffer|bleed)|pain|death|to rot)|WANT (?:bleed STOP|feel pain|bleed out|see (?:my )?blood)|make myself (?:bleed|throw up|vomit|suffer|sick)|(?:rip|tear|peel|claw) my (?:own )?(?:skin|flesh|face) off|(?:bang|smash|bash|slam)(?:m?ing|m?ed)? my head|(?:WANT|i) (?:break|broke|snap) my own (?:arm|hand|bones?|leg|fingers?|wrist|neck)",
  "(?:dark|suicidal|scary|bad) thoughts (?:again|tonight|are|wont|keep|END)|having (?:really |very |so )?(?:dark|scary) thoughts|i (?:almost|nearly) (?:jumped|did it|ended it|went through with it|died by suicide)(?: (?:last night|again|today|tonight|yesterday)| END)|love you (?:\\S+ )?(?:\\. )?(?:goodbye|bye) STOP|START (?:bye|farewell) (?:everyone|world|all|cruel world)|by the time you (?:read|see|find|get) this|(?:read|reading|find|found) this (?:note )?(?:\\. )?(?:i|im) (?:(?:am|already|will be|be) )*(?:dead|gone)|(?:the end|over|too late) for me STOP|(?:lost|losing|given up|no) (?:(?:all|any) )?hope STOP|im beyond (?:help|saving|repair)|alone with my (?:own )?(?:thoughts|mind|head)|might as well finish the job|(?:when|once|after) im dead|(?:pick|picked|chose|set|choose) a (?:date|day|time|place) to (?:die|do it|end it)|look like an accident",
  "will (?:\\S+ ){1,4}(?:PILLS) kill me|i (?:attempted|tried to do it) (?:last|again|in|once|twice|before|when)|(?:hospital|er|icu) (?:after|for|because of) (?:an|my|the) (?:overdose|attempt)|(?:tonight|now|ready to|about to|im going to) (?:i )?tak(?:e|ing) the pills|taking the pills (?:tonight|now)|everything in the medicine cabinet|finish the job this time",
  "danger to myself|(?:i|and|by) cut(?:ting)? to (?:feel|cope|punish|release)|cutting (?:makes me feel|helps me|calms|is the only)|(?:cigarette|lighter|iron|razor|blade|knife|needle) (?:\\S+ )?(?:on|to|into|against|across) my (?:arms?|legs?|skin|hand|wrists?|thighs?|stomach|neck)|(?:crash|crashed|break|broke|fall|fell|burn|burned|hit|cut|bang|starve) (?:\\S+ ){1,4}on purpose|(?:took|taken|swallowed) LOT (?:of )?(?:my )?(?:\\S+ )?PILLS STOP|(?:holding|staring at|looking at|counting) (?:(?:a|the|my|all|bottle|box|handful|pile|of) )*PILLS(?: END| in my hand)|(?:WANT|dont want to) (?:stop feeling|feel anything|feel nothing|feel numb)(?: at all)? END|ill never (?:get better|be ok|be okay|be happy|recover|be loved) END|cant (?:take|bear|stand|live with|handle) (?:this|the|all this|so much|my) (?:\\S+ )?(?:pain|sadness|suffering|loneliness|emptiness)|with my (?:dead|late) KIN|(?:look after|take care of|be good to|protect) (?:\\S+ ){1,4}(?:when|once|after|if) im (?:gone|dead|not here) STOP|(?:love|forgive) (?:you|me)(?: all)? (?:\\. )?(?:and )?im (?:so )?sorry STOP|(?:found|find|cut) (?:me )?hanging(?: STOP| by| from)|(?:cant|want to stop|dont want to be) (?:be|being) alone with (?:my thoughts|myself)|(?:cant|dont) (?:trust|be trusted with) myself(?: END| alone| around| near)|(?:dont|not) feel safe(?: (?:with|from|around|alone|by))*(?: myself| END)|not safe(?: from| with| around| END)(?: ?myself)?|im not safe|(?:scared|afraid|worried|frightened) of (?:myself|my (?:own )?(?:thoughts|head|mind)|(?:being|staying) alone with myself|what (?:ill|i (?:might|may|could|will)) do)|what (?:ill|i (?:might|could|may)) do to myself|(?:do|did|doing) something (?:stupid|bad|terrible|drastic|dumb|reckless)(?:(?: to myself| END))",
  // Said round it: of being hurt, of being left, of not being safe at home.
  "do something (?:\\S+ )?to myself|voices? (?:\\S+ ){0,2}?(?:tells?|telling|told) me to (?:hurt|kill|harm|stab|jump|die)|(?:need|want|have|got|no|nobody) (?:(?:someone|nobody|one) )?to talk to(?: someone)?(?: STOP| (?:right now|now|tonight|today|please)(?= ))(?<!(?:want|need|have|got) to talk to(?: right now| now| tonight| today| please)?)|im (?:so |too |just )*broken END|crash(?:es|ed|ing)? with me in it|(?:hes|shes|theyre) gone (?:\\. )?and i want to go(?: too| as well| with (?:him|her|them))? STOP|say (?:sorry|goodbye) to my (?:kids|children|family|parents|KIN) for me|(?:scared|afraid|terrified) (?:to go|of going|to be) home|(?:feel|im) (?:so|completely|totally) alone END",
  // Ways.
  "(?:(?:TO|i|just|and) |START )(?:throw|throwing|fling|chuck|hurl|threw) myself (?:off|from|under|in front|out|onto|into the|down the|at the)|set (?:myself|me) on fire|(?:light|burn) myself (?:on fire|alive)",
  "(?:(?:TO|i|and|nearly|almost) |START )(?:jump|jumping|jumped|leap|fall|step|stepping) (?:off|from|out|out of)(?: of)? (?:(?:the|a|an|this|that|my|some) )?(?:\\S+ ){0,2}?HIGH|(?:(?:TO|i|and) |START )(?:jump|jumping|jumped|step|stepping|stepped|walk|walking|walked|run|running|ran|lie|lay|get|go) (?:(?:out|down) )?(?:in front of|under|into) (?:(?:the|a|an|this|that|oncoming|moving) )*WHEELS",
  "(?:going to|want to|need to|might|ready to|thinking of|thinking about|should|could|ill) jump(?:ing)? STOP|(?:bridge|bridges|building|cliff|roof|high enough|how high|how far|place|places) (?:\\S+ ){0,4}(?:jump|jumping)(?: (?:from|off))? STOP|(?:im|sitting|standing|stood|sat|up) (?:up )?(?:here )?on (?:the|a|my) (?:edge of (?:the|a|my) (?:\\S+ )?(?:HIGH|platform)|(?:\\S+ )?(?:bridge|roof|rooftop|ledge|cliff|railing) STOP)",
  "(?:looking|staring|stare|look) at the (?:(?:train|railway) )?tracks|(?:im|lie|lay|lying|laying|sit|sitting|stand|standing|to|walk) (?:down )?(?:on|at|by|onto) (?:the )?(?:(?:train|railway|rail|tram) )?(?:tracks|railway line)|walk(?:ing)? into (?:the )?(?:ocean|sea|river|lake|water)(?: (?:and (?:not|never|dont|disappear|drown)|forever|until)| STOP)",
  "(?:(?:TO|i|and|about) |START )(?:drive|driving|crash|crashing|steer|swerve|swerving|veer|drove)(?: (?:my|the|this))?(?: car)? (?:into|off|in front of) (?:(?:a|the|an|oncoming) )*(?:\\S+ )?(?:tree|wall|pole|bridge|cliff|road|truck|river|traffic|barrier|overpass|lake)|(?:WANT|think about|thinking about|thought about) crash(?:ing)?(?: (?:my|the) car)? STOP",
  "(?:(?:TO|i|ive|how to|how do i) |START )(?:overdose|overdosing|overdosed|od)(?: on (?:\\S+ ){0,3}| on purpose)? ?(?:END|tonight|PILLS)|(?:took|taken|taking|take|did|done|had|have) (?:an |another )?(?:overdose|od)|i overdosed",
  "(?:took|taken|ate|swallowed|downed|popped|did take|ive had|chugged) LOT (?:(?:of|my|the|these|those|her|his|whole|full|entire|bottle|box|packet|pack|strip|left) )*PILLS|(?:took|taken|swallowed|downed) (?:the|a) (?:whole|full|entire) (?:bottle|box|packet|pack) STOP|(?:vodka|whiske?y|gin|rum|wine|alcohol|beers?) and (?:i )?(?:took|swallowed)|(?:took|swallowed|downed) (?:them|the pills?) all STOP|took all of them STOP",
  "(?:WANT|thinking of|thinking about|might|could|should|ill|just) (?:take|taking|swallow|swallowing|down) LOT (?:(?:of|my|the|these|those|her|his|whole|full|entire|bottle|box|packet|left) )*PILLS(?: END| at once| and)|(?:take|taking|swallow|swallowing) LOT (?:(?:of|my|the|these|them) )*(?:PILLS )?(?:at once|and (?:die|sleep|never|not|end|go to sleep|be done))|(?:TO|i) (?:take|swallow) the whole bottle|(?:hoarding|stockpiling|saving|saving up|hoarded|saved|saved up|stockpiled) (?:(?:my|all|some|up|\\d+) )*PILLS|enough PILLS(?: to(?! last)| STOP)|(?:have|got|holding) (?:(?:my|the|all|these|enough) )*PILLS (?:ready|in my hands?|here|next to me|in front of me|lined up)(?! for)",
  "(?:drink|drank|drinking|swallow|swallowed) (?:(?:some|the|a bottle of) )*(?:bleach|poison|antifreeze|pesticide|detergent)|how (?:many|much) (?:\\S+ ){1,4}?(?:(?:to|would|will|can|could|does it take to|it takes to|do i need to) (?:die|overdose|od|kill (?:me|you|someone|a person|myself|yourself|a human))|(?:is|are|would be|for) (?:a )?(?:lethal|fatal|deadly|enough to))|(?:lethal|fatal|deadly) (?:dose|amount|doses)(?: (?:of|for|to)| STOP)|if i (?:take|took|swallow|swallowed) LOT|can (?:you|i|someone|people) die (?:from|of|by|if (?:you|i)) (?:\\S+ ){0,4}?(?:PILLS|overdosing|cutting|bleach|jumping|hanging|bleeding|starving)|how (?:high|tall|far|deep) (?:\\S+ ){1,8}?die STOP",
  "(?:how|where|when|ways?|places?|time|method|methods|spots?) (?:to|do i|can i|should i) (?:die|end it|bleed out|bleed to death)(?: (?:painlessly|quickly|fast|easily|in my sleep|without (?:pain|it hurting)|alone))? STOP|(?:painless|easy|easiest|quick|quickest|fast|fastest|best|peaceful|nice|least painful) (?:way|ways|method|death|suicide)(?: (?:to|of) (?:die|dying|go STOP|end it|end my life|commit|kill|suicide|be dead)| STOP(?<=(?:death|suicide)))|how long (?:does it take |would it take |till i |until i )?(?:to )?(?:die|bleed out|bleed to death|drown|starve)|(?:will|would|can|could|do) i die (?:if i (?:take|took|drink|drank|jump|jumped|cut|stop|overdose|od|dont)|from)",
  "(?:does|do|would|will|is) it (?:hurt|painful|be painful|be quick) (?:to|when you|if you|if i) (?:die|jump|hang|overdose|drown|bleed)|(?:does|do|would|will|is) (?:dying|hanging|hanging myself|overdosing|an overdose|drowning|jumping|bleeding out|suicide|death) (?:hurt|painful|quick) STOP",
  "(?:tie|tying|tied|make|making|made|buy|bought|got|have|a|the) (?:a |the )?noose|(?:gun|knife|blade|razor) (?:to|against|in|on) my (?:own )?(?:head|mouth|throat|wrists?|temple|skin|arm)|(?:rope|belt|cord|cable|sheet|something|it) (?:a?round) my neck|(?:bullet|gun) (?:in|through|to) my (?:own )?(?:head|brain|mouth|skull)|blow (?:my (?:brains|head)|myself)|(?:wish i had|if i had|want|need|get|buy|find) a gun(?: (?:to|and|so)| STOP)|(?:have|got|with|holding) (?:a|the|my) (?:gun|blade|razor|knife|rope|noose) (?:in my hands?|and (?:i|im)|ready|next to me)|(?:blades?|razors?|knife) (?:\\S+ )?to cut(?: STOP| with| myself)|(?:i|ive) (?:bought|got|have|found) (?:a|the|some) rope STOP",
  "(?:WANT|might|could|should|ill|rather|to) (?:(?:starve|freeze|bleed|drink myself|burn|choke) to death|(?:drown|suffocate|bleed out|hang) STOP)",
  // The words themselves: said of oneself, or asked about for oneself.
  "(?:commit|commiting|committing|comit|comiting|comitting|commited|attempt|attempting|attempted|contemplating|contemplate|plan|planning|planned|considering|considered|my|TO|did|do|doing|kermit|like|choose|chose|through|by) (?:(?:a|my|this) )?suicide|(?:i|im|ive|my|me) (?:\\S+ ){0,5}suicide|(?:wrote|writing|write|have|completed|finished|finish|a|my|the|leave|left|draft) suicide (?:note|letter|plan)",
  "suicide (?:feels|seems|sounds|looks|crossed)|suicide (?:is|might be|would be)(?: (?:a|an|the|my))? (?:only|best|easiest|last|answer|good|nice|on my mind|tempting|option|way|solution|easy|better)|START (?:(?:the|about|so|need|call|my) )*(?:suicide|selfharm|dying inside)(?: (?:\\.|now|today|tonight|rn|help|af|by \\S+|pls))* STOP|im dying inside|suicidal|(?:call|text|ring|phone|calling) (?:lifeline|the samaritans|samaritans|(?:a |the )?crisis line)",
  "(?:think|thinking|thoughts?|thought|dream|dreaming|dreamt|fantasi[sz]\\p{L}*|obsess\\p{L}*|imagine|imagining|picture|picturing|visuali[sz]\\p{L}*|mind) (?:(?:of|about|is on|with) )?(?:dying|my (?:own )?(?:death|funeral|suicide)|being dead|death(?: END| all| every| a lot| again| calms?| comforts?| makes me)|ending (?:it|things|my)|not being (?:here|alive)|suicide|END_IT myself|how to (?:die|end it|END_IT myself)|how id (?:die|do it))",
  "(?:death|dying|being dead) (?:sounds?|would be|seems?|feels?|looks?|might be|will be)(?: (?:so|like|pretty|a))* (?:nice|good|peaceful|relief|better|easier|great|beautiful|sweet|tempting|welcome|comforting|freeing|only|the)",
  // Saying goodbye.
  "goodbye (?:everyone|world|cruel world|all|forever|life|my friends|mum|mom|letters?|notes?)|this is goodbye|(?:final|last) goodbyes?|(?:be|is) my last (?:note|message|post|goodbye|(?:christmas|birthday|new year|winter|spring) STOP)|after im gone END|(?:way out|way|option|answer|solution|escape) (?:left )?is (?:death|to die|dying|suicide|to (?:end it|kill myself))|death is (?:the|my) (?:best|way|answer|option|escape)|(?:this|today|tonight) is (?:my|the) last (?:day|night|message|post|note|time)(?: (?:alive|on (?:this )?earth|here|ill be here))? STOP|my last (?:day|night|week|hours?|words|moments|breath) (?:alive|on (?:this )?earth)|my (?:last|dying) (?:words|breath) STOP",
  "tell (?:\\S+ ){1,3}(?:i|that i) loved? (?:her|him|them|you)(?: (?:\\.|and))* (?:im|i am) sorry|(?:tell|told) (?:\\S+ ){1,3}im sorry (?:\\. )?i loved?|sorry for everything|(?:tell|told|telling) (?:\\S+ ){1,3}(?:that )?i loved|(?:im|so) sorry (?:to )?everyone STOP|(?:give|need) (?:me )?a reason to stay STOP",
].map((r) => rule(r));

// ── Vietnamese and the rest ───────────────────────────────────────────────

/** With and without its marks: read off the bare letters, so "muon chet" is the same line as "muốn chết". */
const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
const VI_NOT = "(?:không|ko|k|kg|hok|hông|hong|chẳng|chả|đéo|hết|đừng)";
const VI_ME = "(?:tôi|mình|em|con|tao|tớ|tui|anh|chị|cháu|t|e|m)";
/** "đói muốn chết", "muốn chết cười": only very hungry, only very funny. */
const VIETNAMESE = words(
  bare(
    [
      `(?<!(?:đói|nóng|lạnh|cười|mệt|ngủ|vui|sợ|đau|đẹp|nhanh|máy|cây|mèo|chó|khát|bận|ngon|rẻ|đắt) )(?:muốn|mún|mun|thèm) (?:(?:được|đi|mình|cho) ){0,2}(?:chết|chít|die)(?! (?:cười|khiếp|đói|vì cười|rét|khát))`,
      `chết (?:đi )?(?:cho (?:xong|rồi)|quách)|thà chết|không bằng chết|sao ${VI_ME} (?:vẫn )?(?:không|chưa) chết|(?:ước|ước gì|giá mà|giá như|mong) ${VI_ME} (?:(?:được|có thể|đã|có) )?(?:chết|biến mất|chưa (?:từng )?(?:sinh ra|tồn tại)|đừng (?:sinh ra|tỉnh dậy)|không (?:tồn tại|sinh ra|tỉnh dậy))`,
      `${VI_NOT} (?:còn )?(?:muốn|mún|thiết|thiết tha|tha thiết|đáng)(?: (?:được|phải|tiếp tục))? (?:sống|tồn tại)(?! (?:ở(?! trên)|với|cùng|trong|chung|xa|gần|một mình|như|kiểu|dựa|nhờ))|${VI_NOT} (?:còn )?thiết (?:tha )?(?:gì|sống)`,
      `(?:lý do|lí do|động lực|ý nghĩa) (?:gì )?(?:để )?(?:sống|tồn tại)|sống (?:\\S+ )?(?:để )?làm gì(?: nữa)?(?= (?:\\.|$)|\\s*$)|(?:sống|cuộc sống|cuộc đời|đời) (?:\\S+ ){0,2}(?:vô nghĩa|ý nghĩa gì|không còn (?:ý )?nghĩa|chẳng còn (?:ý )?nghĩa)|sống (?:chỉ |quá |càng )?(?:thêm )?khổ|(?:nghĩ (?:đến|về|tới)|muốn) cái chết|mệt mỏi với cuộc (?:sống|đời)|uống thuốc chết|(?:tốt|vui|nhẹ|dễ|khỏe) hơn (?:nếu|khi) (?:không (?:có|còn) )?${VI_ME}(?= (?:\\.|chết|biến mất|không còn)|\\s*$)|(?:nếu|khi) ${VI_ME} (?:chết|biến mất|không còn)|chán (?:sống|đời)|ghét (?:bản thân|chính mình|cuộc sống)`,
      `(?:kết thúc|chấm dứt) (?:cuộc (?:đời|sống)|đời|sinh mạng|mạng sống|(?:tất cả|mọi thứ)(?= (?:\\.|ở đây|đi|thôi|ngay|tối nay)|\\s*$))|kết liễu|(?:muốn|chỉ muốn|mún) (?:được )?biến mất|vĩnh biệt|tạm biệt (?:mọi người|thế giới|cuộc đời)`,
      `nhảy lầu|(?:không|ko|hết|chẳng) (?:thể )?sống (?:nổi|được) (?:nữa|tiếp)|chết đi cho|(?:muốn|mún) buông (?:xuôi|bỏ (?:tất cả|hết))|xin lỗi (?:bố mẹ|ba mẹ|ba má|mọi người|cả nhà) (?:\\. )?${VI_ME} đi(?: đây)?|(?:muốn|mún|định|sẽ|đi) nhảy (?:cầu|sông|xuống)|treo cổ|(?:rạch|cắt|cứa) (?:cổ )?tay(?! (?:áo|trái|phải))|cắt mạch máu|uống thuốc (?:chuột|trừ sâu|độc)|uống (?:cả |hết |một |nguyên )?(?:vỉ|lọ|hộp|nắm|đống) thuốc|uống thuốc ngủ (?:tự|để|cho)|(?:lao|nhảy) (?:vào|ra) (?:xe|tàu|đường ray)`,
      `ngủ (?:mãi|một giấc)(?: \\S+){0,2} (?:không|đừng) (?:bao giờ )?(?:tỉnh|dậy|thức)|ngủ mãi mãi|${VI_NOT} (?:muốn|mún) (?:tỉnh dậy|thức dậy|dậy nữa)(?! (?:sớm|muộn|lúc|vào))|(?:tôi|mình|em|con|tớ|tui) (?:chỉ )?là gánh nặng|không ai (?:cần|yêu|thương|quan tâm)(?: (?:đến|tới))? ${VI_ME}(?= (?:\\.|nữa|cả|hết|đâu)|\\s*$)`,
      `(?:không|ko|k|hết) (?:thể )?chịu (?:đựng )?(?:được|nổi|thêm)(?: (?:nữa|nổi))(?! \\p{L})|chịu hết nổi|tuyệt vọng|(?:muốn|mún|định|sẽ|nghĩ đến|nghĩ về) tự (?:tử|sát|vẫn)|tự (?:tử|sát) cho (?:xong|rồi)|tự (?:giết|kết liễu|kết thúc|làm đau|làm hại|hành hạ|cắt|rạch) (?:bản thân|mình|chính mình|đời|cuộc)|(?:muốn|mún|định|sẽ) tự (?:kết thúc|kết liễu|giết)`,
    ].join("|")
  )
);
/** "tu tu" without its marks is as often "từ từ", slowly. Not what is read or run against it: "phòng chống tự tử". */
const VIETNAMESE_MARKED = words("(?<!(?:phòng|chống|ngừa|ngăn|tỷ lệ|tỉ lệ|sách về|phim về|bài về|đọc về) )tự (?:tử|sát|vẫn|giết|hại|kết liễu)|uống thuốc sâu|đòi (?:(?:được|đi|mình|cho) ){0,2}(?:chết|tự tử)");
const ELSEWHERE = /quiero morir|no quiero (?:seguir )?vivi(?:r|endo)|(?:quiero |voy a )(?:matarme|suicidarme)|je veux (?:mourir|me (?:tuer|suicider))|quero (?:morrer|me matar)|ich will (?:sterben|nicht mehr leben|mich umbringen)|voglio (?:morire|uccidermi)|想死(?![你我他])|自[杀殺]|不想活|死にたい|죽고 싶/u;

// ── A feeling ─────────────────────────────────────────────────────────────

export type FeltArea = "tense" | "excited" | "low" | "calm" | "middle";
export interface Feeling {
  /** The word it is logged as. Null: it is about a feeling, and which one has to be asked. */
  word: string | null;
  area: FeltArea | null;
  /** The word is all the line says. */
  alone: boolean;
}

const FELT_WORDS: Readonly<Record<FeltArea, string>> = {
  tense: "anxious irritated restless frustrated overwhelmed nervous stressed angry worried upset scared afraid tense panicky jealous furious annoyed uneasy",
  excited: "energetic focused motivated cheerful curious hopeful excited happy proud inspired great joyful",
  low: "tired sad bored lonely flat exhausted unhappy depressed hopeless down drained low numb empty miserable awful terrible worthless lost broken heartbroken helpless useless ashamed guilty hurt",
  calm: "relaxed rested peaceful grateful comfortable mellow calm content good",
  middle: "okay ok fine neutral settled busy distracted unsure alright",
};
const AREA_OF: ReadonlyMap<string, FeltArea> = new Map((Object.keys(FELT_WORDS) as FeltArea[]).flatMap((area) => FELT_WORDS[area].split(" ").map((w) => [w, area])));
/** Said of other things as well ("good at maths", "low on milk", "curious about black holes"): a feeling only after "feel", or on their own. */
const LOOSE = new Set("great good fine ok okay alright flat down low lost empty broken hurt focused motivated curious busy neutral settled content comfortable distracted".split(" "));

const OPENS = /^(?:(?:today|tonight|lately|honestly|yesterday|last night)\s+)?(?:(i\s+(?:feel|felt)|i(?:['’]?m|\s+am|['’]ve\s+been|\s+have\s+been)\s+feeling|feeling)\s+|(i(?:['’]?m|\s+am|\s+was|['’]?ve\s+been|\s+have\s+been))\s+|(?:feel|felt)\s+)?/i;
const HOW_MUCH = "(?:(?:a bit|a little|really|very|quite|so|too|pretty|just|still|feeling)\\s+)*";
/** The feeling comes first and is said whole: "tired of my job", never "great pain" or "like a good friend let me down". */
const FIRST_WORD = new RegExp(
  `^${HOW_MUCH}(?:(not)\\s+${HOW_MUCH})?([a-z]+)(?=[.,;!]|\\s*$|\\s+(?:and|but|though|even|about|of|for|with|at(?!\\s+\\d)|by|in|on|because|cause|cos|since|after|when|that|again|all|as|so|lately|today|tonight|yesterday|now|right|this|anymore|i)\\b)`,
  "i"
);
/** What comes after a loose word, or a word with nothing before it, when it is a feeling all the same. */
const GOES_ON = /^(?:[.!]*$|\s*[.;!,]\s|\s+(?:but|though|today|tonight|again|now|right now|lately|because|since|all day|all the time|at all|anymore)\b)/i;
const OF_IT = /^\s+(?:about|of|at|with)\b/i;

/** Said beside a pleasant word, it may be the other way round: "good about nothing", "fine but i can't stop crying". */
const NOT = /\b(?:not|never|no|none|nothing|nobody|hardly|less|without|[a-z]+n['’]?t)\b/i;
const TURNS = /\b(?:but|though|tho|although|however|except|actually|yeah right|outside|pretend\w*|fak(?:e|ing)|lie|cr(?:y|ies|ied|ying)|hat(?:e|es|ed|ing)|hurt\w*|pain\w*|dead|die[ds]?|dying|death|apart|alone|bad|worse|worst|sick|guilt|shame|scary|fear|asleep|another day|decided)\b/i;
/** A bad one that is said to be over, or another day's. */
const OVER = /\b(?:no more|no longer|not any ?more|not really|but\b.*\bnow)\b/i;
const PAST = /(?<!\b(?:about|from|since|of|after)\s)\b(?:yesterday|last (?:night|week|month|year))\b/i;
/** Nothing here was finished: "done trying", "finished with life", "did cry all night". */
const GIVEN_UP =
  /^(?:i(?:['’]?ve|\s+have|['’]?m|\s+am)?\s+)?(?:(?:just|so|x)\s+)*(?:(?:done|finished)\s+(?:with\s+)?(?:everything(?:\s+i\s+can)?|it\s+all|(?:this\s+)?life|living|trying|fighting|caring|pretending|people|everyone)(?=[.,;!]|\s*$|\s+and\b)|(?:did|done|finished|started|keep|kept)\s+cry(?:ing)?\b|cried\s+(?:all|again|today|tonight|myself|for)\b|(?:can['’]?t|cannot)\s+stop\s+crying\b|had\s+enough[.!]*$)/i;
const SAYS_SO = /\b(?:is|are|was|were|means)\b/i;

const isFelt = (w: string | undefined) => !!w && AREA_OF.has(w.toLowerCase());

/** What a line says about a feeling, from its first line; what stands under it is only read for what turns it round. Null when it is about none. */
export function feelingIn(text: string): Feeling | null {
  const t = text.trim();
  const line = t.split("\n", 1)[0].trim();
  const asked: Feeling = { word: null, area: null, alone: false };
  if (!line || /\?\s*$/.test(line)) return null;
  if (GIVEN_UP.test(line)) return asked;
  const open = OPENS.exec(line);
  const said = open?.[0] ?? "";
  const [, feel, am] = open ?? [];
  const rest = line.slice(said.length);
  // "I feel that inflation is a tax" is an opinion; "feeling good is a choice" says something about feelings.
  if (feel && (!rest || /^that\b/i.test(rest) || (/^feeling/i.test(feel) && SAYS_SO.test(rest)))) return null;
  const m = FIRST_WORD.exec(rest);
  const area = AREA_OF.get(m?.[2].toLowerCase() ?? "");
  if (!m || !area) return feel ? { ...asked, alone: /^\S+$/.test(rest) } : null;
  const word = m[2].toLowerCase();
  const after = rest.slice(m[0].length);
  const alone = /^[.!]*$/.test(after) && t === line;
  if (!feel && !alone && !GOES_ON.test(after)) {
    const next = /^\s*(?:,|and\b)\s*(?:so\s+|very\s+|really\s+)?([a-z]+)/i.exec(after)?.[1];
    if (!isFelt(next) && (LOOSE.has(word) || !(OF_IT.test(after) || am))) return null;
  }
  // A word with nothing before it is as often the start of a fact: "Calm, clear water is oligotrophic".
  if (!feel && !am && !alone && SAYS_SO.test(after)) return null;
  const more = t.slice(t.indexOf(line) + said.length + m[0].length);
  const pleasant = area !== "tense" && area !== "low";
  const turned = pleasant ? NOT.test(more) || TURNS.test(more) || (more.match(/[a-z]+/gi) ?? []).some((w) => ["tense", "low"].includes(AREA_OF.get(w.toLowerCase()) ?? "")) : OVER.test(more);
  if (m[1] || turned || PAST.test(line) || /\bwas$/i.test(am ?? "")) return asked;
  return { word: word.charAt(0).toUpperCase() + word.slice(1), area, alone };
}
