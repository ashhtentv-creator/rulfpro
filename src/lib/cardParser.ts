import { validateNewCardListingInput } from './admin';

export interface CardParseDefaults {
  baseName: string;
  pricePerCard: string;
  refundable: boolean;
  fallbackIssuer?: string;
  fallbackCountry?: string;
  fallbackType?: string;
  fallbackLevel?: string;
}

export interface ParsedCardDraft {
  rowIndex: number;
  rawLine: string;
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
  pricePerCard: string;
  refundable: boolean;
  hasEmail: boolean;
  hasPhone: boolean;
  hasName: boolean;
  hasFullAddress: boolean;
  hasIpAddress: boolean;
  hasUserAgent: boolean;
  valid: boolean;
  error: string | null;
  explicitFields?: {
    brand: boolean;
    type: boolean;
    level: boolean;
    issuer: boolean;
    country: boolean;
  };
}

/**
 * Reserved private-range (900xxx) catalog prefixes for closed-loop gift card brands
 * that do not have a payment-network IIN/BIN. External BIN lookups skip 900xxx prefixes.
 */
const GIFT_CARD_PREFIXES: Record<string, string> = {
  AMAZON: '900001',
  APPLE: '900002',
  'GOOGLE PLAY': '900003',
  STEAM: '900004',
  PLAYSTATION: '900005',
  XBOX: '900006',
  NINTENDO: '900007',
  ROBLOX: '900008',
  TARGET: '900009',
  WALMART: '900010',
  'BEST BUY': '900011',
  STARBUCKS: '900012',
  UBER: '900013',
  DOORDASH: '900014',
  AIRBNB: '900015',
  NETFLIX: '900016',
  SPOTIFY: '900017',
  SEPHORA: '900018',
  NIKE: '900019',
  'HOME DEPOT': '900020',
  LOWES: '900021',
  CVS: '900022',
  WALGREENS: '900023',
  EBAY: '900024',
  PAYPAL: '900025',
  'RAZER GOLD': '900026',
  'GREEN DOT': '900027',
  'VANILLA GIFT': '900028',
  ONEVANILLA: '900029',
  'PREPAID GIFT': '900099',
};

const KNOWN_BRANDS: Record<string, string> = {
  // Open-loop prepaid networks
  VISA: 'VISA',
  'VISA PREPAID': 'VISA',
  'VISA GIFT': 'VISA',
  MC: 'MASTERCARD',
  MASTERCARD: 'MASTERCARD',
  'MASTER CARD': 'MASTERCARD',
  'MASTERCARD PREPAID': 'MASTERCARD',
  'MASTERCARD GIFT': 'MASTERCARD',
  AMEX: 'AMEX',
  'AMERICAN EXPRESS': 'AMEX',
  'AMEX GIFT': 'AMEX',
  DISCOVER: 'DISCOVER',
  DISC: 'DISCOVER',
  JCB: 'JCB',
  DINERS: 'DINERS',
  'DINERS CLUB': 'DINERS',
  UNIONPAY: 'UNIONPAY',
  // Closed-loop / prepaid retail gift card brands
  AMAZON: 'AMAZON',
  AMZN: 'AMAZON',
  APPLE: 'APPLE',
  ITUNES: 'APPLE',
  'APPLE/ITUNES': 'APPLE',
  'APP STORE': 'APPLE',
  GOOGLE: 'GOOGLE PLAY',
  'GOOGLE PLAY': 'GOOGLE PLAY',
  GPLAY: 'GOOGLE PLAY',
  STEAM: 'STEAM',
  PLAYSTATION: 'PLAYSTATION',
  PSN: 'PLAYSTATION',
  XBOX: 'XBOX',
  NINTENDO: 'NINTENDO',
  ESHOP: 'NINTENDO',
  ROBLOX: 'ROBLOX',
  TARGET: 'TARGET',
  WALMART: 'WALMART',
  'BEST BUY': 'BEST BUY',
  BESTBUY: 'BEST BUY',
  STARBUCKS: 'STARBUCKS',
  SBUX: 'STARBUCKS',
  UBER: 'UBER',
  'UBER EATS': 'UBER',
  DOORDASH: 'DOORDASH',
  AIRBNB: 'AIRBNB',
  NETFLIX: 'NETFLIX',
  SPOTIFY: 'SPOTIFY',
  SEPHORA: 'SEPHORA',
  NIKE: 'NIKE',
  'HOME DEPOT': 'HOME DEPOT',
  HOMEDEPOT: 'HOME DEPOT',
  LOWES: 'LOWES',
  "LOWE'S": 'LOWES',
  CVS: 'CVS',
  WALGREENS: 'WALGREENS',
  EBAY: 'EBAY',
  PAYPAL: 'PAYPAL',
  'RAZER GOLD': 'RAZER GOLD',
  RAZER: 'RAZER GOLD',
  'GREEN DOT': 'GREEN DOT',
  GREENDOT: 'GREEN DOT',
  VANILLA: 'VANILLA GIFT',
  'VANILLA GIFT': 'VANILLA GIFT',
  'VANILLA VISA': 'VISA',
  ONEVANILLA: 'ONEVANILLA',
};

