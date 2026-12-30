// @ts-check
/**
 * Tencent Cloud TokenHub with the person's own key: WAND-Vega, Hy-Image, Vidu, Seedream, Kling, HiDream and MiniMax
 * image generation, MiniMax H3,
 * WAND-Vega-Video-1.0-Lite and hy-video-v1.5 video generation, MiniMax-Speech-2.8-HD, 2.8-Turbo, 2.6-HD, 2.6-Turbo, 02-HD
 * and 02-Turbo voice-over (the MiniMax 同步语音合成
 * guide), WAND-Dubbing-STS-V1 voice changing (the WAND AI 配音 guide, §2 换声), MiniMax-Music-v3.0 and v2.6 music
 * generation (the MiniMax 音乐生成 guide), Mureka-Music-v9 and v9.5 music generation (the Mureka 音乐生成 guide),
 * custom-model-ll sound effects and WAND-ASR-V1 transcription. One API key
 * (Authorization: Bearer), one base URL (https://tokenhub.tencentmaas.com; the intl/.cn sites are the same service in
 * another region). OPENFILM_TOKENHUB_URL points the gateway elsewhere (a proxy, a test server).
 *
 * A picture is a job. POST /v1/wand/vega-images/generations with a model, a prompt and optionally reference pictures
 * and a `${宽}x${高}` size answers a `task_id`; GET /v1/wand/vega-images/tasks/<task_id> is asked every few seconds
 * until its status is `completed`, and `data[0].url` is the picture. The guide names four WAND-Vega models, 1K / 2K /
 * 4K resolutions and eight shapes; OpenFilm's `--size` and `--ratio` become the W x H the request takes.
 *
 * The other image guides are adapted the same way, each to its own addresses and fields: Hy-Image-3.0 and
 * Hy-Image-3.5-preview and Hy-Image-3.5 are synchronous (prompt/size, or messages of text and references: 3, 20 and
 * 5); Vidu-Image-q2 is a job (`state = success`, `creations[0].url`, 1080p / 2K / 4K); Seedream-Image-v5.5 /
 * -v5.0-pro / -v5.0-flash / -v5.0-lite are synchronous (`images[]`, W x H built from the asked tier and shape since
 * the guide has no ratio field); Kling-Image-v3 / -o1 / -v3-omni / -v4 / -v4-long are jobs (task ids under `data`,
 * `task_result.images[]` or `data[].outputs[]`, reference pictures as URLs or raw Base64; v4-long is the ecommerce
 * detail page skill only) and HiDream-O1-Image-1.5 / -Edit-1.5 and MiniMax H3-Image / Highspeed are synchronous
 * (`/images/generations` or `/images/edits`, `/minimax-image/generation` or `/minimax-image/edits`, `data[0].url`).
 * Only the parameters OpenFilm's image verb gives are adapted (prompt, references, ratio and size); each guide's
 * other fields (n, seeds, watermarks, callbacks, prompt rewriting, masks, multi-picture results) are left out.
 *
 * A clip is a job too. POST /v1/wand/minimax-video-v2/generation with the `content` array (a text element, then for
 * frames-first_frame / last_frame, or reference_image / reference_video / reference_audio elements), a resolution
 * (768P or 2K) and a duration (4 to 15 s) answers a `task_id`; GET /v1/wand/minimax-video-v2/tasks/<task_id> is asked
 * every few seconds until `task.status` is `succeeded`, and `task.content.url` is the clip. Only `minimax-video-h3` is
 * listed here, with what the guide says it takes; the other MiniMax video models are not adapted.
 *
 * WAND-Vega-Previs-1.0 (the WAND 白模视频调用指南) is one of the video models. POST /v1/wand/videos/previs with
 * `model` (`wand-vega-previs-1.0-pro`, `-flash` or `-lite`), `contents` (one text element, then reference pictures as
 * `image_url` elements with `url`: a public web address, at most 30, no Base64 inline) and optionally
 * `settings.aspect_ratio` answers `task_id` and `request_id`; POST /v1/wand/videos/previs/query with `model` and
 * `task_id` is asked every few seconds until `status` is `success` or `failed`, and `video_url` is the clip (fetched to
 * `assets/video/<out>.mp4`); `blender_url` and `brief_url` go in the receipt when present. Length and resolution are
 * words in the prompt, not fields, so it takes no length or resolution setting; the guide's `blender_url` and
 * `settings.previous_task_id` (multi-round edits) are not adapted. Video-to-white-model (视频转白模, pro only) is the
 * same job submitted at POST /v1/wand/videos/previs/reconstruct with `contents` (one text element, then the source clip
 * as `{ type: 'video_url', url }`: a public web address, not Base64 inline) and queried at the same POST
 * /v1/wand/videos/previs/query; OpenFilm's `--video` chooses it for a Pro video, as the canvas does for a clip wired
 * into it.
 *
 * A track is one synchronous request. POST /v1/wand/minimax-music/generation with `model` (`minimax-music-v3.0` or
 * `minimax-music-v2.6`), `prompt` (the music description, at most 2000 characters), `output_format: "url"` and
 * `audio_setting` answers `data.audio` (a link valid 12 hours), `extra_info.music_duration` (ms) and
 * `base_resp.status_code` (0 on success; the guide's failures come there as well as in the HTTP status); the file is
 * fetched to `assets/audio/music/<out>.mp3`. Three ways to make it, as the guide takes them: the song's own words
 * (`--lyrics`, at most 3500 characters, sent as `lyrics`); none given, so `lyrics_optimizer: true` has the words
 * written from the prompt; or `--instrumental`, sent as `is_instrumental: true`, a track with no voice (no lyrics).
 * `--sample-rate` and `--bitrate` are `audio_setting`'s, and `--watermark` its `aigc_watermark: true`. The guide's hex
 * answer (`output_format: "hex"`) is not asked for: the link is fetched here at once.
 *
 * A Mureka-Music track (`mureka-music-v9`, `mureka-music-v9.5`; the Mureka 音乐生成 guide) is one synchronous request
 * too, to the address of how the song is made: POST /v1/wand/mureka-music/generation with the song's own `lyrics`
 * (at most 5000 characters), its style as `prompt` (at most 1024) and `gender` (`--singer`); POST
 * /v1/wand/mureka-music/easy-generation with `prompt` (at most 2000) and `styles` (`--style`, the guide's kinds of
 * music) when the words are written from it; or POST /v1/wand/mureka-music/instrumental-generation with `prompt` (at
 * most 1024) for a track with no voice. v9.5 takes `duration` (`--sec`); `n` is 1. Each answers `status`
 * (`succeeded` with `choices[0].url`, a link valid 12 hours, and `choices[0].duration` in ms; `failed`,
 * `timeouted`, `cancelled` otherwise), `trace_id` and `request_id`; the file is fetched to `assets/audio/music/<out>.mp3`.
 * The service marks the end of every track with 5 seconds of its own. Its soundtrack and remix ways (v9.5) take
 * public web addresses of a picture, a clip or a recording, which a project's files cannot be given here: not adapted.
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
 * fetched to `assets/audio/vo/<out>.mp3` and the timings become its transcript's WebVTT. The guide's six MiniMax Speech
 * models (2.8-HD, 2.8-Turbo, 2.6-HD, 2.6-Turbo, 02-HD and 02-Turbo) are listed here, each the same request with its own
 * `model`; the 2.8 series alone takes 语气词标签 in the text, which the verb does not write. Tenlai-TTS is not adapted.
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
 * A recording is transcribed in one synchronous request, by one of three models. WAND-ASR-V1 and Hy-ASR-3.0-Preview
 * (the Hy 同步语音识别 guide) share the WAND sync endpoint, POST /v1/wand/asrproxy/sync_transcribe, each under its own
 * `model`, with the speech as Base64 in `data` (at most 30 minutes and 75 MB raw, 100 MB as Base64;
 * `voice_encode_format` says wav / mp3 / ogg when the bytes are one of those, else the server's auto); they answer
 * `output.text`, `output.duration_ms`, `output.source` and `output.sentences[]` (`begin_ms`, `end_ms`, `text`). WAND
 * times sentences, not words: each sentence is passed on as one timed token. Hy ASR 3.0 (the Hy ASR 3.0 同步语音识别
 * guide) is Tenlai's sentence recognition, POST /v1/tenlai/asrproxy/hy/sentence_recognition: at most 60 seconds and
 * 3 MB, sound only (a clip with a picture is refused here), its coding named from the file's bytes, the speech from a
 * web address (`source_type` 0) or in the body (`source_type` 1, `data` with `data_len`, the length before Base64); it
 * answers the text and the duration only, so its transcript has no timed tokens. The asynchronous WAND endpoint takes
 * only a public `input_url`, which a project file does not have, so it is not used.
 *
 * Burned-in subtitles (and, with premium, watermarks) are erased from a clip by WAND-EraseVibe+ (the 视频擦除 guide).
 * POST /v1/wand/tool/video-erase with `video_url` (a public address, or the clip as `data:video/...;base64,` of at most
 * 20 MB decoded) and `version` (`1.0-lite` or `1.0-premium`) answers a `task_id`; GET
 * /v1/wand/tool/video-erase/tasks/<task_id> is asked until `status` is `completed`, and `output.file_url` (valid 24
 * hours) is fetched to `assets/video/<out>.mp4`. The two versions are listed as two models.
 *
 * The other 视频工具 guides are jobs of the same shape, each its own verb and model: `enhance` (大模型超分增强,
 * POST /v1/wand/tool/video-enhance-premium, WAND-Enhance+: `resolution`, `codec`, `container`, `fps`, and
 * `max_video_bitrate`), `transcode` (极速高清转码, POST /v1/wand/tool/video-transcode, WAND-Codec+: the same fields, plus
 * `remove_audio` and `compress_type` standard_compress / ultra_compress), `color` (视频色彩增强, POST
 * /v1/wand/tool/video-enhance-color, `level` Weak / Normal / Strong and the output fields), `privacy` (视频隐私打码, POST
 * /v1/wand/tool/video-privacy-mask, `target` Face / FacePlate and `effect` Blur / Mosaic) and `interpolate` (视频插帧,
 * POST /v1/wand/tool/video-interpolate-frames, `fps` required, 1 to 120, output short side at most 2160). Each takes its
 * clip as `video_url` (a public address, or `data:video/...;base64,` of at most 20 MB decoded), answers a `task_id`,
 * is asked about at `<route>/tasks/<task_id>` until `status` is `completed`, and fetches `output.file_url` (valid 24
 * hours) to `assets/video/<out>.mp4`. Only the output fields OpenFilm's verbs give are adapted; the guides' other
 * fields (callbacks and the like) are left out.
 *
 * The 音频工具 guide is a job too: `separate` (人声背景声分离, WAND-Vega-Audio, POST /v1/wand/tool/audio-separate).
 * Its input is a recording or a clip with sound, as `audio_url` or `video_url` (a public address, or inline as
 * `data:audio/...;base64,` / `data:video/...;base64,` of at most 20 MB decoded); `track` is the one track kept (Vocal,
 * Background, or Sound, or the guide's pairs Background+Sound and Vocal+Sound; the Music scene keeps Vocal or
 * Background alone), with `scene` Normal / Music, `container` m4a / mp3 / flac / ogg, the `codec` its container takes
 * and `sample_rate` 32000 / 44100 / 48000. GET /v1/wand/tool/audio-separate/tasks/<task_id> is asked until `status` is
 * `completed`, and `output.file_url` (valid 24 hours) is the audio, fetched to `assets/audio/separate/<out>.<container>`.
 * One task keeps one set of tracks: the verb asks for one combination per run, as the guide does. `denoise` (音频降噪,
 * POST /v1/wand/tool/audio-denoise) takes the same input and the same file fields, with no track or scene: the noise is
 * removed and the voice kept, the strength decided by the service. Its audio lands in `assets/audio/denoise/<out>.<container>`.
 *
 * The 图片工具 guides are jobs of the same shape on a picture: `image-repair` (图像修复, POST /v1/wand/tool/image-repair,
 * WAND-Enhance+, nothing to set), `image-upscale` (图像超分, POST /v1/wand/tool/image-super-resolution, WAND-Enhance+:
 * `mode` percent / aspect / fixed, `percent` 1 to 10, `width` / `height` / `long_side` / `short_side` 1 to 10240),
 * `image-outpaint` (AI 扩图, POST /v1/wand/tool/image-outpainting, WAND-Vega-Image: `aspect_ratio` of its ten shapes,
 * which the service takes only with `width` or `height` (a shape alone is given a `height` from the picture's own size),
 * `width` / `height` 128 to 4096 with the short side at most 2048), `cutout` (AI 抠图, POST
 * /v1/wand/tool/image-cutout, WAND-Vega-Image: the verb's own, which this computer and OpenFilm's service make too; here its
 * two models are the guide's `version` 1.0-lite or 1.0-flash), `image-erase` (大模型图像擦除 Agent, POST
 * /v1/wand/tool/image-erase-1.0: `prompt`) and `image-beauty` (大模型图像美颜 Agent, POST
 * /v1/wand/tool/image-beauty-1.0: `prompt`). Each takes `image_url` (a public address, or `data:image/...;base64,` of at
 * most 20 MB decoded), answers a `task_id`, is asked about at `<route>/tasks/<task_id>` until `status` is `completed`,
 * and fetches `output.file_url` (valid 24 hours) to `assets/image/<out>.png`. Their errors are the guides' own
 * (`invalid_request_error`, `invalid_api_key`, `rate_limit_exceeded`, `quota_exceeded`, `server_error`; a failed task's
 * `error.code` is `InvalidParameterValue` or `InternalError`).
 */
import { billedBy, call, clamp, download, failure, imageSize, landing, list, mediaSeconds, modelOf, mp3Seconds, mp4Facts, needed, noBalance, notes, number, round, service, serviceUrl, sleep, text } from 'openfilm/service';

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
/** The three WAND-Vega-Previs white-model video models the guide names (文生白模). */
const WAND_PREVIS_MODELS = /** @type {const} */ ({
  pro: { id: 'wand-vega-previs-1.0-pro', name: 'WAND-Vega-Previs-1.0-Pro' },
  flash: { id: 'wand-vega-previs-1.0-flash', name: 'WAND-Vega-Previs-1.0-Flash' },
  lite: { id: 'wand-vega-previs-1.0-lite', name: 'WAND-Vega-Previs-1.0-Lite' },
});
const WAND_PREVIS_IDS = /** @type {string[]} */ (Object.values(WAND_PREVIS_MODELS).map((entry) => entry.id));
/** The two Hy-Image models the Hy 生图调用指南 names. */
const HY_IMAGE_V3_MODEL = 'hy-image-v3';
const HY_IMAGE_V3_NAME = 'Hy-Image-3.0';
const HY_IMAGE_V35_MODEL = 'hy-image-v3.5-preview';
const HY_IMAGE_V35_NAME = 'Hy-Image-3.5-preview';
const HY_IMAGE_V35_FINAL_MODEL = 'hy-image-v3.5';
const HY_IMAGE_V35_FINAL_NAME = 'Hy-Image-3.5';
/** The video models of the other guides: each family's tool models share its task query. */
const H3_VIDEO_MODELS = /** @type {const} */ ({
  h3: 'minimax-video-h3', highspeed: 'minimax-video-h3-highspeed', lite: 'minimax-video-h3-lite', max: 'minimax-video-h3-max',
});
const H3_VIDEO_IDS = /** @type {string[]} */ (Object.values(H3_VIDEO_MODELS));
const MINIMAX_V1_MODELS = /** @type {const} */ ({ v23: 'minimax-video-v2.3', fast: 'minimax-video-v2.3-fast' });
const MINIMAX_V1_IDS = /** @type {string[]} */ (Object.values(MINIMAX_V1_MODELS));
const KLING_VIDEO_MODELS = /** @type {const} */ ({
  flash: 'kling-video-v4-flash', v4: 'kling-video-v4', v3: 'kling-video-v3', omni: 'kling-video-v3-omni', turbo: 'kling-video-v3-turbo',
  o1: 'kling-video-o1', v26: 'kling-video-v2.6', v25: 'kling-video-v2.5-turbo',
  motion3: 'kling-video-motion-control-v3.0', motion26: 'kling-video-motion-control-v2.6',
});
const KLING_VIDEO_IDS = /** @type {string[]} */ (Object.values(KLING_VIDEO_MODELS));
const KLING_MOTION_IDS = /** @type {string[]} */ ([KLING_VIDEO_MODELS.motion3, KLING_VIDEO_MODELS.motion26]);
const PIXVERSE_MODELS = /** @type {const} */ ({
  v7: 'pixverse-video-v7', v6: 'pixverse-video-v6.0', v6max: 'pixverse-video-v6.0-max', c1: 'pixverse-video-c1', v56: 'pixverse-video-v5.6',
});
const PIXVERSE_IDS = /** @type {string[]} */ (Object.values(PIXVERSE_MODELS));
const VIDU_VIDEO_MODELS = /** @type {const} */ ({
  q4: 'vidu-video-q4-preview', q3turbo: 'vidu-video-q3-turbo', q3pro: 'vidu-video-q3-pro', q3: 'vidu-video-q3',
  q2: 'vidu-video-q2', q2pro: 'vidu-video-q2-pro', q2turbo: 'vidu-video-q2-turbo',
});
const VIDU_VIDEO_IDS = /** @type {string[]} */ (Object.values(VIDU_VIDEO_MODELS));
const MAGI_VIDEO_MODEL = 'magi-video-v2';
const MOTION_VIDEO_MODEL = 'wand-vega-motion-1.0-lite';
const RTC_VIDEO_MODEL = 'wand-vega-video-1.0-rtc';
/** The other image guides' models. */
const VIDU_IMAGE_MODEL = 'vidu-image-q2';
const SEEDREAM_IMAGE_MODELS = /** @type {const} */ ({
  v55: 'seedream-image-v5.5', pro: 'seedream-image-v5.0-pro', flash: 'seedream-image-v5.0-flash', lite: 'seedream-image-v5.0-lite',
});
const SEEDREAM_IDS = /** @type {string[]} */ (Object.values(SEEDREAM_IMAGE_MODELS));
const KLING_IMAGE_MODELS = /** @type {const} */ ({
  v3: 'kling-image-v3', o1: 'kling-image-o1', omni: 'kling-image-v3-omni', v4: 'kling-image-v4', long: 'kling-image-v4-long',
});
const KLING_IDS = /** @type {string[]} */ (Object.values(KLING_IMAGE_MODELS));
const HIDREAM_GEN_MODEL = 'hidream-image-o1-1.5';
const HIDREAM_EDIT_MODEL = 'hidream-image-o1-1.5-edit';
const HIDREAM_IDS = [HIDREAM_GEN_MODEL, HIDREAM_EDIT_MODEL];
const MINIMAX_IMAGE_MODELS = /** @type {const} */ ({ h3: 'minimax-image-h3', highspeed: 'minimax-image-h3-highspeed' });
const MINIMAX_IMAGE_IDS = /** @type {string[]} */ (Object.values(MINIMAX_IMAGE_MODELS));

/** @param {string} id @param {string} name @returns {{ id: string, name: string, spec?: ModelSpec }} */
const m = (id, name) => ({ id, name });
/** What a MiniMax-Music model makes, as the canvas offers it (studio/server/providers/contract.mjs ModelSpec): no length setting, prompts of at most 2000 characters, the song's own words or no voice at all. */
const MUSIC_SPEC = Object.freeze({ untimed: true, promptMax: 2000, lyrics: true, instrumental: true });
/** Mureka-Music (the Mureka 音乐生成 guide), as the canvas offers it: the song's own words, no voice, the voice it is sung in; prompts of at most 1024 characters (the tightest of its caps). v9 has no length setting; v9.5 takes one (`--sec`). */
const MUREKA_V9_SPEC = Object.freeze({ untimed: true, promptMax: 1024, lyrics: true, instrumental: true, singer: true });
const MUREKA_V95_SPEC = Object.freeze({ promptMax: 1024, lyrics: true, instrumental: true, singer: true });

/** The MiniMax Speech models the 同步语音合成 guide lists, its recommended 2.8-HD first. All share one address and one request shape; a clone speaks its preview and later lines with any of them (its `tts_model`). */
const MINIMAX_SPEECH = [
  m('minimax-speech-2.8-hd', 'MiniMax-Speech-2.8-HD'),
  m('minimax-speech-2.8-turbo', 'MiniMax-Speech-2.8-Turbo'),
  m('minimax-speech-2.6-hd', 'MiniMax-Speech-2.6-HD'),
  m('minimax-speech-2.6-turbo', 'MiniMax-Speech-2.6-Turbo'),
  m('minimax-speech-02-hd', 'MiniMax-Speech-02-HD'),
  m('minimax-speech-02-turbo', 'MiniMax-Speech-02-Turbo'),
];

/**
 * The models the guides name, the default first. Only models whose guide's address and fields are adapted and checked
 * here are listed; plugin.json says just these (scripts/service-plugins.mjs). For video that is MiniMax H3,
 * WAND-Vega-Video-1.0-Lite, hy-video-v1.5 and WAND-Vega-Previs-1.0 Pro / Flash / Lite; for voice-over, the six MiniMax
 * Speech models (MINIMAX_SPEECH); for music, MiniMax-Music-v3.0, MiniMax-Music-v2.6, Mureka-Music-v9 and Mureka-Music-v9.5.
 */
export const MODELS = {
  image: [
    m('wand-vega-image-pro', 'WAND-Vega-Image-1.0-Pro'),
    m('wand-vega-image-1.5-pro', 'WAND-Vega-Image-1.5-Pro'),
    m('wand-vega-image-flash', 'WAND-Vega-Image-1.0-Flash'),
    m('wand-vega-image-lite', 'WAND-Vega-Image-1.0-Lite'),
    m(HY_IMAGE_V3_MODEL, HY_IMAGE_V3_NAME),
    m(HY_IMAGE_V35_MODEL, HY_IMAGE_V35_NAME),
    m(HY_IMAGE_V35_FINAL_MODEL, HY_IMAGE_V35_FINAL_NAME),
    m(VIDU_IMAGE_MODEL, 'Vidu-Image-q2'),
    m(SEEDREAM_IMAGE_MODELS.v55, 'Seedream-Image-v5.5'),
    m(SEEDREAM_IMAGE_MODELS.pro, 'Seedream-Image-v5.0-pro'),
    m(SEEDREAM_IMAGE_MODELS.flash, 'Seedream-Image-v5.0-flash'),
    m(SEEDREAM_IMAGE_MODELS.lite, 'Seedream-Image-v5.0-lite'),
    m(KLING_IMAGE_MODELS.v3, 'Kling-Image-v3'),
    m(KLING_IMAGE_MODELS.o1, 'Kling-Image-o1'),
    m(KLING_IMAGE_MODELS.omni, 'Kling-Image-v3-omni'),
    m(KLING_IMAGE_MODELS.v4, 'Kling-Image-v4'),
    m(KLING_IMAGE_MODELS.long, 'Kling-Image-v4-long'),
    m(HIDREAM_GEN_MODEL, 'HiDream-O1-Image-1.5'),
    m(HIDREAM_EDIT_MODEL, 'HiDream-O1-Image-Edit-1.5'),
    m(MINIMAX_IMAGE_MODELS.h3, 'MiniMax-H3-Image'),
    m(MINIMAX_IMAGE_MODELS.highspeed, 'MiniMax-H3-Image-Highspeed'),
  ],
  video: [
    m(H3_VIDEO_MODELS.h3, 'MiniMax-Video-H3'),
    m(H3_VIDEO_MODELS.highspeed, 'MiniMax-Video-H3-Highspeed'),
    m(H3_VIDEO_MODELS.lite, 'MiniMax-Video-H3-Lite'),
    m(H3_VIDEO_MODELS.max, 'MiniMax-Video-H3-Max'),
    m(MINIMAX_V1_MODELS.v23, 'MiniMax-Video-v2.3'),
    m(MINIMAX_V1_MODELS.fast, 'MiniMax-Video-v2.3-fast'),
    m(KLING_VIDEO_MODELS.flash, 'Kling-Video-v4-flash'),
    m(KLING_VIDEO_MODELS.v4, 'Kling-Video-v4'),
    m(KLING_VIDEO_MODELS.v3, 'Kling-Video-v3'),
    m(KLING_VIDEO_MODELS.omni, 'Kling-Video-v3-omni'),
    m(KLING_VIDEO_MODELS.turbo, 'Kling-Video-v3-turbo'),
    m(KLING_VIDEO_MODELS.o1, 'Kling-Video-O1'),
    m(KLING_VIDEO_MODELS.v26, 'Kling-Video-V2.6'),
    m(KLING_VIDEO_MODELS.v25, 'Kling-Video-V2.5-turbo'),
    m(KLING_VIDEO_MODELS.motion3, 'Kling-Video-Motion-Control-V3.0'),
    m(KLING_VIDEO_MODELS.motion26, 'Kling-Video-Motion-Control-V2.6'),
    m(PIXVERSE_MODELS.v7, 'PixVerse-Video-v7'),
    m(PIXVERSE_MODELS.v6, 'PixVerse-Video-v6'),
    m(PIXVERSE_MODELS.v6max, 'PixVerse-Video-v6-max'),
    m(PIXVERSE_MODELS.c1, 'PixVerse-Video-c1'),
    m(PIXVERSE_MODELS.v56, 'PixVerse-Video-v5.6'),
    m(VIDU_VIDEO_MODELS.q4, 'Vidu-Video-q4-preview'),
    m(VIDU_VIDEO_MODELS.q3turbo, 'Vidu-Video-q3.0-turbo'),
    m(VIDU_VIDEO_MODELS.q3pro, 'Vidu-Video-q3.0-pro'),
    m(VIDU_VIDEO_MODELS.q3, 'Vidu-Video-q3.0'),
    m(VIDU_VIDEO_MODELS.q2, 'Vidu-Video-q2.0'),
    m(VIDU_VIDEO_MODELS.q2pro, 'Vidu-Video-q2.0-pro'),
    m(VIDU_VIDEO_MODELS.q2turbo, 'Vidu-Video-q2.0-turbo'),
    m(MAGI_VIDEO_MODEL, 'MAGI-Video-v2'),
    m(MOTION_VIDEO_MODEL, 'WAND-Vega-Motion-1.0-Lite'),
    m(RTC_VIDEO_MODEL, 'Vega RTC'),
    m(WAND_VIDEO_MODEL, WAND_VIDEO_NAME),
    m(HY_VIDEO_MODEL, HY_VIDEO_NAME),
    m(WAND_PREVIS_MODELS.pro.id, WAND_PREVIS_MODELS.pro.name),
    m(WAND_PREVIS_MODELS.flash.id, WAND_PREVIS_MODELS.flash.name),
    m(WAND_PREVIS_MODELS.lite.id, WAND_PREVIS_MODELS.lite.name),
  ],
  tts: MINIMAX_SPEECH,
  /* a voice cloned by MiniMax 音色复刻: the speech model the clone will be spoken with (the clone's `tts_model`) */
  clone: MINIMAX_SPEECH,
  /* a voice designed from words by MiniMax 音色设计: the guide's fixed model, not a speech model */
  design: [
    m('minimax-voice-design', 'MiniMax-Voice-Design'),
  ],
  sts: [
    m('wand-dubbing-sts-v1', 'WAND-Dubbing-STS-V1'),
  ],
  music: [
    /* no length setting (a track is as long as it makes it), prompts of at most 2000 characters, the song's own words or no voice at all (the canvas offers both) */
    { ...m('minimax-music-v3.0', 'MiniMax-Music-v3.0'), spec: MUSIC_SPEC },
    { ...m('minimax-music-v2.6', 'MiniMax-Music-v2.6'), spec: MUSIC_SPEC },
    { ...m('mureka-music-v9', 'Mureka-Music-v9'), spec: MUREKA_V9_SPEC },
    { ...m('mureka-music-v9.5', 'Mureka-Music-v9.5'), spec: MUREKA_V95_SPEC },
  ],
  sfx: [
    m('custom-model-ll-se-v2', 'Custom-Model-LL-SE-v2'),
    m('custom-model-ll-se-v3', 'Custom-Model-LL-SE-v3'),
  ],
  asr: [
    m('wand-asr-v1', 'WAND-ASR-V1'),
    /* the Hy 同步语音识别 guide: the WAND sync endpoint under its own model name */
    m('hy-asr-3.0-preview', 'Hy-ASR-3.0-Preview'),
    /* the Hy ASR 3.0 同步语音识别 guide: Tenlai's sentence recognition, 60 seconds at most, no sentence times */
    m('hy-asr-3.0', 'Hy ASR 3.0'),
  ],
  erase: [
    m('wand-video-erase-1.0-lite', 'WAND-EraseVibe+ 1.0-Lite'),
    m('wand-video-erase-1.0-premium', 'WAND-EraseVibe+ 1.0-Premium'),
  ],
  dub: [
    m('wand-video-dubbing', 'WAND-Video-Dubbing'),
  ],
  /* the other 视频工具 guides: one model each, its guide's own tool */
  enhance: [
    m('wand-video-enhance-premium', 'WAND-Enhance+ Premium'),
  ],
  transcode: [
    m('wand-video-transcode', 'WAND-Codec+ Transcode'),
  ],
  color: [
    m('wand-video-enhance-color', 'WAND-Enhance+ Color'),
  ],
  privacy: [
    m('wand-video-privacy-mask', 'WAND-Vega-VL Privacy Mask'),
  ],
  interpolate: [
    m('wand-video-interpolate-frames', 'WAND-Enhance+ Interpolation'),
  ],
  /* the 音频工具 guide: one model, WAND-Vega-Audio, its guide's own tool */
  separate: [
    m('wand-audio-separate', 'WAND-Vega-Audio Separation'),
  ],
  /* 音频降噪, the other 音频工具 guide: WAND-Vega-Audio too */
  denoise: [
    m('wand-audio-denoise', 'WAND-Vega-Audio Denoising'),
  ],
  /* the 图片工具 guides: one model each, its guide's own tool */
  'image-repair': [
    m('wand-image-repair', 'WAND-Enhance+ Image Repair'),
  ],
  'image-upscale': [
    m('wand-image-super-resolution', 'WAND-Enhance+ Image Super-Resolution'),
  ],
  'image-outpaint': [
    m('wand-image-outpainting', 'WAND-Vega-Image Outpainting'),
  ],
  /* `cutout` is the kernel's own verb, made too on this computer (BiRefNet) and by OpenFilm's service: TokenHub's two versions of it are its two models */
  cutout: [
    m('wand-image-cutout-1.0-lite', 'WAND-Vega-Image Cutout 1.0-Lite'),
    m('wand-image-cutout-1.0-flash', 'WAND-Vega-Image Cutout 1.0-Flash'),
  ],
  'image-erase': [
    m('wand-image-erase-1.0', 'WAND-Image-Erase-1.0 Agent'),
  ],
  'image-beauty': [
    m('wand-image-beauty-1.0', 'WAND-Image-Beauty-1.0 Agent'),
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
/** The other 视频工具 guides' choices and bounds (resolution sides in pixels, fps, bitrate in kbps). */
/** @type {[number, number]} */
const TOOL_SIDE = [128, 8192];
/** @type {[number, number]} */
const TOOL_FPS = [1, 120];
/** @type {[number, number]} */
const TOOL_KBPS = [128, 35000];
/** The guides' codecs, matched without case and sent as the guide names them. AV1 is MP4 only (the only container). */
const TOOL_CODECS = /** @type {Record<string, string>} */ ({ h264: 'H264', h265: 'H265', av1: 'AV1' });
/** 视频色彩增强's `level`, 视频隐私打码's `target` and `effect`, and 极速高清转码's `compress_type`: case-sensitive. */
const TOOL_LEVELS = ['Weak', 'Normal', 'Strong'];
const TOOL_TARGETS = ['Face', 'FacePlate'];
const TOOL_EFFECTS = ['Blur', 'Mosaic'];
const TOOL_COMPRESS = ['standard_compress', 'ultra_compress'];
/** 人声背景声分离's tracks as the guide names them (matched without case): a voice, the background sound, a sound effect. */
const SEPARATE_TRACKS = /** @type {Record<string, string>} */ ({ vocal: 'Vocal', background: 'Background', sound: 'Sound' });
/** Its scenes, matched without case: speech from background sound (the default), or a sung voice from its accompaniment. */
const SEPARATE_SCENES = /** @type {Record<string, string>} */ ({ normal: 'Normal', music: 'Music' });
/** The combinations of tracks each scene keeps, in the guide's own order. */
const SEPARATE_COMBOS = /** @type {Record<string, string[][]>} */ ({
  Normal: [['Vocal'], ['Background'], ['Sound'], ['Background', 'Sound'], ['Vocal', 'Sound']],
  Music: [['Vocal'], ['Background']],
});
/** Its output containers, and for each the codecs it takes (its first is the codec to send with it). */
const SEPARATE_CONTAINERS = /** @type {Record<string, string[]>} */ ({ m4a: ['aac', 'mp3', 'ac3'], mp3: ['mp3'], flac: ['flac'], ogg: ['flac'] });
/** Its output sample rates (44100 is the guide's default). */
const SEPARATE_RATES = [32000, 44100, 48000];
/** The file type of each container, for a run that hands the link on. */
const SEPARATE_TYPES = /** @type {Record<string, string>} */ ({ m4a: 'audio/mp4', mp3: 'audio/mpeg', flac: 'audio/flac', ogg: 'audio/ogg' });
/** The `data:audio/...` type of a recording sent inline, by its extension (MP3 for any other). */
const SEPARATE_AUDIO_MIME = /** @type {Record<string, string>} */ ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', amr: 'audio/amr' });
/** The 图片工具 guides' choices: AI 扩图's shapes, AI 抠图's versions and 图像超分's modes (all exact). */
const OUTPAINT_RATIOS = ['1:1', '3:2', '2:3', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
/** The AI 抠图 guide's `version` for each cutout model: lite is the basic and fastest, flash the standard one. */
const CUTOUT_VERSIONS = /** @type {Record<string, string>} */ ({ 'wand-image-cutout-1.0-lite': '1.0-lite', 'wand-image-cutout-1.0-flash': '1.0-flash' });
const SUPER_MODES = ['percent', 'aspect', 'fixed'];

/** The shapes every WAND-Vega model names. */
const WAND_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'];
/** The shape lists of the models whose guides add `auto` (the model picks the shape). */
const AUTO_RATIOS = [...WAND_RATIOS, 'auto'];
/** Vidu-Image-q2's shapes, in the guide's order, with `auto` (the first input picture's shape). */
const VIDU_RATIOS = ['16:9', '9:16', '1:1', '3:4', '4:3', '21:9', '2:3', '3:2', 'auto'];
/** WAND's 1K / 2K / 4K resolutions (and the other guides' tiers): the square side in pixels a `${宽}x${高}` of the asked shape is built near. */
/** @type {Record<string, number>} */
const WAND_TIERS = { '1k': 1024, '1.5k': 1536, '2k': 2048, '3k': 3072, '4k': 4096, '8k': 8192, '1080p': 1080 };
/** The guide's prompt cap (characters). */
const WAND_PROMPT_MAX = 32000;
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
/** Hy-Image-3.5: one user message keeps its first 5 reference pictures of at most 20 MiB, 1K / 2K via `size`. */
const HY_IMAGE_V35_FINAL_REFS = 5;
const HY_IMAGE_V35_FINAL_BYTES = 20 * 1024 * 1024;
/** Each Hy image model's `size` bounds in pixels: the guide's side range and largest area. */
const HY_IMAGE_BOUNDS = /** @type {Record<string, { min: number, max: number, area: number }>} */ ({
  [HY_IMAGE_V3_MODEL]: { min: 512, max: 2048, area: 1024 * 1024 },
  [HY_IMAGE_V35_MODEL]: { min: 256, max: 8192, area: 4096 * 4096 },
  [HY_IMAGE_V35_FINAL_MODEL]: { min: 256, max: 8192, area: 4194304 },
});

/** The image types the guides besides WAND / Hy take, as data URLs. @type {Record<string, string>} */
const IMAGE_REF_MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', tiff: 'image/tiff',
  gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
};

/** Vidu-Image-q2: prompts up to 2000 characters, 0 to 7 references (png/jpeg/jpg/webp), 1080p / 2K / 4K. */
const VIDU_PROMPT_MAX = 2000;
const VIDU_REFS = 7;
const VIDU_REF_EXT = ['png', 'jpg', 'jpeg', 'webp'];
const VIDU_REF_BYTES = 15 * 1024 * 1024;
const VIDU_LINK_BYTES = 50 * 1024 * 1024;
const VIDU_POST_BYTES = 20 * 1024 * 1024;
/** OpenFilm's size names as Vidu's `resolution` names. @type {Record<string, string>} */
const VIDU_RESOLUTIONS = { '1080p': '1080p', '1k': '1080p', '2k': '2K', '4k': '4K' };

/** Seedream: prompts up to 600 characters; v5.5 / v5.0-pro / v5.0-flash make 1K / 2K from up to 10 references, v5.0-lite 2K / 4K from 14. */
const SEEDREAM_PROMPT_MAX = 600;
const SEEDREAM_REF_EXT = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'gif', 'heic', 'heif'];
const SEEDREAM_REF_BYTES = 30 * 1024 * 1024;

/** Kling-Image-v3 / o1 / v3-omni: prompts up to 2500 characters, references of at most 10 MB (v3 one image, the others 10). */
const KLING_PROMPT_MAX = 2500;
const KLING3_REFS = 10;
const KLING3_REF_BYTES = 10 * 1024 * 1024;
/** Kling-Image-v4 / v4-long: prompts by ASCII / other-character weights, references of at most 30 MB; v4 up to 10, v4-long 1 to 3. */
const KLING4_REF_BYTES = 30 * 1024 * 1024;
const KLING4_REFS = 10;
const KLING4_PROMPT = { ascii: 50000, other: 21000 };
const KLING_LONG_REFS = 3;
const KLING_LONG_PROMPT = { ascii: 166000, other: 71000 };

/** HiDream-O1-Image-1.5 / -Edit-1.5: prompts up to 5000 characters; the Edit takes 1 to 6 references of at most 20 MB. */
const HIDREAM_PROMPT_MAX = 5000;
const HIDREAM_REFS = 6;
const HIDREAM_REF_EXT = ['png', 'jpg', 'jpeg', 'bmp', 'tiff', 'webp', 'gif'];
const HIDREAM_REF_BYTES = 20 * 1024 * 1024;
/** HiDream's seven preset pictures by shape, and `auto` (no size sent, so the model chooses). */
const HIDREAM_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'];
const HIDREAM_SPEC_RATIOS = [...HIDREAM_RATIOS, 'auto'];
/** @type {Record<string, string>} */
const HIDREAM_SIZES = {
  '1:1': '2048x2048', '4:3': '2304x1728', '3:4': '1728x2304', '16:9': '2560x1440', '9:16': '1440x2560',
  '3:2': '2496x1664', '2:3': '1664x2496',
};

/** MiniMax H3-Image / Highspeed: prompts up to 32000 characters, 1 to 16 references in an edit, `area` 1K / 2K / 4K. */
const MINIMAX_IMAGE_PROMPT_MAX = 32000;
const MINIMAX_IMAGE_REFS = 16;
const MINIMAX_IMAGE_REF_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tiff', 'heic', 'heif'];
const MINIMAX_IMAGE_REF_BYTES = 30 * 1024 * 1024;

/** @type {Record<string, ModelSpec>} */
const IMAGE_SPECS = {
  'wand-vega-image-pro': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS, counts: [1] },
  'wand-vega-image-1.5-pro': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS, counts: [1] },
  'wand-vega-image-flash': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS, counts: [1] },
  'wand-vega-image-lite': { ratios: WAND_RATIOS, sizes: ['1k', '2k', '4k'], refs: WAND_REFS, counts: [1] },
  [HY_IMAGE_V3_MODEL]: { ratios: WAND_RATIOS, sizes: ['1k'], refs: HY_IMAGE_V3_REFS, counts: [1] },
  [HY_IMAGE_V35_MODEL]: { ratios: WAND_RATIOS, sizes: ['1k', '1.5k', '2k', '4k'], refs: HY_IMAGE_V35_REFS, counts: [1] },
  [HY_IMAGE_V35_FINAL_MODEL]: { ratios: WAND_RATIOS, sizes: ['1k', '2k'], refs: HY_IMAGE_V35_FINAL_REFS, counts: [1, 2, 4] },
  [VIDU_IMAGE_MODEL]: { ratios: VIDU_RATIOS, sizes: ['1080p', '2k', '4k'], refs: VIDU_REFS, counts: [1] },
  [SEEDREAM_IMAGE_MODELS.v55]: { ratios: WAND_RATIOS, sizes: ['1k', '1.5k', '2k'], refs: 10, counts: [1] },
  [SEEDREAM_IMAGE_MODELS.pro]: { ratios: WAND_RATIOS, sizes: ['1k', '1.5k', '2k'], refs: 10, counts: [1] },
  [SEEDREAM_IMAGE_MODELS.flash]: { ratios: WAND_RATIOS, sizes: ['1k', '1.5k', '2k'], refs: 10, counts: [1] },
  [SEEDREAM_IMAGE_MODELS.lite]: { ratios: WAND_RATIOS, sizes: ['2k', '3k', '4k'], refs: 14, counts: [1, 2, 4] },
  [KLING_IMAGE_MODELS.v3]: { ratios: WAND_RATIOS, sizes: ['1k', '2k'], refs: 1, counts: [1, 2, 4] },
  [KLING_IMAGE_MODELS.o1]: { ratios: AUTO_RATIOS, sizes: ['1k', '2k'], refs: KLING3_REFS, counts: [1, 2, 4] },
  [KLING_IMAGE_MODELS.omni]: { ratios: AUTO_RATIOS, sizes: ['1k', '2k', '4k'], refs: KLING3_REFS, counts: [1, 2, 4] },
  [KLING_IMAGE_MODELS.v4]: { ratios: AUTO_RATIOS, sizes: ['2k', '4k', '8k'], refs: KLING4_REFS, counts: [1, 2, 4] },
  [KLING_IMAGE_MODELS.long]: { ratios: [], sizes: ['1k', '2k'], refs: KLING_LONG_REFS, counts: [1] },
  [HIDREAM_GEN_MODEL]: { ratios: HIDREAM_SPEC_RATIOS, refs: 0, counts: [1] },
  [HIDREAM_EDIT_MODEL]: { ratios: HIDREAM_SPEC_RATIOS, refs: HIDREAM_REFS, counts: [1] },
  [MINIMAX_IMAGE_MODELS.h3]: { ratios: AUTO_RATIOS, sizes: ['1k', '2k', '4k'], refs: MINIMAX_IMAGE_REFS, counts: [1, 2, 4] },
  [MINIMAX_IMAGE_MODELS.highspeed]: { ratios: AUTO_RATIOS, sizes: ['1k', '2k', '4k'], refs: MINIMAX_IMAGE_REFS, counts: [1, 2, 4] },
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
const LINES = /** @type {Record<string, number>} */ ({ '360p': 360, '480p': 480, '540p': 540, '720p': 720, '768p': 768, '1080p': 1080, '2K': 1440, '4K': 2160 });

