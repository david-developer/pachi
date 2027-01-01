import { NextResponse } from 'next/server';
import { staffAccess, staffCookie, validCsrf } from './session';
import { staffConfig } from './config';

export async function listingModerationProxy(path: string, request: Request): Promise<Response> {
  const cookie = await staffCookie();
  if (!cookie.id) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
  if (request.method === 'POST' && !validCsrf(request, cookie.csrf)) return NextResponse.json({ error: 'CSRF_REJECTED' }, { status: 403 });
  const token = await staffAccess(cookie.id).catch(() => null);
  if (!token) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
  try {
    const response = await fetch(`${staffConfig().api}/v1/staff/listing-revisions${path}`, {
      method: request.method,
      headers: { authorization: `Bearer ${token}`, ...(request.method === 'POST' ? { 'content-type': 'application/json' } : {}) },
      ...(request.method === 'POST' ? { body: await request.text() } : {}),
      cache: 'no-store', signal: AbortSignal.timeout(10_000),
    });
    if (response.headers.get('content-type')?.startsWith('image/')) return new Response(await response.arrayBuffer(), { status: response.status, headers: { 'content-type': response.headers.get('content-type') ?? 'image/webp', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
    return NextResponse.json(await response.json(), { status: response.status, headers: { 'cache-control': 'no-store' } });
  } catch {
    // An upstream timeout may occur after commit. Preserve the caller's retry key.
    return NextResponse.json({ error: 'REVIEW_UNAVAILABLE' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
