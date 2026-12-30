import type { PublicListingSort } from '@pachi/contracts';

export type ListingSearchFilters = {
  purpose: string;
  region: string;
  city: string;
  neighborhood: string;
  property_type: string;
  min_size_sqm: string;
  min_price: string;
  max_price: string;
  min_bedrooms: string;
  min_bathrooms: string;
  furnishing: string;
  available_from: string;
  sort: PublicListingSort;
};

export type ListingSearchErrors = Partial<Record<keyof ListingSearchFilters, string>>;

export const emptyListingSearch: ListingSearchFilters = {
  purpose: '', region: '', city: '', neighborhood: '', property_type: '', min_size_sqm: '',
  min_price: '', max_price: '', min_bedrooms: '', min_bathrooms: '', furnishing: '', available_from: '', sort: 'newest',
};

const filterKeys = Object.keys(emptyListingSearch) as (keyof ListingSearchFilters)[];

export function readListingSearch(params: URLSearchParams): ListingSearchFilters {
  const filters = Object.fromEntries(filterKeys.map((key) => [key, params.get(key) || emptyListingSearch[key]])) as ListingSearchFilters;
  // Distinguish a malformed link from an empty optional form control.
  if (params.has('min_size_sqm') && (params.getAll('min_size_sqm').length !== 1 ||
      !filters.min_size_sqm || params.getAll('property_type').length > 1)) filters.min_size_sqm = '\u0000';
  if (params.has('available_from') && (params.getAll('available_from').length !== 1 || !filters.available_from)) {
    filters.available_from = '\u0000';
  }
  return filters;
}

export function validateListingSearch(input: ListingSearchFilters): { filters: ListingSearchFilters; errors: ListingSearchErrors } {
  const filters = { ...input, city: input.city.trim(), neighborhood: input.neighborhood.trim() };
  const errors: ListingSearchErrors = {};
  const choices = {
    purpose: ['RENT', 'SALE', 'SHORT_LET'], region: ['Southwest', 'Littoral'],
    property_type: ['HOUSE', 'APARTMENT', 'ROOM', 'LAND', 'COMMERCIAL'],
    furnishing: ['FURNISHED', 'UNFURNISHED', 'PARTLY_FURNISHED'], sort: ['newest', 'price_asc', 'price_desc'],
  };
  for (const key of Object.keys(choices) as (keyof typeof choices)[]) {
    if ((filters[key] || key === 'sort') && !choices[key].includes(filters[key])) errors[key] = 'Choose an available option.';
  }
  if (filters.available_from) {
    // Use the same UTC calendar round trip as the public listing store.
    const day = filters.available_from;
    const [year = 0, month = 0, date = 0] = day.split('-').map(Number);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10) !== day) {
      errors.available_from = 'Enter one valid date in YYYY-MM-DD format.';
    }
  }
  if (filters.min_size_sqm) {
    if (filters.property_type !== 'LAND' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(filters.min_size_sqm) ||
        Number(filters.min_size_sqm) === 0) {
      errors.min_size_sqm = 'Select Land and enter 0.01 to 999999999999.99 m² with up to two decimal places.';
    } else filters.min_size_sqm = String(Number(filters.min_size_sqm));
  }
  if (filters.city.length > 120) errors.city = 'Use a city name of 120 characters or fewer.';
  if (filters.neighborhood.length > 160) errors.neighborhood = 'Use a neighborhood name of 160 characters or fewer.';
  for (const key of ['min_price', 'max_price', 'min_bedrooms', 'min_bathrooms'] as const) {
    const value = filters[key].trim();
    filters[key] = value;
    if (!value) continue;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
      if (key === 'min_bedrooms') errors[key] = 'Enter a whole number of bedrooms, zero or more.';
      else if (key === 'min_bathrooms') errors[key] = 'Enter a whole number of bathrooms, zero or more.';
      else errors[key] = 'Enter a whole XAF amount, zero or more.';
    } else filters[key] = String(Number(value));
  }
  if (!errors.min_price && !errors.max_price && filters.min_price && filters.max_price && Number(filters.min_price) > Number(filters.max_price)) {
    errors.max_price = 'Maximum price must be at least the minimum price.';
  }
  return { filters, errors };
}

// Cursors are local pagination state, never part of a new shareable search.
export function listingSearchParams(filters: ListingSearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of filterKeys) {
    const value = filters[key];
    if (value && !(key === 'sort' && value === 'newest')) params.set(key, value);
  }
  return params;
}