/** WAND-Vega-Video-1.0-Lite's shapes, lengths, sizes and reference caps (the WAND 生视频调用指南). */
const WAND_VIDEO_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const WAND_VIDEO_SECONDS = /** @type {[number, number]} */ ([4, 15]);
const WAND_VIDEO_SIZES = ['768p', '1080p', '2K', '4K'];
/** The guide's names for those sizes (`1080p` is `1080P`; `2K` and `4K` are as written). */
const WAND_VIDEO_SIZE_NAMES = /** @type {Record<string, string>} */ ({ '768p': '768P', '1080p': '1080P', '2K': '2K', '4K': '4K' });
const WAND_VIDEO_REFS = 9;
const WAND_VIDEO_CLIPS = 3;
const WAND_VIDEO_RECORDINGS = 3;
const WAND_VIDEO_ITEMS = 12;
/** WAND-Vega-Previs-1.0's shapes (the ones its canvas offers; the guide takes any ratio up to 16 characters), reference cap and prompt cap (the WAND 白模视频调用指南). */
const WAND_PREVIS_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const WAND_PREVIS_REFS = 30;
const WAND_PREVIS_CLIPS = 1;
const WAND_PREVIS_PROMPT_MAX = 100000;
const WAND_PREVIS_URL_MAX = 2048;
/** hy-video-v1.5's shapes (text-to-video only), fixed length and size; pictures are jpg/jpeg/png of at most 10 MB. */
const HY_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4'];
const HY_VIDEO_SECONDS = 5;
const HY_VIDEO_SIZE = '720p';
const HY_VIDEO_EXT = ['jpg', 'jpeg', 'png'];
/** @type {Record<string, string>} */
const HY_VIDEO_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const HY_VIDEO_BYTES = 10 * 1024 * 1024;

/* ── the video models' specs: what Canvas and get offer, and what the builders refuse beyond ── */
/** The shapes PixVerse's older models and v7 make from text and references. */
const PIX_RATIOS_OLD = ['16:9', '4:3', '1:1', '3:4', '9:16'];
const PIX_RATIOS_NEW = ['16:9', '4:3', '1:1', '3:4', '9:16', '2:3', '3:2', '21:9'];
const PIX_RATIOS_V7 = ['16:9', '4:3', '3:2', '21:9', '1:1', '9:16', '3:4', '2:3'];
const PIX_SIZES_OLD = ['360p', '540p', '720p', '1080p'];
const PIX_SIZES_V7 = ['480p', '720p', '1080p', '2K'];
/** The three Kling shape lists. */
const KLING_RATIOS = ['16:9', '9:16', '1:1'];
const KLING_RATIOS_V4 = ['21:9', '16:9', '9:16', '1:1'];
const KLING_RATIOS_OMNI_V4 = [...KLING_RATIOS_V4, 'adaptive'];
const KLING_SIZES_V3 = ['720p', '1080p', '4K'];
const KLING_SIZES_V4 = ['720p', '1080p', '4K'];
const KLING_SIZES = ['720p', '1080p'];
/** Vidu's shapes and sizes. */
const VIDU_VIDEO_RATIOS = ['16:9', '9:16', '3:4', '4:3', '1:1'];
const VIDU_VIDEO_SIZES = ['540p', '720p', '1080p'];
const VIDU_VIDEO_SIZES_Q4 = ['540p', '720p', '1080p', '2K', '4K'];
/** What a video model's spec holds beyond the shared ModelSpec: per-mode capabilities and the fields Canvas and get check. */
/** @typedef {{ ratios?: string[], defaultRatio?: string, ratioRequired?: boolean, seconds?: [number, number], only?: number[],
 *   defaultSeconds?: number, sizes?: string[], defaultResolution?: string, refs?: number, frames?: boolean | 'first' | 'first-required',
 *   clip?: number, voice?: number, voiceNeedsVisual?: boolean, promptMax?: number, promptRequired?: boolean, defaultSecondsOptional?: boolean }} VideoModeSpec */
/**
 * @typedef {{
 *   modes?: ('text' | 'omni' | 'first' | 'firstLast' | 'refs')[],
 *   byMode?: Partial<Record<'text' | 'omni' | 'first' | 'firstLast' | 'refs', VideoModeSpec>>,
 *   defaultRatio?: string, customRatios?: boolean, targetSeconds?: [number, number], promptMax?: number, promptRequired?: boolean,
 *   defaultSeconds?: number, ratioRequired?: boolean,
 *   openUrl?: ('image' | 'video' | 'audio')[], mixed?: boolean, maxItems?: number, refsWithClip?: number, control?: boolean,
 *   promptWeighted?: { ascii: number, other: number },
 * }} VideoExtras
 */
/** @typedef {ModelSpec & VideoExtras} VideoSpec */

/** Which media of each model are public URLs only (no Base64 inline), when the run cannot link a project file. */
/** @type {Record<string, ('image' | 'video' | 'audio')[]>} */
const URL_ONLY = {
  'wand-vega-video-1.0-lite': ['image', 'video', 'audio'],
  'wand-vega-previs-1.0-pro': ['image', 'video'],
  'wand-vega-previs-1.0-flash': ['image'],
  'wand-vega-previs-1.0-lite': ['image'],
  'magi-video-v2': ['image', 'video', 'audio'],
  'wand-vega-motion-1.0-lite': ['image', 'video'],
  'wand-vega-video-1.0-rtc': ['image', 'video', 'audio'],
  'kling-video-v4': ['video'],
  'kling-video-motion-control-v3.0': ['video'],
  'kling-video-motion-control-v2.6': ['video'],
};

/** @type {Record<string, VideoSpec>} */
const VIDEO_SPECS = {
  /* MiniMax H3: content array; 4 to 15 s (Max 5 to 15), 768P or 2K (the others 480P or 768P). */
  'minimax-video-h3': {
    ratios: H3_RATIOS, seconds: H3_SECONDS, refs: H3_REFS, frames: true, clip: H3_CLIPS, voice: H3_RECORDINGS, voiceNeedsVisual: true,
    sizes: ['768p', '2K'], defaultResolution: '768p', defaultSeconds: 5, promptMax: H3_PROMPT_MAX, promptRequired: true, maxItems: H3_ITEMS_MAX,
    byMode: {
      text: { ratios: H3_RATIOS, defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: [...H3_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      omni: { ratios: [...H3_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
    },
  },
  'minimax-video-h3-highspeed': {
    ratios: H3_RATIOS, seconds: H3_SECONDS, refs: H3_REFS, frames: true, clip: H3_CLIPS, voice: H3_RECORDINGS, voiceNeedsVisual: true,
    sizes: ['480p', '768p'], defaultResolution: '768p', defaultSeconds: 5, promptMax: H3_PROMPT_MAX, promptRequired: true, maxItems: H3_ITEMS_MAX,
    byMode: {
      text: { ratios: H3_RATIOS, defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: [...H3_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      omni: { ratios: [...H3_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
    },
  },
  'minimax-video-h3-lite': {
    ratios: H3_RATIOS, seconds: H3_SECONDS, refs: H3_REFS, frames: true, clip: H3_CLIPS, voice: H3_RECORDINGS, voiceNeedsVisual: true,
    sizes: ['480p', '768p'], defaultResolution: '768p', defaultSeconds: 5, promptMax: H3_PROMPT_MAX, promptRequired: true, maxItems: H3_ITEMS_MAX,
    byMode: {
      text: { ratios: H3_RATIOS, defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: H3_RATIOS, defaultRatio: '16:9', ratioRequired: true },
      omni: { ratios: H3_RATIOS, defaultRatio: '16:9', ratioRequired: true },
    },
  },
  'minimax-video-h3-max': {
    ratios: H3_RATIOS, seconds: [5, 15], refs: H3_REFS, frames: true, clip: H3_CLIPS, voice: H3_RECORDINGS, voiceNeedsVisual: true,
    sizes: ['480p', '768p'], defaultResolution: '768p', defaultSeconds: 5, promptMax: H3_PROMPT_MAX, promptRequired: true, maxItems: H3_ITEMS_MAX,
    byMode: {
      text: { ratios: H3_RATIOS, defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: [...H3_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      omni: { ratios: [...H3_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
    },
  },
  /* MiniMax v2.3 / v2.3-fast: flat fields; 768P 6 or 10 s, 1080P 6 s; v2.3-fast from a first frame only. */
  'minimax-video-v2.3': {
    ratios: [], only: [6, 10], frames: true, refs: 0, sizes: ['768p', '1080p'], defaultResolution: '768p', defaultSeconds: 6, promptMax: 2000,
    modes: ['text', 'first', 'firstLast'],
    byMode: {
      text: { promptRequired: true },
      first: { promptRequired: false, ratios: [] },
      firstLast: { promptRequired: false, ratios: [] },
    },
  },
  'minimax-video-v2.3-fast': {
    ratios: [], only: [6, 10], frames: 'first-required', refs: 0, sizes: ['768p', '1080p'], defaultResolution: '768p', defaultSeconds: 6, promptMax: 2000,
    modes: ['first'],
    byMode: { first: { promptRequired: false, ratios: [] } },
  },
  /* Kling's ten models. */
  'kling-video-v4-flash': {
    ratios: KLING_RATIOS_V4, seconds: [3, 20], frames: 'first', refs: 10, clip: 1, sizes: ['720p'], defaultResolution: '720p', defaultSeconds: 10, mixed: true, maxItems: 15,
    promptWeighted: { ascii: 26000, other: 11000 }, promptRequired: true,
    modes: ['text', 'first', 'omni', 'refs'],
    byMode: {
      text: { ratios: KLING_RATIOS_V4, defaultRatio: '16:9' },
      first: { ratios: [] },
      refs: { ratios: KLING_RATIOS_OMNI_V4, defaultRatio: 'adaptive', refs: 10, clip: 0, frames: false },
      omni: { ratios: KLING_RATIOS_OMNI_V4, defaultRatio: 'adaptive', refs: 10, clip: 1, frames: true },
    },
  },
  'kling-video-v4': {
    ratios: KLING_RATIOS_V4, seconds: [3, 30], frames: true, refs: 10, clip: 5, sizes: KLING_SIZES_V4, defaultResolution: '1080p', defaultSeconds: 10, mixed: true, maxItems: 15,
    promptWeighted: { ascii: 26000, other: 11000 }, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'omni', 'refs'],
    byMode: {
      text: { ratios: KLING_RATIOS_V4, defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: KLING_RATIOS_OMNI_V4, defaultRatio: 'adaptive', refs: 10, clip: 5, frames: false },
      omni: { ratios: KLING_RATIOS_OMNI_V4, defaultRatio: 'adaptive', refs: 10, clip: 5, frames: true },
    },
  },
  'kling-video-v3': {
    ratios: KLING_RATIOS, seconds: [3, 15], frames: true, refs: 0, sizes: KLING_SIZES_V3, defaultResolution: '720p', defaultSeconds: 5, promptMax: 3072, promptRequired: true,
    modes: ['text', 'first', 'firstLast'],
    byMode: { text: { ratios: KLING_RATIOS, defaultRatio: '16:9', promptMax: 3072 }, first: { ratios: [], promptMax: 2500 }, firstLast: { ratios: [], promptMax: 2500 } },
  },
  'kling-video-v3-omni': {
    ratios: KLING_RATIOS, seconds: [3, 15], frames: true, refs: 7, clip: 1, sizes: KLING_SIZES_V3, defaultResolution: '720p', defaultSeconds: 5, mixed: true, refsWithClip: 4, promptMax: 3072, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: KLING_RATIOS, defaultRatio: '16:9' },
      first: { ratios: KLING_RATIOS, defaultRatio: '16:9' },
      firstLast: { ratios: KLING_RATIOS, defaultRatio: '16:9' },
      refs: { ratios: KLING_RATIOS, defaultRatio: '16:9', refs: 7, clip: 0, frames: false },
      omni: { ratios: KLING_RATIOS, defaultRatio: '16:9', refs: 7, clip: 1, frames: true },
    },
  },
  'kling-video-v3-turbo': {
    ratios: KLING_RATIOS, seconds: [3, 15], frames: 'first', refs: 0, sizes: KLING_SIZES, defaultResolution: '720p', defaultSeconds: 5, promptMax: 2500, promptRequired: true,
    modes: ['text', 'first'],
    byMode: { text: { ratios: KLING_RATIOS, defaultRatio: '16:9' }, first: { ratios: [] } },
  },
  'kling-video-o1': {
    ratios: KLING_RATIOS, seconds: [3, 10], frames: true, refs: 7, clip: 1, sizes: KLING_SIZES, defaultResolution: '720p', defaultSeconds: 5, mixed: true, refsWithClip: 4, promptMax: 2500, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: KLING_RATIOS, defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: KLING_RATIOS, defaultRatio: '16:9', refs: 7, clip: 0, frames: false },
      omni: { ratios: KLING_RATIOS, defaultRatio: '16:9', refs: 7, clip: 1, frames: true },
    },
  },
  'kling-video-v2.6': {
    ratios: KLING_RATIOS, only: [5, 10], frames: true, refs: 0, sizes: KLING_SIZES, defaultResolution: '720p', defaultSeconds: 5, promptMax: 2500, promptRequired: true,
    modes: ['text', 'first', 'firstLast'],
    byMode: { text: { ratios: KLING_RATIOS, defaultRatio: '16:9' }, first: { ratios: [] }, firstLast: { ratios: [] } },
  },
  'kling-video-v2.5-turbo': {
    ratios: KLING_RATIOS, only: [5, 10], frames: true, refs: 0, sizes: KLING_SIZES, defaultResolution: '720p', defaultSeconds: 5, promptMax: 2500, promptRequired: true,
    modes: ['text', 'first', 'firstLast'],
    byMode: { text: { ratios: KLING_RATIOS, defaultRatio: '16:9' }, first: { ratios: [] }, firstLast: { ratios: [] } },
  },
  'kling-video-motion-control-v3.0': {
    ratios: [], frames: false, refs: 1, clip: 1, untimed: true, control: true, sizes: ['720p', '1080p'], defaultResolution: '720p',
    modes: ['omni'], promptMax: 2500, promptRequired: false,
  },
  'kling-video-motion-control-v2.6': {
    ratios: [], frames: false, refs: 1, clip: 1, untimed: true, control: true, sizes: ['720p', '1080p'], defaultResolution: '720p',
    modes: ['omni'], promptMax: 2500, promptRequired: false,
  },
  /* PixVerse's five models. */
  'pixverse-video-v7': {
    ratios: PIX_RATIOS_V7, seconds: [3, 60], frames: 'first', refs: 30, clip: 5, voice: 5, sizes: PIX_SIZES_V7, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, promptRequired: true,
    modes: ['text', 'first', 'refs', 'omni'],
    byMode: {
      text: { ratios: PIX_RATIOS_V7, defaultRatio: '9:16' },
      first: { ratios: [] },
      refs: { ratios: [...PIX_RATIOS_V7, 'auto'], defaultRatio: '16:9', refs: 30, clip: 5, voice: 5 },
      omni: { ratios: [...PIX_RATIOS_V7, 'auto'], defaultRatio: '16:9', refs: 30, clip: 5, voice: 5 },
    },
  },
  'pixverse-video-v6.0': {
    ratios: PIX_RATIOS_NEW, seconds: [1, 15], frames: true, refs: 7, clip: 5, sizes: PIX_SIZES_OLD, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: PIX_RATIOS_NEW, defaultRatio: '9:16' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: PIX_RATIOS_NEW, defaultRatio: '16:9', refs: 7, clip: 5 },
      omni: { ratios: PIX_RATIOS_NEW, defaultRatio: '16:9', refs: 7, clip: 5 },
    },
  },
  'pixverse-video-v6.0-max': {
    ratios: PIX_RATIOS_NEW, seconds: [1, 15], frames: 'first', refs: 0, sizes: PIX_SIZES_OLD, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, promptRequired: true,
    modes: ['text', 'first'],
    byMode: { text: { ratios: PIX_RATIOS_NEW, defaultRatio: '9:16' }, first: { ratios: [] } },
  },
  'pixverse-video-c1': {
    ratios: PIX_RATIOS_NEW, seconds: [1, 15], frames: true, refs: 7, sizes: PIX_SIZES_OLD, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: PIX_RATIOS_NEW, defaultRatio: '9:16' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: PIX_RATIOS_NEW, defaultRatio: '16:9', refs: 7 },
      omni: { ratios: PIX_RATIOS_NEW, defaultRatio: '16:9', refs: 7 },
    },
  },
  'pixverse-video-v5.6': {
    ratios: PIX_RATIOS_OLD, only: [5, 8, 10], frames: true, refs: 7, sizes: PIX_SIZES_OLD, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: PIX_RATIOS_OLD, defaultRatio: '9:16' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: PIX_RATIOS_OLD, defaultRatio: '16:9', refs: 7 },
      omni: { ratios: PIX_RATIOS_OLD, defaultRatio: '16:9', refs: 7 },
    },
  },
  /* Vidu's seven models. */
  'vidu-video-q4-preview': {
    ratios: VIDU_VIDEO_RATIOS, seconds: [3, 16], frames: 'first', refs: 15, sizes: VIDU_VIDEO_SIZES_Q4, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, modes: ['first', 'refs'],
    byMode: {
      first: { ratios: [], promptRequired: false, promptMax: 5000 },
      refs: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', promptRequired: true, promptMax: 2000, refs: 15 },
    },
  },
  'vidu-video-q3-turbo': {
    ratios: VIDU_VIDEO_RATIOS, seconds: [1, 16], frames: true, refs: 7, sizes: VIDU_VIDEO_SIZES, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, modes: ['text', 'first', 'firstLast', 'refs'],
    byMode: {
      text: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', promptRequired: true },
      first: { ratios: [], promptRequired: false }, firstLast: { ratios: [], promptRequired: false },
      refs: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', seconds: [3, 16], promptRequired: true, promptMax: 2000, refs: 7 },
    },
  },
  'vidu-video-q3-pro': {
    ratios: VIDU_VIDEO_RATIOS, seconds: [1, 16], frames: true, refs: 0, sizes: VIDU_VIDEO_SIZES, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, modes: ['text', 'first', 'firstLast'],
    byMode: {
      text: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', promptRequired: true },
      first: { ratios: [], promptRequired: false }, firstLast: { ratios: [], promptRequired: false },
    },
  },
  'vidu-video-q3': {
    ratios: VIDU_VIDEO_RATIOS, seconds: [3, 16], frames: false, refs: 7, sizes: VIDU_VIDEO_SIZES, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 2000, modes: ['refs'],
    byMode: { refs: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', seconds: [3, 16], promptRequired: true, promptMax: 2000, refs: 7 } },
  },
  'vidu-video-q2': {
    ratios: VIDU_VIDEO_RATIOS, seconds: [1, 10], frames: false, refs: 7, sizes: VIDU_VIDEO_SIZES, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, modes: ['text', 'refs'],
    byMode: {
      text: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', seconds: [1, 10], promptRequired: true, promptMax: 5000 },
      refs: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', seconds: [1, 10], promptRequired: true, promptMax: 2000, refs: 7 },
    },
  },
  'vidu-video-q2-pro': {
    ratios: VIDU_VIDEO_RATIOS, seconds: [1, 10], frames: true, refs: 4, clip: 1, sizes: VIDU_VIDEO_SIZES, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, modes: ['first', 'firstLast', 'refs', 'omni'],
    byMode: {
      first: { ratios: [], seconds: [1, 10], promptRequired: false },
      firstLast: { ratios: [], seconds: [1, 8], promptRequired: false },
      refs: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', seconds: [0, 10], promptRequired: true, promptMax: 2000, refs: 4, clip: 1 },
      omni: { ratios: VIDU_VIDEO_RATIOS, defaultRatio: '16:9', seconds: [0, 10], promptRequired: true, promptMax: 2000, refs: 4, clip: 1 },
    },
  },
  'vidu-video-q2-turbo': {
    ratios: [], seconds: [1, 10], frames: true, refs: 0, sizes: VIDU_VIDEO_SIZES, defaultResolution: '720p', defaultSeconds: 5,
    promptMax: 5000, modes: ['first', 'firstLast'],
    byMode: { first: { ratios: [], seconds: [1, 10], promptRequired: false }, firstLast: { ratios: [], seconds: [1, 8], promptRequired: false } },
  },
  /* MAGI: parts with text and references; 4 to 30 s, 1080p, any width:height ratio. */
  'magi-video-v2': {
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], seconds: [4, 30], frames: false, refs: 10, clip: 5, voice: 5,
    sizes: ['1080p'], defaultResolution: '1080p', defaultSeconds: 5, defaultRatio: '16:9', customRatios: true,
    promptMax: 15000, promptRequired: true, modes: ['text', 'refs', 'omni'],
    byMode: {
      text: { ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], defaultRatio: '16:9' },
      refs: { ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], defaultRatio: '16:9', refs: 10, clip: 5, voice: 5 },
      omni: { ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], defaultRatio: '16:9', refs: 10, clip: 5, voice: 5 },
    },
  },
  /* WAND-Vega-Motion: no length flag (target seconds 30 to 2700, optional), files as HTTPS addresses only. */
  'wand-vega-motion-1.0-lite': {
    ratios: ['16:9', '9:16'], frames: false, refs: 20, clip: 1, untimed: true, targetSeconds: [30, 2700], maxItems: 20,
    sizes: ['1080p'], defaultResolution: '1080p', defaultRatio: '16:9', promptMax: 6000, promptRequired: true,
    modes: ['text', 'refs', 'omni'],
    byMode: {
      text: { ratios: ['16:9', '9:16'], defaultRatio: '16:9' },
      refs: { ratios: ['16:9', '9:16'], defaultRatio: '16:9', refs: 20, clip: 0 },
      omni: { ratios: ['16:9', '9:16'], defaultRatio: '16:9', refs: 20, clip: 1 },
    },
  },
  /* Vega RTC: content array, 4 to 15 s, 480P / 720P / 1080P, frames or references, all media as public URLs. */
  'wand-vega-video-1.0-rtc': {
    ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], seconds: [4, 15], frames: true, refs: 9, clip: 3, voice: 3, voiceNeedsVisual: true,
    sizes: ['480p', '720p', '1080p'], defaultResolution: '720p', defaultSeconds: 5, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: '16:9' },
      first: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      firstLast: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      refs: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive', refs: 9, clip: 3, voice: 3, frames: false },
      omni: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive', refs: 9, clip: 3, voice: 3, frames: true },
    },
  },
  /* WAND-Vega-Video-1.0-Lite. */
  'wand-vega-video-1.0-lite': {
    ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], seconds: WAND_VIDEO_SECONDS, frames: true, refs: WAND_VIDEO_REFS, clip: WAND_VIDEO_CLIPS,
    voice: WAND_VIDEO_RECORDINGS, voiceNeedsVisual: true, sizes: WAND_VIDEO_SIZES, defaultResolution: '768p', defaultSeconds: 5, defaultRatio: 'adaptive',
    mixed: true, maxItems: WAND_VIDEO_ITEMS, promptRequired: true,
    modes: ['text', 'first', 'firstLast', 'refs', 'omni'],
    byMode: {
      text: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      first: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      firstLast: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive' },
      refs: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive', refs: WAND_VIDEO_REFS, clip: WAND_VIDEO_CLIPS, voice: WAND_VIDEO_RECORDINGS },
      omni: { ratios: [...WAND_VIDEO_RATIOS, 'adaptive'], defaultRatio: 'adaptive', refs: WAND_VIDEO_REFS, clip: WAND_VIDEO_CLIPS, voice: WAND_VIDEO_RECORDINGS },
    },
  },
  /* hy-video-v1.5: fixed 5 s, 720p; aspect_ratio for text alone. */
  'hy-video-v1.5': {
    ratios: HY_RATIOS, only: [HY_VIDEO_SECONDS], frames: 'first', refs: 0, sizes: [HY_VIDEO_SIZE], defaultResolution: HY_VIDEO_SIZE, defaultSeconds: 5,
    defaultRatio: '16:9', promptRequired: false, modes: ['text', 'first'],
    byMode: {
      text: { ratios: HY_RATIOS, defaultRatio: '16:9', promptRequired: true },
      first: { ratios: [], promptRequired: false },
    },
  },
  /* WAND-Vega-Previs-1.0: no length or resolution fields; Pro also turns a clip into a white model. */
  'wand-vega-previs-1.0-pro': {
    ratios: WAND_PREVIS_RATIOS, refs: WAND_PREVIS_REFS, frames: false, untimed: true, reconstruct: true, promptMax: WAND_PREVIS_PROMPT_MAX, promptRequired: true,
    modes: ['text', 'omni', 'refs'],
  },
  'wand-vega-previs-1.0-flash': {
    ratios: WAND_PREVIS_RATIOS, refs: WAND_PREVIS_REFS, frames: false, untimed: true, promptMax: WAND_PREVIS_PROMPT_MAX, promptRequired: true,
    modes: ['text', 'refs'],
  },
  'wand-vega-previs-1.0-lite': {
    ratios: WAND_PREVIS_RATIOS, refs: WAND_PREVIS_REFS, frames: false, untimed: true, promptMax: WAND_PREVIS_PROMPT_MAX, promptRequired: true,
    modes: ['text', 'refs'],
  },
};

/** What one of its video models makes, as OpenFilm's service offers it (`get` and the canvas): its shapes, lengths, sizes, references and limits; `canLink`: the run can give project files web addresses, so URL-only models take them too. @param {string} id @param {boolean} [canLink] @returns {VideoSpec | undefined} */
export function videoModelSpec(id, canLink = false) {
  const spec = VIDEO_SPECS[id];
  if (!spec) return undefined;
  const urls = URL_ONLY[id];
  if (!urls || canLink) return spec;
  return { ...spec, openUrl: urls };
}
for (const model of MODELS.video) Object.assign(model, { spec: videoModelSpec(model.id) });

/** The guide's text cap for the MiniMax Speech models: the text is shorter than 10000 characters. */
const TTS_TEXT_MAX = 10000;
/** The MiniMax voice-clone request's fixed model and the recordings it takes: mp3 / m4a / wav, at most 20 MB. */
const CLONE_MODEL = 'minimax-voice-clone';
const CLONE_EXT = ['mp3', 'm4a', 'wav'];
const CLONE_MAX_BYTES = 20 * 1024 * 1024;
/** The guide's caps for MiniMax-Music: the prompt (2000 characters; 1 at least for a track with no voice) and the lyrics (3500). */
const MUSIC_PROMPT_MAX = 2000;
const MUSIC_LYRICS_MAX = 3500;

/** WAND-ASR-V1's and Hy-ASR-3.0-Preview's sync endpoint takes at most 30 minutes of speech, 75 MB of a file sent inline (100 MB as Base64). */
const ASR_DATA_BYTES = 75 * 1024 * 1024;
const ASR_BASE64_BYTES = 100 * 1024 * 1024;
/** Hy ASR 3.0 (Tenlai's sentence recognition) takes at most 60 seconds of speech, a file of 3 MB (and 3 MB as Base64). */
const HY_ASR_DATA_BYTES = 3 * 1024 * 1024;
const HY_ASR_BASE64_BYTES = 3 * 1024 * 1024;

