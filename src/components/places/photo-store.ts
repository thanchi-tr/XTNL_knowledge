/**
 * The photos of a check-in not sent yet, kept on this device (IndexedDB) so Back, a reload or a closed tab never costs
 * them. Only what the browser re-encoded is kept (photo-encode.ts: no metadata), never the picked file. Browser only.
 * Every call resolves whatever happens: with no IndexedDB (a private window), no room, or a store that never answers,
 * the form works as it does without it and says nothing. Nothing about a photo goes to a log.
 *
 *   keepPhotos(draftId, photos)    a draft's photos, in their order; the key is the draft's clientId (draft-store.ts)
 *   readPhotos(draftId)            them again; [] when there are none
 *   forgetPhotos(draftId)          once the server has them, and on Start over
 *   keepUnsent(visitId, photos)    a saved visit's photos the server has not answered for, each with its place in the
 *                                  visit; none left forgets them. readUnsent · forgetUnsent
 *   stillUnsent(kept, stored)      which of them the visit does not have: one that arrived though its answer was lost
 *                                  is there already, and is never sent again
 *
 * Whatever is older than PHOTOS_KEEP_MS goes at the next use. The calls run one after another, in the order they were made.
 */
import { PHOTOS_MAX, type VisitPhoto } from "@/lib/places";
import type { EncodedImage, EncodedPhoto } from "./types";

const DB = "xtnl-places";
const STORE = "photos";
/** As long as a draft's words (draft-store.ts PLACE_DRAFT_KEEP_MS). */
export const PHOTOS_KEEP_MS = 7 * 86_400_000;
/** A store that has not answered by then is taken as absent. */
const WAIT_MS = 3000;

/** A photo and the place it goes to in its visit, fixed at its first send. */
export interface UnsentPhoto {
  ord: number;
  photo: EncodedPhoto;
}

interface Kept {
  id: string;
  at: number;
  photos: EncodedPhoto[];
  ords: number[] | null;
}

const visitKey = (visitId: string) => `visit:${visitId}`;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const factory = globalThis.indexedDB as IDBFactory | undefined;
      if (!factory) return resolve(null);
      const req = factory.open(DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** One transaction; `miss` when anything in it, or before it, goes wrong. */
async function run<T>(mode: IDBTransactionMode, miss: T, work: (store: IDBObjectStore, give: (v: T) => void) => void): Promise<T> {
  const db = await openDb();
  if (!db) return miss;
  try {
    return await new Promise<T>((resolve) => {
      let out = miss;
      const tx = db.transaction(STORE, mode);
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => resolve(miss);
      tx.onabort = () => resolve(miss);
      work(tx.objectStore(STORE), (v) => {
        out = v;
      });
    });
  } catch {
    return miss;
  } finally {
    try {
      db.close();
    } catch {
      // Closed already.
    }
  }
}

let line: Promise<unknown> = Promise.resolve();
/** After the call before it, and never longer than WAIT_MS for whoever waits. */
function inTurn<T>(miss: T, job: () => Promise<T>): Promise<T> {
  const next = line.then(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(miss), WAIT_MS);
    });
    return Promise.race([job().catch(() => miss), late]).finally(() => clearTimeout(timer));
  });
  line = next;
  return next;
}

const isImage = (v: unknown): v is EncodedImage => {
  const i = v as EncodedImage | null;
  return !!i && i.blob instanceof Blob && i.blob.size > 0 && i.width > 0 && i.height > 0;
};
const isPhoto = (v: unknown): v is EncodedPhoto => isImage((v as EncodedPhoto | null)?.full) && isImage((v as EncodedPhoto | null)?.thumb);

function put(id: string, photos: readonly EncodedPhoto[], ords: number[] | null, now: number): Promise<void> {
  return inTurn<void>(undefined, () =>
    run<void>("readwrite", undefined, (store) => {
      sweep(store, now);
      if (photos.length === 0) store.delete(id);
      else store.put({ id, at: now, photos: photos.slice(0, PHOTOS_MAX), ords } satisfies Kept);
    })
  );
}

/** What is over its week goes, whoever's it is. */
function sweep(store: IDBObjectStore, now: number): void {
  const all = store.getAll() as IDBRequest<Kept[]>;
  all.onsuccess = () => {
    for (const row of all.result) if (typeof row?.at !== "number" || now - row.at > PHOTOS_KEEP_MS) store.delete(row.id);
  };
}

function get(id: string, now: number): Promise<Kept | null> {
  return inTurn<Kept | null>(null, () =>
    run<Kept | null>("readonly", null, (store, give) => {
      const req = store.get(id) as IDBRequest<Kept | undefined>;
      req.onsuccess = () => {
        const row = req.result;
        if (row && typeof row.at === "number" && now - row.at <= PHOTOS_KEEP_MS && Array.isArray(row.photos) && row.photos.every(isPhoto)) give(row);
      };
    })
  );
}

export function keepPhotos(draftId: string, photos: readonly EncodedPhoto[], now: number = Date.now()): Promise<void> {
  return put(draftId, photos, null, now);
}

export async function readPhotos(draftId: string, now: number = Date.now()): Promise<EncodedPhoto[]> {
  return (await get(draftId, now))?.photos ?? [];
}

export function forgetPhotos(draftId: string): Promise<void> {
  return put(draftId, [], null, Date.now());
}

export function keepUnsent(visitId: string, photos: readonly UnsentPhoto[], now: number = Date.now()): Promise<void> {
  return put(
    visitKey(visitId),
    photos.map((p) => p.photo),
    photos.map((p) => p.ord),
    now
  );
}

export async function readUnsent(visitId: string, now: number = Date.now()): Promise<UnsentPhoto[]> {
  const row = await get(visitKey(visitId), now);
  if (!row?.ords || row.ords.length !== row.photos.length) return [];
  return row.photos.map((photo, i) => ({ ord: row.ords![i], photo }));
}

export function forgetUnsent(visitId: string): Promise<void> {
  return put(visitKey(visitId), [], null, Date.now());
}

/**
 * The photos the visit does not have yet, each with a place that is free. One the visit holds already, by its measures and
 * its bytes and at whatever place (an edit elsewhere closes the places up), arrived though its answer was lost. A place taken by another photo (an edit on another device) is never written over: the
 * next free one is used, and with none free the visit has all it can keep.
 */
export function stillUnsent(kept: readonly UnsentPhoto[], stored: readonly VisitPhoto[]): UnsentPhoto[] {
  const taken = new Set(stored.map((p) => p.ord));
  const same = (p: VisitPhoto, k: UnsentPhoto) =>
    p.full.width === k.photo.full.width &&
    p.full.height === k.photo.full.height &&
    (p.full.sizeBytes === undefined ? p.ord === k.ord : p.full.sizeBytes === k.photo.full.blob.size);
  const left = kept.filter((k) => !stored.some((p) => same(p, k)));
  const out: UnsentPhoto[] = left.filter((k) => !taken.has(k.ord));
  for (const k of out) taken.add(k.ord);
  for (const k of left) {
    if (out.includes(k)) continue;
    const free = Array.from({ length: PHOTOS_MAX }, (_, i) => i).find((i) => !taken.has(i));
    if (free === undefined) break;
    taken.add(free);
    out.push({ ...k, ord: free });
  }
  return out.sort((a, b) => a.ord - b.ord);
}