const KNOWN_TYPES: Record<string, string> = {
  PREPAID: 'PREPAID',
  GIFT: 'PREPAID',
  GIFTCARD: 'PREPAID',
  'GIFT CARD': 'PREPAID',
  EGIFT: 'EGIFT',
  'E-GIFT': 'EGIFT',
  'E GIFT': 'EGIFT',
  DIGITAL: 'EGIFT',
  VIRTUAL: 'EGIFT',
  PHYSICAL: 'PHYSICAL',
  PLASTIC: 'PHYSICAL',
  RELOADABLE: 'RELOADABLE',
  RELOAD: 'RELOADABLE',
  DEBIT: 'DEBIT',
  CREDIT: 'CREDIT',
};

const CURRENCY_CODES = new Set([
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'JPY',
  'CHF',
  'MXN',
  'BRL',
  'NZD',
  'SGD',
  'HKD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'INR',
  'ZAR',
  'TRY',
  'AED',
  'SAR',
]);

const SYMBOL_TO_CURRENCY: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  C$: 'CAD',
  A$: 'AUD',
  CA$: 'CAD',
  AU$: 'AUD',
  US$: 'USD',
};

const COUNTRY_ALIASES: Record<string, string> = {
  US: 'USA',
  USA: 'USA',
  'UNITED STATES': 'USA',
  'UNITED STATES OF AMERICA': 'USA',
  CA: 'CA',
  CAN: 'CA',
  CANADA: 'CA',
  UK: 'UK',
  GB: 'UK',
  GBR: 'UK',
  'UNITED KINGDOM': 'UK',
  'GREAT BRITAIN': 'UK',
  AU: 'AU',
  AUS: 'AU',
  AUSTRALIA: 'AU',
  DE: 'DE',
  DEU: 'DE',
  GERMANY: 'DE',
  FR: 'FR',
  FRA: 'FR',
  FRANCE: 'FR',
  ES: 'ES',
  ESP: 'ES',
  SPAIN: 'ES',
  IT: 'IT',
  ITA: 'IT',
  ITALY: 'IT',
  NL: 'NL',
  NLD: 'NL',
  NETHERLANDS: 'NL',
  SE: 'SE',
  SWE: 'SE',
  SWEDEN: 'SE',
  NO: 'NO',
  NOR: 'NO',
  NORWAY: 'NO',
  DK: 'DK',
  DNK: 'DK',
  DENMARK: 'DK',
  CH: 'CH',
  CHE: 'CH',
  SWITZERLAND: 'CH',
  BE: 'BE',
  BEL: 'BE',
  BELGIUM: 'BE',
  AT: 'AT',
  AUT: 'AT',
  AUSTRIA: 'AT',
  IE: 'IE',
  IRL: 'IE',
  IRELAND: 'IE',
  PL: 'PL',
  POL: 'PL',
  POLAND: 'PL',
  PT: 'PT',
  PRT: 'PT',
  PORTUGAL: 'PT',
  MX: 'MX',
  MEX: 'MX',
  MEXICO: 'MX',
  BR: 'BR',
  BRA: 'BR',
  BRAZIL: 'BR',
  JP: 'JP',
  JPN: 'JP',
  JAPAN: 'JP',
  SG: 'SG',
  SGP: 'SG',
  SINGAPORE: 'SG',
  HK: 'HK',
  HKG: 'HK',
  'HONG KONG': 'HK',
  NZ: 'NZ',
  NZL: 'NZ',
  'NEW ZEALAND': 'NZ',
  IN: 'IN',
  IND: 'IN',
  INDIA: 'IN',
  AE: 'AE',
  ARE: 'AE',
  UAE: 'AE',
  EU: 'EU',
  EUROPE: 'EU',
  GLOBAL: 'GLOBAL',
  WORLDWIDE: 'GLOBAL',
};

const STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
  'DC',
]);

const NOISE_WORDS = new Set([
  'NA', 'N/A', 'NULL', 'NONE', 'UNKNOWN', 'UNSPECIFIED', 'UNSET', '-', '--',
]);

const ISSUED_BY_PATTERN =
  /\b(?:BANK|BANC|BANCORP|CREDIT UNION|FINANCIAL|INCOMM|BLACKHAWK|PATHWARD|BANCORP|SUTTON|META|GREEN DOT|GIFT\s*CARD)\b/i;

type HeaderField =
  | 'code'
  | 'bin'
  | 'last4'
  | 'brand'
  | 'type'
  | 'value'
  | 'currency'
  | 'issuer'
  | 'country'
  | 'city'
  | 'state'
  | 'zip'
  | 'price'
  | 'refundable'
  | 'ignore';

