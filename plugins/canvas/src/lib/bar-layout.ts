/**
 * What a card's toolbar shows, by kind: the keys kept on the bar in the person's order, the rest under More. Kept in
 * localStorage (`openfilm.canvas.toolbar`) because it is the person's choice across sessions, and a version
 * (`openfilm.canvas.toolbar.v`) so a changed default is migrated once without touching a layout the person arranged.
 */
export type BarKind = 'image' | 'video' | 'audio';

/** what each bar shows out of the box, in order; the rest are under More */
export const BAR_DEFAULT: Record<BarKind, string[]> = {
  image: ['redraw', 'expand', 'cutout', 'light', 'create', 'edit', 'video', 'agent', 'addToFilm'],
  /* the long tools stay within reach under More: a video's bar is short enough to sit over its node */
  video: ['edit', 'audio', 'erase', 'dub', 'agent'],
  /* a recording's: the rest (cloning its voice) under More */
  audio: ['transcribe', 'separate', 'denoise', 'addToFilm'],
};

export const BAR_KEY = 'openfilm.canvas.toolbar';
const BAR_VERSION_KEY = 'openfilm.canvas.toolbar.v';
/** bumped when a default changes in a way a saved copy of the old one should follow (see migrateBars) */
const BAR_VERSION = 1;
/** the video bar before those tools moved under More */
const BAR_OLD_VIDEO = ['edit', 'extend', 'motion', 'frames', 'trim', 'audio', 'erase', 'dub', 'shots', 'agent', 'addToFilm'];

type Bars = Partial<Record<BarKind, string[]>>;
/** a place bars are kept: localStorage in the page, a Map in a test */
export type BarStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function pageStorage(): BarStorage | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

function parseBars(raw: string | null): Bars {
  if (!raw) return {};
  try {
    const kept = JSON.parse(raw) as unknown;
    if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return {};
    return Object.fromEntries(Object.entries(kept).filter(([, value]) => Array.isArray(value))) as Bars;
  } catch { return {}; }
}

/** the bars as they are kept, read only */
export function readBars(storage: BarStorage | null = pageStorage()): Bars {
  return storage ? parseBars(storage.getItem(BAR_KEY)) : {};
}

/** the tools on a bar, in order: the person's, else the default */
export function barLayout(kind: BarKind, storage: BarStorage | null = pageStorage()): string[] {
  return readBars(storage)[kind] ?? BAR_DEFAULT[kind];
}

/** keep the person's bar (null: back to the default) */
export function keepBar(kind: BarKind, keys: string[] | null, storage: BarStorage | null = pageStorage()): void {
  if (!storage) return;
  const bars = readBars(storage);
  if (keys) bars[kind] = keys; else delete bars[kind];
  try { storage.setItem(BAR_KEY, JSON.stringify(bars)); } catch { /* not kept */ }
}

/** once per version: a saved copy of the old default follows the new one; a layout the person arranged is kept */
export function migrateBars(storage: BarStorage | null = pageStorage()): void {
  if (!storage) return;
  if (storage.getItem(BAR_VERSION_KEY) === String(BAR_VERSION)) return;
  const bars = readBars(storage);
  /* only the unchanged old default: anything else is the person's */
  if (bars.video?.join('\n') === BAR_OLD_VIDEO.join('\n')) {
    delete bars.video;
    try { storage.setItem(BAR_KEY, JSON.stringify(bars)); } catch { /* not kept */ }
  }
  try { storage.setItem(BAR_VERSION_KEY, String(BAR_VERSION)); } catch { /* not kept */ }
}

/* run once when this module loads, before any bar reads it */
migrateBars();
