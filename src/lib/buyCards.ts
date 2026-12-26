export type BuyCardColumnId =
  | 'code'
  | 'bin'
  | 'brand'
  | 'type'
  | 'level'
  | 'issuer'
  | 'country'
  | 'city'
  | 'state'
  | 'zip'
  | 'baseName'
  | 'pricePerCard'
  | 'actions';

export interface BuyCardColumnDefinition {
  id: BuyCardColumnId;
  menuLabel: string;
  headerLabel: string;
}

export const BUY_CARD_COLUMNS: BuyCardColumnDefinition[] = [
  { id: 'code', menuLabel: 'Card', headerLabel: 'Card' },
  { id: 'bin', menuLabel: 'BIN', headerLabel: 'BIN' },
  { id: 'brand', menuLabel: 'Brand', headerLabel: 'Brand' },
  { id: 'type', menuLabel: 'Type', headerLabel: 'Type' },
  { id: 'level', menuLabel: 'Value', headerLabel: 'Value' },
  { id: 'issuer', menuLabel: 'Issuer', headerLabel: 'Issuer' },
  { id: 'country', menuLabel: 'Region', headerLabel: 'Region' },
  { id: 'city', menuLabel: 'City', headerLabel: 'City' },
  { id: 'state', menuLabel: 'State', headerLabel: 'State' },
  { id: 'zip', menuLabel: 'ZIP', headerLabel: 'ZIP' },
  { id: 'baseName', menuLabel: 'Base', headerLabel: 'Base' },
  { id: 'pricePerCard', menuLabel: 'Price', headerLabel: 'Price' },
  { id: 'actions', menuLabel: 'Actions', headerLabel: 'Actions' },
];

export const DEFAULT_BUY_CARD_COLUMNS: Record<BuyCardColumnId, boolean> = {
  code: true,
  bin: true,
  brand: true,
  type: true,
  level: true,
  issuer: true,
  country: true,
  city: true,
  state: true,
  zip: true,
  baseName: true,
  pricePerCard: true,
  actions: true,
};

export type TriStateFilter = 'all' | 'yes' | 'no';
export type RefundableFilter = 'all' | 'refundable' | 'non-refundable';

export interface BuyCardFilters {
  search: string;
  baseName: string;
  country: string;
  state: string;
  zip: string;
  binQuery: string;
  brand: string;
  bank: string;
  refundable: RefundableFilter;
  email: TriStateFilter;
  phone: TriStateFilter;
  name: TriStateFilter;
  fullAddress: TriStateFilter;
  ipAddress: TriStateFilter;
  userAgent: TriStateFilter;
}

export const DEFAULT_BUY_CARD_FILTERS: BuyCardFilters = {
  search: '',
  baseName: 'all',
  country: 'all',
  state: 'all',
  zip: '',
  binQuery: '',
  brand: 'all',
  bank: 'all',
  refundable: 'all',
  email: 'all',
  phone: 'all',
  name: 'all',
  fullAddress: 'all',
  ipAddress: 'all',
  userAgent: 'all',
};

export interface CardListing {
  id: string;
  /**
   * Full card code / PAN when known. Absent on rows stored before codes were
   * retained, and partial (mask glyphs, no separators) when the source was masked.
   */
  code?: string;
  /** Render-ready card code, grouped for readability. Absent when unknown. */
  codeDisplay?: string;
  /** False when `code` still contains mask glyphs and needs a repaste. */
  codeComplete?: boolean;
  last4: string;
  bin: string;
  brand: string;
  type: string;
  level: string;
  issuer: string;
  country: string;
  city: string;
  state: string;
  zip: string;
  baseName: string;
  pricePerCard: number;
  refundable: boolean;
  hasEmail: boolean;
  hasPhone: boolean;
  hasName: boolean;
  hasFullAddress: boolean;
  hasIpAddress: boolean;
  hasUserAgent: boolean;
  status: 'available' | 'sold';
  createdAt: string;
}

export interface CardBase {
  id: string;
  name: string;
  refundable?: boolean;
  validRate?: number;
  createdAt: string;
}

export interface BaseOption {
  baseName: string;
  count: number;
}

export interface CardFacetOptions {
  countries: string[];
  states: string[];
  brands: string[];
  banks: string[];
}

/** Groups a long numeric PAN in fours; anything else is returned untouched. */
function groupCode(code: string): string {
  if (/^\d{15,19}$/.test(code)) return code.replace(/(\d{4})(?=\d)/g, '$1 ');
  return code;
}

/**
 * Card cell text: the display code where present, the raw code regrouped,
 * otherwise a last-4 stub. Never fabricates the hidden middle digits.
 */
export function cardCodeLabel(card: CardListing): string {
  if (card.codeDisplay) return card.codeDisplay;
  if (card.code) return groupCode(card.code);
  return card.last4 ? `••••${card.last4}` : '—';
}

/** True when the stored code is masked (or absent) and needs a repaste. */
export function cardCodeNeedsRepaste(card: CardListing): boolean {
  return card.codeComplete === false || !card.code;
}

/** Raw value for the clipboard: full code, falling back to the stub. */
export function cardCodeCopyValue(card: CardListing): string {
  return card.code ?? card.last4 ?? '';
}

