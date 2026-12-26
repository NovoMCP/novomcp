import localFont from 'next/font/local';

// The style guide's three families. All are SIL OFL; the licenses are in fonts/.
export const display = localFont({ src: '../fonts/SchibstedGrotesk-Variable.woff2', weight: '400 900', variable: '--ff-display' });
export const text = localFont({ src: '../fonts/Inter-Variable.woff2', weight: '100 900', variable: '--ff-text' });
export const mono = localFont({ src: '../fonts/JetBrainsMono-Variable.woff2', weight: '100 800', variable: '--ff-mono' });
