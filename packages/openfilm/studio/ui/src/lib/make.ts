/**
 * Making media with `get`'s models (studio/server/get.mjs): the kinds made (a picture, a clip, a sound, music, a
 * voice-over), what a run is asked (its shape, length, quality, how a clip is made from what it is given), what a model
 * makes as its provider says (ModelSpec), and the receipt a run answers. The canvas's nodes, the library's generation
 * pane and a cover's pictures ask the same way; Studio gives it to plugins (`openfilm/studio`).
 */

/** What a node can make, as `get` names it. */
export const MAKE_KINDS = ['image', 'video', 'sfx', 'music', 'tts'] as const;
export type MakeKind = typeof MAKE_KINDS[number];
/**
 * a picture's shape and quality, a clip's length or a sound's, and whether the pictures wired into a video are its first
 * and last frames
 */
export interface MakeOptions {
  ratio?: string; sec?: number; frames?: boolean; quality?: string; mode?: VideoMode;
  /** a picture's size (1k, 2k, 4k) or a clip's resolution (720p…); a picture with no background; how many are made at once */
  size?: string; transparent?: boolean; count?: number;
  /** a clip's target length in seconds (a model that plans to a length rather than making one exactly) */
  targetSeconds?: number;
  /** a motion-control model: which way the person faces (image or video) */
  orientation?: 'image' | 'video';
  /** a picture made as a GIF (its frames and each one's length) or an SVG; one redrawn from the first picture wired in,
      where a mask (a PNG, clear where it is redrawn) or a markup (changes drawn on a clear PNG) says */
  format?: 'gif' | 'svg'; gifFrames?: number; frameMs?: number; mask?: string; markup?: string;
  /** a voice-over's voice, its id at its service (`openfilm media get tts --voice`) */
  voice?: string;
  /** a track's voice, for a music model that takes its own words: written from the prompt, the song's own lyrics, or none (an instrumental) */
  songWords?: 'auto' | 'lyrics' | 'instrumental';
  /** the song's own lyrics, a line each, when a music node's words are its own */
  lyrics?: string;
  /** the voice a song with its own words is sung in, where its model takes one */
  singer?: 'female' | 'male';
  /** the language a clip is dubbed into (`get dub --lang`), its picture unchanged */
  lang?: 'zh' | 'en';
  /** a clip interpolated to a higher frame rate (`get interpolate --fps`) */
  fps?: number;
  /** a clip's output size `宽x高` (`get enhance/transcode/color/interpolate --resolution`) */
  resolution?: string;
  /** a clip's output codec (`get enhance/transcode/color/interpolate --codec`) */
  codec?: 'H264' | 'H265' | 'AV1';
  /** a clip's highest output bitrate in kbps (`get enhance/transcode/color/interpolate --max-video-bitrate`) */
  maxVideoBitrate?: number;
  /** a transcoded clip with its sound dropped (`get transcode --remove-audio`) */
  removeAudio?: boolean;
  /** a clip's color enhancement strength (`get color --level`) */
  level?: 'Weak' | 'Normal' | 'Strong';
  /** a clip's compression (`get transcode --compress-type`) */
  compress?: 'standard_compress' | 'ultra_compress';
  /** a clip's privacy mask target and effect (`get privacy --target`, `--effect`) */
  target?: 'Face' | 'FacePlate';
  maskEffect?: 'Blur' | 'Mosaic';
  /** the tracks a recording's or a clip's sound is separated into and kept together (`get separate --track`, `--scene`,
      `--container`, `--codec`, `--sample-rate`): one audio file as long as the input */
  tracks?: Array<'vocal' | 'background' | 'sound'>;
  scene?: 'normal' | 'music';
  container?: 'm4a' | 'mp3' | 'flac' | 'ogg';
  audioCodec?: 'aac' | 'mp3' | 'ac3' | 'flac';
  sampleRate?: 32000 | 44100 | 48000;
  /** an image tool's settings (`get image-upscale`, `image-outpaint`): super-resolution's mode and
      multiplier or target sides, outpainting's aspect ratio and size */
  scaleMode?: 'percent' | 'aspect' | 'fixed';
  percent?: number;
  width?: number; height?: number; longSide?: number; shortSide?: number;
  aspectRatio?: string;
  /** a voice cloned from a recording on the canvas (`get clone`): its private voice (`my:<uid>`, once made) and the
      name it was saved under */
  voiceUid?: string; voiceName?: string;
  /** the preview line a cloned or designed voice says when it is made (`get clone --text`, `get design --text`) */
  text?: string;
  /** the voice a designed voice is made from, in words (`get design --prompt`) */
  describe?: string;
  /** the recording a cloned voice is made from, uploaded on its own node (`get clone --src`); a clone node's only */
  sample?: string;
  /** a style and a camera move from the canvas's libraries (canvas-library), and a camera (canvas-camera
      `body|lens|focal|aperture`): their words are said after the preset's */
  style?: string; effect?: string; camera?: string;
}

