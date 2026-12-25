/**
 * A project made just now: the page that opens it puts its title in rename, the default name (Untitled…) selected, so
 * the person names it at once instead of finding an Untitled project later. Creating it still makes it and opens it.
 *
 * The ask is kept in localStorage, not in a module's state: in the desktop app each project tab is its own
 * WebContentsView (apps/desktop/src/main.mjs makeView), so the tab that made the project is not the one that opens it.
 * All of them are on Studio's origin and share its storage. A time is kept too, so a tab never opens in rename for a
 * project made in an earlier session (the app quit before its tab was shown).
 */
const KEY = 'openfilm.nameOnOpen';
const FRESH_MS = 60_000;

type Ask = { projectId: string; at: number };

/** `projectId` was just made: name it when its page comes to the front. */
export function nameOnOpen(projectId: string): void {
  try { localStorage.setItem(KEY, JSON.stringify({ projectId, at: Date.now() } satisfies Ask)); } catch { /* private window */ }
}

/**
 * Whether the title of `projectId` should open in rename now (the page in front only; a page kept behind takes no
 * focus). True once: the ask is taken off the list.
 */
export function takeNameOnOpen(projectId: string, front: boolean): boolean {
  if (!front) return false;
  let ask: Ask | null = null;
  try {
    const kept = localStorage.getItem(KEY);
    if (kept) ask = JSON.parse(kept) as Ask;
  } catch { /* private window, or something else written there */ }
  if (!ask || ask.projectId !== projectId || !Number.isFinite(ask.at) || Date.now() - ask.at > FRESH_MS) return false;
  try { localStorage.removeItem(KEY); } catch { /* private window */ }
  return true;
}
