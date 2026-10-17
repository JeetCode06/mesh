import { BadRequestException } from '@nestjs/common';
import { publicFilesBase } from '../upload/upload.service';

/**
 * A club's page is a list of blocks the club arranges and fills in through
 * forms. Some blocks fill themselves (events, achievements, team); the rest
 * hold what the club writes or uploads.
 */
export const BLOCK_TYPES = [
  'about',
  'text',
  'stats',
  'events',
  'achievements',
  'team',
  'gallery',
  'sponsors',
  'links',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export interface PageItem {
  /** gallery: the image; sponsors: the logo. */
  image_url?: string;
  /** gallery: caption; sponsors: name; links: label; stats: label. */
  label?: string;
  /** sponsors and links: where it goes. */
  url?: string;
  /** stats: the number, e.g. "120+". */
  value?: string;
}

export interface PageBlock {
  id: string;
  type: BlockType;
  title?: string;
  hidden?: boolean;
  /** text blocks. */
  body?: string;
  items?: PageItem[];
}

/** What a club's page shows until the club arranges its own. */
export const DEFAULT_PAGE: PageBlock[] = [
  { id: 'about', type: 'about' },
  { id: 'events', type: 'events' },
  { id: 'achievements', type: 'achievements' },
];

const MAX_BLOCKS = 20;
const MAX_ITEMS: Partial<Record<BlockType, number>> = {
  stats: 6,
  gallery: 24,
  sponsors: 30,
  links: 20,
};

/** Checks and tidies a page a club wants to save. */
export function cleanPage(input: unknown): PageBlock[] {
  if (!Array.isArray(input)) throw bad('The page must be a list of blocks.');
  if (input.length > MAX_BLOCKS) throw bad(`Up to ${MAX_BLOCKS} blocks.`);
  const ids = new Set<string>();
  return input.map((raw: unknown, i) => {
    const b = (raw ?? {}) as Record<string, unknown>;
    const type = b.type as BlockType;
    if (!BLOCK_TYPES.includes(type)) throw bad(`Block ${i + 1}: unknown type.`);
    const id = text(b.id, 40) || `b${i + 1}`;
    if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) {
      throw bad(`Block ${i + 1}: needs its own id.`);
    }
    ids.add(id);
    const block: PageBlock = { id, type };
    const title = text(b.title, 80);
    if (title) block.title = title;
    if (b.hidden === true) block.hidden = true;
    if (type === 'text') {
      block.body = text(b.body, 5000);
      if (!block.body && !title) throw bad(`Block ${i + 1}: write something.`);
    }
    const limit = MAX_ITEMS[type];
    if (limit !== undefined) block.items = items(b.items, type, limit, i + 1);
    return block;
  });
}

function items(
  raw: unknown,
  type: BlockType,
  limit: number,
  n: number,
): PageItem[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw bad(`Block ${n}: items must be a list.`);
  if (raw.length > limit) throw bad(`Block ${n}: up to ${limit} items.`);
  return raw.map((r: unknown) => {
    const x = (r ?? {}) as Record<string, unknown>;
    const item: PageItem = {};
    const label = text(x.label, 100);
    if (label) item.label = label;
    if (type === 'stats') {
      item.value = text(x.value, 20);
      if (!item.value || !label)
        throw bad(`Block ${n}: each number needs a label.`);
    }
    if (type === 'gallery' || type === 'sponsors') {
      const image = text(x.image_url, 500);
      if (image) item.image_url = ownImage(image, n);
      if (type === 'gallery' && !item.image_url) {
        throw bad(`Block ${n}: upload each photo.`);
      }
    }
    if (type === 'sponsors' || type === 'links') {
      const url = text(x.url, 500);
      if (url) item.url = https(url, n);
      if (type === 'links' && (!item.url || !label)) {
        throw bad(`Block ${n}: each link needs a name and an address.`);
      }
    }
    if (type === 'sponsors' && !label) {
      throw bad(`Block ${n}: give each sponsor a name.`);
    }
    return item;
  });
}

/** Images on pages are uploaded to Mesh, so they can't track visitors. */
function ownImage(url: string, n: number): string {
  if (!url.startsWith(`${publicFilesBase()}public/`)) {
    throw bad(`Block ${n}: upload images through Mesh.`);
  }
  return url;
}

function https(url: string, n: number): string {
  try {
    if (new URL(url).protocol === 'https:') return url;
  } catch {
    // falls through
  }
  throw bad(`Block ${n}: links must start with https://`);
}

function text(v: unknown, max: number): string {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw bad('Text fields must be text.');
  const t = v.trim();
  if (t.length > max) throw bad(`Keep it under ${max} characters.`);
  return t;
}

const bad = (message: string) => new BadRequestException(message);