/** how many a node makes at once */
export const MAKE_COUNTS = [1, 2, 4] as const;
/** a GIF's frames and each frame's length, unless asked otherwise (`openfilm media get image --format gif`) */
export const GIF_FRAMES = 9;
export const GIF_FRAME_MS = 200;

/**
 * How a clip is made from what is wired in: from the words alone; from everything wired in as references (pictures,
 * a clip, a voice: `omni`); from a picture as its first frame; between a first and a last frame; from pictures as
 * references.
 */
export const VIDEO_MODES = ['text', 'omni', 'first', 'firstLast', 'refs'] as const;
export type VideoMode = typeof VIDEO_MODES[number];

/** What one way of making a clip takes (a model's `byMode` entry). */
export interface ModeSpec {
  ratios?: string[]; defaultRatio?: string; ratioRequired?: boolean; seconds?: [number, number]; only?: number[];
  defaultSeconds?: number; sizes?: string[]; defaultResolution?: string; refs?: number; frames?: boolean | 'first' | 'first-required';
  clip?: number; voice?: number; voiceNeedsVisual?: boolean; promptMax?: number; promptRequired?: boolean;
}

/**
 * What a model makes, as its provider says (studio/server/providers/contract.mjs ModelSpec): its shapes, a clip's
 * lengths (a range, or `only` some), the most pictures it is made from, whether a clip starts from a first frame, a
 * picture's qualities (the finest last), and a clip made only from a clip or a recording. Nothing said: the usual.
 */
export interface ModelSpec {
  /** Audio with its voice and length already specified by the workflow. */
  workflowAudio?: boolean;
  /** a clip with no length setting (the model takes it in words): no length picker, no `--duration` */
  untimed?: boolean;
  /** a music model that takes the song's own words (`--lyrics`); without them they are written from the prompt */
  lyrics?: boolean;
  /** a music model that makes a track with no voice (`--instrumental`) */
  instrumental?: boolean;
  /** a music model that takes the voice a song with its own words is sung in (`--singer` female or male) */
  singer?: boolean;
  /** a video model that turns a wired-in clip into a new clip of the same motion (`--video`): the clip is the source, not a reference */
  reconstruct?: boolean;
  /** the ways a video model makes clips, when not every way its capabilities suggest */
  modes?: VideoMode[];
  /** what each way of making a clip takes */
  byMode?: Partial<Record<VideoMode, ModeSpec>>;
  /** the shape picked when none is asked */
  defaultRatio?: string;
  ratioRequired?: boolean;
  defaultSeconds?: number;
  /** any width:height ratio (up to five digits a side) is taken */
  customRatios?: boolean;
  /** a target length in seconds (30 to 2700) asked with `--target-seconds` instead of `--duration` */
  targetSeconds?: [number, number];
  promptMax?: number; promptRequired?: boolean; promptWeighted?: { ascii: number; other: number };
  /** media that must be public web addresses when the run cannot link project files */
  openUrl?: ('image' | 'video' | 'audio')[];
  /** frames and references go together (Kling's omni, WAND-Lite's content array) */
  mixed?: boolean;
  /** the most reference items in all */
  maxItems?: number;
  /** the most reference pictures alongside a reference clip */
  refsWithClip?: number;
  /** an image and a motion clip together: the clip's motion drives the person in the image */
  control?: boolean;
  ratios?: string[]; seconds?: [number, number]; only?: number[]; refs?: number; frames?: boolean | 'first' | 'first-required'; qualities?: string[]; needs?: 'clip' | 'audio';
  /** a clip that takes a recording of whose voice speaks in it, a clip of its own to continue or change */
  voice?: boolean | number; voiceNeedsVisual?: boolean; clip?: boolean | number;
  framedMaxSeconds?: number;
  referenceMaxSeconds?: number;
  /** a picture's sizes (1k, 2k, 4k) or a clip's resolutions (480p…), as it makes them; a picture with no background */
  sizes?: string[]; defaultResolution?: string; transparent?: boolean;
  /** how many a node may make at once (one after another, each a version of its own): the counts the model takes */
  counts?: number[];
  /** a picture's formats beyond PNG (gif, svg); one redrawn where a mask leaves it clear, or where changes are drawn on it */
  formats?: string[]; mask?: boolean; markup?: boolean;
}

