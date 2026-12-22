// @ts-check
/**
 * Tencent Cloud TokenHub with the person's own key: WAND-Vega and Hy-Image image generation,
 * WAND-Vega-Video-1.0-Lite and hy-video-v1.5 video generation, WAND-Dubbing-STS-V1 voice changing and WAND-ASR-V1
 * transcription. One API key
 * (Authorization: Bearer), one base URL (https://tokenhub.tencentmaas.com; the intl/.cn sites are the same service in
 * another region). OPENFILM_TOKENHUB_URL points the gateway elsewhere (a proxy, a test server).
 *
 * A picture is a job, or a synchronous call. The four WAND-Vega models are jobs: POST
 * /v1/wand/vega-images/generations with a model, a prompt and optionally reference pictures and a `${宽}x${高}` size
 * answers a `task_id`; GET /v1/wand/vega-images/tasks/<task_id> is asked every few seconds until its status is
 * `completed`, and `data[0].url` is the picture. The guide names four WAND-Vega models, 1K / 2K / 4K resolutions and
 * eight shapes; OpenFilm's `--size` and `--ratio` become the W x H the request takes.
 *
 * The Hy-Image models (the Hy 生图调用指南) answer in one synchronous request. Hy-Image-3.0
 * (`hy-image-v3`, POST /v1/wand/hunyuan-image/v3-generation) takes `prompt` (at most 8192 characters), optional
 * `images[]` (0 to 3 URLs or Base64 data URLs) and a `${宽}x${高}` `size` within 512 to 2048 a side and 1024×1024
 * in all (1K), and answers `data[].url`. Hy-Image-3.5-preview (`hy-image-v3.5-preview`, POST
 * /v1/wand/hunyuan-image/v35-generation) takes `messages` (one user turn: a text element and up to 20 `image_url`
 * elements, each an http(s) URL or `data:image/...;base64,...`) and a `${宽}x${高}` `size` within 256 to 8192 a side
 * and 4096×4096 in all (1K / 2K / 4K), and answers `choices[0].delta.image.url`; a failure may come as an `error`
 * object in a 200 answer.
 *
 * A clip is a job too. WAND-Vega-Video-1.0-Lite (the WAND 生视频调用指南) POSTs /v1/wand/vega-videos/tasks with
 * `content[]` (at least one text element, first_frame / last_frame pictures, or reference_image / reference_video /
 * reference_audio elements), `resolution` (768P / 1080P / 2K / 4K), optional `ratio` (21:9 / 16:9 / 4:3 / 1:1 / 3:4 /
 * 9:16 / adaptive) and `duration` (4 to 15 s, default 5); the answer is HTTP 201 `{ id, status: "queued" }` and
 * GET /v1/wand/vega-videos/tasks/<id> answers `status` and, once succeeded, `content.video_url`. The guide takes media
 * only as web addresses (Base64 inline is not supported yet), so with the person's own key it is made from words alone.
 * hy-video-v1.5 (the Hy 生视频调用指南) POSTs /v1/wand/hunyuan-video/generation with `model`, `prompt` (optional beside
 * a picture), `image` (a Base64 data URL) or `image_url`, fixed `duration: 5`, `resolution: "720p"` and, for
 * text-to-video only, `aspect_ratio` (16:9 / 9:16 / 1:1 / 4:3 / 3:4); the answer is `task_id` and
 * GET /v1/wand/hunyuan-video/tasks/<task_id> answers `status` and, once succeeded, `videos[].url`.
 *
 * Changing a voice is a job (the WAND AI 配音 guide, §2 换声). POST /v1/wand/dubbing/async_generation with
 * `model: "wand-dubbing-sts-v1"`, `input_url` (a public http/https recording, or a video with sound, kept reachable
 * while the job runs; inline Base64 is refused for sts) and `voice_id` (a voice of the account) answers an `id`
 * (`queued`); GET /v1/wand/dubbing/tasks/<id> is asked every few seconds until `status` is `completed`, and
 * `output.result_url` is an MP3 (44.1 kHz, mono, 64 kbps) fetched to `assets/audio/vo/<out>.mp3`; `usage.duration` is
 * the billed seconds (the input's length rounded up). A project file has a public address only when the run can give
 * one (`ctx.link`: OpenFilm's service), so with the person's own key it cannot reach one on this computer.
 *
 * The voices a voice-change job takes are listed by the dubbing voice query. POST
 * /v1/wand/dubbing/resource/voice_query (the WAND AI 配音 guide, §3 查询可用音色; no model, not billed) takes an empty
 * body: the guide says its filters and pages are ignored and every voice is returned. It answers `total_count` and
 * `voices[]` (each `{ voice_id, name, description, audio_url, gender, age, languages, labels?, scenes, category }`).
 * `openfilm media get voice --via tokenhub --for sts` lists them in the shared fields with the voice filters and
 * prompt applied here, as the endpoint takes none.
 *
 * A recording is transcribed by WAND-ASR-V1's synchronous endpoint. POST /v1/wand/asrproxy/sync_transcribe with
 * `model: "wand-asr-v1"` and the speech as Base64 in `data` (at most 30 minutes and 75 MB raw, 100 MB as Base64;
 * `voice_encode_format` says wav / mp3 / ogg when the bytes are one of those, else the server's auto) answers
 * `output.text`, `output.duration_ms`, `output.source` and `output.sentences[]` (`begin_ms`, `end_ms`, `text`). WAND
 * times sentences, not words: each sentence is passed on as one timed token.
 */
import { billedBy, call, clamp, download, failure, landing, list, modelOf, mp3Seconds, mp4Facts, needed, noBalance, notes, number, round, service, serviceUrl, sleep, text } from 'openfilm/service';

/** @typedef {import('openfilm/service').Provider} Provider @typedef {import('openfilm/service').RunContext} RunContext
 * @typedef {import('openfilm/service').ModelSpec} ModelSpec */

const NAME = 'TokenHub';
const BASE = 'https://tokenhub.tencentmaas.com';
/** How often a job still being made is asked about (the guide suggests every 3 to 5 seconds; tests shorten it). */
export const polling = { ms: 3000 };
/** The two video models the guides name: WAND-Vega-Video-1.0-Lite and hy-video-v1.5. */
const WAND_VIDEO_MODEL = 'wand-vega-video-1.0-lite';
const WAND_VIDEO_NAME = 'WAND-Vega-Video-1.0-Lite';
const HY_VIDEO_MODEL = 'hy-video-v1.5';
const HY_VIDEO_NAME = 'hy-video-v1.5';
/** The two Hy-Image models the Hy 生图调用指南 names. */
const HY_IMAGE_V3_MODEL = 'hy-image-v3';
const HY_IMAGE_V3_NAME = 'Hy-Image-3.0';
const HY_IMAGE_V35_MODEL = 'hy-image-v3.5-preview';
const HY_IMAGE_V35_NAME = 'Hy-Image-3.5-preview';

/** @param {string} id @param {string} name @returns {{ id: string, name: string, spec?: ModelSpec }} */
const m = (id, name) => ({ id, name });

/**
 * The models the guides name, the default first. plugin.json says just these (scripts/service-plugins.mjs).
 */
export const MODELS = {
  image: [
    m('wand-vega-image-pro', 'WAND-Vega-Image-1.0-Pro'),
    m('wand-vega-image-1.5-pro', 'WAND-Vega-Image-1.5-Pro'),
    m('wand-vega-image-flash', 'WAND-Vega-Image-1.0-Flash'),
    m('wand-vega-image-lite', 'WAND-Vega-Image-1.0-Lite'),
    m(HY_IMAGE_V3_MODEL, HY_IMAGE_V3_NAME),
    m(HY_IMAGE_V35_MODEL, HY_IMAGE_V35_NAME),
  ],
  video: [
    m(WAND_VIDEO_MODEL, WAND_VIDEO_NAME),
    m(HY_VIDEO_MODEL, HY_VIDEO_NAME),
  ],
  sts: [
    m('wand-dubbing-sts-v1', 'WAND-Dubbing-STS-V1'),
  ],
  asr: [
    m('wand-asr-v1', 'WAND-ASR-V1'),
  ],
};

