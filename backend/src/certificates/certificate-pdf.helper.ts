import { CertificateField } from './entities/certificate-template.entity';
import { pdfFont } from './certificate-fonts';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');

// ---------------------------------------------------------------------------
// Variable resolution
// ---------------------------------------------------------------------------

export interface CertificateData {
  studentName: string;
  rollNumber?: string | null;
  eventTitle: string;
  eventDate: Date;
  collegeName?: string | null;
  clubName?: string | null;
  certId: string;
}

export function resolveVariables(
  data: CertificateData,
  fields: CertificateField[],
): Record<string, string> {
  const all: Record<string, string> = {
    student_name: data.studentName ?? '',
    roll_number: data.rollNumber ?? '',
    event_title: data.eventTitle ?? '',
    event_date: new Date(data.eventDate).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    college_name: data.collegeName ?? '',
    club_name: data.clubName ?? '',
    certificate_id: data.certId,
    year: String(new Date(data.eventDate).getFullYear()),
  };

  // Only resolve variables the lead actually placed on the template
  const result: Record<string, string> = {};
  for (const field of fields) {
    result[field.variable] = all[field.variable] ?? '';
  }
  return result;
}

// ---------------------------------------------------------------------------

export function generateCertificatePdf(
  templateImageBuffer: Buffer,
  templateWidth: number,
  templateHeight: number,
  fields: CertificateField[],
  variables: Record<string, string>,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [templateWidth, templateHeight],
      margin: 0,
      info: { Title: 'Certificate of Participation', Creator: 'Mesh' },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.image(templateImageBuffer, 0, 0, {
      width: templateWidth,
      height: templateHeight,
    });

    for (const field of fields) {
      const value = variables[field.variable];
      if (!value) continue;

      const textOptions: PDFKit.Mixins.TextOptions = {
        align: field.align ?? 'left',
        lineBreak: false,
      };

      if (field.width !== undefined) {
        textOptions.width = field.width;
      }

      doc
        .font(pdfFont(field.font, field.bold ?? false))
        .fontSize(field.fontSize)
        .fillColor(field.color ?? '#000000')
        .text(value, field.x, field.y, textOptions);
    }

    doc.end();
  });
}
