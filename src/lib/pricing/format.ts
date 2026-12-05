export type Currency = 'EGP' | 'USD';

/** السعر بالدولار هو الأساس، والجنيه = الدولار × سعر الصرف (مقرب لأعلى) */
export function convertPrice(usd: number, currency: Currency, rate: number): number {
  if (currency === 'USD') return Math.round(usd * 100) / 100;
  return Math.ceil(usd * rate);
}

export function formatPrice(amount: number, currency: Currency): string {
  if (amount === 0) return 'مجاناً';
  return currency === 'USD'
    ? `$${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
    : `${amount.toLocaleString('ar-EG')} ج.م`;
}
