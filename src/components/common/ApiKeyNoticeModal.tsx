'use client';

import React from 'react';
import { Lock, Crown, X, Gauge } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';

interface FeatureLockedModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureName?: string;
  /** مفتاح الميزة في جدول features — لتحديد السبب (غير متاحة / وصلت للحد) */
  featureKey?: string;
}

/**
 * تظهر لما المستخدم يحاول يستخدم ميزة مش في باقته أو وصل لحدها.
 * (كانت قبل كده بتطلب من أي مستخدم يحط مفتاح API في المتصفح — ده اتشال لأسباب أمنية)
 */
export default function ApiKeyNoticeModal({ isOpen, onClose, featureName = 'هذه الميزة', featureKey }: FeatureLockedModalProps) {
  if (!isOpen) return null;
  const check = featureKey ? AppStore.checkFeature(featureKey) : null;
  const isLimit = check?.reason === 'limit';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in" onClick={onClose}>
      <div
        className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border-2 border-indigo-200 relative text-center space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onClose} aria-label="إغلاق" className="absolute top-4 left-4 p-1.5 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
          <X className="w-5 h-5" />
        </button>

        <div className="w-16 h-16 mx-auto rounded-3xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
          {isLimit ? <Gauge className="w-8 h-8" /> : <Lock className="w-8 h-8" />}
        </div>

        <div className="space-y-2">
          <h3 className="text-xl font-black text-gray-900">
            {isLimit ? 'وصلت للحد المسموح في باقتك' : 'الميزة غير متاحة في باقتك'}
          </h3>
          <p className="text-sm text-gray-600 leading-relaxed">
            {isLimit ? (
              <>
                استخدمت <strong>{check?.used}</strong> من <strong>{check?.limit}</strong> في ({featureName}). يتجدد الرصيد تلقائياً، أو رقّي باقتك
                للاستخدام بلا حدود.
              </>
            ) : (
              <>
                ميزة <strong className="text-indigo-900">({featureName})</strong> متاحة في الباقات المدفوعة. اختر الباقة المناسبة لك وفعّلها في دقائق.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <a
            href="/pricing"
            className="w-full py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-black text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
          >
            <Crown className="w-4 h-4 text-yellow-300" />
            <span>عرض الباقات والترقية</span>
          </a>
          <button type="button" onClick={onClose} className="text-xs text-gray-500 hover:text-gray-700 font-bold py-2">
            ليس الآن
          </button>
        </div>
      </div>
    </div>
  );
}