/** The shapes every WAND-Vega model names. */
const WAND_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'];
/** WAND's 1K / 2K / 4K resolutions: the square side in pixels a `${宽}x${高}` of the asked shape is built near. */
/** @type {Record<string, number>} */
const WAND_TIERS = { '1k': 1024, '2k': 2048, '4k': 4096 };
/** The guide's prompt cap (characters). */
const WAND_PROMPT_MAX = 8192;
/** The guide takes png or jpeg reference pictures of at most 20 MB each, at most 10 of them. */
const WAND_REF_EXT = ['png', 'jpg', 'jpeg'];
/** @type {Record<string, string>} */
const WAND_REF_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const WAND_REF_BYTES = 20 * 1024 * 1024;
const WAND_REFS = 10;

/** Hy-Image-3.0: prompts up to 8192 characters, 0 to 3 reference pictures of at most 10 MB, 1K pictures only. */
const HY_IMAGE_V3_REFS = 3;
const HY_IMAGE_V3_BYTES = 10 * 1024 * 1024;
const HY_IMAGE_V3_PROMPT_MAX = 8192;
/** Hy-Image-3.5-preview: 0 to 20 reference pictures of at most 20 MB, 1K / 2K / 4K via `size`. */
const HY_IMAGE_V35_REFS = 20;
const HY_IMAGE_V35_BYTES = 20 * 1024 * 1024;
/** Each Hy image model's `size` bounds in pixels: the guide's side range and largest area. */
const HY_IMAGE_BOUNDS = /** @type {Record<string, { min: number, max: number, area: number }>} */ ({
  [HY_IMAGE_V3_MODEL]: { min: 512, max: 2048, area: 1024 * 1024 },
  [HY_IMAGE_V35_MODEL]: { min: 256, max: 8192, area: 4096 * 4096 },
});

/** @type {Record<string, ModelSpec>} */
const IMAGE_SPECS = {
  'wand-vega-image-pro': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS },
  'wand-vega-image-1.5-pro': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS },
  'wand-vega-image-flash': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS },
  'wand-vega-image-lite': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS },
  [HY_IMAGE_V3_MODEL]: { ratios: WAND_RATIOS, sizes: ['1k'], refs: HY_IMAGE_V3_REFS },
  [HY_IMAGE_V35_MODEL]: { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: HY_IMAGE_V35_REFS },
};
for (const model of MODELS.image) Object.assign(model, { spec: IMAGE_SPECS[model.id] ?? {} });

/** WAND-Vega-Video-1.0-Lite's shapes, lengths, sizes and suggested reference caps (the WAND 生视频调用指南). */
const WAND_VIDEO_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const WAND_VIDEO_SECONDS = /** @type {[number, number]} */ ([4, 15]);
const WAND_VIDEO_SIZES = ['768p', '1080p', '2K', '4K'];
/** The guide's names for those sizes (`1080p` is `1080P`; `2K` and `4K` are as written). */
const WAND_VIDEO_SIZE_NAMES = /** @type {Record<string, string>} */ ({ '768p': '768P', '1080p': '1080P', '2K': '2K', '4K': '4K' });
const WAND_VIDEO_REFS = 9;
const WAND_VIDEO_CLIPS = 3;
const WAND_VIDEO_RECORDINGS = 3;
const WAND_VIDEO_ITEMS = 12;
/** hy-video-v1.5's shapes (text-to-video only), fixed length and size; pictures are jpg/jpeg/png of at most 10 MB. */
const HY_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4'];
const HY_VIDEO_SECONDS = 5;
const HY_VIDEO_SIZE = '720p';
const HY_VIDEO_EXT = ['jpg', 'jpeg', 'png'];
/** @type {Record<string, string>} */
const HY_VIDEO_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const HY_VIDEO_BYTES = 10 * 1024 * 1024;

/**
 * What one of its video models makes: WAND takes pictures, clips and recordings only as web addresses (Base64 inline
 * is not supported yet), so those are offered only where the run can give one (`canLink`); hy-video-v1.5 takes one
 * picture as its first frame, inline or linked.
 * @param {string} id @param {boolean} [canLink] @returns {ModelSpec | undefined}
 */
export function videoModelSpec(id, canLink = false) {
  if (id === WAND_VIDEO_MODEL) {
    return { ratios: WAND_VIDEO_RATIOS, seconds: WAND_VIDEO_SECONDS, refs: canLink ? WAND_VIDEO_REFS : 0, frames: canLink,
      ...(canLink ? { clip: WAND_VIDEO_CLIPS, voice: WAND_VIDEO_RECORDINGS, voiceNeedsVisual: true } : {}),
      sizes: WAND_VIDEO_SIZES, defaultResolution: '768p' };
  }
  if (id === HY_VIDEO_MODEL) {
    return { ratios: HY_RATIOS, only: [HY_VIDEO_SECONDS], refs: 0, frames: 'first', sizes: [HY_VIDEO_SIZE], defaultResolution: HY_VIDEO_SIZE };
  }
  return undefined;
}
for (const model of MODELS.video) Object.assign(model, { spec: videoModelSpec(model.id) });

/** WAND's synchronous recognition takes up to 30 minutes of speech in one request, at most 75 MB raw and 100 MB as Base64. */
const ASR_DATA_BYTES = 75 * 1024 * 1024;
const ASR_BASE64_BYTES = 100 * 1024 * 1024;

/** @typedef {{ path: string, query: string, kind: 'image' | 'video' | 'sts' | 'asr' }} Route */
/** The guides' addresses: pictures, clips and voice changes are jobs (a submission and a task query); a transcript answers in one request. */
const WAND_IMAGE = /** @type {Route} */ ({ path: '/v1/wand/vega-images/generations', query: '/v1/wand/vega-images/tasks/', kind: 'image' });
/** The Hy-Image models' synchronous endpoints (no task query). */
const HY_IMAGE_V3_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/v3-generation', query: '', kind: 'image' });
const HY_IMAGE_V35_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/v35-generation', query: '', kind: 'image' });
const WAND_VIDEO_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vega-videos/tasks', query: '/v1/wand/vega-videos/tasks/', kind: 'video' });
const HY_VIDEO_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/', kind: 'video' });
/** The voice-change job (the WAND AI 配音 guide, §2 换声): submitted with a public `input_url`, polled by task `id`. */
const WAND_STS = /** @type {Route} */ ({ path: '/v1/wand/dubbing/async_generation', query: '/v1/wand/dubbing/tasks/', kind: 'sts' });
/** The voices a voice-change job takes (the WAND AI 配音 guide, §3 查询可用音色); free, no model, empty body. */
const WAND_DUBBING_VOICE_QUERY_PATH = '/v1/wand/dubbing/resource/voice_query';
/** The voice query's filters the guide names. */
const VOICE_TYPES = ['system', 'clone', 'design'];
const VOICE_AGES = ['child', 'teenager', 'youth', 'middle_aged', 'senior', 'unknown'];
const VOICE_GENDERS = /** @type {Record<string, string>} */ ({ m: 'male', male: 'male', f: 'female', female: 'female', unknown: 'unknown' });
/** The ages the dubbing voice query names, in the words the resource library uses (teenager and youth are young). */
const DUBBING_AGES = /** @type {Record<string, 'young' | 'middle' | 'old'>} */ ({ teenager: 'young', youth: 'young', middle_aged: 'middle', senior: 'old' });
const WAND_ASR = /** @type {Route} */ ({ path: '/v1/wand/asrproxy/sync_transcribe', query: '', kind: 'asr' });