/** @typedef {{ path: string, query: string, kind: 'image' | 'video' | 'tts' | 'clone' | 'design' | 'sts' | 'music' | 'sfx' | 'asr' | 'erase' | 'dub' | 'enhance' | 'transcode' | 'color' | 'privacy' | 'interpolate' | 'separate' | 'denoise' | 'image-repair' | 'image-upscale' | 'image-outpaint' | 'image-cutout' | 'image-erase' | 'image-beauty' }} Route */
/** The guides' addresses: pictures, clips and voice changes are jobs (a submission and a task query); a voice-over, a track, a sound effect and a transcript answer in one request. */
const WAND_IMAGE = /** @type {Route} */ ({ path: '/v1/wand/vega-images/generations', query: '/v1/wand/vega-images/tasks/', kind: 'image' });
/** The Hy-Image models' synchronous endpoints (no task query). */
const HY_IMAGE_V3_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/v3-generation', query: '', kind: 'image' });
const HY_IMAGE_V35_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/v35-generation', query: '', kind: 'image' });
const HY_IMAGE_V35_FINAL_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-image/generation', query: '', kind: 'image' });
/** The Vidu image job: `task_id`, then `state` (`success`) and `creations[0].url`. */
const VIDU_IMAGE_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vidu-image/generation', query: '/v1/wand/vidu-image/tasks/', kind: 'image' });
/** Seedream's synchronous picture endpoint (no task query). */
const SEEDREAM_IMAGE_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/si-image/generation', query: '', kind: 'image' });
/** Kling-Image-v3 / o1 / v3-omni, and the v4 / v4-long jobs, share one task query. */
const KLING_IMAGE_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling-image/generation', query: '/v1/wand/kling-image/tasks/', kind: 'image' });
const KLING_IMAGE_V4_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling-image/image-generation', query: '/v1/wand/kling-image/tasks/', kind: 'image' });
const KLING_IMAGE_V4_LONG_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling-image/long-image-generation', query: '/v1/wand/kling-image/tasks/', kind: 'image' });
/** HiDream's synchronous generation and edit endpoints (no task query). */
const HIDREAM_IMAGE_GEN_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hidream-image/images/generations', query: '', kind: 'image' });
const HIDREAM_IMAGE_EDIT_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hidream-image/images/edits', query: '', kind: 'image' });
/** MiniMax H3-Image's synchronous generation and edit endpoints (no task query); the edit is used when references are given. */
const MINIMAX_IMAGE_GEN_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/minimax-image/generation', query: '', kind: 'image' });
const MINIMAX_IMAGE_EDIT_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/minimax-image/edits', query: '', kind: 'image' });
const MINIMAX_H3 = /** @type {Route} */ ({ path: '/v1/wand/minimax-video-v2/generation', query: '/v1/wand/minimax-video-v2/tasks/', kind: 'video' });
const WAND_VIDEO_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vega-videos/tasks', query: '/v1/wand/vega-videos/tasks/', kind: 'video' });
const HY_VIDEO_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/', kind: 'video' });
const MINIMAX_V1_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/minimax-video/generation', query: '/v1/wand/minimax-video/tasks/', kind: 'video' });
/** Kling's four generation routes share one task query. */
const KLING_VIDEO_TEXT_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling/text-to-video', query: '/v1/wand/kling/tasks/', kind: 'video' });
const KLING_VIDEO_IMAGE_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling/image-to-video', query: '/v1/wand/kling/tasks/', kind: 'video' });
const KLING_VIDEO_OMNI_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling/omni-video', query: '/v1/wand/kling/tasks/', kind: 'video' });
const KLING_VIDEO_MOTION_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/kling/motion-control', query: '/v1/wand/kling/tasks/', kind: 'video' });
/** PixVerse's four generation routes share one task query. */
const PIX_TEXT_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/pixverse/text-to-video', query: '/v1/wand/pixverse/tasks/', kind: 'video' });
const PIX_IMAGE_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/pixverse/image-to-video', query: '/v1/wand/pixverse/tasks/', kind: 'video' });
const PIX_START_END_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/pixverse/start-end-to-video', query: '/v1/wand/pixverse/tasks/', kind: 'video' });
const PIX_REF_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/pixverse/reference-to-video', query: '/v1/wand/pixverse/tasks/', kind: 'video' });
/** Vidu's four generation routes share one task query. */
const VIDU_VIDEO_TEXT_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vidu/text-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
const VIDU_VIDEO_IMAGE_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vidu/image-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
const VIDU_VIDEO_REF_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vidu/reference-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
const VIDU_VIDEO_START_END_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vidu/start-end-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
/** The other video guides' single routes. */
const MAGI_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/magi-video/generation', query: '/v1/wand/magi-video/tasks/', kind: 'video' });
const MOTION_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vega-motion', query: '/v1/wand/vega-motion/tasks/', kind: 'video' });
const RTC_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/vega-videos-rtc/generation/async', query: '/v1/wand/vega-videos-rtc/tasks/', kind: 'video' });
/** The WAND-Vega-Previs job: submitted at `path`, asked about by POST at `query` with `{ model, task_id }`. */
const WAND_PREVIS_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/videos/previs', query: '/v1/wand/videos/previs/query', kind: 'video' });
/** The WAND-Vega-Previs video-to-white-model job (pro only): same query, its source clip as a `video_url` element. */
const WAND_PREVIS_RECONSTRUCT_ROUTE = /** @type {Route} */ ({ path: '/v1/wand/videos/previs/reconstruct', query: '/v1/wand/videos/previs/query', kind: 'video' });
const MINIMAX_MUSIC = /** @type {Route} */ ({ path: '/v1/wand/minimax-music/generation', query: '', kind: 'music' });
/** Mureka-Music (the Mureka 音乐生成 guide), one synchronous request each by what makes the song: its own lyrics, a prompt alone, or no voice. */
const MUREKA_LYRICS = /** @type {Route} */ ({ path: '/v1/wand/mureka-music/generation', query: '', kind: 'music' });
const MUREKA_EASY = /** @type {Route} */ ({ path: '/v1/wand/mureka-music/easy-generation', query: '', kind: 'music' });
const MUREKA_INSTRUMENTAL = /** @type {Route} */ ({ path: '/v1/wand/mureka-music/instrumental-generation', query: '', kind: 'music' });
/** The Mureka models, by id. */
const MUREKA_IDS = ['mureka-music-v9', 'mureka-music-v9.5'];
/** The guide's kinds of music a prompt-written song may be boxed into (`styles`; its 13). */
const MUREKA_STYLES = ['pop', 'rock', 'jazz', 'r&b', 'edm', 'ambient', 'folk', 'latin', 'k-pop', 'j-pop', 'house', 'gospel', 'lo-fi'];
/** The guide's caps (characters): lyrics 5000; a prompt 2000 when the words are written from it, 1024 as the style of a song with its own words or of a track with no voice. */
const MUREKA_LYRICS_MAX = 5000;
const MUREKA_PROMPT_MAX = 2000;
const MUREKA_STYLE_PROMPT_MAX = 1024;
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
/** Hy ASR 3.0's address (the Hy ASR 3.0 同步语音识别 guide): Tenlai's sentence recognition, synchronous too. */
const HY_ASR = /** @type {Route} */ ({ path: '/v1/tenlai/asrproxy/hy/sentence_recognition', query: '', kind: 'asr' });
/** Hy ASR 3.0's model, as its guide fixes it. */
const HY_ASR_MODEL = 'hy-asr-3.0';
/** The synchronous sound-effect route (the custom-model-ll guide): the task's answer carries its audio at once. */
const LL_SOUND = /** @type {Route} */ ({ path: '/v1/wand/ll-music/generation', query: '', kind: 'sfx' });
/** The 视频擦除 guide's job: submitted, then asked about at `<query><task_id>`. */
const WAND_ERASE = /** @type {Route} */ ({ path: '/v1/wand/tool/video-erase', query: '/v1/wand/tool/video-erase/tasks/', kind: 'erase' });
/** The 视频 AI 翻译配音 guide's job: submitted, then asked about at `<query><task_id>` (not the voice-change job WAND_STS, which is `/v1/wand/dubbing/...`). */
const WAND_DUB = /** @type {Route} */ ({ path: '/v1/wand/tool/dubbing', query: '/v1/wand/tool/dubbing/tasks/', kind: 'dub' });
/** The other 视频工具 guides' jobs: 大模型超分增强, 极速高清转码, 视频色彩增强, 视频隐私打码 and 视频插帧. */
const WAND_ENHANCE = /** @type {Route} */ ({ path: '/v1/wand/tool/video-enhance-premium', query: '/v1/wand/tool/video-enhance-premium/tasks/', kind: 'enhance' });
const WAND_TRANSCODE = /** @type {Route} */ ({ path: '/v1/wand/tool/video-transcode', query: '/v1/wand/tool/video-transcode/tasks/', kind: 'transcode' });
const WAND_COLOR = /** @type {Route} */ ({ path: '/v1/wand/tool/video-enhance-color', query: '/v1/wand/tool/video-enhance-color/tasks/', kind: 'color' });
const WAND_PRIVACY = /** @type {Route} */ ({ path: '/v1/wand/tool/video-privacy-mask', query: '/v1/wand/tool/video-privacy-mask/tasks/', kind: 'privacy' });
const WAND_INTERPOLATE = /** @type {Route} */ ({ path: '/v1/wand/tool/video-interpolate-frames', query: '/v1/wand/tool/video-interpolate-frames/tasks/', kind: 'interpolate' });
/** The 音频工具 guide's job (人声背景声分离): submitted, then asked about at `<query><task_id>`. */
const WAND_SEPARATE = /** @type {Route} */ ({ path: '/v1/wand/tool/audio-separate', query: '/v1/wand/tool/audio-separate/tasks/', kind: 'separate' });
/** The 音频降噪 guide's job: submitted, then asked about at `<query><task_id>`. */
const WAND_DENOISE = /** @type {Route} */ ({ path: '/v1/wand/tool/audio-denoise', query: '/v1/wand/tool/audio-denoise/tasks/', kind: 'denoise' });
/** The 图片工具 guides' jobs: 图像修复, 图像超分, AI 扩图, AI 抠图, 图像擦除 and 图像美颜. */
const WAND_IMAGE_REPAIR = /** @type {Route} */ ({ path: '/v1/wand/tool/image-repair', query: '/v1/wand/tool/image-repair/tasks/', kind: 'image-repair' });
const WAND_IMAGE_UPSCALE = /** @type {Route} */ ({ path: '/v1/wand/tool/image-super-resolution', query: '/v1/wand/tool/image-super-resolution/tasks/', kind: 'image-upscale' });
const WAND_IMAGE_OUTPAINT = /** @type {Route} */ ({ path: '/v1/wand/tool/image-outpainting', query: '/v1/wand/tool/image-outpainting/tasks/', kind: 'image-outpaint' });
const WAND_IMAGE_CUTOUT = /** @type {Route} */ ({ path: '/v1/wand/tool/image-cutout', query: '/v1/wand/tool/image-cutout/tasks/', kind: 'image-cutout' });
const WAND_IMAGE_ERASE = /** @type {Route} */ ({ path: '/v1/wand/tool/image-erase-1.0', query: '/v1/wand/tool/image-erase-1.0/tasks/', kind: 'image-erase' });
const WAND_IMAGE_BEAUTY = /** @type {Route} */ ({ path: '/v1/wand/tool/image-beauty-1.0', query: '/v1/wand/tool/image-beauty-1.0/tasks/', kind: 'image-beauty' });

/** The address a TokenHub model answers at. @param {string} model @returns {Route} */
export function routeOf(model) {
  if (MODELS.image.some((entry) => entry.id === model)) {
    if (model === HY_IMAGE_V3_MODEL) return HY_IMAGE_V3_ROUTE;
    if (model === HY_IMAGE_V35_MODEL) return HY_IMAGE_V35_ROUTE;
    if (model === HY_IMAGE_V35_FINAL_MODEL) return HY_IMAGE_V35_FINAL_ROUTE;
    if (model === VIDU_IMAGE_MODEL) return VIDU_IMAGE_ROUTE;
    if (SEEDREAM_IDS.includes(model)) return SEEDREAM_IMAGE_ROUTE;
    if (model === KLING_IMAGE_MODELS.v4) return KLING_IMAGE_V4_ROUTE;
    if (model === KLING_IMAGE_MODELS.long) return KLING_IMAGE_V4_LONG_ROUTE;
    if (KLING_IDS.includes(model)) return KLING_IMAGE_ROUTE;
    if (HIDREAM_IDS.includes(model)) return model === HIDREAM_EDIT_MODEL ? HIDREAM_IMAGE_EDIT_ROUTE : HIDREAM_IMAGE_GEN_ROUTE;
    if (MINIMAX_IMAGE_IDS.includes(model)) return MINIMAX_IMAGE_GEN_ROUTE;
    return WAND_IMAGE;
  }
  if (MODELS.video.some((entry) => entry.id === model)) {
    if (model === HY_VIDEO_MODEL) return HY_VIDEO_ROUTE;
    if (model === WAND_VIDEO_MODEL) return WAND_VIDEO_ROUTE;
    if (WAND_PREVIS_IDS.includes(model)) return WAND_PREVIS_ROUTE;
    if (H3_VIDEO_IDS.includes(model)) return MINIMAX_H3;
    if (MINIMAX_V1_IDS.includes(model)) return MINIMAX_V1_ROUTE;
    if (model === MAGI_VIDEO_MODEL) return MAGI_ROUTE;
    if (model === MOTION_VIDEO_MODEL) return MOTION_ROUTE;
    if (model === RTC_VIDEO_MODEL) return RTC_ROUTE;
    if (PIXVERSE_IDS.includes(model)) return PIX_TEXT_ROUTE;
    if (VIDU_VIDEO_IDS.includes(model)) {
      if (model === VIDU_VIDEO_MODELS.q4 || model === VIDU_VIDEO_MODELS.q2turbo) return VIDU_VIDEO_IMAGE_ROUTE;
      if (model === VIDU_VIDEO_MODELS.q3) return VIDU_VIDEO_REF_ROUTE;
      return VIDU_VIDEO_TEXT_ROUTE;
    }
    if (KLING_MOTION_IDS.includes(model)) return KLING_VIDEO_MOTION_ROUTE;
    if (model === KLING_VIDEO_MODELS.omni || model === KLING_VIDEO_MODELS.o1) return KLING_VIDEO_OMNI_ROUTE;
    return KLING_VIDEO_TEXT_ROUTE;
  }
  if (MODELS.tts.some((entry) => entry.id === model)) return MINIMAX_TTS;
  if (MODELS.design.some((entry) => entry.id === model)) return MINIMAX_DESIGN_ROUTE;
  if (MODELS.sts.some((entry) => entry.id === model)) return WAND_STS;
  /* Mureka's way depends on what is sung (makeMureka): its lyrics way is the model's own address */
  if (MUREKA_IDS.includes(model)) return MUREKA_LYRICS;
  if (MODELS.music.some((entry) => entry.id === model)) return MINIMAX_MUSIC;
  if (MODELS.sfx.some((entry) => entry.id === model)) return LL_SOUND;
  if (model === HY_ASR_MODEL) return HY_ASR;
  if (MODELS.asr.some((entry) => entry.id === model)) return WAND_ASR;
  if (MODELS.erase.some((entry) => entry.id === model)) return WAND_ERASE;
  if (MODELS.dub.some((entry) => entry.id === model)) return WAND_DUB;
  if (MODELS.enhance.some((entry) => entry.id === model)) return WAND_ENHANCE;
  if (MODELS.transcode.some((entry) => entry.id === model)) return WAND_TRANSCODE;
  if (MODELS.color.some((entry) => entry.id === model)) return WAND_COLOR;
  if (MODELS.privacy.some((entry) => entry.id === model)) return WAND_PRIVACY;
  if (MODELS.interpolate.some((entry) => entry.id === model)) return WAND_INTERPOLATE;
  if (MODELS.separate.some((entry) => entry.id === model)) return WAND_SEPARATE;
  if (MODELS.denoise.some((entry) => entry.id === model)) return WAND_DENOISE;
  if (MODELS['image-repair'].some((entry) => entry.id === model)) return WAND_IMAGE_REPAIR;
  if (MODELS['image-upscale'].some((entry) => entry.id === model)) return WAND_IMAGE_UPSCALE;
  if (MODELS['image-outpaint'].some((entry) => entry.id === model)) return WAND_IMAGE_OUTPAINT;
  if (MODELS.cutout.some((entry) => entry.id === model)) return WAND_IMAGE_CUTOUT;
  if (MODELS['image-erase'].some((entry) => entry.id === model)) return WAND_IMAGE_ERASE;
  if (MODELS['image-beauty'].some((entry) => entry.id === model)) return WAND_IMAGE_BEAUTY;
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

/** "a", "a or b", "a, b or c". @param {string[]} items */
function joinOr(items) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

/**
 * A reference picture as the guides take it: an address when the run can give one, else `data:<mime>;base64,` (or the
 * bare Base64 Kling's v3 family asks for, `raw`). The picture is one of `choices.ext`, at most `maxBytes` inline (and
 * at most `choices.linkBytes` as a public address, its own limit where the guide gives one).
 * @param {string} src @param {RunContext} ctx @param {string} model @param {number} [maxBytes]
 * @param {{ ext?: string[], mime?: Record<string, string>, raw?: boolean, linkBytes?: number }} [choices]
 * @returns {Promise<string>}
 */
async function pictureOf(src, ctx, model, maxBytes = WAND_REF_BYTES,
  { ext = WAND_REF_EXT, mime = WAND_REF_MIME, raw = false, linkBytes = maxBytes } = {}) {
  const own = /\.([a-z0-9]+)$/i.exec(src)?.[1]?.toLowerCase() ?? '';
  if (!ext.includes(own)) {
    const formats = ext === WAND_REF_EXT ? 'png or jpeg' : joinOr(ext);
    throw new Error(`--ref: ${NAME}'s ${model} takes ${formats} reference pictures; ${src} is not one.`);
  }
  const tooBig = (/** @type {number} */ limit) => new Error(`--ref: ${NAME}'s ${model} takes reference pictures of at most ${Math.round(limit / 1048576)} MB; ${src} is larger. Trim it, or use a smaller copy.`);
  if (ctx.link) {
    const size = ctx.inputSize?.(src);
    if (size !== undefined && size > linkBytes) throw tooBig(linkBytes);
    const url = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return url;
  }
  const bytes = await ctx.read(src);
  if (bytes.length > maxBytes) throw tooBig(maxBytes);
  const encoded = Buffer.from(bytes).toString('base64');
  return raw ? encoded : `data:${mime[own]};base64,${encoded}`;
}

/**
 * The `--ref` pictures as the model takes them, refusing more than `most` before any is read or sent.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @param {{ most: number, bytes: number, ext: string[], mime?: Record<string, string>, raw?: boolean, linkBytes?: number }} how
 * @returns {Promise<{ pictures: string[], said: string[] }>}
 */
async function refPictures(model, args, ctx, { most, bytes, ext, mime = IMAGE_REF_MIME, raw = false, linkBytes = bytes }) {
  /** @type {string[]} */
  const said = [];
  const all = list(args.ref);
  if (all.length > most) {
    throw new Error(most === 0
      ? `--ref: ${NAME}'s ${model} takes no reference pictures; ${all.length} were given.`
      : `--ref: ${NAME}'s ${model} takes at most ${most} reference picture${most === 1 ? '' : 's'}; ${all.length} were given.`);
  }
  const pictures = all.length
    ? await Promise.all(all.map((src) => pictureOf(src, ctx, model, bytes, { ext, mime, raw, linkBytes }))) : [];
  return { pictures, said };
}

/**
 * The `--size` tier (1k, 2k or 4k) a model makes: the asked one when it makes it, else the nearest it makes with a
 * note; empty when none was asked.
 * @param {string} model @param {unknown} asked @param {ModelSpec} spec @param {string[]} said
 * @returns {string}
 */
function imageTier(model, asked, spec, said) {
  const sizes = spec.sizes ?? [];
  const want = text(asked).toLowerCase();
  if (!want || !sizes.length) return '';
  if (sizes.includes(want)) return want;
  if (!WAND_TIERS[want] || !sizes.every((z) => WAND_TIERS[z])) return '';
  const tier = sizes.reduce((best, z) => (Math.abs(WAND_TIERS[z] - WAND_TIERS[want]) < Math.abs(WAND_TIERS[best] - WAND_TIERS[want]) ? z : best), sizes[0]);
  said.push(`${model} makes ${sizes.map((z) => z.toUpperCase()).join(', ')} pictures only: ${tier}`);
  return tier;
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
    tier = sizes.includes(asked) ? asked
      : sizes.length && WAND_TIERS[asked] && sizes.every((z) => WAND_TIERS[z])
        ? /** @type {string} */ (sizes.reduce((best, z) => (Math.abs(WAND_TIERS[z] - WAND_TIERS[asked]) < Math.abs(WAND_TIERS[best] - WAND_TIERS[asked]) ? z : best), sizes[0]))
        : sizes[0] ?? '';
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
 * URLs or data URLs of at most `maxBytes` each), and the size the asked tier and shape make. More references than the
 * model takes are refused before any is read or sent.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx @param {number} maxBytes
 * @returns {Promise<{ pictures: string[], size: string, said: string[] }>}
 */
async function hyImagePictures(model, args, ctx, maxBytes) {
  const spec = specOf(model);
  const said = [];
  const all = list(args.ref);
  const most = spec.refs ?? 0;
  if (all.length > most) {
    throw new Error(most === 0
      ? `--ref: ${NAME}'s ${model} takes no reference pictures; ${all.length} were given.`
      : `--ref: ${NAME}'s ${model} takes at most ${most} reference picture${most === 1 ? '' : 's'}; ${all.length} were given.`);
  }
  const { size, said: aboutSize } = hyImageSize(model, args, spec);
  said.push(...aboutSize);
  const pictures = all.length ? await Promise.all(all.map((src) => pictureOf(src, ctx, model, maxBytes))) : [];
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

/**
 * One Hy-Image-3.5 request (the Hy 生图调用指南): `task_type` (`text2image`, or `image2image` with references), one user
 * turn of `messages` (the prompt and up to 5 `image_url` references) and optional `${宽}x${高}` `size` within 256 to
 * 8192 a side and 4194304 in all.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function hyImageV35FinalBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  const { pictures, size, said } = await hyImagePictures(model, args, ctx, HY_IMAGE_V35_FINAL_BYTES);
  const content = pictures.length
    ? [{ type: 'text', text: prompt }, ...pictures.map((url) => ({ type: 'image_url', image_url: { url } }))]
    : prompt;
  const taskType = pictures.length ? 'image2image' : 'text2image';
  return { body: { model, task_type: taskType, messages: [{ role: 'user', content }], ...(size ? { size } : {}) }, prompt, said };
}

/** The address of the picture Hy-Image-3.0 made. @param {any} answer @returns {string} */
const hyImageV3Url = (answer) => text(answer?.data?.[0]?.url);
/** The address of the picture Hy-Image-3.5-preview or Hy-Image-3.5 made. @param {any} answer @returns {string} */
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
 * One synchronous picture request (no task to poll): its error envelope read as a refusal, and the picture fetched
 * from the address `pick` reads.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx @param {Route} route
 * @param {{ body: Record<string, unknown>, prompt: string, said: string[] }} request
 * @param {(answer: any) => string} pick
 */
async function makeSyncImage(model, args, ctx, route, request, pick) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${route.path}`, {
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
  return await landImage(model, args, ctx, pick(answer), request.prompt, request.said);
}

/**
 * A Hy-Image picture: one synchronous request (no task to poll), its error envelope read as a refusal, and the
 * picture fetched from the URL it answered.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeHyImage(model, args, ctx) {
  const final35 = model === HY_IMAGE_V35_FINAL_MODEL;
  const preview = model === HY_IMAGE_V35_MODEL;
  const request = preview ? await hyImageV35Body(model, args, ctx)
    : final35 ? await hyImageV35FinalBody(model, args, ctx)
      : await hyImageV3Body(model, args, ctx);
  return await makeSyncImage(model, args, ctx, routeOf(model), request, preview || final35 ? hyImageV35Url : hyImageV3Url);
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
  const most = spec.refs ?? 0;
  if (all.length > most) {
    throw new Error(`--ref: ${NAME}'s ${model} takes at most ${most} reference picture${most === 1 ? '' : 's'}; ${all.length} were given.`);
  }
  const asked = text(args.size);
  const exact = /^\d+x\d+$/i.test(asked) ? asked.toLowerCase() : '';
  /** @type {string[]} */
  const said = [];
  const tierName = exact ? '' : imageTier(model, asked, spec, said);
  for (const line of said) ctx.say(line);
  const tier = tierName ? WAND_TIERS[tierName] ?? 0 : 0;
  const ratio = text(args.ratio);
  const shape = spec.ratios?.includes(ratio) ? ratio : '';
  const size = exact ? exact
    : shape && tier ? pixelsOf(shape, tier)
      : shape ? pixelsOf(shape)
        : tier ? pixelsOf('1:1', tier) : '';
  const made = all.length ? await Promise.all(all.map((src) => pictureOf(src, ctx, model))) : [];
  return { model, prompt, ...(made.length ? { input: [{ content: made.map((image_url) => ({ type: 'input_image', image_url })) }] } : {}),
    ...(size ? { size } : {}) };
}

/** The extension a project file's name ends in, lowercased. @param {string} src */
const extOfName = (src) => /\.([a-z0-9]+)$/i.exec(src)?.[1]?.toLowerCase() ?? '';

/* ── the other image guides: Vidu, Seedream, Kling, HiDream and MiniMax H3-Image ── */

/** A prompt fits Kling's `英文 / ascii + 非英文 / other ≤ 1` rule (v4 and v4-long). @param {string} prompt @param {number} asciiMax @param {number} otherMax @returns {boolean} */
function klingPromptFits(prompt, asciiMax, otherMax) {
  let ascii = 0;
  let other = 0;
  for (const ch of prompt) {
    if ((ch.codePointAt(0) ?? 0) <= 0x7f) ascii += 1;
    else other += 1;
  }
  return ascii / asciiMax + other / otherMax <= 1;
}

/**
 * A Vidu-Image-q2 request: `prompt` (at most 2000 characters), optional `images[]` (0 to 7 URLs or data URLs) and
 * optional `aspect_ratio` (one of the 8 shapes; `auto` is not one OpenFilm's image verb gives) and `resolution`
 * (1080p / 2K / 4K, from the 1k / 2k / 4k tiers).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function viduImageBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > VIDU_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${VIDU_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const spec = specOf(model);
  const { pictures, said } = await refPictures(model, args, ctx, {
    most: VIDU_REFS, bytes: VIDU_REF_BYTES, linkBytes: VIDU_LINK_BYTES, ext: VIDU_REF_EXT,
  });
  const inline = pictures.reduce((n, picture) => n + (picture.startsWith('data:') ? picture.length : 0), 0);
  if (inline > VIDU_POST_BYTES) {
    throw new Error(`--ref: ${NAME}'s ${model} takes inline Base64 reference pictures of at most ${VIDU_POST_BYTES / 1048576} MB in all; these are larger.`);
  }
  const ratio = text(args.ratio);
  const aspect = spec.ratios?.includes(ratio) && !(ratio === 'auto' && !pictures.length) ? ratio : '';
  const tier = imageTier(model, args.size, spec, said);
  const resolution = tier ? VIDU_RESOLUTIONS[tier] ?? '' : '';
  return {
    body: { model, prompt, ...(pictures.length ? { images: pictures } : {}), ...(aspect ? { aspect_ratio: aspect } : {}),
      ...(resolution ? { resolution } : {}) },
    prompt, said,
  };
}

/** The address of Vidu's picture in a finished task. @param {any} answer @returns {string} */
const viduImageUrl = (answer) => text(answer?.creations?.[0]?.url);

/**
 * Submit a Vidu image job and wait for its task: `task_id` at the top, then `state` (`created`, `queueing`,
 * `processing`, `success`, `failed`); a finished task carries `creations[0].url`.
 * @param {RunContext} ctx @param {Route} route @param {Record<string, unknown>} body @returns {Promise<any>}
 */
