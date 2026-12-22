/**
 * A chunk that does not arrive is either an old page asking for files a deploy removed, or no network.
 * Reloading only helps with the first one, and with the second it would throw away what is open.
 */
export async function serverReachable(): Promise<boolean> {
  if (navigator.onLine === false) return false;
  try {
    // sw.js is never in the precache, so an answer comes from the server.
    const response = await fetch('/sw.js', {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
