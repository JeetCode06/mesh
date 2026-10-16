import sharp from 'sharp';
import {
  CERTIFICATE_FONTS,
  fontFileName,
  fontFilePath,
  pdfFont,
} from './certificate-fonts';
import { generateCertificatePdf } from './certificate-pdf.helper';

describe('certificate fonts', () => {
  it('has a file for every bundled font and weight', () => {
    for (const font of CERTIFICATE_FONTS.filter((f) => !f.builtIn)) {
      for (const bold of [false, true]) {
        const file = fontFileName(font.key, bold)!;
        expect(fontFilePath(file)).not.toBeNull();
      }
    }
  });

  it('uses built-in names for Helvetica and Times, and falls back for unknown fonts', () => {
    expect(pdfFont(undefined, false)).toBe('Helvetica');
    expect(pdfFont('times', true)).toBe('Times-Bold');
    expect(pdfFont('comic-sans', true)).toBe('Helvetica-Bold');
  });

  it('uses the regular weight for bold text in a font without bold', () => {
    expect(fontFileName('great-vibes', true)).toBe('great-vibes-400.ttf');
  });

  it('refuses paths outside the font folder', () => {
    expect(fontFilePath('../../main.js')).toBeNull();
    expect(fontFilePath('lora-700.ttf')).not.toBeNull();
  });

  it('embeds each font in the PDF', async () => {
    const image = await sharp({
      create: { width: 800, height: 560, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    for (const font of CERTIFICATE_FONTS) {
      const pdf = await generateCertificatePdf(
        image,
        800,
        560,
        [
          {
            variable: 'student_name',
            x: 100,
            y: 250,
            fontSize: 32,
            bold: true,
            font: font.key,
          },
        ],
        { student_name: 'Asha Menon' },
      );
      const text = pdf.toString('latin1');
      expect(text.startsWith('%PDF')).toBe(true);
      if (!font.builtIn) {
        // Embedded fonts are named like /BaseFont /ABCDEF+PlayfairDisplay-Bold
        const family = font.label.replace(/ /g, '');
        expect(text).toMatch(new RegExp(`/BaseFont /[A-Z]{6}\\+${family}`));
      }
    }
  });
});
