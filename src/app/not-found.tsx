import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-xl border border-gray-100 text-center space-y-4">
        <p className="text-6xl">🧭</p>
        <h1 className="text-2xl font-black text-gray-900">الصفحة غير موجودة</h1>
        <p className="text-sm text-gray-500">الرابط ده مش موجود أو اتنقل لمكان تاني.</p>
        <Link href="/" className="inline-block px-6 py-3 rounded-2xl bg-indigo-600 text-white font-bold text-sm">
          الرجوع للرئيسية
        </Link>
      </div>
    </div>
  );
}
