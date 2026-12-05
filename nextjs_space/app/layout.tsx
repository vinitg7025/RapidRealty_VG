import { Inter, Playfair_Display, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { ChunkLoadErrorHandler } from '@/components/chunk-load-error-handler';
import { Providers } from '@/components/providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-display', weight: ['400', '500', '600', '700'] });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const dynamic = 'force-dynamic';

const assetOrigin =
  process.env.NEXT_PUBLIC_ASSET_PREFIX ||
  (process.env.VERCEL_ENV === 'production' ? 'https://app.11estates.com' : '');

export const metadata = {
  title: '11 Estates - Microsite Generator',
  description: 'Create professional real estate microsites instantly',
  metadataBase: new URL(process.env.NEXTAUTH_URL || 'https://www.11estates.com'),
  icons: {
    icon: `${assetOrigin}/favicon.svg`,
    shortcut: `${assetOrigin}/favicon.svg`,
  },
  openGraph: {
    title: '11 Estates - Microsite Generator',
    description: 'Create professional real estate microsites instantly',
    images: [`${assetOrigin}/og-image.png`],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${playfair.variable} ${jetbrainsMono.variable} font-sans`}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <Providers>
            {children}
          </Providers>
          <Toaster />
          <ChunkLoadErrorHandler />
        </ThemeProvider>
      </body>
    </html>
  );
}
