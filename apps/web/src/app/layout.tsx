import type { Metadata } from 'next';
import { daybookFonts } from './daybook-fonts';
import { defaultPalette, palettes } from '@/lib/appearance';
import { AppProviders } from '@/components/app-providers';
import './globals.css';

export const metadata: Metadata = { title: 'Noteesta', robots: { index: false, follow: false } };

const themeScript = `
{
  const read = key => {
    try { return localStorage.getItem('noteesta-' + key); } catch { return null; }
  };
  const root = document.documentElement.dataset;
  const saved = read('theme');
  const palette = read('palette');
  root.palette = ${JSON.stringify(palettes)}.includes(palette) ? palette : '${defaultPalette}';
  root.theme = saved === 'dark' || (!saved && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  root.readerBackground = read('reader-background') || 'canvas';
}
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={daybookFonts}
      data-palette={defaultPalette}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