/** The address a TokenHub model answers at. @param {string} model @returns {Route} */
export function routeOf(model) {
  if (MODELS.image.some((entry) => entry.id === model)) {
    if (model === HY_IMAGE_V3_MODEL) return HY_IMAGE_V3_ROUTE;
    if (model === HY_IMAGE_V35_MODEL) return HY_IMAGE_V35_ROUTE;
    return WAND_IMAGE;
  }
  if (MODELS.video.some((entry) => entry.id === model)) return model === HY_VIDEO_MODEL ? HY_VIDEO_ROUTE : WAND_VIDEO_ROUTE;
  if (MODELS.sts.some((entry) => entry.id === model)) return WAND_STS;
  if (MODELS.asr.some((entry) => entry.id === model)) return WAND_ASR;
  throw new Error(`${NAME} has no model ${model}.`);
}

/** What a model's spec says it takes. @param {string} model @returns {ModelSpec} */
const specOf = (model) => MODELS.image.find((entry) => entry.id === model)?.spec
  ?? MODELS.video.find((entry) => entry.id === model)?.spec ?? {};

/** A `${宽}x${高}` of the asked shape near a 1K/2K/4K area, as the guide's size field takes. */
function pixelsOf(/** @type {string} */ ratio, /** @type {number} */ tier = 1024) {
  const [w, h] = ratio.split(':').map(Number);
  const shape = Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? w / h : 1;
  const height = Math.max(8, Math.round(Math.sqrt(tier * tier / shape) / 8) * 8);
  return `${Math.max(8, Math.floor(height * shape / 8) * 8)}x${height}`;
}

/**
 * A reference picture as the guides take it: an address when the run can give one, else `data:<mime>;base64,`. The
 * picture is png or jpeg, at most `maxBytes` (20 MB for WAND-Vega and Hy-Image-3.5-preview, 10 MB for Hy-Image-3.0).
 * @param {string} src @param {RunContext} ctx @param {string} model @param {number} [maxBytes] @returns {Promise<string>}
 */
async function pictureOf(src, ctx, model, maxBytes = WAND_REF_BYTES) {
  const ext = /\.([a-z0-9]+)$/i.exec(src)?.[1]?.toLowerCase() ?? '';
  if (!WAND_REF_EXT.includes(ext)) {
    throw new Error(`--ref: ${NAME}'s ${model} takes png or jpeg reference pictures; ${src} is not one.`);
  }
  const tooBig = () => new Error(`--ref: ${NAME}'s ${model} takes reference pictures of at most ${Math.round(maxBytes / 1048576)} MB; ${src} is larger. Trim it, or use a smaller copy.`);
  if (ctx.link) {
    const size = ctx.inputSize?.(src);
    if (size !== undefined && size > maxBytes) throw tooBig();
    const url = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return url;
  }
  const bytes = await ctx.read(src);
  if (bytes.length > maxBytes) throw tooBig();
  return `data:${WAND_REF_MIME[ext]};base64,${Buffer.from(bytes).toString('base64')}`;
}

/**
 * A `${宽}x${高}` for a Hy-Image request: a tier's area in the asked shape, rounded down to multiples of 8 and held
 * within the model's side and area bounds (Hy-Image-3.0: 512 to 2048 a side, 1024×1024 at most; Hy-Image-3.5-preview:
 * 256 to 8192 a side, 4096×4096 at most).
 * @param {string} ratio @param {number} tier @param {{ min: number, max: number, area: number }} bounds
 * @returns {string}
 */
function hyPixels(ratio, tier, bounds) {
  const [rw, rh] = ratio.split(':').map(Number);
  const shape = Number.isFinite(rw) && Number.isFinite(rh) && rw > 0 && rh > 0 ? rw / rh : 1;
  const area = Math.min(tier * tier, bounds.area);
  const height = Math.sqrt(area / shape);
  const width = height * shape;
  const fit = Math.min(1, bounds.max / Math.max(width, height));
  let w = Math.max(bounds.min, Math.floor((width * fit) / 8) * 8);
  let h = Math.max(bounds.min, Math.floor((height * fit) / 8) * 8);
  while (w * h > bounds.area) {
    if (w >= h) w -= 8;
    else h -= 8;
  }
  return `${w}x${h}`;
}

/**
 * The size field and notes for a Hy-Image model from `--size` (a tier: 1k, 2k, 4k) and `--ratio` (a shape it makes).
 * Nothing asked of either: no size field, so the model chooses. A tier the model does not make is clamped to its own
 * with a note; a shape without a tier is 1K.
 * @param {string} model @param {Record<string, unknown>} args @param {ModelSpec} spec @returns {{ size: string, said: string[] }}
 */
function hyImageSize(model, args, spec) {
  const said = [];
  const sizes = spec.sizes ?? [];
  const asked = text(args.size).toLowerCase();
  const ratio = text(args.ratio);
  const shape = spec.ratios?.includes(ratio) ? ratio : '';
  let tier = '';
  if (asked) {
    tier = sizes.includes(asked) ? asked : sizes[0] ?? '';
    if (tier !== asked) said.push(`${model} makes ${sizes.map((z) => z.toUpperCase()).join(', ')} pictures only: ${tier}`);
  }
  const bounds = HY_IMAGE_BOUNDS[model];
  const areaOf = (/** @type {string} */ name) => WAND_TIERS[name];
  const size = shape && tier ? hyPixels(shape, areaOf(tier), bounds)
    : shape ? hyPixels(shape, 1024, bounds)
      : tier ? hyPixels('1:1', areaOf(tier), bounds) : '';
  return { size, said };
}

/**
 * The reference pictures, `size` and notes a Hy-Image request carries: up to the model's `spec.refs` references (as
 * URLs or data URLs of at most `maxBytes` each), and the size the asked tier and shape make.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx @param {number} maxBytes
 * @returns {Promise<{ pictures: string[], size: string, said: string[] }>}
 */
async function hyImagePictures(model, args, ctx, maxBytes) {
  const spec = specOf(model);
  const said = [];
  const all = list(args.ref);
  const most = spec.refs ?? 0;
  const refs = all.slice(0, most);
  if (all.length > refs.length) said.push(`${model} takes ${most} reference pictures: ${all.length - refs.length} were left out.`);
  const { size, said: aboutSize } = hyImageSize(model, args, spec);
  said.push(...aboutSize);
  const pictures = refs.length ? await Promise.all(refs.map((src) => pictureOf(src, ctx, model, maxBytes))) : [];
  return { pictures, size, said };
}

/**
 * One Hy-Image-3.0 request (the Hy 生图调用指南): `prompt` (at most 8192 characters), optional `images[]` (0 to 3
 * references as URLs or Base64 data URLs) and optional `${宽}x${高}` `size` within 512 to 2048 a side and 1024×1024
 * in all.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function hyImageV3Body(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > HY_IMAGE_V3_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${HY_IMAGE_V3_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const { pictures, size, said } = await hyImagePictures(model, args, ctx, HY_IMAGE_V3_BYTES);
  return { body: { model, prompt, ...(pictures.length ? { images: pictures } : {}), ...(size ? { size } : {}) }, prompt, said };
}

/**
 * One Hy-Image-3.5-preview request (the Hy 生图调用指南): one user turn of `messages` (`content[]`: the prompt as a
 * text element and up to 20 references as `image_url` elements, each an http(s) URL or a `data:` URL) and optional
 * `${宽}x${高}` `size` within 256 to 8192 a side and 4096×4096 in all.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function hyImageV35Body(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  const { pictures, size, said } = await hyImagePictures(model, args, ctx, HY_IMAGE_V35_BYTES);
  const content = [{ type: 'text', text: prompt }, ...pictures.map((url) => ({ type: 'image_url', image_url: { url } }))];
  return { body: { model, messages: [{ role: 'user', content }], ...(size ? { size } : {}) }, prompt, said };
}

/** The address of the picture Hy-Image-3.0 made. @param {any} answer @returns {string} */
const hyImageV3Url = (answer) => text(answer?.data?.[0]?.url);
/** The address of the picture Hy-Image-3.5-preview made. @param {any} answer @returns {string} */
const hyImageV35Url = (answer) => text(answer?.choices?.[0]?.delta?.image?.url);

/**
 * Land a made picture under `assets/image/<out>.png` as the WAND-Vega job and the Hy-Image calls do.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx @param {string} url
 * @param {string} prompt @param {string[]} [said]
 */
