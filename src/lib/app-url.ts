/** رابط الموقع الأساسي (للروابط في الإيميلات والدفع) */
export function appUrl(req?: Request): string {
  const env = process.env.NEXT_PUBLIC_APP_URL;
  if (env && env.startsWith('http') && !env.includes('your-domain')) return env.replace(/\/+$/, '');
  if (req) return new URL(req.url).origin;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return 'http://localhost:3000';
}
