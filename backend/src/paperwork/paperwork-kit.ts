import { BadRequestException } from '@nestjs/common';
import * as Handlebars from 'handlebars';

/**
 * One piece of paperwork an event needs: a permission letter, a venue
 * booking, a security intimation. Kits are lists of these; applying a kit to
 * an event copies the items so later kit edits never change an event.
 */
export interface KitItem {
  title: string;
  /** Who signs it, e.g. "Faculty in-charge", "HOD", "Dean (Students)". */
  signer: string;
  mandatory: boolean;
  /** Due this many days before the event starts. */
  lead_days: number;
  /** Letter body as a Handlebars template; see LETTER_FIELDS. */
  letter?: string;
}

export const KIT_LIMITS = {
  items: 30,
  title: 120,
  signer: 80,
  leadDays: 120,
  letter: 10000,
};

/** Values a letter template can use, shown to people writing templates. */
export const LETTER_FIELDS = [
  'college.name',
  'college.short_name',
  'club.name',
  'event.title',
  'event.description',
  'event.date',
  'event.start_time',
  'event.end_time',
  'event.venue',
  'event.expected_attendance',
  'event.mode',
  'signer',
  'sender.name',
  'sender.email',
  'sender.phone',
  'sender.position',
  'organisers',
  'today',
] as const;

/** Compiles a letter template the way letters are rendered. */
export function compileLetter(template: string) {
  return Handlebars.compile(template, {
    noEscape: true, // plain text going into a PDF, not HTML
    knownHelpersOnly: true, // only the built-ins: if, unless, each, with
    strict: false,
  });
}

/** Checks and normalises a list of kit items from a client or config file. */
export function validateKitItems(raw: unknown): KitItem[] {
  if (!Array.isArray(raw))
    throw new BadRequestException('items must be a list.');
  if (raw.length > KIT_LIMITS.items) {
    throw new BadRequestException(
      `A kit can have at most ${KIT_LIMITS.items} items.`,
    );
  }
  return raw.map((r, i) => {
    const item = (r ?? {}) as Record<string, unknown>;
    const where = `Item ${i + 1}`;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const signer = typeof item.signer === 'string' ? item.signer.trim() : '';
    if (!title || title.length > KIT_LIMITS.title) {
      throw new BadRequestException(
        `${where} needs a title (up to ${KIT_LIMITS.title} characters).`,
      );
    }
    if (!signer || signer.length > KIT_LIMITS.signer) {
      throw new BadRequestException(`${where} needs to say who signs it.`);
    }
    const leadDays = item.lead_days ?? 3;
    if (
      typeof leadDays !== 'number' ||
      !Number.isInteger(leadDays) ||
      leadDays < 0 ||
      leadDays > KIT_LIMITS.leadDays
    ) {
      throw new BadRequestException(
        `${where}: days before the event must be a whole number from 0 to ${KIT_LIMITS.leadDays}.`,
      );
    }
    const out: KitItem = {
      title,
      signer,
      mandatory: item.mandatory !== false,
      lead_days: leadDays,
    };
    if (
      item.letter !== undefined &&
      item.letter !== null &&
      item.letter !== ''
    ) {
      out.letter = validateLetter(item.letter, where);
    }
    return out;
  });
}

/** A letter template must be text that compiles and renders. */
export function validateLetter(raw: unknown, where = 'The letter'): string {
  if (typeof raw !== 'string' || raw.length > KIT_LIMITS.letter) {
    throw new BadRequestException(
      `${where}: the letter must be text of at most ${KIT_LIMITS.letter} characters.`,
    );
  }
  try {
    compileLetter(raw)({});
  } catch (err) {
    const reason =
      err instanceof Error ? err.message.split('\n')[0] : 'invalid template';
    throw new BadRequestException(
      `${where}: the letter template has a mistake (${reason}).`,
    );
  }
  return raw;
}
