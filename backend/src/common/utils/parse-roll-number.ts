export interface ParsedRollNumber {
  programme: string;
  batchYear: number;
  department: string;
  rollSegment: string;
}

/**
 * Applies a college-configured regex pattern to an email address and extracts
 * cohort fields. The pattern must use named capture groups:
 *   ?<programme>  — single char (B/M/P)
 *   ?<batch_year> — 2-digit year string (e.g. "22" -> stored as 2022)
 *   ?<department> — 2-3 char dept code
 *
 * Returns null if pattern is absent, invalid, or does not match.
 */
export function parseRollNumber(
  email: string,
  pattern: string | null | undefined,
): ParsedRollNumber | null {
  if (!pattern) return null;

  let regex: RegExp;
  try {
    regex = new RegExp(pattern, 'i');
  } catch {
    return null;
  }

  const match = regex.exec(email);
  if (!match?.groups) return null;

  const { programme, batch_year, department } = match.groups;
  if (!programme || !batch_year || !department) return null;

  const yearShort = parseInt(batch_year, 10);
  if (isNaN(yearShort)) return null;

  // 2-digit year -> full year: treat 00-49 as 2000-2049, 50-99 as 1950-1999
  const batchYear = yearShort <= 49 ? 2000 + yearShort : 1900 + yearShort;

  // Extract the matched roll segment from the email (the part between _ and @)
  const localPart = email.split('@')[0] ?? '';
  const underscoreIdx = localPart.lastIndexOf('_');
  const rollSegment =
    underscoreIdx >= 0 ? localPart.slice(underscoreIdx + 1) : localPart;

  return {
    programme: programme.toUpperCase(),
    batchYear,
    department: department.toUpperCase(),
    rollSegment: rollSegment.toUpperCase(),
  };
}
