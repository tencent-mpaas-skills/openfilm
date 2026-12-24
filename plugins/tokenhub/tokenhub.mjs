// @ts-check
/**
 * Tencent Cloud TokenHub with the person's own key: WAND-Vega and Hy-Image image generation, MiniMax H3,
 * WAND-Vega-Video-1.0-Lite and hy-video-v1.5 video generation, MiniMax-Speech-2.8-HD voice-over (the MiniMax 同步语音合成
 * guide), WAND-Dubbing-STS-V1 voice changing (the WAND AI 配音 guide, §2 换声), MiniMax-Music-v3.0 music generation (the
 * MiniMax 音乐生成 guide), custom-model-ll sound effects and WAND-ASR-V1 transcription. One API key
 * (Authorization: Bearer), one base URL (https://tokenhub.tencentmaas.com; the intl/.cn sites are the same service in
 * another region). OPENFILM_TOKENHUB_URL points the gateway elsewhere (a proxy, a test server).
 *
 * A picture is a job. POST /v1/wand/vega-images/generations with a model, a prompt and optionally reference pictures
 * and a `${宽}x${高}` size answers a `task_id`; GET /v1/wand/vega-images/tasks/<task_id> is asked every few seconds
 * until its status is `completed`, and `data[0].url` is the picture. The guide names four WAND-Vega models, 1K / 2K /
 * 4K resolutions and eight shapes; OpenFilm's `--size` and `--ratio` become the W x H the request takes.
 *
 * A clip is a job too. POST /v1/wand/minimax-video-v2/generation with the `content` array (a text element, then for
 * frames-first_frame / last_frame, or reference_image / reference_video / reference_audio elements), a resolution
 * (768P or 2K) and a duration (4 to 15 s) answers a `task_id`; GET /v1/wand/minimax-video-v2/tasks/<task_id> is asked
 * every few seconds until `task.status` is `succeeded`, and `task.content.url` is the clip. Only `minimax-video-h3` is
 * listed here, with what the guide says it takes; the other MiniMax video models are not adapted.
 *
 * A track is one synchronous request. POST /v1/wand/minimax-music/generation with `model`, `prompt` (the music
 * description), `lyrics_optimizer: true` (the lyrics written from the prompt) and `output_format: "url"` answers
 * `data.audio` (a link valid 12 hours), `extra_info.music_duration` (ms) and `base_resp.status_code` (0 on success;
 * the guide's failures come there as well as in the HTTP status); the file is fetched to `assets/audio/music/<out>.mp3`.
 * Only `minimax-music-v3.0` is listed here; `minimax-music-v2.6` and Mureka are not adapted.
 *
 * A sound effect is one synchronous request too. POST /v1/wand/ll-music/generation with `model` (`custom-model-ll-se-v2`
 * or `custom-model-ll-se-v3`), `text` (the effect's description), optional `duration_seconds` (0.5 to 30) and
 * `output_format: "mp3_44100_128"` answers `TaskInfo.Res.MusicUrl` (a signed link valid about 12 hours) and
 * `TaskInfo.Res.AudioDurationMs`; the file is fetched to `assets/audio/sfx/<out>.mp3`. The guide also takes
 * `prompt_influence` and `loop`; OpenFilm's sound-effect verb asks neither. The async `/v1/wand/ll-sound/generation`
 * route and the `custom-model-ll-mg-v2` / `mg-v2.5` music models are not adapted.
 *
 * A voice-over is one synchronous request. POST /v1/wand/minimax-tts/sync_tts with `model`, `text` (under 10000
 * characters), `voice_setting.voice_id` (the voice, required), `audio_setting.format: "mp3"`, `subtitle_enable: true`
 * with `subtitle_type: "word"` and `output_format: "url"` answers `data.audio` (a link valid 24 hours),
 * `data.subtitle_file` (a JSON file of word timings in milliseconds) and `extra_info.audio_length` (ms); the file is
 * fetched to `assets/audio/vo/<out>.mp3` and the timings become its transcript's WebVTT. Only `minimax-speech-2.8-hd`
 * is listed here; the other MiniMax Speech models and Tenlai-TTS are not adapted.
 *
 * Changing a voice is a job (the WAND AI 配音 guide, §2 换声). POST /v1/wand/dubbing/async_generation with
 * `model: "wand-dubbing-sts-v1"`, `input_url` (a public http/https recording, or a video with sound, kept reachable
 * while the job runs; inline Base64 is refused for sts) and `voice_id` (a voice of the account) answers an `id`
 * (`queued`); GET /v1/wand/dubbing/tasks/<id> is asked every few seconds until `status` is `completed`, and
 * `output.result_url` is an MP3 (44.1 kHz, mono, 64 kbps) fetched to `assets/audio/vo/<out>.mp3`; `usage.duration` is
 * the billed seconds (the input's length rounded up). A project file has a public address only when the run can give
 * one (`ctx.link`: OpenFilm's service), so with the person's own key it cannot reach one on this computer. A recording
 * given with `--voice-sample` is cloned with MiniMax voice clone first and its returned `voice_id` changes the voice.
 * WAND's video dubbing (`wand-dubbing-clone`) is not adapted.
 *
 * No voice is OpenFilm's default, so a voice-over given a recording to speak in (`--voice-sample`) clones it first:
 * POST /v1/wand/minimax-tts/sync_clone with `model: "minimax-voice-clone"`, the recording as Base64 in `audio_data`
 * (mp3 / m4a / wav, at most 20 MB; the guide suggests 10 seconds to 5 minutes) and the speech model as `tts_model`
 * answers `voice_id`; no preview `text` is sent, so the clone costs nothing until its first speech. The returned
 * `voice_id` is then the `voice_setting.voice_id` of the voice-over above and is what the receipt says.
 *
 * A voice designed from words is the 音色设计 guide. POST /v1/wand/minimax-tts/sync_design with
 * `model: "minimax-voice-design"`, `prompt` (the voice described in words: gender, age, timbre, feeling, scene) and
 * `preview_text` (a line the new voice speaks, at most 500 characters) with `output_format: "url"` answers `voice_id`
 * and `trial_audio` (a link to the spoken preview, valid 24 hours), billed by the preview's characters. No recording is
 * sent. The design fee is billed when the voice first speaks a voice-over, and a designed voice unused for 7 days is
 * removed by the service. It is the clone's own verb, `get design`, and its voice joins My voices as `my:<uid>` too.
 *
 * A cloned voice of its own is `get clone`: the same endpoint with `model: "minimax-voice-clone"`, `audio_data`,
 * `tts_model` and the preview `text`, answering `demo_audio`.
 *
 * The account's voices are listed by the voice query endpoint. POST /v1/wand/minimax-tts/resource/voice_query
 * (the MiniMax 音色管理 guide, §7.1; not billed) filters by any of `voice_id`, `voice_type` (system / clone / design),
 * `voice_name` (fuzzy), `description`, `gender`, `age`, `languages`, `labels` and `scenes`; an empty body returns them
 * all. It answers `voices[]` (each `{ voice_id, name, description, category, gender, age, languages, labels, scenes,
 * audio_url }`), `total_count`, and `voice_slot` (`{ limit, used, remaining }`). Cloned and designed voices join the
 * list only after their first voice-over (the guide's 入库 rule). `openfilm media get voice --via tokenhub` lists them
 * in the same fields as every other service.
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
 * times sentences, not words: each sentence is passed on as one timed token. Only `wand-asr-v1` is listed here; Hy's and
 * Tenlai's ASR models are not adapted. The asynchronous WAND endpoint takes only a public `input_url`, which a project
 * file does not have, so it is not used.
 *
 * Burned-in subtitles (and, with premium, watermarks) are erased from a clip by WAND-EraseVibe+ (the 视频擦除 guide).
 * POST /v1/wand/tool/video-erase with `video_url` (a public address, or the clip as `data:video/...;base64,` of at most
 * 20 MB decoded) and `version` (`1.0-lite` or `1.0-premium`) answers a `task_id`; GET
 * /v1/wand/tool/video-erase/tasks/<task_id> is asked until `status` is `completed`, and `output.file_url` (valid 24
 * hours) is fetched to `assets/video/<out>.mp4`. The two versions are listed as two models.
 */
import { billedBy, call, clamp, download, failure, landing, list, mediaSeconds, modelOf, mp3Seconds, mp4Facts, needed, noBalance, notes, number, round, service, serviceUrl, sleep, text } from 'openfilm/service';

/** @typedef {import('openfilm/service').Provider} Provider @typedef {import('openfilm/service').RunContext} RunContext
 * @typedef {import('openfilm/service').ModelSpec} ModelSpec */

const NAME = 'TokenHub';
const BASE = 'https://tokenhub.tencentmaas.com';
/** How often a job still being made is asked about (the guide suggests every 3 to 5 seconds; tests shorten it). */
export const polling = { ms: 3000 };
/** The WAND-Vega and Hy video models the guides name. */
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
 * The models the guides name, the default first. Only models whose guide's address and fields are adapted and checked
 * here are listed; plugin.json says just these (scripts/service-plugins.mjs). For video that is MiniMax H3,
 * WAND-Vega-Video-1.0-Lite and hy-video-v1.5; for voice-over, MiniMax-Speech-2.8-HD alone; for music,
 * MiniMax-Music-v3.0 alone.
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
    m('minimax-video-h3', 'MiniMax-Video-H3'),
    m(WAND_VIDEO_MODEL, WAND_VIDEO_NAME),
    m(HY_VIDEO_MODEL, HY_VIDEO_NAME),
  ],
  tts: [
    m('minimax-speech-2.8-hd', 'MiniMax-Speech-2.8-HD'),
  ],
  /* a voice cloned by MiniMax 音色复刻: the speech model the clone will be spoken with (the clone's `tts_model`) */
  clone: [
    m('minimax-speech-2.8-hd', 'MiniMax-Speech-2.8-HD'),
  ],
  /* a voice designed from words by MiniMax 音色设计: the guide's fixed model, not a speech model */
  design: [
    m('minimax-voice-design', 'MiniMax-Voice-Design'),
  ],
  sts: [
    m('wand-dubbing-sts-v1', 'WAND-Dubbing-STS-V1'),
  ],
  music: [
    m('minimax-music-v3.0', 'MiniMax-Music-v3.0'),
  ],
  sfx: [
    m('custom-model-ll-se-v2', 'Custom-Model-LL-SE-v2'),
    m('custom-model-ll-se-v3', 'Custom-Model-LL-SE-v3'),
  ],
  asr: [
    m('wand-asr-v1', 'WAND-ASR-V1'),
  ],
  erase: [
    m('wand-video-erase-1.0-lite', 'WAND-EraseVibe+ 1.0-Lite'),
    m('wand-video-erase-1.0-premium', 'WAND-EraseVibe+ 1.0-Premium'),
  ],
  dub: [
    m('wand-video-dubbing', 'WAND-Video-Dubbing'),
  ],
};

