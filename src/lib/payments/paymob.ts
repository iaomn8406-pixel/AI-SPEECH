import crypto from 'node:crypto';

/**
 * Paymob (مصر) — Intention API + Unified Checkout
 * كروت (فيزا/ماستر/ميزة) + محافظ (فودافون كاش، اتصالات، أورنج، ...) + فوري/أمان حسب الـ integrations المفعلة في حسابك.
 */

const BASE = (process.env.PAYMOB_BASE_URL || 'https://accept.paymob.com').replace(/\/+$/, '');

export function paymobConfig() {
  const secret = process.env.PAYMOB_SECRET_KEY || '';
  const publicKey = process.env.PAYMOB_PUBLIC_KEY || '';
  const hmac = process.env.PAYMOB_HMAC_SECRET || '';
  const ids = (process.env.PAYMOB_INTEGRATION_IDS || '')
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n));
  return { secret, publicKey, hmac, ids, ready: Boolean(secret && publicKey && hmac && ids.length) };
}

export async function createPaymobCheckout(input: {
  amountEgp: number;
  subscriptionId: string;
  planName: string;
  customer: { name: string; email: string; phone: string };
  notificationUrl: string;
  redirectionUrl: string;
}): Promise<{ url: string; intentionId: string }> {
  const cfg = paymobConfig();
  if (!cfg.ready) throw new Error('paymob_not_configured');
  const amountCents = Math.round(input.amountEgp * 100);
  const [first, ...rest] = (input.customer.name || 'عميل').trim().split(/\s+/);
  const res = await fetch(`${BASE}/v1/intention/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Token ${cfg.secret}` },
    body: JSON.stringify({
      amount: amountCents,
      currency: 'EGP',
      payment_methods: cfg.ids,
      items: [{ name: `اشتراك نطق - ${input.planName}`.slice(0, 50), amount: amountCents, description: 'اشتراك منصة نطق', quantity: 1 }],
      billing_data: {
        first_name: first || 'عميل',
        last_name: rest.join(' ') || 'نطق',
        email: input.customer.email,
        phone_number: input.customer.phone,
        apartment: 'NA',
        street: 'NA',
        building: 'NA',
        floor: 'NA',
        city: 'NA',
        state: 'NA',
        country: 'EG',
      },
      special_reference: input.subscriptionId,
      notification_url: input.notificationUrl,
      redirection_url: input.redirectionUrl,
      extras: { subscription_id: input.subscriptionId },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.client_secret) {
    throw new Error(typeof data === 'object' ? JSON.stringify(data).slice(0, 300) : `paymob ${res.status}`);
  }
  return {
    url: `${BASE}/unifiedcheckout/?publicKey=${encodeURIComponent(cfg.publicKey)}&clientSecret=${encodeURIComponent(data.client_secret)}`,
    intentionId: String(data.id || ''),
  };
}

const HMAC_FIELDS = [
  'amount_cents',
  'created_at',
  'currency',
  'error_occured',
  'has_parent_transaction',
  'id',
  'integration_id',
  'is_3d_secure',
  'is_auth',
  'is_capture',
  'is_refunded',
  'is_standalone_payment',
  'is_voided',
  'order.id',
  'owner',
  'pending',
  'source_data.pan',
  'source_data.sub_type',
  'source_data.type',
  'success',
];

function pick(obj: Record<string, unknown>, path: string): string {
  const v = path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
  if (v === undefined || v === null) return '';
  return typeof v === 'boolean' ? String(v) : String(v);
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** التحقق من توقيع callback المعاملة (POST) */
export function verifyTransactionHmac(obj: Record<string, unknown>, hmac: string): boolean {
  const cfg = paymobConfig();
  if (!cfg.hmac || !hmac) return false;
  const msg = HMAC_FIELDS.map((f) => pick(obj, f)).join('');
  const calc = crypto.createHmac('sha512', cfg.hmac).update(msg).digest('hex');
  return safeEqual(calc, hmac.toLowerCase());
}

/** التحقق من توقيع رابط الرجوع (GET query) — الحقول بنفس الترتيب لكن مسطّحة */
export function verifyRedirectHmac(q: URLSearchParams): boolean {
  const cfg = paymobConfig();
  const hmac = q.get('hmac') || '';
  if (!cfg.hmac || !hmac) return false;
  const msg = HMAC_FIELDS.map((f) => q.get(f === 'order.id' ? 'order' : f) ?? '').join('');
  const calc = crypto.createHmac('sha512', cfg.hmac).update(msg).digest('hex');
  return safeEqual(calc, hmac.toLowerCase());
}
