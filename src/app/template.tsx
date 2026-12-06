/** بيتعمل من جديد مع كل صفحة → انتقال ناعم بين الصفحات (opacity بس عشان ميأثرش على النوافذ المنبثقة) */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter flex-1 flex flex-col min-h-full">{children}</div>;
}
