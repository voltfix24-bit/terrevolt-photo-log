import { getPendingPhotos, markDone, markError, ruimVerstuurdOp, claimItem, bevries, type QueueItem } from './offline-queue';
import imageCompression from 'browser-image-compression';
// Eigen kopie van de compressiebibliotheek voor de worker: anders laadt hij die van een externe CDN,
// wat op zwak mobiel bereik eindeloos kan blijven hangen.
import compressieLibUrl from 'browser-image-compression/dist/browser-image-compression.js?url';
import { uploadEnRegistreer, wachtrijPad, geregistreerdWachtrijPad, type Db } from './fotos-service';
import { supabase } from '@/integrations/supabase/client';
import { fotoVerzendpoging, controleerFotoPoging } from './foto-verzendpoging';

export type SyncResultaat = { gelukt: number; mislukt: number; fouten: string[] };

/** Absence is legitimate; an RLS-filtered zero-row delete is not proof of absence. */
export async function ophefSkipNaFoto(stationId: string, categorie: string, db: Db = supabase, signal?: AbortSignal): Promise<void> {
  const wis = db.from('categorie_skips').delete().eq('station_id', stationId).eq('categorie', categorie);
  const { error } = await (signal ? wis.abortSignal(signal) : wis);
  if (error) throw error;
  controleerFotoPoging(signal);
  const lees = db.from('categorie_skips').select('id').eq('station_id', stationId).eq('categorie', categorie);
  const check = await (signal ? lees.abortSignal(signal) : lees);
  if (check.error) throw check.error;
  if (!Array.isArray(check.data) || check.data.length > 0) throw new Error('N.v.t. niet opgeheven — controleer de beheerstatus; foto blijft lokaal bewaard');
}

export const isBeheerFout = (msg: string) => /row.level|permission|beheer|42501|pin nodig|not allowed|unauthori[sz]ed|403/i.test(msg);

export const COMPRESSIE_MS = 30_000;

/** Eenmalige voorbereiding: compressie naar JPEG, begrensd in tijd; mislukt of duurt die te lang, dan het origineel. */
export async function bereidFotoVoor(f: File, ms = COMPRESSIE_MS): Promise<Blob> {
  if (f.type === 'image/heic' || /\.heic$/i.test(f.name)) return f;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const opTijd = new Promise<Blob>((res) => { timer = setTimeout(() => { controller.abort(); res(f); }, ms); });
  try {
    const werk = imageCompression(f, { maxSizeMB: 2, maxWidthOrHeight: 1920, useWebWorker: true, fileType: 'image/jpeg', initialQuality: 0.85, libURL: new URL(compressieLibUrl, location.href).href, signal: controller.signal })
      .catch(() => f);
    return await Promise.race([werk, opTijd]);
  } catch { return f; }
  finally { if (timer) clearTimeout(timer); }
}

type Item = Pick<QueueItem, 'id' | 'stationId' | 'categorie' | 'file' | 'fileName'> & Partial<QueueItem>;
export type SyncDeps = {
  pending: () => Promise<Item[]>;
  /** Eigenaar-gecontroleerd; false = lease intussen bij een ander, niets gewijzigd. */
  klaar: (id: string, eigenaar?: string) => Promise<boolean | void>;
  fout: (id: string, msg: string, soort?: 'beheer' | 'overig', eigenaar?: string) => Promise<boolean | void>;
  /** Eerder geregistreerd pad van dit queue-ID (oude items zonder vastgelegd pad). */
  bestaandPad?: (item: Item, signal?: AbortSignal) => Promise<string | null>;
  /** Plant een herpoging op het moment dat een vreemde lease verloopt. */
  plan?: (ms: number) => void;
  /** Eigenaar van deze syncinstantie (tests: twee tabs). */
  eigenaar?: string;
  opruimen: () => Promise<void>;
  comprimeer: (f: File) => Promise<Blob>;
  upload: typeof uploadEnRegistreer;
  ophefSkip?: (stationId: string, categorie: string, signal?: AbortSignal) => Promise<void>;
  /** Claimt het item exclusief (lease); null = een andere tab/worker is ermee bezig. */
  claim?: (id: string, eigenaar: string) => Promise<Item | null>;
  /** Legt blob+pad vast vóór transport; false = niet vastgelegd, dus niet versturen. */
  bevries?: (id: string, eigenaar: string, blob: Blob, pad: string) => Promise<boolean>;
};

const standaard: SyncDeps = {
  pending: getPendingPhotos, klaar: markDone, fout: markError, opruimen: () => ruimVerstuurdOp(),
  comprimeer: bereidFotoVoor, upload: uploadEnRegistreer, ophefSkip: (s, c, signal) => ophefSkipNaFoto(s, c, supabase, signal),
  claim: claimItem, bevries,
  bestaandPad: (i, signal) => geregistreerdWachtrijPad(i.stationId, i.categorie, i.id, supabase, signal),
  plan: planHerpoging,
};

/** Bevestigde uploads per station; App vernieuwt precies die stations. */
export const SYNC_RESULTAAT_EVENT = 'foto-sync-resultaat';

