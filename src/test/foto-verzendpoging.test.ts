import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { fotoVerzendpoging, FOTO_POGING_MS, FOTO_TIMEOUT } from "@/lib/foto-verzendpoging";
import { syncPendingPhotos, type SyncDeps } from "@/lib/sync-service";
import { LEASE_MS } from "@/lib/offline-queue";
import type { UploadResultaat } from "@/lib/fotos-service";

afterEach(() => vi.useRealTimers());
describe("vastgelopen fotoverzending", () => {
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