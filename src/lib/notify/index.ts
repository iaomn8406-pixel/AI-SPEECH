import { createAdminClient } from '@/lib/supabase/admin';

/** الإيميل (Resend) + واتساب (Meta WhatsApp Cloud API) — سيرفر فقط */

export function emailReady() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export function whatsappReady() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function sendEmail(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  if (!emailReady()) return { ok: false, error: 'email_not_configured' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html }),
  });
  if (!res.ok) return { ok: false, error: (await res.text()).slice(0, 300) };
  return { ok: true };
}

/** رقم مصري 01xxxxxxxxx → 201xxxxxxxxx (واتساب محتاج الصيغة الدولية بدون +) */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let p = raw.replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (/^01\d{9}$/.test(p)) p = `2${p}`;
  return /^\d{10,15}$/.test(p) ? p : null;
}

export async function sendWhatsAppTemplate(phone: string, template: string, params: string[], lang?: string): Promise<{ ok: boolean; error?: string }> {
  if (!whatsappReady()) return { ok: false, error: 'whatsapp_not_configured' };
  const to = normalizePhone(phone);
  if (!to) return { ok: false, error: 'invalid_phone' };
  const version = process.env.WHATSAPP_API_VERSION || 'v21.0';
  const res = await fetch(`https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: template,
        language: { code: lang || process.env.WHATSAPP_TEMPLATE_LANG || 'ar' },
        components: params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: text.slice(0, 200) })) }] : [],
      },
    }),
  });
  if (!res.ok) return { ok: false, error: (await res.text()).slice(0, 300) };
  return { ok: true };
}

export async function logMessage(userId: string | null, channel: 'email' | 'whatsapp' | 'inapp', kind: string, ref: string | null, result: { ok: boolean; error?: string }) {
  const admin = createAdminClient();
  if (!admin) return;
  await admin.from('message_log').insert({ user_id: userId, channel, kind, ref, status: result.ok ? 'sent' : 'failed', error: result.error || null });
}

export async function alreadySent(userId: string, kind: string, ref: string, sinceHours = 20): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  const since = new Date(Date.now() - sinceHours * 3600 * 1000).toISOString();
  const { count } = await admin
    .from('message_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('kind', kind)
    .eq('ref', ref)
    .gte('created_at', since);
  return (count ?? 0) > 0;
}

/** قالب إيميل عربي بسيط ومتوافق مع كل برامج البريد */
export function emailLayout(title: string, body: string, cta?: { label: string; url: string }) {
  return `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#f1f5f9;font-family:Tahoma,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden">
<tr><td style="background:#4f46e5;color:#fff;padding:20px 24px;font-size:20px;font-weight:bold">نُطق</td></tr>
<tr><td style="padding:24px;color:#0f172a;font-size:15px;line-height:1.8;text-align:right">
<h1 style="font-size:20px;margin:0 0 12px">${title}</h1>${body}
${cta ? `<p style="margin:24px 0 0"><a href="${cta.url}" style="background:#4f46e5;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;display:inline-block;font-weight:bold">${cta.label}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 24px;color:#94a3b8;font-size:12px;text-align:right">وصلتك الرسالة دي لأنك مشترك في منصة نُطق. تقدر توقف الرسائل من إعدادات حسابك.</td></tr>
</table></td></tr></table></body></html>`;
}
