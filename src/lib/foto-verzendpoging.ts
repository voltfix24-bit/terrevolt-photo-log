/** Korter dan de wachtrijlease: een stilgevallen verbinding mag de overige foto's niet blokkeren. */
export const FOTO_POGING_MS = 90_000;
export const FOTO_TIMEOUT = "Versturen duurt te lang — foto blijft op dit toestel bewaard. Probeer opnieuw.";

export function controleerFotoPoging(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error(FOTO_TIMEOUT);
}

export async function fotoVerzendpoging<T>(werk: (signal: AbortSignal) => Promise<T>, ms = FOTO_POGING_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const fout = new Error(FOTO_TIMEOUT);
      reject(fout);
      controller.abort(fout);
    }, ms);
  });
  try { return await Promise.race([deadline, werk(controller.signal)]); }
  finally { clearTimeout(timer!); }
}