/** The 视频擦除 guide's `version` for each erase model: lite takes out subtitles only, premium watermarks too. */
const ERASE_VERSIONS = /** @type {Record<string, string>} */ ({ 'wand-video-erase-1.0-lite': '1.0-lite', 'wand-video-erase-1.0-premium': '1.0-premium' });
/** The most a clip sent inline may be, Base64 decoded (the guide's 20 MB). */
const ERASE_BYTES = 20 * 1024 * 1024;
/** The `data:video/...` type of a clip, by its extension (MP4 for any other). */
const ERASE_MIME = /** @type {Record<string, string>} */ ({ mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo' });
/** The video AI 翻译配音 guide's languages: the only ones it takes as `dst_language` without a ticket. */
const DUB_LANGS = ['zh', 'en'];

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

/** MiniMax H3's shapes: the guide's `ratio` field (text-to-video and reference-to-video). */
const H3_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
/** MiniMax H3's lengths in whole seconds. */
const H3_SECONDS = /** @type {[number, number]} */ ([4, 15]);
/** The guide's sizes by OpenFilm's names (`768p` is the guide's 768P; `2K` is its 2K). */
const H3_SIZES = /** @type {Record<string, string>} */ ({ '768p': '768P', '2K': '2K' });
/** The guide's prompt cap (its text content element). */
const H3_PROMPT_MAX = 7000;
/** The guide's reference caps: pictures, clips and recordings, and all items together. */
const H3_REFS = 9;
const H3_CLIPS = 3;
const H3_RECORDINGS = 3;
const H3_ITEMS_MAX = 12;
/** Reference clips and recordings are 2 to 15 s each, and at most 15 s in all. */
const H3_REFERENCE_SECONDS = /** @type {[number, number]} */ ([2, 15]);
const H3_REFERENCE_MAX_SECONDS = 15;
/** The guide's request body cap with files inline (Base64). */
const H3_BODY_BYTES = 64 * 1024 * 1024;
/** The guide's files: extensions, the media type a data URL takes (jpg is jpeg, mp3 is mpeg, mov is quicktime) and cap. */
/** @type {Record<'image' | 'video' | 'audio', { ext: string[], formats: string, what: string, mime: Record<string, string>, bytes: number, mb: number }>} */
const H3_MEDIA = {
  image: { ext: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'], formats: 'jpg, jpeg, png, webp, heic or heif pictures', what: 'pictures',
    mime: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' }, bytes: 30 * 1024 * 1024, mb: 30 },
  video: { ext: ['mp4', 'mov'], formats: 'mp4 or mov clips', what: 'clips',
    mime: { mp4: 'video/mp4', mov: 'video/quicktime' }, bytes: 50 * 1024 * 1024, mb: 50 },
  audio: { ext: ['wav', 'mp3'], formats: 'wav or mp3 recordings', what: 'recordings',
    mime: { wav: 'audio/wav', mp3: 'audio/mpeg' }, bytes: 15 * 1024 * 1024, mb: 15 },
};
/** Height in lines of each of OpenFilm's `--resolution` names, to find the nearest a model makes. */
const LINES = /** @type {Record<string, number>} */ ({ '360p': 360, '480p': 480, '720p': 720, '768p': 768, '1080p': 1080, '2K': 1440, '4K': 2160 });
/** @type {Record<string, ModelSpec>} */
const VIDEO_SPECS = {
  'minimax-video-h3': {
    ratios: H3_RATIOS, seconds: H3_SECONDS, refs: H3_REFS, frames: true, clip: H3_CLIPS, voice: H3_RECORDINGS, voiceNeedsVisual: true,
    sizes: ['768p', '2K'], defaultResolution: '768p',
  },
};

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
 * What one of its video models makes: MiniMax H3 takes frames, references and media inline or linked; WAND takes
 * pictures, clips and recordings only as web addresses (Base64 inline is not supported yet), so those are offered only
 * where the run can give one (`canLink`); hy-video-v1.5 takes one picture as its first frame, inline or linked.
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
  return VIDEO_SPECS[id];
}
for (const model of MODELS.video) Object.assign(model, { spec: VIDEO_SPECS[model.id] ?? videoModelSpec(model.id) });

/** The guide's text cap for MiniMax-Speech-2.8-HD: the text is shorter than 10000 characters. */
const TTS_TEXT_MAX = 10000;
/** The MiniMax voice-clone request's fixed model and the recordings it takes: mp3 / m4a / wav, at most 20 MB. */
const CLONE_MODEL = 'minimax-voice-clone';
const CLONE_EXT = ['mp3', 'm4a', 'wav'];
const CLONE_MAX_BYTES = 20 * 1024 * 1024;
/** The guide's prompt cap for MiniMax-Music-v3.0 (characters). */
const MUSIC_PROMPT_MAX = 2000;

/** WAND's synchronous recognition takes up to 30 minutes of speech in one request, at most 75 MB raw and 100 MB as Base64. */
const ASR_DATA_BYTES = 75 * 1024 * 1024;
const ASR_BASE64_BYTES = 100 * 1024 * 1024;

/** @typedef {{ path: string, query: string, kind: 'image' | 'video' | 'tts' | 'clone' | 'design' | 'sts' | 'music' | 'sfx' | 'asr' | 'erase' | 'dub' }} Route */
/** The guides' addresses: pictures, clips and voice changes are jobs (a submission and a task query); a voice-over, a track, a sound effect and a transcript answer in one request. */
const WAND_IMAGE = /** @type {Route} */ ({ path: '/v1/wand/vega-images/generations', query: '/v1/wand/vega-images/tasks/', kind: 'image' });
/** The Hy-Image models' synchronous endpoints (no task query). */
const HY_IMAGE_V3_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/v3-generation', query: '', kind: 'image' });
const HY_IMAGE_V35_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/v35-generation', query: '', kind: 'image' });
const MINIMAX_H3 = /** @type {Route} */ ({ path: '/v1/wand/minimax-video-v2/generation', query: '/v1/wand/minimax-video-v2/tasks/', kind: 'video' });
const WAND_VIDEO_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vega-videos/tasks', query: '/v1/wand/vega-videos/tasks/', kind: 'video' });
const HY_VIDEO_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/', kind: 'video' });
const MINIMAX_MUSIC = /** @type {Route} */ ({ path: '/v1/wand/minimax-music/generation', query: '', kind: 'music' });
const MINIMAX_TTS = /** @type {Route} */ ({ path: '/v1/wand/minimax-tts/sync_tts', query: '', kind: 'tts' });
/** The voice-change job (the WAND AI 配音 guide, §2 换声): submitted with a public `input_url`, polled by task `id`. */
const WAND_STS = /** @type {Route} */ ({ path: '/v1/wand/dubbing/async_generation', query: '/v1/wand/dubbing/tasks/', kind: 'sts' });
/** The voice-clone endpoint (the MiniMax 音色复刻 guide); its model `minimax-voice-clone` is clone-only, not a speech model. */
const MINIMAX_CLONE_PATH = '/v1/wand/minimax-tts/sync_clone';
/** The voice-design endpoint (the MiniMax 音色设计 guide); its model `minimax-voice-design` is design-only, not a speech model. */
const MINIMAX_DESIGN_PATH = '/v1/wand/minimax-tts/sync_design';
const MINIMAX_DESIGN_ROUTE = /** @type {Route} */ ({ path: MINIMAX_DESIGN_PATH, query: '', kind: 'design' });
/** The account's voices (the MiniMax 音色管理 guide); free, no model. */
const MINIMAX_VOICE_QUERY_PATH = '/v1/wand/minimax-tts/resource/voice_query';
/** The voices a voice-change job takes (the WAND AI 配音 guide, §3 查询可用音色); free, no model, empty body. */
const WAND_DUBBING_VOICE_QUERY_PATH = '/v1/wand/dubbing/resource/voice_query';
/** The voice query's filters the guide names. */
const VOICE_TYPES = ['system', 'clone', 'design'];
const VOICE_AGES = ['child', 'teenager', 'youth', 'middle_aged', 'senior', 'unknown'];
const VOICE_GENDERS = /** @type {Record<string, string>} */ ({ m: 'male', male: 'male', f: 'female', female: 'female', unknown: 'unknown' });
/** The ages the dubbing voice query names, in the words the resource library uses (teenager and youth are young). */
const DUBBING_AGES = /** @type {Record<string, 'young' | 'middle' | 'old'>} */ ({ teenager: 'young', youth: 'young', middle_aged: 'middle', senior: 'old' });
const WAND_ASR = /** @type {Route} */ ({ path: '/v1/wand/asrproxy/sync_transcribe', query: '', kind: 'asr' });
/** The synchronous sound-effect route (the custom-model-ll guide): the task's answer carries its audio at once. */
const LL_SOUND = /** @type {Route} */ ({ path: '/v1/wand/ll-music/generation', query: '', kind: 'sfx' });
/** The 视频擦除 guide's job: submitted, then asked about at `<query><task_id>`. */
const WAND_ERASE = /** @type {Route} */ ({ path: '/v1/wand/tool/video-erase', query: '/v1/wand/tool/video-erase/tasks/', kind: 'erase' });
/** The 视频 AI 翻译配音 guide's job: submitted, then asked about at `<query><task_id>` (not the voice-change job WAND_STS, which is `/v1/wand/dubbing/...`). */
const WAND_DUB = /** @type {Route} */ ({ path: '/v1/wand/tool/dubbing', query: '/v1/wand/tool/dubbing/tasks/', kind: 'dub' });

/** The address a TokenHub model answers at. @param {string} model @returns {Route} */
export function routeOf(model) {
  if (MODELS.image.some((entry) => entry.id === model)) {
    if (model === HY_IMAGE_V3_MODEL) return HY_IMAGE_V3_ROUTE;
    if (model === HY_IMAGE_V35_MODEL) return HY_IMAGE_V35_ROUTE;
    return WAND_IMAGE;
  }
  if (MODELS.video.some((entry) => entry.id === model)) {
    if (model === HY_VIDEO_MODEL) return HY_VIDEO_ROUTE;
    if (model === WAND_VIDEO_MODEL) return WAND_VIDEO_ROUTE;
    return MINIMAX_H3;
  }
  if (MODELS.tts.some((entry) => entry.id === model)) return MINIMAX_TTS;
  if (MODELS.design.some((entry) => entry.id === model)) return MINIMAX_DESIGN_ROUTE;
  if (MODELS.sts.some((entry) => entry.id === model)) return WAND_STS;
  if (MODELS.music.some((entry) => entry.id === model)) return MINIMAX_MUSIC;
  if (MODELS.sfx.some((entry) => entry.id === model)) return LL_SOUND;
  if (MODELS.asr.some((entry) => entry.id === model)) return WAND_ASR;
  if (MODELS.erase.some((entry) => entry.id === model)) return WAND_ERASE;
  if (MODELS.dub.some((entry) => entry.id === model)) return WAND_DUB;
  throw new Error(`${NAME} has no model ${model}.`);
}

/** What a model's spec says it takes. @param {string} model @returns {ModelSpec} */
const specOf = (model) => MODELS.image.find((entry) => entry.id === model)?.spec
  ?? MODELS.video.find((entry) => entry.id === model)?.spec
  ?? MODELS.tts.find((entry) => entry.id === model)?.spec
  ?? MODELS.sts.find((entry) => entry.id === model)?.spec
  ?? MODELS.music.find((entry) => entry.id === model)?.spec
  ?? MODELS.sfx.find((entry) => entry.id === model)?.spec
  ?? MODELS.asr.find((entry) => entry.id === model)?.spec ?? {};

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
 * A project file as the MiniMax H3 guide takes it: an address when the run can give one, else a data URL of the type
 * the guide names (jpg is jpeg, mp3 is mpeg, mov is quicktime).
 * @param {string} src @param {string} flag @param {'image' | 'video' | 'audio'} kind @param {RunContext} ctx @returns {Promise<string>}
 */
async function mediaUrl(src, flag, kind, ctx) {
  const rules = H3_MEDIA[kind];
  const ext = extOfName(src);
  if (!rules.ext.includes(ext)) {
    throw new Error(`--${flag}: MiniMax-Video-H3 takes ${rules.formats}; ${src} is not one.`);
  }
  if (ctx.link) return await ctx.link(src);
  const bytes = await ctx.read(src);
  if (bytes.length > rules.bytes) {
    throw new Error(`--${flag}: MiniMax-Video-H3 takes ${rules.what} of at most ${rules.mb} MB; ${src} is larger. Trim it, or use a smaller copy.`);
  }
  return `data:${rules.mime[ext]};base64,${Buffer.from(bytes).toString('base64')}`;
}

/** How long a clip or recording is, when its length can be read here (from the project, or an MP4's header).
 * @param {string} src @param {RunContext} ctx @returns {Promise<number | null>} */
async function secondsOf(src, ctx) {
  if (ctx.root) return await mediaSeconds(ctx.root, src);
  return mp4Facts(await ctx.read(src))?.seconds ?? null;
}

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

/**
 * One MiniMax H3 request as the guide names it: its `content` array (text, then first/last frames or reference
 * pictures, clips and recordings), resolution (768P or 2K) and duration (4 to 15 s), with the ratio for text-to-video
 * (required, never adaptive) or for a clip made from references (optional, adaptive by default); a clip from frames
 * takes its picture's shape.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: string, prompt: string, seconds: number, resolution: string, first: string, last: string,
 *   refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function videoRequest(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > H3_PROMPT_MAX) {
    throw new Error(`--prompt: MiniMax-Video-H3 takes prompts of at most ${H3_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  if (text(args.audio)) {
    throw new Error('--audio: MiniMax-Video-H3 takes no recording for lips to follow: write the words in the prompt in quotes, with the clip\'s own sound, or give a recording of whose voice it is with --voice. A clip whose lips follow a recording is fal\'s.');
  }
  const spec = specOf(model);
  const said = [];
  const clips = list(args.video);
  const voices = list(args.voice);
  const mostClips = typeof spec.clip === 'number' ? spec.clip : 0;
  const mostVoices = typeof spec.voice === 'number' ? spec.voice : 0;
  if (clips.length > mostClips) throw new Error(`--video: MiniMax-Video-H3 accepts up to ${mostClips} clips.`);
  if (voices.length > mostVoices) throw new Error(`--voice: MiniMax-Video-H3 accepts up to ${mostVoices} recordings.`);
  let refs = list(args['input-reference']);
  let first = text(args['first-frame']);
  let last = text(args['last-frame']);
  if (last && !first) throw new Error('--last-frame needs --first-frame.');
  /* frames, or references: the guide does not mix them. With a clip or a recording the first picture is a reference
     picture (as at Seedance); reference pictures beside frames are left out, the frames used. */
  if ((clips.length || voices.length) && (first || last)) {
    if (first) refs = [first, ...refs];
    said.push(`--first-frame: with ${voices.length ? '--voice' : 'a reference clip'} it was given as a reference picture${last ? ', and --last-frame was left out' : ''}`);
    first = '';
    last = '';
  } else if ((first || last) && refs.length) {
    said.push('reference pictures go with a clip made from the prompt: the frames were used');
    refs = [];
  }
  if (refs.length > H3_REFS) {
    said.push(`MiniMax-Video-H3 takes ${H3_REFS} reference pictures: ${refs.length - H3_REFS} were left out.`);
    refs = refs.slice(0, H3_REFS);
  }
  if (voices.length && spec.voiceNeedsVisual && !refs.length && !clips.length) {
    throw new Error('--voice: MiniMax-Video-H3 needs a reference picture or clip alongside the recording.');
  }
  const items = refs.length + clips.length + voices.length;
  if (items > H3_ITEMS_MAX) {
    throw new Error(`MiniMax-Video-H3 takes at most ${H3_ITEMS_MAX} reference items in all (${H3_REFS} pictures, ${H3_CLIPS} clips, ${H3_RECORDINGS} recordings): ${items} were given.`);
  }
  const asked = number(args.duration) ?? 5;
  const seconds = clamp(Math.round(asked), ...H3_SECONDS);
  if (seconds !== asked) said.push(`MiniMax-Video-H3 makes ${H3_SECONDS[0]} to ${H3_SECONDS[1]} second clips: ${seconds} s`);
  const askedSize = text(args.resolution);
  const resolution = sizeOf(spec, askedSize);
  if (askedSize && resolution !== askedSize) said.push(`MiniMax-Video-H3 makes ${(spec.sizes ?? [resolution]).join(', ')}: ${resolution}`);
  const askedRatio = text(args['aspect-ratio']);
  const fromRefs = refs.length > 0 || clips.length > 0 || voices.length > 0;
  let ratio = '';
  if (first) {
    if (askedRatio && askedRatio !== 'adaptive') said.push('--aspect-ratio: MiniMax-Video-H3 keeps the shape of the first frame: it was left out');
  } else if (fromRefs) {
    if (askedRatio && askedRatio !== 'adaptive') {
      ratio = H3_RATIOS.includes(askedRatio) ? askedRatio : nearestRatio(H3_RATIOS, askedRatio);
      if (ratio !== askedRatio) said.push(`MiniMax-Video-H3 makes ${H3_RATIOS.join(', ')} clips: ${ratio}`);
    }
  } else {
    /* text-to-video: the guide requires a ratio and treats adaptive as 16:9 */
    const want = askedRatio && askedRatio !== 'adaptive' ? askedRatio : '16:9';
    ratio = H3_RATIOS.includes(want) ? want : nearestRatio(H3_RATIOS, want);
    if (askedRatio && ratio !== askedRatio) {
      said.push(askedRatio === 'adaptive'
        ? '--aspect-ratio adaptive: MiniMax-Video-H3 makes 16:9 from text alone'
        : `MiniMax-Video-H3 makes ${H3_RATIOS.join(', ')} clips: ${ratio}`);
    }
  }
  const clipLengths = await Promise.all(clips.map((src) => secondsOf(src, ctx)));
  for (const [i, length] of clipLengths.entries()) {
    if (length !== null && (length < H3_REFERENCE_SECONDS[0] - 0.05 || length > H3_REFERENCE_SECONDS[1] + 0.05)) {
      throw new Error(`--video: MiniMax-Video-H3 takes reference clips of ${H3_REFERENCE_SECONDS[0]} to ${H3_REFERENCE_SECONDS[1]} s, and ${clips[i]} is ${Math.round(/** @type {number} */ (length) * 10) / 10} s: trim it to the part to use.`);
    }
  }
  const clipTotal = clipLengths.reduce((/** @type {number} */ total, n) => total + (n ?? 0), 0);
  if (clipTotal > H3_REFERENCE_MAX_SECONDS + 0.05) {
    throw new Error(`--video: MiniMax-Video-H3 takes up to ${H3_REFERENCE_MAX_SECONDS} s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s: trim them.`);
  }
  const voiceLengths = await Promise.all(voices.map((src) => secondsOf(src, ctx)));
  for (const [i, length] of voiceLengths.entries()) {
    if (length !== null && (length < H3_REFERENCE_SECONDS[0] - 0.05 || length > H3_REFERENCE_SECONDS[1] + 0.05)) {
      throw new Error(`--voice: MiniMax-Video-H3 takes reference recordings of ${H3_REFERENCE_SECONDS[0]} to ${H3_REFERENCE_SECONDS[1]} s, and ${voices[i]} is ${Math.round(/** @type {number} */ (length) * 10) / 10} s: trim it.`);
    }
  }
  const voiceTotal = voiceLengths.reduce((/** @type {number} */ total, n) => total + (n ?? 0), 0);
  if (voiceTotal > H3_REFERENCE_MAX_SECONDS + 0.05) {
    throw new Error(`--voice: MiniMax-Video-H3 takes up to ${H3_REFERENCE_MAX_SECONDS} s of reference audio in all, and these are ${Math.round(voiceTotal * 10) / 10} s: trim them.`);
  }
  /** @type {Array<Record<string, unknown>>} */
  const content = [{ type: 'text', text: prompt }];
  if (first) {
    content.push({ type: 'image_url', image_url: { url: await mediaUrl(first, 'first-frame', 'image', ctx) }, role: 'first_frame' });
    if (last) content.push({ type: 'image_url', image_url: { url: await mediaUrl(last, 'last-frame', 'image', ctx) }, role: 'last_frame' });
  }
  for (const src of refs) content.push({ type: 'image_url', image_url: { url: await mediaUrl(src, 'input-reference', 'image', ctx) }, role: 'reference_image' });
  for (const src of clips) content.push({ type: 'video_url', video_url: { url: await mediaUrl(src, 'video', 'video', ctx) }, role: 'reference_video' });
  for (const src of voices) content.push({ type: 'audio_url', audio_url: { url: await mediaUrl(src, 'voice', 'audio', ctx) }, role: 'reference_audio' });
  const body = JSON.stringify({ model, content, resolution: H3_SIZES[resolution] ?? resolution, duration: seconds, ...(ratio ? { ratio } : {}) });
  if (Buffer.byteLength(body) > H3_BODY_BYTES) {
    throw new Error(`MiniMax-Video-H3 takes requests of at most ${Math.round(H3_BODY_BYTES / 1024 / 1024)} MB with files inline: these files are larger. Use smaller or fewer files.`);
  }
  return { body, prompt, seconds, resolution, first, last, refs, clips, voices, said };
}

/** The ids a charge can be checked with. @param {any} answer @param {Route['kind']} kind @returns {string} */
const idsIn = (answer, kind) => [text(answer?.request_id), text(kind === 'video' ? answer?.task?.id ?? answer?.task_id : answer?.task_id)].filter(Boolean).join(', ');
/** A job's state: the image job's `status`, the video job's `task.status`. @param {any} answer @param {Route['kind']} kind @returns {string} */
const jobStatus = (answer, kind) => text(kind === 'video' ? answer?.task?.status : answer?.status);
/** Why a job failed. @param {any} answer @param {Route['kind']} kind */
const jobFailure = (answer, kind) => kind === 'video'
  ? text(answer?.task?.error?.message ?? answer?.task?.error?.code ?? answer?.error?.message ?? answer?.error?.type ?? answer?.message)
  : text(answer?.error?.message ?? answer?.error?.code ?? answer?.message);
/** States a run cannot go on from, including a task interrupted before it finished (or expired, for a video job). */
const failed = (/** @type {string} */ status, /** @type {Route['kind']} */ kind) => (kind === 'video' ? /^(failed|cancelled|expired)$/i : /^(failed|cancelled|incomplete)$/i).test(status);
/** A job that is done: `completed` for an image, `succeeded` for a video. */
const done = (/** @type {string} */ status, /** @type {Route['kind']} */ kind) => (kind === 'video' ? /^succeeded$/i : /^completed$/i).test(status);

/** Say what a refusal or failure said, with the ids that let the person reconcile a charge. @param {any} answer @param {Route['kind']} kind */
function checkAnswer(answer, kind) {
  const status = jobStatus(answer, kind);
  if (failed(status, kind)) {
    const where = idsIn(answer, kind) ? ` (${idsIn(answer, kind)})` : '';
    throw new Error(`${NAME} could not make it: ${jobFailure(answer, kind) || status}${where}.`);
  }
}

/** The address of the file the job made. @param {any} answer @param {Route['kind']} kind @returns {string} */
const urlOf = (answer, kind) => text(kind === 'video' ? answer?.task?.content?.url : answer?.data?.[0]?.url);

/**
 * Submit the job, then wait for its task to finish.
 * @param {RunContext} ctx @param {Route} route @param {Record<string, unknown> | string} body @returns {Promise<any>}
 */
async function ask(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const post = { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) };
  let answer = await (await call(NAME, `${base}${route.path}`, post, ctx)).json();
  const task = text(answer?.task_id);
  if (!task) {
    const ids = idsIn(answer, route.kind);
    throw new Error(`${NAME} did not take the request: ${jobFailure(answer, route.kind) || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
  }
  await ctx.checkpoint?.({ task });
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) answer = await (await call(NAME, `${base}${route.query}${resumed}`, { headers }, ctx)).json();
  for (let tries = 0; tries < 400; tries++) {
    const status = jobStatus(answer, route.kind);
    if (done(status, route.kind)) return answer;
    if (failed(status, route.kind)) {
      const ids = idsIn(answer, route.kind);
      throw new Error(`${NAME} could not make it: ${jobFailure(answer, route.kind) || status}${ids ? ` (${ids})` : ''}.`);
    }
    await sleep(polling.ms, ctx.signal);
    answer = await (await call(NAME, `${base}${route.query}${task}`, { headers }, ctx)).json();
  }
  throw new Error(`${NAME} did not finish making it.`);
}

/**
 * A clip: MiniMax H3 (content array, 768P or 2K, 4 to 15 s), WAND-Vega-Video-1.0-Lite (content array, 768P–4K, 4 to
 * 15 s) or hy-video-v1.5 (words or one picture, 5 s, 720p). Each is a job submitted to its guide's endpoint, waited for
 * until succeeded, and its clip fetched to `assets/video/<out>.mp4`.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeVideo(model, args, ctx) {
  if (model === HY_VIDEO_MODEL || model === WAND_VIDEO_MODEL) {
    const request = model === HY_VIDEO_MODEL ? await hyVideoRequest(model, args, ctx) : await wandVideoRequest(model, args, ctx);
    const { answer } = await askVideo(ctx, routeOf(model), request.body);
    const url = text(model === HY_VIDEO_MODEL
      ? (Array.isArray(answer?.videos) ? answer.videos[0]?.url : '')
      : answer?.content?.video_url);
    return await landVideo(model, args, ctx, request, answer, url);
  }
  const request = await videoRequest(model, args, ctx);
  const answer = await ask(ctx, routeOf(model), request.body);
  checkAnswer(answer, 'video');
  const url = urlOf(answer, 'video');
  if (!url) throw new Error(`${NAME} answered without the video it was asked to make.`);
  const path = landing('video', args.out, 'mp4');
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? number(answer?.task?.duration) ?? request.seconds;
  const size = facts?.w && facts.h ? { w: facts.w, h: facts.h } : {};
  const taskId = text(answer?.task?.id) || text(answer?.task_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, dur, hasAudio: true, from: {
      mode: 'generate', prompt: request.prompt, provider: 'tokenhub', model, resolution: request.resolution, sec: dur,
      ...(request.first ? { firstFrame: request.first } : {}), ...(request.last ? { lastFrame: request.last } : {}),
      ...(request.refs.length ? { refs: request.refs } : {}),
      ...(request.clips.length > 1 ? { clips: request.clips } : request.clips.length ? { clip: request.clips[0] } : {}),
      ...(request.voices.length > 1 ? { voices: request.voices } : request.voices.length ? { voice: request.voices[0] } : {}),
    } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, ...(size.w ? { width: size.w, height: size.h } : {}), hasAudio: true,
      resolution: request.resolution, ...(taskId ? { taskId } : {}), ...notes(request.said) },
    cost: billedBy(NAME),
  };
}

/** The ids a music answer can be reconciled with: the trace of the task and the request's id. @param {any} answer @returns {string} */
const musicIds = (answer) => [text(answer?.trace_id), text(answer?.request_id)].filter(Boolean).join(', ');

/**
 * A MiniMax-Music-v3.0 track: one synchronous request with the prompt as the music description and `lyrics_optimizer`
 * (the guide's auto-written lyrics from the prompt; OpenFilm's music verb gives only a prompt). The answer's
 * `data.audio` is a link valid 12 hours and `extra_info.music_duration` its length in ms. `base_resp.status_code` other
 * than 0 fails even on HTTP 200 (1008 is the account's balance; the rest are refusals, not uncertain charges).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeMusic(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > MUSIC_PROMPT_MAX) {
    throw new Error(`--prompt: MiniMax-Music-v3.0 takes prompts of at most ${MUSIC_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const path = landing('audio/music', args.out, 'mp3');
  const said = [];
  const sec = number(args.sec);
  if (sec !== null) said.push('--sec: MiniMax-Music-v3.0 has no length setting: a track is as long as it makes it');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_MUSIC.path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model, prompt, lyrics_optimizer: true, output_format: 'url', audio_setting: { format: 'mp3' } }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const bad = number(refused?.base_resp?.status_code);
    if (bad !== null) {
      await response.body?.cancel();
      if (bad === 1008) throw noBalance(NAME);
      const ids = musicIds(refused);
      throw Object.assign(new Error(`${NAME} could not make it: ${text(refused?.base_resp?.status_msg) || bad}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the music it was asked to make.`);
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) throw noBalance(NAME);
    const ids = musicIds(answer);
    throw Object.assign(new Error(`${NAME} could not make it: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.error) {
    const ids = musicIds(answer);
    const why = text(answer.error.message ?? answer.error.code ?? answer.error.type) || 'error';
    throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const url = text(answer?.data?.audio);
  if (!url) throw new Error(`${NAME} answered without the music it was asked to make.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a music file address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const ms = number(answer?.extra_info?.music_duration);
  const bitrate = number(answer?.extra_info?.bitrate);
  const measured = bytes ? mp3Seconds(bytes, bitrate && bitrate > 0 ? bitrate / 1000 : 128) : null;
  const dur = ms !== null && ms > 0 ? round(ms / 1000) : measured ?? 0;
  const trace = text(answer?.trace_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'audio/mpeg' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', dur, from: { mode: 'generate', prompt, ...(sec !== null ? { sec } : {}), provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, ...(trace ? { traceId: trace } : {}), ...notes(said) },
    cost: billedBy(NAME),
  };
}

/** The ids a custom-model-ll answer can be reconciled with: the gateway's, the request's and the sound task's. @param {any} answer @returns {string} */
const llIds = (answer) => [...new Set([text(answer?.RequestId), text(answer?.request_id), text(answer?.TaskInfo?.TaskId)].filter(Boolean))].join(', ');

/**
 * The refusal in a custom-model-ll answer: the gateway's `Code` / `Message`, the shared gateway `error` object, or a
 * failed `TaskInfo.Status`; null when the answer is not a refusal. The rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function llRefusal(answer, what) {
  const ids = llIds(answer);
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
    const why = typeof error === 'string' ? error : text(error?.message) || text(error?.message_zh) || text(error?.code) || text(error?.type) || 'error';
    return Object.assign(new Error(`${NAME} ${what}: ${why}${suffix}.`), { rejected: true });
  }
  const status = text(answer?.TaskInfo?.Status);
  if (/^(failed|cancelled|canceled)$/i.test(status)) {
    return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.TaskInfo?.TaskMessage) || status}${suffix}.`), { rejected: true });
  }
  return null;
}

/**
 * A custom-model-ll sound effect: one synchronous request with the prompt as `text`, the asked length as
 * `duration_seconds` (0.5 to 30; left out to let the model infer it) and `output_format: "mp3_44100_128"`. The answer's
 * `TaskInfo.Res.MusicUrl` is a signed link valid about 12 hours and `TaskInfo.Res.AudioDurationMs` its length in ms;
 * `Code` other than 0 fails even on HTTP 200, as does a failed `TaskInfo.Status`. The guide's optional `prompt_influence`
 * and `loop` are not asked by OpenFilm's sound-effect verb.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeSfx(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  const asked = number(args.sec);
  const sec = asked === null ? null : clamp(asked, 0.5, 30);
  const path = landing('audio/sfx', args.out, 'mp3');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${LL_SOUND.path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model, text: prompt, ...(sec !== null ? { duration_seconds: sec } : {}), output_format: 'mp3_44100_128' }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const refusal = refused ? llRefusal(refused, 'could not make it') : null;
    if (refusal) { await response.body?.cancel(); throw refusal; }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the sound effect it was asked to make.`);
  const refusal = llRefusal(answer, 'could not make it');
  if (refusal) throw refusal;
  const info = answer.TaskInfo;
  if (!info || !/^success$/i.test(text(info.Status))) {
    throw new Error(`${NAME} answered without the sound effect it was asked to make.`);
  }
  const url = text(info?.Res?.MusicUrl);
  if (!url) throw new Error(`${NAME} answered without the sound effect it was asked to make.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a sound effect file address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const ms = number(info?.Res?.AudioDurationMs);
  const measured = bytes ? mp3Seconds(bytes, 128) : null;
  const dur = ms !== null && ms > 0 ? round(ms / 1000) : measured ?? 0;
  const taskId = text(info?.TaskId);
  const requestId = text(answer?.request_id) || text(answer?.RequestId);
  return {
    files: ctx.handOff ? [{ path, url, type: 'audio/mpeg' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', dur, from: { mode: 'generate', prompt, ...(asked !== null ? { sec: asked } : {}), provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/** The ids a voice-over answer can be reconciled with: the trace of the session and the request's id. @param {any} answer @returns {string} */
const answerIds = (answer) => [text(answer?.trace_id), text(answer?.request_id)].filter(Boolean).join(', ');

/**
 * The word entries in a subtitle file: MiniMax writes them per word (`word` or `text` with `time_begin` and `time_end`
 * in ms), either a flat list or under each sentence's `timestamped_words`.
 * @param {unknown} payload @returns {any[]}
 */
function wordEntries(payload) {
  if (Array.isArray(payload)) {
    const nested = payload.flatMap((entry) => Array.isArray(entry?.timestamped_words) ? entry.timestamped_words : []);
    if (nested.length || payload.some((entry) => Array.isArray(entry?.timestamped_words))) return nested;
    return payload;
  }
  if (!payload || typeof payload !== 'object') return [];
  const map = /** @type {Record<string, any>} */ (payload);
  if (Array.isArray(map.timestamped_words)) return map.timestamped_words;
  for (const key of ['subtitle', 'data']) {
    if (map[key]) {
      const found = wordEntries(map[key]);
      if (found.length) return found;
    }
  }
  return [];
}

/**
 * The word timings of a MiniMax-Speech-2.8-HD answer: `data.subtitle.timestamped_words` when the gateway sent them
 * inline, else the JSON file `data.subtitle_file` links to (the guide's word-level subtitle, milliseconds). A subtitle
 * that cannot be read leaves the audio without word timings rather than losing it.
 * @param {any} answer @param {RunContext} ctx
 * @returns {Promise<{ token: string, start: number, end: number }[]>}
 */
async function subtitleWords(answer, ctx) {
  const data = answer?.data;
  if (!data || typeof data !== 'object') return [];
  /** @type {any[] | null} */
  let entries = Array.isArray(data.subtitle?.timestamped_words) ? data.subtitle.timestamped_words : null;
  if (!entries) {
    const link = text(data.subtitle_file);
    if (!link || !/^https?:\/\//i.test(link)) return [];
    const got = await download(NAME, link, ctx).catch((error) => {
      if (ctx.signal.aborted) throw error;
      return null;
    });
    if (!got) return [];
    try {
      entries = wordEntries(JSON.parse(Buffer.from(got.bytes.buffer, got.bytes.byteOffset, got.bytes.byteLength).toString('utf8')));
    } catch {
      return [];
    }
  }
  if (!entries) return [];
  /** @type {{ token: string, start: number, end: number }[]} */
  const words = [];
  for (const item of entries) {
    const token = text(item?.word) || text(item?.text);
    const begin = number(item?.time_begin);
    if (!token || begin === null || begin < 0) continue;
    const finish = number(item?.time_end);
    const start = round(begin / 1000);
    const end = round(Math.max(begin, finish !== null && finish >= begin ? finish : begin) / 1000);
    words.push({ token, start, end });
  }
  return words.sort((a, b) => a.start - b.start);
}

/**
 * A MiniMax cloned voice: the recording inline as Base64 in `audio_data`, with the guide's fixed `model`
 * `minimax-voice-clone` and the speech model as its preview `tts_model`. No preview `text` is sent, so nothing is
 * spoken or charged here (the guide charges a clone at its first speech). `base_resp.status_code` other than 0 fails
 * even on HTTP 200 (1008 is the account's balance; the rest are refusals, not uncertain charges).
 * @param {string} sample the recording's project path @param {string} ttsModel @param {RunContext} ctx
 * @returns {Promise<string>} the returned `voice_id`
 */
async function cloneVoice(sample, ttsModel, ctx) {
  const ext = extOfName(sample);
  if (!CLONE_EXT.includes(ext)) {
    throw new Error(`--voice-sample: MiniMax 音色复刻 takes mp3, m4a or wav recordings; ${sample} is not one.`);
  }
  const bytes = await ctx.read(sample);
  if (!bytes.length) throw new Error(`--voice-sample: ${sample} is empty.`);
  if (bytes.length > CLONE_MAX_BYTES) {
    throw new Error(`--voice-sample: MiniMax 音色复刻 takes recordings of at most 20 MB; ${sample} is ${Math.ceil(bytes.length / 1048576)} MB. Trim it, or use a smaller copy.`);
  }
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_CLONE_PATH}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model: CLONE_MODEL, audio_data: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64'), tts_model: ttsModel }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const bad = number(refused?.base_resp?.status_code);
    if (bad !== null) {
      await response.body?.cancel();
      if (bad === 1008) throw noBalance(NAME);
      const ids = answerIds(refused);
      throw Object.assign(new Error(`${NAME} could not clone the voice: ${text(refused?.base_resp?.status_msg) || bad}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without a voice id.`);
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) throw noBalance(NAME);
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not clone the voice: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.error) {
    const ids = answerIds(answer);
    const why = text(answer.error.message ?? answer.error.code ?? answer.error.type) || 'error';
    throw Object.assign(new Error(`${NAME} could not clone the voice: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.input_sensitive === true) {
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not clone the voice: the recording was flagged as sensitive${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const voiceId = text(answer?.voice_id) || text(answer?.data?.voice_id);
  if (!voiceId) throw new Error(`${NAME} answered without a voice id.`);
  return voiceId;
}

/** The guide's cap for the voice-clone preview line (characters). */
const CLONE_TEXT_MAX = 1000;

/**
 * A voice MiniMax already made (and may have charged for) whose preview did not come: the error carries the voice as
 * the receipt would (`voiceMade`), so Studio still keeps it, and says its voice id and the answer's ids.
 * @param {any} answer @param {string} voiceId @param {string} model @param {'cloned' | 'designed'} done @param {string} why
 */
function voiceWithout(answer, voiceId, model, done, why) {
  const ids = answerIds(answer);
  const keep = (/** @type {string} */ name) => answer?.[name] && typeof answer[name] === 'object' ? { [name]: answer[name] } : {};
  const traceId = text(answer?.trace_id);
  const requestId = text(answer?.request_id);
  return Object.assign(new Error(`${NAME} ${done} the voice (voice_id ${voiceId}${ids ? `, ${ids}` : ''}), but ${why}.`), {
    voiceMade: { provider: 'tokenhub', model, voice_id: voiceId, input_sensitive: false, ...keep('extra_info'), ...keep('usage'), ...keep('base_resp'),
      ...(traceId ? { trace_id: traceId } : {}), ...(requestId ? { request_id: requestId } : {}) },
  });
}

/**
 * The preview of a voice just made, fetched from its link; one that cannot be fetched loses not the voice (voiceWithout).
 * @param {any} answer @param {string} voiceId @param {string} model @param {'cloned' | 'designed'} done @param {string} link @param {RunContext} ctx
 */
async function previewOf(answer, voiceId, model, done, link, ctx) {
  try { return await download(NAME, link, ctx); }
  catch (e) { throw voiceWithout(answer, voiceId, model, done, `its preview audio could not be fetched: ${e instanceof Error ? e.message : String(e)}`); }
}

/**
 * A MiniMax voice clone of its own (the 音色复刻 guide): the recording inline as Base64 in `audio_data`, the fixed
 * `model`, the speech model as `tts_model`, the person's preview line as `text` (spoken in the new voice and returned
 * as `demo_audio`, billed as speech synthesis) and `output_format: "url"` so the preview is a link to fetch here at
 * once (a link lasts 24 h). The returned `voice_id`, `demo_audio`, `extra_info`, `usage`, `base_resp` and any ids are
 * kept: the voice library saves them with the voice. `base_resp.status_code` other than 0 fails even on HTTP 200 (1008
 * is the account's balance; the rest are refusals, not uncertain charges).
 * @param {string} ttsModel the preview speech model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeClone(ttsModel, args, ctx) {
  const sample = needed(args, 'src');
  const ext = extOfName(sample);
  if (!CLONE_EXT.includes(ext)) {
    throw new Error(`--src: MiniMax 音色复刻 takes mp3, m4a or wav recordings; ${sample} is not one.`);
  }
  const bytes = await ctx.read(sample);
  if (!bytes.length) throw new Error(`--src: ${sample} is empty.`);
  if (bytes.length > CLONE_MAX_BYTES) {
    throw new Error(`--src: MiniMax 音色复刻 takes recordings of at most 20 MB; ${sample} is ${Math.ceil(bytes.length / 1048576)} MB. Trim it, or use a smaller copy.`);
  }
  const said = needed(args, 'text');
  if (said.length > CLONE_TEXT_MAX) {
    throw new Error(`--text: a voice-clone preview line is at most ${CLONE_TEXT_MAX} characters; this one has ${said.length}.`);
  }
  const path = landing('audio/clone', args.out, 'mp3');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_CLONE_PATH}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model: CLONE_MODEL, audio_data: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64'),
      tts_model: ttsModel, text: said, output_format: 'url' }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const bad = number(refused?.base_resp?.status_code);
    if (bad !== null) {
      await response.body?.cancel();
      if (bad === 1008) throw noBalance(NAME);
      const ids = answerIds(refused);
      throw Object.assign(new Error(`${NAME} could not clone the voice: ${text(refused?.base_resp?.status_msg) || bad}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without a voice id.`);
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) throw noBalance(NAME);
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not clone the voice: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.error) {
    const ids = answerIds(answer);
    const why = text(answer.error.message ?? answer.error.code ?? answer.error.type) || 'error';
    throw Object.assign(new Error(`${NAME} could not clone the voice: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.input_sensitive === true) {
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not clone the voice: the recording was flagged as sensitive${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const voiceId = text(answer?.voice_id) || text(answer?.data?.voice_id);
  if (!voiceId) throw new Error(`${NAME} answered without a voice id.`);
  const link = text(answer?.demo_audio);
  if (link && !/^https?:\/\//i.test(link)) throw voiceWithout(answer, voiceId, ttsModel, 'cloned', 'its preview audio has no web address');
  if (!link) throw voiceWithout(answer, voiceId, ttsModel, 'cloned', 'it answered without the preview audio it was asked to make');
  const got = await previewOf(answer, voiceId, ttsModel, 'cloned', link, ctx);
  const ms = number(answer?.extra_info?.audio_length);
  const extra = answer?.extra_info && typeof answer.extra_info === 'object' ? answer.extra_info : undefined;
  const usage = answer?.usage && typeof answer.usage === 'object' ? answer.usage : undefined;
  const baseResp = answer?.base_resp && typeof answer.base_resp === 'object' ? answer.base_resp : undefined;
  const traceId = text(answer?.trace_id);
  const requestId = text(answer?.request_id);
  return {
    files: [{ path, bytes: new Uint8Array(got.bytes) }],
    index: [{ src: path, kind: 'sound', ...(ms !== null ? { dur: round(ms / 1000) } : {}), from: { mode: 'clone', src: sample, provider: 'tokenhub', model: ttsModel } }],
    receipt: { provider: 'tokenhub', model: ttsModel, voice_id: voiceId, demo_audio: path, ...(ms !== null ? { dur: round(ms / 1000) } : {}),
      input_sensitive: false, ...(extra ? { extra_info: extra } : {}), ...(usage ? { usage } : {}), ...(baseResp ? { base_resp: baseResp } : {}),
      ...(traceId ? { trace_id: traceId } : {}), ...(requestId ? { request_id: requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/** The guide's cap for the voice-design preview line (characters). */
const DESIGN_TEXT_MAX = 500;

/**
 * A MiniMax voice designed from words (the 音色设计 guide): the voice described in `prompt` (gender, age, timbre,
 * feeling, scene), a preview line in `preview_text` (at most 500 characters, spoken by the new voice and billed by
 * its characters) and `output_format: "url"` so the preview is a link to fetch here at once (a link lasts 24 h); no
 * recording is sent. Answers `voice_id` and `trial_audio`. The design fee is billed when the voice first speaks; a
 * designed voice unused for 7 days is removed by the service. `base_resp.status_code` other than 0 fails even on
 * HTTP 200 (1008 is the account's balance; the rest are refusals, not uncertain charges).
 * @param {string} model the guide's fixed `minimax-voice-design` @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeDesign(model, args, ctx) {
  const said = needed(args, 'prompt');
  const line = needed(args, 'text');
  if (line.length > DESIGN_TEXT_MAX) {
    throw new Error(`--text: a voice-design preview line is at most ${DESIGN_TEXT_MAX} characters; this one has ${line.length}.`);
  }
  const path = landing('audio/design', args.out, 'mp3');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_DESIGN_PATH}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model, prompt: said, preview_text: line, output_format: 'url' }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const bad = number(refused?.base_resp?.status_code);
    if (bad !== null) {
      await response.body?.cancel();
      if (bad === 1008) throw noBalance(NAME);
      const ids = answerIds(refused);
      throw Object.assign(new Error(`${NAME} could not design the voice: ${text(refused?.base_resp?.status_msg) || bad}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without a voice id.`);
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) throw noBalance(NAME);
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not design the voice: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.error) {
    const ids = answerIds(answer);
    const why = text(answer.error.message ?? answer.error.code ?? answer.error.type) || 'error';
    throw Object.assign(new Error(`${NAME} could not design the voice: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  if (answer?.input_sensitive === true) {
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not design the voice: the description was flagged as sensitive${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const voiceId = text(answer?.voice_id) || text(answer?.data?.voice_id);
  if (!voiceId) throw new Error(`${NAME} answered without a voice id.`);
  const link = text(answer?.trial_audio);
  if (!link) throw voiceWithout(answer, voiceId, model, 'designed', 'it answered without the preview audio it was asked to make');
  if (!/^https?:\/\//i.test(link)) throw voiceWithout(answer, voiceId, model, 'designed', 'its preview audio has no web address');
  const got = await previewOf(answer, voiceId, model, 'designed', link, ctx);
  const ms = number(answer?.extra_info?.audio_length);
  const extra = answer?.extra_info && typeof answer.extra_info === 'object' ? answer.extra_info : undefined;
  const usage = answer?.usage && typeof answer.usage === 'object' ? answer.usage : undefined;
  const baseResp = answer?.base_resp && typeof answer.base_resp === 'object' ? answer.base_resp : undefined;
  const traceId = text(answer?.trace_id);
  const requestId = text(answer?.request_id);
  return {
    files: [{ path, bytes: new Uint8Array(got.bytes) }],
    index: [{ src: path, kind: 'sound', ...(ms !== null ? { dur: round(ms / 1000) } : {}),
      from: { mode: 'design', prompt: said, provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, voice_id: voiceId, trial_audio: path, ...(ms !== null ? { dur: round(ms / 1000) } : {}),
      input_sensitive: false, ...(extra ? { extra_info: extra } : {}), ...(usage ? { usage } : {}), ...(baseResp ? { base_resp: baseResp } : {}),
      ...(traceId ? { trace_id: traceId } : {}), ...(requestId ? { request_id: requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/**
 * A MiniMax-Speech-2.8-HD voice-over: one synchronous request with the line, its voice (`voice_setting.voice_id`, as
 * the guide names it: MiniMax's system, cloned or designed voices) and word-level subtitles asked, `output_format:
 * "url"` for the audio (a link valid 24 hours) and `extra_info.audio_length` its length in ms. `data.subtitle_file` is
 * fetched for the word timings that become the WebVTT beside the file. `base_resp.status_code` other than 0 fails even
 * on HTTP 200 (1008 is the account's balance; the rest are refusals, not uncertain charges). With `--voice-sample`
 * the recording is cloned first and its returned voice id speaks the line.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeTts(model, args, ctx) {
  const said = needed(args, 'text');
  if (said.length >= TTS_TEXT_MAX) {
    throw new Error(`--text: MiniMax-Speech-2.8-HD takes text shorter than ${TTS_TEXT_MAX} characters; this one has ${said.length}.`);
  }
  const path = landing('audio/vo', args.out, 'mp3');
  const sample = text(args['voice-sample']);
  const voice = sample ? await cloneVoice(sample, model, ctx) : needed(args, 'voice');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_TTS.path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({ model, text: said, voice_setting: { voice_id: voice }, audio_setting: { format: 'mp3', bitrate: 128000 },
      subtitle_enable: true, subtitle_type: 'word', output_format: 'url' }),
  }, ctx, { keep: [400, 422, 429] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const bad = number(refused?.base_resp?.status_code);
    if (bad !== null) {
      await response.body?.cancel();
      if (bad === 1008) throw noBalance(NAME);
      const ids = answerIds(refused);
      throw Object.assign(new Error(`${NAME} could not make it: ${text(refused?.base_resp?.status_msg) || bad}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the voice-over it was asked to make.`);
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) throw noBalance(NAME);
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not make it: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const status = text(answer?.status);
  if (answer?.error || (status && !/^completed$/i.test(status))) {
    const why = text(answer?.error?.message ?? answer?.error?.code ?? answer?.error?.type ?? answer?.message) || status || 'error';
    const ids = answerIds(answer);
    throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
  const url = text(answer?.data?.audio);
  if (!url) throw new Error(`${NAME} answered without the voice-over it was asked to make.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without an audio file address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const ms = number(answer?.extra_info?.audio_length);
  const bitrate = number(answer?.extra_info?.bitrate);
  const measured = bytes ? mp3Seconds(bytes, bitrate && bitrate > 0 ? bitrate / 1000 : 128) : null;
  const dur = ms !== null && ms > 0 ? round(ms / 1000) : measured ?? 0;
  const words = await subtitleWords(answer, ctx);
  const trace = text(answer?.trace_id);
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'audio/mpeg' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', dur, text: said, voice, ...(words.length ? { words } : {}),
      from: { mode: 'synth', text: said, voice, provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, voice, words: words.length,
      ...(trace ? { traceId: trace } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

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

/**
 * WAND-Dubbing-STS-V1 voice changing: a job submitted with `model`, `input_url` (a public http/https recording or a
 * video with sound, kept reachable while the job runs; inline Base64 is refused for sts) and `voice_id` (a voice of the
 * account), then polled at `/v1/wand/dubbing/tasks/<id>` until `status` is `completed`; `output.result_url` is an MP3
 * (44.1 kHz, mono, 64 kbps) fetched to `assets/audio/vo/<out>.mp3`. The guide's `usage.duration` is the billed seconds
 * (the input's length rounded up); the file's length is measured from the MP3 when it is fetched. A project file has a
 * public address only when the run can give one (`ctx.link`), so with the person's own key it cannot reach one on this
 * computer. A recording given with `--voice-sample` is cloned with MiniMax voice clone first, and its returned
 * `voice_id` changes the voice.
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
  const sample = text(args['voice-sample']);
  if (!sample) needed(args, 'voice');
  const path = landing('audio/vo', args.out, 'mp3');
  const inputUrl = text(await ctx.link(src));
  if (!/^https?:\/\//i.test(inputUrl)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
  const voice = sample ? await cloneVoice(sample, MODELS.tts[0].id, ctx) : text(args.voice);
  const named = sample ? text(args.voice) || 'sample' : voice;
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
    index: [{ src: path, kind: 'audio', dur, voice: named, from: { mode: 'sts', src, ...part, voice: named, provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, voice: named, of: src, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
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
 * The account's voices (the MiniMax 音色管理 guide, §7.1): POST /v1/wand/minimax-tts/resource/voice_query, free.
 * The guide's filters go as the body asks, only when given; an empty body lists every voice of the account. Each
 * voice is given in the fields every service's voices take: { voiceId, name, language, gender, description }; the
 * prompt searches names, descriptions, labels and scenes here (the query takes no full-text term), with the others
 * shown when nothing matches, as other services do. Notes say the voice-slot quota, when more voices matched than
 * `--limit` shows, and that cloned and designed voices join the list only after their first voice-over.
 * @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function voices(args, ctx) {
  const asked = text(args.for).toLowerCase();
  if (asked && asked !== 'tts' && asked !== 'sts') throw new Error(`--for: ${NAME} takes tts or sts; ${asked} is not one.`);
  if (asked === 'sts') return await dubbingVoices(args, ctx);
  const limit = clamp(Math.round(number(args.limit) ?? 5), 1, 100);
  const voiceId = text(args['voice-id']);
  const voiceType = text(args['voice-type']).toLowerCase();
  const voiceName = text(args['voice-name']);
  const description = text(args.description);
  const genderAsked = text(args.gender).toLowerCase();
  const gender = genderAsked ? VOICE_GENDERS[genderAsked] : '';
  const age = text(args.age).toLowerCase();
  /* the guide filters by language codes ("zh", "en"): a region's code (zh-CN) narrows by its language */
  const language = text(args.language).toLowerCase().split(/[-_]/)[0];
  const labels = list(args.labels);
  const scenes = list(args.scenes);
  if (voiceType && !VOICE_TYPES.includes(voiceType)) throw new Error(`--voice-type: ${NAME} takes ${VOICE_TYPES.join(', ')}; ${voiceType} is not one.`);
  if (age && !VOICE_AGES.includes(age)) throw new Error(`--age: ${NAME} takes ${VOICE_AGES.join(', ')}; ${age} is not one.`);
  if (genderAsked && !gender) throw new Error(`--gender: ${NAME} takes m, f or unknown; ${genderAsked} is not one.`);
  /** @type {Record<string, unknown>} */
  const query = {
    ...(voiceId ? { voice_id: voiceId } : {}),
    ...(voiceType ? { voice_type: voiceType } : {}),
    ...(voiceName ? { voice_name: voiceName } : {}),
    ...(description ? { description } : {}),
    ...(gender ? { gender } : {}),
    ...(age ? { age } : {}),
    ...(language ? { languages: [language] } : {}),
    ...(labels.length ? { labels } : {}),
    ...(scenes.length ? { scenes } : {}),
  };
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_VOICE_QUERY_PATH}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify(query),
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
  /** @type {string[]} */
  const said = [];
  const prompt = text(args.prompt);
  /** @type {{ voice: { voiceId: string, name: string, language: string | null, gender: string | null, description: string | null }, haystack: string }[]} */
  const entries = raw.flatMap((/** @type {any} */ voice) => {
    const id = text(voice?.voice_id);
    if (!id) return [];
    const name = text(voice?.name) || id;
    const about = text(voice?.description);
    const langs = list(voice?.languages);
    const sex = text(voice?.gender).toLowerCase();
    const tags = [...list(voice?.labels), ...list(voice?.scenes)];
    return [{
      voice: {
        voiceId: id,
        name,
        language: langs.join(', ') || null,
        gender: sex === 'male' ? 'm' : sex === 'female' ? 'f' : null,
        description: about || null,
      },
      haystack: [name, about, ...tags].join(' ').toLowerCase(),
    }];
  });
  const words = prompt.toLowerCase().split(/\s+/).filter(Boolean);
  let found = entries.filter((entry) => words.every((word) => entry.haystack.includes(word)));
  if (prompt && !found.length) {
    found = entries;
    said.push(`no voice matched "${prompt}"; these are others`);
  }
  const page = found.slice(0, limit);
  if (found.length > page.length) said.push(`${NAME} has ${found.length} voices matching; showing ${page.length} (use --limit to show more)`);
  if (!raw.length && (voiceType === 'clone' || voiceType === 'design')) {
    said.push('Cloned and designed voices are listed after they are first used for a voice-over.');
  }
  const slotLimit = number(answer.voice_slot?.limit);
  const slotUsed = number(answer.voice_slot?.used);
  const slotLeft = number(answer.voice_slot?.remaining);
  if (slotLimit !== null || slotUsed !== null || slotLeft !== null) {
    said.push(`${NAME} voice slots: ${slotUsed ?? '?'} used of ${slotLimit ?? '?'}, ${slotLeft ?? '?'} remaining.`);
  }
  return { files: [], index: [], receipt: { provider: 'tokenhub', voices: page.map((entry) => entry.voice), ...notes(said) } };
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

/** The ids an erase job can be reconciled with: its task's and the request's. @param {any} answer @returns {string} */
const eraseIds = (answer) => [...new Set([text(answer?.task_id), text(answer?.request_id), text(answer?.error?.request_id)].filter(Boolean))].join(', ');

/**
 * The refusal or failure in an erase answer (the guide's 统一错误码, on submitting or in the task), or null.
 * `InsufficientQuota` is the account's balance; a clip that could not be read, or one too large to send inline, says
 * what to do; the rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} src @param {string} what @returns {Error | null}
 */
function eraseRefusal(answer, src, what) {
  const error = answer?.error;
  const state = text(answer?.status);
  if (!error && !/^(failed|cancelled|canceled|expired)$/i.test(state)) return null;
  const code = typeof error === 'string' ? error : text(error?.code);
  const message = typeof error === 'object' ? text(error?.message) || text(error?.message_zh) : '';
  if (/^InsufficientQuota$/i.test(code) || /balance is insufficient/i.test(message)) return noBalance(NAME);
  const ids = eraseIds(answer);
  const suffix = ids ? ` (${ids})` : '';
  const why = /^SourceFileError$/i.test(code)
    ? `it could not download or decode ${src}. Check that the clip plays, or export it again as an MP4, then try again`
    : /^RequestTooLarge$/i.test(code)
      ? `${src} is too large to send from this computer (${Math.round(ERASE_BYTES / 1048576)} MB at most). Trim it, or export a smaller copy, then try again`
      : [code, message].filter(Boolean).join(': ') || state || 'error';
  return Object.assign(new Error(`${NAME} ${what}: ${why}${suffix}.`), { rejected: true });
}

/**
 * The clip as the 视频擦除 guide takes it: an address when the run can give one (`ctx.link`), else
 * `data:video/<type>;base64,` of at most 20 MB.
 * @param {string} src @param {RunContext} ctx @returns {Promise<string>}
 */
async function eraseInput(src, ctx) {
  const tooBig = () => new Error(`--src: ${NAME}'s video erase takes a clip of at most ${Math.round(ERASE_BYTES / 1048576)} MB from this computer; ${src} is larger. Trim it, or export a smaller copy.`);
  if (ctx.link) {
    const url = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return url;
  }
  const size = ctx.inputSize?.(src);
  if (size !== undefined && size > ERASE_BYTES) throw tooBig();
  const bytes = await ctx.read(src);
  if (bytes.length > ERASE_BYTES) throw tooBig();
  return `data:${ERASE_MIME[extOfName(src)] ?? 'video/mp4'};base64,${Buffer.from(bytes).toString('base64')}`;
}

/**
 * WAND-EraseVibe+ video erase (the 视频擦除 guide): POST /v1/wand/tool/video-erase with `video_url` (a public address,
 * or the clip inline) and `version` (`1.0-lite`, subtitles only; `1.0-premium`, watermarks and other overlays too)
 * answers a `task_id`; GET /v1/wand/tool/video-erase/tasks/<task_id> is asked every few seconds until `status` is
 * `completed`, and `output.file_url` (valid 24 hours) is the clip, fetched to `assets/video/<out>.mp4`. What to erase
 * is found by the model: no position is sent. The job is kept with the run as it is taken (`checkpoint`), so a run
 * started again (`resume`) waits for it instead of submitting it again.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeErase(model, args, ctx) {
  const src = needed(args, 'src');
  const version = ERASE_VERSIONS[model];
  if (!version) throw new Error(`${NAME} has no erase model ${model}.`);
  const path = landing('video', args.out, 'mp4');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const what = 'could not erase the clip';
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${WAND_ERASE.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the erase task.`);
    return body;
  };
  /** @type {any} */
  let answer;
  let task = ctx.resume ? text(/** @type {any} */ (ctx.resume).task) : '';
  if (task) {
    answer = await poll(task);
  } else {
    const response = await call(NAME, `${base}${WAND_ERASE.path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ video_url: await eraseInput(src, ctx), version }),
    }, ctx, { keep: [400, 402, 404, 413, 422, 429] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? eraseRefusal(refused, src, what) : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the erase request: no task id was answered.`);
    const refused = eraseRefusal(answer, src, what);
    if (refused) throw refused;
    task = text(answer.task_id) || text(answer.id);
    if (!task) {
      const ids = eraseIds(answer);
      throw new Error(`${NAME} did not take the erase request: no task id${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
  }
  /* premium takes long: about an hour of asking before it is given up */
  for (let tries = 0; ; tries++) {
    if (/^completed$/i.test(text(answer?.status))) break;
    const failedNow = eraseRefusal(answer, src, what);
    if (failedNow) throw failedNow;
    if (tries >= 1200) throw new Error(`${NAME} did not finish erasing the clip.`);
    await sleep(polling.ms, ctx.signal);
    answer = await poll(task);
  }
  const url = text(answer?.output?.file_url);
  if (!url) throw new Error(`${NAME} answered without the erased clip.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without an erased clip address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? null;
  const size = facts?.w && facts.h ? { w: facts.w, h: facts.h } : {};
  const taskId = text(answer?.task_id) || task;
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, ...(dur !== null ? { dur } : {}), from: { mode: 'erase', src, provider: 'tokenhub', model, version } }],
    receipt: { provider: 'tokenhub', model, src: path, of: src, ...(dur !== null ? { dur } : {}), ...(size.w ? { width: size.w, height: size.h } : {}),
      version, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/** The ids a dubbing job can be reconciled with: its task's and the request's. @param {any} answer @returns {string} */
const dubIds = (answer) => [...new Set([text(answer?.task_id), text(answer?.request_id), text(answer?.error?.request_id)].filter(Boolean))].join(', ');

/**
 * The refusal or failure in a dubbing answer (the guide's 统一错误码, on submitting or in the task), or null.
 * `InsufficientQuota` is the account's balance; a source that could not be read (or has no sound to translate) and one
 * too large to send inline say what to do; the rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} src @param {string} lang @param {string} what @returns {Error | null}
 */
function dubRefusal(answer, src, lang, what) {
  const error = answer?.error;
  const state = text(answer?.status);
  if (!error && !/^(failed|cancelled|canceled|expired)$/i.test(state)) return null;
  const code = typeof error === 'string' ? error : text(error?.code);
  const message = typeof error === 'object' ? text(error?.message) || text(error?.message_zh) : '';
  if (/^InsufficientQuota$/i.test(code) || /balance is insufficient/i.test(message)) return noBalance(NAME);
  const ids = dubIds(answer);
  const suffix = ids ? ` (${ids})` : '';
  const why = /^SourceFileError$/i.test(code)
    ? `it could not download or decode ${src}. Check that the clip plays and has sound to translate, or export it again as an MP4, then try again`
    : /^RequestTooLarge$/i.test(code)
      ? `${src} is too large to send from this computer (${Math.round(ERASE_BYTES / 1048576)} MB at most). Trim it, or export a smaller copy, then try again`
      : /^InvalidParameterValue\.DstLanguage$/i.test(code)
        ? `${NAME} does not dub into ${lang} (it takes ${DUB_LANGS.join(', ')})`
        : [code, message].filter(Boolean).join(': ') || state || 'error';
  return Object.assign(new Error(`${NAME} ${what}: ${why}${suffix}.`), { rejected: true });
}

/**
 * The clip as the 视频 AI 翻译配音 guide takes it: an address when the run can give one (`ctx.link`), else
 * `data:video/<type>;base64,` of at most 20 MB.
 * @param {string} src @param {RunContext} ctx @returns {Promise<string>}
 */
async function dubInput(src, ctx) {
  const tooBig = () => new Error(`--src: ${NAME}'s video dubbing takes a clip of at most ${Math.round(ERASE_BYTES / 1048576)} MB from this computer; ${src} is larger. Trim it, or export a smaller copy.`);
  if (ctx.link) {
    const url = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return url;
  }
  const size = ctx.inputSize?.(src);
  if (size !== undefined && size > ERASE_BYTES) throw tooBig();
  const bytes = await ctx.read(src);
  if (bytes.length > ERASE_BYTES) throw tooBig();
  return `data:${ERASE_MIME[extOfName(src)] ?? 'video/mp4'};base64,${Buffer.from(bytes).toString('base64')}`;
}

/**
 * WAND video AI dubbing and translation (the 视频 AI 翻译配音 guide): POST /v1/wand/tool/dubbing with `video_url` (a
 * public address, or the clip inline) and `dst_language` (`zh` or `en`) answers a `task_id`; GET
 * /v1/wand/tool/dubbing/tasks/<task_id> is asked every few seconds until `status` is `completed`, and
 * `output.file_url` (valid 24 hours) is fetched to `assets/video/<out>.mp4`. The source language is found by the
 * service and the model is its choice: no model is sent. The result keeps the clip's length and picture, only its
 * sound is spoken in the other language in the speaker's cloned voice. The job is kept with the run as it is taken
 * (`checkpoint`), so a run started again (`resume`) waits for it instead of submitting it again.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeDub(model, args, ctx) {
  const src = needed(args, 'src');
  const lang = text(args.lang);
  if (!DUB_LANGS.includes(lang)) throw new Error(`--lang: ${NAME}'s video dubbing takes ${DUB_LANGS.join(' or ')}; ${lang || 'none was given'}.`);
  if (!MODELS.dub.some((entry) => entry.id === model)) throw new Error(`${NAME} has no dub model ${model}.`);
  const path = landing('video', args.out, 'mp4');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const what = 'could not dub the clip';
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${WAND_DUB.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the dubbing task.`);
    return body;
  };
  /** @type {any} */
  let answer;
  let task = ctx.resume ? text(/** @type {any} */ (ctx.resume).task) : '';
  if (task) {
    if (text(/** @type {any} */ (ctx.resume).lang) && text(/** @type {any} */ (ctx.resume).lang) !== lang) task = '';
  }
  if (task) {
    answer = await poll(task);
  } else {
    const response = await call(NAME, `${base}${WAND_DUB.path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ video_url: await dubInput(src, ctx), dst_language: lang }),
    }, ctx, { keep: [400, 402, 404, 413, 422, 429] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? dubRefusal(refused, src, lang, what) : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the dubbing request: no task id was answered.`);
    const refused = dubRefusal(answer, src, lang, what);
    if (refused) throw refused;
    task = text(answer.task_id) || text(answer.id);
    if (!task) {
      const ids = dubIds(answer);
      throw new Error(`${NAME} did not take the dubbing request: no task id${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task, lang });
  }
  /* the guide asks to allow at least an hour of waiting: 1200 polls of 3 seconds */
  for (let tries = 0; ; tries++) {
    if (/^completed$/i.test(text(answer?.status))) break;
    const failedNow = dubRefusal(answer, src, lang, what);
    if (failedNow) throw failedNow;
    if (tries >= 1200) throw new Error(`${NAME} did not finish dubbing the clip.`);
    await sleep(polling.ms, ctx.signal);
    answer = await poll(task);
  }
  const url = text(answer?.output?.file_url);
  if (!url) throw new Error(`${NAME} answered without the dubbed clip.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a dubbed clip address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? null;
  const size = facts?.w && facts?.h ? { w: facts.w, h: facts.h } : {};
  const taskId = text(answer?.task_id) || task;
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, ...(dur !== null ? { dur } : {}), from: { mode: 'dub', src, provider: 'tokenhub', model, dst_language: lang } }],
    receipt: { provider: 'tokenhub', model, src: path, of: src, dst_language: lang, ...(dur !== null ? { dur } : {}), ...(size.w ? { width: size.w, height: size.h } : {}),
      ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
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
  clones: true,
  stsVoices: true,
  verbs: ['voice', 'image', 'video', 'tts', 'sts', 'clone', 'design', 'music', 'sfx', 'asr', 'erase', 'dub'],
  models: MODELS,
  /* what one of its video models makes as OpenFilm's service runs it (it can give files web addresses) */
  modelSpec: (/** @type {string} */ verb, /** @type {string} */ model) => (verb === 'video' ? videoModelSpec(model, true) : undefined),
  async run(verb, args, ctx) {
    if (verb === 'voice') return await voices(args, ctx);
    if (verb === 'tts') return await makeTts(modelOf(MODELS, 'tts', ctx), args, ctx);
    if (verb === 'sts') return await makeSts(modelOf(MODELS, 'sts', ctx), args, ctx);
    if (verb === 'clone') return await makeClone(modelOf(MODELS, 'clone', ctx), args, ctx);
    if (verb === 'design') return await makeDesign(modelOf(MODELS, 'design', ctx), args, ctx);
    if (verb === 'asr') return await makeAsr(modelOf(MODELS, 'asr', ctx), args, ctx);
    if (verb === 'music') return await makeMusic(modelOf(MODELS, 'music', ctx), args, ctx);
    if (verb === 'sfx') return await makeSfx(modelOf(MODELS, 'sfx', ctx), args, ctx);
    if (verb === 'video') return await makeVideo(modelOf(MODELS, 'video', ctx), args, ctx);
    if (verb === 'erase') return await makeErase(modelOf(MODELS, 'erase', ctx), args, ctx);
    if (verb === 'dub') return await makeDub(modelOf(MODELS, 'dub', ctx), args, ctx);
    if (verb !== 'image') throw new Error(`${NAME} does not do ${verb}.`);
    const model = modelOf(MODELS, 'image', ctx);
    if (model === HY_IMAGE_V3_MODEL || model === HY_IMAGE_V35_MODEL) return await makeHyImage(model, args, ctx);
    const route = routeOf(model);
    const answer = await ask(ctx, route, await imageBody(model, args, ctx));
    checkAnswer(answer, route.kind);
    return await landImage(model, args, ctx, urlOf(answer, route.kind), text(args.prompt));
  },
};

export default service(definition);
