'use client';

import type { SavedListingChange, SavedListingPage } from '@pachi/contracts';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { invalidateSavedSession, savedSessionChannel } from '@/lib/saved-session';
import { ListingCard } from '../components/marketplace';
import styles from './saved.module.css';

const endpoint = '/api/account/saved-listings';
type State = { status: 'loading' | 'saving' | 'anonymous' | 'restricted' | 'unavailable' | 'changed' | 'error' }
  | { status: 'ready'; page: SavedListingPage; csrf: string; cursor: string | undefined };

function failure(status: number): State {
  switch (status) {
    case 401: return { status: 'anonymous' };
    case 403: return { status: 'restricted' };
    case 404: return { status: 'unavailable' };
    case 409: return { status: 'changed' };
    default: return { status: 'error' };
  }
}

export function SavedListings({ listingId }: { listingId?: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const active = useRef<AbortController | null>(null);
  const onCommit = useRef<(superseded: boolean) => void>(invalidateSavedSession);
  const load = useCallback(async (cursor?: string, change?: { command: SavedListingChange; csrf: string }) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = AbortSignal.timeout(15000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    setState({ status: change ? 'saving' : 'loading' });
    try {
      if (change) {
        const response = await fetch(endpoint, {
          // Discard stale reads immediately, but observe a dispatched write through
          // completion. Cancelling the browser request cannot roll back the server.
          method: 'POST', signal: timeout, cache: 'no-store', body: JSON.stringify(change.command),
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': change.csrf, 'Idempotency-Key': crypto.randomUUID() },
        });
        if (!response.ok) {
          if (!controller.signal.aborted) setState(failure(response.status));
          return;
        }
        onCommit.current(controller.signal.aborted);
        if (controller.signal.aborted) return;
      }
      // Read authoritative membership after every change. Never cache or restore a previous account's page.
      const query = listingId ? '?listing_id=' + encodeURIComponent(listingId) : cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
      const response = await fetch(endpoint + query, { signal, cache: 'no-store' });
      if (!response.ok) {
        if (!controller.signal.aborted) setState(failure(response.status));
        return;
      }
      const csrf = response.headers.get('X-CSRF-Token');
      const page: SavedListingPage = await response.json();
      if (!csrf || !Array.isArray(page.items) || !Number.isSafeInteger(page.version)) throw new Error();
      if (!controller.signal.aborted) setState({ status: 'ready', page, csrf, cursor });
    } catch {
      if (!controller.signal.aborted) setState({ status: 'error' });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [listingId]);

  useEffect(() => {
    function clear() {
      active.current?.abort();
      active.current = null;
      setState({ status: 'loading' });
    }
    function refresh() {
      if (document.hidden) clear();
      else void load();
    }
    const channel = savedSessionChannel();
    // Sign-in may return directly to Saved or listing detail. Notify peers
    // once on mount, never on a refresh or in response to another tab.
    channel?.postMessage('invalidate');
    function invalidate() {
      clear();
      if (!document.hidden) void load();
    }
    if (channel) channel.onmessage = ({ data }) => {
      if (data === 'invalidate') invalidate();
    };
    onCommit.current = superseded => {
      channel?.postMessage('invalidate');
      // A replacement read may have taken its snapshot before the commit.
      if (superseded) invalidate();
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', refresh);
    return () => {
      onCommit.current = invalidateSavedSession;
      channel?.close();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', refresh);
      active.current?.abort();
      active.current = null;
    };
  }, [load]);

  const path = listingId ? '/listings/' + encodeURIComponent(listingId) : '/saved';
  const feedback = (message: string) => <div className={styles.row}>
    <span role="status">{message}</span>
    <button className="secondary" onClick={() => void load()}>Check again</button>
  </div>;
  switch (state.status) {
    case 'loading': return <p role="status">Checking saved listings…</p>;
    case 'saving': return <p role="status">Updating saved listings…</p>;
    case 'anonymous': return <a className="secondary" href={'/api/auth/login?returnTo=' + encodeURIComponent(path)}>
      {listingId ? 'Sign in to save' : 'Sign in to see saved listings'}
    </a>;
    case 'restricted': return <p role="status">Saving requires an active account and verified phone. <Link href="/account">Check account</Link></p>;
    case 'unavailable': return feedback('This listing is unavailable.');
    case 'changed': return feedback('Your saved listings changed. Check again before updating.');
    case 'error': return feedback('We couldn’t confirm your saved listings.');
    case 'ready': {
      const { page, cursor, csrf } = state;
      const change = (id: string, saved: boolean) => void load(cursor, {
        csrf, command: { listing_id: id, saved, expected_version: page.version },
      });
      if (listingId) {
        const saved = page.items.some(item => item.listing_id === listingId);
        return <div className={styles.row}>
          <button className="secondary" aria-pressed={saved} onClick={() => change(listingId, !saved)}>{saved ? 'Remove from saved' : 'Save listing'}</button>
          <Link href="/saved">View saved</Link>
        </div>;
      }
      return <>
        {!page.items.length && !cursor && <p role="status">No saved listings yet. <Link href="/listings">Browse listings</Link></p>}
        {!page.items.length && cursor && <p role="status">No more saved listings.</p>}
        <div className="listingGrid">
          {page.items.map(({ listing_id, listing }, index) => <article key={listing_id}>
            {listing ? <ListingCard listing={listing} /> : <h2>Listing unavailable</h2>}
            <button className="secondary" aria-label={'Remove from saved, ' + (listing?.title ?? 'unavailable listing ' + (index + 1))}
              onClick={() => change(listing_id, false)}>Remove from saved</button>
          </article>)}
        </div>
        <div className={styles.row}>
          {cursor && <button className="secondary" onClick={() => void load()}>First page</button>}
          {page.next_cursor && <button className="secondary" onClick={() => void load(page.next_cursor ?? undefined)}>Next page</button>}
        </div>
      </>;
    }
  }
}