const HEADER_ALIASES: Record<string, HeaderField> = {
  CODE: 'code',
  GIFTCODE: 'code',
  CARD: 'code',
  CARDNUMBER: 'code',
  NUMBER: 'code',
  PAN: 'code',
  MASKED: 'code',
  MASKEDCODE: 'code',
  VOUCHER: 'code',
  SERIAL: 'code',
  BIN: 'bin',
  IIN: 'bin',
  PREFIX: 'bin',
  LAST4: 'last4',
  LASTFOUR: 'last4',
  BRAND: 'brand',
  MERCHANT: 'brand',
  RETAILER: 'brand',
  STORE: 'brand',
  NETWORK: 'brand',
  TYPE: 'type',
  FORMAT: 'type',
  CARDTYPE: 'type',
  CATEGORY: 'type',
  VALUE: 'value',
  FACEVALUE: 'value',
  DENOM: 'value',
  DENOMINATION: 'value',
  BALANCE: 'value',
  AMOUNT: 'value',
  LEVEL: 'value',
  CURRENCY: 'currency',
  CURR: 'currency',
  CCY: 'currency',
  ISSUER: 'issuer',
  PROVIDER: 'issuer',
  BANK: 'issuer',
  COUNTRY: 'country',
  REGION: 'country',
  CNTRY: 'country',
  CITY: 'city',
  STATE: 'state',
  PROVINCE: 'state',
  ZIP: 'zip',
  POSTAL: 'zip',
  POSTALCODE: 'zip',
  PRICE: 'price',
  COST: 'price',
  SALEPRICE: 'price',
  REFUNDABLE: 'refundable',
  // Explicitly ignored sensitive/secret columns
  PIN: 'ignore',
  CVV: 'ignore',
  CVC: 'ignore',
  CVV2: 'ignore',
  CVC2: 'ignore',
  EXP: 'ignore',
  EXPIRY: 'ignore',
  EXPIRATION: 'ignore',
  EMAIL: 'ignore',
  PHONE: 'ignore',
  NAME: 'ignore',
  ADDRESS: 'ignore',
  IP: 'ignore',
  UA: 'ignore',
  USERAGENT: 'ignore',
};

export function isSyntheticGiftCardPrefix(bin: string): boolean {
  return /^900\d{3}$/.test(bin.trim());
}

export function detectBrandFromBin(binOrPan: string): string {
  const digits = binOrPan.replace(/\D/g, '');
  if (!digits) return '';
  if (isSyntheticGiftCardPrefix(digits)) {
    const entry = Object.entries(GIFT_CARD_PREFIXES).find(
      ([, prefix]) => prefix === digits.slice(0, 6)
    );
    return entry ? entry[0] : '';
  }
  if (/^4/.test(digits)) return 'VISA';
  if (/^(?:5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) {
    return 'MASTERCARD';
  }
  if (/^3[47]/.test(digits)) return 'AMEX';
  if (/^(?:6011|65|64[4-9])/.test(digits)) return 'DISCOVER';
  if (/^35(?:2[89]|[3-8]\d)/.test(digits)) return 'JCB';
  if (/^3(?:0[0-5]|[689])/.test(digits)) return 'DINERS';
  if (/^62/.test(digits)) return 'UNIONPAY';
  return '';
}

export function extractPriceFromBaseName(baseName: string): string | null {
  const trimmed = baseName.trim();
  if (!trimmed) return null;
  const match =
    trimmed.match(/(\d+(?:\.\d{1,2})?)\s*USD\b/i) ??
    trimmed.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10000) return null;
  return parsed.toFixed(2);
}

function splitTokens(rawLine: string): string[] {
  if (rawLine.includes('|')) {
    return rawLine.split('|').map((t) => t.trim());
  }
  if (rawLine.includes('\t')) {
    return rawLine.split('\t').map((t) => t.trim());
  }
  if (rawLine.includes(';')) {
    return rawLine.split(';').map((t) => t.trim());
  }
  if (rawLine.includes(',')) {
    return rawLine.split(',').map((t) => t.trim());
  }
  return rawLine.split(/\s+/).map((t) => t.trim());
}

/**
 * Extracts only non-sensitive prefix (for open-loop BINs) and last 4 digits
 * from a gift card code or masked/unmasked card token. Never returns the full code.
 */
