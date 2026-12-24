/**
 * A clip's subtitles (or a watermark) erased (擦除字幕): the video file a clip plays, its burned-in subtitles found and
 * erased by a model and the frames filled in where they were (`openfilm media get erase`), then played by the clip in
 * place of its file. The erased file is as long as the file it was made from, so the part the clip plays, its place,
 * speed and everything else stay; only its file changes. One edit, one step to undo; the original file stays in the
 * project.
 *
 * Pure: EraseDialog asks for the clip and ProjectView writes the edit.
 */
import type { Clip, Op, TimelineBlock } from '@openfilm/film/page';
import type { ProvidersState } from 'openfilm/studio';

/** A clip whose file can be erased: a video file a clip plays (not a picture held as a clip). */
export function canErase(b: TimelineBlock): boolean {
  return b.kind === 'video' && Boolean(b.clipId && b.loc && b.src) && !/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(b.src ?? '');
}

/** A model that erases, connected now: the service that runs it (`via`), the model's id and name, the service's name. */
export interface EraseWay { via: string; model: string; name: string; service: string; tier: 'lite' | 'premium' | null }

/**
 * The models that erase now, one per model, in the order their services list them (the default first): the person's
 * own key's, else OpenFilm's service's. None: nothing connected here erases.
 */
export function eraseWays(state: Pick<ProvidersState, 'providers'> | null): EraseWay[] {
  if (!state) return [];
  const tierOf = (id: string) => (/premium/i.test(id) ? 'premium' : /lite/i.test(id) ? 'lite' : null);
  const ready = state.providers.filter((p) => p.source && p.verbs.includes('erase') && p.models.erase?.length);
  const own = ready.filter((p) => p.id !== 'openfilm');
  return (own.length ? own : ready).flatMap((p) => p.models.erase!.map((m) => ({ via: p.id, model: m.id, name: m.name, service: p.name, tier: tierOf(m.id) })));
}

/** The most of the file's own name kept in the erased one: get takes a name of at most 120 characters and 240 bytes. */
const OWN_CHARS = 90;
const OWN_BYTES = 200;

/** The start of `name` within both caps, whole characters only (never half of an emoji's pair). */
function shortened(name: string): string {
  let out = '';
  let bytes = 0;
  for (const ch of name) {
    const size = new TextEncoder().encode(ch).length;
    if (out.length + ch.length > OWN_CHARS || bytes + size > OWN_BYTES) break;
    out += ch;
    bytes += size;
  }
  return out;
}

/**
 * A name for the erased file (get's `--out`): the file's own, then a short mark of what was erased with (the file and
 * the model), so another model never takes an earlier one's file and the same asked again is the same file. Only what
 * a name may hold on every system, no dot (an ending), and short enough in characters and in bytes (a name in Chinese
 * takes three bytes a character).
 */
export function eraseName(src: string, way: Pick<EraseWay, 'via' | 'model'>): string {
  const what = [way.via, way.model, src].join('|');
  let h = 2166136261;
  for (let i = 0; i < what.length; i++) h = Math.imul(h ^ what.charCodeAt(i), 16777619);
  const own = shortened(src.replace(/^.*\//, '').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|.\u0000-\u001f\u007f#%]+/g, ' ').replace(/\s+/g, ' ').trim()).trim();
  return `${own || 'clip'} erased ${(h >>> 0).toString(36)}`;
}

/** The erased file in the clip's place: the clip plays it instead of its own, as long and from the same point. */
export function eraseOps(clip: Clip, src: string): Op[] {
  return [{ op: 'props', edits: [{ clip: clip.id, prop: 'src', value: src }] }];
}