async function askVidu(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  /** @param {string} url @param {RequestInit} init */
  const send = async (url, init) => {
    const res = await call(NAME, url, init, ctx, { keep: [400, 401, 403, 429, 500, 503, 504] });
    const answer = /** @type {any} */ (await res.clone().json().catch(() => null));
    const refusal = answer && typeof answer === 'object' ? gatewayRefusal(answer, 'could not make it') : null;
    if (refusal) { await res.body?.cancel(); throw refusal; }
    if (!res.ok) throw Object.assign(await failure(NAME, res, ctx), { status: res.status, answered: /json/i.test(res.headers.get('content-type') ?? '') });
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the image job it was asked to make.`);
    return answer;
  };
  let task = '';
  let answer = null;
  let submitted = null;
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) task = resumed;
  else {
    submitted = await send(`${base}${route.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    task = text(submitted?.task_id);
    if (!task) {
      const error = submitted?.error;
      const why = text(submitted?.message) || (typeof error === 'string' ? error : text(error?.message) || text(error?.code));
      const ids = answerIds(submitted);
      throw new Error(`${NAME} did not take the request: ${why || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
    answer = submitted;
  }
  for (let tries = 0; tries < 400; tries++) {
    if (!answer) answer = await send(`${base}${route.query}${task}`, { headers });
    const state = text(answer?.state);
    if (/^success$/i.test(state)) return answer;
    if (/^(failed|cancelled|canceled|expired)$/i.test(state)) {
      const error = answer?.error;
      const why = (typeof error === 'string' ? error : text(error?.message) || text(error?.code)) || text(answer?.message) || state;
      const ids = [text(answer?.request_id) || text(submitted?.request_id), task].filter(Boolean).join(', ');
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    await sleep(polling.ms, ctx.signal);
    answer = null;
  }
  throw new Error(`${NAME} did not finish making it.`);
}

/** One Vidu-Image-q2 picture: a job submitted and waited for, its `creations[0].url` landed. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function makeViduImage(model, args, ctx) {
  const request = await viduImageBody(model, args, ctx);
  const answer = await askVidu(ctx, routeOf(model), request.body);
  return await landImage(model, args, ctx, viduImageUrl(answer), request.prompt, request.said);
}

/**
 * A Seedream request: `prompt` (at most 600 characters), optional `images[]` (up to 10, or 14 for v5.0-lite) and
 * optional `${宽}x${高}` `size`. The guide has no aspect-ratio field: it takes a tier (1K / 2K, or 2K / 4K for
 * v5.0-lite) or a W x H, so the asked tier and shape become a W x H in the model's pixel range.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function seedreamImageBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > SEEDREAM_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${SEEDREAM_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const spec = specOf(model);
  const { pictures, said } = await refPictures(model, args, ctx, {
    most: spec.refs ?? 0, bytes: SEEDREAM_REF_BYTES, ext: SEEDREAM_REF_EXT,
  });
  const tier = imageTier(model, args.size, spec, said);
  const ratio = text(args.ratio);
  const shape = spec.ratios?.includes(ratio) ? ratio : '';
  const base = tier || (shape ? (spec.sizes?.includes('1k') ? '1k' : spec.sizes?.[0] ?? '') : '');
  const size = base ? pixelsOf(shape || '1:1', WAND_TIERS[base]) : '';
  return {
    body: { model, prompt, ...(pictures.length ? { images: pictures } : {}), ...(size ? { size } : {}) },
    prompt, said,
  };
}

/** One Seedream picture: a synchronous request, its `data[0].url` landed. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function makeSeedreamImage(model, args, ctx) {
  const request = await seedreamImageBody(model, args, ctx);
  return await makeSyncImage(model, args, ctx, routeOf(model), request, (answer) => text(answer?.data?.[0]?.url));
}

/**
 * A Kling-Image-v3 / o1 / v3-omni request: `prompt` (at most 2500 characters), references as URLs or bare Base64
 * (`image` for v3's one picture, `image_list` for the others' up to 10), optional `aspect_ratio` and `resolution`
 * (1k / 2k, or 4k for v3-omni).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function kling3ImageBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > KLING_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${KLING_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const spec = specOf(model);
  const single = model === KLING_IMAGE_MODELS.v3;
  const { pictures, said } = await refPictures(model, args, ctx, {
    most: single ? 1 : KLING3_REFS, bytes: KLING3_REF_BYTES, ext: WAND_REF_EXT, raw: true,
  });
  const ratio = text(args.ratio);
  const aspect = spec.ratios?.includes(ratio) && !(ratio === 'auto' && !pictures.length) ? ratio : '';
  const tier = imageTier(model, args.size, spec, said);
  const refsField = single ? (pictures.length ? { image: pictures[0] } : {}) : (pictures.length ? { image_list: pictures } : {});
  return {
    body: { model, prompt, ...refsField, ...(aspect ? { aspect_ratio: aspect } : {}), ...(tier ? { resolution: tier } : {}) },
    prompt, said,
  };
}

/**
 * A Kling-Image-v4 or v4-long request: `contents` (the prompt, then references as URLs or bare Base64) and `settings`.
 * v4-long has a required `skill` (ecommerce detail page; webpage design is not adapted) so it takes 1 to 3 references
 * and no aspect ratio; v4 sends optional `aspect_ratio` and `resolution` (2k / 4k; 8k is not one of --size's tiers).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function kling4ImageBody(model, args, ctx) {
  const long = model === KLING_IMAGE_MODELS.long;
  const prompt = needed(args, 'prompt');
  const limits = long ? KLING_LONG_PROMPT : KLING4_PROMPT;
  if (!klingPromptFits(prompt, limits.ascii, limits.other)) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts where 英文/${limits.ascii} + 非英文/${limits.other} is at most 1; this one is longer.`);
  }
  const spec = specOf(model);
  const { pictures, said } = await refPictures(model, args, ctx, {
    most: spec.refs ?? 0, bytes: KLING4_REF_BYTES, ext: WAND_REF_EXT, raw: true,
  });
  if (long && !pictures.length) {
    throw new Error(`--ref: ${NAME}'s ${model} makes ecommerce detail page long images and needs 1 to 3 reference pictures; give them with --ref.`);
  }
  const ratio = text(args.ratio);
  const aspect = !long && spec.ratios?.includes(ratio) ? ratio : '';
  const tier = imageTier(model, args.size, spec, said);
  const settings = { ...(long ? { skill: 'ecommerce' } : {}), ...(tier ? { resolution: tier } : {}), ...(aspect ? { aspect_ratio: aspect } : {}) };
  return {
    body: { model, contents: [{ type: 'prompt', text: prompt }, ...pictures.map((url) => ({ type: 'refer_image', url }))],
      ...(Object.keys(settings).length ? { settings } : {}) },
    prompt, said,
  };
}

/**
 * The refusal in a Kling answer: `code` 0 is success, 1101 / 1102 are the account's balance, the rest a refusal.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function klingRefusal(answer, what) {
  const code = number(answer?.code);
  if (code === null || code === 0) return null;
  if (code === 1101 || code === 1102) return noBalance(NAME);
  const ids = answerIds(answer);
  return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.message) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
}

/**
 * Submit a Kling image job and wait for its task. v3 / o1 / v3-omni answer `data.task_id` and `data.task_status`
 * (`succeed`, `task_result.images[0].url`); v4 / v4-long answer `data.id` and `data[]` (`succeeded`,
 * `outputs[0].url`).
 * @param {RunContext} ctx @param {Route} route @param {Record<string, unknown>} body @param {boolean} v3
 * @returns {Promise<{ url: string, answer: any, task: string, submitted: any }>}
 */
async function askKling(ctx, route, body, v3) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  /** @param {string} url @param {RequestInit} init */
  const send = async (url, init) => {
    const res = await call(NAME, url, init, ctx, { keep: [400, 401, 403, 429, 500, 503, 504] });
    const answer = /** @type {any} */ (await res.clone().json().catch(() => null));
    const refusal = res.status !== 401 && res.status !== 403 && answer && typeof answer === 'object'
      ? klingRefusal(answer, 'could not make it') ?? gatewayRefusal(answer, 'could not make it') : null;
    if (refusal) { await res.body?.cancel(); throw refusal; }
    if (!res.ok) throw Object.assign(await failure(NAME, res, ctx), { status: res.status, answered: /json/i.test(res.headers.get('content-type') ?? '') });
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the image job it was asked to make.`);
    return answer;
  };
  let task = '';
  /** @type {any} */
  let answer = null;
  /** @type {any} */
  let submitted = null;
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) task = resumed;
  else {
    submitted = await send(`${base}${route.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    task = text(v3 ? submitted?.data?.task_id : submitted?.data?.id);
    if (!task) {
      const refusal = klingRefusal(submitted, 'did not take the request');
      if (refusal) throw refusal;
      const ids = answerIds(submitted);
      throw new Error(`${NAME} did not take the request: ${text(submitted?.message) || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
    answer = submitted;
  }
  for (let tries = 0; tries < 400; tries++) {
    if (!answer) answer = await send(`${base}${route.query}${task}`, { headers });
    const entry = v3 ? answer?.data
      : (Array.isArray(answer?.data) ? (answer.data.find((/** @type {any} */ d) => text(d?.id) === task) ?? answer.data[0]) : null);
    const status = text(v3 ? entry?.task_status : entry?.status);
    if (v3 ? /^succeed$/i.test(status) : /^succeeded$/i.test(status)) {
      const url = v3
        ? text(entry?.task_result?.images?.[0]?.url) || text(entry?.task_result?.series_images?.[0]?.url)
        : text((Array.isArray(entry?.outputs) ? entry.outputs : []).find((/** @type {any} */ o) => (text(o?.type) || 'image') === 'image' && text(o?.url))?.url)
          || text(entry?.outputs?.[0]?.url);
      return { url, answer, task, submitted };
    }
    if (/^(failed|cancelled|canceled|expired)$/i.test(status)) {
      const why = text(v3 ? entry?.task_status_msg : entry?.message) || status;
      const ids = [text(answer?.request_id) || text(submitted?.request_id), task].filter(Boolean).join(', ');
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    await sleep(polling.ms, ctx.signal);
    answer = null;
  }
  throw new Error(`${NAME} did not finish making it.`);
}

/** One Kling picture: a job submitted and waited for, its URL landed. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function makeKlingImage(model, args, ctx) {
  const v3 = model === KLING_IMAGE_MODELS.v3 || model === KLING_IMAGE_MODELS.o1 || model === KLING_IMAGE_MODELS.omni;
  const request = v3 ? await kling3ImageBody(model, args, ctx) : await kling4ImageBody(model, args, ctx);
  const { url } = await askKling(ctx, routeOf(model), request.body, v3);
  return await landImage(model, args, ctx, url, request.prompt, request.said);
}

/**
 * A HiDream-O1-Image-1.5 or -Edit-1.5 request: `prompt` (at most 5000 characters), `images[]` for the Edit (1 to 6
 * references) and `size` as one of the seven presets `--ratio` picks (the guide has no size tier; 21:9 goes to the
 * nearest preset). Without a ratio no size is sent, so the model chooses.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[] }>}
 */
async function hidreamImageBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > HIDREAM_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${HIDREAM_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const spec = specOf(model);
  const { pictures, said } = await refPictures(model, args, ctx, {
    most: spec.refs ?? 0, bytes: HIDREAM_REF_BYTES, ext: HIDREAM_REF_EXT,
  });
  if (model === HIDREAM_EDIT_MODEL && !pictures.length) {
    throw new Error(`--ref: ${NAME}'s ${model} edits pictures and needs 1 to 6 reference pictures; give them with --ref.`);
  }
  const ratio = text(args.ratio);
  let size = '';
  if (ratio && ratio !== 'auto') {
    const known = HIDREAM_RATIOS;
    const shape = known.includes(ratio) ? ratio : nearestRatio(known, ratio);
    if (!known.includes(ratio)) said.push(`${model} makes ${HIDREAM_RATIOS.join(', ')} pictures only: ${shape}`);
    size = HIDREAM_SIZES[shape] ?? '';
  }
  return {
    body: { model, prompt, ...(pictures.length ? { images: pictures } : {}), ...(size ? { size } : {}) },
    prompt, said,
  };
}

/** One HiDream picture: a synchronous request, its `data[0].url` landed. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function makeHidreamImage(model, args, ctx) {
  const request = await hidreamImageBody(model, args, ctx);
  return await makeSyncImage(model, args, ctx, routeOf(model), request, (answer) => text(answer?.data?.[0]?.url));
}

/**
 * A MiniMax H3-Image request: `prompt` (at most 32000 characters), optional `images[]` (`{ image_url }` on the edits
 * endpoint when references are given), optional `aspect_ratio` and `area` (1K / 2K / 4K from the 1k / 2k / 4k tiers).
 * The guide takes no pixel `size` together with an aspect ratio or area, so no `size` is sent; `--size` picks `area`.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, said: string[], route: Route }>}
 */
async function minimaxImageBody(model, args, ctx) {
  const prompt = needed(args, 'prompt');
  if (prompt.length > MINIMAX_IMAGE_PROMPT_MAX) {
    throw new Error(`--prompt: ${NAME}'s ${model} takes prompts of at most ${MINIMAX_IMAGE_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const spec = specOf(model);
  const { pictures, said } = await refPictures(model, args, ctx, {
    most: MINIMAX_IMAGE_REFS, bytes: MINIMAX_IMAGE_REF_BYTES, ext: MINIMAX_IMAGE_REF_EXT,
  });
  const ratio = text(args.ratio);
  const aspect = spec.ratios?.includes(ratio) ? ratio : '';
  const area = imageTier(model, args.size, spec, said).toUpperCase();
  const body = {
    model, prompt,
    ...(pictures.length ? { images: pictures.map((image_url) => ({ image_url })) } : {}),
    ...(aspect ? { aspect_ratio: aspect } : {}),
    ...(area ? { area } : {}),
  };
  return { body, prompt, said, route: pictures.length ? MINIMAX_IMAGE_EDIT_ROUTE : MINIMAX_IMAGE_GEN_ROUTE };
}

/** One MiniMax H3-Image picture: a synchronous request (edits when references are given), its `data[0].url` landed. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function makeMinimaxImage(model, args, ctx) {
  const request = await minimaxImageBody(model, args, ctx);
  return await makeSyncImage(model, args, ctx, request.route, request, (answer) => text(answer?.data?.[0]?.url));
}

/**
 * A picture, clip or recording as WAND takes it: a public web address. The guide does not take Base64 inline yet, and a
 * project file has an address only when the run can give one (`ctx.link`: OpenFilm's service); an http(s) address
 * given as it is is used as it is.
 * @param {string} src @param {string} flag @param {RunContext} ctx @param {string} [modelName] @returns {Promise<string>}
 */
async function wandUrl(src, flag, ctx, modelName = WAND_VIDEO_NAME) {
  if (/^https?:\/\//i.test(src)) return src;
  if (!ctx.link) {
    throw new Error(`--${flag}: ${modelName} reads pictures, clips and recordings from web addresses (Base64 inline is not supported yet), so with your own TokenHub key it cannot reach ${src} on this computer: OpenFilm gives a file a web address only for runs on its own service. Use words alone, a public http(s) address, or run it on OpenFilm's service with credits.`);
  }
  const url = text(await ctx.link(src));
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
  return url;
}

/** The display name a video model's messages use. @param {string} model */
const videoName = (model) => MODELS.video.find((entry) => entry.id === model)?.name ?? model;

/** Whether a source names a public web address. @param {string} src */
const isWeb = (src) => /^https?:\/\//i.test(src);

/** Whether the run was given `flag` (not filled by get's defaults: ctx.about keeps-holds what was asked). @param {Record<string, unknown>} args @param {RunContext} ctx @param {string} flag */
function wasGiven(args, ctx, flag) {
  const about = /** @type {any} */ (ctx?.about);
  if (about && typeof about === 'object' && about.args && typeof about.args === 'object') {
    return Object.prototype.hasOwnProperty.call(about.args, flag);
  }
  return args[flag] !== undefined && args[flag] !== '';
}

/** The length asked on the command line (get's default 5 is not asked; a provider test calling run directly with a duration is). @param {Record<string, unknown>} args @param {RunContext} ctx */
function durationAsked(args, ctx) {
  if (!wasGiven(args, ctx, 'duration')) return null;
  const asked = number(args.duration);
  return asked;
}

/** What is wired into a video request, checked for a last frame without a first. @param {Record<string, unknown>} args */
function videoParts(args) {
  const first = text(args['first-frame']);
  const last = text(args['last-frame']);
  const refs = list(args['input-reference']);
  const clips = list(args.video);
  const voices = list(args.voice);
  const audio = text(args.audio);
  if (last && !first) throw new Error('--last-frame needs --first-frame.');
  return { first, last, refs, clips, voices, audio };
}

/** The form a request takes: from frames, from references, or from words. @param {{ first: string, last: string, refs: string[], clips: string[], voices: string[] }} parts */
function videoMode(parts) {
  if (parts.first) return parts.last ? 'firstLast' : 'first';
  if (parts.refs.length || parts.clips.length || parts.voices.length) return 'omni';
  return 'text';
}

/** A model's spec merged with the overrides of one way of making a clip. @param {VideoSpec} spec @param {string} mode @returns {VideoSpec} */
function modeSpec(spec, mode) {
  const extra = /** @type {VideoModeSpec | undefined} */ (
    mode === 'omni' ? (spec.byMode?.omni ?? spec.byMode?.refs) : /** @type {any} */ (spec.byMode)?.[mode]);
  return { ...spec, ...(extra ?? {}) };
}

/** A prompt, refused when missing if required or longer than the model takes. @param {string} name @param {Record<string, unknown>} args @param {VideoSpec} spec @param {VideoSpec} eff @param {boolean} required */
function videoPrompt(name, args, spec, eff, required) {
  const prompt = text(args.prompt);
  const max = eff.promptMax ?? spec.promptMax;
  if (!prompt && required) needed(args, 'prompt');
  if (prompt && max && prompt.length > max) {
    throw new Error(`--prompt: ${name} takes prompts of at most ${max} characters; this one has ${prompt.length}.`);
  }
  return prompt;
}

/** The length a clip is asked to be, strictly within what the model (in this form) makes. @param {string} name @param {Record<string, unknown>} args @param {RunContext} ctx @param {VideoSpec} spec @param {VideoSpec} eff @returns {{ seconds: number, explicit: boolean }} */
function videoSeconds(name, args, ctx, spec, eff) {
  const asked = durationAsked(args, ctx);
  if (spec.untimed || eff.untimed || spec.targetSeconds || eff.targetSeconds) {
    if (asked !== null) {
      if (spec.targetSeconds || eff.targetSeconds) throw new Error(`--duration: ${name} takes no --duration: set the length with --target-seconds.`);
      throw new Error(`--duration: ${name} has no length setting: say the length in the prompt.`);
    }
    return { seconds: /** @type {number} */ (/** @type {any} */ (null)), explicit: false };
  }
  const own = eff.defaultSeconds ?? spec.defaultSeconds ?? 5;
  if (asked === null) return { seconds: own, explicit: false };
  if (!Number.isInteger(asked)) throw new Error(`--duration: ${name} takes whole seconds; ${args.duration} is not one.`);
  const only = eff.only ?? spec.only;
  if (only?.length && !only.includes(asked)) throw new Error(`--duration: ${name} makes ${joinOr(only.map(String))} second clips; ${asked} is not one.`);
  const range = eff.seconds ?? spec.seconds;
  if (range && (asked < range[0] || asked > range[1])) throw new Error(`--duration: ${name} makes ${range[0]} to ${range[1]} second clips; ${asked} is not one.`);
  if (!only?.length && !range) throw new Error(`--duration: ${name} takes no length setting.`);
  return { seconds: asked, explicit: true };
}

/** The resolution a clip is asked at, strictly one the model (in this form) makes; canonical OpenFilm name. @param {string} name @param {Record<string, unknown>} args @param {VideoSpec} spec @param {VideoSpec} eff */
function videoResolution(name, args, spec, eff) {
  const asked = text(args.resolution);
  const sizes = eff.sizes?.length ? eff.sizes : spec.sizes ?? [];
  const own = eff.defaultResolution ?? spec.defaultResolution ?? sizes[0] ?? '';
  if (!asked) return { resolution: own, explicit: false };
  const canonical = sizes.find((z) => z.toLowerCase() === asked.toLowerCase());
  if (!canonical) throw new Error(`--resolution: ${name} makes ${sizes.join(', ')} clips; ${asked} is not one.`);
  return { resolution: canonical, explicit: true };
}

/** The shape a clip is asked in, checked against the model's shapes for this form. @param {string} name @param {Record<string, unknown>} args @param {VideoSpec} eff */
function videoRatio(name, args, eff) {
  const asked = text(args['aspect-ratio']);
  const ratios = eff.ratios ?? [];
  if (!ratios.length) {
    if (asked) throw new Error(`--aspect-ratio: ${name} takes no aspect ratio for this kind of clip; ${asked} is not one.`);
    return { ratio: '', explicit: false };
  }
  if (!asked) {
    if (eff.ratioRequired) throw new Error(`--aspect-ratio: ${name} needs one of ${ratios.join(', ')} for this kind of clip.`);
    return { ratio: eff.defaultRatio ?? '', explicit: false };
  }
  if (eff.customRatios) {
    if (!/^[1-9]\d{0,4}:[1-9]\d{0,4}$/.test(asked)) throw new Error(`--aspect-ratio: ${name} takes 宽:高 such as 16:9; ${asked} is not one.`);
    return { ratio: asked, explicit: true };
  }
  if (!ratios.includes(asked)) throw new Error(`--aspect-ratio: ${name} makes ${ratios.join(', ')} clips; ${asked} is not one.`);
  return { ratio: asked, explicit: true };
}

/**
 * A video guide's media as it takes it: a public URL (or for most, a Base64 data URL when the run cannot link files),
 * checked for its types and size. `rawBytes` and `encodedBytes` are the inline sizes (0 when it went by a link).
 * @param {string} src @param {string} flag @param {RunContext} ctx @param {string} model
 * @param {{ ext: string[], formats: string, mime: Record<string, string>, bytes: number, mb?: number, what?: string,
 *   raw?: boolean, linkBytes?: number, requireUrl?: boolean, httpsOnly?: boolean, urlMax?: number, skipExt?: boolean }} how
 * @returns {Promise<{ value: string, linked: boolean, rawBytes: number, encodedBytes: number }>}
 */
async function videoFile(src, flag, ctx, model, how) {
  const { ext, formats, mime, bytes, raw = false, linkBytes = bytes, requireUrl = false, httpsOnly = false, urlMax, skipExt = false } = how;
  const mb = how.mb ?? Math.round(bytes / 1048576);
  const what = how.what ?? 'files';
  const tooBig = () => new Error(`--${flag}: ${model} takes ${what} of at most ${mb} MB; ${src} is larger. Trim it, or use a smaller copy.`);
  const ownOf = (/** @type {string} */ value) => {
    if (skipExt) return ext[0] ?? '';
    if (isWeb(value)) {
      try {
        const path = new URL(value).pathname;
        return /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '';
      } catch { return ''; }
    }
    return extOfName(value);
  };
  const checkUrl = (/** @type {string} */ url) => {
    if (httpsOnly && !/^https:\/\//i.test(url)) {
      throw new Error(`--${flag}: ${model} takes public https addresses; ${url} is not one.`);
    }
    if (urlMax && url.length > urlMax) {
      throw new Error(`--${flag}: ${model} takes addresses of at most ${urlMax} characters; ${url} has ${url.length}.`);
    }
    if (!skipExt) {
      const own = ownOf(url);
      if (!ext.includes(own)) throw new Error(`--${flag}: ${model} takes ${formats}; ${url} is not one.`);
    }
  };
  if (isWeb(src)) {
    checkUrl(src);
    return { value: src, linked: true, rawBytes: 0, encodedBytes: 0 };
  }
  if (requireUrl) {
    if (!ctx.link) {
      throw new Error(`--${flag}: ${model} reads pictures, clips and recordings from public web addresses (Base64 inline is not supported), so with your own TokenHub key it cannot reach ${src} on this computer: OpenFilm gives a file a web address only for runs on its own service. Use words alone, a public http(s) address, or run it on OpenFilm's service with credits.`);
    }
    const size = ctx.inputSize?.(src);
    if (size !== undefined && size > linkBytes) throw tooBig();
    if (!skipExt) {
      const own = ownOf(src);
      if (!ext.includes(own)) throw new Error(`--${flag}: ${model} takes ${formats}; ${src} is not one.`);
    }
    const url = text(await ctx.link(src));
    if (!isWeb(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    checkUrl(url);
    return { value: url, linked: true, rawBytes: 0, encodedBytes: 0 };
  }
  const own = ownOf(src);
  if (!ext.includes(own)) throw new Error(`--${flag}: ${model} takes ${formats}; ${src} is not one.`);
  if (ctx.link) {
    const size = ctx.inputSize?.(src);
    if (size !== undefined && size > linkBytes) throw tooBig();
    const url = text(await ctx.link(src));
    if (!isWeb(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return { value: url, linked: true, rawBytes: 0, encodedBytes: 0 };
  }
  const data = await ctx.read(src);
  if (data.length > bytes) throw tooBig();
  const encoded = Buffer.from(data).toString('base64');
  return { value: raw ? encoded : `data:${mime[own]};base64,${encoded}`, linked: false, rawBytes: data.length, encodedBytes: encoded.length };
}

/** An error refusal in an answer's `error` field (object or string), with its code, message and ids. @param {any} answer @param {string} what @param {{ balanceCodes?: string[], balance?: RegExp, ids?: string[] }} [opts] */
function errorRefusal(answer, what, { balanceCodes = [], balance = /insufficient[ _]balance|insufficient[_ ]quota|insufficient[_ ]credits|account in arrears|resource pack depleted|quota_exceeded|insufficient_balance_error/i, ids = [] } = {}) {
  const error = answer?.error;
  const base = answer?.base_resp;
  const baseCode = number(base?.status_code);
  if (baseCode !== null && baseCode !== 0) {
    if (baseCode === 1008) return noBalance(NAME);
    const list = [...new Set([...ids, text(answer?.request_id), text(answer?.task_id), text(answer?.trace_id)].filter(Boolean))].join(', ');
    return Object.assign(new Error(`${NAME} ${what}: ${text(base?.status_msg) || baseCode}${list ? ` (${list})` : ''}.`), { rejected: true });
  }
  if (!error) return null;
  const code = typeof error === 'object' ? text(error.code) || text(error.type) : '';
  const why = typeof error === 'string' ? error
    : text(error.message) || text(error.message_zh) || text(error.code) || text(error.type) || 'error';
  const allIds = [...new Set([...ids, text(answer?.request_id), text(answer?.task_id), text(answer?.id)]
    .concat(typeof error === 'object' ? [text(error.request_id)] : []).filter(Boolean))].join(', ');
  if (balanceCodes.includes(code) || balance.test(`${code} ${why}`) || /insufficient_balance_error/.test(text(error?.type))) return noBalance(NAME);
  return Object.assign(new Error(`${NAME} ${what}: ${why}${allIds ? ` (${allIds})` : ''}.`), { rejected: true });
}

/** The slug a video job's answer carries: WAND's `id`, hy-video's `task_id`, a task object's `id`. @param {any} answer @returns {string} */
const videoTaskId = (answer) => text(answer?.id) || text(answer?.task_id) || text(answer?.task?.id);
/** The ids a video job can be reconciled with: its task id and the request's. @param {any} answer @param {string} id @returns {string} */
const videoIds = (answer, id) => [...new Set([videoTaskId(answer), id, text(answer?.request_id)].filter(Boolean))].join(', ');
/** Why a video job failed. @param {any} answer @returns {string} */
function videoFailure(answer) {
  const task = answer?.task && typeof answer.task === 'object' ? answer.task : null;
  const error = answer?.error ?? task?.error;
  return typeof error === 'string' ? error
    : text(error?.message) || text(error?.message_zh) || text(error?.code) || text(error?.type) || text(task?.message) || text(answer?.message);
}
/**
 * The refusal or failure in a video answer, or null. The Hy guide's `1101` and `1102` are the account's balance.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function videoRefusal(answer, what) {
  const task = answer?.task && typeof answer.task === 'object' ? answer.task : null;
  const status = text(task?.status ?? answer?.status);
  const error = answer?.error ?? task?.error;
  const failedNow = /^(failed|fail|cancelled|canceled|expired|incomplete)$/i.test(status);
  if (!error && !failedNow) return null;
  const why = videoFailure(answer) || status || 'error';
  const code = typeof error === 'object' ? text(error?.code) || text(error?.type) : '';
  if (/^(1101|1102)$/.test(code) || code === 'insufficient_balance_error' || /account in arrears|resource pack depleted|insufficient[_ ]balance|insufficient[_ ](quota|credits)/i.test(why)) {
    return noBalance(NAME);
  }
  const ids = videoIds(answer, '');
  return Object.assign(new Error(`${NAME} ${what}: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
}

/**
 * Submit a video job, then wait for its task to finish. The job is kept with the run as it is taken (`checkpoint`), so
 * a run started again (`resume`) waits for it instead of submitting it again. Answers a top-level `status`
 * (WAND-Lite, hy-video) or a `task.status` (MiniMax H3).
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
    }, ctx, { keep: [400, 401, 403, 404, 409, 422, 429, 500, 503, 504] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      if (response.status !== 401 && response.status !== 403 && refused && typeof refused === 'object') {
        const refusal = videoRefusal(refused, 'could not make it');
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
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
    const status = text(answer?.task?.status ?? answer?.status);
    if (/^succeeded$/i.test(status)) return { answer, id };
    if (/^(failed|fail|cancelled|canceled|expired|incomplete)$/i.test(status)) {
      const refusal = videoRefusal(answer, 'could not make it');
      if (refusal) throw refusal;
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
    answer = null;
  }
}

/** Why a WAND-Vega-Previs job failed: the guide's `error_message`, else the common error shapes. @param {any} answer @returns {string} */
function previsFailure(answer) {
  return text(answer?.error_message) || videoFailure(answer);
}

/**
 * Submit a WAND-Vega-Previs job (POST `route.path` with the guide's body) and wait for it: its query is a POST at
 * `route.query` with `{ model, task_id }`, and its states are `processing` / `success` / `failed`. Kept with the run as
 * it is taken (`checkpoint`), so a run started again (`resume`) waits for it instead of submitting it again.
 * @param {string} model @param {Record<string, unknown>} body @param {RunContext} ctx @param {Route} [route]
 * @returns {Promise<{ answer: any, id: string, requestId: string }>}
 */
async function askPrevis(model, body, ctx, route = WAND_PREVIS_ROUTE) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  /** @type {any} */
  let answer;
  let id = '';
  let requestId = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) {
    id = resumed;
  } else {
    const response = await call(NAME, `${base}${route.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 404, 409, 422, 429] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? videoRefusal({ ...refused, message: previsFailure(refused) }, 'could not make it') : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the request: no task id was answered.`);
    id = videoTaskId(answer);
    requestId = text(answer?.request_id);
    if (!id) {
      const refused = videoRefusal({ ...answer, message: previsFailure(answer) }, 'did not take the request');
      if (refused) throw refused;
      const ids = videoIds(answer, '');
      throw new Error(`${NAME} did not take the request: ${previsFailure(answer) || 'no task id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  const ask = async () => {
    const got = await call(NAME, `${base}${route.query}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ model, task_id: id }),
    }, ctx);
    const got_ = /** @type {any} */ (await got.json().catch(() => null));
    if (!got_ || typeof got_ !== 'object') throw new Error(`${NAME} answered without the previs task.`);
    return got_;
  };
  for (let tries = 0; ; tries++) {
    if (!answer) answer = await ask();
    const status = text(answer?.status);
    if (/^success$/i.test(status)) return { answer, id, requestId };
    if (/^(failed|cancelled|canceled|expired|incomplete)$/i.test(status)) {
      const refusal = videoRefusal({ ...answer, task_id: id, ...(requestId ? { request_id: requestId } : {}), message: previsFailure(answer) }, 'could not make it');
      if (refusal) throw refusal;
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the previs video.`);
    await sleep(polling.ms, ctx.signal);
    answer = null;
  }
}

/**
 * One WAND-Vega-Previs request as the guide names it: `contents` (one text element, then reference pictures as
 * `image_url` elements with a public `url`; or for video-to-white-model, pro only, the source clip given with `--video`
 * as a `video_url` element) and `settings.aspect_ratio` when a shape is asked. Length and resolution are not fields
 * (the guide takes them as words in the prompt), so asking them is refused; the guide's `blender_url` and
 * `settings.previous_task_id` are not adapted.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, route: Route, prompt: string, seconds: number | null, resolution: string,
 *   first: string, last: string, refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function previsRequest(model, args, ctx) {
  const name = videoName(model);
  const prompt = needed(args, 'prompt');
  if (prompt.length > WAND_PREVIS_PROMPT_MAX) {
    throw new Error(`--prompt: ${name} takes prompts of at most ${WAND_PREVIS_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  if (text(args['first-frame'])) throw new Error(`--first-frame: ${name} takes reference pictures with --input-reference, not a first frame.`);
  if (text(args['last-frame'])) throw new Error(`--last-frame: ${name} takes reference pictures with --input-reference, not frames.`);
  if (list(args.voice).length) throw new Error(`--voice: ${name} takes no recording.`);
  if (text(args.audio)) throw new Error(`--audio: ${name} takes no recording.`);
  const clips = list(args.video);
  if (clips.length > WAND_PREVIS_CLIPS) {
    throw new Error(`--video: ${name} takes ${WAND_PREVIS_CLIPS} source clip: ${clips.length} were given.`);
  }
  if (clips.length && model !== WAND_PREVIS_MODELS.pro.id) {
    throw new Error(`--video: ${name} turns a clip into a white-model previs clip only in the Pro model (${WAND_PREVIS_MODELS.pro.id}); it makes clips from words and reference pictures.`);
  }
  const refs = list(args['input-reference']);
  if (clips.length && refs.length) {
    throw new Error(`--input-reference: ${name} turns a clip into a white model without reference pictures; give a clip or reference pictures, not both.`);
  }
  if (refs.length > WAND_PREVIS_REFS) {
    throw new Error(`--input-reference: ${name} takes at most ${WAND_PREVIS_REFS} reference pictures; ${refs.length} were given.`);
  }
  if (text(args.resolution)) throw new Error(`--resolution: ${name} has no resolution setting: say the resolution in the prompt.`);
  if (durationAsked(args, ctx) !== null) throw new Error(`--duration: ${name} has no length setting: say the length in the prompt.`);
  const askedRatio = text(args['aspect-ratio']);
  if (askedRatio && !WAND_PREVIS_RATIOS.includes(askedRatio)) {
    throw new Error(`--aspect-ratio: ${name} makes ${WAND_PREVIS_RATIOS.join(', ')} clips; ${askedRatio} is not one.`);
  }
  /** @type {Array<Record<string, unknown>>} */
  const contents = [{ type: 'text', text: prompt }];
  if (clips.length) {
    const url = await wandUrl(clips[0], 'video', ctx, name);
    if (url.length > WAND_PREVIS_URL_MAX) {
      throw new Error(`--video: ${name} takes video addresses of at most ${WAND_PREVIS_URL_MAX} characters; ${clips[0]} has ${url.length}.`);
    }
    contents.push({ type: 'video_url', url });
  } else {
    for (const src of refs) {
      const url = await wandUrl(src, 'input-reference', ctx, name);
      if (url.length > WAND_PREVIS_URL_MAX) {
        throw new Error(`--input-reference: ${name} takes picture addresses of at most ${WAND_PREVIS_URL_MAX} characters; ${src} has ${url.length}.`);
      }
      contents.push({ type: 'image_url', url });
    }
  }
  const body = { model, contents, ...(askedRatio ? { settings: { aspect_ratio: askedRatio } } : {}) };
  return { body, route: clips.length ? WAND_PREVIS_RECONSTRUCT_ROUTE : WAND_PREVIS_ROUTE, prompt, seconds: null, resolution: '',
    first: '', last: '', refs, clips, voices: [], said: [] };
}

/** A clip made from what the guide names, landed under assets/video/<out>.mp4. */
/**
 * Land a made clip under `assets/video/<out>.mp4` and say what it is (its length and size from the MP4 when known).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @param {{ prompt: string, seconds: number | null, resolution: string, first: string, last: string, refs: string[], clips: string[], voices: string[], said: string[], targetSeconds?: number | null, characterOrientation?: string }} made
 * @param {any} answer @param {string} url
 */
async function landVideo(model, args, ctx, made, answer, url) {
  if (!url) throw new Error(`${NAME} answered without the video it was asked to make.`);
  const path = landing('video', args.out, 'mp4');
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? made.seconds ?? null;
  const size = facts?.w && facts.h ? { w: facts.w, h: facts.h } : {};
  const taskId = videoTaskId(answer);
  const requestId = text(answer?.request_id);
  const targetSeconds = made.targetSeconds ?? null;
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, ...(dur !== null ? { dur } : {}), hasAudio: true, from: {
      mode: 'generate', prompt: made.prompt, provider: 'tokenhub', model, resolution: made.resolution, ...(dur !== null ? { sec: dur } : {}),
      ...(made.first ? { firstFrame: made.first } : {}), ...(made.last ? { lastFrame: made.last } : {}),
      ...(made.refs.length ? { refs: made.refs } : {}),
      ...(made.clips.length > 1 ? { clips: made.clips } : made.clips.length ? { clip: made.clips[0] } : {}),
      ...(made.voices.length > 1 ? { voices: made.voices } : made.voices.length ? { voice: made.voices[0] } : {}),
    } }],
    receipt: { provider: 'tokenhub', model, src: path, ...(dur !== null ? { dur } : {}), ...(size.w ? { width: size.w, height: size.h } : {}), hasAudio: true,
      ...(made.resolution ? { resolution: made.resolution } : {}), ...(targetSeconds !== null ? { targetSeconds } : {}),
      ...(made.characterOrientation ? { characterOrientation: made.characterOrientation } : {}),
      ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}), ...notes(made.said) },
    cost: billedBy(NAME),
  };
}

/**
 * A project file as the MiniMax H3 guide takes it: an address when the run can give one, else a data URL of the type
 * the guide names (jpg is jpeg, mp3 is mpeg, mov is quicktime).
 * @param {string} src @param {string} flag @param {'image' | 'video' | 'audio'} kind @param {RunContext} ctx @param {string} [model] @returns {Promise<string>}
 */
async function mediaUrl(src, flag, kind, ctx, model = 'minimax-video-h3') {
  const rules = H3_MEDIA[kind];
  const got = await videoFile(src, flag, ctx, videoName(model), {
    ext: rules.ext, formats: rules.formats, mime: rules.mime, bytes: rules.bytes, mb: rules.mb, what: rules.what,
  });
  return got.value;
}

/** How long a clip or recording is, when its length can be read here (from the project, or an MP4's header).
 * @param {string} src @param {RunContext} ctx @returns {Promise<number | null>} */
async function secondsOf(src, ctx) {
  if (isWeb(src)) return null;
  if (ctx.root) return await mediaSeconds(ctx.root, src).catch(() => null);
  try { return mp4Facts(await ctx.read(src))?.seconds ?? null; } catch { return null; }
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
  const numeric = ratios.filter((x) => /^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(x));
  if (!numeric.length) return ratios[0];
  const [w, h] = asked.split(':').map(Number);
  const want = w / h;
  if (!Number.isFinite(want) || !want) return numeric[0];
  return numeric.reduce((best, x) => {
    const [a, b] = x.split(':').map(Number);
    const [c, d] = best.split(':').map(Number);
    return Math.abs(Math.log(a / b) - Math.log(want)) < Math.abs(Math.log(c / d) - Math.log(want)) ? x : best;
  });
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
 * Submit the job, then wait for its task to finish (the image jobs and any other job that answers `task_id`).
 * @param {RunContext} ctx @param {Route} route @param {Record<string, unknown> | string} body @returns {Promise<any>}
 */
async function ask(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const askAbout = (/** @type {string} */ id) => call(NAME, `${base}${route.query}${id}`, { headers }, ctx).then((res) => res.json());
  /* a job kept with the run is waited for, not submitted again */
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  let task = resumed;
  let answer = resumed ? await askAbout(resumed) : null;
  if (!resumed) {
    const post = { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) };
    answer = await (await call(NAME, `${base}${route.path}`, post, ctx)).json();
    task = text(answer?.task_id);
    if (!task) {
      const ids = idsIn(answer, route.kind);
      throw new Error(`${NAME} did not take the request: ${jobFailure(answer, route.kind) || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
  }
  for (let tries = 0; tries < 400; tries++) {
    const status = jobStatus(answer, route.kind);
    if (done(status, route.kind)) return answer;
    if (failed(status, route.kind)) {
      const ids = idsIn(answer, route.kind);
      throw new Error(`${NAME} could not make it: ${jobFailure(answer, route.kind) || status}${ids ? ` (${ids})` : ''}.`);
    }
    await sleep(polling.ms, ctx.signal);
    answer = await askAbout(task);
  }
  throw new Error(`${NAME} did not finish making it.`);
}

/* ── MiniMax H3 (V2 content array) ── */

/**
 * One MiniMax H3 request as the guide names it: `content` (text, then frames or references), `resolution`, `duration`
 * and the ratio for text-to-video (required, never adaptive) or references (optional, adaptive by default; Lite needs
 * a concrete one); a clip from frames takes its picture's shape.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, seconds: number, resolution: string, first: string, last: string,
 *   refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function videoRequest(model, args, ctx) {
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  const mode = videoMode(parts);
  const eff = modeSpec(spec, mode);
  const prompt = videoPrompt(name, args, spec, eff, true);
  if (parts.audio) {
    throw new Error('--audio: MiniMax-Video-H3 takes no recording for lips to follow: write the words in the prompt in quotes, with the clip\'s own sound, or give a recording of whose voice it is with --voice. A clip whose lips follow a recording is fal\'s.');
  }
  if (mode === 'first' || mode === 'firstLast') {
    if (parts.refs.length || parts.clips.length || parts.voices.length) {
      throw new Error(`--input-reference: ${name} takes frames or reference pictures, not both: give one or the other.`);
    }
  }
  const refs = parts.refs;
  const clips = parts.clips;
  const voices = parts.voices;
  if (refs.length > H3_REFS) throw new Error(`--input-reference: ${name} takes at most ${H3_REFS} reference pictures; ${refs.length} were given.`);
  if (clips.length > H3_CLIPS) throw new Error(`--video: ${name} accepts up to ${H3_CLIPS} clips; ${clips.length} were given.`);
  if (voices.length > H3_RECORDINGS) throw new Error(`--voice: ${name} accepts up to ${H3_RECORDINGS} recordings; ${voices.length} were given.`);
  if (voices.length && !refs.length && !clips.length) {
    throw new Error('--voice: MiniMax-Video-H3 needs a reference picture or clip alongside the recording.');
  }
  const items = refs.length + clips.length + voices.length;
  if (items > H3_ITEMS_MAX) {
    throw new Error(`${name} takes at most ${H3_ITEMS_MAX} reference items in all (${H3_REFS} pictures, ${H3_CLIPS} clips, ${H3_RECORDINGS} recordings): ${items} were given.`);
  }
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  let ratio = '';
  if (mode === 'first' || mode === 'firstLast') {
    if (text(args['aspect-ratio'])) throw new Error(`--aspect-ratio: ${name} keeps the shape of the first frame: it takes no aspect-ratio.`);
  } else {
    ratio = videoRatio(name, args, eff).ratio;
  }
  const clipLengths = await Promise.all(clips.map((src) => secondsOf(src, ctx)));
  for (const [i, length] of clipLengths.entries()) {
    if (length !== null && (length < H3_REFERENCE_SECONDS[0] - 0.05 || length > H3_REFERENCE_SECONDS[1] + 0.05)) {
      throw new Error(`--video: ${name} takes reference clips of ${H3_REFERENCE_SECONDS[0]} to ${H3_REFERENCE_SECONDS[1]} s, and ${clips[i]} is ${Math.round(/** @type {number} */ (length) * 10) / 10} s: trim it to the part to use.`);
    }
  }
  const clipTotal = clipLengths.reduce((/** @type {number} */ total, n) => total + (n ?? 0), 0);
  if (clipTotal > H3_REFERENCE_MAX_SECONDS + 0.05) {
    throw new Error(`--video: ${name} takes up to ${H3_REFERENCE_MAX_SECONDS} s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s: trim them.`);
  }
  const voiceLengths = await Promise.all(voices.map((src) => secondsOf(src, ctx)));
  for (const [i, length] of voiceLengths.entries()) {
    if (length !== null && (length < H3_REFERENCE_SECONDS[0] - 0.05 || length > H3_REFERENCE_SECONDS[1] + 0.05)) {
      throw new Error(`--voice: ${name} takes reference recordings of ${H3_REFERENCE_SECONDS[0]} to ${H3_REFERENCE_SECONDS[1]} s, and ${voices[i]} is ${Math.round(/** @type {number} */ (length) * 10) / 10} s: trim it.`);
    }
  }
  const voiceTotal = voiceLengths.reduce((/** @type {number} */ total, n) => total + (n ?? 0), 0);
  if (voiceTotal > H3_REFERENCE_MAX_SECONDS + 0.05) {
    throw new Error(`--voice: ${name} takes up to ${H3_REFERENCE_MAX_SECONDS} s of reference audio in all, and these are ${Math.round(voiceTotal * 10) / 10} s: trim them.`);
  }
  /** @type {Array<Record<string, unknown>>} */
  const content = [{ type: 'text', text: prompt }];
  if (parts.first) {
    content.push({ type: 'image_url', image_url: { url: await mediaUrl(parts.first, 'first-frame', 'image', ctx, model) }, role: 'first_frame' });
    if (parts.last) content.push({ type: 'image_url', image_url: { url: await mediaUrl(parts.last, 'last-frame', 'image', ctx, model) }, role: 'last_frame' });
  }
  for (const src of refs) content.push({ type: 'image_url', image_url: { url: await mediaUrl(src, 'input-reference', 'image', ctx, model) }, role: 'reference_image' });
  for (const src of clips) content.push({ type: 'video_url', video_url: { url: await mediaUrl(src, 'video', 'video', ctx, model) }, role: 'reference_video' });
  for (const src of voices) content.push({ type: 'audio_url', audio_url: { url: await mediaUrl(src, 'voice', 'audio', ctx, model) }, role: 'reference_audio' });
  const resolutionOut = resolution === '2K' ? '2K' : resolution.toUpperCase();
  const ratioOut = mode === 'omni' && ratio === 'adaptive' ? '' : ratio;
  const body = { model, content, resolution: resolutionOut, duration: seconds, ...(ratioOut ? { ratio: ratioOut } : {}) };
  if (Buffer.byteLength(JSON.stringify(body)) > H3_BODY_BYTES) {
    throw new Error(`${name} takes requests of at most ${Math.round(H3_BODY_BYTES / 1024 / 1024)} MB with files inline: these files are larger. Use smaller or fewer files.`);
  }
  return { body, prompt, seconds, resolution, first: parts.first, last: parts.last, refs, clips, voices, said: [] };
}

/* ── WAND-Vega-Video-1.0-Lite ── */

/**
 * One WAND-Vega-Video-1.0-Lite request as the guide names it: `content[]` (a text element, frames, or reference
 * pictures, clips and recordings as web addresses), `resolution`, `duration` and optionally `ratio`.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, seconds: number, resolution: string, first: string,
 *   last: string, refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function wandVideoRequest(model, args, ctx) {
  const name = WAND_VIDEO_NAME;
  const prompt = needed(args, 'prompt');
  if (text(args.audio)) {
    throw new Error(`--audio: ${WAND_VIDEO_NAME} takes no recording for lips to follow: write the words in the prompt in quotes, or give a reference recording with --voice. A clip whose lips follow a recording is fal's.`);
  }
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  const eff = modeSpec(spec, 'omni');
  const refs = parts.refs;
  const clips = parts.clips;
  const voices = parts.voices;
  if (refs.length > WAND_VIDEO_REFS) throw new Error(`--input-reference: ${WAND_VIDEO_NAME} takes at most ${WAND_VIDEO_REFS} reference pictures; ${refs.length} were given.`);
  if (clips.length > WAND_VIDEO_CLIPS) throw new Error(`--video: ${WAND_VIDEO_NAME} accepts up to ${WAND_VIDEO_CLIPS} reference clips; ${clips.length} were given.`);
  if (voices.length > WAND_VIDEO_RECORDINGS) throw new Error(`--voice: ${WAND_VIDEO_NAME} accepts up to ${WAND_VIDEO_RECORDINGS} reference recordings; ${voices.length} were given.`);
  if (voices.length && !refs.length && !clips.length && !parts.first) {
    throw new Error(`--voice: ${WAND_VIDEO_NAME} needs a reference picture or clip alongside the recording.`);
  }
  const items = refs.length + clips.length + voices.length;
  if (items > WAND_VIDEO_ITEMS) {
    throw new Error(`${WAND_VIDEO_NAME} takes at most ${WAND_VIDEO_ITEMS} reference items in all (${WAND_VIDEO_REFS} pictures, ${WAND_VIDEO_CLIPS} clips, ${WAND_VIDEO_RECORDINGS} recordings): ${items} were given.`);
  }
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  const askedRatio = text(args['aspect-ratio']);
  if (askedRatio && askedRatio !== 'adaptive' && !WAND_VIDEO_RATIOS.includes(askedRatio)) {
    throw new Error(`--aspect-ratio: ${WAND_VIDEO_NAME} makes ${WAND_VIDEO_RATIOS.join(', ')}, adaptive clips; ${askedRatio} is not one.`);
  }
  const ratio = askedRatio && askedRatio !== 'adaptive' ? askedRatio : '';
  /** @type {Array<Record<string, unknown>>} */
  const content = [{ type: 'text', text: prompt }];
  if (parts.first) content.push({ type: 'image_url', image_url: { url: await wandUrl(parts.first, 'first-frame', ctx) }, role: 'first_frame' });
  if (parts.last) content.push({ type: 'image_url', image_url: { url: await wandUrl(parts.last, 'last-frame', ctx) }, role: 'last_frame' });
  for (const src of refs) content.push({ type: 'image_url', image_url: { url: await wandUrl(src, 'input-reference', ctx) }, role: 'reference_image' });
  for (const src of clips) content.push({ type: 'video_url', video_url: { url: await wandUrl(src, 'video', ctx) }, role: 'reference_video' });
  for (const src of voices) content.push({ type: 'audio_url', audio_url: { url: await wandUrl(src, 'voice', ctx) }, role: 'reference_audio' });
  const body = { model, content, resolution: WAND_VIDEO_SIZE_NAMES[resolution] ?? resolution, duration: seconds, ...(ratio ? { ratio } : {}) };
  return { body, prompt, seconds, resolution, first: parts.first, last: parts.last, refs, clips, voices, said: [] };
}

/* ── hy-video-v1.5 ── */

/**
 * One hy-video-v1.5 request as the guide names it: text-to-video from the prompt with its aspect ratio, or
 * image-to-video from one picture (`image` as a Base64 data URL or `image_url`), fixed at 5 s and 720p.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @returns {Promise<{ body: Record<string, unknown>, prompt: string, seconds: number, resolution: string, first: string,
 *   last: string, refs: string[], clips: string[], voices: string[], said: string[] }>}
 */
async function hyVideoRequest(model, args, ctx) {
  const name = HY_VIDEO_NAME;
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
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const mode = first ? 'first' : 'text';
  const eff = modeSpec(spec, mode);
  const prompt = text(args.prompt);
  if (!prompt && !first) needed(args, 'prompt');
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  const askedRatio = text(args['aspect-ratio']);
  let aspect = '';
  if (first) {
    if (askedRatio) throw new Error(`--aspect-ratio: ${HY_VIDEO_NAME} keeps the shape of the first frame: it takes no aspect-ratio.`);
  } else {
    aspect = videoRatio(HY_VIDEO_NAME, args, eff).ratio;
  }
  /** @type {Record<string, string>} */
  let picture = {};
  if (first) {
    const got = await videoFile(first, 'first-frame', ctx, HY_VIDEO_NAME, {
      ext: HY_VIDEO_EXT, formats: 'jpg, jpeg or png pictures', mime: HY_VIDEO_MIME, bytes: HY_VIDEO_BYTES, mb: 10, what: 'pictures',
    });
    picture = got.linked ? { image_url: got.value } : { image: got.value };
  }
  const body = { model, ...(prompt ? { prompt } : {}), ...picture, duration: seconds, resolution: HY_VIDEO_SIZE, ...(aspect ? { aspect_ratio: aspect } : {}) };
  return { body, prompt, seconds, resolution: HY_VIDEO_SIZE, first, last: '', refs: [], clips: [], voices: [], said: [] };
}

/* ── PixVerse's five models ── */

const PIX_IMAGE_HOW = {
  ext: ['jpg', 'jpeg', 'png', 'webp'], formats: 'jpg, jpeg, png or webp pictures',
  mime: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' },
  bytes: 20 * 1024 * 1024, mb: 20, what: 'pictures',
};
const PIX_REF_IMAGE_HOW_V7 = { ...PIX_IMAGE_HOW, bytes: 10 * 1024 * 1024, mb: 10 };
const PIX_VIDEO_HOW = {
  ext: ['mp4', 'mov'], formats: 'mp4 or mov clips',
  mime: { mp4: 'video/mp4', mov: 'video/quicktime' },
  bytes: 50 * 1024 * 1024, mb: 50, what: 'clips',
};
const PIX_AUDIO_HOW = {
  ext: ['mp3', 'm4a', 'wav'], formats: 'mp3, m4a or wav recordings',
  mime: { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' },
  bytes: 15 * 1024 * 1024, mb: 15, what: 'recordings',
};

/** The refusal in a PixVerse answer: `ErrCode` 0 is success, 500090 the balance, the rest a refusal. @param {any} answer @param {string} what @returns {Error | null} */
function pixRefusal(answer, what) {
  const code = number(answer?.ErrCode);
  if (code === null || code === 0) return errorRefusal(answer, what, { balanceCodes: ['500090'] });
  if (code === 500090) return noBalance(NAME);
  const ids = [text(answer?.request_id), text(answer?.Resp?.id)].filter(Boolean).join(', ');
  return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.ErrMsg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
}

/** One PixVerse request. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function pixverseRequest(model, args, ctx) {
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  const mode = videoMode(parts);
  const eff = modeSpec(spec, mode);
  if (parts.audio) {
    throw new Error(`--audio: ${name} takes no recording for lips to follow: write the words in the prompt in quotes.`);
  }
  if (parts.voices.length && spec.voice === undefined) throw new Error(`--voice: ${name} takes no reference recordings.`);
  if (mode === 'firstLast' && spec.frames !== true) {
    throw new Error(`--last-frame: ${name} takes one image as its first frame: there is no last frame.`);
  }
  if (mode === 'first' || mode === 'firstLast') {
    if (parts.refs.length) throw new Error(`--input-reference: ${name} takes no reference pictures with a first frame.`);
    if (parts.clips.length) throw new Error(`--video: ${name} takes no reference clips with a first frame.`);
    if (parts.voices.length) throw new Error(`--voice: ${name} takes no reference recordings with a first frame.`);
  }
  if (mode === 'omni') {
    if (parts.refs.length > (Number(spec.refs) || 0)) {
      throw new Error((Number(spec.refs) || 0) === 0
        ? `--input-reference: ${name} takes no reference pictures; ${parts.refs.length} were given.`
        : `--input-reference: ${name} takes at most ${spec.refs} reference pictures; ${parts.refs.length} were given.`);
    }
    if (parts.clips.length > (Number(spec.clip) || 0)) {
      throw new Error((Number(spec.clip) || 0) === 0
        ? `--video: ${name} takes no reference clips; ${parts.clips.length} were given.`
        : `--video: ${name} takes at most ${spec.clip} reference clips; ${parts.clips.length} were given.`);
    }
    const voiceCap = Number(spec.voice) || 0;
    if (parts.voices.length > voiceCap) {
      throw new Error(voiceCap === 0 ? `--voice: ${name} takes no reference recordings; ${parts.voices.length} were given.`
        : `--voice: ${name} takes at most ${voiceCap} reference recordings; ${parts.voices.length} were given.`);
    }
    if (parts.voices.length && !parts.refs.length && !parts.clips.length) {
      throw new Error(`--voice: ${name} needs a reference picture or clip alongside the recording.`);
    }
  }
  const prompt = videoPrompt(name, args, spec, eff, true);
  if (mode === 'text' || mode === 'omni') {
    const { resolution } = videoResolution(name, args, spec, eff);
    const { seconds } = videoSeconds(name, args, ctx, spec, eff);
    if (model === PIXVERSE_MODELS.v56 && resolution === '1080p' && seconds === 10) {
      throw new Error(`--duration: ${name} at 1080p makes 5 or 8 second clips; 10 is not one.`);
    }
    const { ratio } = videoRatio(name, args, eff);
    const quality = resolution === '2K' ? '2k' : resolution;
    if (mode === 'text') {
      const body = { model, prompt, duration: seconds, quality, ...(ratio ? { aspect_ratio: ratio } : {}) };
      return { route: PIX_TEXT_ROUTE, body, prompt, seconds, resolution, first: '', last: '', refs: [], clips: [], voices: [], said: [] };
    }
    /** @type {Array<Record<string, unknown>>} */
    const images = [];
    for (const src of parts.refs) {
      const got = await videoFile(src, 'input-reference', ctx, name, model === PIXVERSE_MODELS.v7 ? PIX_REF_IMAGE_HOW_V7 : PIX_IMAGE_HOW);
      images.push({ img_id: got.value });
    }
    /** @type {Array<Record<string, unknown>>} */
    const videos = [];
    const clipLengths = [];
    for (const src of parts.clips) {
      const got = await videoFile(src, 'video', ctx, name, PIX_VIDEO_HOW);
      const length = await secondsOf(src, ctx);
      if (length !== null && length <= 3) {
        throw new Error(`--video: ${name} takes reference clips longer than 3 s, and ${src} is ${Math.round(length * 10) / 10} s: trim it to the part to use.`);
      }
      clipLengths.push(length);
      videos.push({ video_url: got.value });
    }
    const clipKnown = clipLengths.filter((n) => n !== null);
    const clipTotal = clipKnown.reduce((/** @type {number} */ total, n) => total + /** @type {number} */ (n), 0);
    if (clipTotal > 30 + 0.05) throw new Error(`--video: ${name} takes up to 30 s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s: trim them.`);
    if (parts.clips.length && clipKnown.length === parts.clips.length && clipTotal < 3 - 0.05) {
      throw new Error(`--video: ${name} takes at least 3 s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s.`);
    }
    /** @type {Array<Record<string, unknown>>} */
    const recordings = [];
    const voiceLengths = [];
    for (const src of parts.voices) {
      const got = await videoFile(src, 'voice', ctx, name, PIX_AUDIO_HOW);
      const length = await secondsOf(src, ctx);
      if (length !== null && length <= 3) {
        throw new Error(`--voice: ${name} takes reference recordings longer than 3 s, and ${src} is ${Math.round(length * 10) / 10} s: trim it.`);
      }
      voiceLengths.push(length);
      recordings.push({ audio_url: got.value });
    }
    const voiceKnown = voiceLengths.filter((n) => n !== null);
    const voiceTotal = voiceKnown.reduce((/** @type {number} */ total, n) => total + /** @type {number} */ (n), 0);
    if (voiceTotal > 30 + 0.05) throw new Error(`--voice: ${name} takes up to 30 s of reference audio in all, and these are ${Math.round(voiceTotal * 10) / 10} s: trim them.`);
    if (parts.voices.length && voiceKnown.length === parts.voices.length && voiceTotal < 3 - 0.05) {
      throw new Error(`--voice: ${name} takes at least 3 s of reference audio in all, and these are ${Math.round(voiceTotal * 10) / 10} s.`);
    }
    const body = { model, prompt,
      ...(images.length ? { image_references: images } : {}), ...(videos.length ? { video_references: videos } : {}),
      ...(recordings.length ? { audio_references: recordings } : {}),
      duration: seconds, quality, ...(ratio ? { aspect_ratio: ratio } : {}) };
    return { route: PIX_REF_ROUTE, body, prompt, seconds, resolution, first: '', last: '', refs: parts.refs, clips: parts.clips, voices: parts.voices, said: [] };
  }
  /* image-to-video or start-end-to-video: no aspect_ratio */
  if (text(args['aspect-ratio'])) {
    throw new Error(`--aspect-ratio: ${name} keeps the shape of the input pictures: it takes no aspect-ratio.`);
  }
  const { resolution } = videoResolution(name, args, spec, eff);
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  if (model === PIXVERSE_MODELS.v56 && resolution === '1080p' && seconds === 10) {
    throw new Error(`--duration: ${name} at 1080p makes 5 or 8 second clips; 10 is not one.`);
  }
  const quality = resolution === '2K' ? '2k' : resolution;
  if (mode === 'firstLast') {
    const firstImg = (await videoFile(parts.first, 'first-frame', ctx, name, PIX_IMAGE_HOW)).value;
    const lastImg = (await videoFile(parts.last, 'last-frame', ctx, name, PIX_IMAGE_HOW)).value;
    const body = { model, prompt, first_frame_img: firstImg, last_frame_img: lastImg, duration: seconds, quality };
    return { route: PIX_START_END_ROUTE, body, prompt, seconds, resolution, first: parts.first, last: parts.last, refs: [], clips: [], voices: [], said: [] };
  }
  const img = (await videoFile(parts.first, 'first-frame', ctx, name, PIX_IMAGE_HOW)).value;
  const body = { model, prompt, img_id: img, duration: seconds, quality };
  return { route: PIX_IMAGE_ROUTE, body, prompt, seconds, resolution, first: parts.first, last: '', refs: [], clips: [], voices: [], said: [] };
}

/** Submit a PixVerse job and wait for its video_id: `ErrCode` 0 and `Resp.video_id`, then `Resp.status` 1 success. @param {RunContext} ctx @param {Route} route @param {Record<string, unknown>} body */
async function askPixVerse(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) id = resumed;
  else {
    const response = await call(NAME, `${base}${route.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 401, 403, 404, 409, 422, 429, 500, 503, 504] });
    const answer = /** @type {any} */ (await response.clone().json().catch(() => null));
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403 && answer && typeof answer === 'object') {
        const refusal = pixRefusal(answer, 'could not make it');
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video job it was asked to make.`);
    const refusal = pixRefusal(answer, 'did not take the request');
    if (refusal) throw refusal;
    id = text(answer?.Resp?.video_id);
    if (!id) {
      const ids = text(answer?.request_id);
      throw new Error(`${NAME} did not take the request: ${text(answer?.ErrMsg) || 'no video id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  for (let tries = 0; ; tries++) {
    const got = await call(NAME, `${base}${route.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const answer = /** @type {any} */ (await got.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    const refusal = pixRefusal(answer, 'could not make it');
    if (refusal) throw refusal;
    const resp = answer?.Resp ?? {};
    const status = number(resp?.status);
    if (status === 1) {
      const url = text(resp?.url);
      if (!url) throw new Error(`${NAME} answered without the video it was asked to make.`);
      return { answer: { ...answer, task_id: id }, id, url };
    }
    if (status === 6 || status === 7 || status === 8) {
      const why = status === 6 ? 'the task result was deleted' : status === 7 ? 'content review failed' : 'generation failed';
      const ids = [id, text(answer?.request_id)].filter(Boolean).join(', ');
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
  }
}

/* ── Kling's ten models ── */

const KLING_VIDEO_PROMPT = /** @type {Record<string, { ascii: number, other: number } | number>} */ ({
  [KLING_VIDEO_MODELS.flash]: { ascii: 26000, other: 11000 },
  [KLING_VIDEO_MODELS.v4]: { ascii: 26000, other: 11000 },
  [KLING_VIDEO_MODELS.v3]: 3072,
  [KLING_VIDEO_MODELS.omni]: 3072,
  [KLING_VIDEO_MODELS.turbo]: 2500,
  [KLING_VIDEO_MODELS.o1]: 2500,
  [KLING_VIDEO_MODELS.v26]: 2500,
  [KLING_VIDEO_MODELS.v25]: 2500,
  [KLING_VIDEO_MODELS.motion3]: 2500,
  [KLING_VIDEO_MODELS.motion26]: 2500,
});
const KLING_IMAGE_EXT = ['jpg', 'jpeg', 'png'];
const KLING_IMAGE_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const KLING_VIDEO_EXT = ['mp4', 'mov'];
const KLING_VIDEO_MIME = { mp4: 'video/mp4', mov: 'video/quicktime' };

/** A Kling prompt, checked by the model's character rule (V3's image-to-video caps at 2500, its text-to-video at 3072). @param {string} model @param {string} name @param {string} prompt @param {string} [mode] */
function checkKlingVideoPrompt(model, name, prompt, mode = 'text') {
  const limit = KLING_VIDEO_PROMPT[model];
  if (typeof limit === 'number') {
    const cap = model === KLING_VIDEO_MODELS.v3 && mode !== 'text' ? 2500 : limit;
    if (prompt.length > cap) throw new Error(`--prompt: ${name} takes prompts of at most ${cap} characters; this one has ${prompt.length}.`);
    return;
  }
  if (!klingPromptFits(prompt, limit.ascii, limit.other)) {
    throw new Error(`--prompt: ${name} takes prompts where 英文/${limit.ascii} + 非英文/${limit.other} is at most 1; this one is longer.`);
  }
}

/** One Kling request and its route. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function klingVideoRequest(model, args, ctx) {
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  const motion = KLING_MOTION_IDS.includes(model);
  if (text(args.audio)) {
    throw new Error(`--audio: ${name} takes no recording for lips to follow: write the words in the prompt in quotes.`);
  }
  if (parts.voices.length) {
    throw new Error(`--voice: ${name} takes a voice id made in Kling's voice manager, not a recording; write the speech in the prompt.`);
  }
  if (motion) {
    if (parts.last) throw new Error(`--last-frame: ${name} takes one image as the person to move: there is no last frame.`);
    if (parts.refs.length) throw new Error(`--input-reference: ${name} takes no reference pictures; give the person with --first-frame.`);
    if (!parts.first) throw new Error(`--first-frame: ${name} needs one image of the person with --first-frame.`);
    if (parts.clips.length !== 1) {
      throw new Error(parts.clips.length ? `--video: ${name} takes one motion reference clip; ${parts.clips.length} were given.` : `--video: ${name} needs one motion reference clip with --video.`);
    }
    const prompt = text(args.prompt);
    if (prompt) checkKlingVideoPrompt(model, name, prompt, 'omni');
    const orientation = text(args['character-orientation']) || 'image';
    if (orientation !== 'image' && orientation !== 'video') {
      throw new Error(`--character-orientation: ${name} takes image or video; ${orientation} is not one.`);
    }
    if (durationAsked(args, ctx) !== null) throw new Error(`--duration: ${name} follows the motion clip's length: it takes no length setting.`);
    if (text(args['aspect-ratio'])) throw new Error(`--aspect-ratio: ${name} follows the motion clip's shape: it takes no aspect-ratio.`);
    const { resolution } = videoResolution(name, args, spec, modeSpec(spec, 'omni'));
    const imageHow = {
      ext: KLING_IMAGE_EXT, formats: 'jpg, jpeg or png pictures', mime: KLING_IMAGE_MIME,
      bytes: 50 * 1024 * 1024, mb: 50, what: 'pictures',
    };
    const image = (await videoFile(parts.first, 'first-frame', ctx, name, imageHow)).value;
    const clipHow = {
      ext: KLING_VIDEO_EXT, formats: 'mp4 or mov clips', mime: KLING_VIDEO_MIME,
      bytes: 100 * 1024 * 1024, mb: 100, what: 'clips', requireUrl: true,
    };
    const clip = (await videoFile(parts.clips[0], 'video', ctx, name, clipHow)).value;
    const length = await secondsOf(parts.clips[0], ctx);
    if (length !== null && length < 3 - 0.05) {
      throw new Error(`--video: ${name} takes motion clips of at least 3 s, and ${parts.clips[0]} is ${Math.round(length * 10) / 10} s.`);
    }
    const maxSeconds = orientation === 'image' ? 10 : 30;
    if (length !== null && length > maxSeconds + 0.05) {
      throw new Error(`--video: ${name} takes motion clips of at most ${maxSeconds} s when the person faces ${orientation === 'image' ? 'as in the picture' : 'as in the video'}, and ${parts.clips[0]} is ${Math.round(length * 10) / 10} s: trim it.`);
    }
    const contents = [
      ...(prompt ? [{ type: 'prompt', text: prompt }] : []),
      { type: 'image', url: image },
      { type: 'video', url: clip },
    ];
    const body = { model, contents, settings: { character_orientation: orientation, resolution } };
    return { route: KLING_VIDEO_MOTION_ROUTE, body, prompt, seconds: length, resolution, first: parts.first, last: '', refs: [], clips: parts.clips, voices: [], said: [], characterOrientation: orientation };
  }
  const omniModel = model === KLING_VIDEO_MODELS.omni || model === KLING_VIDEO_MODELS.o1;
  const v4Model = model === KLING_VIDEO_MODELS.v4 || model === KLING_VIDEO_MODELS.flash;
  if (!v4Model && !omniModel && (parts.refs.length || parts.clips.length)) {
    if (parts.refs.length) throw new Error(`--input-reference: ${name} takes no reference pictures.`);
    throw new Error(`--video: ${name} makes a clip from words or a first frame, not from a clip.`);
  }
  const frames = Boolean(parts.first);
  let mode = frames ? (parts.last ? 'firstLast' : 'first') : 'text';
  const hasRefs = parts.refs.length > 0 || parts.clips.length > 0;
  if (omniModel) mode = 'omni';
  else if (v4Model && hasRefs) mode = 'omni';
  const eff = modeSpec(spec, mode);
  if (mode === 'firstLast' && spec.frames !== true) {
    throw new Error(`--last-frame: ${name} takes one image as its first frame: there is no last frame.`);
  }
  if (mode === 'omni') {
    if (model === KLING_VIDEO_MODELS.flash && parts.last) {
      throw new Error(`--last-frame: ${name} takes one image as its first frame: there is no last frame.`);
    }
    if (parts.refs.length > (Number(eff.refs ?? spec.refs) || 0)) {
      throw new Error(`--input-reference: ${name} takes at most ${Number(eff.refs ?? spec.refs) || 0} reference pictures; ${parts.refs.length} were given.`);
    }
    if (parts.clips.length > (Number(eff.clip ?? spec.clip) || 0)) {
      throw new Error(`--video: ${name} takes at most ${Number(eff.clip ?? spec.clip) || 0} reference clips; ${parts.clips.length} were given.`);
    }
    if (model === KLING_VIDEO_MODELS.omni || model === KLING_VIDEO_MODELS.o1) {
      if (parts.clips.length > 1) throw new Error(`--video: ${name} takes one reference clip; ${parts.clips.length} were given.`);
      if (parts.clips.length && parts.refs.length > 4) {
        throw new Error(`--input-reference: ${name} takes at most 4 reference pictures alongside a reference clip; ${parts.refs.length} were given.`);
      }
      if (model === KLING_VIDEO_MODELS.o1 && frames && parts.refs.length) {
        throw new Error(`--input-reference: ${name} takes no reference pictures alongside first or last frames.`);
      }
      if (model === KLING_VIDEO_MODELS.omni && parts.last && parts.clips.length) {
        throw new Error(`--last-frame: ${name} takes no last frame with a reference clip; give one or the other.`);
      }
    }
    if (v4Model) {
      const total = parts.refs.length + parts.clips.length + (parts.first ? 1 : 0) + (parts.last ? 1 : 0);
      if (total > 15) throw new Error(`${name} takes at most 15 reference materials in all: ${total} were given.`);
    }
  }
  const promptRequired = mode === 'text' || mode === 'first' || mode === 'firstLast' || mode === 'omni';
  const prompt = text(args.prompt);
  if (promptRequired && !prompt) needed(args, 'prompt');
  if (prompt) checkKlingVideoPrompt(model, name, prompt, mode);
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  const resolutionOut = resolution === '4K' ? '4k' : resolution;
  if (model === KLING_VIDEO_MODELS.v26 && mode === 'firstLast' && resolution !== '720p') {
    throw new Error(`--resolution: ${name} makes clips between first and last frames at 720p only; ${resolution} is not one.`);
  }
  if (model === KLING_VIDEO_MODELS.v25 && mode === 'firstLast' && resolution !== '1080p') {
    throw new Error(`--resolution: ${name} makes clips between first and last frames at 1080p only; ${resolution} is not one.`);
  }
  if (model === KLING_VIDEO_MODELS.o1 && mode === 'omni' && parts.first && !parts.last && !hasRefs && seconds !== 5 && seconds !== 10) {
    throw new Error(`--duration: ${name} makes 5 or 10 second clips from a first frame alone; ${seconds} is not one.`);
  }
  const askedRatio = text(args['aspect-ratio']);
  let ratio = '';
  if (mode === 'first' || mode === 'firstLast') {
    if (askedRatio) throw new Error(`--aspect-ratio: ${name} keeps the shape of the input picture: it takes no aspect-ratio.`);
  } else if (mode === 'text') {
    ratio = videoRatio(name, args, eff).ratio;
  } else {
    const ratios = eff.ratios ?? KLING_RATIOS;
    if (askedRatio && !ratios.includes(askedRatio)) {
      throw new Error(`--aspect-ratio: ${name} makes ${ratios.join(', ')} clips; ${askedRatio} is not one.`);
    }
    if (omniModel && (frames || parts.clips.length)) ratio = askedRatio;
    else ratio = askedRatio || eff.defaultRatio || (v4Model ? 'adaptive' : '16:9');
  }
  const imageBytesLimit = model === KLING_VIDEO_MODELS.v4 ? 30 * 1024 * 1024 : 50 * 1024 * 1024;
  const imageHow = {
    ext: KLING_IMAGE_EXT, formats: 'jpg, jpeg or png pictures', mime: KLING_IMAGE_MIME,
    bytes: imageBytesLimit, mb: Math.round(imageBytesLimit / 1048576), what: 'pictures',
    linkBytes: imageBytesLimit,
  };
  /** @type {string[]} */
  const imageUrls = [];
  let imageRaw = 0;
  let imageEncoded = 0;
  const addImage = async (/** @type {string} */ src, /** @type {string} */ flag) => {
    const got = await videoFile(src, flag, ctx, name, imageHow);
    imageRaw += got.rawBytes;
    imageEncoded += got.encodedBytes;
    imageUrls.push(got.value);
    return got.value;
  };
  const firstValue = parts.first ? await addImage(parts.first, 'first-frame') : '';
  const lastValue = parts.last ? await addImage(parts.last, 'last-frame') : '';
  if (imageRaw >= 75 * 1024 * 1024 || imageEncoded > 100 * 1024 * 1024) {
    throw new Error(`${name} takes inline Base64 images of less than 75 MB (100 MB encoded) in all; these are larger.`);
  }
  /** @type {Array<Record<string, unknown>>} */
  const contents = [];
  if (prompt) contents.push({ type: 'prompt', text: prompt });
  if (mode === 'first' || mode === 'firstLast') {
    contents.push({ type: 'first_frame', url: firstValue });
    if (mode === 'firstLast') contents.push({ type: 'last_frame', url: lastValue });
  } else if (mode === 'omni') {
    if (firstValue) contents.push({ type: 'first_frame', url: firstValue });
    if (lastValue) contents.push({ type: 'last_frame', url: lastValue });
    for (const src of parts.refs) {
      const got = await videoFile(src, 'input-reference', ctx, name, { ...imageHow, bytes: imageBytesLimit, mb: Math.round(imageBytesLimit / 1048576) });
      if (imageRaw + got.rawBytes >= 75 * 1024 * 1024 || imageEncoded + got.encodedBytes > 100 * 1024 * 1024) {
        throw new Error(`${name} takes inline Base64 images of less than 75 MB (100 MB encoded) in all; these are larger.`);
      }
      imageRaw += got.rawBytes;
      imageEncoded += got.encodedBytes;
      contents.push({ type: 'refer_image', url: got.value });
    }
    let clipRaw = 0;
    let clipEncoded = 0;
    let clipKnown = 0;
    let clipTotal = 0;
    for (const src of parts.clips) {
      const requireUrl = model === KLING_VIDEO_MODELS.v4;
      const clipLimit = requireUrl ? 300 * 1024 * 1024 : 200 * 1024 * 1024;
      const got = await videoFile(src, 'video', ctx, name, {
        ext: KLING_VIDEO_EXT, formats: 'mp4 or mov clips', mime: KLING_VIDEO_MIME,
        bytes: clipLimit, mb: Math.round(clipLimit / 1048576), what: 'clips', requireUrl,
      });
      clipRaw += got.rawBytes;
      clipEncoded += got.encodedBytes;
      if (clipRaw > 75 * 1024 * 1024 || clipEncoded > 100 * 1024 * 1024) {
        throw new Error(`${name} takes inline Base64 clips of at most 75 MB (100 MB encoded) in all; these are larger.`);
      }
      const length = await secondsOf(src, ctx);
      if (model === KLING_VIDEO_MODELS.v4) {
        if (length !== null && (length < 3 - 0.05 || length > 30 + 0.05)) {
          throw new Error(`--video: ${name} takes reference clips of 3 to 30 s, and ${src} is ${Math.round(length * 10) / 10} s.`);
        }
        if (length !== null) { clipKnown += 1; clipTotal += length; }
      } else if (length !== null && (length < 3 - 0.05 || length > 15.5 + 0.05)) {
        throw new Error(`--video: ${name} takes reference clips of 3 to 15.5 s, and ${src} is ${Math.round(length * 10) / 10} s.`);
      }
      contents.push({ type: 'feature_video', url: got.value });
    }
    if (model === KLING_VIDEO_MODELS.v4 && parts.clips.length) {
      if (clipTotal > 30 + 0.05) throw new Error(`--video: ${name} takes up to 30 s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s: trim them.`);
      if (clipKnown === parts.clips.length && clipTotal < 3 - 0.05) {
        throw new Error(`--video: ${name} takes at least 3 s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s.`);
      }
    }
  }
  const settings = { resolution: resolutionOut, ...(ratio ? { aspect_ratio: ratio } : {}), duration: seconds };
  const route = mode === 'text' ? KLING_VIDEO_TEXT_ROUTE
    : mode === 'omni' ? KLING_VIDEO_OMNI_ROUTE : KLING_VIDEO_IMAGE_ROUTE;
  const body = mode === 'text' ? { model, prompt, settings } : { model, contents, settings };
  return { route, body, prompt, seconds, resolution, first: parts.first, last: parts.last, refs: parts.refs, clips: parts.clips, voices: [], said: [] };
}

/* ── Vidu's seven models ── */

const VIDU_IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp'];
const VIDU_IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const VIDU_IMAGE_HOW = {
  ext: VIDU_IMAGE_EXT, formats: 'png, jpeg, jpg or webp pictures', mime: VIDU_IMAGE_MIME,
  bytes: 15 * 1024 * 1024, mb: 15, what: 'pictures', linkBytes: 50 * 1024 * 1024,
};
const VIDU_VIDEO_HOW = {
  ext: ['mp4', 'avi', 'mov'], formats: 'mp4, avi or mov clips',
  mime: { mp4: 'video/mp4', mov: 'video/quicktime', avi: 'video/x-msvideo' },
  bytes: 20 * 1024 * 1024, mb: 20, what: 'clips',
};

/** The refusal in a Vidu answer: `err_code` non-empty is a failure (CreditInsufficient is the balance), as is an `error` envelope. @param {any} answer @param {string} what @returns {Error | null} */
function viduRefusal(answer, what) {
  const code = text(answer?.err_code);
  if (!code) return errorRefusal(answer, what, { balanceCodes: ['CreditInsufficient'] });
  if (code === 'CreditInsufficient') return noBalance(NAME);
  const why = text(answer?.message) || text(answer?.error?.message) || code;
  const ids = [text(answer?.request_id), text(answer?.task_id)].filter(Boolean).join(', ');
  return Object.assign(new Error(`${NAME} ${what}: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
}

/** One Vidu request and its route. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function viduVideoRequest(model, args, ctx) {
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  if (parts.audio) throw new Error(`--audio: ${name} takes no recording for lips to follow: write the words in the prompt in quotes.`);
  if (parts.voices.length) throw new Error(`--voice: ${name} takes no reference recordings.`);
  const first = parts.first;
  const last = parts.last;
  const frames = Boolean(first);
  if (frames && (parts.refs.length || parts.clips.length || parts.voices.length)) {
    throw new Error(`--input-reference: ${name} takes frames or references, not both: give one or the other.`);
  }
  let mode = frames ? (last ? 'firstLast' : 'first') : (parts.refs.length || parts.clips.length ? 'omni' : 'text');
  const supports = (/** @type {string} */ m) => (spec.modes ?? []).includes(/** @type {any} */ (m === 'omni' ? (spec.refs ? 'refs' : 'omni') : m));
  if (mode === 'first' && !supports('first')) throw new Error(`--first-frame: ${name} starts from words${spec.refs ? ' or reference pictures' : ''}, not from a first frame.`);
  if (mode === 'firstLast' && spec.frames !== true) throw new Error(`--last-frame: ${name} takes ${supports('first') ? 'one picture as its first frame' : 'no frames'}: there is no last frame.`);
  if (mode === 'text' && !supports('text')) throw new Error(`--prompt: ${name} makes clips from a first frame or reference pictures, not from words alone; give a picture with --first-frame or --input-reference.`);
  if (mode === 'omni') {
    if (parts.clips.length && model !== VIDU_VIDEO_MODELS.q2pro) {
      throw new Error(`--video: ${name} takes no reference clip; Vidu-Video-q2.0-pro alone takes videos in reference-to-video.`);
    }
    if (parts.clips.length > 1) throw new Error(`--video: ${VIDU_VIDEO_MODELS.q2pro} takes one reference clip; ${parts.clips.length} were given.`);
  }
  const eff = modeSpec(spec, mode);
  const prompt = videoPrompt(name, args, spec, eff, Boolean(eff.promptRequired));
  const clipHow = VIDU_VIDEO_HOW;
  {
    const { seconds } = videoSeconds(name, args, ctx, spec, eff);
    const { resolution, explicit: resExplicit } = videoResolution(name, args, spec, eff);
    let ratio = '';
    if (mode === 'text' || mode === 'omni') {
      ratio = videoRatio(name, args, eff).ratio;
    } else if (text(args['aspect-ratio'])) {
      throw new Error(`--aspect-ratio: ${name} keeps the shape of the input pictures: it takes no aspect-ratio.`);
    }
    const resField = resExplicit ? { resolution: resolution === '2K' || resolution === '4K' ? resolution : resolution } : {};
    if (mode === 'text') {
      const body = { model, prompt, duration: seconds, ...(ratio ? { aspect_ratio: ratio } : {}), ...resField };
      return { route: VIDU_VIDEO_TEXT_ROUTE, body, prompt, seconds, resolution, first: '', last: '', refs: [], clips: [], voices: [], said: [] };
    }
    if (mode === 'first' || mode === 'firstLast') {
      /** @type {string[]} */
      const images = [];
      let raw = 0;
      let encoded = 0;
      const convert = async (/** @type {string} */ src, /** @type {string} */ flag) => {
        const got = await videoFile(src, flag, ctx, name, VIDU_IMAGE_HOW);
        raw += got.rawBytes;
        encoded += got.encodedBytes;
        if (raw > 15 * 1024 * 1024 || encoded > 20 * 1024 * 1024) {
          throw new Error(`${name} takes inline Base64 pictures of at most 15 MB (20 MB encoded) in all; these are larger.`);
        }
        images.push(got.value);
      };
      await convert(first, 'first-frame');
      if (mode === 'firstLast') await convert(last, 'last-frame');
      const body = { model, images, ...(prompt ? { prompt } : {}), duration: seconds, ...resField };
      return { route: mode === 'firstLast' ? VIDU_VIDEO_START_END_ROUTE : VIDU_VIDEO_IMAGE_ROUTE, body, prompt, seconds, resolution,
        first, last: last || '', refs: [], clips: [], voices: [], said: [] };
    }
    /* multi-reference: images[] and, for q2-pro, videos[] */
    const refs = parts.refs;
    if (refs.length > (eff.refs ?? 0)) {
      throw new Error((eff.refs ?? 0) === 0
        ? `--input-reference: ${name} takes no reference pictures; ${refs.length} were given.`
        : `--input-reference: ${name} takes at most ${eff.refs} reference pictures; ${refs.length} were given.`);
    }
    /** @type {string[]} */
    const images = [];
    let raw = 0;
    let encoded = 0;
    for (const src of refs) {
      const got = await videoFile(src, 'input-reference', ctx, name, VIDU_IMAGE_HOW);
      raw += got.rawBytes;
      encoded += got.encodedBytes;
      if (raw > 15 * 1024 * 1024 || encoded > 20 * 1024 * 1024) {
        throw new Error(`${name} takes inline Base64 pictures of at most 15 MB (20 MB encoded) in all; these are larger.`);
      }
      images.push(got.value);
    }
    /** @type {string[]} */
    const videos = [];
    for (const src of parts.clips) {
      const got = await videoFile(src, 'video', ctx, name, clipHow);
      videos.push(got.value);
    }
    if (!images.length && !videos.length) {
      throw new Error(`--input-reference: ${name} takes reference pictures or, in q2.0-pro, a reference clip; none were given.`);
    }
    const body = { model, prompt, ...(images.length ? { images } : {}), ...(videos.length ? { videos } : {}), duration: seconds,
      ...(ratio ? { aspect_ratio: ratio } : {}), ...resField };
    return { route: VIDU_VIDEO_REF_ROUTE, body, prompt, seconds, resolution, first: '', last: '', refs, clips: parts.clips, voices: [], said: [] };
  }
}

/** Submit a Vidu video job and wait for its task: `task_id`, then `state` and `creations[0].url`. @param {RunContext} ctx @param {Route} route @param {Record<string, unknown>} body */
async function askViduVideo(ctx, route, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) id = resumed;
  else {
    const response = await call(NAME, `${base}${route.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 401, 403, 404, 409, 422, 429, 500, 503] });
    const answer = /** @type {any} */ (await response.clone().json().catch(() => null));
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403 && answer && typeof answer === 'object') {
        const refusal = viduRefusal(answer, 'could not make it');
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video job it was asked to make.`);
    const refusal = viduRefusal(answer, 'did not take the request');
    if (refusal) throw refusal;
    id = text(answer?.task_id) || text(answer?.id);
    if (!id) {
      const ids = text(answer?.request_id);
      throw new Error(`${NAME} did not take the request: ${answer?.message || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  for (let tries = 0; ; tries++) {
    const got = await call(NAME, `${base}${route.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const answer = /** @type {any} */ (await got.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    const state = text(answer?.state);
    if (/^success$/i.test(state)) {
      const refusal = viduRefusal({ ...answer, task_id: id }, 'could not make it');
      if (refusal) throw refusal;
      const url = text(answer?.creations?.[0]?.url);
      return { answer: { ...answer, task_id: id }, id, url };
    }
    if (/^failed$/i.test(state)) {
      const refusal = viduRefusal({ ...answer, task_id: id, ...(text(answer?.request_id) ? {} : { request_id: '' }) }, 'could not make it');
      if (refusal) throw refusal;
      throw Object.assign(new Error(`${NAME} could not make it: ${text(answer?.err_code) || 'failed'} (${[id, text(answer?.request_id)].filter(Boolean).join(', ')}).`), { rejected: true });
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
  }
}

/* ── MAGI-Video-v2 ── */

const MAGI_IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff', 'gif', 'heic', 'heif'];
const MAGI_IMAGE_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp', tiff: 'image/tiff', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };

/** One MAGI-Video-v2 request. @param {Record<string, unknown>} args @param {RunContext} ctx */
async function magiRequest(args, ctx) {
  const model = MAGI_VIDEO_MODEL;
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  if (parts.first) throw new Error(`--first-frame: ${name} takes reference pictures with --input-reference, not a first frame.`);
  if (parts.last) throw new Error(`--last-frame: ${name} takes reference pictures with --input-reference, not frames.`);
  if (parts.audio) throw new Error(`--audio: ${name} takes no recording for lips to follow: write the words in the prompt in quotes, or give a reference recording with --voice.`);
  if (parts.refs.length > 10) throw new Error(`--input-reference: ${name} takes at most 10 reference pictures; ${parts.refs.length} were given.`);
  if (parts.clips.length > 5) throw new Error(`--video: ${name} takes at most 5 reference clips; ${parts.clips.length} were given.`);
  if (parts.voices.length > 5) throw new Error(`--voice: ${name} takes at most 5 reference recordings; ${parts.voices.length} were given.`);
  if (parts.refs.length + parts.clips.length + parts.voices.length > 20) {
    throw new Error(`${name} takes at most 20 reference parts alongside the text: ${parts.refs.length + parts.clips.length + parts.voices.length} were given.`);
  }
  const mode = videoMode(parts);
  const eff = modeSpec(spec, mode);
  const prompt = videoPrompt(name, args, spec, eff, true);
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  if (text(args.resolution) && resolution !== '1080p') throw new Error(`--resolution: ${name} makes 1080p clips only; ${args.resolution} is not one.`);
  const ratio = videoRatio(name, args, eff).ratio;
  /** @type {(kind: 'image' | 'video' | 'audio') => { ext: string[], formats: string, mime: Record<string, string>, bytes: number, mb: number, what: string, requireUrl: boolean, httpsOnly: boolean, urlMax: number }} */
  const mediaHow = (kind) => kind === 'image'
    ? { ext: MAGI_IMAGE_EXT, formats: 'jpeg, png, webp, bmp, tiff, gif, heic or heif pictures', mime: MAGI_IMAGE_MIME,
      bytes: 30000000, mb: 30, what: 'pictures', requireUrl: true, httpsOnly: true, urlMax: 8192 }
    : kind === 'video'
      ? { ext: ['mp4', 'mov'], formats: 'mp4 or mov clips', mime: { mp4: 'video/mp4', mov: 'video/quicktime' },
        bytes: 200000000, mb: 200, what: 'clips', requireUrl: true, httpsOnly: true, urlMax: 8192 }
      : { ext: ['wav', 'mp3'], formats: 'wav or mp3 recordings', mime: { wav: 'audio/wav', mp3: 'audio/mpeg' },
        bytes: 15000000, mb: 15, what: 'recordings', requireUrl: true, httpsOnly: true, urlMax: 8192 };
  /** @type {Array<Record<string, unknown>>} */
  const medias = [{ type: 'text', text: prompt }];
  const imageUrls = [];
  for (const src of parts.refs) {
    const got = await videoFile(src, 'input-reference', ctx, name, mediaHow('image'));
    imageUrls.push(got.value);
    medias.push({ type: 'reference_image', image: { url: got.value } });
  }
  for (const src of parts.clips) {
    const got = await videoFile(src, 'video', ctx, name, mediaHow('video'));
    medias.push({ type: 'reference_video', video: { url: got.value } });
  }
  for (const src of parts.voices) {
    const got = await videoFile(src, 'voice', ctx, name, mediaHow('audio'));
    medias.push({ type: 'reference_audio', audio: { url: got.value } });
  }
  const clipLengths = await Promise.all(parts.clips.map((src) => secondsOf(src, ctx)));
  let clipTotal = 0;
  for (const [i, length] of clipLengths.entries()) {
    if (length === null) continue;
    clipTotal += length;
    if (length < 2 - 0.05 || length > 30 + 0.05) {
      throw new Error(`--video: ${name} takes reference clips of 2 to 30 s, and ${parts.clips[i]} is ${Math.round(length * 10) / 10} s: trim it.`);
    }
  }
  if (clipTotal > 30 + 0.05) throw new Error(`--video: ${name} takes up to 30 s of reference video in all, and these are ${Math.round(clipTotal * 10) / 10} s: trim them.`);
  const voiceLengths = await Promise.all(parts.voices.map((src) => secondsOf(src, ctx)));
  let voiceTotal = 0;
  for (const [i, length] of voiceLengths.entries()) {
    if (length === null) continue;
    voiceTotal += length;
    if (length < 2 - 0.05 || length > 30 + 0.05) {
      throw new Error(`--voice: ${name} takes reference recordings of 2 to 30 s, and ${parts.voices[i]} is ${Math.round(length * 10) / 10} s: trim it.`);
    }
  }
  if (voiceTotal > 30 + 0.05) throw new Error(`--voice: ${name} takes up to 30 s of reference audio in all, and these are ${Math.round(voiceTotal * 10) / 10} s: trim them.`);
  const body = { model, parts: medias, duration: seconds, aspectRatio: ratio, resolution: '1080p' };
  return { route: MAGI_ROUTE, body, prompt, seconds, resolution: '1080p', first: '', last: '', refs: imageUrls, clips: parts.clips, voices: parts.voices, said: [] };
}

/** Submit a MAGI job and wait for its id: `status` succeeded gives `output.videoUrl`. @param {RunContext} ctx @param {Record<string, unknown>} body */
async function askMagi(ctx, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) id = resumed;
  else {
    const response = await call(NAME, `${base}${MAGI_ROUTE.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 401, 403, 404, 409, 422, 429, 500, 503] });
    const answer = /** @type {any} */ (await response.clone().json().catch(() => null));
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403 && answer && typeof answer === 'object') {
        const refusal = errorRefusal(answer, 'could not make it', { balanceCodes: ['1100', '1101', '1102'] });
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video job it was asked to make.`);
    const refusal = errorRefusal(answer, 'did not take the request', { balanceCodes: ['1100', '1101', '1102'] });
    if (refusal) throw refusal;
    id = text(answer?.id) || text(answer?.task_id);
    if (!id) {
      const ids = text(answer?.request_id);
      throw new Error(`${NAME} did not take the request: ${answer?.message || 'no task id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  for (let tries = 0; ; tries++) {
    const got = await call(NAME, `${base}${MAGI_ROUTE.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const answer = /** @type {any} */ (await got.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    const refusal = errorRefusal({ ...answer, task_id: id }, 'could not make it', { balanceCodes: ['1100', '1101', '1102'] });
    if (refusal) throw refusal;
    const status = text(answer?.status);
    if (/^succeeded$/i.test(status)) {
      const url = text(answer?.output?.videoUrl);
      return { answer: { ...answer, task_id: id }, id, url };
    }
    if (/^(failed|canceled|cancelled)$/i.test(status)) {
      const why = videoFailure(answer) || status;
      const ids = [id, text(answer?.request_id)].filter(Boolean).join(', ');
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
  }
}

/* ── WAND-Vega-Motion-1.0-Lite ── */

const MOTION_SUFFIX = {
  docs: { ext: ['ppt', 'pptx', 'pdf', 'doc', 'docx'], bytes: 40 * 1000 * 1000, mb: 40, max: 5, what: 'documents' },
  text: { ext: ['txt', 'md'], bytes: 2 * 1000 * 1000, mb: 2, max: 5, what: 'text files' },
  image: { ext: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'bmp', 'gif'], bytes: 10 * 1000 * 1000, mb: 10, max: 20, what: 'pictures' },
  model3d: { ext: ['glb', 'gltf', 'fbx', 'obj'], bytes: 40 * 1000 * 1000, mb: 40, max: 3, what: '3D models' },
  video: { ext: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'flv', 'wmv', '3gp', 'ts', 'mpg', 'mpeg'], bytes: 200 * 1000 * 1000, mb: 200, max: 1, what: 'clips' },
};

/** The kind of a Motion file from its URL path or project path. @param {string} src */
function motionKind(src) {
  const ext = isWeb(src) ? (() => { try { return /\.([a-z0-9]+)$/i.exec(new URL(src).pathname)?.[1]?.toLowerCase() ?? ''; } catch { return ''; } })() : extOfName(src);
  for (const [kind, rule] of Object.entries(MOTION_SUFFIX)) if (rule.ext.includes(ext)) return { kind, rule, ext };
  return { kind: '', rule: null, ext };
}

/** One WAND-Vega-Motion request. @param {Record<string, unknown>} args @param {RunContext} ctx */
async function motionRequest(args, ctx) {
  const model = MOTION_VIDEO_MODEL;
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  if (parts.first) throw new Error(`--first-frame: ${name} takes reference pictures with --input-reference, not a first frame.`);
  if (parts.last) throw new Error(`--last-frame: ${name} takes reference pictures with --input-reference, not frames.`);
  if (parts.voices.length) throw new Error(`--voice: ${name} takes no recording; its custom voice needs a voice sample with the speaker's consent, which OpenFilm does not send.`);
  if (parts.audio) throw new Error(`--audio: ${name} takes no recording for lips to follow.`);
  const mode = videoMode(parts);
  const eff = modeSpec(spec, mode);
  const prompt = videoPrompt(name, args, spec, eff, true);
  videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  if (resolution !== '1080p') throw new Error(`--resolution: ${name} makes 1080p clips only; ${args.resolution} is not one.`);
  const ratio = videoRatio(name, args, eff).ratio;
  const askedTarget = args['target-seconds'];
  let targetSeconds = null;
  if (askedTarget !== undefined && askedTarget !== null && askedTarget !== '') {
    const n = number(askedTarget);
    if (n === null || !Number.isInteger(n) || n < 30 || n > 2700) throw new Error(`--target-seconds: ${name} takes a whole number of seconds from 30 to 2700.`);
    targetSeconds = n;
  }
  const all = [...parts.refs.map((src) => ({ src, flag: 'input-reference' })), ...parts.clips.map((src) => ({ src, flag: 'video' }))];
  if (all.length > 20) throw new Error(`${name} takes at most 20 files; ${all.length} were given.`);
  const counts = /** @type {Record<string, number>} */ ({});
  /** @type {Array<{ url: string }>} */
  const files = [];
  for (const { src, flag } of all) {
    const { kind, rule } = motionKind(src);
    if (!kind || !rule) {
      throw new Error(`--${flag}: ${name} takes files whose web address ends in a supported suffix (PPT, PPTX, PDF, DOC, DOCX, TXT, MD, JPG, JPEG, PNG, WEBP, HEIC, HEIF, BMP, GIF, GLB, GLTF, FBX, OBJ, MP4, MOV, M4V, WEBM, MKV, AVI, FLV, WMV, 3GP, TS, MPG or MPEG); ${src} is not one.`);
    }
    counts[kind] = (counts[kind] ?? 0) + 1;
    if (counts[kind] > rule.max) {
      throw new Error(`--${flag}: ${name} takes at most ${rule.max} ${rule.what} in all; ${counts[kind]} were given.`);
    }
    const got = await videoFile(src, flag, ctx, name, {
      ext: rule.ext, formats: `${rule.what}`, mime: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' },
      bytes: rule.bytes, mb: rule.mb, what: rule.what, requireUrl: true, httpsOnly: true, skipExt: true,
    });
    files.push({ url: got.value });
  }
  for (const src of parts.clips) {
    const length = await secondsOf(src, ctx);
    if (length !== null && length > 600 + 0.05) {
      throw new Error(`--video: ${name} takes reference videos of at most 600 s, and ${src} is ${Math.round(length)} s: trim it.`);
    }
  }
  const body = { model, type: 0, mode: 0, prompt, ...(files.length ? { files } : {}),
    ...(targetSeconds !== null ? { target_seconds: targetSeconds } : {}), resolution: '1080p', aspect: ratio };
  return { route: MOTION_ROUTE, body, prompt, seconds: null, resolution: '1080p', first: '', last: '',
    refs: parts.refs, clips: parts.clips, voices: [], said: [], targetSeconds };
}

/** Submit a WAND-Vega-Motion job and wait for its task_id: `status` SUCCEEDED gives `result.video_url`. @param {RunContext} ctx @param {Record<string, unknown>} body */
async function askMotion(ctx, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) id = resumed;
  else {
    const response = await call(NAME, `${base}${MOTION_ROUTE.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 401, 403, 404, 409, 422, 429, 500, 503] });
    const answer = /** @type {any} */ (await response.clone().json().catch(() => null));
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403 && answer && typeof answer === 'object') {
        const refusal = errorRefusal(answer, 'could not make it', { balanceCodes: [] });
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video job it was asked to make.`);
    const refusal = errorRefusal(answer, 'did not take the request', { balanceCodes: [] });
    if (refusal) throw refusal;
    id = text(answer?.task_id) || text(answer?.id);
    if (!id) {
      const ids = text(answer?.request_id);
      throw new Error(`${NAME} did not take the request: ${answer?.message || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  for (let tries = 0; ; tries++) {
    const got = await call(NAME, `${base}${MOTION_ROUTE.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const answer = /** @type {any} */ (await got.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    const status = text(answer?.status);
    if (/^SUCCEEDED$/i.test(status)) {
      const url = text(answer?.result?.video_url);
      return { answer: { ...answer, task_id: id }, id, url };
    }
    if (/^FAILED$/i.test(status)) {
      const why = text(answer?.message) || text(answer?.error?.message) || 'FAILED';
      const ids = [id, text(answer?.request_id)].filter(Boolean).join(', ');
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
  }
}

/* ── Vega RTC ── */

const RTC_MEDIA = {
  image: { ext: ['png', 'jpg', 'jpeg', 'webp', 'heic', 'heif', 'bmp', 'gif', 'tiff'], formats: 'pictures', bytes: 30 * 1024 * 1024, mb: 30, what: 'pictures' },
  video: { ext: ['mp4', 'mov', 'm4v', 'webm', 'mkv'], formats: 'clips', bytes: 50 * 1024 * 1024, mb: 50, what: 'clips' },
  audio: { ext: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'], formats: 'recordings', bytes: 15 * 1024 * 1024, mb: 15, what: 'recordings' },
};

/** One Vega RTC request. @param {Record<string, unknown>} args @param {RunContext} ctx */
async function rtcRequest(args, ctx) {
  const model = RTC_VIDEO_MODEL;
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  if (parts.audio) throw new Error(`--audio: ${name} takes no recording for lips to follow; write the words in the prompt in quotes, or give a reference recording with --voice.`);
  const frames = Boolean(parts.first);
  const references = parts.refs.length || parts.clips.length || parts.voices.length;
  if (frames && references) {
    throw new Error(`--input-reference: ${name} takes frames or references, not both: leave one out.`);
  }
  const mode = frames ? (parts.last ? 'firstLast' : 'first') : (references ? 'omni' : 'text');
  const eff = modeSpec(spec, mode);
  if (parts.refs.length > 9) throw new Error(`--input-reference: ${name} takes at most 9 reference pictures; ${parts.refs.length} were given.`);
  if (parts.clips.length > 3) throw new Error(`--video: ${name} takes at most 3 reference clips; ${parts.clips.length} were given.`);
  if (parts.voices.length > 3) throw new Error(`--voice: ${name} takes at most 3 reference recordings; ${parts.voices.length} were given.`);
  if (parts.voices.length && !parts.refs.length && !parts.clips.length) {
    throw new Error(`--voice: ${name} needs a reference picture or clip alongside the recording.`);
  }
  const prompt = videoPrompt(name, args, spec, eff, true);
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  const { resolution } = videoResolution(name, args, spec, eff);
  const { ratio } = videoRatio(name, args, eff);
  const convert = async (/** @type {string} */ src, /** @type {string} */ flag, /** @type {'image' | 'video' | 'audio'} */ kind) => {
    const rule = RTC_MEDIA[kind];
    const got = await videoFile(src, flag, ctx, name, {
      ...rule, mime: {}, requireUrl: true, skipExt: true, linkBytes: rule.bytes,
    });
    return got.value;
  };
  /** @type {Array<Record<string, unknown>>} */
  const content = [{ type: 'text', text: prompt }];
  if (parts.first) {
    const url = await convert(parts.first, 'first-frame', 'image');
    content.push({ type: 'image_url', image_url: { url }, role: 'first_frame' });
    if (parts.last) {
      const lastUrl = await convert(parts.last, 'last-frame', 'image');
      content.push({ type: 'image_url', image_url: { url: lastUrl }, role: 'last_frame' });
    }
  }
  for (const src of parts.refs) content.push({ type: 'image_url', image_url: { url: await convert(src, 'input-reference', 'image') }, role: 'reference_image' });
  for (const src of parts.clips) content.push({ type: 'video_url', video_url: { url: await convert(src, 'video', 'video') }, role: 'reference_video' });
  for (const src of parts.voices) content.push({ type: 'audio_url', audio_url: { url: await convert(src, 'voice', 'audio') }, role: 'reference_audio' });
  const resOut = resolution.toUpperCase();
  const body = { model, content, duration: seconds, resolution: resOut, ...(ratio ? { ratio } : {}) };
  return { route: RTC_ROUTE, body, prompt, seconds, resolution, first: parts.first, last: parts.last, refs: parts.refs, clips: parts.clips, voices: parts.voices, said: [] };
}

/** Submit an RTC job and wait for its task_id: `task.status` succeeded gives `task.content.url`. @param {RunContext} ctx @param {Record<string, unknown>} body */
async function askRtc(ctx, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  if (resumed) id = resumed;
  else {
    const response = await call(NAME, `${base}${RTC_ROUTE.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504] });
    const answer = /** @type {any} */ (await response.clone().json().catch(() => null));
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403 && answer && typeof answer === 'object') {
        const refusal = errorRefusal(answer, 'could not make it', { balanceCodes: [] });
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video job it was asked to make.`);
    const refusal = errorRefusal(answer, 'did not take the request', { balanceCodes: [] });
    if (refusal) throw refusal;
    id = text(answer?.task_id);
    if (!id) {
      throw new Error(`${NAME} did not take the request: ${answer?.message || 'no task_id'}.`);
    }
    await ctx.checkpoint?.({ task: id });
  }
  for (let tries = 0; ; tries++) {
    const got = await call(NAME, `${base}${RTC_ROUTE.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const answer = /** @type {any} */ (await got.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    const task = answer?.task;
    const status = text(task?.status);
    if (/^succeeded$/i.test(status)) {
      const url = text(task?.content?.url);
      return { answer: { ...answer, task_id: id, request_id: text(answer?.request_id) || text(task?.request_id) }, id, url };
    }
    if (/^failed$/i.test(status)) {
      const why = text(task?.error) || text(answer?.error?.message) || 'failed';
      const ids = [id, text(answer?.request_id)].filter(Boolean).join(', ');
      if (/balance|insufficient|arrears|depleted/i.test(why)) throw noBalance(NAME);
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
  }
}

/* ── MiniMax v2.3 / v2.3-fast (V1 flat fields) ── */

const MMV1_IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp'];
const MMV1_IMAGE_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** One MiniMax v2.3 / v2.3-fast request. @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx */
async function minimaxV1Request(model, args, ctx) {
  const name = videoName(model);
  const spec = /** @type {VideoSpec} */ (specOf(model));
  const parts = videoParts(args);
  if (parts.audio) throw new Error(`--audio: ${name} takes no recording for lips to follow: write the words in the prompt in quotes.`);
  if (parts.refs.length) throw new Error(`--input-reference: ${name} takes no reference pictures; start from a first frame with --first-frame.`);
  if (parts.clips.length) throw new Error(`--video: ${name} makes a clip from words or a first frame, not from a clip.`);
  if (parts.voices.length) throw new Error(`--voice: ${name} takes no recording.`);
  if (text(args['aspect-ratio'])) throw new Error(`--aspect-ratio: ${name} takes no aspect ratio: the clip follows the prompt or the picture.`);
  const fast = model === MINIMAX_V1_MODELS.fast;
  if (fast && parts.last) throw new Error(`--last-frame: ${name} takes a first frame only; it has no last frame.`);
  let mode = parts.first ? (parts.last ? 'firstLast' : 'first') : 'text';
  if (fast && mode === 'text') throw new Error(`--first-frame: ${name} makes clips from a first frame only; give one with --first-frame.`);
  if (fast) mode = 'first';
  const eff = modeSpec(spec, mode);
  const prompt = videoPrompt(name, args, spec, eff, mode === 'text');
  const { resolution } = videoResolution(name, args, spec, eff);
  if (text(args.resolution) && !spec.sizes?.includes(resolution)) throw new Error(`--resolution: ${name} makes ${(spec.sizes ?? []).join(', ')} clips; ${args.resolution} is not one.`);
  const { seconds } = videoSeconds(name, args, ctx, spec, eff);
  if (resolution === '1080p' && seconds !== 6) {
    throw new Error(`--duration: ${name} at 1080P makes 6 second clips only; ${seconds} is not one.`);
  }
  const imageHow = {
    ext: MMV1_IMAGE_EXT, formats: 'jpg, jpeg, png or webp pictures', mime: MMV1_IMAGE_MIME,
    bytes: 20 * 1024 * 1024, mb: 20, what: 'pictures',
  };
  let raw = 0;
  let encoded = 0;
  const convert = async (/** @type {string} */ src, /** @type {string} */ flag) => {
    const got = await videoFile(src, flag, ctx, name, imageHow);
    raw += got.rawBytes;
    encoded += got.encodedBytes;
    if (raw > 48 * 1024 * 1024 || encoded > 64 * 1024 * 1024) {
      throw new Error(`${name} takes inline Base64 pictures of at most 48 MB (64 MB encoded) in all; these are larger.`);
    }
    return got.value;
  };
  const firstValue = parts.first ? await convert(parts.first, 'first-frame') : '';
  const lastValue = parts.last ? await convert(parts.last, 'last-frame') : '';
  const resOut = resolution === '1080p' ? '1080P' : '768P';
  const body = { model, ...(prompt ? { prompt } : {}), ...(firstValue ? { first_frame_image: firstValue } : {}),
    ...(lastValue ? { last_frame_image: lastValue } : {}), duration: seconds, resolution: resOut };
  return { route: MINIMAX_V1_ROUTE, body, prompt, seconds, resolution, first: parts.first, last: parts.last, refs: [], clips: [], voices: [], said: [] };
}

/** Submit a MiniMax v2.3 job and wait: submit carries `base_resp`, query `status` Success / Fail and `content.url`. @param {RunContext} ctx @param {Record<string, unknown>} body */
async function askMinimaxV1(ctx, body) {
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  let id = '';
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  const check = (/** @type {any} */ answer, /** @type {string} */ what) => {
    const code = number(answer?.base_resp?.status_code);
    if (code !== null && code !== 0) {
      if (code === 1008) return noBalance(NAME);
      const ids = [text(answer?.request_id), text(answer?.task_id)].filter(Boolean).join(', ');
      return Object.assign(new Error(`${NAME} ${what}: ${text(answer?.base_resp?.status_msg) || code}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    return errorRefusal(answer, what, { balanceCodes: ['1008'] });
  };
  if (!resumed) {
    const response = await call(NAME, `${base}${MINIMAX_V1_ROUTE.path}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }, ctx, { keep: [400, 401, 403, 409, 422, 429, 500, 503] });
    const answer = /** @type {any} */ (await response.clone().json().catch(() => null));
    if (!response.ok) {
      if (response.status !== 401 && response.status !== 403 && answer && typeof answer === 'object') {
        const refusal = check(answer, 'could not make it');
        if (refusal) { await response.body?.cancel(); throw refusal; }
      }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video job it was asked to make.`);
    const refusal = check(answer, 'did not take the request');
    if (refusal) throw refusal;
    id = text(answer?.task_id) || text(answer?.id);
    if (!id) {
      const ids = text(answer?.request_id);
      throw new Error(`${NAME} did not take the request: ${text(answer?.base_resp?.status_msg) || answer?.message || 'no task_id'}${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task: id });
  } else id = resumed;
  for (let tries = 0; ; tries++) {
    const got = await call(NAME, `${base}${MINIMAX_V1_ROUTE.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const answer = /** @type {any} */ (await got.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the video task.`);
    const status = text(answer?.status);
    if (/^Success$/i.test(status)) {
      const url = text(answer?.content?.url);
      return { answer: { ...answer, task_id: id }, id, url };
    }
    if (/^Fail$/i.test(status)) {
      const refusal = errorRefusal({ ...answer, task_id: id }, 'could not make it', { balanceCodes: ['1008'] });
      if (refusal) throw refusal;
      const why = text(answer?.base_resp?.status_msg) || text(answer?.message) || 'Fail';
      const ids = [id, text(answer?.request_id)].filter(Boolean).join(', ');
      throw Object.assign(new Error(`${NAME} could not make it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
    }
    const refusal = errorRefusal(answer, 'could not make it', { balanceCodes: ['1008'] });
    if (refusal) throw refusal;
    if (tries >= 400) throw new Error(`${NAME} did not finish making the video.`);
    await sleep(polling.ms, ctx.signal);
  }
}

/**
 * Land a made white-model previs clip under `assets/video/<out>.mp4` (no sound; its Blender project and brief stay
 * where the guide left them, as addresses in the receipt). Length and size come from the MP4 when known.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 * @param {{ prompt: string, refs: string[], clips?: string[], said: string[] }} made @param {any} answer @param {string} url
 */
async function landPrevis(model, args, ctx, made, answer, url) {
  if (!url) throw new Error(`${NAME} answered without the previs video it was asked to make.`);
  const path = landing('video', args.out, 'mp4');
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? null;
  const size = facts?.w && facts.h ? { w: facts.w, h: facts.h } : {};
  const taskId = text(answer?.task_id) || text(answer?.id);
  const requestId = text(answer?.request_id);
  const blenderUrl = text(answer?.blender_url);
  const briefUrl = text(answer?.brief_url);
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, ...(dur !== null ? { dur } : {}), hasAudio: false, from: {
      mode: 'generate', ...(made.clips?.length ? { clip: made.clips[0] } : {}), prompt: made.prompt, provider: 'tokenhub', model,
      ...(dur !== null ? { sec: dur } : {}), ...(made.refs.length ? { refs: made.refs } : {}),
    } }],
    receipt: { provider: 'tokenhub', model, src: path, ...(dur !== null ? { dur } : {}),
      ...(size.w ? { width: size.w, height: size.h } : {}), hasAudio: false, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}),
      ...(blenderUrl ? { blenderUrl } : {}), ...(briefUrl ? { briefUrl } : {}), ...notes(made.said) },
    cost: billedBy(NAME),
  };
}

/**
 * A clip: each TokenHub video guide's own endpoints, fields and task query, strictly within what its model takes,
 * landed under `assets/video/<out>.mp4`.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeVideo(model, args, ctx) {
  if (args['target-seconds'] !== undefined && model !== MOTION_VIDEO_MODEL) {
    throw new Error(`--target-seconds: ${videoName(model)} takes no target length.`);
  }
  if (WAND_PREVIS_IDS.includes(model)) {
    const request = await previsRequest(model, args, ctx);
    const { answer, id, requestId } = await askPrevis(model, request.body, ctx, request.route);
    return await landPrevis(model, args, ctx, request, { request_id: requestId, ...answer, task_id: id }, text(answer?.video_url));
  }
  if (H3_VIDEO_IDS.includes(model)) {
    const request = await videoRequest(model, args, ctx);
    const { answer } = await askVideo(ctx, MINIMAX_H3, request.body);
    return await landVideo(model, args, ctx, request, { ...answer, request_id: text(answer?.request_id) || text(answer?.task?.request_id) }, text(answer?.task?.content?.url));
  }
  if (model === WAND_VIDEO_MODEL) {
    const request = await wandVideoRequest(model, args, ctx);
    const { answer } = await askVideo(ctx, WAND_VIDEO_ROUTE, request.body);
    return await landVideo(model, args, ctx, request, answer, text(answer?.content?.video_url));
  }
  if (model === HY_VIDEO_MODEL) {
    const request = await hyVideoRequest(model, args, ctx);
    const { answer } = await askVideo(ctx, HY_VIDEO_ROUTE, request.body);
    const url = text(Array.isArray(answer?.videos) ? answer.videos[0]?.url : '');
    return await landVideo(model, args, ctx, request, answer, url);
  }
  if (MINIMAX_V1_IDS.includes(model)) {
    const request = await minimaxV1Request(model, args, ctx);
    const { answer, url } = await askMinimaxV1(ctx, request.body);
    return await landVideo(model, args, ctx, request, answer, url);
  }
  if (KLING_VIDEO_IDS.includes(model)) {
    const request = await klingVideoRequest(model, args, ctx);
    const { url, answer, submitted, task } = await askKling(ctx, request.route, request.body, false);
    const requestId = text(answer?.request_id) || text(submitted?.request_id);
    return await landVideo(model, args, ctx, request, { ...answer, task_id: task, ...(requestId ? { request_id: requestId } : {}) }, url);
  }
  if (PIXVERSE_IDS.includes(model)) {
    const request = await pixverseRequest(model, args, ctx);
    const { answer, url } = await askPixVerse(ctx, request.route, request.body);
    return await landVideo(model, args, ctx, request, answer, url);
  }
  if (VIDU_VIDEO_IDS.includes(model)) {
    const request = await viduVideoRequest(model, args, ctx);
    const { answer, url } = await askViduVideo(ctx, request.route, request.body);
    return await landVideo(model, args, ctx, request, answer, url);
  }
  if (model === MAGI_VIDEO_MODEL) {
    const request = await magiRequest(args, ctx);
    const { answer, url } = await askMagi(ctx, request.body);
    return await landVideo(model, args, ctx, request, answer, url);
  }
  if (model === MOTION_VIDEO_MODEL) {
    const request = await motionRequest(args, ctx);
    const { answer, url } = await askMotion(ctx, request.body);
    const result = answer?.result ?? {};
    const seconds = number(result?.duration) ?? null;
    return await landVideo(model, args, ctx, { ...request, seconds }, answer, url);
  }
  if (model === RTC_VIDEO_MODEL) {
    const request = await rtcRequest(args, ctx);
    const { answer, url } = await askRtc(ctx, request.body);
    return await landVideo(model, args, ctx, request, answer, url);
  }
  throw new Error(`${NAME} has no video model ${model}.`);
}

/** The ids a music answer can be reconciled with: the trace of the task and the request's id. @param {any} answer @returns {string} */
const musicIds = (answer) => [text(answer?.trace_id), text(answer?.request_id)].filter(Boolean).join(', ');

/**
 * A MiniMax-Music track (`minimax-music-v3.0` or `minimax-music-v2.6`): one synchronous request with the prompt as the
 * music description, as the guide takes its three ways of making it. `--lyrics` are the song's own words, sent as
 * `lyrics` (a line each; the guide's structure tags, `[Verse]`, `[Chorus]`, are the person's to write). Without them
 * `lyrics_optimizer: true` has the words written from the prompt. `--instrumental` is sent as `is_instrumental: true`,
 * a track with no voice, which takes no lyrics. `--sample-rate` and `--bitrate` go in `audio_setting` beside the mp3
 * format, `--watermark` as `aigc_watermark: true`; `output_format: "url"` is always asked, so the answer is a link to
 * fetch here. The answer's `data.audio` is a link valid 12 hours and `extra_info.music_duration` its length in ms.
 * `base_resp.status_code` other than 0 fails even on HTTP 200 (1008 is the account's balance; the rest are refusals,
 * not uncertain charges).
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeMusic(model, args, ctx) {
  const label = MODELS.music.find((entry) => entry.id === model)?.name ?? model;
  const prompt = needed(args, 'prompt');
  if (prompt.length > MUSIC_PROMPT_MAX) {
    throw new Error(`--prompt: ${label} takes prompts of at most ${MUSIC_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  /* the guide's line break: a newline a line, as the shell or an agent may write it (`\n`) or as it is typed */
  const lyrics = text(args.lyrics).replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
  if (lyrics.length > MUSIC_LYRICS_MAX) {
    throw new Error(`--lyrics: ${label} takes lyrics of at most ${MUSIC_LYRICS_MAX} characters; this one has ${lyrics.length}.`);
  }
  const instrumental = args.instrumental === true;
  if (instrumental && lyrics) throw new Error(`--instrumental: ${label} makes a track with no voice: it takes no --lyrics.`);
  const whole = (/** @type {unknown} */ value, /** @type {string} */ flag) => {
    const n = number(value);
    if (n === null || !Number.isInteger(n) || n <= 0) throw new Error(`--${flag}: a whole number of ${flag === 'bitrate' ? 'bits' : 'cycles'} a second, such as ${flag === 'bitrate' ? '256000' : '44100'}.`);
    return n;
  };
  const sampleRate = args['sample-rate'] === undefined ? null : whole(args['sample-rate'], 'sample-rate');
  const bitrate = args.bitrate === undefined ? null : whole(args.bitrate, 'bitrate');
  const path = landing('audio/music', args.out, 'mp3');
  const said = [];
  const sec = number(args.sec);
  if (sec !== null) said.push(`--sec: ${label} has no length setting: a track is as long as it makes it`);
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${MINIMAX_MUSIC.path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({
      model, prompt,
      ...(instrumental ? { is_instrumental: true } : lyrics ? { lyrics } : { lyrics_optimizer: true }),
      output_format: 'url',
      audio_setting: { format: 'mp3', ...(sampleRate !== null ? { sample_rate: sampleRate } : {}), ...(bitrate !== null ? { bitrate } : {}) },
      ...(args.watermark === true ? { aigc_watermark: true } : {}),
    }),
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
  const answered = number(answer?.extra_info?.bitrate);
  /* without the answer's bitrate the mp3 is measured at the one asked for, else at the service's usual 128 kbps */
  const kbps = (answered !== null && answered > 0 ? answered : bitrate) ?? 128000;
  const measured = bytes ? mp3Seconds(bytes, kbps / 1000) : null;
  const dur = ms !== null && ms > 0 ? round(ms / 1000) : measured ?? 0;
  const trace = text(answer?.trace_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'audio/mpeg' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', dur, from: { mode: 'generate', prompt, ...(lyrics ? { lyrics } : {}),
      ...(instrumental ? { instrumental: true } : {}), ...(sec !== null ? { sec } : {}),
      ...(sampleRate !== null ? { sampleRate } : {}), ...(bitrate !== null ? { bitrate } : {}), ...(args.watermark === true ? { watermark: true } : {}),
      provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, ...(trace ? { traceId: trace } : {}), ...notes(said) },
    cost: billedBy(NAME),
  };
}

/**
 * A Mureka-Music track (`mureka-music-v9` or `mureka-music-v9.5`): one synchronous request, to the address of how the
 * song is made, as the guide takes its three ways. The song's own words (`--lyrics`, sent as `lyrics`, at most 5000
 * characters) with `--prompt` as its style (at most 1024) and `--singer` as `gender`; the words written from the prompt
 * alone (`--prompt`, at most 2000, with `--style` as `styles`, the guide's kinds of music); or a track with no voice
 * (`--instrumental`, its `--prompt` at most 1024; no lyrics). `--sec` is v9.5's `duration` in seconds (v9 has no
 * length setting); `n` is always 1. The answer's `status` is `succeeded`, with `choices[0].url` (a link valid 12
 * hours) and `choices[0].duration` (ms); `failed` and `cancelled` are refusals, `timeouted` not certainly unpaid. The
 * service adds a mark of 5 seconds to the end of every track: nothing is asked, nothing to refuse. Its soundtrack and
 * remix ways (v9.5) take public web addresses of a picture, a clip or a recording, which a run on the person's own key
 * cannot give a project's files: not adapted.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeMureka(model, args, ctx) {
  const label = MODELS.music.find((entry) => entry.id === model)?.name ?? model;
  const timed = model === 'mureka-music-v9.5';
  const said = [];
  /* the guide's line break: a newline a line, as the shell or an agent may write it (`\n`) or as it is typed */
  const lyrics = text(args.lyrics).replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
  const instrumental = args.instrumental === true;
  let prompt = text(args.prompt);
  let route;
  if (instrumental) {
    route = MUREKA_INSTRUMENTAL;
    if (lyrics) throw new Error(`--instrumental: ${label} makes a track with no voice: it takes no --lyrics.`);
    if (!prompt) throw new Error('--prompt is required.');
    if (prompt.length > MUREKA_STYLE_PROMPT_MAX) throw new Error(`--prompt: ${label} takes prompts of at most ${MUREKA_STYLE_PROMPT_MAX} characters for a track with no voice; this one has ${prompt.length}.`);
  } else if (lyrics) {
    route = MUREKA_LYRICS;
    if (lyrics.length > MUREKA_LYRICS_MAX) throw new Error(`--lyrics: ${label} takes lyrics of at most ${MUREKA_LYRICS_MAX} characters; this one has ${lyrics.length}.`);
    if (prompt.length > MUREKA_STYLE_PROMPT_MAX) throw new Error(`--prompt: ${label} takes a style of at most ${MUREKA_STYLE_PROMPT_MAX} characters beside the song's own words; this one has ${prompt.length}.`);
  } else {
    route = MUREKA_EASY;
    if (!prompt) throw new Error('--prompt is required.');
    if (prompt.length > MUREKA_PROMPT_MAX) throw new Error(`--prompt: ${label} takes prompts of at most ${MUREKA_PROMPT_MAX} characters; this one has ${prompt.length}.`);
  }
  const singer = args.singer === 'female' || args.singer === 'male' ? args.singer : null;
  if (singer && route !== MUREKA_LYRICS) { said.push(`--singer: ${label} takes a voice only for a song with its own words; it was left out`); }
  const styles = (Array.isArray(args.style) ? args.style : args.style === undefined ? [] : [args.style]).map((s) => text(s).toLowerCase()).filter(Boolean);
  if (styles.some((s) => !MUREKA_STYLES.includes(s))) {
    throw new Error(`--style: ${label} takes these kinds of music: ${MUREKA_STYLES.join(', ')}.`);
  }
  if (styles.length && route !== MUREKA_EASY) { said.push(`--style: ${label} takes kinds of music only when the words are written from the prompt; they were left out`); }
  const sec = number(args.sec);
  if (sec !== null) {
    if (timed) said.push(`--sec: ${label} was asked for ${Math.round(sec)} seconds; the track is as long as it made it`);
    else said.push(`--sec: ${label} has no length setting: a track is as long as it makes it`);
  }
  for (const flag of ['sample-rate', 'bitrate', 'watermark']) {
    if (args[flag] !== undefined) said.push(`--${flag}: ${label} takes no such setting; it was left out${flag === 'watermark' ? ' (the service marks the end of every track itself, 5 seconds)' : ''}`);
  }
  const path = landing('audio/music', args.out, 'mp3');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${route.path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify({
      model, n: 1,
      ...(route === MUREKA_LYRICS ? { lyrics, ...(prompt ? { prompt } : {}), ...(singer ? { gender: singer } : {}) } : { prompt }),
      ...(route === MUREKA_EASY && styles.length ? { styles } : {}),
      ...(timed && sec !== null ? { duration: Math.round(sec) } : {}),
    }),
  }, ctx, { keep: [400, 422, 429, 451] });
  if (!response.ok) {
    const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
    const bad = number(refused?.base_resp?.status_code);
    if (bad !== null) {
      await response.body?.cancel();
      if (bad === 1008) throw noBalance(NAME);
      throw Object.assign(new Error(`${NAME} could not make it: ${text(refused?.base_resp?.status_msg) || bad}${musicIds(refused) ? ` (${musicIds(refused)})` : ''}.`), { rejected: true });
    }
    /* the guide's 429 whose reason is the account's money ("You exceeded your current quota, please check your billing details"), not its pace */
    if (response.status === 429 && /exceeded your current quota|billing details/i.test(await response.clone().text().catch(() => ''))) {
      await response.body?.cancel();
      throw noBalance(NAME);
    }
    /* what was asked is refused as it stands (400, 422; 451: it did not pass review; 429: too fast); nothing else is */
    if ([400, 422, 429, 451].includes(response.status)) {
      /* what it said: the guide's error object, a message, a line of text */
      const body = await response.text().catch(() => '');
      let said = '';
      try {
        const parsed = JSON.parse(body);
        const error = parsed?.error;
        said = text(typeof error === 'string' ? error : error?.message ?? error?.code) || text(parsed?.message) || (typeof parsed === 'string' ? text(parsed) : '');
      } catch { /* not JSON: the text itself, below */ }
      said = said || body.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (said) said = ctx.door ? ctx.door.hide(said) : said;
      throw Object.assign(new Error(`${NAME} could not make it: ${said || response.status}${response.status === 451 ? ' (it did not pass review)' : ''}.`), { rejected: true });
    }
    throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
  }
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the music it was asked to make.`);
  const ids = [...new Set([text(answer?.trace_id), text(answer?.request_id), text(answer?.id)].filter(Boolean))].join(', ');
  /** @param {string} why @returns {string} */
  const withIds = (why) => `${why}${ids ? ` (${ids})` : ''}`;
  const code = number(answer?.base_resp?.status_code);
  if (code !== null && code !== 0) {
    if (code === 1008) throw noBalance(NAME);
    throw Object.assign(new Error(`${NAME} could not make it: ${withIds(text(answer?.base_resp?.status_msg) || String(code))}.`), { rejected: true });
  }
  if (answer?.error) {
    const why = text(answer.error.message ?? answer.error.code ?? answer.error.type) || 'error';
    throw Object.assign(new Error(`${NAME} could not make it: ${withIds(why)}.`), { rejected: true });
  }
  const status = text(answer?.status).toLowerCase();
  if (status && status !== 'succeeded') {
    const why = text(answer?.failed_reason) || status;
    /* failed and cancelled: nothing to pay for. Timed out: it may have been charged, so it is not said to be refused */
    if (/^(failed|cancelled|canceled)$/.test(status)) {
      throw Object.assign(new Error(`${NAME} could not make it: ${withIds(why)}.`), { rejected: true });
    }
    throw new Error(`${NAME} did not finish making it: ${withIds(why)}. Tell the person before trying again: it may have been charged.`);
  }
  const choice = Array.isArray(answer?.choices) ? answer?.choices[0] : null;
  const url = text(choice?.url);
  if (!url) throw new Error(`${NAME} answered without the music it was asked to make.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a music file address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const ms = number(choice?.duration);
  const measured = bytes ? mp3Seconds(bytes, 128) : null;
  const dur = ms !== null && ms > 0 ? round(ms / 1000) : measured ?? 0;
  return {
    files: ctx.handOff ? [{ path, url, type: 'audio/mpeg' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', dur, from: { mode: 'generate', prompt, ...(lyrics ? { lyrics } : {}),
      ...(instrumental ? { instrumental: true } : {}), ...(singer && route === MUREKA_LYRICS ? { singer } : {}),
      ...(route === MUREKA_EASY && styles.length ? { styles } : {}), ...(timed && sec !== null ? { sec: Math.round(sec) } : {}),
      provider: 'tokenhub', model } }],
    receipt: { provider: 'tokenhub', model, src: path, dur, ...(ids ? { traceId: text(answer?.trace_id) || ids } : {}), ...notes(said) },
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
 * The word timings of a MiniMax Speech answer: `data.subtitle.timestamped_words` when the gateway sent them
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
 * A MiniMax Speech voice-over (any model of MINIMAX_SPEECH): one synchronous request with the line, its voice
 * (`voice_setting.voice_id`, as
 * the guide names it: MiniMax's system, cloned or designed voices) and word-level subtitles asked, `output_format:
 * "url"` for the audio (a link valid 24 hours) and `extra_info.audio_length` its length in ms. `data.subtitle_file` is
 * fetched for the word timings that become the WebVTT beside the file. `base_resp.status_code` other than 0 fails even
 * on HTTP 200 (1008 is the account's balance; the rest are refusals, not uncertain charges). With `--voice-sample`
 * the recording is cloned first and its returned voice id speaks the line.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeTts(model, args, ctx) {
  const said = needed(args, 'text');
  const label = MODELS.tts.find((entry) => entry.id === model)?.name ?? model;
  if (said.length >= TTS_TEXT_MAX) {
    throw new Error(`--text: ${label} takes text shorter than ${TTS_TEXT_MAX} characters; this one has ${said.length}.`);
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
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${WAND_STS.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the voice-change task.`);
    return body;
  };
  /* a job kept with the run is waited for: it is not submitted again, nor is a sample cloned again for it */
  const resumed = ctx.resume && text(/** @type {any} */ (ctx.resume).task);
  let task = resumed;
  /** @type {any} */
  let answer = null;
  let named = text(args.voice) || 'sample';
  if (resumed) answer = await poll(resumed);
  else {
    const inputUrl = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(inputUrl)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    const voice = sample ? await cloneVoice(sample, MODELS.tts[0].id, ctx) : text(args.voice);
    named = sample ? text(args.voice) || 'sample' : voice;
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
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the voice-change task it was asked to make.`);
    const refused = stsRefusal(answer, 'could not change the voice');
    if (refused) throw refused;
    task = text(answer.id) || text(answer.task_id);
    if (!task) {
      const ids = stsIds(answer);
      throw new Error(`${NAME} did not take the voice-change request: no task id${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
  }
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
 * How a sound is coded, as Hy ASR 3.0's guide names it (`voice_encode_format`: pcm, wav, mp3, silk, speex, m4a, aac, amr),
 * told from the file's first bytes: '' when OpenFilm cannot tell (raw pcm among those), and 'video' for an MP4-family file
 * that is not audio alone. The guide says audio or video, but the service answers "Audio decoding failed" for a clip with
 * a picture, and closes the connection when the coding is not named.
 * @param {Uint8Array} bytes @returns {string}
 */
function hyCodingOf(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (/** @type {number} */ i, /** @type {string} */ s) => b.length >= i + s.length && b.toString('ascii', i, i + s.length) === s;
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'wav';
  /* ADTS AAC (a 12-bit sync word, then no layer) before MP3, whose first bytes are the same sync word with a layer */
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'aac';
  if (at(0, 'ID3') || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3';
  if (at(4, 'ftyp')) return at(8, 'M4A ') ? 'm4a' : 'video';
  if (at(0, '#!AMR')) return 'amr';
  if (at(0, '#!SILK')) return 'silk';
  return '';
}

/**
 * A transcript, in one synchronous request. WAND-ASR-V1 and Hy-ASR-3.0-Preview (the WAND sync endpoint, each under its
 * own `model`) take the speech inline as Base64 (`data`), as the sync guide does for a file that is not on the web, and
 * answer `output.text` (the full text), `output.source` (the language heard) and `output.sentences[]`: each timed
 * sentence becomes one timed token (the guide times no words). Hy ASR 3.0 (Tenlai's sentence recognition) takes the
 * speech from a web address (`source_type` 0, `input_url`) when the run can give one, else in the body (`source_type` 1,
 * `data` with `data_len`, its length before Base64), and answers the text and the duration only: no sentence times, so
 * no timed tokens (the transcript's lines are spread over the speech by OpenFilm). Its coding is named to it
 * (`voice_encode_format`, hyCodingOf): a video, or a coding OpenFilm cannot tell, is refused here, unsent. A failure
 * comes as the gateway's `{Response: {Error: {Code, Message}, RequestId}}`, with HTTP 200.
 * @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeAsr(model, args, ctx) {
  const src = needed(args, 'src');
  const tenlai = model === HY_ASR_MODEL;
  const limit = tenlai
    ? 'Hy ASR 3.0 transcribes at most 60 seconds of sound, files of at most 3 MB (3 MB as Base64 too)'
    : `${MODELS.asr.find((entry) => entry.id === model)?.name ?? model} transcribes at most 30 minutes of audio or video, files of at most 75 MB sent inline (100 MB as Base64)`;
  const dataMax = tenlai ? HY_ASR_DATA_BYTES : ASR_DATA_BYTES;
  const base64Max = tenlai ? HY_ASR_BASE64_BYTES : ASR_BASE64_BYTES;
  const bytes = await ctx.read(src);
  if (bytes.length > dataMax) {
    const size = tenlai ? (bytes.length / 1048576).toFixed(1) : Math.ceil(bytes.length / 1048576);
    throw new Error(`--src: ${limit}; ${src} is ${size} MB. Split it into parts first.`);
  }
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  if (data.length > base64Max) {
    throw new Error(`--src: ${limit}; ${src} is larger as Base64. Split it into parts first.`);
  }
  const format = voiceFormatOf(bytes);
  /* the body, as each guide takes it */
  let body;
  if (!tenlai) body = { model, data, ...(format ? { voice_encode_format: format } : {}) };
  else {
    const coding = hyCodingOf(bytes);
    if (coding === 'video') throw new Error(`--src: Hy ASR 3.0 transcribes sound, not a video file: ${src} has a picture in it. Save its sound as a WAV or MP3 first.`);
    if (!coding) throw new Error(`--src: Hy ASR 3.0 takes sound coded as pcm, wav, mp3, silk, speex, m4a, aac or amr, and OpenFilm cannot tell how ${src} is coded. Save it as a WAV or MP3 first.`);
    const named = { voice_encode_format: coding };
    const url = ctx.link ? text(await ctx.link(src).catch(() => '')) : '';
    body = /^https?:\/\//i.test(url)
      ? { model, source_type: 0, input_url: url, ...named }
      : { model, source_type: 1, data, data_len: bytes.length, ...named };
  }
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const response = await call(NAME, `${base}${routeOf(model).path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer {key}', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, ctx);
  const answer = /** @type {any} */ (await response.json().catch(() => null));
  if (!answer || typeof answer !== 'object') throw new Error(`${NAME} answered without the transcript.`);
  const output = answer.output;
  /* a failure as the gateway sends it (the answer's own words), or as the guide shows it */
  const gateway = answer?.Response?.Error;
  const ids = [text(answer?.request_id), text(answer?.id), text(output?.request_id), text(answer?.Response?.RequestId)].filter(Boolean).join(', ');
  const status = text(answer?.status) || text(output?.status);
  const error = answer?.error ?? output?.error ?? gateway;
  if (error || (status && !/^completed$/i.test(status))) {
    const why = (typeof error === 'string' ? text(error)
      : gateway && error === gateway ? [text(gateway.Code), text(gateway.Message)].filter(Boolean).join(': ')
      : text(error?.message ?? error?.message_zh ?? error?.code ?? error?.type) || text(answer?.message)) || status || 'error';
    throw Object.assign(new Error(`${NAME} could not transcribe it: ${why}${ids ? ` (${ids})` : ''}.`), { rejected: true });
  }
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
  const requestId = text(answer.request_id) || text(output.request_id);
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

/** The ids a 视频工具 job can be reconciled with: its task's and the request's. @param {any} answer @returns {string} */
const toolIds = (answer) => [...new Set([text(answer?.task_id), text(answer?.request_id), text(answer?.error?.request_id)].filter(Boolean))].join(', ');

/**
 * A value that must be one of `choices`, matched exactly (the guides' level, target, effect and compress_type are
 * case-sensitive), or undefined when left out.
 * @param {unknown} value @param {string[]} choices @param {string} flag @param {string} guide @param {string} says @returns {string | undefined}
 */
function toolChoice(value, choices, flag, guide, says) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string' && choices.includes(value)) return value;
  throw new Error(`--${flag}: ${NAME}'s ${guide} takes ${says}; ${typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value)} is not one.`);
}

/**
 * A clip's output codec as the guides name it (`H264`, `H265` or `AV1`, matched without case; MP4 is the only
 * container, so AV1's MP4-only rule always holds), or undefined.
 * @param {unknown} value @param {string} guide @returns {string | undefined}
 */
function toolCodec(value, guide) {
  if (value === undefined || value === null || value === '') return undefined;
  const codec = TOOL_CODECS[text(value).toLowerCase()];
  if (!codec) throw new Error(`--codec: ${NAME}'s ${guide} takes H264, H265 or AV1; ${typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value)} is not one.`);
  return codec;
}

/**
 * A clip's output container: MP4 (without case), the only one the guides take, or undefined.
 * @param {unknown} value @param {string} guide @returns {string | undefined}
 */
function toolContainer(value, guide) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string' && value.trim().toLowerCase() === 'mp4') return 'MP4';
  throw new Error(`--container: ${NAME}'s ${guide} takes MP4; ${typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value)} is not one.`);
}

/**
 * A `宽x高` output resolution (`1920x1080`), its sides from 128 to 8192 pixels, and its short side at most `maxShort`
 * when given, or undefined; sent as `宽x高` without spaces.
 * @param {unknown} value @param {string} guide @param {number} [maxShort] @returns {string | undefined}
 */
function toolResolution(value, guide, maxShort) {
  if (value === undefined || value === null || value === '') return undefined;
  const shown = typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value);
  const match = typeof value === 'string' ? /^(\d{1,5})\s*[xX]\s*(\d{1,5})$/.exec(value.trim()) : null;
  if (!match) throw new Error(`--resolution: ${NAME}'s ${guide} takes 宽x高 such as 1920x1080; ${shown} is not one.`);
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (w < TOOL_SIDE[0] || w > TOOL_SIDE[1] || h < TOOL_SIDE[0] || h > TOOL_SIDE[1]) {
    throw new Error(`--resolution: ${NAME}'s ${guide} takes sides from ${TOOL_SIDE[0]} to ${TOOL_SIDE[1]} pixels; ${shown} is out of range.`);
  }
  if (maxShort !== undefined && Math.min(w, h) > maxShort) {
    throw new Error(`--resolution: ${NAME}'s ${guide} takes a short side of at most ${maxShort} pixels; ${shown} is not one.`);
  }
  return `${w}x${h}`;
}

/**
 * A whole number in `range` from an argument (a number, or digits as text), or undefined.
 * @param {unknown} value @param {[number, number]} range @param {string} flag @param {string} guide @param {string} what @returns {number | undefined}
 */
function toolWhole(value, range, flag, guide, what) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = typeof value === 'number' ? value : (typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value) : NaN);
  if (!Number.isInteger(n) || n < range[0] || n > range[1]) {
    throw new Error(`--${flag}: ${NAME}'s ${guide} takes ${what} from ${range[0]} to ${range[1]}; ${typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value)} is not one.`);
  }
  return n;
}

/**
 * Whether a switch (`--remove-audio`) was set: true or 'true' (the CLI sends true), false when absent.
 * @param {unknown} value @param {string} flag @param {string} guide @returns {boolean}
 */
function toolSwitch(value, flag, guide) {
  if (value === undefined || value === null || value === false || value === 'false') return false;
  if (value === true || value === 'true') return true;
  throw new Error(`--${flag}: ${NAME}'s ${guide} takes no value; give it or leave it out.`);
}

/**
 * The clip as the 视频工具 guides take it: an address when the run can give one (`ctx.link`), else
 * `data:video/<type>;base64,` of at most 20 MB.
 * @param {string} src @param {RunContext} ctx @param {string} guide @returns {Promise<string>}
 */
async function toolInput(src, ctx, guide) {
  const tooBig = () => new Error(`--src: ${NAME}'s ${guide} takes a clip of at most ${Math.round(ERASE_BYTES / 1048576)} MB from this computer; ${src} is larger. Trim it, or export a smaller copy.`);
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
 * The refusal or failure in a 视频工具 answer (the guides' 统一错误码, on submitting or in the task), or null.
 * `InsufficientQuota` is the account's balance; a clip that could not be read, or one too large to send inline, says
 * what to do; `hints` says what the guide adds for its own codes; the rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} src @param {string} what @param {Record<string, string>} [hints] @returns {Error | null}
 */
function toolRefusal(answer, src, what, hints = {}) {
  const error = answer?.error;
  const state = text(answer?.status);
  if (!error && !/^(failed|cancelled|canceled|expired)$/i.test(state)) return null;
  const code = typeof error === 'string' ? error : text(error?.code);
  const message = typeof error === 'object' ? text(error?.message) || text(error?.message_zh) : '';
  if (/^InsufficientQuota$/i.test(code) || /balance is insufficient/i.test(message)) return noBalance(NAME);
  const ids = toolIds(answer);
  const suffix = ids ? ` (${ids})` : '';
  const hint = Object.keys(hints).find((key) => key.toLowerCase() === code.toLowerCase());
  const why = /^SourceFileError$/i.test(code)
    ? `it could not download or decode ${src}. Check that the clip plays, or export it again as an MP4, then try again`
    : /^RequestTooLarge$/i.test(code)
      ? `${src} is too large to send from this computer (${Math.round(ERASE_BYTES / 1048576)} MB at most). Trim it, or export a smaller copy, then try again`
      : hint
        ? hints[hint]
        : [code, message].filter(Boolean).join(': ') || state || 'error';
  return Object.assign(new Error(`${NAME} ${what}: ${why}${suffix}.`), { rejected: true });
}

/** @typedef {'enhance' | 'transcode' | 'color' | 'privacy' | 'interpolate'} VideoTool */
/** @typedef {{ guide: string, job: string, what: string, doing: string, result: string, route: Route, hints: (src: string) => Record<string, string> }} VideoToolSpec */
/** Each 视频工具 guide's job: its route, its words in errors, and what the guide says of its own failures. */
/** @type {Record<VideoTool, VideoToolSpec>} */
const VIDEO_TOOLS = {
  enhance: {
    guide: '大模型超分增强', job: 'enhancement', what: 'could not enhance the clip', doing: 'enhancing the clip', result: 'enhanced clip',
    route: WAND_ENHANCE, hints: () => ({}),
  },
  transcode: {
    guide: '极速高清转码', job: 'transcode', what: 'could not transcode the clip', doing: 'transcoding the clip', result: 'transcoded clip',
    route: WAND_TRANSCODE,
    hints: (src) => ({
      'InvalidParameterValue.CompressType': 'ultra_compress needs an output short side over 480 pixels: give a larger --resolution, or leave it out',
      'FailedOperation.MediaType': `${src} is not a media type the transcoder takes`,
    }),
  },
  color: {
    guide: '视频色彩增强', job: 'color enhancement', what: 'could not enhance the color of the clip', doing: 'enhancing the color of the clip', result: 'color-enhanced clip',
    route: WAND_COLOR, hints: () => ({}),
  },
  privacy: {
    guide: '视频隐私打码', job: 'privacy mask', what: 'could not mask the clip', doing: 'masking the clip', result: 'masked clip',
    route: WAND_PRIVACY, hints: () => ({}),
  },
  interpolate: {
    guide: '视频插帧', job: 'frame interpolation', what: 'could not interpolate the clip', doing: 'interpolating the clip\'s frames', result: 'interpolated clip',
    route: WAND_INTERPOLATE, hints: () => ({}),
  },
};

/**
 * The fields a 视频工具 guide takes from OpenFilm's arguments: its output settings (`resolution`, `codec`, `container`,
 * `fps`, `max_video_bitrate`) and its own (`level`, `target`, `effect`, `remove_audio`, `compress_type`), in the guide's
 * snake_case names to send and to keep. Every value is checked strictly against the guide's limits before anything is
 * sent; defaults are the guide's own (left out).
 * @param {VideoTool} verb @param {Record<string, unknown>} args @returns {Record<string, string | number | boolean>}
 */
function toolFields(verb, args) {
  const guide = VIDEO_TOOLS[verb].guide;
  /** @type {Record<string, string | number | boolean>} */
  const fields = {};
  const container = toolContainer(args.container, guide);
  if (container) fields.container = container;
  const resolution = toolResolution(args.resolution, guide, verb === 'interpolate' ? 2160 : undefined);
  if (resolution) fields.resolution = resolution;
  const codec = toolCodec(args.codec, guide);
  if (codec) fields.codec = codec;
  const fps = toolWhole(args.fps, TOOL_FPS, 'fps', guide, 'a whole frame rate');
  if (fps !== undefined) fields.fps = fps;
  else if (verb === 'interpolate') throw new Error(`--fps: ${NAME}'s ${guide} needs a target frame rate from ${TOOL_FPS[0]} to ${TOOL_FPS[1]}.`);
  const bitrate = toolWhole(args['max-video-bitrate'], TOOL_KBPS, 'max-video-bitrate', guide, 'a whole number of kbps');
  if (bitrate !== undefined) fields.max_video_bitrate = bitrate;
  if (verb === 'color') {
    const level = toolChoice(args.level, TOOL_LEVELS, 'level', guide, TOOL_LEVELS.join(', '));
    if (level) fields.level = level;
  }
  if (verb === 'privacy') {
    const target = toolChoice(args.target, TOOL_TARGETS, 'target', guide, `${TOOL_TARGETS.join(' or ')}`);
    if (target) fields.target = target;
    const effect = toolChoice(args.effect, TOOL_EFFECTS, 'effect', guide, `${TOOL_EFFECTS.join(' or ')}`);
    if (effect) fields.effect = effect;
  }
  if (verb === 'transcode') {
    if (toolSwitch(args['remove-audio'], 'remove-audio', guide)) fields.remove_audio = true;
    const compress = toolChoice(args['compress-type'], TOOL_COMPRESS, 'compress-type', guide, TOOL_COMPRESS.join(' or '));
    if (compress) fields.compress_type = compress;
    if (compress === 'ultra_compress' && typeof fields.resolution === 'string') {
      const [w, h] = fields.resolution.split('x').map(Number);
      if (Math.min(w, h) <= 480) {
        throw new Error(`--compress-type: ${NAME}'s ${guide} with ultra_compress needs an output short side over 480 pixels; ${fields.resolution} is not one. Give a larger --resolution, or leave it out.`);
      }
    }
  }
  return fields;
}

/**
 * The other 视频工具 guides' jobs (大模型超分增强, 极速高清转码, 视频色彩增强, 视频隐私打码 and 视频插帧): POST at the guide's
 * route with `video_url` (a public address, or the clip inline) and the guide's output fields answers a `task_id`; GET
 * `<route>/tasks/<task_id>` is asked every few seconds until `status` is `completed`, and `output.file_url` (valid 24
 * hours) is the clip, fetched to `assets/video/<out>.mp4`. What to do is found by the model: no position is sent. The
 * job is kept with the run as it is taken (`checkpoint`), so a run started again (`resume`) waits for it instead of
 * submitting it again.
 * @param {VideoTool} verb @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeVideoTool(verb, model, args, ctx) {
  const spec = VIDEO_TOOLS[verb];
  const src = needed(args, 'src');
  if (!MODELS[verb].some((entry) => entry.id === model)) throw new Error(`${NAME} has no ${verb} model ${model}.`);
  const fields = toolFields(verb, args);
  const path = landing('video', args.out, 'mp4');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const hints = spec.hints(src);
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${spec.route.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the ${spec.job} task.`);
    return body;
  };
  /** @type {any} */
  let answer;
  let task = ctx.resume ? text(/** @type {any} */ (ctx.resume).task) : '';
  if (task) {
    answer = await poll(task);
  } else {
    const response = await call(NAME, `${base}${spec.route.path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ video_url: await toolInput(src, ctx, spec.guide), ...fields }),
    }, ctx, { keep: [400, 402, 404, 413, 422, 429] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? toolRefusal(refused, src, spec.what, hints) : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the ${spec.job} request: no task id was answered.`);
    const refused = toolRefusal(answer, src, spec.what, hints);
    if (refused) throw refused;
    task = text(answer.task_id) || text(answer.id);
    if (!task) {
      const ids = toolIds(answer);
      throw new Error(`${NAME} did not take the ${spec.job} request: no task id${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
  }
  /* the guides ask to allow at least half an hour of waiting: 1200 polls of 3 seconds (about an hour) */
  for (let tries = 0; ; tries++) {
    if (/^completed$/i.test(text(answer?.status))) break;
    const failedNow = toolRefusal(answer, src, spec.what, hints);
    if (failedNow) throw failedNow;
    if (tries >= 1200) throw new Error(`${NAME} did not finish ${spec.doing}.`);
    await sleep(polling.ms, ctx.signal);
    answer = await poll(task);
  }
  const url = text(answer?.output?.file_url);
  if (!url) throw new Error(`${NAME} answered without the ${spec.result}.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a ${spec.result} address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const facts = bytes ? mp4Facts(bytes) : null;
  const dur = facts?.seconds ?? null;
  const size = facts?.w && facts?.h ? { w: facts.w, h: facts.h } : {};
  const taskId = text(answer?.task_id) || task;
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'video/mp4' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'video', ...size, ...(dur !== null ? { dur } : {}), from: { mode: verb, src, provider: 'tokenhub', model, ...fields } }],
    receipt: { provider: 'tokenhub', model, src: path, of: src, ...(dur !== null ? { dur } : {}), ...(size.w ? { width: size.w, height: size.h } : {}),
      ...fields, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/**
 * The refusal or failure in an 图片工具 answer (the guides' 统一错误码: an HTTP refusal's `error.type` or a task's
 * `error.code`), or null. A quota or balance error is the account's; a picture that could not be read, or one too large
 * to send inline, says what to do; the rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} src @param {string} what @returns {Error | null}
 */
function imageToolRefusal(answer, src, what) {
  const error = answer?.error;
  const state = text(answer?.status);
  if (!error && !/^(failed|cancelled|canceled|expired)$/i.test(state)) return null;
  const code = typeof error === 'string' ? error : text(error?.code) || text(error?.type);
  const message = typeof error === 'object' ? text(error?.message) || text(error?.message_zh) : '';
  if (/^(InsufficientQuota|quota_exceeded)$/i.test(code) || /balance is insufficient|insufficient[_ ]quota|quota[_ ]exceeded/i.test(message)) return noBalance(NAME);
  const ids = toolIds(answer);
  const suffix = ids ? ` (${ids})` : '';
  const why = /^SourceFileError$/i.test(code)
    ? `it could not download or decode ${src}. Check that the picture opens, or export it again as a PNG or JPEG, then try again`
    : /^RequestTooLarge$/i.test(code)
      ? `${src} is too large to send from this computer (${Math.round(ERASE_BYTES / 1048576)} MB at most). Trim it, or export a smaller copy, then try again`
      : [code, message].filter(Boolean).join(': ') || state || 'error';
  return Object.assign(new Error(`${NAME} ${what}: ${why}${suffix}.`), { rejected: true });
}

/**
 * The picture as the 图片工具 guides take it: an address when the run can give one (`ctx.link`), else
 * `data:image/<type>;base64,` of at most 20 MB.
 * @param {string} src @param {RunContext} ctx @param {string} guide @returns {Promise<string>}
 */
async function imageToolInput(src, ctx, guide) {
  const tooBig = () => new Error(`--src: ${NAME}'s ${guide} takes a picture of at most ${Math.round(ERASE_BYTES / 1048576)} MB from this computer; ${src} is larger. Trim it, or use a smaller copy.`);
  if (ctx.link) {
    const url = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return url;
  }
  const size = ctx.inputSize?.(src);
  if (size !== undefined && size > ERASE_BYTES) throw tooBig();
  const bytes = await ctx.read(src);
  if (bytes.length > ERASE_BYTES) throw tooBig();
  return `data:${IMAGE_REF_MIME[extOfName(src)] ?? 'image/png'};base64,${Buffer.from(bytes).toString('base64')}`;
}

/** @typedef {'image-repair' | 'image-upscale' | 'image-outpaint' | 'cutout' | 'image-erase' | 'image-beauty'} ImageTool */
/** @typedef {{ guide: string, job: string, what: string, doing: string, result: string, route: Route }} ImageToolSpec */
/** Each 图片工具 guide's job: its route and its words in errors. */
/** @type {Record<ImageTool, ImageToolSpec>} */
const IMAGE_TOOLS = {
  'image-repair': {
    guide: '图像修复', job: 'image repair', what: 'could not repair the picture', doing: 'repairing the picture', result: 'repaired picture',
    route: WAND_IMAGE_REPAIR,
  },
  'image-upscale': {
    guide: '图像超分', job: 'image super-resolution', what: 'could not upscale the picture', doing: 'upscaling the picture', result: 'upscaled picture',
    route: WAND_IMAGE_UPSCALE,
  },
  'image-outpaint': {
    guide: 'AI 扩图', job: 'image outpainting', what: 'could not extend the picture', doing: 'extending the picture', result: 'extended picture',
    route: WAND_IMAGE_OUTPAINT,
  },
  cutout: {
    guide: 'AI 抠图', job: 'image cutout', what: 'could not cut out the picture', doing: 'cutting out the picture', result: 'cut-out picture',
    route: WAND_IMAGE_CUTOUT,
  },
  'image-erase': {
    guide: '图像擦除', job: 'image erasure', what: 'could not erase from the picture', doing: 'erasing from the picture', result: 'erased picture',
    route: WAND_IMAGE_ERASE,
  },
  'image-beauty': {
    guide: '图像美颜', job: 'image beauty edit', what: 'could not retouch the picture', doing: 'retouching the picture', result: 'retouched picture',
    route: WAND_IMAGE_BEAUTY,
  },
};

/**
 * The fields an 图片工具 guide takes from OpenFilm's arguments and the model, checked strictly against the guide before
 * anything is sent: the cutout model's `version`, `prompt` for erase and beauty, the outpainting shape (`aspect_ratio`,
 * `width`, `height`) and super-resolution's `mode` with its multiplier (`percent`) or target sides (`width`, `height`,
 * `long_side`, `short_side`).
 * @param {ImageTool} verb @param {Record<string, unknown>} args @param {string} model @returns {Record<string, string | number>}
 */
function imageToolFields(verb, args, model) {
  const guide = IMAGE_TOOLS[verb].guide;
  /** @type {Record<string, string | number>} */
  const fields = {};
  if (verb === 'cutout') {
    const version = CUTOUT_VERSIONS[model];
    if (!version) throw new Error(`${NAME}'s ${guide} is made by one of its two models; ${model} is not one of them.`);
    fields.version = version;
  }
  if (verb === 'image-erase' || verb === 'image-beauty') {
    const prompt = text(args.prompt);
    if (!prompt) throw new Error(`--prompt: ${NAME}'s ${guide} needs a prompt of what to ${verb === 'image-erase' ? 'erase' : 'retouch'}; none was given.`);
    fields.prompt = prompt;
  }
  if (verb === 'image-outpaint') {
    const ratio = toolChoice(args['aspect-ratio'], OUTPAINT_RATIOS, 'aspect-ratio', guide, OUTPAINT_RATIOS.join(', '));
    if (ratio) fields.aspect_ratio = ratio;
    const width = toolWhole(args.width, [128, 4096], 'width', guide, 'a whole width in pixels');
    if (width !== undefined) fields.width = width;
    const height = toolWhole(args.height, [128, 4096], 'height', guide, 'a whole height in pixels');
    if (height !== undefined) fields.height = height;
    if (width !== undefined && height !== undefined && Math.min(width, height) > 2048) {
      throw new Error(`${NAME}'s ${guide} takes width and height from 128 to 4096 pixels each, with the shorter side at most 2048 (4096x2048 at most); ${width}x${height} is not one.`);
    }
  }
  if (verb === 'image-upscale') {
    const mode = toolChoice(args.mode, SUPER_MODES, 'mode', guide, SUPER_MODES.join(', '));
    if (mode) fields.mode = mode;
    if (args.percent !== undefined && args.percent !== null && args.percent !== '') {
      const shown = typeof args.percent === 'string' && args.percent.trim() ? args.percent.trim() : JSON.stringify(args.percent);
      const percent = typeof args.percent === 'number' ? args.percent : (typeof args.percent === 'string' && /^-?\d+(?:\.\d+)?$/.test(args.percent.trim()) ? Number(args.percent.trim()) : NaN);
      if (!Number.isFinite(percent) || percent < 1 || percent > 10) {
        throw new Error(`--percent: ${NAME}'s ${guide} takes a multiplier from 1 to 10 (decimals allowed); ${shown} is not one.`);
      }
      fields.percent = percent;
    }
    for (const [flag, key] of [['width', 'width'], ['height', 'height'], ['long-side', 'long_side'], ['short-side', 'short_side']]) {
      const n = toolWhole(args[flag], [1, 10240], flag, guide, 'a whole size in pixels');
      if (n !== undefined) fields[key] = n;
    }
  }
  return fields;
}

/**
 * The height the AI 扩图 guide is asked for with a shape and no side: the service takes `aspect_ratio` only together
 * with `width` or `height` (its examples give a shape with a side; a shape alone is refused), so the picture's own size
 * gives the height of the smallest frame of that shape holding all of it (it is extended, never cropped), within the
 * guide's 128 to 4096 a side and 2048 the shorter. Without the picture's size, 1080 from the long side.
 * @param {string} ratio @param {{ w: number, h: number } | null} size @returns {number}
 */
function outpaintHeight(ratio, size) {
  const [rw, rh] = ratio.split(':').map(Number);
  const r = (rw || 1) / (rh || 1);
  const want = size && size.w > 0 && size.h > 0 ? Math.max(size.h, size.w / r) : (r >= 1 ? 1080 : 1080 / r);
  /* the shorter side at most 2048, the longer at most 4096, each at least 128 */
  const most = r >= 1 ? Math.min(2048, 4096 / r) : Math.min(4096, 2048 / r);
  const least = r >= 1 ? 128 : Math.max(128, 128 / r);
  return Math.round(clamp(want, least, most));
}

/**
 * The 图片工具 guides' jobs (图像修复, 图像超分, AI 扩图, AI 抠图, 图像擦除 and 图像美颜): POST at the guide's route with
 * `image_url` (a public address, or the picture inline) and the guide's fields answers a `task_id`; GET
 * `<route>/tasks/<task_id>` is asked every few seconds until `status` is `completed`, and `output.file_url` (valid 24
 * hours) is the picture, fetched to `assets/image/<out>.png`. The job is kept with the run as it is taken
 * (`checkpoint`), so a run started again (`resume`) waits for it instead of submitting it again.
 * @param {ImageTool} verb @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeImageTool(verb, model, args, ctx) {
  const spec = IMAGE_TOOLS[verb];
  const src = needed(args, 'src');
  if (!MODELS[verb].some((entry) => entry.id === model)) throw new Error(`${NAME} has no ${verb} model ${model}.`);
  const fields = imageToolFields(verb, args, model);
  /* a shape asked for alone: the service takes it only with a side, so the picture's own size gives one */
  if (verb === 'image-outpaint' && fields.aspect_ratio !== undefined && fields.width === undefined && fields.height === undefined) {
    let size = null;
    try { size = imageSize(await ctx.read(src)); } catch { size = null; }
    fields.height = outpaintHeight(String(fields.aspect_ratio), size);
  }
  const path = landing('image', args.out, 'png');
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${spec.route.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the ${spec.job} task.`);
    return body;
  };
  /** @type {any} */
  let answer;
  let task = ctx.resume ? text(/** @type {any} */ (ctx.resume).task) : '';
  if (task) {
    answer = await poll(task);
  } else {
    const response = await call(NAME, `${base}${spec.route.path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ image_url: await imageToolInput(src, ctx, spec.guide), ...fields }),
    }, ctx, { keep: [400, 401, 402, 404, 405, 413, 422, 429, 500] });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? imageToolRefusal(refused, src, spec.what) : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the ${spec.job} request: no task id was answered.`);
    const refused = imageToolRefusal(answer, src, spec.what);
    if (refused) throw refused;
    task = text(answer.task_id) || text(answer.id);
    if (!task) {
      const ids = toolIds(answer);
      throw new Error(`${NAME} did not take the ${spec.job} request: no task id${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
  }
  /* 1200 polls of 3 seconds (about an hour), as the other job tools */
  for (let tries = 0; ; tries++) {
    if (/^completed$/i.test(text(answer?.status))) break;
    const failedNow = imageToolRefusal(answer, src, spec.what);
    if (failedNow) throw failedNow;
    if (tries >= 1200) throw new Error(`${NAME} did not finish ${spec.doing}.`);
    await sleep(polling.ms, ctx.signal);
    answer = await poll(task);
  }
  const url = text(answer?.output?.file_url);
  if (!url) throw new Error(`${NAME} answered without the ${spec.result}.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without a ${spec.result} address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const taskId = text(answer?.task_id) || task;
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: 'image/png' }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'image', from: { mode: verb, src, provider: 'tokenhub', model, ...fields } }],
    receipt: { provider: 'tokenhub', model, src: path, of: src, ...fields, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
    cost: billedBy(NAME),
  };
}

/**
 * The tracks 人声背景声分离 keeps, from `--track` (one name or several, by repeat, commas or a plus sign: vocal,
 * background, sound), in the guide's own order. Left out it keeps the voice alone, the guide's first use. Each scene keeps only the
 * combinations the guide lists: Normal the three alone, Background with Sound (no voice) and Vocal with Sound (no
 * background music); Music the voice or the accompaniment alone.
 * @param {unknown} value @param {string} scene @returns {string[]}
 */
function separateTracks(value, scene) {
  const given = (Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : [value])
    .flatMap((item) => typeof item === 'string' ? item.split(/[+,]/) : [item])
    .map((item) => text(item).trim().toLowerCase())
    .filter(Boolean);
  const kept = given.length ? [...new Set(given.map((name) => {
    if (!Object.hasOwn(SEPARATE_TRACKS, name)) {
      throw new Error(`--track: ${NAME}'s ${SEPARATE_GUIDE} keeps vocal, background or sound; ${name} is not one.`);
    }
    return SEPARATE_TRACKS[name];
  }))] : ['Vocal'];
  const combos = SEPARATE_COMBOS[scene];
  const combo = combos.find((option) => option.length === kept.length && option.every((track) => kept.includes(track)));
  if (!combo) {
    const said = kept.length ? kept.join(' and ') : 'nothing';
    throw new Error(`--track: ${NAME}'s ${SEPARATE_GUIDE} keeps ${combos.map((option) => option.join(' and ')).join(', ')} in the ${scene} scene; ${said} is not one of them.`);
  }
  return combo;
}

/**
 * The file fields an 音频工具 guide takes from OpenFilm's arguments, in the guide's names: `container` (m4a, mp3, flac
 * or ogg), the `codec` its container takes (m4a: aac, mp3 or ac3; mp3: mp3; flac and ogg: flac) and `sample_rate`
 * (32000, 44100 or 48000). The guide's defaults (m4a, aac, 44100) are left out; a codec is sent whenever its container
 * is not m4a, since the default codec fits m4a alone.
 * @param {Record<string, unknown>} args @param {string} guide @returns {{ fields: Record<string, string | number>, container: string }}
 */
function audioFileFields(args, guide) {
  const shown = (/** @type {unknown} */ value) => typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value);
  /** @type {Record<string, string | number>} */
  const fields = {};
  const container = text(args.container).trim().toLowerCase() || 'm4a';
  if (!Object.hasOwn(SEPARATE_CONTAINERS, container)) {
    throw new Error(`--container: ${NAME}'s ${guide} takes ${Object.keys(SEPARATE_CONTAINERS).join(', ')}; ${shown(args.container)} is not one.`);
  }
  const codec = text(args.codec).trim().toLowerCase() || SEPARATE_CONTAINERS[container][0];
  if (!SEPARATE_CONTAINERS[container].includes(codec)) {
    throw new Error(`--codec: ${NAME}'s ${guide} takes ${SEPARATE_CONTAINERS[container].join(', ')} with a ${container} file; ${shown(args.codec)} is not one.`);
  }
  const askedRate = args['sample-rate'];
  let rate;
  if (askedRate !== undefined && askedRate !== null && askedRate !== '') {
    rate = typeof askedRate === 'number' ? askedRate : typeof askedRate === 'string' && /^\d+$/.test(askedRate.trim()) ? Number(askedRate) : NaN;
    if (!SEPARATE_RATES.includes(rate)) {
      throw new Error(`--sample-rate: ${NAME}'s ${guide} takes a sample rate of ${SEPARATE_RATES.join(', ')}; ${shown(askedRate)} is not one.`);
    }
  }
  if (container !== 'm4a') fields.container = container;
  if (codec !== 'aac') fields.codec = codec;
  if (rate !== undefined && rate !== 44100) fields.sample_rate = rate;
  return { fields, container };
}

/**
 * The fields 人声背景声分离 takes: its `track` (separateTracks) and `scene` (Normal or Music), then the file fields
 * (audioFileFields). The scene's default (Normal) is left out too.
 * @param {Record<string, unknown>} args @returns {{ fields: Record<string, string | number | string[]>, container: string }}
 */
function separateFields(args) {
  const guide = SEPARATE_GUIDE;
  const shown = (/** @type {unknown} */ value) => typeof value === 'string' && value.trim() ? value.trim() : JSON.stringify(value);
  const sceneName = text(args.scene).trim().toLowerCase();
  if (sceneName && !Object.hasOwn(SEPARATE_SCENES, sceneName)) {
    throw new Error(`--scene: ${NAME}'s ${guide} takes normal or music; ${shown(args.scene)} is not one.`);
  }
  const scene = SEPARATE_SCENES[sceneName] ?? SEPARATE_SCENES.normal;
  const file = audioFileFields(args, guide);
  return { fields: { track: separateTracks(args.track, scene), ...(scene !== SEPARATE_SCENES.normal ? { scene } : {}), ...file.fields }, container: file.container };
}

/**
 * The recording or clip as an 音频工具 guide takes it (人声背景声分离 and 音频降噪 take it alike): a recording in
 * `audio_url`, a clip with sound in `video_url`. An address when the run can give one (`ctx.link`), else inline as
 * `data:audio/...;base64,` (the guides' form for a recording) or `data:video/...;base64,` (the form this gateway's
 * other tools take a clip in), of at most 20 MB decoded.
 * @param {string} src @param {RunContext} ctx @param {string} guide @returns {Promise<Record<string, string>>}
 */
async function audioToolInput(src, ctx, guide) {
  /* a web address ends in its extension before any query; a project file ends in it */
  const ext = isWeb(src) ? (/\.([a-z0-9]+)$/i.exec(new URL(src).pathname)?.[1]?.toLowerCase() ?? '') : extOfName(src);
  const video = Object.hasOwn(ERASE_MIME, ext);
  const field = video ? 'video_url' : 'audio_url';
  if (isWeb(src)) return { [field]: src };
  if (ctx.link) {
    const url = text(await ctx.link(src));
    if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} needs a public http or https web address for ${src}: the run gave none.`);
    return { [field]: url };
  }
  const tooBig = () => new Error(`--src: ${NAME}'s ${guide} takes a ${video ? 'clip' : 'recording'} of at most ${Math.round(ERASE_BYTES / 1048576)} MB from this computer; ${src} is larger. Trim it, or export a smaller copy.`);
  const size = ctx.inputSize?.(src);
  if (size !== undefined && size > ERASE_BYTES) throw tooBig();
  const bytes = await ctx.read(src);
  if (bytes.length > ERASE_BYTES) throw tooBig();
  const mime = video ? ERASE_MIME[ext] : SEPARATE_AUDIO_MIME[ext] ?? 'audio/mpeg';
  return { [field]: `data:${mime};base64,${Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')}` };
}

/**
 * The refusal or failure in an 音频工具 answer (the guides' 统一错误码: an HTTP refusal's `error.type` or a failed
 * task's `error.code`), or null. A quota used up is the account's; the rest are refusals, not uncertain charges.
 * @param {any} answer @param {string} what @returns {Error | null}
 */
function audioToolRefusal(answer, what) {
  const error = answer?.error;
  const state = text(answer?.status);
  if (!error && !/^(failed|cancelled|canceled|expired)$/i.test(state)) return null;
  const code = typeof error === 'string' ? error : text(error?.code) || text(error?.type);
  if (/^(InsufficientQuota|quota_exceeded)$/i.test(code)) return noBalance(NAME);
  const message = typeof error === 'object' ? text(error?.message) : '';
  const ids = toolIds(answer);
  return Object.assign(new Error(`${NAME} ${what}: ${[code, message].filter(Boolean).join(': ') || state || 'error'}${ids ? ` (${ids})` : ''}.`), { rejected: true });
}

/** The 音频工具 guides' own names, in their errors. */
const SEPARATE_GUIDE = '人声背景声分离';
const DENOISE_GUIDE = '音频降噪';
/** @typedef {{ guide: string, route: Route, what: string, doing: string, result: string, fields: (args: Record<string, unknown>) => { fields: Record<string, string | number | string[]>, container: string } }} AudioToolSpec */
/**
 * Each 音频工具 guide's job: its route, its words in errors and the fields it takes. Both take a recording or a clip
 * with sound and answer one audio file; 人声背景声分离 says which tracks to keep, 音频降噪 (WAND-Vega-Audio too: noise
 * removed, the voice kept) only what file to write, its strength decided by the service.
 * @type {Record<'separate' | 'denoise', AudioToolSpec>} */
const AUDIO_TOOLS = {
  separate: {
    guide: SEPARATE_GUIDE, route: WAND_SEPARATE, what: 'could not separate the voice from the background sound',
    doing: 'separating the voice from the background sound', result: 'separated track', fields: separateFields,
  },
  denoise: {
    guide: DENOISE_GUIDE, route: WAND_DENOISE, what: 'could not denoise the recording',
    doing: 'denoising the recording', result: 'denoised track', fields: (args) => audioFileFields(args, DENOISE_GUIDE),
  },
};

/**
 * An 音频工具 job (WAND-Vega-Audio): POST at the guide's route with a recording or a clip and the guide's fields answers
 * a `task_id`; GET <route>/tasks/<task_id> is asked every few seconds until `status` is `completed`, and
 * `output.file_url` (valid 24 hours) is the audio, fetched to `assets/audio/<verb>/<out>.<container>`. Its length is the
 * input's. The job is kept with the run as it is taken (`checkpoint`), so a run started again (`resume`) waits for it
 * instead of submitting it again.
 * @param {'separate' | 'denoise'} verb @param {string} model @param {Record<string, unknown>} args @param {RunContext} ctx
 */
async function makeAudioTool(verb, model, args, ctx) {
  const spec = AUDIO_TOOLS[verb];
  const src = needed(args, 'src');
  if (!MODELS[verb].some((entry) => entry.id === model)) throw new Error(`${NAME} has no ${verb} model ${model}.`);
  const { fields, container } = spec.fields(args);
  const path = landing(`audio/${verb}`, args.out, container);
  const base = serviceUrl('TOKENHUB', BASE).replace(/\/+$/, '');
  const headers = { authorization: 'Bearer {key}' };
  const { what, doing, result, guide } = spec;
  const poll = async (/** @type {string} */ id) => {
    const got = await call(NAME, `${base}${spec.route.query}${encodeURIComponent(id)}`, { headers }, ctx);
    const body = /** @type {any} */ (await got.json().catch(() => null));
    if (!body || typeof body !== 'object') throw new Error(`${NAME} answered without the ${guide} task.`);
    return body;
  };
  /** @type {any} */
  let answer;
  let task = ctx.resume ? text(/** @type {any} */ (ctx.resume).task) : '';
  if (task) {
    answer = await poll(task);
  } else {
    const response = await call(NAME, `${base}${spec.route.path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ ...await audioToolInput(src, ctx, guide), ...fields }),
    }, ctx, { keep: [400, 402, 404, 413, 422, 429] });
    if (!response.ok) {
      const refused = /** @type {any} */ (await response.clone().json().catch(() => null));
      const refusal = refused && typeof refused === 'object' ? audioToolRefusal(refused, what) : null;
      if (refusal) { await response.body?.cancel(); throw refusal; }
      throw Object.assign(await failure(NAME, response, ctx), { status: response.status, answered: true });
    }
    answer = /** @type {any} */ (await response.json().catch(() => null));
    if (!answer || typeof answer !== 'object') throw new Error(`${NAME} did not take the ${guide} request: no task id was answered.`);
    const refused = audioToolRefusal(answer, what);
    if (refused) throw refused;
    task = text(answer.task_id) || text(answer.id);
    if (!task) {
      const ids = toolIds(answer);
      throw new Error(`${NAME} did not take the ${guide} request: no task id${ids ? ` (${ids})` : ''}.`);
    }
    await ctx.checkpoint?.({ task });
  }
  /* the other tool jobs' allowance: 1200 polls of 3 seconds (about an hour) */
  for (let tries = 0; ; tries++) {
    if (/^completed$/i.test(text(answer?.status))) break;
    const failedNow = audioToolRefusal(answer, what);
    if (failedNow) throw failedNow;
    if (tries >= 1200) throw new Error(`${NAME} did not finish ${doing}.`);
    await sleep(polling.ms, ctx.signal);
    answer = await poll(task);
  }
  const url = text(answer?.output?.file_url);
  if (!url) throw new Error(`${NAME} answered without the ${result}.`);
  if (!/^https?:\/\//i.test(url)) throw new Error(`${NAME} answered without an audio file address.`);
  const got = ctx.handOff ? null : await download(NAME, url, ctx);
  const bytes = got ? new Uint8Array(got.bytes) : null;
  const seconds = await secondsOf(src, ctx);
  const dur = seconds !== null ? round(seconds) : null;
  const taskId = text(answer?.task_id) || task;
  const requestId = text(answer?.request_id);
  return {
    files: ctx.handOff ? [{ path, url, type: SEPARATE_TYPES[container] }] : [{ path, bytes: /** @type {Uint8Array} */ (bytes) }],
    index: [{ src: path, kind: 'audio', ...(dur !== null ? { dur } : {}), from: { mode: verb, src, provider: 'tokenhub', model, ...fields } }],
    receipt: { provider: 'tokenhub', model, src: path, of: src, container, ...(dur !== null ? { dur } : {}),
      ...fields, ...(taskId ? { taskId } : {}), ...(requestId ? { requestId } : {}) },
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
  /* music's own words, a track with no voice, its sample rate and bitrate, and an AI mark on the file: MiniMax-Music takes them (the MiniMax 音乐生成 guide), so they are shown to the agent while TokenHub serves music */
  takes: { music: ['lyrics', 'instrumental', 'singer', 'style', 'sample-rate', 'bitrate', 'watermark'] },
  verbs: ['voice', 'image', 'video', 'tts', 'sts', 'clone', 'design', 'music', 'sfx', 'asr', 'erase', 'dub', 'enhance', 'transcode', 'color', 'privacy', 'interpolate', 'separate', 'denoise', 'image-repair', 'image-upscale', 'image-outpaint', 'cutout', 'image-erase', 'image-beauty'],
  models: MODELS,
  /* what one of its video models makes as OpenFilm's service runs it (it can give files web addresses) */
  modelSpec: (/** @type {string} */ verb, /** @type {string} */ model) => (
    verb === 'video' ? videoModelSpec(model, true) : undefined),
  async run(verb, args, ctx) {
    if (verb === 'voice') return await voices(args, ctx);
    if (verb === 'tts') return await makeTts(modelOf(MODELS, 'tts', ctx), args, ctx);
    if (verb === 'sts') return await makeSts(modelOf(MODELS, 'sts', ctx), args, ctx);
    if (verb === 'clone') return await makeClone(modelOf(MODELS, 'clone', ctx), args, ctx);
    if (verb === 'design') return await makeDesign(modelOf(MODELS, 'design', ctx), args, ctx);
    if (verb === 'asr') return await makeAsr(modelOf(MODELS, 'asr', ctx), args, ctx);
    if (verb === 'music') {
      const model = modelOf(MODELS, 'music', ctx);
      return MUREKA_IDS.includes(model) ? await makeMureka(model, args, ctx) : await makeMusic(model, args, ctx);
    }
    if (verb === 'sfx') return await makeSfx(modelOf(MODELS, 'sfx', ctx), args, ctx);
    if (verb === 'video') return await makeVideo(modelOf(MODELS, 'video', ctx), args, ctx);
    if (verb === 'erase') return await makeErase(modelOf(MODELS, 'erase', ctx), args, ctx);
    if (verb === 'dub') return await makeDub(modelOf(MODELS, 'dub', ctx), args, ctx);
    if (verb === 'enhance' || verb === 'transcode' || verb === 'color' || verb === 'privacy' || verb === 'interpolate') {
      return await makeVideoTool(verb, modelOf(MODELS, verb, ctx), args, ctx);
    }
    if (verb === 'separate' || verb === 'denoise') return await makeAudioTool(verb, modelOf(MODELS, verb, ctx), args, ctx);
    if (verb === 'image-repair' || verb === 'image-upscale' || verb === 'image-outpaint' || verb === 'cutout' || verb === 'image-erase' || verb === 'image-beauty') {
      return await makeImageTool(verb, modelOf(MODELS, verb, ctx), args, ctx);
    }
    if (verb !== 'image') throw new Error(`${NAME} does not do ${verb}.`);
    const model = modelOf(MODELS, 'image', ctx);
    if (model === HY_IMAGE_V3_MODEL || model === HY_IMAGE_V35_MODEL || model === HY_IMAGE_V35_FINAL_MODEL) return await makeHyImage(model, args, ctx);
    if (model === VIDU_IMAGE_MODEL) return await makeViduImage(model, args, ctx);
    if (SEEDREAM_IDS.includes(model)) return await makeSeedreamImage(model, args, ctx);
    if (KLING_IDS.includes(model)) return await makeKlingImage(model, args, ctx);
    if (HIDREAM_IDS.includes(model)) return await makeHidreamImage(model, args, ctx);
    if (MINIMAX_IMAGE_IDS.includes(model)) return await makeMinimaxImage(model, args, ctx);
    const route = routeOf(model);
    const answer = await ask(ctx, route, await imageBody(model, args, ctx));
    checkAnswer(answer, route.kind);
    return await landImage(model, args, ctx, urlOf(answer, route.kind), text(args.prompt));
  },
};

export default service(definition);
