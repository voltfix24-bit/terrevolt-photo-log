import { afterEach, describe, expect, it, vi } from 'vitest';
import { luisterFotoHerstel } from '@/lib/foto-herstel';
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
describe('fotoherstel bij terugkeer', () => {
  it('hervat bij starten en opnieuw zichtbaar worden zonder dubbele gelijktijdige gebeurtenissen', () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const hervat = vi.fn(); const stop = luisterFotoHerstel(hervat);
    expect(hervat).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('focus'));
    expect(hervat).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1100);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(hervat).toHaveBeenCalledTimes(2);
    stop(); vi.advanceTimersByTime(1100); window.dispatchEvent(new Event('pageshow'));
    expect(hervat).toHaveBeenCalledTimes(2);
  });
  it('verstuurt niets wanneer offline of verborgen', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const hervat = vi.fn(); const stop = luisterFotoHerstel(hervat);
    online.mockReturnValue(true); window.dispatchEvent(new Event('focus'));
    expect(hervat).not.toHaveBeenCalled(); stop();
  });
});