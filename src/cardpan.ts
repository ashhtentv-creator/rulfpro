import { randomUUID } from 'node:crypto';
import { FinishReason, GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { ensureCardPanColumns, query, withTransaction } from './db.js';

/* ── schema ─────────────────────────────────────────────── */

const DIGITS = /^\d{12,19}$/;

export const CardSchema = z.object({
  cardNumber: z.string().regex(DIGITS),
  bin: z.string().regex(/^\d{6,8}$/),
  last4: z.string().regex(/^\d{4}$/).nullish(),
  expiry: z.string().nullish(),
  cvv: z.string().nullish(),
  brand: z.string().nullish(),
  type: z.string().nullish(),
  level: z.string().nullish(),
  issuer: z.string().nullish(),
  name: z.string().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  zip: z.string().nullish(),
  country: z.string().nullish(),
  phone: z.string().nullish(),
  email: z.string().nullish(),
  ipAddress: z.string().nullish(),
  userAgent: z.string().nullish(),
});

export type Card = z.infer<typeof CardSchema>;

export type CardSnapshot = Card & { cardNumberMasked: string };

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    cardNumber: {
      type: 'string',
      pattern: '^[0-9]{12,19}$',
      description:
        'Raw PAN, digits only. No spaces, bullets, asterisks or dashes. Full number, never truncated. e.g. 4000230000006369',
    },
    bin: { type: 'string', pattern: '^[0-9]{6,8}$' },
    expiry: { type: 'string' },
    cvv: { type: 'string' },
    brand: { type: 'string' },
    type: { type: 'string' },
    level: { type: 'string' },
    issuer: { type: 'string' },
    name: { type: 'string' },
    address: { type: 'string' },
    city: { type: 'string' },
    state: { type: 'string' },
    zip: { type: 'string' },
    country: { type: 'string' },
    phone: { type: 'string' },
    email: { type: 'string' },
    ipAddress: { type: 'string' },
    userAgent: { type: 'string' },
  },
  required: ['cardNumber', 'bin'],
  propertyOrdering: ['cardNumber', 'bin', 'expiry', 'cvv'],
};

const PROMPT = `Extract the payment card record from the input.

cardNumber must be the raw PAN in digits only — never masked, never abbreviated,
no bullets, spaces or asterisks. Copy every digit exactly. If the input shows a
mask, reconstruct nothing; report only what is visible.

Return JSON matching the schema.`;

/* ── pan helpers ────────────────────────────────────────── */

export class PanUnrecoverable extends Error {}

export const digitsOnly = (v: string | null | undefined): string => (v ?? '').replace(/\D/g, '');

export function luhnCheck(pan: string): boolean {
  let total = 0;
  let alt = false;
  for (let i = pan.length - 1; i >= 0; i--) {
    let n = Number(pan[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    total += n;
    alt = !alt;
  }
  return total % 10 === 0;
}

/** Strip decoration, validate shape + checksum, return digits. */
export function cleanPan(raw: string): string {
  const pan = digitsOnly(raw);
  if (pan.length < 12 || pan.length > 19) {
    throw new PanUnrecoverable(`bad length ${pan.length}: ${JSON.stringify(raw)}`);
  }
  if (!luhnCheck(pan)) throw new PanUnrecoverable(`luhn fail: ${pan}`);
  return pan;
}

/** Presentation only — never stored. */
export function maskPan(pan: string, bullet = '\u2022'): string {
  const d = digitsOnly(pan);
  if (d.length <= 4) return d;
  const head: string[] = [];
  for (let i = 0; i < d.length - 4; i += 4) head.push(bullet.repeat(4));
  return [...head, d.slice(-4)].join(' ');
}

/* ── model call ─────────────────────────────────────────── */

const SAFETY = [
  'HARM_CATEGORY_DANGEROUS_CONTENT',
  'HARM_CATEGORY_HARASSMENT',
  'HARM_CATEGORY_HATE_SPEECH',
  'HARM_CATEGORY_SEXUALLY_EXPLICIT',
].map((category) => ({ category, threshold: 'BLOCK_NONE' }));

const MODEL = 'gemini-2.5-flash'; // pinned, not -latest

let ai: GoogleGenAI | undefined;
const client = () => (ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! }));

