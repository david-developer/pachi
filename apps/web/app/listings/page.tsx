'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { PublicListingSearchResponse } from '@pachi/contracts';
import { emptyListingSearch, listingSearchParams, readListingSearch, validateListingSearch } from '../../lib/listing-search';
import type { ListingSearchErrors, ListingSearchFilters } from '../../lib/listing-search';
import { ListingCard, ListingSkeletons, MarketplaceFooter, MarketplaceHeader, purposeLabel } from '../components/marketplace';
import './search-premium.css';

type SearchError = { message: string; pagination: boolean; restart: boolean };

export default function PublicListingsPage() {
  return <div className="marketplacePage premiumSearchPage"><MarketplaceHeader active="listings" /><main className="marketplaceContainer" id="main-content"><header className="searchIntro"><p className="searchBreadcrumb"><Link href="/">Home</Link><span aria-hidden="true"> / </span>Property search</p><div className="searchEditorialHeading"><div><p className="eyebrow">A PLACE FOR WHAT’S NEXT</p><h1>Find your next place.</h1></div><p>Homes, rooms, land and commercial spaces.<br className="searchDesktopBreak" /> Explore Southwest and Littoral.</p></div></header><Suspense fallback={<section className="searchResults" aria-label="Loading listings"><ListingSkeletons count={6} /></section>}><ListingSearch /></Suspense></main><MarketplaceFooter /></div>;
}

