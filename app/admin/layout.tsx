import type { Metadata } from 'next';
import '@/app/globals.css';

export const metadata: Metadata = {
  title: '911 Service Admin',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
