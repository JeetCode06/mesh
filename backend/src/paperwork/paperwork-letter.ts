import { compileLetter } from './paperwork-kit';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');

/** What a letter template can refer to; see LETTER_FIELDS. */
export interface LetterContext {
  college: { name: string; short_name: string };
  club: { name: string };
  event: {
    title: string;
    description: string;
    date: string;
    start_time: string;
    end_time: string;
    venue: string;
    expected_attendance: string;
    mode: string;
  };
  signer: string;
  sender: { name: string; email: string; phone: string; position: string };
  organisers: Array<{
    name: string;
    role: string;
    phone: string;
    email: string;
  }>;
  today: string;
}

interface LetterSource {
  college: { name: string; short_name: string; timezone: string };
  club: { name: string };
  event: {
    title: string;
    description: string | null;
    start_time: Date;
    end_time: Date;
    venue: string | null;
    is_online: boolean;
    capacity: number;
    registered_count: number;
    contacts: Array<{
      name: string;
      role?: string;
      phone?: string;
      email?: string;
    }> | null;
  };
  signer: string;
  sender: {
    name: string;
    email: string;
    phone: string | null;
    position: string | null;
  };
  now?: Date;
}

/** Turns event and club data into the values a template sees, in the college's time zone. */
export function buildLetterContext(src: LetterSource): LetterContext {
  const tz = src.college.timezone;
  const date = (d: Date) =>
    d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: tz,
    });
  const time = (d: Date) =>
    d.toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: tz,
    });
  const e = src.event;
  return {
    college: { name: src.college.name, short_name: src.college.short_name },
    club: { name: src.club.name },
    event: {
      title: e.title,
      description: (e.description ?? '').trim(),
      date: date(e.start_time),
      start_time: time(e.start_time),
      end_time: time(e.end_time),
      venue: e.is_online ? 'online' : (e.venue ?? 'a venue to be confirmed'),
      expected_attendance: String(
        e.capacity > 0
          ? e.capacity
          : Math.max(e.registered_count, 0) || 'a number to be confirmed',
      ),
      mode: e.is_online ? 'online' : 'in person',
    },
    signer: src.signer,
    sender: {
      name: src.sender.name,
      email: src.sender.email,
      phone: src.sender.phone ?? '',
      position: src.sender.position ?? 'Organiser',
    },
    organisers: (e.contacts ?? []).map((c) => ({
      name: c.name,
      role: c.role ?? '',
      phone: c.phone ?? '',
      email: c.email ?? '',
    })),
    today: date(src.now ?? new Date()),
  };
}

/** Fills in a letter template; blank runs of lines left by empty fields are tidied. */
export function renderLetterText(template: string, ctx: LetterContext): string {
  const lines = compileLetter(template)(ctx)
    .split('\n')
    .map((line) => line.trimEnd());
  // Keep at most one blank line in a row.
  const tidy = lines.filter((line, i) => line !== '' || lines[i - 1] !== '');
  return tidy.join('\n').trim();
}

/**
 * A printable A4 letter: the date, the filled-in text, and a box for the
 * signer to sign and date. Mesh never sends it anywhere; people print it.
 */
export function renderLetterPdf(opts: {
  text: string;
  today: string;
  signer: string;
  title: string;
  footer: string;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 64, bottom: 64, left: 72, right: 72 },
      info: { Title: opts.title, Creator: 'Mesh' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width - 144;
    doc.font('Helvetica').fontSize(11).fillColor('#000000');
    doc.text(`Date: ${opts.today}`, { align: 'right', width });
    doc.moveDown(1.5);
    doc.text(opts.text, { width, lineGap: 3, paragraphGap: 2 });

    // Room for the signature; start a new page rather than split the box.
    const boxHeight = 90;
    if (doc.y + boxHeight + 40 > doc.page.height - 64) doc.addPage();
    doc.moveDown(2);
    const top = doc.y;
    doc
      .rect(72, top, width, boxHeight)
      .lineWidth(0.7)
      .strokeColor('#555555')
      .stroke();
    doc
      .fontSize(10)
      .fillColor('#333333')
      .text(`Approved / Recommended by: ${opts.signer}`, 84, top + 12, {
        width: width - 24,
      })
      .text('Signature:', 84, top + 50)
      .text('Date:', 84 + width / 2, top + 50);

    // The footer sits inside the bottom margin; lift it so pdfkit doesn't
    // start a new page for it.
    doc.page.margins.bottom = 0;
    doc
      .fontSize(8)
      .fillColor('#888888')
      .text(opts.footer, 72, doc.page.height - 48, {
        width,
        align: 'center',
        lineBreak: false,
      });
    doc.end();
  });
}
