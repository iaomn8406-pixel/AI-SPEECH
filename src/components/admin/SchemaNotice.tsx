'use client';

import React from 'react';
import { DatabaseZap } from 'lucide-react';

export const isMissingSchema = (msg: string) => /does not exist|Could not find|schema cache|PGRST20[0-9]|42P01|42883/i.test(msg);

/** رسالة واضحة لما ميزة جديدة محتاجة تحديث قاعدة البيانات، ومعاها الخطأ الحقيقي */
export default function SchemaNotice({ error, what }: { error: string; what: string }) {
  const missing = isMissingSchema(error);
  return (
    <div className="bg-white rounded-3xl border border-amber-200 p-5 sm:p-6 space-y-3">
      <p className="font-black text-gray-900 flex items-center gap-2">
        <DatabaseZap className="w-5 h-5 text-amber-500" /> {missing ? `${what} محتاج تحديث قاعدة البيانات مرة واحدة` : `${what} مش قادر يحمّل`}
      </p>
      {missing && (
        <ol className="list-decimal pr-5 space-y-1 text-sm text-gray-700 leading-relaxed">
          <li>افتح مشروعك في Supabase ← SQL Editor ← New query.</li>
          <li>انسخ محتوى ملف <code dir="ltr" className="px-1 rounded bg-gray-100">supabase/schema.sql</code> كله والصقه.</li>
          <li>دوس Run واستنى «Success». الملف آمن يتشغل أكتر من مرة، ومابيمسحش أي بيانات.</li>
          <li>ارجع هنا واعمل Refresh. لو لسه ظاهر: شغّل السطر ده لوحده <code dir="ltr" className="px-1 rounded bg-gray-100">notify pgrst, &apos;reload schema&apos;;</code></li>
        </ol>
      )}
      <p className="text-[11px] text-gray-500 break-all" dir="ltr">
        {error}
      </p>
    </div>
  );
}