async function landImage(model, args, ctx, url, prompt, said = []) {
  if (!url) throw new Error(`${NAME} answered without the image it was asked to make.`);
  const path = landing('image', args.out, 'png');
  const files = ctx.handOff ? [{ path, url, type: 'image/png' }]
    : [{ path, bytes: new Uint8Array((await download(NAME, url, ctx)).bytes) }];
  return {
    files,
    index: [{ src: path, kind: 'image', from: { mode: 'generate', prompt, provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, ...notes(said) },
    cost: billedBy(NAME),
  };
}

/**
 * A Hy-Image picture: one synchronous request (no task to poll), its error envelope read as a refusal, and the
 * picture fetched from the URL it answered.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeHyImage(model, args, ctx) {
  const request = model === HY_IMAGE_V35_MODEL ? await hyImageV35Body(model, args, ctx) : await hyImageV3Body(model, args, ctx);
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${routeOf(model).path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify(request.body),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const refusal = refused && typeof refused === 'object' ? gatewayRefusal(refused, 'could not make it') : null;
    if (refusal) { await response.body?.cancel(); throw refusal; }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the image it was asked to make.`);
  const refused = gatewayRefusal(answer, 'could not make it');
  if (refused) throw refused;
  const url = model === HY_IMAGE_V35_MODEL ? hyImageV35Url(answer) : hyImageV3Url(answer);
  return await landImage(model, args, ctx, url, request.prompt, request.said);
}

/**
 * One picture's request as the guide names it: model, prompt, optional `input[].content[].image_url` references and
 * optional `${宽}x${高}` size. `--size` picks the tier (1K / 2K / 4K) and `--ratio` the shape.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<Record<string, unknown>>}
 */
async function imageBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > WAND_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${WAND_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const spec = specOf(model);
  const all = list(args.ref);
  const refs = all.slice(0, spec.refs ?? 0);
  if (refs.length !== all.length) ctx.say(`${model} takes ${spec.refs ?? 0} reference pictures: ${all.length - refs.length} were left out.`);
  const asked = text(args.size);
  const exact = /^\d+x\d+$/i.test(asked) ? asked.toLowerCase() : '';
  const tier = WAND_TIERS[asked.toLowerCase()] ?? 0;
  const ratio = text(args.ratio);
  const shape = spec.ratios?.includes(ratio) ? ratio : '';
  const size = exact ? exact
    : shape && tier ? pixelsOf(shape, tier)
      : shape ? pixelsOf(shape)
        : tier ? pixelsOf('1:1', tier) : '';
  const made = refs.length ? await Promise.all(refs.map((src) => pictureOf(src, ctx, model))) : [];
  return { model, prompt, ...(made.length ? { input: [{ content: made.map((image_url) => ({ type: 'input_image', image_url })) }] } : {}),
    ...(size ? { size } : {}) };
}

/** Height in lines of each of OpenFilm's `--resolution` names, to find the nearest a model makes. */
const LINES = /** @type {Record<string, number>} */ ({ '360p': 360, '480p': 480, '720p': 720, '768p': 768, '1080p': 1080, '2K': 1440, '4K': 2160 });

/** The size a model makes nearest the one asked (the larger on a tie), or its own when none is asked or it makes it.
 * @param {ModelSpec} spec @param {string} asked @returns {string} */
function sizeOf(spec, asked) {
  const own = spec.defaultResolution ?? '768p';
  const sizes = spec.sizes ?? [own];
  if (!asked) return own;
  if (sizes.includes(asked)) return asked;
  const want = LINES[asked] ?? LINES[own] ?? 720;
  return sizes.reduce((best, s) => (Math.abs(LINES[s] - want) < Math.abs(LINES[best] - want)
    || (Math.abs(LINES[s] - want) === Math.abs(LINES[best] - want) && LINES[s] > LINES[best]) ? s : best));
}

/** The nearest of a model's shapes to the one asked, by its width / height.
 * @param {string[]} ratios @param {string} asked @returns {string} */
function nearestRatio(ratios, asked) {
  const [w, h] = asked.split(':').map(Number);
  const want = w / h;
  if (!Number.isFinite(want) || !want) return ratios[0];
  return ratios.reduce((best, x) => {
    const [a, b] = x.split(':').map(Number);
    const [c, d] = best.split(':').map(Number);
    return Math.abs(Math.log(a / b) - Math.log(want)) < Math.abs(Math.log(c / d) - Math.log(want)) ? x : best;
  });
}

/** The extension a project file's name ends in, lowercased. @param {string} src */
const extOfName = (src) => /\.([a-z0-9]+)$/i.exec(src)?.[1]?.toLowerCase() ?? '';

/**
 * A picture, clip or recording as WAND-Vega-Video-1.0-Lite takes it: a public web address. The guide does not take
 * Base64 inline yet, and a project file has an address only when the run can give one (`ctx.link`: OpenFilm's service).
 * @param {string} src @param {string} flag @param {RunContext} ctx @returns {Promise<string>}
 */
async function wandUrl(src, flag, ctx) {
  if (!ctx.link) {
    throw new Error(`--${flag}: ${WAND_VIDEO_NAME} reads pictures, clips and recordings from web addresses (Base64 inline is not supported yet), so with your own TokenHub key it cannot reach ${src} on this computer: OpenFilm gives a file a web address only for runs on its own service. Use words alone, or run it on OpenFilm's service with credits.`);
  }
  const url = text(await ctx.link(src));
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
  return url;
}

/** The slug a video job's answer carries: WAND's `id`, hy-video's `task_id`. @param {any} answer @returns {string} */
const videoTaskId = (answer) => text(answer?.id) || text(answer?.task_id);
/** The ids a video job can be reconciled with: its task id and the request's. @param {any} answer @param {string} id @returns {string} */
const videoIds = (answer, id) => [...new Set([videoTaskId(answer), id, text(answer?.request_id)].filter(Boolean))].join(', ');
/** Why a video job failed. @param {any} answer @returns {string} */
function videoFailure(answer) {
  const error = answer?.error;
  return typeof error === 'string' ? error
    : text(error?.message) || text(error?.message_zh) || text(error?.code) || text(error?.type) || text(answer?.message);
}
/**
 * The refusal or failure in a video answer, or null. The Hy guide's `1101` and `1102` are the account's balance.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function videoRefusal(answer, what) {
  const status = text(answer?.status);
  const error = answer?.error;
  if (!error && !/^(failed|cancelled|canceled|expired|incomplete)$/i.test(status)) return null;
  if (/^(1101|1102)$/.test(text(error?.code)) || /account in arrears|resource pack depleted/i.test(videoFailure(answer))) return noBalance(NAME);
  const why = videoFailure(answer) || status || 'error';
  const ids = videoIds(answer, '');
  return Object.assign(new Error(`${NAME} ${what}: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
}

/**
 * Submit a video job, then wait for its task to finish. The job is kept with the run as it is taken (`checkpoint`), so
 * a run started again (`resume`) waits for it instead of submitting it again.
 * @param {RunContext} ctx @param {Route} route @param {Record<string, unknown>} body @returns {Promise<{ answer: any, id: string }>}
 */
async function askVideo(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  /** @type {any} */
  let answer;
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) {
    id = resumed;
  } else {
    const response = await call(NAME, `${base}${route.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 422, 429] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? videoRefusal(refused, 'could not make it') : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the request: no task id was answered.`);
    id = videoTaskId(answer);
    if (!id) {
      const refused = videoRefusal(answer, 'did not take the request');
      if (refused) throw refused;
      const ids = videoIds(answer, '');
      throw new Error(`${NAME} did not take the request: ${videoFailure(answer) || 'no task id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  for (let tries = 0; ; tries++) {
    if (!answer) {
      const got = await call(NAME, `${base}${route.query}${encodeURIComponent(id)}`, { headers }, ctx);
      answer = /** @type {any} */ (await got.json().catch(() => null));
      if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    }
    const status = text(answer?.status);
    if (/^succeeded$/i.test(status)) return { answer, id };
    if (/^(failed|cancelled|canceled|expired|incomplete)$/i.test(status)) {
      const refusal = videoRefusal(answer, 'could not make it');
      if (refusal) throw refusal;
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
    answer = null;
  }
}

/**
 * One WAND-Vega-Video-1.0-Lite request as the guide names it: `content[]` (a text element, first/last frames, or
 * reference pictures, clips and recordings as web addresses), the resolution, the duration and optionally the ratio.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, seconds: number, resolution: string, first: string,
 *   last: string, refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function wandVideoRequest(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (text(args.audio)) {
    throw new Error(`--audio: ${WAND_VIDEO_NAME} takes no recording for lips to follow: write the words in the prompt in quotes, or give a reference recording with --voice. A clip whose lips follow a recording is fal's.`);
  }
  const spec = specOf(model);
  const said = [];
  const clips = list(args.video);
  const voices = list(args.voice);
  if (clips.length > WAND_VIDEO_CLIPS) throw new Error(`--video: ${WAND_VIDEO_NAME} accepts up to ${WAND_VIDEO_CLIPS} reference clips.`);
  if (voices.length > WAND_VIDEO_RECORDINGS) throw new Error(`--voice: ${WAND_VIDEO_NAME} accepts up to ${WAND_VIDEO_RECORDINGS} reference recordings.`);
  let refs = list(args['input-reference']);
  let first = text(args['first-frame']);
  let last = text(args['last-frame']);
  if (last && !first) throw new Error('--last-frame needs --first-frame.');
  /* frames, or references: the guide's three forms do not mix them. With a clip or a recording the first picture is a
     reference picture; reference pictures beside frames are left out, the frames used. */
  if ((clips.length || voices.length) && (first || last)) {
    if (first) refs = [first, ...refs];
    said.push(`--first-frame: with ${voices.length ? '--voice' : 'a reference clip'} it was given as a reference picture${last ? ', and --last-frame was left out' : ''}`);
    first = '';
    last = '';
  } else if ((first || last) && refs.length) {
    said.push('reference pictures go with a clip made from the prompt: the frames were used');
    refs = [];
  }
  if (refs.length > WAND_VIDEO_REFS) {
    said.push(`${WAND_VIDEO_NAME} takes ${WAND_VIDEO_REFS} reference pictures: ${refs.length - WAND_VIDEO_REFS} were left out.`);
    refs = refs.slice(0, WAND_VIDEO_REFS);
  }
  if (voices.length && !refs.length && !clips.length && !first) {
    throw new Error(`--voice: ${WAND_VIDEO_NAME} needs a reference picture or clip alongside the recording.`);
  }
  const items = refs.length + clips.length + voices.length;
  if (items > WAND_VIDEO_ITEMS) {
    throw new Error(`${WAND_VIDEO_NAME} takes at most ${WAND_VIDEO_ITEMS} reference items in all (${WAND_VIDEO_REFS} pictures, ${WAND_VIDEO_CLIPS} clips, ${WAND_VIDEO_RECORDINGS} recordings): ${items} were given.`);
  }
  const asked = number(args.duration) ?? 5;
  const seconds = clamp(Math.round(asked), ...WAND_VIDEO_SECONDS);
  if (seconds !== asked) said.push(`${WAND_VIDEO_NAME} makes ${WAND_VIDEO_SECONDS[0]} to ${WAND_VIDEO_SECONDS[1]} second clips: ${seconds} s`);
  const askedSize = text(args.resolution);
  const resolution = sizeOf(spec, askedSize);
  if (askedSize && resolution !== askedSize) said.push(`${WAND_VIDEO_NAME} makes ${WAND_VIDEO_SIZES.join(', ')}: ${resolution}`);
  const askedRatio = text(args['aspect-ratio']);
  let ratio = '';
  if (askedRatio && askedRatio !== 'adaptive') {
    ratio = WAND_VIDEO_RATIOS.includes(askedRatio) ? askedRatio : nearestRatio(WAND_VIDEO_RATIOS, askedRatio);
    if (ratio !== askedRatio) said.push(`${WAND_VIDEO_NAME} makes ${WAND_VIDEO_RATIOS.join(', ')} clips: ${ratio}`);
  }
  /** @type {Array<Record<string, unknown>>} */
  const content = [{ type: 'text', text: prompt }];
  if (first) content.push({ type: 'image_url', image_url: { url: await wandUrl(first, 'first-frame', ctx) }, role: 'first_frame' });
  if (last) content.push({ type: 'image_url', image_url: { url: await wandUrl(last, 'last-frame', ctx) }, role: 'last_frame' });
  for (const src of refs) content.push({ type: 'image_url', image_url: { url: await wandUrl(src, 'input-reference', ctx) }, role: 'reference_image' });
  for (const src of clips) content.push({ type: 'video_url', video_url: { url: await wandUrl(src, 'video', ctx) }, role: 'reference_video' });
  for (const src of voices) content.push({ type: 'audio_url', audio_url: { url: await wandUrl(src, 'voice', ctx) }, role: 'reference_audio' });
  const body = { model, content, resolution: WAND_VIDEO_SIZE_NAMES[resolution] ?? resolution, duration: seconds, ...(ratio ? { ratio } : {}) };
  return { body, prompt, seconds, resolution, first, last, refs, clips, voices, said };
}

/**
 * One hy-video-v1.5 request as the guide names it: text-to-video from the prompt with its aspect ratio, or
 * image-to-video from one picture (`image` as a Base64 data URL or `image_url`), fixed at 5 s and 720p.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, seconds: number, resolution: string, first: string,
 *   last: string, refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function hyVideoRequest(model, args, ctx) {
  const said = [];
  if (list(args['input-reference']).length) {
    throw new Error(`--input-reference: ${HY_VIDEO_NAME} starts from one picture given with --first-frame; it takes no reference pictures.`);
  }
  if (list(args.video).length) throw new Error(`--video: ${HY_VIDEO_NAME} makes a clip from words or one picture, not from a clip.`);
  if (list(args.voice).length) throw new Error(`--voice: ${HY_VIDEO_NAME} takes no recording.`);
  if (text(args.audio)) {
    throw new Error(`--audio: ${HY_VIDEO_NAME} takes no recording for lips to follow: write the words in the prompt in quotes, or use a service that makes a clip whose lips follow a recording.`);
  }
  const first = text(args['first-frame']);
  if (text(args['last-frame'])) throw new Error(`--last-frame: ${HY_VIDEO_NAME} takes one picture as its first frame: there is no last frame.`);
  const prompt = text(args.prompt);
  if (!prompt && !first) needed(args, 'prompt');
  const asked = number(args.duration) ?? HY_VIDEO_SECONDS;
  if (asked !== HY_VIDEO_SECONDS) said.push(`${HY_VIDEO_NAME} makes ${HY_VIDEO_SECONDS} second clips: ${HY_VIDEO_SECONDS} s`);
  const askedSize = text(args.resolution);
  if (askedSize && askedSize.toLowerCase() !== HY_VIDEO_SIZE) said.push(`${HY_VIDEO_NAME} makes ${HY_VIDEO_SIZE} only: ${HY_VIDEO_SIZE}`);
  const askedRatio = text(args['aspect-ratio']);
  let aspect = '';
  if (first) {
    if (askedRatio && askedRatio !== 'adaptive') said.push(`--aspect-ratio: ${HY_VIDEO_NAME} keeps the shape of the first frame: it was left out`);
  } else if (askedRatio && askedRatio !== 'adaptive') {
    aspect = HY_RATIOS.includes(askedRatio) ? askedRatio : nearestRatio(HY_RATIOS, askedRatio);
    if (aspect !== askedRatio) said.push(`${HY_VIDEO_NAME} makes ${HY_RATIOS.join(', ')} clips: ${aspect}`);
  }
  /** @type {Record<string, string>} */
  let picture = {};
  if (first) {
    const ext = extOfName(first);
    if (!HY_VIDEO_EXT.includes(ext)) throw new Error(`--first-frame: ${HY_VIDEO_NAME} takes jpg, jpeg or png pictures; ${first} is not one.`);
    if (ctx.link) {
      const size = ctx.inputSize?.(first);
      if (size !== undefined && size > HY_VIDEO_BYTES) {
        throw new Error(`--first-frame: ${HY_VIDEO_NAME} takes pictures of at most 10 MB; ${first} is larger. Trim it, or use a smaller copy.`);
      }
      const url = text(await ctx.link(first));
      if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${first}: the run gave none.`);
      picture = { image_url: url };
    } else {
      const bytes = await ctx.read(first);
      if (bytes.length > HY_VIDEO_BYTES) {
        throw new Error(`--first-frame: ${HY_VIDEO_NAME} takes pictures of at most 10 MB; ${first} is larger. Trim it, or use a smaller copy.`);
      }
      picture = { image: `data:${HY_VIDEO_MIME[ext]};base64,${Buffer.from(bytes).toString('base64')}` };
    }
  }
  const body = { model, ...(prompt ? { prompt } : {}), ...picture, duration: HY_VIDEO_SECONDS, resolution: HY_VIDEO_SIZE, ...(aspect ? { aspect_ratio: aspect } : {}) };
  return { body, prompt, seconds: HY_VIDEO_SECONDS, resolution: HY_VIDEO_SIZE, first, last: '', refs: [], clips: [], voices: [], said };
}

/**
 * Land a made clip under `assets/video/<out>.mp4` and say what it is (its length and size from the MP4 when known).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @param {{ prompt: string, seconds: number, resolution: string, first: string, last: string, refs: string[], clips: string[], voices: string[], said: string[] }} made
 * @param {any} answer @param {string} url
 */
async function landVideo(model, args, ctx, made, answer, url) {
  if (!url) throw new Error(`${NAME} answered without the video it was asked to make.`);
  const path = landing('video', args.out, 'mp4');
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? made.seconds;
  const size = facts?.w && facts.h ? { w: facts.w, h: facts.h } : {};
  const taskId = videoTaskId(answer);
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, dur, hasAudio: true, from: {
      mode: 'generate', prompt: made.prompt, provider: 'tokenhub', model, resolution: made.resolution, sec: dur,
      ...(made.first ? { firstFrame: made.first } : {}), ...(made.last ? { lastFrame: made.last } : {}),
      ...(made.refs.length ? { refs: made.refs } : {}),
      ...(made.clips.length > 1 ? { clips: made.clips } : made.clips.length ? { clip: made.clips[0] } : {}),
      ...(made.voices.length > 1 ? { voices: made.voices } : made.voices.length ? { voice: made.voices[0] } : {}),
    } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, ...(size.w ? { width: size.w, height: size.h } : {}), hasAudio: true,
      resolution: made.resolution, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}), ...notes(made.said) },
    cost: billedBy(NAME),
  };
}

/**
 * A clip: WAND-Vega-Video-1.0-Lite (content array, 768P–4K, 4 to 15 s) or hy-video-v1.5 (words or one picture, 5 s,
 * 720p). Each is a job submitted to its guide's endpoint, waited for until succeeded, and its clip fetched to
 * `assets/video/<out>.mp4`.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeVideo(model, args, ctx) {
  const request = model === HY_VIDEO_MODEL ? await hyVideoRequest(model, args, ctx) : await wandVideoRequest(model, args, ctx);
  const { answer } = await askVideo(ctx, routeOf(model), request.body);
  const url = text(model === HY_VIDEO_MODEL
    ? (Array.isArray(answer?.videos) ? answer.videos[0]?.url : '')
    : answer?.content?.video_url);
  return await landVideo(model, args, ctx, request, answer, url);
}

/** The ids a gateway answer can be reconciled with: its trace and its request's id. @param {any} answer @returns {string} */
const answerIds = (answer) => [text(answer?.trace_id), text(answer?.request_id)].filter(Boolean).join(', ');

/**
 * The ids a voice-change job can be reconciled with: the task's `id`, the request's and the error's. @param {any} answer @returns {string}
 */
const stsIds = (answer) => [...new Set([text(answer?.id), text(answer?.request_id), text(answer?.error?.request_id)].filter(Boolean))].join(', ');

/**
 * The refusal or failure in a voice-change answer: the gateway's `base_resp` / `Code` / `error` object, or a task
 * whose `status` is failed. `1008` is the account's balance; the rest are refusals, not uncertain charges. The guide's
 * 400002 and 504001 failures come in the task query as `status: "failed"` with `error.message` / `error.message_zh`.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function stsRefusal(answer, what) {
  const ids = stsIds(answer);
  const suffix = ids ? ` (${ids})` : '';
  const baseCode = number(answer?.base_resp?.status_code);
  if (baseCode !== null && baseCode !== 0) {
    if (baseCode === 1008) return noBalance(NAME);
    return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.base_resp?.status_msg) || baseCode}${suffix}.`), { rejected: true });
  }
  const code = number(answer?.Code);
  if (code !== null && code !== 0) {
    return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.Message) || code}${suffix}.`), { rejected: true });
  }
  if (answer?.error) {
    const error = answer.error;
    const why = typeof error === 'string' ? error
      : text(error?.message) || text(error?.message_zh) || text(error?.code) || text(error?.type) || 'error';
    return Object.assign(new Error(`${NAME} ${what}: ${why}${suffix}.`), { rejected: true });
  }
  const state = text(answer?.status);
  if (/^(failed|cancelled|canceled|expired)$/i.test(state)) {
    return Object.assign(new Error(`${NAME} ${what}: ${state}${suffix}.`), { rejected: true });
  }
  return null;
}

/** The ids a picture job can be reconciled with: the gateway's request id and the task's id. @param {any} answer @returns {string} */
const jobIds = (answer) => [text(answer?.request_id), text(answer?.task_id)].filter(Boolean).join(', ');
/** A picture job whose state cannot go on. @param {string} status */
const jobFailed = (status) => /^(failed|cancelled|incomplete)$/i.test(status);
/** A picture job that is done. @param {string} status */
const jobDone = (status) => /^completed$/i.test(status);
/** Why a picture job failed. @param {any} answer @returns {string} */
const jobFailure = (answer) => text(answer?.error?.message ?? answer?.error?.code ?? answer?.message);

/** Say what a refusal or failure said, with the ids that let the person reconcile a charge. @param {any} answer */
function checkAnswer(answer) {
  const status = text(answer?.status);
  if (jobFailed(status)) {
    const where = jobIds(answer) ? ` (${jobIds(answer)})` : '';
    throw new Error(`${NAME} could not make it: ${jobFailure(answer) || status}${where}.`);
  }
}

/** The address of the picture the job made. @param {any} answer @returns {string} */
const urlOf = (answer) => text(answer?.data?.[0]?.url);

/**
 * Submit the picture job, then wait for its task to finish.
 * @param {RunContext} ctx @param {Route} route @param {Record<string, unknown> | string} body @returns {Promise<any>}
 */
async function ask(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const post = { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) };
  let answer = await (await call(NAME, `${base}${route.path}`, post, ctx)).json();
  const task = text(answer?.task_id);
  if (!task) {
    const ids = jobIds(answer);
    throw new Error(`${NAME} did not take the request: ${jobFailure(answer) || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
  }
  await ctx.checkpoint?.({ task });
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) answer = await (await call(NAME, `${base}${route.query}${resumed}`, { headers }, ctx)).json();
  for (let tries = 0; tries < 400; tries++) {
    const status = text(answer?.status);
    if (jobDone(status)) return answer;
    if (jobFailed(status)) {
      const ids = jobIds(answer);
      throw new Error(`${NAME} could not make it: ${jobFailure(answer) || status}${ids ? ` (${ids})` : ''}.`);
    }
    await sleep(polling.ms, ctx.signal);
    answer = await (await call(NAME, `${base}${route.query}${task}`, { headers }, ctx)).json();
  }
  throw new Error(`${NAME} did not finish making it.`);
}