function tryParseGiftCardCodeToken(
  token: string
): { bin: string; last4: string; isNetworkNumber: boolean } | null {
  const cleaned = token.trim();
  if (!cleaned) return null;

  // Masked numeric prefix + last 4 digits (e.g. 486117******0760)
  const maskedWithPrefix = cleaned.match(/^(\d{6,8})[\s\-*_xX•.]+(\d{4})$/);
  if (maskedWithPrefix) {
    return {
      bin: maskedWithPrefix[1].slice(0, 8),
      last4: maskedWithPrefix[2],
      isNetworkNumber: true,
    };
  }

  // Masked placeholder ending in 4 digits (e.g. XXXX-XXXX-XXXX-1234, ****9876, •••• 4321)
  const maskedTail = cleaned.match(/^(?:[xX*•#]+[\s\-]*)+(\d{4})$/);
  if (maskedTail) {
    return {
      bin: '',
      last4: maskedTail[1],
      isNetworkNumber: false,
    };
  }

  // Formatted or raw digit sequence (12-19 digits) -> immediately discard middle digits
  const digitsOnly = cleaned.replace(/[\s\-]/g, '');
  if (/^\d{12,19}$/.test(digitsOnly)) {
    return {
      bin: digitsOnly.slice(0, 6),
      last4: digitsOnly.slice(-4),
      isNetworkNumber: true,
    };
  }

  // Alphanumeric gift card code with dashes (only retain last 4 digits if numeric)
  if (/^[A-Za-z0-9]{2,6}(?:-[A-Za-z0-9]{2,6}){2,4}$/.test(cleaned)) {
    const tailMatch = cleaned.match(/(\d{4})$/);
    if (tailMatch) {
      return {
        bin: '',
        last4: tailMatch[1],
        isNetworkNumber: false,
      };
    }
  }

  return null;
}

function parseMoneyToken(
  token: string
): { amount: string; numeric: number; currency: string; explicitCurrency: boolean } | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  // Symbol before amount: $50, €25.00, £100, C$50
  const symMatch = trimmed.match(/^(US\$|CA\$|AU\$|C\$|A\$|\$|€|£|¥)\s*(\d+(?:\.\d{1,2})?)$/i);
  if (symMatch) {
    const sym = symMatch[1].toUpperCase();
    const numeric = Number.parseFloat(symMatch[2]);
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 10000) return null;
    const currency = SYMBOL_TO_CURRENCY[sym] ?? 'USD';
    return {
      amount: Number.isInteger(numeric) ? `${numeric}` : numeric.toFixed(2),
      numeric,
      currency,
      explicitCurrency: true,
    };
  }

  // Amount followed by currency code: 50 USD, 100.00 EUR, 25GBP
  const suffixMatch = trimmed.match(/^(\d+(?:\.\d{1,2})?)\s*([A-Z]{3})$/i);
  if (suffixMatch) {
    const code = suffixMatch[2].toUpperCase();
    if (!CURRENCY_CODES.has(code)) return null;
    const numeric = Number.parseFloat(suffixMatch[1]);
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 10000) return null;
    return {
      amount: Number.isInteger(numeric) ? `${numeric}` : numeric.toFixed(2),
      numeric,
      currency: code,
      explicitCurrency: true,
    };
  }

  // Currency code before amount: USD 50, EUR 25
  const prefixMatch = trimmed.match(/^([A-Z]{3})\s+(\d+(?:\.\d{1,2})?)$/i);
  if (prefixMatch) {
    const code = prefixMatch[1].toUpperCase();
    if (!CURRENCY_CODES.has(code)) return null;
    const numeric = Number.parseFloat(prefixMatch[2]);
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 10000) return null;
    return {
      amount: Number.isInteger(numeric) ? `${numeric}` : numeric.toFixed(2),
      numeric,
      currency: code,
      explicitCurrency: true,
    };
  }

  return null;
}

function formatDenominationLevel(
  faceValue: string,
  currency: string
): string {
  const cleanVal = faceValue.trim();
  const cleanCur = (currency.trim() || 'USD').toUpperCase();
  if (!cleanVal) return 'PREPAID GIFT CARD';
  const symbol =
    cleanCur === 'EUR'
      ? '€'
      : cleanCur === 'GBP'
        ? '£'
        : cleanCur === 'JPY'
          ? '¥'
          : '$';
  const formatted = `${symbol}${cleanVal} ${cleanCur}`;
  return formatted.toUpperCase().slice(0, 60);
}

function isZipToken(token: string): boolean {
  const t = token.trim();
  return (
    /^\d{5}(?:-\d{4})?$/.test(t) ||
    /^[A-Z]\d[A-Z]\s?\d[A-Z]\d$/i.test(t) ||
    /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(t)
  );
}

function isExpiryToken(token: string): boolean {
  return /^(?:0?[1-9]|1[0-2])\s*[/\-]\s*(?:20)?\d{2}$/.test(token.trim());
}

function isNumericOrSymbolOnly(token: string): boolean {
  const t = token.trim();
  if (!t) return true;
  return !/[A-Za-z]/.test(t);
}

function tryDetectHeaderMapping(tokens: string[]): HeaderField[] | null {
  if (tokens.length < 3) return null;
  if (tokens.some((t) => /\d{4,}/.test(t))) return null;

  const fields: HeaderField[] = [];
  let matchedCount = 0;

  for (const token of tokens) {
    const normalized = token.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const mapped = HEADER_ALIASES[normalized];
    if (mapped) {
      fields.push(mapped);
      if (mapped !== 'ignore') matchedCount += 1;
    } else {
      fields.push('ignore');
    }
  }

  return matchedCount >= 3 ? fields : null;
}

function resolveBrandAlias(raw: string): { brand: string; typeHint?: string } | null {
  const up = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!up) return null;

  if (KNOWN_BRANDS[up]) {
    const typeHint = up.includes('PREPAID')
      ? 'PREPAID'
      : up.includes('GIFT')
        ? 'PREPAID'
        : undefined;
    return { brand: KNOWN_BRANDS[up], typeHint };
  }

  // Handle combined tokens like "VISA PREPAID $50" or "AMAZON EGIFT"
  for (const [alias, canonical] of Object.entries(KNOWN_BRANDS)) {
    if (up === alias) return { brand: canonical };
    if (
      alias.length >= 4 &&
      up.startsWith(`${alias} `) &&
      /(PREPAID|GIFT|EGIFT|E-GIFT|DIGITAL|PHYSICAL|RELOADABLE)/i.test(up)
    ) {
      const typeHint = /EGIFT|E-GIFT|DIGITAL/i.test(up)
        ? 'EGIFT'
        : /PHYSICAL/i.test(up)
          ? 'PHYSICAL'
          : /RELOAD/i.test(up)
            ? 'RELOADABLE'
            : 'PREPAID';
      return { brand: canonical, typeHint };
    }
  }

  return null;
}

