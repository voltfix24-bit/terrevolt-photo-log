import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { fotoVerzendpoging, FOTO_POGING_MS, FOTO_TIMEOUT } from "@/lib/foto-verzendpoging";
import { syncPendingPhotos, type SyncDeps } from "@/lib/sync-service";
import { LEASE_MS } from "@/lib/offline-queue";
import type { UploadResultaat } from "@/lib/fotos-service";

afterEach(() => vi.useRealTimers());
describe("vastgelopen fotoverzending", () => {
  it('bewaart een herstelverzoek wanneer de actieve wachtrijleesactie faalt', async () => {
    let weiger: (e: Error) => void;
    const plan = vi.fn();
    const deps: SyncDeps = { pending: () => new Promise((_, reject) => { weiger = reject; }), klaar: async () => true, fout: async () => true, opruimen: async () => {}, comprimeer: async f => f, upload: vi.fn(), plan };
    const eerste = syncPendingPhotos(undefined, deps);
    const tweede = syncPendingPhotos(undefined, deps);
    const fouten = Promise.allSettled([eerste, tweede]);
    weiger!(new Error('fictieve lokale leesfout'));
    expect((await fouten).map(x => x.status)).toEqual(['rejected', 'rejected']);
    expect(plan).toHaveBeenCalledExactlyOnceWith(1000);
    expect(await syncPendingPhotos(undefined, { ...deps, pending: async () => [] })).toMatchObject({ gelukt: 0 });
  });
  it('laat een tweede herstelverzoek op de echte uitkomst wachten en verwerkt nieuwe items', async () => {
    let vrij: () => void;
    const wacht = new Promise<void>(r => { vrij = r; });
    let fase = 0;
    const klaar = vi.fn(async (_id: string) => true);
    const deps: SyncDeps = {
      pending: vi.fn(async () => fase++ === 0 ? [{ id: 'a', stationId: 'S', categorie: 'C', file: new Blob(['a']), fileName: 'a.jpg', voorbereid: true, pad: 'q_a.jpg' }] : fase === 2 ? [{ id: 'b', stationId: 'S', categorie: 'C', file: new Blob(['b']), fileName: 'b.jpg', voorbereid: true, pad: 'q_b.jpg' }] : []),
      klaar, fout: vi.fn(), opruimen: async () => {}, comprimeer: async f => f,
      upload: async pad => { if (pad === 'q_a.jpg') await wacht; return { ok: true, pad, url: 'https://example.invalid/foto', al: false }; },
    };
    const eerste = syncPendingPhotos(undefined, deps);
    const tweede = syncPendingPhotos(undefined, deps);
    let afgerond = false; void tweede.then(() => { afgerond = true; });
    await Promise.resolve(); expect(afgerond).toBe(false);
    vrij!();
    expect(await eerste).toMatchObject({ gelukt: 2, mislukt: 0 });
    expect(await tweede).toMatchObject({ gelukt: 2, mislukt: 0 });
    expect(klaar.mock.calls.map(x => x[0])).toEqual(['a', 'b']);
  });
  it("breekt een stilgevallen poging af vóór de lease verloopt", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal;
    const poging = fotoVerzendpoging(async (s) => { signal = s; return new Promise(() => {}); });
    const fout = expect(poging).rejects.toThrow(FOTO_TIMEOUT);
    await vi.advanceTimersByTimeAsync(FOTO_POGING_MS);
    await fout;
    expect(signal!.aborted).toBe(true);
    expect(FOTO_POGING_MS).toBeLessThan(LEASE_MS);
  });
  it("bewaart de vastgelopen foto als fout, verstuurt de volgende en negeert een late bevestiging", async () => {
    vi.useFakeTimers();
    let laat: (r: UploadResultaat) => void;
    const klaar = vi.fn(async () => true), fout = vi.fn(async () => true);
    const skip = vi.fn(async () => {});
    const deps: SyncDeps = {
      pending: async () => ["a", "b"].map(id => ({ id, stationId: "fictief", categorie: "Trafo", file: new Blob([id]), fileName: `${id}.jpg`, voorbereid: true, pad: `q_${id}.jpg` })),
      klaar, fout, opruimen: async () => {}, comprimeer: async f => f, ophefSkip: skip,
      upload: vi.fn(async (pad): Promise<UploadResultaat> => pad === "q_a.jpg" ? new Promise<UploadResultaat>(resolve => { laat = resolve; }) : { ok: true, pad, url: "https://example.invalid/foto", al: false }),
    };
    const poging = syncPendingPhotos(undefined, deps);
    await vi.advanceTimersByTimeAsync(FOTO_POGING_MS);
    expect(await poging).toMatchObject({ gelukt: 1, mislukt: 1 });
    expect(fout).toHaveBeenCalledWith("a", FOTO_TIMEOUT, "overig");
    expect(klaar).toHaveBeenCalledTimes(1);
    expect(klaar).toHaveBeenCalledWith("b");
    laat!({ ok: true, pad: "q_a.jpg", url: "https://example.invalid/foto", al: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(klaar).toHaveBeenCalledTimes(1);
    expect(skip).toHaveBeenCalledTimes(1);
    // De gedeelde syncvergrendeling is ook weer vrij.
    expect(await syncPendingPhotos(undefined, { ...deps, pending: async () => [] })).toMatchObject({ mislukt: 0 });
  });
});