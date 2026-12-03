export function xml(value: string) {
  return value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]!);
}
export function xmlResponse(body: string) {
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' + body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Answer 503 rather than an empty or partial file when the content API is down, so crawlers retry and keep the last copy. */
export async function unavailableOnError(build: () => Promise<Response>) {
  try { return await build(); }
  catch {
    return new Response('Temporarily unavailable\n', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '300', 'Cache-Control': 'no-store' },
    });
  }
}
