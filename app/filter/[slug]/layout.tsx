// The page is a client component; its browser title comes from here.
import { reportMetadata } from '@/lib/reportMetadata';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return reportMetadata('filter', (await params).slug);
}

export default function FilterReportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
