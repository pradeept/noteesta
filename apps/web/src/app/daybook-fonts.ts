import localFont from 'next/font/local';

const body = localFont({
  variable: '--day-body',
  src: [
    { path: './fonts/dm-sans/dm-sans-latin-400-normal.woff2', weight: '400' },
    { path: './fonts/dm-sans/dm-sans-latin-700-normal.woff2', weight: '700' },
  ],
});
const display = localFont({
  variable: '--day-display',
  src: [
    { path: './fonts/fraunces/fraunces-latin-700-normal.woff2', weight: '700' },
    { path: './fonts/fraunces/fraunces-latin-700-italic.woff2', weight: '700', style: 'italic' },
  ],
});
const hand = localFont({
  variable: '--day-hand',
  src: './fonts/caveat/caveat-latin-700-normal.woff2',
  weight: '700',
});

export const daybookFonts = `${body.variable} ${display.variable} ${hand.variable}`;
