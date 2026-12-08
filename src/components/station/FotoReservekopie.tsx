import { useState } from 'react';
import { toast } from 'sonner';
import { Pressable, T } from '@/components/apple/Primitives';

export function FotoReservekopie({ stationId }: { stationId: string }) {
  const [bezig, setBezig] = useState(false);
  const [kopie, setKopie] = useState<{ stationId: string; blob: Blob } | null>(null);
  const blob = kopie?.stationId === stationId ? kopie.blob : null;
  const bereid = async () => {
    setBezig(true);
    try {
      const [{ getStationQueue }, { maakFotoReservekopie }] = await Promise.all([import('@/lib/offline-queue'), import('@/lib/foto-reservekopie')]);
      const bytes = await maakFotoReservekopie(await getStationQueue(stationId));
      setKopie({ stationId, blob: new Blob([new Uint8Array(bytes).buffer], { type: 'application/zip' }) });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Reservekopie maken mislukt. Er is niets gewist.'); }
    finally { setBezig(false); }
  };
  // A separate user click retains Safari user activation after asynchronous ZIP generation.
  const bewaar = async () => {
    if (!blob) return;
    const naam = `Fotokopie-${stationId.slice(0, 8)}.zip`;
    const file = new File([blob], naam, { type: 'application/zip' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Fotoreservekopie' }); return; }
      catch (e) { if ((e as DOMException).name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = naam;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  return <div style={{ marginBottom: 8 }}>
    <p style={{ fontSize: 14, color: T.bodyOnBg, margin: '4px 0' }}>Wis geen websitegegevens. Maak voor extra zekerheid een kopie van de foto’s die nog op dit toestel staan.</p>
    <Pressable disabled={bezig} onClick={blob ? bewaar : bereid} style={{ minHeight: 48, color: T.green, fontSize: 15, fontWeight: 600, padding: '0 4px' }}>
      {bezig ? 'Reservekopie voorbereiden…' : blob ? 'Reservekopie bewaren' : 'Fotoreservekopie maken'}
    </Pressable>
    {blob && <p role="status" style={{ fontSize: 14, color: T.bodyOnBg }}>Kopie klaar. Kies op je iPhone ‘Bewaar in Bestanden’. Dit verandert niets aan de foto’s of verzending in de app.</p>}
  </div>;
}