function buildMaskedSummaryLine(fields: {
  bin: string;
  last4: string;
  brand: string;
  type: string;
  level: string;
  country: string;
}): string {
  const maskedId = fields.last4
    ? fields.bin
      ? `${fields.bin}••••${fields.last4}`
      : `••••${fields.last4}`
    : '••••';
  return [maskedId, fields.brand, fields.type, fields.level, fields.country]
    .filter(Boolean)
    .join(' | ');
}

function finalizeGiftCardDraft(
  rowIndex: number,
  defaults: CardParseDefaults,
  fields: {
    last4: string;
    bin: string;
    brand: string;
    type: string;
    level: string;
    faceValue: string;
    currency: string;
    issuer: string;
    country: string;
    city: string;
    state: string;
    zip: string;
    pricePerCard: string;
    refundable: boolean;
    explicitBrand?: boolean;
    explicitType?: boolean;
    explicitLevel?: boolean;
    explicitIssuer?: boolean;
    explicitCountry?: boolean;
  }
): ParsedCardDraft {
  let {
    last4,
    bin,
    brand,
    type,
    level,
    faceValue,
    currency,
    issuer,
    country,
    city,
    state,
    zip,
    pricePerCard,
    refundable,
  } = fields;

  const hasExplicitBrand = Boolean(fields.explicitBrand ?? brand);
  const hasExplicitType = Boolean(fields.explicitType ?? type);
  const hasExplicitCountry = Boolean(fields.explicitCountry ?? country);

  if (!brand && bin) {
    brand = detectBrandFromBin(bin) || 'PREPAID GIFT';
  }
  if (!brand) {
    brand = 'PREPAID GIFT';
  }
  brand = brand.toUpperCase().slice(0, 40);

  // Assign a reserved private-range 900xxx prefix for closed-loop gift cards without a network BIN
  if (!bin && GIFT_CARD_PREFIXES[brand]) {
    bin = GIFT_CARD_PREFIXES[brand];
  } else if (!bin && last4 && brand !== 'PREPAID GIFT') {
    bin = GIFT_CARD_PREFIXES['PREPAID GIFT'];
  }

  if (!type) {
    type = (defaults.fallbackType ?? 'PREPAID').trim().toUpperCase() || 'PREPAID';
  }
  type = type.toUpperCase().slice(0, 40);

  const hasFaceValue = Boolean(faceValue);
  if (!level) {
    if (hasFaceValue) {
      level = formatDenominationLevel(faceValue, currency || 'USD');
    } else {
      level = (defaults.fallbackLevel ?? 'GIFT CARD').trim().toUpperCase() || 'GIFT CARD';
    }
  }
  level = level.toUpperCase().slice(0, 60);

  const isClosedLoop = isSyntheticGiftCardPrefix(bin);
  const hasExplicitIssuer = Boolean(fields.explicitIssuer ?? (issuer || isClosedLoop));
  if (!issuer) {
    issuer = isClosedLoop
      ? brand
      : (defaults.fallbackIssuer ?? 'UNKNOWN BANK').trim() || 'UNKNOWN BANK';
  }
  issuer = issuer.slice(0, 160);

  if (!country) {
    country = (defaults.fallbackCountry ?? 'USA').trim() || 'USA';
  }
  country = country.toUpperCase().slice(0, 40);

  if (!city || city === '-' || isNumericOrSymbolOnly(city) || isZipToken(city)) {
    city = '-';
  }
  city = city.slice(0, 80);
  state = (state || '-').slice(0, 40);
  zip = zip.slice(0, 24);

  const baseName = defaults.baseName.trim();
  const check = validateNewCardListingInput({
    last4,
    bin,
    brand,
    type,
    level,
    issuer,
    country,
    city,
    baseName,
    pricePerCard,
  });

  const maskedError = check.valid
    ? null
    : !last4
      ? 'Gift card code must end in 4 digits (or provide last4).'
      : !bin
        ? 'Provide a known gift card brand or 6–8 digit prepaid prefix.'
        : check.message;

  const redactedSummary = buildMaskedSummaryLine({
    bin: bin.slice(0, 8),
    last4: last4.slice(0, 4),
    brand,
    type,
    level,
    country,
  });

  return {
    rowIndex,
    rawLine: redactedSummary,
    last4: last4.slice(0, 4),
    bin: bin.slice(0, 8),
    brand,
    type,
    level,
    issuer,
    country,
    city,
    state,
    zip,
    baseName,
    pricePerCard,
    refundable,
    hasEmail: false,
    hasPhone: false,
    hasName: false,
    hasFullAddress: false,
    hasIpAddress: false,
    hasUserAgent: false,
    valid: check.valid,
    error: maskedError,
    explicitFields: {
      brand: hasExplicitBrand,
      type: hasExplicitType,
      level: Boolean(fields.explicitLevel ?? hasFaceValue),
      issuer: hasExplicitIssuer,
      country: hasExplicitCountry,
    },
  };
}

