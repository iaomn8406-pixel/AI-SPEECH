/** أنواع التحويل اليدوي اللي الأدمن بيختار منها لكل رقم */
export const PAY_METHODS = ['فودافون كاش', 'محفظة إلكترونية (أي محفظة)', 'InstaPay', 'اتصالات كاش', 'أورنج كاش', 'WE Pay'] as const;

/** رقم مصري (01xxxxxxxxx) أو دولي ← الصيغة اللي واتساب بيفهمها (من غير + ولا مسافات) */
export function toWhatsAppNumber(raw: string): string {
  const d = (raw || '').replace(/[^\d]/g, '');
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('01') && d.length === 11) return `2${d}`;
  return d;
}

/** رابط واتساب برسالة جاهزة فيها بيانات الحساب والطلب عشان الأدمن يلاقيه ويفعّله */
export function receiptWhatsAppLink(opts: {
  adminNumber: string;
  name: string;
  email: string;
  userId: string;
  plan: string;
  cycle: string;
  amount: string;
  method?: string;
  reference?: string;
}): string | null {
  const to = toWhatsAppNumber(opts.adminNumber);
  if (to.length < 10) return null;
  const lines = [
    'السلام عليكم، حوّلت قيمة الاشتراك في منصة نُطق وده إيصال التحويل 👇',
    `الاسم: ${opts.name}`,
    `الإيميل: ${opts.email}`,
    `رقم الحساب: ${opts.userId.slice(0, 8)}`,
    `الباقة: ${opts.plan} (${opts.cycle})`,
    `المبلغ: ${opts.amount}`,
    opts.method ? `طريقة الدفع: ${opts.method}` : '',
    opts.reference ? `رقم العملية / الرقم المحوَّل منه: ${opts.reference}` : '',
    '(هبعت صورة الإيصال في الرسالة الجاية)',
  ].filter(Boolean);
  return `https://wa.me/${to}?text=${encodeURIComponent(lines.join('\n'))}`;
}
