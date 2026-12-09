// iOS/WebKit weigert soms een Blob opnieuw in IndexedDB te schrijven; de wachtrij mag daar niet op vastlopen.
import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("browser-image-compression", () => ({ default: vi.fn() }));
import { bevries, claimItem, getDB, getPendingPhotos, markDone, markError, queuePhoto } from "@/lib/offline-queue";

const weigerBlobs = () => {
  const echt = IDBObjectStore.prototype.put;
  const echtAdd = IDBObjectStore.prototype.add;
  const check = (v: unknown) => { if (v && typeof v === "object" && Object.values(v).some((x) => x instanceof NodeBlob || x instanceof Blob)) throw new DOMException("Error preparing Blob/File data to be stored in object store", "UnknownError"); };
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) { check(v); return echt.call(this, v, k); });
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) { check(v); return echtAdd.call(this, v, k); });
};

beforeEach(async () => { vi.restoreAllMocks(); await (await getDB()).clear("photo-queue"); });
afterEach(() => vi.restoreAllMocks());

describe("fotowachtrij zonder Blob-writes", () => {
  it("bewaren, claimen, vastleggen en afronden lukken terwijl de opslag geen Blob accepteert", async () => {
    weigerBlobs();
    const id = await queuePhoto("S", "Trafo", new NodeBlob(["abc"], { type: "image/jpeg" }) as unknown as Blob, { id: "S-1", pad: "p/q_S-1.jpg", fileName: "a.jpg" });
    const geclaimd = await claimItem(id, "tab");
    expect(geclaimd?.status).toBe("uploading");
    expect(geclaimd?.file.size).toBe(3);
    expect(await bevries(id, "tab", new NodeBlob(["abcd"], { type: "image/jpeg" }) as unknown as Blob, "p/q_S-1.jpg")).toBe(true);
    expect(await markError(id, "tijdelijk", "overig", "tab")).toBe(true);
    const [fout] = await getPendingPhotos("S");
    expect(fout.status).toBe("error");
    expect(fout.file.size).toBe(3);
    await claimItem(id, "tab");
    expect(await markDone(id, "tab")).toBe(true);
    expect(await getPendingPhotos("S")).toHaveLength(0);
  });

  it("een oud item met Blob wordt bij claimen omgezet en blijft dezelfde foto", async () => {
    await (await getDB()).put("photo-queue", { id: "S-oud", stationId: "S", categorie: "Trafo", file: new NodeBlob(["oud!!"], { type: "image/jpeg" }) as unknown as Blob, fileName: "o.jpg", timestamp: "2026-01-01", status: "pending" });
    weigerBlobs();
    const item = await claimItem("S-oud", "tab");
    expect(item?.file.size).toBe(5);
    const ruw = await (await getDB()).get("photo-queue", "S-oud") as unknown as { file?: unknown; data?: ArrayBuffer };
    expect(ruw.file).toBeUndefined();
    expect(ruw.data?.byteLength).toBe(5);
  });
});