function matchesTriState(value: boolean, filter: TriStateFilter): boolean {
  if (filter === 'yes') return value === true;
  if (filter === 'no') return value === false;
  return true;
}

export function extractBaseOptions(
  cards: CardListing[],
  knownBases?: CardBase[]
): BaseOption[] {
  const counts = new Map<string, number>();
  if (knownBases) {
    for (const base of knownBases) {
      const cleanName = base.name.trim();
      if (cleanName && !counts.has(cleanName)) {
        counts.set(cleanName, 0);
      }
    }
  }
  for (const card of cards) {
    if (!card.baseName) continue;
    counts.set(card.baseName, (counts.get(card.baseName) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([baseName, count]) => ({ baseName, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.baseName.localeCompare(b.baseName);
    });
}

export function extractFacetOptions(cards: CardListing[]): CardFacetOptions {
  const countries = new Set<string>();
  const states = new Set<string>();
  const brands = new Set<string>();
  const banks = new Set<string>();

  for (const card of cards) {
    if (card.country) countries.add(card.country);
    if (card.state && card.state !== '-') states.add(card.state);
    if (card.brand) brands.add(card.brand);
    if (card.issuer) banks.add(card.issuer);
  }

  return {
    countries: Array.from(countries).sort((a, b) => a.localeCompare(b)),
    states: Array.from(states).sort((a, b) => a.localeCompare(b)),
    brands: Array.from(brands).sort((a, b) => a.localeCompare(b)),
    banks: Array.from(banks).sort((a, b) => a.localeCompare(b)),
  };
}

export function filterCardListings(
  cards: CardListing[],
  filters: BuyCardFilters
): CardListing[] {
  const search = filters.search.trim().toLowerCase();
  const searchCompact = search.replace(/[\s-]/g, '');
  const zipFilter = filters.zip.trim().toLowerCase();
  const binTokens = filters.binQuery
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  return cards
    .filter((card) => {
      if (
        filters.baseName &&
        filters.baseName !== 'all' &&
        card.baseName !== filters.baseName
      ) {
        return false;
      }
      if (filters.country !== 'all' && card.country !== filters.country) {
        return false;
      }
      if (filters.state !== 'all' && card.state !== filters.state) {
        return false;
      }
      if (zipFilter && !card.zip.toLowerCase().startsWith(zipFilter)) {
        return false;
      }
      if (
        binTokens.length > 0 &&
        !binTokens.some((token) => card.bin.toLowerCase().startsWith(token))
      ) {
        return false;
      }
      if (filters.brand !== 'all' && card.brand !== filters.brand) {
        return false;
      }
      if (filters.bank !== 'all' && card.issuer !== filters.bank) {
        return false;
      }
      if (filters.refundable === 'refundable' && !card.refundable) {
        return false;
      }
      if (filters.refundable === 'non-refundable' && card.refundable) {
        return false;
      }
      if (!matchesTriState(card.hasEmail, filters.email)) return false;
      if (!matchesTriState(card.hasPhone, filters.phone)) return false;
      if (!matchesTriState(card.hasName, filters.name)) return false;
      if (!matchesTriState(card.hasFullAddress, filters.fullAddress)) {
        return false;
      }
      if (!matchesTriState(card.hasIpAddress, filters.ipAddress)) return false;
      if (!matchesTriState(card.hasUserAgent, filters.userAgent)) return false;

      if (search) {
        const code = card.code ?? '';
        const haystack = [
          code,
          card.codeDisplay ?? '',
          code.replace(/[\s-]/g, ''),
          card.last4,
          card.bin,
          card.brand,
          card.type,
          card.level,
          card.issuer,
          card.country,
          card.city,
          card.state,
          card.zip,
          card.baseName,
        ]
          .join(' ')
          .toLowerCase();
        // Match either the literal query or its separator-free form, so a pasted
        // grouped card matches the stored unformatted code.
        if (
          !haystack.includes(search) &&
          !(searchCompact && haystack.replace(/[\s-]/g, '').includes(searchCompact))
        ) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => {
      const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (Number.isFinite(diff) && diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
}

export function countActiveDrawerFilters(filters: BuyCardFilters): number {
  let count = 0;
  if (filters.country !== 'all') count += 1;
  if (filters.state !== 'all') count += 1;
  if (filters.zip.trim()) count += 1;
  if (filters.binQuery.trim()) count += 1;
  if (filters.brand !== 'all') count += 1;
  if (filters.bank !== 'all') count += 1;
  if (filters.refundable !== 'all') count += 1;
  if (filters.email !== 'all') count += 1;
  if (filters.phone !== 'all') count += 1;
  if (filters.name !== 'all') count += 1;
  if (filters.fullAddress !== 'all') count += 1;
  if (filters.ipAddress !== 'all') count += 1;
  if (filters.userAgent !== 'all') count += 1;
  return count;
}

export function calculateSelectedTotal(
  cards: CardListing[],
  selectedIds: Set<string>
): { count: number; totalAmount: number } {
  let count = 0;
  let totalAmount = 0;
  for (const card of cards) {
    if (selectedIds.has(card.id)) {
      count += 1;
      totalAmount += card.pricePerCard;
    }
  }
  return { count, totalAmount };
}