/**
 * WAND-Dubbing-STS-V1 voice changing: a job submitted with `model`, `input_url` (a public http/https recording or a
 * video with sound, kept reachable while the job runs; inline Base64 is refused for sts) and `voice_id` (a voice of the
 * account), then polled at `/v1/wand/dubbing/tasks/<id>` until `status` is `completed`; `output.result_url` is an MP3
 * (44.1 kHz, mono, 64 kbps) fetched to `assets/audio/vo/<out>.mp3`. The guide's `usage.duration` is the billed seconds
 * (the input's length rounded up); the file's length is measured from the MP3 when it is fetched. A project file has a
 * public address only when the run can give one (`ctx.link`), so with the person's own key it cannot reach one on this
 * computer.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeSts(model, args, ctx) {
  const src = needed(args, 'src');
  if (!ctx.link) {
    throw new Error(`TokenHub's WAND-Dubbing-STS-V1 reads the recording from a public web address (http/https), so with your own TokenHub key it cannot reach a file on this computer: OpenFilm gives a recording a web address only for runs on its own service. Use TokenHub's voice changing on OpenFilm's service with credits, or change the voice with another service.`);
  }
  const from = number(args.from);
  const to = number(args.to);
  const track = number(args.track);
  if ((from !== null && from > 0) || to !== null || (track !== null && track !== 1)) {
    throw new Error(`TokenHub's WAND-Dubbing-STS-V1 changes the whole recording at its web address, not a part of it: give it a file of its own, or use a service that changes the part directly.`);
  }
  const voice = text(needed(args, 'voice'));
  const path = landing('audio/vo', args.out, 'mp3');
  const inputUrl = text(await ctx.link(src));
  if (!/^https?:\/\//i.test(inputUrl)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const response = await call(NAME, `${base}${WAND_STS.path}`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ model, input_url: inputUrl, voice_id: voice }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const refusal = refused ? stsRefusal(refused, 'could not change the voice') : null;
    if (refusal) { await response.body?.cancel(); throw refusal; }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  let answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the voice-change task it was asked to make.`);
  const refused = stsRefusal(answer, 'could not change the voice');
  if (refused) throw refused;
  const task = text(answer.id) || text(answer.task_id);
  if (!task) {
    const ids = stsIds(answer);
    throw new Error(`${NAME} did not take the voice-change request: no task id${ids ? ` (${ids})` : ''}.`);
  }
  await ctx.checkpoint?.({ task });
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${WAND_STS.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the voice-change task.`);
    return body;
  };
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) answer = await poll(resumed);
  for (let tries = 0; ; tries++) {
    if (/^completed$/i.test(text(answer?.status))) break;
    const failedNow = stsRefusal(answer, 'could not change the voice');
    if (failedNow) throw failedNow;
    if (tries >= 400) throw new Error(`${NAME} did not finish changing the voice.`);
    await sleep(polling.ms, ctx.signal);
    answer = await poll(task);
  }
  const url = text(answer?.output?.result_url);
  if (!url) throw new Error(`${NAME} answered without the voice-change recording it was asked to make.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a voice-change file address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const billed = number(answer?.usage?.duration);
  const measured = bytes ? mp3Seconds(bytes, 64) : null;
  const dur = measured ?? (billed !== null && billed > 0 ? billed : 0);
  const taskId = text(answer?.id) || task;
  const requestId = text(answer?.request_id);
  const part = { ...(number(args.from) ? { from: number(args.from) } : {}), ...(number(args.to) !== null ? { to: number(args.to) } : {}) };
  return {
    files: ctx.handOff ? [{ path, url, type: 'audio/mpeg' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', dur, voice, from: { mode: 'sts', src, ...part, voice, provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, voice, of: src, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/**
 * The gateway's refusal in an answer (HTTP 200 or one `call` kept): `base_resp.status_code` other than 0, then an
 * `error` object. `1008` is the account's balance (`noBalance`); the rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function gatewayRefusal(answer, what) {
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) return noBalance(NAME);
    const ids = answerIds(answer);
    return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.error) {
    const error = answer.error;
    const codeOrMessage = typeof error === 'string' ? error : text(error?.message) || text(error?.message_zh) || text(error?.code) || text(error?.type);
    const ids = [...new Set([text(answer?.trace_id), text(answer?.request_id), text(error?.trace_id), text(error?.request_id)].filter(Boolean))].join(', ');
    return Object.assign(new Error(`${NAME} ${what}: ${codeOrMessage || 'error'}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  return null;
}

/**
 * @typedef {{ voiceId: string, name: string, language: string | null, gender: string | null, description: string | null,
 *   age: string | null, audioUrl: string | null, tags: string[] }} DubbingVoice
 */

