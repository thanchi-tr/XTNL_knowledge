import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { getCurrentUserId } from "@/lib/user";
import { maybeMaintainLife } from "@/lib/settlement";
import { IDEA_MASTERY_POINTS } from "@/lib/mastery";
import { recordTodaySnapshot } from "@/lib/snapshot";
import { todayKey } from "@/lib/life-day";
import { MASTERY_LEVEL } from "@/lib/xp";
import { loadTodayBoard } from "@/lib/tasks";
import type { BoardData } from "@/lib/today-board";
import { getDailyStreak, type DailyStreak } from "@/lib/streak";
import { ShellTitle } from "@/components/shell/ShellTitle";
import { CharacterHero, YouPurse } from "@/components/home/CharacterHero";
import { LifeNote } from "@/components/home/LifeNote";
import { AttributeRadar, MasteryCard, ReadyCallout } from "@/components/home/SheetSections";
import { StatusPanel } from "@/components/home/StatusPanel";
import { GoalNow } from "@/components/home/GoalNow";
import { YearNow } from "@/components/year/YearNow";
import { yearBriefs } from "@/lib/year-goal-read";
import { YouDays } from "@/components/home/YouDays";
import { YouOffers } from "@/components/home/YouOffers";
import { loadMainGoal } from "@/lib/goal-day-server";
import { statusPanelOf } from "@/lib/status-panel";
import { loadAvatar } from "@/lib/avatar-server";
import { loadSkills } from "@/lib/competency-server";
import { loadConditionBasis } from "@/lib/skill-decay-server";
import { attributeConditionsOf, traitsConditionLineOf } from "@/lib/skill-decay";
import { addAvatarTarget, archiveAvatarTarget, editAvatarTarget, logAvatarReading } from "@/app/actions/avatar";
import { learnPerk } from "@/app/actions/momentum";
import { pickFreeEmblem } from "@/app/actions/skills";
import { DayCards } from "@/components/home/DayCards";
import { dayCardsOf, type DayCardsView } from "@/components/home/day-cards";
import { Glyph } from "@/components/glyph/Glyph";
import { Icon } from "@/components/ui/Icon";
import { ChestArt } from "@/components/reward/ChestArt";
import { COLLECTION_PATH, MALL_PATH, SKILLS_PATH } from "@/components/shell/nav";
import { ROADMAP_HREF } from "@/components/roadmap/roadmap-links";
import { creditsOn } from "@/lib/credits";
import { loadMall } from "@/lib/mall-server";
import { collectionRowOf, mallRowOf, skillsRowOf } from "./_lib/rows";
import { loadSheet } from "./_lib/sheet";
import { loadMonthDoneCore } from "@/lib/task-style-server";
import { monthKeyOf } from "@/lib/task-style";
import { loadGrowth } from "@/lib/growth-server";
import { MonthDoneCard } from "@/components/task-style/MonthDoneCard";
import { loadMomentum, settleMomentum } from "@/lib/momentum-server";
import { loadLevel } from "@/lib/level-server";
import { picksKeyOf } from "@/lib/picks-seen";
import { loadEmblemPicks } from "@/lib/skill-effects";
import { loadWallet } from "@/lib/credits-server";
import { MomentsPull } from "@/components/today/MomentumCard";

export const metadata: Metadata = { title: "Character" };

/** The Edit avatar sheet's writes (blueprint P4): the server actions, passed to the client sheet. */
const AVATAR_ACTIONS = { addAvatarTarget, editAvatarTarget, archiveAvatarTarget, logAvatarReading };
/** What the offers under the level write with. */
const OFFER_ACTIONS = { learnPerk, pickFreeEmblem };

// Levels, balance and ownership change on every review and unlock.
export const dynamic = "force-dynamic";

/** The Full day, or null: a missing read or a failure here leaves it out, never an error page. */
function dayCardsOrNull(board: BoardData | null, streak: DailyStreak | null): DayCardsView | null {
  if (!board || !streak) return null;
  try {
    return dayCardsOf(board, streak);
  } catch (err) {
    console.error("[you] day cards unavailable", err);
    return null;
  }
}

