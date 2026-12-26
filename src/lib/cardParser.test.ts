import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBrandFromBin,
  extractPriceFromBaseName,
  isSyntheticGiftCardPrefix,
  parseBulkCardsInput,
  parseCardLine,
  type CardParseDefaults,
} from './cardParser';
import { applyBinMetadataToDraft } from './binLookup';

const DEFAULT_OPTS: CardParseDefaults = {
  baseName: 'US-PREPAID GIFT (95%)-1.35USD',
  pricePerCard: '1.35',
  refundable: true,
  fallbackIssuer: 'UNKNOWN BANK',
  fallbackCountry: 'USA',
};

test('detectBrandFromBin, isSyntheticGiftCardPrefix, and extractPriceFromBaseName work for gift cards', () => {
  assert.equal(detectBrandFromBin('486117'), 'VISA');
  assert.equal(detectBrandFromBin('532839'), 'MASTERCARD');
  assert.equal(detectBrandFromBin('371449'), 'AMEX');
  assert.equal(detectBrandFromBin('601100'), 'DISCOVER');
  assert.equal(detectBrandFromBin('900001'), 'AMAZON');
  assert.equal(isSyntheticGiftCardPrefix('900001'), true);
  assert.equal(isSyntheticGiftCardPrefix('486117'), false);

  assert.equal(extractPriceFromBaseName('US-AVS + AUTH (95%)-1.35USD'), '1.35');
  assert.equal(extractPriceFromBaseName('AMAZON EGIFT $2.00'), '2.00');
  assert.equal(extractPriceFromBaseName('VIP MIXED'), null);
});

test('parseCardLine parses closed-loop prepaid gift card lines and masks codes', () => {
  const amazonLine = 'AMAZON | $50 | USD | USA | XXXX-XXXX-XXXX-1234 | $45.00';
  const amazon = parseCardLine(amazonLine, 1, DEFAULT_OPTS);

  assert.equal(amazon.valid, true);
  assert.equal(amazon.brand, 'AMAZON');
  assert.equal(amazon.bin, '900001');
  assert.equal(amazon.last4, '1234');
  assert.equal(amazon.type, 'PREPAID');
  assert.equal(amazon.level, '$50 USD');
  assert.equal(amazon.issuer, 'AMAZON');
  assert.equal(amazon.country, 'USA');
  assert.equal(amazon.pricePerCard, '45.00');
  assert.equal(amazon.hasEmail, false);
  assert.equal(amazon.hasPhone, false);
  assert.equal(amazon.hasName, false);
  assert.equal(amazon.hasFullAddress, false);
  assert.equal(amazon.hasIpAddress, false);
  assert.equal(amazon.hasUserAgent, false);
  assert.equal(amazon.rawLine.includes('XXXX-XXXX'), false);

  const appleLine = 'Apple | EGIFT | £25 | UK | ****9876 | $22.00 | non-refundable';
  const apple = parseCardLine(appleLine, 2, DEFAULT_OPTS);
  assert.equal(apple.valid, true);
  assert.equal(apple.brand, 'APPLE');
  assert.equal(apple.bin, '900002');
  assert.equal(apple.last4, '9876');
  assert.equal(apple.type, 'EGIFT');
  assert.equal(apple.level, '£25 GBP');
  assert.equal(apple.country, 'UK');
  assert.equal(apple.pricePerCard, '22.00');
  assert.equal(apple.refundable, false);

  const geoLine = 'VISA PREPAID | 486117******0760 | $100 | $89.00 | Austin | TX | 78701 | USA | SUTTON BANK';
  const geo = parseCardLine(geoLine, 3, DEFAULT_OPTS);
  assert.equal(geo.valid, true);
  assert.equal(geo.bin, '486117');
  assert.equal(geo.last4, '0760');
  assert.equal(geo.brand, 'VISA');
  assert.equal(geo.type, 'PREPAID');
  assert.equal(geo.issuer, 'SUTTON BANK');
  assert.equal(geo.city, 'Austin');
  assert.equal(geo.state, 'TX');
  assert.equal(geo.zip, '78701');
  assert.equal(geo.country, 'USA');
});