/**
 * The voices a WAND-Dubbing-STS-V1 job takes (the WAND AI 配音 guide, §3 查询可用音色): POST
 * /v1/wand/dubbing/resource/voice_query with an empty body, free. The endpoint ignores every filter and page and
 * returns every voice; the filters and prompt are applied here, and the voices are given in the fields every
 * service's voices take, with age, preview address and tags for Studio's voice changer.
 * @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function dubbingVoices(args, ctx) {
  const limit = clamp(Math.round(number(args.limit) ?? 5), 1, 1000);
  const voiceId = text(args['voice-id']);
  const voiceType = text(args['voice-type']).toLowerCase();
  const voiceName = text(args['voice-name']).toLowerCase();
  const description = text(args.description).toLowerCase();
  const genderAsked = text(args.gender).toLowerCase();
  const gender = genderAsked ? VOICE_GENDERS[genderAsked] : '';
  const age = text(args.age).toLowerCase();
  /* the guide filters by language codes ("zh", "en"): a region's code (zh-CN) narrows by its language */
  const language = text(args.language).toLowerCase().split(/[-_]/)[0];
  const labels = list(args.labels).map((value) => value.toLowerCase());
  const scenes = list(args.scenes).map((value) => value.toLowerCase());
  if (voiceType && !VOICE_TYPES.includes(voiceType)) throw new Error(`--voice-type: ${NAME} takes ${VOICE_TYPES.join(', ')}; ${voiceType} is not one.`);
  if (age && !VOICE_AGES.includes(age)) throw new Error(`--age: ${NAME} takes ${VOICE_AGES.join(', ')}; ${age} is not one.`);
  if (genderAsked && !gender) throw new Error(`--gender: ${NAME} takes m, f or unknown; ${genderAsked} is not one.`);
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${WAND_DUBBING_VOICE_QUERY_PATH}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: '{}',
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const known = refused && (number(refused?.base_resp?.status_code) !== null || refused?.error);
    if (known) {
      await response.body?.cancel();
      throw gatewayRefusal(refused, 'could not list voices');
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the voice list.`);
  const refused = gatewayRefusal(answer, 'could not list voices');
  if (refused) throw refused;
  const total = number(answer.total_count);
  if (!Array.isArray(answer.voices) && total === null) throw new Error(`${NAME} answered without the voice list.`);
  const raw = Array.isArray(answer.voices) ? answer.voices : [];
  if (total !== null && total > 0 && !raw.length) throw new Error(`${NAME} answered without the voices it counted.`);
  /** @type {{ voice: DubbingVoice, rawAge: string | null, category: string, langs: string[], labels: string[], scenes: string[], haystack: string }[]} */
  const entries = raw.flatMap((/** @type {any} */ voice) => {
    const id = text(voice?.voice_id);
    if (!id) return [];
    const name = text(voice?.name) || id;
    const about = text(voice?.description);
    const langs = list(voice?.languages);
    const sex = text(voice?.gender).toLowerCase();
    const rawAgeText = text(voice?.age).toLowerCase();
    const rawAge = rawAgeText && rawAgeText !== 'unknown' ? rawAgeText : null;
    const voiceLabels = list(voice?.labels);
    const voiceScenes = list(voice?.scenes);
    const tags = [...new Set([...voiceLabels, ...voiceScenes])];
    const audio = text(voice?.audio_url);
    const category = text(voice?.category).toLowerCase();
    return [{
      voice: {
        voiceId: id,
        name,
        language: langs.join(', ') || null,
        gender: sex === 'male' ? 'm' : sex === 'female' ? 'f' : null,
        description: about || null,
        age: rawAge ? DUBBING_AGES[rawAge] ?? null : null,
        audioUrl: audio && /^https?:\/\//i.test(audio) ? audio : null,
        tags,
      },
      rawAge,
      category,
      langs: langs.map((value) => value.toLowerCase()),
      labels: voiceLabels,
      scenes: voiceScenes,
      haystack: [name, about, ...tags].join(' ').toLowerCase(),
    }];
  });
  const matching = entries.filter((entry) => {
    if (voiceId && entry.voice.voiceId !== voiceId) return false;
    if (voiceType && entry.category !== voiceType) return false;
    if (voiceName && !entry.voice.name.toLowerCase().includes(voiceName)) return false;
    if (description && !(entry.voice.description ?? '').toLowerCase().includes(description)) return false;
    if (gender) {
      const wanted = gender === 'male' ? 'm' : gender === 'female' ? 'f' : null;
      if (entry.voice.gender !== wanted) return false;
    }
    if (age) {
      const wanted = age === 'unknown' ? null : age;
      if (entry.rawAge !== wanted) return false;
    }
    if (language && !entry.langs.some((value) => value.split(/[-_]/)[0] === language)) return false;
    if (labels.length && !labels.every((label) => entry.labels.some((value) => value.toLowerCase() === label))) return false;
    if (scenes.length && !scenes.every((scene) => entry.scenes.some((value) => value.toLowerCase() === scene))) return false;
    return true;
  });
  /** @type {string[]} */
  const said = [];
  const prompt = text(args.prompt);
  const words = prompt.toLowerCase().split(/\s+/).filter(Boolean);
  let found = matching.filter((entry) => words.every((word) => entry.haystack.includes(word)));
  if (prompt && !found.length) {
    found = matching;
    said.push(`no voice matched "${prompt}"; these are others`);
  }
  const page = found.slice(0, limit);
  if (found.length > page.length) said.push(`${NAME} has ${found.length} voices matching; showing ${page.length} (use --limit to show more)`);
  return { files: [], index: [], receipt: { provider: 'tokenhub', voices: page.map((entry) => entry.voice), ...notes(said) } };
}

/**
 * The voices a WAND-Dubbing-STS-V1 job takes (the WAND AI 配音 guide, §3 查询可用音色). `--for sts` is the only voice
 * list TokenHub has.
 * @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function voices(args, ctx) {
  const asked = text(args.for).toLowerCase();
  if (asked && asked !== 'sts') throw new Error(`--for: ${NAME} takes sts; ${asked} is not one.`);
  return await dubbingVoices(args, ctx);
}

/** The audio coding the WAND guide names for these bytes (wav, mp3, ogg), else '' so the server detects it (auto).
 * @param {Uint8Array} bytes @returns {string} */
function voiceFormatOf(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (b.length >= 3 && (b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) return 'mp3';
  if (b.length >= 4 && b.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  return '';
}

/**
 * A WAND-ASR-V1 transcript: one synchronous request with the speech inline as Base64 (`data`), as the sync guide takes
 * for a file that is not on the web. The answer's `output.text` is the full text, `output.source` the language heard
 * and `output.sentences[]` the timed sentences: each becomes one timed token (the guide times no words).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeAsr(model, args, ctx) {
  const src = needed(args, 'src');
  const bytes = await ctx.read(src);
  if (bytes.length > ASR_DATA_BYTES) {
    throw new Error(`--src: WAND-ASR-V1 transcribes at most 30 minutes of audio or video, files of at most 75 MB sent inline (100 MB as Base64); ${src} is ${Math.ceil(bytes.length / 1048576)} MB. Split it into parts first.`);
  }
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  if (data.length > ASR_BASE64_BYTES) {
    throw new Error(`--src: WAND-ASR-V1 transcribes at most 30 minutes of audio or video, files of at most 75 MB sent inline (100 MB as Base64); ${src} is larger as Base64. Split it into parts first.`);
  }
  const format = voiceFormatOf(bytes);
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${routeOf(model).path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model, data, ...(format ? { voice_encode_format: format } : {}) }),
  }, ctx);
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the transcript.`);
  const ids = [text(answer?.request_id), text(answer?.id)].filter(Boolean).join(', ');
  const status = text(answer?.status);
  if (answer?.error || (status && !/^completed$/i.test(status))) {
    const error = answer?.error;
    const why = (typeof error === 'string' ? text(error)
      : text(error?.message ?? error?.message_zh ?? error?.code ?? error?.type) || text(answer?.message)) || status || 'error';
    throw Object.assign(new Error(`${NAME} could not transcribe it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const output = answer.output;
  if (!output || typeof output !== 'object') throw new Error(`${NAME} answered without the transcript.`);
  const sentences = Array.isArray(output.sentences) ? output.sentences : [];
  if (typeof output.text !== 'string' && !sentences.length) throw new Error(`${NAME} answered without the transcript.`);
  /** @type {{ token: string, start: number, end: number }[]} */
  const words = [];
  for (const sentence of sentences) {
    const token = text(sentence?.text);
    const begin = number(sentence?.begin_ms);
    if (!token || begin === null || begin < 0) continue;
    const end = number(sentence?.end_ms);
    words.push({ token, start: round(begin / 1000), end: round(end !== null && end >= begin ? end / 1000 : begin / 1000) });
  }
  const said = typeof output.text === 'string' ? text(output.text) : sentences.map((/** @type {any} */ sentence) => text(sentence?.text)).filter(Boolean).join(' ');
  const ms = number(output.duration_ms);
  const dur = ms !== null && ms >= 0 ? round(ms / 1000) : null;
  const language = text(output.source);
  const requestId = text(answer.request_id);
  return {
    files: [],
    index: [{ src, ...(dur !== null ? { dur } : {}), text: said, words, transcribed: true }],
    receipt: { provider: 'tokenhub', model, src, ...(dur !== null ? { dur } : {}), text: said, words: words.length,
      ...(language ? { language } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/** @type {Provider} */
const definition = {
  id: 'tokenhub',
  name: NAME,
  env: 'TOKENHUB_API_KEY',
  key: { hosts: ['tokenhub.tencentmaas.com', 'tokenhub-intl.tencentmaas.com', 'tokenhub.tencentmaas.cn', 'tokenhub-intl.tencentmaas.cn'],
    urls: ['OPENFILM_TOKENHUB_URL'] },
  keysUrl: 'https://console.cloud.tencent.com/tokenhub/apikey',
  billingUrl: 'https://console.cloud.tencent.com/tokenhub',
  pricingUrl: 'https://cloud.tencent.com/document/product/1823/130055?platform=github-openfilm',
  speechFormat: 'mp3',
  stsVoices: true,
  verbs: ['voice', 'image', 'video', 'sts', 'asr'],
  models: MODELS,
  /* what one of its video models makes as OpenFilm's service runs it (it can give files web addresses) */
  modelSpec: (/** @type {string} */ verb, /** @type {string} */ model) => (verb === 'video' ? videoModelSpec(model, true) : undefined),
  async run(verb, args, ctx) {
    if (verb === 'voice') return await voices(args, ctx);
    if (verb === 'video') return await makeVideo(modelOf(MODELS, 'video', ctx), args, ctx);
    if (verb === 'sts') return await makeSts(modelOf(MODELS, 'sts', ctx), args, ctx);
    if (verb === 'asr') return await makeAsr(modelOf(MODELS, 'asr', ctx), args, ctx);
    if (verb !== 'image') throw new Error(`${NAME} does not do ${verb}.`);
    const model = modelOf(MODELS, 'image', ctx);
    if (model === HY_IMAGE_V3_MODEL || model === HY_IMAGE_V35_MODEL) return await makeHyImage(model, args, ctx);
    const route = routeOf(model);
    const answer = await ask(ctx, route, await imageBody(model, args, ctx));
    checkAnswer(answer);
    return await landImage(model, args, ctx, urlOf(answer), text(args.prompt));
  },
};

export default service(definition);