/**
 * You › Character: what you have become, the level first. From the top: the sky of your level behind the Crest with your
 * title, the level bar with the XP to the next, and what there is to choose; the main goal with the road just around it;
 * the days (the week, its medal, what the last 30 days really held); the collection, by the chest in use; what you hold; then the attributes, the traits, the
 * month's done, the goals and mastery, one way to the skills once something is done, one to the Mall while it is no tab and
 * holds a reward, and one quiet link to the roadmap.
 *
 * A part with nothing in it is left out, so an empty account sees no zero: no sky and no number before the first XP, no
 * days before the first deed, no purse, no traits. An empty month's calendar is folded, and an attribute with nothing in
 * it is only named. The Full day shows while Duty counts (day-cards.ts).
 *
 * Everything loads in one wave, with no Suspense and no skeleton inside, so nothing shifts in under the hero (the swap
 * from loading.tsx to the page is a replacement, not a shift).
 */
export default async function YouSheetPage() {
  const now = new Date();
  const userId = getCurrentUserId();
  // After the response, nothing here waits on either: today's Field snapshot (so a week from
  // now the radar and Knowledge have a real "7 days ago"), then life's one maintenance chain
  // (settle any day that is due, then judge the weeks, then the roadmap step; idempotent, single
  // flight, and it writes only on a server allowed to write). A kept week's Seal plays on the
  // next load.
  after(async () => {
    try {
      await recordTodaySnapshot();
    } finally {
      await maybeMaintainLife(userId);
    }
  });
  // The life day the cards' dates are read against, from the same `now` the loaders used: a client
  // component never falls back to its own clock, so the server render and hydration agree across
  // the 04:00 turn.
  const today = todayKey(now);
  // Momentum's lazy writes (momentum.md §A.1: the day's quest set, a past day's ready chest, a milestone or a
  // checkpoint reached) before the sheet reads its XP and MP; their persisted moments are pulled once on arrival.
  // Before MOMENTUM_LAUNCH_DAY, or on a server that only reads, it returns at once and writes nothing; it never throws.
  const settled = await settleMomentum(userId, today, { now, collect: true });
  // One wave: the sheet (cached) and the Full day's reads (Today's cached board and its streak; a failure reads as none).
  // The rest load beside it, each a failed read of its own: the month's done tasks (the card reads them again), the
  // days with the skill points, the gifts left to pick, and the avatar's targets.
  const monthRead = loadMonthDoneCore(userId, monthKeyOf(today)).catch(() => null);
  const momentumRead = loadMomentum(userId, today, { now, collect: true }).catch(() => null);
  const picksRead = loadLevel(userId)
    .then((l) => loadEmblemPicks(userId, l.level))
    .catch(() => null);
  const avatarRead = loadAvatar(userId, now).catch(() => null);
  // The skills (blueprint P5), counted on the Status rows: a failed read counts none.
  const skillsRead = loadSkills(userId, { fields: false }).catch(() => null);
  // Each attribute's condition (blueprint P28) on the Status rows: null at once, with no read, while DECAY_LAUNCH_DAY is
  // not in force, and a failed read shows none.
  const conditionRead = loadConditionBasis(userId, now).catch(() => null);
  // The credits wallet (blueprint P16), the purse's Credits line: {live: false} with no read while CREDITS_LAUNCH_DAY is
  // not in force (no line), and a failed read shows none.
  const walletRead = loadWallet(userId, now).catch(() => null);
  // While credits don't count the Mall is no tab, so a reward already listed (the phone app can) has its way there from
  // here. With the tab there is no read, and a failed read shows no row.
  const mallRead = creditsOn(today) ? null : loadMall(userId, { now: () => now }).catch(() => null);
  // "Last 30 days": what was really done, counted (growth.ts), under the week. A failed read shows no counts.
  const growthRead = loadGrowth(userId, now).catch((err) => {
    console.error("[you] the last 30 days' counts unavailable", err);
    return null;
  });
  // The main goal (Brain › Goals), under the level; null when it could not be read. It never throws.
  const goalRead = loadMainGoal(userId, now);
  const yearRead = yearBriefs(userId, now);
  const [s, board, streak] = await Promise.all([loadSheet(userId, now), loadTodayBoard(userId, today, now).catch(() => null), getDailyStreak(userId).catch(() => null)]);
  const month = await monthRead;
  const momentum = await momentumRead;
  const live = momentum?.live ? momentum : null;
  const picks = await picksRead;
  const offersSeen = picksKeyOf({ perks: (live?.perkOffer.length ?? 0) > 0, points: live?.points.total ?? 0, gifts: (picks?.offer.length ?? 0) > 0, level: s.levelView.level });
  const avatar = await avatarRead;
  const skills = await skillsRead;
  const wallet = await walletRead;
  const mall = await mallRead;
  const growth = await growthRead;
  const basis = await conditionRead;
  const goal = await goalRead;
  const year = await yearRead;
  const day = dayCardsOrNull(board, streak);
  // The five attributes from the sheet's own life view and Knowledge row: the levels the hero counts; each with its
  // targets, its skills counted and (P28) its condition.
  const status = statusPanelOf(s.life, s.knowledge, avatar, skills ? skills.skills : null, basis ? attributeConditionsOf(basis) : null);
  // The Traits card's quiet line (P28, D24b): the radar reads the traits at condition; null while off and at 100%.
  const traitsLine = traitsConditionLineOf(basis ? attributeConditionsOf(basis) : null);
  const launched = s.life.launched;
  const skillsRow = skillsRowOf(skills ? skills.skills.length : null, s.fieldsInUse, s.levelView.xp > 0);
  // No row while momentum is off or unread: without it there is no chest.
  const collectionRow = live ? collectionRowOf(live.collect, s.levelView.xp > 0) : null;
  const mallRow = mall ? mallRowOf(mall.rewards.length, mall.archived.length) : null;

  return (
    <>
      <ShellTitle eyebrow="You" title="Character" />
      <MomentsPull when={settled.wrote} />
      <div className="you-sheet">
        <CharacterHero level={s.levelView} title={s.title} epithet={s.epithet} transcendent={s.transcendent} distance={s.distance} tracks={s.life.edges}>
          <YouOffers points={live?.points.left ?? 0} perks={live?.perkOffer ?? []} picks={picks?.left ?? 0} emblems={picks?.offer ?? []} gift={picks?.level} seen={offersSeen} {...OFFER_ACTIONS} />
        </CharacterHero>
        <div className="you-col">
          {year.length > 0 ? <YearNow goals={year} /> : <GoalNow view={goal} />}
          <YouDays days={live?.days ?? null} growth={growth} />
          {collectionRow && (
            <div className="card you-aim-link">
              <Link className="collapsed you-coll" href={COLLECTION_PATH}>
                <ChestArt size={44} trim={live?.trim ?? null} />
                <span>
                  <b>Collection</b>
                  {collectionRow.words && <small>{collectionRow.words}</small>}
                </span>
                <Icon name="chev" size={16} className="ink-2" />
              </Link>
            </div>
          )}
          <YouPurse balance={s.balance} owned={s.owned} credits={wallet?.live ? { balance: wallet.balance, today: wallet.today } : null} />
          {s.ready && <ReadyCallout ready={s.ready} balance={s.balance} />}
          <div className="you-month">
            <MonthDoneCard today={today} initial={month && month.ok ? month.value : null} />
          </div>
        </div>
        <div className="you-col">
          <StatusPanel panel={status} avatar={avatar ? { view: avatar, today, actions: AVATAR_ACTIONS } : null} />
          {s.top.length > 0 && (
            <AttributeRadar radar={s.radar} hasGhost={s.hasGhost} top={s.top} life={{ launched, contributes: s.life.contributions.length > 0 }} {...(traitsLine ? { conditionLine: traitsLine } : {})} />
          )}
          {day && <DayCards view={day} />}
          {s.lifeNote && <LifeNote />}
          <div className="you-after">
            <MasteryCard
              ladder={s.goals}
              launched={launched}
              today={s.today}
              mastered={s.mastered}
              tiers={s.tiers}
              rungs={s.rungs}
              pays={{ points: IDEA_MASTERY_POINTS, level: MASTERY_LEVEL }}
            />
            {/* The skills and what the fields come from: a page of its own, not a tab. */}
            {skillsRow && (
              <div className="card you-aim-link">
                <Link className="collapsed" href={SKILLS_PATH}>
                  <Icon name="star" size={20} />
                  <b>Skills</b>
                  <span className="you-row-n">{skillsRow}</span>
                  <Icon name="chev" size={16} className="ink-2" />
                </Link>
              </div>
            )}
            {mallRow && (
              <div className="card you-aim-link">
                <Link className="collapsed" href={MALL_PATH}>
                  <Icon name="bag" size={20} />
                  <b>Mall</b>
                  <span className="you-row-n">{mallRow}</span>
                  <Icon name="chev" size={16} className="ink-2" />
                </Link>
              </div>
            )}
            {/* The aim and its roadmap live in Ideas › Roadmap; one quiet way there from the character, while no goal of the year stands. */}
            {year.length === 0 && (
              <div className="card you-aim-link" data-tour="you-aim">
                <Link className="collapsed" href={ROADMAP_HREF}>
                  <Glyph name="route" size={20} inherit />
                  <b>Aim and roadmap</b>
                  <Icon name="chev" size={16} className="ink-2" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
