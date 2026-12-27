/**
 * The tools a model does on a clip or a recording (the 视频工具 大模型超分增强, 极速高清转码, 视频色彩增强, 视频隐私打码, 视频插帧, and the
 * 音频工具 人声背景声分离): their settings as each guide documents them (the canvas asks for them; the service checks
 * them again), the request each asks `openfilm media get` for, and what is wrong with a form. Pure, so `node --test`
 * runs it.
 */
export type VideoToolVerb = 'enhance' | 'transcode' | 'color' | 'privacy' | 'interpolate' | 'separate' | 'denoise';

export const VIDEO_TOOL_VERBS: readonly VideoToolVerb[] = ['enhance', 'transcode', 'color', 'privacy', 'interpolate', 'separate', 'denoise'];

/** The 音频工具: a recording's or a clip's sound worked into one audio file (人声背景声分离 keeps tracks apart, 音频降噪 takes noise out). */
export type AudioToolVerb = 'separate' | 'denoise';
export const AUDIO_TOOL_VERBS: readonly AudioToolVerb[] = ['separate', 'denoise'];
export const isAudioToolVerb = (verb: VideoToolVerb): verb is AudioToolVerb => (AUDIO_TOOL_VERBS as readonly string[]).includes(verb);

/** 人声背景声分离's tracks to keep: a voice, the background sound or accompaniment, the sound effects. */
export type SeparateTrack = 'vocal' | 'background' | 'sound';
export const SEPARATE_TRACKS: readonly SeparateTrack[] = ['vocal', 'background', 'sound'];
/** Its scenes: speech against background sound, or a sung voice against its accompaniment (which keeps one track alone). */
export type SeparateScene = 'normal' | 'music';
/** Its output containers, and the codecs each takes (the guide's default codec first). */
export const SEPARATE_CODECS = { m4a: ['aac', 'mp3', 'ac3'], mp3: ['mp3'], flac: ['flac'], ogg: ['flac'] } as const;
export type SeparateContainer = keyof typeof SEPARATE_CODECS;
export type SeparateCodec = 'aac' | 'mp3' | 'ac3' | 'flac';
/** Its output sample rates; 44100 is the guide's default. */
export const SEPARATE_RATES = [32000, 44100, 48000] as const;
export type SeparateRate = typeof SEPARATE_RATES[number];

/** The combinations of tracks each scene keeps, as the guide lists them. */
export const SEPARATE_COMBOS: Readonly<Record<SeparateScene, readonly string[]>> = {
  normal: ['vocal', 'background', 'sound', 'background+sound', 'vocal+sound'],
  music: ['vocal', 'background'],
};

/** Whether the tracks picked are one the scene keeps (the same tracks, in any order). */
export function separateKeeps(scene: SeparateScene, tracks: readonly SeparateTrack[]): boolean {
  const key = [...new Set(tracks)].sort().join('+');
  return SEPARATE_COMBOS[scene].some((combo) => [...combo.split('+')].sort().join('+') === key);
}

/** Whether a node's preset is one of the video tools (its node opts are the tool's settings). */
export const isVideoToolVerb = (preset: string | undefined): preset is VideoToolVerb => Boolean(preset && (VIDEO_TOOL_VERBS as readonly string[]).includes(preset));

export type VideoCodec = 'H264' | 'H265' | 'AV1';
export const VIDEO_CODECS: readonly VideoCodec[] = ['H264', 'H265', 'AV1'];
export type VideoCompress = 'standard_compress' | 'ultra_compress';
export type VideoLevel = 'Weak' | 'Normal' | 'Strong';
export type VideoTarget = 'Face' | 'FacePlate';
export type VideoEffect = 'Blur' | 'Mosaic';

/** The settings kept on the node (`MakeOptions`) and sent with the request. */
export interface VideoToolOptions {
  /** `宽x高`, e.g. `1920x1080`; left out: the source's size */
  resolution?: string;
  codec?: VideoCodec;
  /** 1 to 120; enhance defaults to 30 without it, transcode and color follow the source, interpolate needs it */
  fps?: number;
  /** kbps, 128 to 35000 */
  maxVideoBitrate?: number;
  compress?: VideoCompress;
  /** transcode only: drop the sound */
  removeAudio?: boolean;
  level?: VideoLevel;
  target?: VideoTarget;
  maskEffect?: VideoEffect;
  /** 人声背景声分离: the tracks kept together in the one audio file (`get separate --track`, more than one as `a+b`) */
  tracks?: SeparateTrack[];
  /** its scene (`get separate --scene`; normal is the guide's default) */
  scene?: SeparateScene;
  /** its audio container (`get separate --container`; m4a is the default) and the codec in it (`--codec`; aac) */
  container?: SeparateContainer;
  audioCodec?: SeparateCodec;
  /** its sample rate (`get separate --sample-rate`; 44100 is the default) */
  sampleRate?: SeparateRate;
}

/** The settings form as the dialog shows it: text fields for the numbers and sizes typed in. */
export interface VideoToolForm {
  resolution: string;
  codec: VideoCodec;
  fps: string;
  maxVideoBitrate: string;
  compress: VideoCompress;
  removeAudio: boolean;
  level: VideoLevel;
  target: VideoTarget;
  effect: VideoEffect;
  tracks: SeparateTrack[];
  scene: SeparateScene;
  container: SeparateContainer;
  audioCodec: SeparateCodec;
  sampleRate: string;
}

