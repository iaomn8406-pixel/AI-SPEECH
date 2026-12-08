import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import MotionProvider from "@/components/motion/MotionProvider";
import { THEME_BOOT_SCRIPT } from "@/components/theme/ThemeToggle";
import CosmicBackground from "@/components/theme/CosmicBackground";
import VisitTracker from "@/components/analytics/VisitTracker";
import IssueReporter from "@/components/issues/IssueReporter";
import PageGuide from "@/components/guides/PageGuide";
import ContactFab from "@/components/site/ContactFab";
import PromoPopup from "@/components/site/PromoPopup";

export const metadata: Metadata = {
  title: "نُـطْـق | منصة الذكاء الاصطناعي لتأهيل وتطوير مهارات الأطفال",
  description: "المنصة الذكية المتكاملة لمساعدة الأطفال في علاج تأخر الكلام، تصحيح مخارج الحروف، عسر القراءة، وتنمية مهارات التواصل الاجتماعي.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* الوضع الداكن قبل أول رسم للصفحة */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <meta name="theme-color" content="#f8fafc" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-slate-50 text-slate-900 selection:bg-[#12968A] selection:text-white">
        <CosmicBackground />
        <MotionProvider />
        {children}
        {/* بتعتمد على مسار الصفحة: بتتحمل بعد الصفحة من غير ما تأخرها */}
        <Suspense fallback={null}>
          <VisitTracker />
          <IssueReporter />
          <PageGuide />
          <ContactFab />
          <PromoPopup />
        </Suspense>
      </body>
    </html>
  );
}
