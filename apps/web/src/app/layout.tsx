import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { fa } from '@/messages/fa';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: fa.common.appName, template: `%s | ${fa.common.appName}` },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