/** What a model takes in one way of making a clip: its own spec merged with that way's overrides. */
export function forMode(spec: ModelSpec | undefined, mode?: VideoMode): ModelSpec | undefined {
  if (!spec || !mode) return spec;
  const extra = spec.byMode?.[mode] ?? (mode === 'omni' ? spec.byMode?.refs : undefined);
  return extra ? { ...spec, ...extra } : spec;
}

/** What each kind makes, as the board shows it. */
export const MAKE_MEDIA: Record<MakeKind, 'image' | 'video' | 'audio'> = { image: 'image', video: 'video', sfx: 'audio', music: 'audio', tts: 'audio' };
export const IMAGE_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'] as const;
export const VIDEO_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'] as const;
/** how long what is made may be, in seconds, and how long it is unless asked */
export const MAKE_SECONDS: Partial<Record<MakeKind, { min: number; max: number; default: number }>> = {
  video: { min: 4, max: 30, default: 5 }, sfx: { min: 0.5, max: 22, default: 3 }, music: { min: 3, max: 300, default: 30 },
};

/** The lengths a model makes, in seconds, as a range: its own, else the kind's. */
export function lengthRange(kind: MakeKind, spec?: ModelSpec, mode?: VideoMode): [number, number] | null {
  const usual = MAKE_SECONDS[kind];
  const eff = spec ? forMode(spec, mode) : spec;
  if (!usual || eff?.workflowAudio || eff?.untimed) return null;
  if (eff?.only?.length) return [Math.min(...eff.only), Math.max(...eff.only)];
  const range = eff?.seconds ?? [usual.min, usual.max];
  const max = mode === 'firstLast' ? eff?.framedMaxSeconds
    : mode === 'refs' || mode === 'omni' ? eff?.referenceMaxSeconds : undefined;
  return max ? [range[0], Math.min(range[1], max)] : range;
}

/** How long a node's media is asked to be: what it asks, else the usual, within what its model makes. */
export function lengthOf(kind: MakeKind, asked: number | undefined, spec?: ModelSpec, mode?: VideoMode): number | null {
  const usual = MAKE_SECONDS[kind];
  const range = lengthRange(kind, spec, mode);
  if (!usual || !range) return null;
  const eff = spec ? forMode(spec, mode) : spec;
  const want = asked ?? eff?.defaultSeconds ?? eff?.only?.[0] ?? usual.default;
  if (eff?.only?.length) return eff.only.reduce((best, n) => (Math.abs(n - want) < Math.abs(best - want) ? n : best));
  return Math.min(range[1], Math.max(range[0], want));
}

