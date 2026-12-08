import JSZip from 'jszip';
import type { QueueItem } from './offline-queue';

/** Exact local bytes, unique entries, and a manifest; exporting is never upload confirmation. */
export async function maakFotoReservekopie(items: QueueItem[]): Promise<Uint8Array> {
  if (!items.length) throw new Error('Geen lokaal bewaarde foto’s gevonden. Er is niets gewist.');
  const zip = new JSZip();
  const manifest = [];
  for (const [i, item] of items.entries()) {
    if (!item.file?.size) throw new Error('Een foto kon niet worden gelezen. De wachtrij blijft ongewijzigd.');
    const naam = item.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'foto.jpg';
    const bestand = `fotos/${String(i + 1).padStart(4, '0')}_${naam}`;
    zip.file(bestand, new Uint8Array(await item.file.arrayBuffer()));
    manifest.push({ bestand, id: item.id, stationId: item.stationId, categorie: item.categorie, status: item.status, pad: item.pad, timestamp: item.timestamp, laatsteFout: item.laatsteFout });
  }
  zip.file('fotogegevens.json', JSON.stringify(manifest, null, 2));
  zip.file('LEESMIJ.txt', 'Reservekopie van de foto’s die op dit toestel bewaard zijn bij het maken van deze kopie.\nDit is geen bevestiging van een geslaagde upload en geen volledig online dossier.\nDe foto’s in de app en hun verzendstatus zijn niet gewijzigd.\nBewaar dit ZIP-bestand in Bestanden op je toestel.');
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}