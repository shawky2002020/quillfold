import { z } from 'zod';

export const masteryLevels = ['Not started', 'Studying', 'Needs revision', 'Understood', 'Mastered'] as const;
export const highlightColors = ['yellow', 'blue', 'green', 'orange', 'pink'] as const;
export const ratingOptions = ['Again', 'Hard', 'Good', 'Easy'] as const;
export const readingModes = ['Notebook', 'Classic', 'Technical', 'Sepia', 'High contrast', 'Dark'] as const;
export const id = () => crypto.randomUUID();

const anchorSchema = z.object({
  quote: z.string().min(1),
  section: z.string(),
  prefix: z.string(),
  suffix: z.string(),
  offset: z.number().int().min(0),
});
const documentSchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  title: z.string().min(1),
  renamed: z.boolean().optional(),
  titleAliases: z.array(z.string()).optional(),
  source: z.string(),
  tags: z.array(z.string()),
  updatedAt: z.number(),
  sample: z.boolean().optional(),
});
const annotationSchema = z.object({
  id: z.string(),
  docId: z.string(),
  anchor: anchorSchema,
  note: z.string(),
  kind: z.enum(['highlight', 'underline', 'note', 'bookmark', 'important', 'confusing']),
  color: z.enum(highlightColors),
  createdAt: z.number(),
});
const cardSchema = z.object({
  id: z.string(),
  docId: z.string(),
  section: z.string(),
  question: z.string().min(1),
  answer: z.string().min(1),
  kind: z.enum(['Q&A', 'Fill in the blank']),
  due: z.number(),
  interval: z.number().min(0),
  ease: z.number().min(1.3),
  reviews: z.number().int().min(0),
  lapses: z.number().int().min(0),
  createdAt: z.number(),
});
const progressSchema = z.object({
  section: z.string(),
  ratio: z.number().min(0).max(1),
  visited: z.array(z.string()),
  mastery: z.record(z.string(), z.enum(masteryLevels)),
  updatedAt: z.number(),
});
export const preferenceSchema = z.object({
  mode: z.enum(readingModes),
  fontSize: z.number().min(14).max(26),
  font: z.enum(['Serif', 'Sans-serif']),
  lineHeight: z.number().min(1.4).max(2.2),
  spacing: z.number().min(8).max(36),
  width: z.number().min(580).max(1100),
  paper: z.enum(['Plain', 'Lined', 'Dotted']),
  handwritten: z.boolean(),
  codeSize: z.number().min(11).max(22),
  density: z.enum(['Compact', 'Comfortable']),
  pageNumbers: z.boolean(),
  handwritingSize: z.number().min(18).max(34),
  sectionMode: z.boolean(),
  goal: z.number().int().min(5).max(480),
  timer: z.number().int().min(1).max(180),
  hiddenTools: z.array(z.string()),
  colorLabels: z.record(z.enum(highlightColors), z.string()),
});
export const defaults: z.infer<typeof preferenceSchema> = {
  mode: 'Notebook',
  fontSize: 16,
  font: 'Sans-serif',
  lineHeight: 1.78,
  spacing: 18,
  width: 920,
  paper: 'Plain',
  handwritten: true,
  codeSize: 13,
  sectionMode: false,
  goal: 25,
  timer: 25,
  density: 'Comfortable',
  pageNumbers: false,
  handwritingSize: 25,
  hiddenTools: [],
  colorLabels: {
    yellow: 'Important',
    blue: 'Technical definition',
    green: 'Mastered',
    orange: 'Needs revision',
    pink: 'Interview question',
  },
};
export const workspaceSchema = z.object({
  version: z.literal(2),
  docs: z.array(documentSchema),
  assets: z.array(z.object({ path: z.string().min(1), type: z.string(), data: z.string() })),
  annotations: z.array(annotationSchema),
  cards: z.array(cardSchema),
  reviewLog: z.array(
    z.object({ cardId: z.string(), docId: z.string(), rating: z.enum(ratingOptions), at: z.number() }),
  ),
  progress: z.record(z.string(), progressSchema),
  sessions: z.array(z.object({ docId: z.string(), seconds: z.number().min(0).max(86400), at: z.number() })),
  prefs: preferenceSchema,
  selected: z.string(),
  searches: z.array(z.string()).max(20),
  scratchpad: z.string(),
  checklist: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean() })),
  collections: z
    .array(z.object({ id: z.string(), name: z.string().min(1), docIds: z.array(z.string()) }))
    .default([]),
  folderNames: z.record(z.string(), z.string().min(1)).default({}),
});

