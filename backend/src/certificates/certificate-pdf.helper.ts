import { BadRequestException } from '@nestjs/common';
import { validateBeforeFetch } from '../common/utils/validate-url';
import { CertificateField } from './entities/certificate-template.entity';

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
// Image download — SSRF-protected
// ---------------------------------------------------------------------------

/**
 * Downloads the certificate template image from a user-supplied URL.
 *
 * Security: performs a full async DNS resolution check via validateBeforeFetch()
 * before making any outbound request. This prevents SSRF attacks where a
 * malicious club lead supplies a URL that resolves to the AWS EC2 instance
 * metadata endpoint (169.254.169.254) or another internal service.
 *
 * DNS pinning is used: the resolved IP is pinned for the fetch to
 * prevent DNS rebinding attacks where the attacker's DNS changes the answer
 * between validation and fetch.
 *
 * A 10-second AbortSignal timeout is applied to the fetch itself to prevent
 * the BullMQ worker from hanging indefinitely on a slow or unresponsive host.
 *
 * @throws BadRequestException if the URL resolves to a private/reserved IP.
 * @throws Error if the download fails or times out.
 */
export async function downloadImageBuffer(url: string): Promise<Buffer> {
  // Get resolved IP for DNS pinning
  const resolvedIp = await validateBeforeFetch(url);

  const parsed = new URL(url);
  // Use resolved IP in fetch, with original hostname in Host header for HTTPS SNI
  const pinnedUrl = url.replace(parsed.hostname, resolvedIp);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10_000);

  let response: Response;
  try {
    response = await fetch(pinnedUrl, {
      signal: controller.signal,
      headers: {
        // Preserve original hostname for SNI
        Host: parsed.hostname,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Certificate template download timed out after 10 seconds.'
        : `Certificate template download failed: ${String(err)}`;
    throw new BadRequestException(message);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new BadRequestException(
      `Failed to download certificate template: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.some((t) => contentType.startsWith(t))) {
    throw new BadRequestException(
      `Certificate template URL returned unsupported content-type: ${contentType}. Expected image/jpeg, image/png, or image/webp.`,
    );
  }

  return Buffer.from(await response.arrayBuffer());
}

// ---------------------------------------------------------------------------
// PDF generation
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
        .font(field.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(field.fontSize)
        .fillColor(field.color ?? '#000000')
        .text(value, field.x, field.y, textOptions);
    }

    doc.end();
  });
}
