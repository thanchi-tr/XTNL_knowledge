package com.xtnl.app.data

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** A call's result: the data, or a line the app can show as is (the server's `error`). */
sealed interface Outcome<out T> {
    data class Ok<T>(val value: T) : Outcome<T>
    data class Err(
        val message: String,
        val code: String? = null,
        val status: Int? = null,
        /** The server couldn't be reached at all (no answer), as opposed to answering "no". */
        val offline: Boolean = false,
        /** People to talk to, in place of saving the line (POST /log). */
        val support: CheckSupport? = null,
    ) : Outcome<Nothing>
}

inline fun <T, R> Outcome<T>.map(f: (T) -> R): Outcome<R> = when (this) {
    is Outcome.Ok -> Outcome.Ok(f(value))
    is Outcome.Err -> this
}

/**
 * The mobile API (docs/mobile-api.md). Two implementations: [HttpApi] (the
 * server) and [DemoApi] (realistic fake data, chosen in Settings). Every
 * write takes the clientId the caller generated, so a retry of the same deed
 * sends the same id and the server answers it once.
 */
interface XtnlApi {
    suspend fun check(): Outcome<CheckData>
    /**
     * A tick. [minutes] (1-480, blueprint P7: the long-press sheet's chips) is counted with the web drawer's clamp;
     * [sessionId] names the timer it counts (P23: a proof task's); [pages] (1-2000, P24) are a reading task's pages, sent
     * as `proof { kind: PAGES, qty }`. All left out: a tick at the estimate, as before. [yesterday] (P7: a row of /check's
     * Yesterday lane) sends day "yesterday": it books on yesterday at T 1.00, as the web's Record yesterday; else "today".
     * [day] (P8, D34): the row's own life day ("2026-10-25"), fixed at the tap and sent as is on every try, the offline
     * queue's replays included, so a tick made before 04:00 books on that day whenever it lands (the server books only
     * today or yesterday by its own clock). Null: the word, as before.
     */
    suspend fun completeTask(
        templateId: String, mvv: Boolean, clientId: String, minutes: Int? = null, sessionId: String? = null, pages: Int? = null, yesterday: Boolean = false,
        day: String? = null,
    ): Outcome<CompleteResult>
    /** A proof task's timer (blueprint P23): one runs at a time (a start stops any other). [clientId] is the start's key. */
    suspend fun startTimer(templateId: String, clientId: String): Outcome<TimerResult>
    /** Its stop: the minutes wait for the tick that counts them. */
    suspend fun stopTimer(sessionId: String, clientId: String): Outcome<TimerResult>
    suspend fun undoTask(instanceId: String, clientId: String): Outcome<UndoTaskResult>
    /**
     * An owed card's action (blueprint P22): [action] "makeup" (in full, ×0.85), "minimum" or "accept" (the loss). A full
     * make-up of a proof must brings its [minutes], a reading must's its [pages] (sent as `proof`). [clientId] is required:
     * a retry sends the same one, and it lands once. Refused while the server has Duty off (/check's dutyOn).
     */
    suspend fun makeUp(instanceId: String, action: String, clientId: String, minutes: Int? = null, pages: Int? = null): Outcome<MakeUpResult>
    suspend fun workDone(id: String, clientId: String): Outcome<WorkResult>
    suspend fun workReopen(id: String, clientId: String): Outcome<WorkResult>
    suspend fun reviewQueue(limit: Int): Outcome<ReviewQueue>
    /** A multiple choice's option, checked by the server. */
    suspend fun answer(ideaId: String, answer: JsonElement, combo: Int, sessionMisses: Int, clientId: String): Outcome<AnswerResult>
    /**
     * The reader's own rating after seeing the answer: [got], or not yet. [at] is the instant of the tap (ISO), sent as is
     * on every try, so one that waited on the phone is judged when it was given; [clientId] is its key: it counts once.
     */
    suspend fun rate(ideaId: String, got: Boolean, at: String, sessionMisses: Int, clientId: String): Outcome<AnswerResult>
    suspend fun log(text: String, section: String, clientId: String): Outcome<LogResult>
    /** The same line saved as it is typed, after its answer was people to talk to ([Outcome.Err.support]). */
    suspend fun logAnyway(text: String, section: String, clientId: String): Outcome<LogResult> = log(text, section, clientId)
    suspend fun logUndo(undo: JsonObject, clientId: String): Outcome<Unit>
    suspend fun ideasMeta(): Outcome<IdeasMeta>
    suspend fun createIdea(body: JsonObject): Outcome<IdeaResult>
    /** The main quest, this week's sprint and Today's three (read only; blueprint P15). */
    suspend fun quests(): Outcome<QuestsData>
    /** The five attributes, Capital's reading, the avatar targets and the skills: the web's Status card (read only; blueprint P1, P4, P5). */
    suspend fun status(): Outcome<StatusPanel>
    /** You › Mall: the rewards the user lists, each with its price and hint, and the credits over them (read only; blueprint P18). */
    suspend fun mall(): Outcome<MallData>
    /** Lists a reward, as You › Mall's Add sheet does (blueprint P18). Edit and archive stay on the web. */
    suspend fun addReward(title: String, category: String, price: Int, note: String?, cooldownDays: Int?, clientId: String): Outcome<AddRewardResult>
    /**
     * Buys a reward, as Buy then Confirm on You › Mall does (blueprint P19): its price in credits, never more than the
     * balance. [clientId] is required and is the purchase's key: a retry sends the same one, and it is bought once.
     */
    suspend fun buyReward(rewardId: String, clientId: String): Outcome<BuyResult>
    /** Undoes a purchase inside its ten minutes (blueprint P19), once. */
    suspend fun undoBuy(purchaseId: String, clientId: String): Outcome<UndoBuyResult>
    /**
     * Health Connect's walks, hikes and weigh-ins (blueprint P27): one batch of the sync (health/HealthSync). Each walk
     * lands once per record (a resend is a duplicate), the backfill (before [HealthBatch.since]) is recorded only.
     */
    suspend fun syncHealth(batch: HealthBatch, clientId: String): Outcome<HealthSyncResult>
    /**
     * The 5-second check-in (health phase 2; D1, D9): one check-in, booked at its own [CheckinBody.at]. [clientId] is
     * required and keys the row: a retry and the offline queue's replay send the same one with the same body, and it is
     * logged once. Its values travel only in this body; the answer's line is the time alone.
     */
    suspend fun checkin(body: CheckinBody, clientId: String): Outcome<CheckinResult>
    /** A check-up's quote kept, let go or shown ([deed]: keep, unkeep, seen). It pays nothing and never waits. */
    suspend fun quote(key: String, deed: String, clientId: String): Outcome<QuoteResult>
    /** The receipt's Undo: the check-in's own Delete (harmless twice: one already gone answers deleted 0). Never queued. */
    suspend fun checkinUndo(id: String, clientId: String): Outcome<CheckinUndoResult>
    /**
     * One set of the open lift (health phase 2; D12): the web row's ✓, booked at its own [LiftSetBody.doneAt]. [clientId]
     * is required and keys the set: a resend lands once. Keep, Fix and Finish stay on the web.
     */
    suspend fun liftSet(body: LiftSetBody, clientId: String): Outcome<LiftSetResult>

    /** Places: every visit, newest first. A record, never a reward. */
    suspend fun places(): Outcome<PlacesData>
    suspend fun placeVisit(id: String): Outcome<PlaceVisitPage>
    /** A check-in, or an edit when [body] has an `id` (core/PlaceLine.body). [clientId] keys the visit: a resend lands once. */
    suspend fun placeSave(body: JsonObject, clientId: String): Outcome<PlaceSaved>
    /** The whole place, every visit to it. */
    suspend fun placeFavourite(id: String, on: Boolean, clientId: String): Outcome<PlaceFavourite>
    /** The visit and its photos, for good: the screen asks first. */
    suspend fun placeDelete(id: String, clientId: String): Outcome<PlaceDeleted>
    /** One photo and its thumbnail (JPEG) into the visit's place [ord]: a resend replaces it. */
    suspend fun placePhoto(visitId: String, ord: Int, full: ByteArray, thumb: ByteArray): Outcome<PlacePhotoSaved>
    /** One stored image's bytes. */
    suspend fun placeImage(id: String): Outcome<ByteArray>
}