export type Workspace = z.infer<typeof workspaceSchema>;
export type StudyDocument = z.infer<typeof documentSchema>;
export type Annotation = z.infer<typeof annotationSchema>;
export type Anchor = z.infer<typeof anchorSchema>;
export type Card = z.infer<typeof cardSchema>;
export type DocumentProgress = z.infer<typeof progressSchema>;
export type Preferences = z.infer<typeof preferenceSchema>;
export type Rating = (typeof ratingOptions)[number];
export type Asset = Workspace['assets'][number];
export type Collection = Workspace['collections'][number];
export const assetDataUrl = (asset: Asset) =>
  /^[a-z]+\/[a-z0-9.+-]+$/.test(asset.type) && asset.data.startsWith('data:' + asset.type + ';base64,')
    ? asset.data
    : undefined;
export type Update = (
  operation: (workspace: Workspace) => Workspace,
  options?: { track?: false; group?: string; onSave?: () => void },
) => void;

export const emptyProgress: DocumentProgress = { section: '', ratio: 0, visited: [], mastery: {}, updatedAt: 0 };
export const folderPath = (doc: StudyDocument) => doc.path.split('/').slice(0, -1).join('/');
export const basename = (path: string) => path.split('/').at(-1) || path;

export function folderLabel(path: string, names: Workspace['folderNames'], hierarchy = true) {
  const name = (key: string) => (Object.hasOwn(names, key) ? names[key] : basename(key) || 'Unfiled');
  if (!path || !hierarchy) return name(path);
  const parts = path.split('/');
  return parts.map((_, i) => name(parts.slice(0, i + 1).join('/'))).join(' / ');
}

export function normalizePath(value: string, base = '') {
  const parts = value.startsWith('/') ? [] : base.split('/').filter(Boolean);
  for (const part of value.replaceAll('\\', '/').split('/')) {
    if (part === '..') {
      if (!parts.length) return '';
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

export function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function newCard(
  docId: string,
  section: string,
  question: string,
  answer: string,
  kind: Card['kind'],
): Card {
  const now = Date.now();
  return {
    id: id(),
    docId,
    section,
    question,
    answer,
    kind,
    createdAt: now,
    due: now,
    interval: 0,
    ease: 2.5,
    reviews: 0,
    lapses: 0,
  };
}

const day = 86_400_000;
export function rateCard(card: Card, rating: Rating, now = Date.now()): Card {
  let ease = card.ease;
  let interval: number;
  if (rating === 'Again') {
    ease -= 0.2;
    interval = 10 / (24 * 60);
  } else if (rating === 'Hard') {
    ease -= 0.15;
    interval = Math.max(1, Math.round(card.interval * 1.2));
  } else if (rating === 'Good') {
    interval = card.interval < 1 ? 1 : Math.max(card.interval + 1, Math.round(card.interval * ease));
  } else {
    ease += 0.15;
    interval = card.interval < 1 ? 4 : Math.max(card.interval + 1, Math.round(card.interval * ease * 1.3));
  }
  interval = Math.min(interval, 3650);
  return {
    ...card,
    ease: Math.max(1.3, Math.min(3.5, ease)),
    interval,
    due: now + interval * day,
    reviews: card.reviews + 1,
    lapses: card.lapses + Number(rating === 'Again'),
  };
}

export function locateAnchor(text: string, anchor: Anchor): number {
  if (!anchor.quote) return -1;
  let best = -1;
  let bestScore = -Infinity;
  for (let start = text.indexOf(anchor.quote); start !== -1; start = text.indexOf(anchor.quote, start + 1)) {
    const end = start + anchor.quote.length;
    const left = text.slice(Math.max(0, start - anchor.prefix.length), start);
    const right = text.slice(end, end + anchor.suffix.length);
    const score =
      Number(left === anchor.prefix) +
      Number(right === anchor.suffix) -
      Math.min(0.99, Math.abs(start - anchor.offset) / 10000);
    if (score > bestScore) {
      bestScore = score;
      best = start;
    }
  }
  return best;
}

export function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm';
  if (minutes) return minutes + ' min';
  return Math.floor(seconds) + ' sec';
}

export function dateLabel(value: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(value);
}

export function startOfDay(time = Date.now()) {
  return new Date(new Date(time).setHours(0, 0, 0, 0)).getTime();
}
