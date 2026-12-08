/** Foreground events are recovery opportunities, not a background polling loop. */
export function luisterFotoHerstel(hervat: () => void): () => void {
  let laatst = -Infinity;
  const herstel = () => {
    if (!navigator.onLine || document.visibilityState === 'hidden') return;
    const nu = Date.now();
    if (nu - laatst < 1000) return; // focus + pageshow + visibility often arrive together
    laatst = nu;
    hervat();
  };
  window.addEventListener('focus', herstel);
  window.addEventListener('pageshow', herstel);
  document.addEventListener('visibilitychange', herstel);
  herstel();
  return () => {
    window.removeEventListener('focus', herstel);
    window.removeEventListener('pageshow', herstel);
    document.removeEventListener('visibilitychange', herstel);
  };
}