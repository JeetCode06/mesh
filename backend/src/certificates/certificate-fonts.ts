import { existsSync } from 'fs';
import { join } from 'path';

/**
 * Fonts a certificate field can use. The bundled ones live in ./fonts (SIL
 * Open Font License, see the *-OFL.txt beside them); the web designer loads
 * the same files from GET /certificate-fonts so its preview matches the PDF.
 */
export interface CertificateFont {
  key: string;
  label: string;
  /** What it suits, for the picker. */
  description: string;
  /** False when the font has no bold; bold fields use its regular weight. */
  bold: boolean;
  /** Built into PDF readers; nothing to download. */
  builtIn?: { regular: string; bold: string };
}

export const CERTIFICATE_FONTS: CertificateFont[] = [
  {
    key: 'helvetica',
    label: 'Helvetica',
    description: 'Plain sans-serif',
    bold: true,
    builtIn: { regular: 'Helvetica', bold: 'Helvetica-Bold' },
  },
  {
    key: 'times',
    label: 'Times',
    description: 'Plain serif',
    bold: true,
    builtIn: { regular: 'Times-Roman', bold: 'Times-Bold' },
  },
  { key: 'inter', label: 'Inter', description: 'Clean sans-serif', bold: true },
  {
    key: 'montserrat',
    label: 'Montserrat',
    description: 'Geometric sans-serif',
    bold: true,
  },
  { key: 'lora', label: 'Lora', description: 'Readable serif', bold: true },
  {
    key: 'playfair-display',
    label: 'Playfair Display',
    description: 'Elegant display serif',
    bold: true,
  },
  {
    key: 'eb-garamond',
    label: 'EB Garamond',
    description: 'Classic book serif',
    bold: true,
  },
  {
    key: 'cinzel',
    label: 'Cinzel',
    description: 'Formal engraved capitals',
    bold: true,
  },
  {
    key: 'great-vibes',
    label: 'Great Vibes',
    description: 'Flowing script, for names',
    bold: false,
  },
  {
    key: 'dancing-script',
    label: 'Dancing Script',
    description: 'Casual script',
    bold: true,
  },
];

export const DEFAULT_CERTIFICATE_FONT = 'helvetica';
export const CERTIFICATE_FONT_KEYS = CERTIFICATE_FONTS.map((f) => f.key);

const FONTS_DIR = join(__dirname, 'fonts');

/** The bundled file for a font and weight, e.g. "lora-700.ttf". */
export function fontFileName(key: string, bold: boolean): string | null {
  const font = CERTIFICATE_FONTS.find((f) => f.key === key);
  if (!font || font.builtIn) return null;
  return `${key}-${bold && font.bold ? 700 : 400}.ttf`;
}

/** An absolute path to a bundled font file, or null if there is none. */
export function fontFilePath(fileName: string): string | null {
  if (!/^[a-z-]+-(400|700)\.ttf$/.test(fileName)) return null;
  const path = join(FONTS_DIR, fileName);
  return existsSync(path) ? path : null;
}

/**
 * What to hand pdfkit's doc.font(): a built-in font name, or a file path for
 * a bundled one. Unknown fonts fall back to Helvetica.
 */
export function pdfFont(key: string | undefined, bold: boolean): string {
  const font =
    CERTIFICATE_FONTS.find((f) => f.key === key) ??
    CERTIFICATE_FONTS.find((f) => f.key === DEFAULT_CERTIFICATE_FONT)!;
  if (font.builtIn) return bold ? font.builtIn.bold : font.builtIn.regular;
  const file = fontFileName(font.key, bold);
  return (
    (file && fontFilePath(file)) ?? (bold ? 'Helvetica-Bold' : 'Helvetica')
  );
}
