import type { ReactNode } from 'react';
import { Providers } from './providers';
import './globals.css';

export const metadata = { title: 'Seat booking' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
