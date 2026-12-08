import { describe, expect, it } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import JSZip from 'jszip';
import { maakFotoReservekopie } from '@/lib/foto-reservekopie';
import type { QueueItem } from '@/lib/offline-queue';
describe('lokale fotoreservekopie', () => {
  it('bewaart alle exacte bytes met unieke namen en categorie zonder status te wijzigen', async () => {
    const items = ['uploading', 'error', 'done'].map((status, i) => ({ id: String(i), stationId: 'fictief', categorie: 'Zekering waarde', status, fileName: 'IMG.jpg', timestamp: '2026-12-08', file: new NodeBlob([`foto-${i}`]), pad: `q_${i}.jpg` })) as unknown as QueueItem[];
    const bytes = await maakFotoReservekopie(items);
    const zip = await JSZip.loadAsync(bytes);
    for (let i = 0; i < 3; i++) expect(await zip.file(`fotos/000${i+1}_IMG.jpg`)!.async('string')).toBe(`foto-${i}`);
    const meta = JSON.parse(await zip.file('fotogegevens.json')!.async('string'));
    expect(meta.map((x: QueueItem) => x.status)).toEqual(['uploading', 'error', 'done']);
    expect(meta.every((x: QueueItem) => x.categorie === 'Zekering waarde')).toBe(true);
    expect(items.map(x => x.status)).toEqual(['uploading', 'error', 'done']);
  });
  it('meldt een lege of onleesbare kopie zonder succes', async () => {
    await expect(maakFotoReservekopie([])).rejects.toThrow('niets gewist');
    await expect(maakFotoReservekopie([{ file: new NodeBlob([]) } as unknown as QueueItem])).rejects.toThrow('ongewijzigd');
  });
});