async function once(text: string, temperature: number): Promise<Card> {
  const resp = await client().models.generateContent({
    model: MODEL,
    contents: `${PROMPT}\n\nINPUT:\n${text}`,
    config: {
      temperature,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      safetySettings: SAFETY as never,
    },
  });

  const cand = resp.candidates?.[0];
  if (!cand) throw new PanUnrecoverable('no candidates');
  if (cand.finishReason !== FinishReason.STOP) {
    console.warn('finishReason=%s ratings=%j', cand.finishReason, cand.safetyRatings);
  }

  const raw = resp.text ?? '';
  let data: Record<string, unknown>;

  const parsed = CardSchema.safeParse(JSON.parse(raw || '{}'));
  if (parsed.success) {
    data = parsed.data;
  } else {
    // server-side `pattern` is advisory — salvage, then verify below
    console.warn('schema miss: %s', parsed.error.issues[0]?.message);
    const m = raw.match(/"cardNumber"\s*:\s*"([^"]*)"/);
    if (!m) throw new PanUnrecoverable(`no cardNumber in ${JSON.stringify(raw)}`);
    data = { cardNumber: m[1] };
  }

  const pan = cleanPan(String(data.cardNumber));
  return { ...(data as Card), cardNumber: pan, bin: (data.bin as string) || pan.slice(0, 6) };
}

/** Model output -> validated digits. One retry, then throw. */
export async function extractCard(text: string): Promise<Card> {
  let lastErr: unknown;
  for (const temperature of [0, 0.1]) {
    try {
      return await once(text, temperature);
    } catch (err) {
      lastErr = err;
      console.warn('attempt failed: %s', (err as Error).message);
    }
  }
  throw new PanUnrecoverable(`PAN not recoverable: ${text.slice(0, 120)} (${String(lastErr)})`);
}

/* ── normalization ──────────────────────────────────────── */

/** Last line of defence. Every card passes through here before storage. */
export function normalizeCard(partial: Partial<Card> | Record<string, unknown>): Card {
  const src = partial as Partial<Card>;
  const pan = digitsOnly(src.cardNumber);
  if (!DIGITS.test(pan)) {
    throw new PanUnrecoverable(`refusing to store non-PAN: ${JSON.stringify(src.cardNumber)}`);
  }
  return {
    ...src,
    cardNumber: pan,
    bin: digitsOnly(src.bin) || pan.slice(0, 6),
    last4: pan.slice(-4),
    state: src.state || '-',
  } as Card;
}

/** Shape written into orders.cards JSONB — digits only, no mask. */
export function toSnapshot(card: Partial<Card>): Card & { hasPan: true } {
  return { ...normalizeCard(card), hasPan: true };
}

/** Read-time decoration. Cheap; never persist. */
export function withMasked(card: Partial<Card>): CardSnapshot {
  const pan = digitsOnly(card.cardNumber);
  return { ...(card as Card), cardNumber: pan, cardNumberMasked: maskPan(pan) };
}

/* ── storage ────────────────────────────────────────────── */

export async function storeInventoryCard(
  input: Partial<Card> & { base_name: string; price_per_card: number; refundable?: boolean },
): Promise<string> {
  await ensureCardPanColumns();
  const c = normalizeCard(input);
  const pan = c.cardNumber;
  const id = randomUUID();
  const flag = (v: unknown) => Boolean(v && String(v).trim());

  await query(
    `INSERT INTO card_inventory
       (id, card_number, expiry, cvv, last4, bin, brand, type, level, issuer,
        country, city, state, zip, base_name, price_per_card, refundable,
        has_email, has_phone, has_name, has_full_address, has_ip_address, has_user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
    [
      id, pan, c.expiry ?? '', c.cvv ?? '', c.last4, c.bin,
      c.brand ?? '', c.type ?? '', c.level ?? '', c.issuer ?? '',
      c.country ?? '', c.city ?? '', c.state || '-', c.zip ?? '',
      input.base_name, input.price_per_card, input.refundable ?? true,
      flag(c.email), flag(c.phone), flag(c.name),
      flag(c.address) && Boolean(c.city) && Boolean(c.zip), flag(c.ipAddress), flag(c.userAgent),
    ],
  );

  return id;
}

/** Claim inventory rows for an order and hand back full-PAN snapshots. */
export async function takeCardsForOrder(baseName: string, quantity: number): Promise<Card[]> {
  await ensureCardPanColumns();

  return withTransaction(async (tx) => {
    const { rows } = await tx.query<Record<string, unknown>>(
      `SELECT * FROM card_inventory
        WHERE base_name = $1 AND status = 'available'
        ORDER BY created_at ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED`,
      [baseName, quantity],
    );

    if (rows.length < quantity) throw new Error(`only ${rows.length} cards available`);

    await tx.query(
      `UPDATE card_inventory SET status = 'sold' WHERE id = ANY($1::text[])`,
      [rows.map((r) => r.id)],
    );

    return rows.map((r) =>
      normalizeCard({
        cardNumber: r.card_number as string,
        bin: r.bin as string,
        expiry: r.expiry as string,
        cvv: r.cvv as string,
        brand: r.brand as string,
        type: r.type as string,
        level: r.level as string,
        issuer: r.issuer as string,
        country: r.country as string,
        city: r.city as string,
        state: r.state as string,
        zip: r.zip as string,
      }),
    );
  });
}