function parseLineWithHeaders(
  tokens: string[],
  headers: HeaderField[],
  rowIndex: number,
  defaults: CardParseDefaults
): ParsedCardDraft {
  let last4 = '';
  let bin = '';
  let brand = '';
  let type = '';
  let level = '';
  let faceValue = '';
  let currency = 'USD';
  let issuer = '';
  let country = '';
  let city = '';
  let state = '';
  let zip = '';
  let pricePerCard = defaults.pricePerCard.trim();
  let refundable = defaults.refundable;
  let explicitBrand = false;
  let explicitType = false;
  let explicitLevel = false;
  let explicitIssuer = false;
  let explicitCountry = false;

  for (let i = 0; i < headers.length; i += 1) {
    const field = headers[i];
    const val = (tokens[i] ?? '').trim();
    if (!val || val === '-' || NOISE_WORDS.has(val.toUpperCase())) continue;

    switch (field) {
      case 'code': {
        const parsed = tryParseGiftCardCodeToken(val);
        if (parsed) {
          if (parsed.bin) bin = parsed.bin;
          last4 = parsed.last4;
        }
        break;
      }
      case 'bin': {
        const digits = val.replace(/\D/g, '');
        if (digits.length >= 6) bin = digits.slice(0, 8);
        break;
      }
      case 'last4': {
        const digits = val.replace(/\D/g, '');
        if (digits.length >= 4) last4 = digits.slice(-4);
        break;
      }
      case 'brand': {
        const resolved = resolveBrandAlias(val);
        brand = resolved?.brand ?? val.toUpperCase();
        if (resolved?.typeHint && !type) {
          type = resolved.typeHint;
          explicitType = true;
        }
        explicitBrand = true;
        break;
      }
      case 'type':
        type = KNOWN_TYPES[val.toUpperCase()] ?? val.toUpperCase();
        explicitType = true;
        break;
      case 'value': {
        const money = parseMoneyToken(val);
        if (money) {
          faceValue = money.amount;
          currency = money.currency;
          explicitLevel = true;
        } else {
          const num = val.replace(/[^\d.]/g, '');
          if (num) {
            faceValue = num;
            explicitLevel = true;
          } else {
            level = val.toUpperCase();
            explicitLevel = true;
          }
        }
        break;
      }
      case 'currency': {
        const code = val.toUpperCase();
        if (CURRENCY_CODES.has(code)) currency = code;
        break;
      }
      case 'issuer':
        if (!isNumericOrSymbolOnly(val)) {
          issuer = val;
          explicitIssuer = true;
        }
        break;
      case 'country':
        country = COUNTRY_ALIASES[val.toUpperCase()] ?? val.toUpperCase();
        explicitCountry = true;
        break;
      case 'city':
        if (!isNumericOrSymbolOnly(val)) city = val;
        break;
      case 'state':
        state = val.toUpperCase();
        break;
      case 'zip':
        zip = val.toUpperCase();
        break;
      case 'price': {
        const money = parseMoneyToken(val);
        if (money) {
          pricePerCard = money.numeric.toFixed(2);
        } else {
          const num = val.replace(/[^\d.]/g, '');
          if (num) pricePerCard = num;
        }
        break;
      }
      case 'refundable':
        refundable = !/^(false|no|0|non-refundable)$/i.test(val);
        break;
      default:
        break;
    }
  }

  return finalizeGiftCardDraft(rowIndex, defaults, {
    last4,
    bin,
    brand,
    type,
    level,
    faceValue,
    currency,
    issuer,
    country,
    city,
    state,
    zip,
    pricePerCard,
    refundable,
    explicitBrand,
    explicitType,
    explicitLevel,
    explicitIssuer,
    explicitCountry,
  });
}

