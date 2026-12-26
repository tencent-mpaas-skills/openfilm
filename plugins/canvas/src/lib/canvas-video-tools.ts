/**
 * The video tools a model does on a clip (大模型超分增强, 极速高清转码, 视频色彩增强, 视频隐私打码, 视频插帧): their settings
 * as each guide documents them (the canvas asks for them; the service checks them again), the request each asks
 * `openfilm media get` for, and what is wrong with a form. Pure, so `node --test` runs it.
 */
export type VideoToolVerb = 'enhance' | 'transcode' | 'color' | 'privacy' | 'interpolate';

export const VIDEO_TOOL_VERBS: readonly VideoToolVerb[] = ['enhance', 'transcode', 'color', 'privacy', 'interpolate'];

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
  };
}

export type VideoToolIssue = 'resolution' | 'resolutionRange' | 'resolutionMaxShort' | 'resolutionUltraShort' | 'fpsRequired' | 'fps' | 'bitrate';

/**
 * What is wrong with the settings, or null: the guides' own limits — resolution `宽x高` with both sides 128 to 8192
 * (interpolate's short side at most 2160; ultra compression's short side over 480), fps a whole number 1 to 120
 * (required for interpolate), bitrate a whole number 128 to 35000 kbps.
 */
export function videoToolIssue(verb: VideoToolVerb, form: VideoToolForm): VideoToolIssue | null {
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
