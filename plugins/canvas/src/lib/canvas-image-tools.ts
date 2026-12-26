/**
 * The image tools a model does on a picture (图像修复, 图像超分, AI 扩图, AI 抠图, 图像擦除, 图像美颜): their settings as each
 * guide documents them (the canvas asks for them; the service checks them again), the request each asks
 * `openfilm media get` for, and what is wrong with a form. Pure, so `node --test` runs it.
 */
export type ImageToolVerb = 'image-repair' | 'image-upscale' | 'image-outpaint' | 'image-cutout' | 'image-erase' | 'image-beauty';

export const IMAGE_TOOL_VERBS: readonly ImageToolVerb[] = ['image-repair', 'image-upscale', 'image-outpaint', 'image-cutout', 'image-erase', 'image-beauty'];

/** Whether a node's preset is one of the image tools (its node opts are the tool's settings). */
export const isImageToolVerb = (preset: string | undefined): preset is ImageToolVerb => Boolean(preset && (IMAGE_TOOL_VERBS as readonly string[]).includes(preset));

export type ImageScaleMode = 'percent' | 'aspect' | 'fixed';
export type CutoutVersion = '1.0-lite' | '1.0-flash';
/** AI 扩图's ten target shapes. */
export const OUTPAINT_RATIOS = ['1:1', '3:2', '2:3', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
/** AI 抠图's versions: the basic one, fastest, and the standard one, balanced. */
export const CUTOUT_VERSIONS: readonly CutoutVersion[] = ['1.0-lite', '1.0-flash'];
/** 图像超分's modes: by multiplier (default), fit into a target box, or scale to a fixed size. */
export const SUPER_MODES: readonly ImageScaleMode[] = ['percent', 'aspect', 'fixed'];

/** The settings kept on the node (`MakeOptions`) and sent with the request. */
export interface ImageToolOptions {
  /** 图像超分: its mode; `percent` (default) uses `percent`, `aspect` uses `longSide`/`shortSide`, `fixed` uses `width`/`height` */
  scaleMode?: ImageScaleMode;
  /** 图像超分: multiplier 1 to 10 (decimals allowed) */
  percent?: number;
  /** 图像超分 (fixed) or AI 扩图: 1 to 10240 (upscale) or 128 to 4096 (outpaint) pixels */
  width?: number;
  height?: number;
  /** 图像超分 (aspect): target long side and short side, 1 to 10240 pixels */
  longSide?: number;
  shortSide?: number;
  /** AI 扩图: one of `OUTPAINT_RATIOS` */
  aspectRatio?: string;
  /** AI 抠图: `1.0-lite` or `1.0-flash` */
  version?: CutoutVersion;
  /** 图像擦除 and 图像美颜: what to erase or how to retouch */
  prompt?: string;
}

/** The settings form as the dialog shows it: text fields for the numbers typed in. */
export interface ImageToolForm {
  scaleMode: ImageScaleMode;
  percent: string;
  width: string;
  height: string;
  longSide: string;
  shortSide: string;
  aspectRatio: string;
  version: CutoutVersion;
  prompt: string;
}

/** The guides' defaults: super-resolution starts at 2x, cutout at 1.0-lite (the fastest), nothing else filled in. */
export function initialImageToolForm(verb: ImageToolVerb): ImageToolForm {
  return {
    scaleMode: 'percent',
    percent: verb === 'image-upscale' ? '2' : '',
    width: '',
    height: '',
    longSide: '',
    shortSide: '',
    aspectRatio: '',
    version: '1.0-lite',
    prompt: '',
  };
}

export type ImageToolIssue = 'percent' | 'upscaleSize' | 'aspectRatio' | 'outpaintTarget' | 'outpaintSize' | 'outpaintShort' | 'promptRequired';

/**
 * What is wrong with the settings, or null: 图像超分's multiplier 1 to 10 (decimals allowed) or sizes 1 to 10240 pixels;
 * AI 扩图 needs an aspect ratio or one of width/height (128 to 4096 pixels each, the short side at most 2048 when both
 * are given); 图像擦除 and 图像美颜 need a prompt.
 */
export function imageToolIssue(verb: ImageToolVerb, form: ImageToolForm): ImageToolIssue | null {
  if (verb === 'image-upscale') {
    if (form.scaleMode === 'percent') {
      const percent = form.percent.trim();
      if (percent && (!/^-?\d+(?:\.\d+)?$/.test(percent) || Number(percent) < 1 || Number(percent) > 10)) return 'percent';
    } else {
      const sides = form.scaleMode === 'fixed' ? [form.width, form.height] : [form.longSide, form.shortSide];
      for (const side of sides) {
        const text = side.trim();
        if (text && (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 10240)) return 'upscaleSize';
      }
    }
    return null;
  }
  if (verb === 'image-outpaint') {
    if (form.aspectRatio && !(OUTPAINT_RATIOS as readonly string[]).includes(form.aspectRatio)) return 'aspectRatio';
    const width = form.width.trim();
    const height = form.height.trim();
    const ok = (text: string) => /^\d+$/.test(text) && Number(text) >= 128 && Number(text) <= 4096;
    if ((width && !ok(width)) || (height && !ok(height))) return 'outpaintSize';
    if (width && height && Math.min(Number(width), Number(height)) > 2048) return 'outpaintShort';
    if (!form.aspectRatio && !width && !height) return 'outpaintTarget';
    return null;
  }
  if (verb === 'image-erase' || verb === 'image-beauty') {
    if (!form.prompt.trim()) return 'promptRequired';
  }
  return null;
}

/** The settings the form asks for, kept on the node and sent with its run. */
export function imageToolOptions(verb: ImageToolVerb, form: ImageToolForm): ImageToolOptions {
  if (verb === 'image-repair') return {};
  if (verb === 'image-cutout') return { version: form.version };
  if (verb === 'image-erase' || verb === 'image-beauty') return { prompt: form.prompt.trim() };
  if (verb === 'image-outpaint') {
    const options: ImageToolOptions = {};
    if (form.aspectRatio) options.aspectRatio = form.aspectRatio;
    if (form.width.trim()) options.width = Number(form.width.trim());
    if (form.height.trim()) options.height = Number(form.height.trim());
    return options;
  }
  const options: ImageToolOptions = { scaleMode: form.scaleMode };
  if (form.scaleMode === 'percent') {
    if (form.percent.trim()) options.percent = Number(form.percent.trim());
  } else if (form.scaleMode === 'fixed') {
    if (form.width.trim()) options.width = Number(form.width.trim());
    if (form.height.trim()) options.height = Number(form.height.trim());
  } else {
    if (form.longSide.trim()) options.longSide = Number(form.longSide.trim());
    if (form.shortSide.trim()) options.shortSide = Number(form.shortSide.trim());
  }
  return options;
}

/** The `openfilm media get <verb>` request for a picture and its settings. */
export function imageToolRequest(verb: ImageToolVerb, src: string, out: string, opts: ImageToolOptions): { verb: ImageToolVerb; args: Record<string, string> } {
  const args: Record<string, string> = { src, out };
  if (verb === 'image-upscale') {
    if (opts.scaleMode) args.mode = opts.scaleMode;
    if (opts.percent !== undefined) args.percent = String(opts.percent);
    if (opts.width !== undefined) args.width = String(opts.width);
    if (opts.height !== undefined) args.height = String(opts.height);
    if (opts.longSide !== undefined) args['long-side'] = String(opts.longSide);
    if (opts.shortSide !== undefined) args['short-side'] = String(opts.shortSide);
  } else if (verb === 'image-outpaint') {
    if (opts.aspectRatio) args['aspect-ratio'] = opts.aspectRatio;
    if (opts.width !== undefined) args.width = String(opts.width);
    if (opts.height !== undefined) args.height = String(opts.height);
  } else if (verb === 'image-cutout') {
    if (opts.version) args.version = opts.version;
  } else if (verb === 'image-erase' || verb === 'image-beauty') {
    if (opts.prompt?.trim()) args.prompt = opts.prompt.trim();
  }
  return { verb, args };
}