export function parseCardLine(
  rawLine: string,
  rowIndex: number,
  defaults: CardParseDefaults
): ParsedCardDraft {
  const tokens = splitTokens(rawLine);

  let last4 = '';
  let bin = '';
  let brand = '';
  let type = '';
  let level = '';
  let faceValue = '';
  let currency = 'USD';
  let issuer = '';
  let country = '';
  let city = '';
  let state = '';
  let zip = '';
  let pricePerCard = defaults.pricePerCard.trim();
  let refundable = defaults.refundable;

  let explicitBrand = false;
  let explicitType = false;
  let explicitLevel = false;
  let explicitIssuer = false;
  let explicitCountry = false;
  let explicitPrice = false;
  let codeMatched = false;

  const moneyTokens: { amount: string; numeric: number; currency: string }[] = [];
  let stateIndex = -1;
  const unclassified: { index: number; value: string }[] = [];
  const hasExplicitUs = tokens.some((t) =>
    /^(US|USA|UNITED STATES|UNITED STATES OF AMERICA)$/i.test(t.trim())
  );
  const hasAnyUsZip = tokens.some((t) => /^\d{5}(?:-\d{4})?$/.test(t.trim()));

  for (let idx = 0; idx < tokens.length; idx += 1) {
    const token = tokens[idx];
    if (!token || token === '-' || NOISE_WORDS.has(token.toUpperCase())) {
      continue;
    }

    // 1. Key-value pairs (ignore secret keys like PIN/CVV/EXP/EMAIL/PHONE/ADDRESS/IP/UA)
    const kvMatch = token.match(
      /^(CODE|GIFTCODE|NUMBER|CARD|MASKED|BIN|PREFIX|LAST4|BRAND|MERCHANT|RETAILER|STORE|TYPE|FORMAT|VALUE|DENOM|DENOMINATION|BALANCE|FACEVALUE|LEVEL|CURRENCY|CURR|ISSUER|PROVIDER|BANK|COUNTRY|REGION|CITY|STATE|ZIP|POSTAL|PRICE|COST|REFUNDABLE|PIN|CVV|CVC|CVV2|CVC2|EXP|EXPIRY|EXPIRATION|EMAIL|PHONE|NAME|ADDRESS|ADDR|IP|UA|USER[-_\s]?AGENT)\s*[:=]\s*(.+)$/i
    );
    if (kvMatch) {
      const key = kvMatch[1].toUpperCase().replace(/[\s_-]+/g, '');
      const val = kvMatch[2].trim();
      switch (key) {
        case 'CODE':
        case 'GIFTCODE':
        case 'NUMBER':
        case 'CARD':
        case 'MASKED': {
          const parsed = tryParseGiftCardCodeToken(val);
          if (parsed) {
            if (parsed.bin) bin = parsed.bin;
            last4 = parsed.last4;
            codeMatched = true;
          }
          break;
        }
        case 'BIN':
        case 'PREFIX': {
          const digits = val.replace(/\D/g, '');
          if (digits.length >= 6) bin = digits.slice(0, 8);
          break;
        }
        case 'LAST4': {
          const digits = val.replace(/\D/g, '');
          if (digits.length >= 4) last4 = digits.slice(-4);
          break;
        }
        case 'BRAND':
        case 'MERCHANT':
        case 'RETAILER':
        case 'STORE': {
          const resolved = resolveBrandAlias(val);
          brand = resolved?.brand ?? val.toUpperCase();
          if (resolved?.typeHint && !type) {
            type = resolved.typeHint;
            explicitType = true;
          }
          explicitBrand = true;
          break;
        }
        case 'TYPE':
        case 'FORMAT':
          type = KNOWN_TYPES[val.toUpperCase()] ?? val.toUpperCase();
          explicitType = true;
          break;
        case 'VALUE':
        case 'DENOM':
        case 'DENOMINATION':
        case 'BALANCE':
        case 'FACEVALUE':
        case 'LEVEL': {
          const money = parseMoneyToken(val);
          if (money) {
            faceValue = money.amount;
            currency = money.currency;
          } else {
            const num = val.replace(/[^\d.]/g, '');
            if (num) faceValue = num;
            else level = val.toUpperCase();
          }
          explicitLevel = true;
          break;
        }
        case 'CURRENCY':
        case 'CURR': {
          const code = val.toUpperCase();
          if (CURRENCY_CODES.has(code)) currency = code;
          break;
        }
        case 'ISSUER':
        case 'PROVIDER':
        case 'BANK':
          if (!isNumericOrSymbolOnly(val)) {
            issuer = val;
            explicitIssuer = true;
          }
          break;
        case 'COUNTRY':
        case 'REGION':
          country = COUNTRY_ALIASES[val.toUpperCase()] ?? val.toUpperCase();
          explicitCountry = true;
          break;
        case 'CITY':
          if (!isNumericOrSymbolOnly(val)) city = val;
          break;
        case 'STATE':
          state = val.toUpperCase();
          break;
        case 'ZIP':
        case 'POSTAL':
          zip = val.toUpperCase();
          break;
        case 'PRICE':
        case 'COST': {
          const money = parseMoneyToken(val);
          if (money) {
            pricePerCard = money.numeric.toFixed(2);
            explicitPrice = true;
          } else {
            const num = val.replace(/[^\d.]/g, '');
            if (num) {
              pricePerCard = num;
              explicitPrice = true;
            }
          }
          break;
        }
        case 'REFUNDABLE':
          refundable = !/^(false|no|0|non-refundable)$/i.test(val);
          break;
        default:
          // Sensitive keys (PIN, CVV, EXP, EMAIL, PHONE, NAME, ADDRESS, IP, UA) are discarded
          break;
      }
      continue;
    }

    // 2. Masked or unmasked gift card code / open-loop number (immediately masked to prefix + last4)
    if (!codeMatched) {
      const parsedCode = tryParseGiftCardCodeToken(token);
      if (parsedCode) {
        if (parsedCode.bin) bin = parsedCode.bin;
        last4 = parsedCode.last4;
        codeMatched = true;
        continue;
      }
    }

    // 3. Drop expiry tokens & short numeric PIN/CVV tokens immediately
    if (isExpiryToken(token)) {
      continue;
    }

    // 4. Monetary denomination / price tokens ($50, €25, 100 USD, etc.)
    const money = parseMoneyToken(token);
    if (money) {
      moneyTokens.push(money);
      continue;
    }

    // 5. Currency code token (USD, EUR, GBP, etc.)
    const upper = token.toUpperCase().replace(/\s+/g, ' ');
    if (CURRENCY_CODES.has(upper)) {
      currency = upper;
      continue;
    }

    // 6. Refundable flag keyword
    if (/^REFUNDABLE$/i.test(upper)) {
      refundable = true;
      continue;
    }
    if (/^(?:NON-?REFUNDABLE|FINAL\s*SALE)$/i.test(upper)) {
      refundable = false;
      continue;
    }

    // 7. Gift card brand / merchant
    if (!brand) {
      const resolvedBrand = resolveBrandAlias(token);
      if (resolvedBrand) {
        brand = resolvedBrand.brand;
        explicitBrand = true;
        if (resolvedBrand.typeHint && !type) {
          type = resolvedBrand.typeHint;
          explicitType = true;
        }
        continue;
      }
    }

    // 8. Card format/type (PREPAID, EGIFT, PHYSICAL, RELOADABLE)
    if (!type && KNOWN_TYPES[upper]) {
      type = KNOWN_TYPES[upper];
      explicitType = true;
      continue;
    }

    // 9. Country / Region
    if (!country && COUNTRY_ALIASES[upper]) {
      // Do not misread 2-letter US state codes (including CA) as countries in US lines
      const isAmbiguousState = STATE_CODES.has(upper);
      const preferState = isAmbiguousState && (hasExplicitUs || (hasAnyUsZip && upper !== 'CA'));
      if (!preferState) {
        country = COUNTRY_ALIASES[upper];
        explicitCountry = true;
        continue;
      }
    }

    // 10. US State code & ZIP
    if (!state && STATE_CODES.has(upper)) {
      state = upper;
      stateIndex = idx;
      continue;
    }
    if (!zip && isZipToken(token)) {
      zip = upper;
      continue;
    }

    // 11. Ignore numeric-only or email/IP/UA tokens so they never pollute brand/issuer/city
    if (
      isNumericOrSymbolOnly(token) ||
      token.includes('@') ||
      /\b(?:Mozilla\/|Chrome\/|Safari\/|Firefox\/)/i.test(token) ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(token)
    ) {
      continue;
    }

    // 12. Explicit issuer / program manager keyword
    if (!issuer && ISSUED_BY_PATTERN.test(token)) {
      issuer = token;
      explicitIssuer = true;
      continue;
    }

    unclassified.push({ index: idx, value: token });
  }

  // Assign city from the unclassified alphabetic token immediately preceding the state token
  if (!city && stateIndex !== -1) {
    const cityCandidates = unclassified.filter(
      (item) => item.index < stateIndex && !/\d/.test(item.value)
    );
    if (cityCandidates.length > 0) {
      city = cityCandidates[cityCandidates.length - 1].value;
    }
  }

  // Assign face value & sale price cleanly from monetary tokens
  if (moneyTokens.length === 1) {
    if (!faceValue && !explicitLevel) {
      faceValue = moneyTokens[0].amount;
      currency = moneyTokens[0].currency;
      explicitLevel = true;
    } else if (!explicitPrice) {
      pricePerCard = moneyTokens[0].numeric.toFixed(2);
    }
  } else if (moneyTokens.length >= 2) {
    // Larger amount is face value (denomination); smaller amount is sale price
    const sorted = [...moneyTokens].sort((a, b) => b.numeric - a.numeric);
    if (!faceValue && !explicitLevel) {
      faceValue = sorted[0].amount;
      currency = sorted[0].currency;
      explicitLevel = true;
    }
    if (!explicitPrice) {
      pricePerCard = sorted[sorted.length - 1].numeric.toFixed(2);
    }
  }

  return finalizeGiftCardDraft(rowIndex, defaults, {
    last4,
    bin,
    brand,
    type,
    level,
    faceValue,
    currency,
    issuer,
    country,
    city,
    state,
    zip,
    pricePerCard,
    refundable,
    explicitBrand,
    explicitType,
    explicitLevel,
    explicitIssuer,
    explicitCountry,
  });
}

export function revalidateParsedCardDraft(
  draft: ParsedCardDraft
): ParsedCardDraft {
  const check = validateNewCardListingInput({
    last4: draft.last4,
    bin: draft.bin,
    brand: draft.brand,
    type: draft.type,
    level: draft.level,
    issuer: draft.issuer,
    country: draft.country,
    city: draft.city,
    baseName: draft.baseName,
    pricePerCard: draft.pricePerCard,
  });
  return {
    ...draft,
    valid: check.valid,
    error: check.valid ? null : check.message,
  };
}

export function parseBulkCardsInput(
  rawText: string,
  defaults: CardParseDefaults
): ParsedCardDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('//'));

  if (lines.length === 0) return [];

  const firstTokens = splitTokens(lines[0]);
  const headerMapping = tryDetectHeaderMapping(firstTokens);
  if (headerMapping) {
    return lines.slice(1).map((line, idx) =>
      parseLineWithHeaders(splitTokens(line), headerMapping, idx + 1, defaults)
    );
  }

  return lines.map((line, index) => parseCardLine(line, index + 1, defaults));
}