/** The guides' defaults: the service's own when a setting is left out; interpolate's fps is required and starts at 60. */
export function initialVideoToolForm(verb: VideoToolVerb): VideoToolForm {
  return {
    resolution: '',
    codec: 'H264',
    fps: verb === 'interpolate' ? '60' : '',
    maxVideoBitrate: '',
    compress: 'standard_compress',
    removeAudio: false,
    level: 'Weak',
    target: 'Face',
    effect: 'Blur',
    tracks: ['vocal'],
    scene: 'normal',
    container: 'm4a',
    audioCodec: 'aac',
    sampleRate: '',
  };
}

export type VideoToolIssue = 'resolution' | 'resolutionRange' | 'resolutionMaxShort' | 'resolutionUltraShort' | 'fpsRequired' | 'fps' | 'bitrate' | 'tracks' | 'audioCodec';

/**
 * What is wrong with the settings, or null: the guides' own limits — resolution `宽x高` with both sides 128 to 8192
 * (interpolate's short side at most 2160; ultra compression's short side over 480), fps a whole number 1 to 120
 * (required for interpolate), bitrate a whole number 128 to 35000 kbps.
 */
export function videoToolIssue(verb: VideoToolVerb, form: VideoToolForm): VideoToolIssue | null {
  if (isAudioToolVerb(verb)) {
    if (verb === 'separate' && (!form.tracks.length || !separateKeeps(form.scene, form.tracks))) return 'tracks';
    if (!(SEPARATE_CODECS[form.container] as readonly string[]).includes(form.audioCodec)) return 'audioCodec';
    return null;
  }
  const text = form.resolution.trim();
  if (text) {
    const match = /^(\d{1,5})\s*[xX]\s*(\d{1,5})$/.exec(text);
    if (!match) return 'resolution';
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (w < 128 || w > 8192 || h < 128 || h > 8192) return 'resolutionRange';
    if (verb === 'interpolate' && Math.min(w, h) > 2160) return 'resolutionMaxShort';
    if (verb === 'transcode' && form.compress === 'ultra_compress' && Math.min(w, h) <= 480) return 'resolutionUltraShort';
  }
  const fps = form.fps.trim();
  if (!fps) {
    if (verb === 'interpolate') return 'fpsRequired';
  } else if (!/^\d+$/.test(fps) || Number(fps) < 1 || Number(fps) > 120) return 'fps';
  const bitrate = form.maxVideoBitrate.trim();
  if (bitrate && (!/^\d+$/.test(bitrate) || Number(bitrate) < 128 || Number(bitrate) > 35000)) return 'bitrate';
  return null;
}

/** The settings the form asks for, kept on the node and sent with its run. */
export function videoToolOptions(verb: VideoToolVerb, form: VideoToolForm): VideoToolOptions {
  if (isAudioToolVerb(verb)) {
    return {
      /* only the separation says which tracks to keep and in which scene */
      ...(verb === 'separate' ? { tracks: [...form.tracks], ...(form.scene !== 'normal' ? { scene: form.scene } : {}) } : {}),
      ...(form.container !== 'm4a' ? { container: form.container } : {}),
      ...(form.audioCodec !== 'aac' ? { audioCodec: form.audioCodec } : {}),
      ...(form.sampleRate.trim() && (SEPARATE_RATES as readonly number[]).includes(Number(form.sampleRate.trim())) ? { sampleRate: Number(form.sampleRate.trim()) as SeparateRate } : {}),
    };
  }
  if (verb === 'privacy') return { target: form.target, maskEffect: form.effect };
  const options: VideoToolOptions = { codec: form.codec };
  const resolution = form.resolution.trim();
  if (resolution) options.resolution = resolution.replace(/\s*[xX]\s*/, 'x');
  if (form.fps.trim()) options.fps = Number(form.fps.trim());
  if (form.maxVideoBitrate.trim()) options.maxVideoBitrate = Number(form.maxVideoBitrate.trim());
  if (verb === 'transcode') {
    options.compress = form.compress;
    if (form.removeAudio) options.removeAudio = true;
  }
  if (verb === 'color') options.level = form.level;
  return options;
}

/** The `openfilm media get <verb>` request for a clip and its settings. */
export function videoToolRequest(verb: VideoToolVerb, src: string, out: string, opts: VideoToolOptions): { verb: VideoToolVerb; args: Record<string, string> } {
  const args: Record<string, string> = { src, out };
  if (isAudioToolVerb(verb)) {
    if (verb === 'separate') {
      if (opts.tracks?.length) args.track = opts.tracks.join('+');
      if (opts.scene) args.scene = opts.scene;
    }
    if (opts.container) args.container = opts.container;
    if (opts.audioCodec) args.codec = opts.audioCodec;
    if (opts.sampleRate !== undefined) args['sample-rate'] = String(opts.sampleRate);
    return { verb, args };
  }
  if (verb !== 'privacy') {
    if (opts.resolution?.trim()) args.resolution = opts.resolution.trim();
    if (opts.codec) args.codec = opts.codec;
    if (opts.fps !== undefined) args.fps = String(opts.fps);
    if (opts.maxVideoBitrate !== undefined) args['max-video-bitrate'] = String(opts.maxVideoBitrate);
  }
  if (verb === 'transcode') {
    if (opts.compress) args['compress-type'] = opts.compress;
    if (opts.removeAudio) args['remove-audio'] = 'true';
  } else if (verb === 'color') {
    if (opts.level) args.level = opts.level;
  } else if (verb === 'privacy') {
    if (opts.target) args.target = opts.target;
    if (opts.maskEffect) args.effect = opts.maskEffect;
  }
  return { verb, args };
}
