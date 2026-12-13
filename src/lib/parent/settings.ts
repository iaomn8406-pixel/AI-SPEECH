/** إعدادات مرحلة ولي الأمر والأخصائي (key: parent_features) — الأدمن بيغيرها من «ركن البطل» */
export interface ParentFeatures {
  weekly_report: boolean;
  /** يرشّح أخصائي لما يبان قلق في التقرير */
  referral: boolean;
  nudges: boolean;
  /** بعد كام يوم من غير تدريب نفكّر ولي الأمر */
  nudge_days: number;
  caregivers: boolean;
  /** الأخصائي: فحص مخارج الحروف */
  articulation_screen: boolean;
}

export const DEFAULT_PARENT: ParentFeatures = {
  weekly_report: true,
  referral: true,
  nudges: true,
  nudge_days: 2,
  caregivers: true,
  articulation_screen: true,
};

export function normalizeParent(v: unknown): ParentFeatures {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<ParentFeatures>;
  const b = (x: unknown, d: boolean) => (typeof x === 'boolean' ? x : d);
  const n = Number(o.nudge_days);
  return {
    weekly_report: b(o.weekly_report, DEFAULT_PARENT.weekly_report),
    referral: b(o.referral, DEFAULT_PARENT.referral),
    nudges: b(o.nudges, DEFAULT_PARENT.nudges),
    nudge_days: Number.isFinite(n) ? Math.min(14, Math.max(1, Math.round(n))) : DEFAULT_PARENT.nudge_days,
    caregivers: b(o.caregivers, DEFAULT_PARENT.caregivers),
    articulation_screen: b(o.articulation_screen, DEFAULT_PARENT.articulation_screen),
  };
}