/** The shape a node's media is asked for: what it asks when its model makes it, else the nearest of the model's. */
/** A clip made from a picture is its shape unless asked otherwise: the nearest the model makes (or the usual ones) to it. */
export function frameRatio(w: number | undefined, h: number | undefined, spec?: ModelSpec): string | undefined {
  if (!w || !h) return undefined;
  return ratioOf(`${w}:${h}`, { ...spec, ratios: spec?.ratios?.length ? spec.ratios : [...VIDEO_RATIOS] });
}

export function ratioOf(asked: string | undefined, spec?: ModelSpec): string {
  const want = asked ?? spec?.defaultRatio ?? '16:9';
  const ratios = spec?.ratios;
  if (!ratios?.length || ratios.includes(want)) return want;
  if (spec?.customRatios) return want;
  const numeric = ratios.filter((x) => /^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(x));
  if (!numeric.length) return ratios[0]!;
  const [w, h] = want.split(':').map(Number);
  const r = (w ?? 16) / (h ?? 9);
  if (!Number.isFinite(r) || !r) return numeric[0]!;
  return numeric.reduce((best, x) => {
    const [a, b] = x.split(':').map(Number);
    const [c, d] = best.split(':').map(Number);
    return Math.abs(Math.log(a! / b!) - Math.log(r)) < Math.abs(Math.log(c! / d!) - Math.log(r)) ? x : best;
  });
}

/** The ways a model makes a clip (VIDEO_MODES), as it takes words, frames or references. */
export function modesFor(spec?: ModelSpec): VideoMode[] {
  if (spec?.needs) return [];
  if (spec?.frames === 'first-required') return ['first'];
  if (spec?.modes?.length) return VIDEO_MODES.filter((m) => spec.modes!.includes(m));
  const frames = spec?.frames !== false;
  const refs = spec?.refs !== 0;
  return VIDEO_MODES.filter((m) => m === 'text'
    || (m === 'first' && frames) || (m === 'firstLast' && frames && spec?.frames !== 'first')
    || (m === 'refs' && refs) || (m === 'omni' && Boolean(spec?.voice || spec?.clip || spec?.reconstruct)));
}

/**
 * How a node's clip is made: the way it names, when its model makes clips so; else (a board from before, `frames`)
 * between frames; else from the pictures wired in as its model takes them (references, or a first frame), else words.
 */
export function modeOf(opts: MakeOptions | undefined, spec: ModelSpec | undefined, pictures: number, hasClip = false, hasSound = false): VideoMode {
  const can = modesFor(spec);
  if (spec?.frames === 'first-required') return 'first';
  if (opts?.mode && can.includes(opts.mode)) {
    /* references asked for with nothing wired in: words alone, where the model makes clips from them (the way picker
       shows a model's references as one way, words alone among them) */
    const nothing = pictures === 0 && !hasClip && !hasSound;
    return nothing && (opts.mode === 'omni' || opts.mode === 'refs') && can.includes('text') ? 'text' : opts.mode;
  }
  if (spec?.control) return can.includes('omni') ? 'omni' : can[0] ?? 'text';
  if ((spec?.clip && hasClip) || (spec?.voice && hasSound && (!spec.voiceNeedsVisual || pictures > 0)) || (spec?.reconstruct && hasClip)) return can.includes('omni') ? 'omni' : can[0] ?? 'omni';
  if (opts?.frames && can.includes('firstLast')) return pictures > 1 ? 'firstLast' : 'first';
  if (!pictures) return can.includes('text') ? 'text' : can[0] ?? 'text';
  return can.includes('refs') ? 'refs' : can.includes('first') ? 'first' : can.includes('text') ? 'text' : can[0] ?? 'text';
}

/**
 * What `openfilm media get` answered (studio/server/get.mjs runGet): the lines a service says while it works ("Taking the
 * background out…"), then the receipt as JSON. The receipt, read past those lines.
 */
export function receiptOf<T>(text: string): T {
  const at = text.search(/^[{[]/m);
  return JSON.parse(at >= 0 ? text.slice(at) : text) as T;
}