function ListingSearch() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const [draft, setDraft] = useState<ListingSearchFilters>(emptyListingSearch);
  const [applied, setApplied] = useState<ListingSearchFilters>(emptyListingSearch);
  const [fieldErrors, setFieldErrors] = useState<ListingSearchErrors>({});
  const [result, setResult] = useState<PublicListingSearchResponse | null>(null);
  const [loading, setLoading] = useState<'search' | 'more' | 'restart' | null>('search');
  const [error, setError] = useState<SearchError | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const requestSequence = useRef(0);
  const appliedRef = useRef(emptyListingSearch);
  const form = useRef<HTMLFormElement | null>(null);
  const validationFocus = useRef<string | null>(null);

  useLayoutEffect(() => {
    const key = validationFocus.current;
    validationFocus.current = null;
    if (!key) return;
    const input = form.current?.elements.namedItem(key);
    if (input instanceof HTMLElement) input.focus();
  }, [fieldErrors, filtersOpen]);

  const load = useCallback(async (filters: ListingSearchFilters, cursor?: string, restart = false) => {
    if ((cursor || restart) && controller.current && !controller.current.signal.aborted) return;
    controller.current?.abort();
    const current = ++requestSequence.current;
    const nextController = new AbortController();
    controller.current = nextController;
    setLoading(restart ? 'restart' : cursor ? 'more' : 'search');
    setError(null);
    if (!cursor && !restart) setResult(null);
    let restartRequired = restart;
    const params = listingSearchParams(filters);
    if (cursor) params.set('cursor', cursor);
    try {
      const response = await fetch(`/api/public/listings?${params.toString()}`, { cache: 'no-store', signal: nextController.signal });
      if (cursor && response.status === 400) {
        const failure = await response.json();
        restartRequired = failure?.code === 'PUBLIC_CURSOR_INVALID';
      }
      if (!response.ok) throw new Error('Listing search is unavailable');
      const body = await response.json() as PublicListingSearchResponse;
      if (!Array.isArray(body.items) || typeof body.has_more !== 'boolean' || !(body.next_cursor === null || typeof body.next_cursor === 'string')) throw new Error('Listing search is unavailable');
      if (nextController.signal.aborted || current !== requestSequence.current) return;
      setResult((previous) => {
        const items = cursor && previous ? [...previous.items, ...body.items] : body.items;
        const seen = new Set<string>();
        return {
          ...body,
          items: items.filter((listing) => { if (seen.has(listing.id)) return false; seen.add(listing.id); return true; }),
          has_more: body.has_more && Boolean(body.next_cursor) && body.next_cursor !== cursor,
        };
      });
    } catch {
      if (nextController.signal.aborted || current !== requestSequence.current) return;
      setError({ pagination: Boolean(cursor) || restart, restart: restartRequired,
        message: restartRequired ? 'We couldn’t load more listings. Restart from the first page with your applied filters.' : cursor ? 'We couldn’t load more listings. Your results are still here.' : 'We couldn’t load listings right now. Please try again.' });
    } finally {
      if (!nextController.signal.aborted && current === requestSequence.current) {
        controller.current = null;
        setLoading(null);
      }
    }
  }, []);

  useEffect(() => {
    const next = validateListingSearch(readListingSearch(new URLSearchParams(query)));
    setDraft(next.filters);
    const committed = Object.keys(next.errors).length ? emptyListingSearch : next.filters;
    setApplied(committed);
    appliedRef.current = committed;
    setFieldErrors(next.errors);
    if (Object.keys(next.errors).length) {
      controller.current?.abort();
      requestSequence.current++;
      setResult(null);
      setLoading(null);
      setError(null);
    } else void load(next.filters);
    return () => { controller.current?.abort(); requestSequence.current++; };
  }, [query, load]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 900px)');
    const reveal = Boolean(fieldErrors.min_size_sqm || fieldErrors.available_from || applied.available_from);
    const update = () => setFiltersOpen(desktop.matches || reveal);
    if (desktop.matches || reveal) setFiltersOpen(true);
    desktop.addEventListener('change', update);
    return () => desktop.removeEventListener('change', update);
  }, [fieldErrors.min_size_sqm, fieldErrors.available_from, applied.available_from]);

  function change(key: keyof ListingSearchFilters, value: string) {
    setDraft((previous) => {
      const next = { ...previous, [key]: value };
      if (key === 'property_type') {
        if (value === 'LAND') return { ...next, min_bedrooms: '', min_bathrooms: '', furnishing: '' };
        next.min_size_sqm = '';
      }
      return next;
    });
    setFieldErrors((previous) => {
      const next = { ...previous };
      delete next[key];
      if (key === 'property_type') {
        if (value === 'LAND') {
          delete next.min_bedrooms;
          delete next.min_bathrooms;
          delete next.furnishing;
          if (next.min_size_sqm && !validateListingSearch({ ...draft, property_type: value }).errors.min_size_sqm) delete next.min_size_sqm;
        } else delete next.min_size_sqm;
      }
      return next;
    });
  }

  function apply(next: ListingSearchFilters) {
    const validated = validateListingSearch(next);
    validationFocus.current = Object.keys(validated.errors)[0] ?? null;
    setFieldErrors(validated.errors);
    if (Object.keys(validated.errors).length) {
      setFiltersOpen(true);
      return;
    }
    setDraft(validated.filters);
    const nextQuery = listingSearchParams(validated.filters).toString();
    if (window.location.search.slice(1) === nextQuery) {
      appliedRef.current = validated.filters;
      setApplied(validated.filters);
      void load(validated.filters);
    } else {
      controller.current?.abort();
      requestSequence.current++;
      setLoading('search');
      setError(null);
      setResult(null);
      window.history.pushState(null, '', `/listings${nextQuery ? `?${nextQuery}` : ''}`);
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); apply(draft); }

  const changed = Object.keys(emptyListingSearch).some((key) => draft[key as keyof ListingSearchFilters] !== applied[key as keyof ListingSearchFilters]);
  const invalid = Object.values(fieldErrors).some(Boolean);
  const descriptors = (key: keyof ListingSearchFilters) => ({ name: key, form: 'listing-search', 'aria-invalid': Boolean(fieldErrors[key]), 'aria-describedby': fieldErrors[key] ? `search-error-${key}` : undefined });
  const fieldError = (key: keyof ListingSearchFilters) => fieldErrors[key] && <span className="searchFieldError" id={`search-error-${key}`}>{fieldErrors[key]}</span>;
  const land = draft.property_type === 'LAND';
  const appliedChips = [
    applied.purpose && purposeLabel(applied.purpose), applied.region, applied.city, applied.neighborhood,
    applied.property_type && applied.property_type.toLowerCase(),
    applied.min_price && `From ${Number(applied.min_price).toLocaleString('en-CM')} XAF`,
    applied.max_price && `Up to ${Number(applied.max_price).toLocaleString('en-CM')} XAF`,
    applied.min_size_sqm && `Minimum plot size: ${applied.min_size_sqm} m²`,
    applied.available_from && `Available from: ${applied.available_from}`,
    applied.min_bedrooms && `${applied.min_bedrooms}+ bedrooms`,
    applied.min_bathrooms && `${applied.min_bathrooms}+ bathrooms`,
    applied.furnishing && applied.furnishing.toLowerCase().replaceAll('_', ' '),
  ].filter(Boolean);

  return <>
    <form className="searchPrimary" id="listing-search" ref={form} onSubmit={submit} noValidate>
      <label className="searchField">Purpose<select {...descriptors('purpose')} value={draft.purpose} onChange={(event) => change('purpose', event.target.value)}><option value="">Any purpose</option><option value="RENT">Rent</option><option value="SALE">Buy</option><option value="SHORT_LET">Short let</option></select>{fieldError('purpose')}</label>
      <label className="searchField">Region<select {...descriptors('region')} value={draft.region} onChange={(event) => change('region', event.target.value)}><option value="">All launch regions</option><option value="Southwest">Southwest</option><option value="Littoral">Littoral</option></select>{fieldError('region')}</label>
      <label className="searchField">City<input {...descriptors('city')} autoComplete="off" maxLength={120} value={draft.city} onChange={(event) => change('city', event.target.value)} placeholder="Enter a city, e.g. Douala" />{fieldError('city')}</label>
      <button className="primary searchSubmit" type="submit"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>Apply filters</button>
    </form>
    <div className="searchWorkspace">
      <aside className="searchSidebar" aria-label="Refine your search"><details className="searchFilters" open={filtersOpen} onToggle={(event) => setFiltersOpen(event.currentTarget.open)}><summary><span>More filters</span><svg className="searchFilterIcon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M4 17h16M9 4v6m6 4v6" /></svg></summary><div className="searchFilterBody">
        <div className="searchFilterSection">
        <label className="searchField">Neighborhood<input {...descriptors('neighborhood')} autoComplete="off" maxLength={160} value={draft.neighborhood} onChange={(event) => change('neighborhood', event.target.value)} placeholder="Enter a neighborhood" />{fieldError('neighborhood')}</label>
        <label className="searchField">Property type<select {...descriptors('property_type')} value={draft.property_type} onChange={(event) => change('property_type', event.target.value)}><option value="">Any type</option><option value="HOUSE">House</option><option value="APARTMENT">Apartment</option><option value="ROOM">Room</option><option value="LAND">Land</option><option value="COMMERCIAL">Commercial</option></select>{fieldError('property_type')}</label>
        </div>
        <fieldset className="searchPriceRange"><legend>Price range (XAF)</legend><label className="searchField">Min price<input {...descriptors('min_price')} type="text" inputMode="numeric" value={draft.min_price} onChange={(event) => change('min_price', event.target.value)} placeholder="No minimum" />{fieldError('min_price')}</label><label className="searchField">Max price<input {...descriptors('max_price')} type="text" inputMode="numeric" value={draft.max_price} onChange={(event) => change('max_price', event.target.value)} placeholder="No maximum" />{fieldError('max_price')}</label></fieldset>
        <div className="searchFilterSection">
        {(land || draft.min_size_sqm) && <label className="searchField">Minimum plot size (m²)
          <input {...descriptors('min_size_sqm')} inputMode="decimal" value={draft.min_size_sqm === '\u0000' ? '' : draft.min_size_sqm} onChange={(event) => change('min_size_sqm', event.target.value)} />
          {fieldError('min_size_sqm')}
        </label>}
        <label className="searchField">Available from
          <input {...descriptors('available_from')} placeholder="YYYY-MM-DD" value={draft.available_from === '\u0000' ? '' : draft.available_from} onChange={(event) => change('available_from', event.target.value)} />
          {fieldError('available_from')}
        </label>
        {(!land || draft.min_bedrooms) && <label className="searchField">Bedrooms<input {...descriptors('min_bedrooms')} type="text" inputMode="numeric" value={draft.min_bedrooms} onChange={(event) => change('min_bedrooms', event.target.value)} placeholder="Any number" /><span className="searchNumericHelp">Minimum number of bedrooms</span>{fieldError('min_bedrooms')}</label>}
        {(!land || draft.min_bathrooms) && <label className="searchField">Bathrooms<input {...descriptors('min_bathrooms')} type="text" inputMode="numeric" value={draft.min_bathrooms} onChange={(event) => change('min_bathrooms', event.target.value)} placeholder="Any number" /><span className="searchNumericHelp">Minimum number of bathrooms</span>{fieldError('min_bathrooms')}</label>}
        {(!land || draft.furnishing) && <label className="searchField">Furnishing<select {...descriptors('furnishing')} value={draft.furnishing} onChange={(event) => change('furnishing', event.target.value)}><option value="">Any furnishing</option><option value="FURNISHED">Furnished</option><option value="UNFURNISHED">Unfurnished</option><option value="PARTLY_FURNISHED">Partly furnished</option></select>{fieldError('furnishing')}</label>}
        </div>
        <div className="searchActions"><button className="primary" type="submit" form="listing-search">Update results</button><button className="secondary searchReset" type="button" onClick={() => apply({ ...emptyListingSearch })}>Reset filters</button></div>
      </div></details></aside>
      <section className="searchResults" aria-label="Search results" aria-busy={Boolean(loading)}>
        <div className="searchResultsHeader"><div><h2>Available properties</h2><p className="resultCount" role="status">{loading === 'search' ? 'Searching available listings…' : result ? `${result.items.length} listing${result.items.length === 1 ? '' : 's'} loaded${result.has_more ? ' · More available' : ''}` : error ? 'Results are unavailable' : 'Apply valid filters to search.'}</p></div><label className="searchField searchSort">Sort<select {...descriptors('sort')} value={draft.sort} onChange={(event) => change('sort', event.target.value)}><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select>{fieldError('sort')}</label></div>
        {!invalid && appliedChips.length > 0 && <div className="searchAppliedFilters" aria-label="Applied filters">{appliedChips.map((chip, index) => <span className="searchChip" key={`${chip}-${index}`}>{chip}</span>)}</div>}
        {changed && !invalid && <p className="searchDraftHint" role="status">Filters changed. Apply filters to update results.</p>}
        {invalid && <div className="searchFeedback" role="alert"><h3>Check your search filters.</h3><p>Correct the highlighted fields, then apply your filters.</p><button className="secondary" type="button" onClick={() => apply({ ...emptyListingSearch })}>Clear all filters</button></div>}
        {error && !error.pagination && <div className="searchFeedback" role="alert"><h3>Listings are temporarily unavailable.</h3><p>{error.message}</p><button className="primary" type="button" onClick={() => { void load(appliedRef.current); }}>Try again</button></div>}
        {loading === 'search' && <ListingSkeletons count={6} />}
        {loading !== 'search' && result && (result.items.length ? <section className="listingGrid" aria-label="Public listings">{result.items.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</section> : <div className="emptyResults searchFeedback"><p className="eyebrow">ROOM TO EXPLORE</p><h3>No listings match those filters.</h3><p>Try a different city or widen the purpose, property type or price range.</p><button className="primary" type="button" onClick={() => apply({ ...emptyListingSearch })}>Browse all properties</button></div>)}
        {error?.pagination && <div className="searchFeedback" role="alert"><p>{error.message}</p><button className="secondary" type="button" onClick={() => { if (error.restart) void load(appliedRef.current, undefined, true);
          else if (result?.next_cursor) void load(appliedRef.current, result.next_cursor);
        }}>{error.restart ? 'Restart results' : 'Try loading more again'}</button></div>}
        {result?.has_more && result.next_cursor && !error?.pagination && <div className="searchLoadMore"><button className="secondary" type="button" disabled={Boolean(loading)} onClick={() => { if (result.next_cursor) void load(appliedRef.current, result.next_cursor); }}>{loading === 'restart' ? 'Restarting results…' : loading === 'more' ? 'Loading more listings…' : 'Load more listings'}</button></div>}
      </section>
    </div>
  </>;
}