test('parseCardLine masks unmasked numbers and discards PIN/CVV/PII tokens', () => {
  const raw =
    '4861170011340760 | 09/28 | 412 | VISA PREPAID | $100 | $88.00 | PIN: 9988 | john@example.com | 192.168.1.44 | USA';
  const parsed = parseCardLine(raw, 1, DEFAULT_OPTS);

  assert.equal(parsed.valid, true);
  assert.equal(parsed.bin, '486117');
  assert.equal(parsed.last4, '0760');
  assert.equal(parsed.brand, 'VISA');
  assert.equal(parsed.type, 'PREPAID');
  assert.equal(parsed.level, '$100 USD');
  assert.equal(parsed.pricePerCard, '88.00');
  assert.equal(parsed.country, 'USA');
  // Secrets and PII must never remain in rawLine or flags
  assert.equal(parsed.rawLine.includes('4861170011340760'), false);
  assert.equal(parsed.rawLine.includes('9988'), false);
  assert.equal(parsed.rawLine.includes('412'), false);
  assert.equal(parsed.rawLine.includes('john@example.com'), false);
  assert.equal(parsed.hasEmail, false);
  assert.equal(parsed.hasIpAddress, false);
});

test('parseCardLine handles key-value gift card entries', () => {
  const kvLine =
    'Brand: Steam | Type: Digital | Value: €50 | Country: DE | Code: ****-4321 | Price: 42.50 | PIN: 1234';
  const kv = parseCardLine(kvLine, 1, DEFAULT_OPTS);

  assert.equal(kv.valid, true);
  assert.equal(kv.brand, 'STEAM');
  assert.equal(kv.bin, '900004');
  assert.equal(kv.last4, '4321');
  assert.equal(kv.type, 'EGIFT');
  assert.equal(kv.level, '€50 EUR');
  assert.equal(kv.country, 'DE');
  assert.equal(kv.pricePerCard, '42.50');
  assert.equal(kv.rawLine.includes('1234'), false);
});

test('parseBulkCardsInput handles CSV headers, skips comments, and flags invalid rows', () => {
  const csv = [
    '# gift card batch',
    'brand,type,value,currency,country,code,price,pin',
    'Target,Physical,100,USD,USA,****-5544,91.00,7777',
    'invalid-line-without-digits',
  ].join('\n');

  const rows = parseBulkCardsInput(csv, DEFAULT_OPTS);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].valid, true);
  assert.equal(rows[0].brand, 'TARGET');
  assert.equal(rows[0].bin, '900009');
  assert.equal(rows[0].last4, '5544');
  assert.equal(rows[0].type, 'PHYSICAL');
  assert.equal(rows[0].level, '$100 USD');
  assert.equal(rows[0].pricePerCard, '91.00');
  assert.equal(rows[0].rawLine.includes('7777'), false);

  assert.equal(rows[1].valid, false);
  assert.ok(rows[1].error);
});

test('applyBinMetadataToDraft skips synthetic 900xxx gift cards and enriches open-loop BINs', () => {
  const closedLoop = parseCardLine(
    'AMAZON | $50 | USA | ****-1111 | $45.00',
    1,
    DEFAULT_OPTS
  );
  const unchanged = applyBinMetadataToDraft(closedLoop, {
    bin: '900001',
    brand: 'OTHER',
    type: 'CREDIT',
    level: 'CLASSIC',
    issuer: 'OTHER BANK',
    country: 'DE',
    source: 'binlist',
  });
  assert.equal(unchanged.brand, 'AMAZON');
  assert.equal(unchanged.country, 'USA');

  const openLoop = parseCardLine('457173******5678 | $25', 2, DEFAULT_OPTS);
  const enriched = applyBinMetadataToDraft(openLoop, {
    bin: '457173',
    brand: 'VISA',
    type: 'PREPAID',
    level: 'CLASSIC',
    issuer: 'JYSKE BANK',
    country: 'DK',
    source: 'handyapi',
  });
  assert.equal(enriched.valid, true);
  assert.equal(enriched.brand, 'VISA');
  assert.equal(enriched.issuer, 'JYSKE BANK');
  assert.equal(enriched.country, 'DK');
  assert.equal(enriched.level, '$25 USD');
});
