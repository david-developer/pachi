import { csrfValid } from '@/lib/csrf';
import { webAuthSession } from '@/lib/server-auth';

const api = process.env.PACHI_API_URL ?? 'http://localhost:3001';
const privacy = { 'Cache-Control': 'private, no-store' };
const failure = (status: number) => new Response(null, { status, headers: privacy });

async function saved(request: Request) {
  try {
    const { cookie, auth } = await webAuthSession();
    if (!auth) return failure(401);
    const write = request.method === 'POST';
    const url = new URL(request.url);
    if (write && !await csrfValid(request, cookie.csrfToken)) return failure(403);
    if (url.searchParams.size > (write ? 0 : 1) ||
        [...url.searchParams.keys()].some(key => !['listing_id', 'cursor'].includes(key))) return failure(400);

    const headers = new Headers({ authorization: `Bearer ${auth.accessToken}` });
    let body: string | undefined;
    if (write) {
      const key = request.headers.get('idempotency-key');
      if (!key || request.headers.get('content-type')?.split(';')[0] !== 'application/json') return failure(400);
      headers.set('idempotency-key', key);
      headers.set('content-type', 'application/json');
      try { body = JSON.stringify(await request.json()); } catch { return failure(400); }
    }
    const response = await fetch(`${api}/v1/account/saved-listings${url.search}`, {
      method: request.method, body: body ?? null, headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return failure(response.status);
    if (!cookie.csrfToken) { cookie.csrfToken = crypto.randomUUID(); await cookie.save(); }
    return Response.json(await response.json(), { headers: { ...privacy, 'X-CSRF-Token': cookie.csrfToken } });
  } catch {
    return failure(503);
  }
}

export { saved as GET, saved as POST };