let timer: ReturnType<typeof setTimeout> | undefined;
let timerOp = 0;
/** Eén gerichte timer op het vroegste leaseverloop; geen polling van alle foto's. */
export function planHerpoging(ms: number) {
  const op = Date.now() + ms;
  if (timer && timerOp <= op) return;
  if (timer) clearTimeout(timer);
  timerOp = op;
  timer = setTimeout(() => { timer = undefined; timerOp = 0; void syncPendingPhotos().catch(() => undefined); }, Math.max(0, ms) + 250);
}

const tabEigenaar = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random());
let lopendeSync: Promise<SyncResultaat> | undefined;
let nogEens = false;

/**
 * Verstuurt de wachtrij. Een item wordt pas klaar gemarkeerd na bevestigde opslag, registratie en
 * opgeheven N.v.t. Elk item heeft één bevroren blob en één vast pad, dus retries convergeren naar
 * één bestand en één rij. Achtergrondwerk vraagt nooit om de PIN: beheerweigeringen blijven staan
 * als 'beheer' en worden na "beheer-veranderd" opnieuw geprobeerd.
 */
export async function syncPendingPhotos(onProgress?: (done: number, total: number) => void, deps: SyncDeps = standaard): Promise<SyncResultaat> {
  if (lopendeSync) { nogEens = true; return lopendeSync; }
  if (!navigator.onLine) return { gelukt: 0, mislukt: 0, fouten: [] };
  lopendeSync = voerSyncUit(onProgress, deps).finally(() => {
    lopendeSync = undefined;
    // A requested follow-up must survive an IDB read/claim/cleanup rejection too.
    if (nogEens) { nogEens = false; deps.plan?.(1000); }
  });
  return lopendeSync;
}

async function voerSyncUit(onProgress: ((done: number, total: number) => void) | undefined, deps: SyncDeps): Promise<SyncResultaat> {
  const res: SyncResultaat = { gelukt: 0, mislukt: 0, fouten: [] };
  const eigenaar = deps.eigenaar ?? tabEigenaar;
  // Eigenaarcontrole alleen als er werkelijk een lease is genomen.
  const eig: [string] | [] = deps.claim ? [eigenaar] : [];
    do {
      nogEens = false;
      const pending = await deps.pending();
      let n = 0;
      let vroegsteLease = Infinity;
      for (const kandidaat of pending) {
        if (!navigator.onLine) break; // niets verwijderen wanneer het netwerk onderweg wegvalt
        let item: Item | null;
        try { item = deps.claim ? await deps.claim(kandidaat.id, eigenaar) : kandidaat; }
        catch {
          // Lokale opslag weigerde deze ene foto bij te werken: niet de hele wachtrij stoppen.
          res.mislukt++; res.fouten.push(`${kandidaat.fileName}: foto kon op dit toestel niet worden bijgewerkt`);
          onProgress?.(res.gelukt + res.mislukt, pending.length); n++;
          continue;
        }
        if (!item) {
          // Vreemde, nog geldige lease (bijv. van een gecrashte sessie): hervat zodra die verloopt.
          if (kandidaat.status === 'uploading' && kandidaat.leaseTot) vroegsteLease = Math.min(vroegsteLease, kandidaat.leaseTot);
          continue;
        }
        try {
          await fotoVerzendpoging(async (signal) => {
            let blob: Blob = item.file; let pad = item.pad;
            if (!item.voorbereid || !pad) {
              const bestaand = deps.bestaandPad ? await deps.bestaandPad(item, signal) : null;
              controleerFotoPoging(signal);
              if (bestaand) pad = bestaand; // eerder geregistreerd: hetzelfde bestand hergebruiken, geen nieuwe extensie/rij
              else {
                blob = await deps.comprimeer(new File([item.file], item.fileName, { type: item.file.type }));
                controleerFotoPoging(signal);
                pad = wachtrijPad(item.stationId, item.categorie, item.id, blob, item.fileName);
              }
              if (deps.bevries && !await deps.bevries(item.id, eigenaar, blob, pad)) throw new Error('Foto kon niet worden vastgelegd op dit toestel');
            }
            controleerFotoPoging(signal);
            const r = await deps.upload(pad, blob, { stationId: item.stationId, categorie: item.categorie, volgorde: 0 }, undefined, signal);
            controleerFotoPoging(signal);
            if ("fout" in r) throw new Error(r.fout);
            await deps.ophefSkip?.(item.stationId, item.categorie, signal);
            controleerFotoPoging(signal);
            if (await deps.klaar(item.id, ...eig) !== false) {
              res.gelukt++;
              window.dispatchEvent(new CustomEvent(SYNC_RESULTAAT_EVENT, { detail: { stationId: item.stationId, pad } }));
            }
          });
        } catch (e) {
          const msg = (e as Error)?.message || 'Onbekende fout';
          res.mislukt++; res.fouten.push(`${item.fileName}: ${msg}`);
          await deps.fout(item.id, msg, isBeheerFout(msg) ? 'beheer' : 'overig', ...eig).catch(() => {});
        }
        onProgress?.(res.gelukt + res.mislukt, pending.length);
        n++;
      }
      await deps.opruimen();
      if (vroegsteLease < Infinity) deps.plan?.(vroegsteLease - Date.now());
    } while (nogEens && navigator.onLine);
    return res;
}
