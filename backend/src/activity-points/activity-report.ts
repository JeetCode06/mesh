import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { CollegeProfile } from '../colleges/colleges.service';
import type { User } from '../users/entities/user.entity';
import type { ActivityPointRule } from './entities/activity-point-rule.entity';
import {
  DisputeStatus,
  type PointDispute,
} from './entities/point-dispute.entity';
import type { PointsSummary } from './activity-points.service';

export interface ActivityReportInput {
  config: Pick<
    CollegeProfile,
    'name' | 'programmes' | 'departments' | 'activity_points'
  >;
  student: User;
  summary: PointsSummary;
  claims: PointDispute[];
  rules: Map<string, ActivityPointRule>;
}

const border = { style: BorderStyle.SINGLE, size: 1 };
const borders = { top: border, bottom: border, left: border, right: border };

const cell = (text: string, bold = false) =>
  new TableCell({
    borders,
    children: [
      new Paragraph({ children: [new TextRun({ text, bold, size: 20 })] }),
    ],
  });

const row = (cells: string[], header = false) =>
  new TableRow({
    tableHeader: header,
    children: cells.map((c) => cell(c, header)),
  });

const field = (label: string, value: string) =>
  new Paragraph({
    children: [
      new TextRun({ text: `${label}: `, bold: true }),
      new TextRun({ text: value }),
    ],
  });

const blank = () => new Paragraph({ text: '' });

function claimStatus(claim: PointDispute): string {
  if (claim.status === DisputeStatus.APPROVED) return 'Confirmed by club lead';
  return claim.club_id ? 'Awaiting club lead' : 'Self-declared';
}

/**
 * The record a student prints and takes to their faculty advisor: who they
 * are, every line counted towards their points with how it was confirmed,
 * and totals against the college's minimums. Rejected claims are left out.
 */
export async function buildActivityReport(
  input: ActivityReportInput,
): Promise<Buffer> {
  const { config, student, summary, claims, rules } = input;
  const label = (map: Record<string, string>, code: string | null) =>
    code ? (map[code.toUpperCase()] ?? code) : '-';

  const lines: string[][] = [];
  const attendanceType = config.activity_points?.attendance_rule;
  const attendance = summary.breakdown.find(
    (l) => l.confirmed && l.source === attendanceType,
  );
  if (attendance) {
    lines.push([
      rules.get(attendance.source)?.label ?? 'Event attendance',
      attendance.detail,
      attendance.category,
      '-',
      String(attendance.points),
      'Checked in at the event',
      '-',
    ]);
  }
  for (const claim of claims) {
    if (claim.status === DisputeStatus.REJECTED) continue;
    const rule = rules.get(claim.claimed_activity_type);
    lines.push([
      rule?.label ?? claim.claimed_activity_type,
      claim.activity_details.substring(0, 160),
      claim.category,
      claim.semester ?? '-',
      String(rule?.points ?? 0),
      claimStatus(claim),
      claim.proof_url || '-',
    ]);
  }

  const { confirmed, estimated } = summary;
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text:
              config.activity_points?.report_title ?? 'Activity Points Record',
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
          }),
          new Paragraph({ text: config.name, alignment: AlignmentType.CENTER }),
          blank(),
          field('Name', student.name),
          field('Roll number', student.roll_number ?? '-'),
          field('Programme', label(config.programmes, student.programme)),
          field('Department', label(config.departments, student.department)),
          field('Batch', student.batch_year ? String(student.batch_year) : '-'),
          blank(),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              row(
                [
                  'Activity',
                  'Details',
                  'Category',
                  'Semester',
                  'Points',
                  'How it was confirmed',
                  'Proof',
                ],
                true,
              ),
              ...lines.map((l) => row(l)),
            ],
          }),
          blank(),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              row(['', 'Institute', 'Department', 'Total'], true),
              row([
                'Confirmed',
                String(confirmed.institute),
                String(confirmed.department),
                String(confirmed.total),
              ]),
              row([
                'Including self-declared',
                String(estimated.institute),
                String(estimated.department),
                String(estimated.total),
              ]),
              row([
                'Required',
                String(summary.institute_minimum),
                String(summary.department_minimum),
                String(summary.total_required),
              ]),
            ],
          }),
          blank(),
          new Paragraph({
            children: [
              new TextRun({
                text:
                  'Self-declared lines are for the faculty advisor to verify ' +
                  'against the proof provided.',
                italics: true,
              }),
            ],
          }),
          blank(),
          blank(),
          field('Student signature', '___________________________'),
          blank(),
          field('Faculty advisor signature', '___________________________'),
          blank(),
          field('Date', '___________________________'),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
