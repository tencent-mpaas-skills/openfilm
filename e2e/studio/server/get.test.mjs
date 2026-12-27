import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { filmCaptions, translateFilmSubtitles } from '../../../plugins/film/server/captions.mjs';
import { readTranscript } from '../../../packages/openfilm/studio/server/transcripts.mjs';
import { VERBS, WEB_VERBS, WHERE_TO_CONNECT, catalog, flagHelp, pendingRuns, recoverRuns, runGet, services, subtitleTranslator } from '../../../packages/openfilm/studio/server/get.mjs';
import { wav } from '../../../packages/openfilm/studio/server/providers/common.mjs';
import { changeSettings, kindOf, providersFile, readSettings } from '../../../packages/openfilm/studio/server/keys.mjs';
import { listProviders } from '../../../packages/openfilm/studio/server/providers/index.mjs';
import { startStudio } from '../../../packages/openfilm/studio/server/server.mjs';
import { filmHtml, readFilmFile } from '../../../plugins/film/lib/film-doc.mjs';
import { libraryGet, libraryVerbs } from '../../../packages/openfilm/src/library-search.mjs';
import { bringIn } from '../../../packages/openfilm/studio/server/files.mjs';
import { changeMediaReferences } from '../../../packages/openfilm/src/media-links.mjs';
import { voiceAssets, voiceConnection, voiceFolder, removeVoice } from '../../../packages/openfilm/studio/server/voice-store.mjs';

/* OpenFilm's service is asked what it offers: nowhere here (a port that refuses at once) */
process.env.OPENFILM_API_URL ??= 'http://127.0.0.1:9';

/**
 * A fake ElevenLabs, fal.ai and OpenAI on 127.0.0.1 (each provider's OPENFILM_<NAME>_URL points here), answering as
 * each service does. `refuse`, when set, answers every request instead. `calls` records every request.
 */
let service, base, scratch;
/** @type {Awaited<ReturnType<typeof startStudio>> | undefined} */
let studio;
const calls = [];
/** @type {((call: object) => [number, unknown]) | null} */
let refuse = null;

const SAID = 'Hello there. How are you?';
const WORDS = [{ token: 'Hello', start: 0, end: 0.4 }, { token: 'there.', start: 0.45, end: 0.9 }, { token: 'How', start: 1.8, end: 2 }, { token: 'are', start: 2.05, end: 2.2 }, { token: 'you?', start: 2.25, end: 2.6 }];
/** constant 128 kbps MP3, so its length is known from its size */
const mp3 = (seconds) => Buffer.alloc(Math.round(seconds * 16000), 1);
/** SAID timed per character, as ElevenLabs times it */
const ALIGNMENT = (() => {
  const characters = [], starts = [], ends = [];
  WORDS.forEach((w, i) => {
    if (i) { characters.push(' '); starts.push(WORDS[i - 1].end); ends.push(w.start); }
    for (const ch of w.token) { characters.push(ch); starts.push(w.start); ends.push(w.end); }
  });
  return { characters, character_start_times_seconds: starts, character_end_times_seconds: ends };
})();
const FRENCH = { 'Hello there.': 'Bonjour.', 'How are you?': 'Comment ça va ?' };

function answer(call) {
  const json = () => JSON.parse(call.body.toString('utf8'));
  if (call.path.startsWith('/v1/text-to-speech/')) return [200, { audio_base64: mp3(2.8).toString('base64'), alignment: ALIGNMENT }];
  if (call.path === '/v1/sound-generation' || call.path === '/v1/music') return [200, mp3(1)];
  /* its voice changer: 24 kHz PCM, a little short of what it was given (fitted to it when it lands) */
  if (call.path.startsWith('/v1/voice-changer/')) return [200, Buffer.alloc(1000, 1)];
  if (call.path === '/v2/voices') return [200, { voices: [{ voice_id: 'v-1', name: 'Ada', labels: { gender: 'female' } }] }];
  /* web search: Brave's and Keenable's */
  if (call.path === '/res/v1/web/search') return [200, { web: { results: [{ title: 'Blender', url: 'https://www.blender.org', description: 'Free 3D.' }] } }];
  if (call.path === '/v1/search') return [200, { results: [{ title: 'Blender', url: 'https://www.blender.org', snippet: 'Free 3D.' }] }];
  if (call.path === '/v1/speech-to-text') {
    return [200, { text: 'One two.', words: [{ type: 'word', text: 'One', start: 0.1, end: 0.4 }, { type: 'spacing', text: ' ', start: 0.4, end: 0.5 }, { type: 'word', text: 'two.', start: 0.5, end: 0.9 }] }];
  }
  if (call.path === '/v1/responses') {
    const { lines } = JSON.parse(json().input);
    return [200, { output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ lines: lines.map((l) => FRENCH[l] ?? l) }) }] }] }];
  }
  /* TokenHub's WAND-Vega image job: a submission, a task query, then the picture it made */
  if (call.path === '/v1/wand/vega-images/generations') return [200, { task_id: 'wand-e2e', request_id: 'req-wand' }];
  if (call.path === '/v1/wand/vega-images/tasks/wand-e2e') {
    return [200, { task_id: 'wand-e2e', status: 'completed', request_id: 'req-wand-done', data: [{ url: `${base}/files/picture.png` }] }];
  }
  if (call.path === '/files/picture.png') return [200, Buffer.from('png')];
  /* TokenHub's Hy-Image models: one synchronous request, the picture in its answer */
  if (call.path === '/v1/wand/hunyuan-image/v3-generation') {
    return [200, { id: 'hy-image-v3-e2e', created: 1785125529, data: [{ url: `${base}/files/picture.png` }], request_id: 'req-hy-v3' }];
  }
  if (call.path === '/v1/wand/hunyuan-image/v35-generation') {
    return [200, { id: 'hy-image-v35-e2e', object: 'image.chat.completion.chunk', created: 1789720599,
      model: 'HY-Image-3.5-preview-4090-Tob-v1.2', round: 0,
      choices: [{ index: 0, delta: { type: 'image', image: { url: `${base}/files/picture.png`, width: 1024, height: 1024,
        source: 'generate', tool_call_id: 'generate@call_0' } }, finish_reason: null }], request_id: 'req-hy-v35' }];
  }
  /* TokenHub's WAND-Vega-Video-1.0-Lite job: a submission, a task query, then the clip it made */
  if (call.path === '/v1/wand/vega-videos/tasks') return [201, { id: 'wand-video-e2e', model: 'wand-vega-video-1.0-lite', status: 'queued' }];
  if (call.path === '/v1/wand/vega-videos/tasks/wand-video-e2e') {
    return [200, { id: 'wand-video-e2e', model: 'wand-vega-video-1.0-lite', status: 'succeeded', request_id: 'req-wand-video-done',
      content: { video_url: `${base}/files/vega.mp4` } }];
  }
  if (call.path === '/files/vega.mp4') return [200, Buffer.from('mp4')];
  /* TokenHub's hy-video-v1.5 job: a submission, a task query, then the clip it made */
  if (call.path === '/v1/wand/hunyuan-video/generation') return [200, { task_id: 'hy-video-e2e', created: 1787108411, request_id: 'req-hy' }];
  if (call.path === '/v1/wand/hunyuan-video/tasks/hy-video-e2e') {
    return [200, { task_id: 'hy-video-e2e', status: 'succeeded', error: null, request_id: 'req-hy-done',
      videos: [{ url: `${base}/files/hy.mp4`, audio_url: '', generate_info: '' }] }];
  }
  if (call.path === '/files/hy.mp4') return [200, Buffer.from('mp4')];
  /* TokenHub's WAND-Vega-Previs job: a POST submission, a POST query with model and task_id, then the clip it made */
  if (call.path === '/v1/wand/videos/previs') return [200, { task_id: 'previs-e2e', request_id: 'req-previs' }];
  if (call.path === '/v1/wand/videos/previs/query') {
    return [200, { status: 'success', video_url: `${base}/files/previs.mp4`,
      blender_url: 'https://cos.example/scene.blend', brief_url: 'https://cos.example/brief.md' }];
  }
  if (call.path === '/files/previs.mp4') return [200, Buffer.from('mp4')];
  /* TokenHub's Kling, PixVerse, Vidu, MAGI, Motion, RTC and MiniMax v2.3 video jobs: each guide's own endpoints */
  if (call.path === '/v1/wand/kling/text-to-video') return [200, { code: 0, message: 'SUCCEED', request_id: 'req-kling', data: { id: 'kling-e2e', status: 'submitted' } }];
  if (call.path === '/v1/wand/kling/tasks/kling-e2e') {
    return [200, { code: 0, message: 'SUCCEED', request_id: 'req-kling-done', data: [{ id: 'kling-e2e', status: 'succeeded',
      outputs: [{ type: 'video', url: `${base}/files/kling.mp4` }] }] }];
  }
  if (call.path === '/files/kling.mp4') return [200, Buffer.from('mp4')];
  if (call.path === '/v1/wand/pixverse/text-to-video') return [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { video_id: 'pix-e2e' }, request_id: 'req-pix' }];
  if (call.path === '/v1/wand/pixverse/tasks/pix-e2e') {
    return [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { id: 'pix-e2e', status: 1, url: `${base}/files/pix.mp4` }, request_id: 'req-pix-done' }];
  }
  if (call.path === '/files/pix.mp4') return [200, Buffer.from('mp4')];
  if (call.path === '/v1/wand/vidu/text-to-video') return [200, { task_id: 'vidu-e2e', state: 'created', request_id: 'req-vidu' }];
  if (call.path === '/v1/wand/vidu/tasks/vidu-e2e') {
    return [200, { task_id: 'vidu-e2e', state: 'success', creations: [{ url: `${base}/files/vidu.mp4` }], request_id: 'req-vidu-done' }];
  }
  if (call.path === '/files/vidu.mp4') return [200, Buffer.from('mp4')];
  if (call.path === '/v1/wand/magi-video/generation') return [200, { id: 'magi-e2e', request_id: 'req-magi' }];
  if (call.path === '/v1/wand/magi-video/tasks/magi-e2e') {
    return [200, { id: 'magi-e2e', status: 'succeeded', output: { videoUrl: `${base}/files/magi.mp4` }, error: null, request_id: 'req-magi-done' }];
  }
  if (call.path === '/files/magi.mp4') return [200, Buffer.from('mp4')];
  if (call.path === '/v1/wand/vega-motion') return [200, { task_id: 'motion-e2e', status: 'PROCESSING', request_id: 'req-motion' }];
  if (call.path === '/v1/wand/vega-motion/tasks/motion-e2e') {
    return [200, { task_id: 'motion-e2e', status: 'SUCCEEDED', result: { video_url: `${base}/files/motion.mp4`, duration: 45, width: 1920, height: 1080, resolution: '1080p' }, request_id: 'req-motion-done' }];
  }
  if (call.path === '/files/motion.mp4') return [200, Buffer.from('mp4')];
  if (call.path === '/v1/wand/vega-videos-rtc/generation/async') return [200, { task_id: 'rtc-e2e' }];
  if (call.path === '/v1/wand/vega-videos-rtc/tasks/rtc-e2e') {
    return [200, { task: { id: 'rtc-e2e', status: 'succeeded', content: { url: `${base}/files/rtc.mp4` }, duration: 5, resolution: '720P', ratio: '16:9' }, request_id: 'req-rtc-done' }];
  }
  if (call.path === '/files/rtc.mp4') return [200, Buffer.from('mp4')];
  if (call.path === '/v1/wand/minimax-video/generation') return [200, { task_id: 'mm-e2e', base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-mm' }];
  if (call.path === '/v1/wand/minimax-video/tasks/mm-e2e') {
    return [200, { task_id: 'mm-e2e', status: 'Success', content: { url: `${base}/files/mm.mp4` }, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-mm-done' }];
  }
  if (call.path === '/files/mm.mp4') return [200, Buffer.from('mp4')];
  /* TokenHub's video erase job (the 视频擦除 guide): a submission, a task query, then the erased clip */
  if (call.path === '/v1/wand/tool/video-erase') return [200, { task_id: 'erase-e2e', status: 'queued', request_id: 'req-erase' }];
  if (call.path === '/v1/wand/tool/video-erase/tasks/erase-e2e') {
    return [200, { task_id: 'erase-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/erased.mp4` }, request_id: 'req-erase-done' }];
  }
  if (call.path === '/files/erased.mp4') return [200, Buffer.from('erased mp4')];
  /* TokenHub's video AI dubbing job (the 视频 AI 翻译配音 guide): a submission, a task query, then the dubbed clip */
  if (call.path === '/v1/wand/tool/dubbing') return [200, { task_id: 'dub-e2e', status: 'queued', request_id: 'req-dub' }];
  if (call.path === '/v1/wand/tool/dubbing/tasks/dub-e2e') {
    return [200, { task_id: 'dub-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/dubbed.mp4` }, request_id: 'req-dub-done' }];
  }
  if (call.path === '/files/dubbed.mp4') return [200, Buffer.from('dubbed mp4')];
  /* TokenHub's other 视频工具 jobs (超分增强, 极速转码, 色彩增强, 隐私打码, 插帧): each a submission, a task query, then the clip */
  if (call.path === '/v1/wand/tool/video-enhance-premium') return [200, { task_id: 'enhance-e2e', status: 'queued', request_id: 'req-enhance' }];
  if (call.path === '/v1/wand/tool/video-enhance-premium/tasks/enhance-e2e') {
    return [200, { task_id: 'enhance-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/enhanced.mp4` }, request_id: 'req-enhance-done' }];
  }
  if (call.path === '/files/enhanced.mp4') return [200, Buffer.from('enhanced mp4')];
  if (call.path === '/v1/wand/tool/video-transcode') return [200, { task_id: 'transcode-e2e', status: 'queued', request_id: 'req-transcode' }];
  if (call.path === '/v1/wand/tool/video-transcode/tasks/transcode-e2e') {
    return [200, { task_id: 'transcode-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/transcoded.mp4` }, request_id: 'req-transcode-done' }];
  }
  if (call.path === '/files/transcoded.mp4') return [200, Buffer.from('transcoded mp4')];
  if (call.path === '/v1/wand/tool/video-enhance-color') return [200, { task_id: 'color-e2e', status: 'queued', request_id: 'req-color' }];
  if (call.path === '/v1/wand/tool/video-enhance-color/tasks/color-e2e') {
    return [200, { task_id: 'color-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/colored.mp4` }, request_id: 'req-color-done' }];
  }
  if (call.path === '/files/colored.mp4') return [200, Buffer.from('colored mp4')];
  if (call.path === '/v1/wand/tool/video-privacy-mask') return [200, { task_id: 'privacy-e2e', status: 'queued', request_id: 'req-privacy' }];
  if (call.path === '/v1/wand/tool/video-privacy-mask/tasks/privacy-e2e') {
    return [200, { task_id: 'privacy-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/masked.mp4` }, request_id: 'req-privacy-done' }];
  }
  if (call.path === '/files/masked.mp4') return [200, Buffer.from('masked mp4')];
  if (call.path === '/v1/wand/tool/video-interpolate-frames') return [200, { task_id: 'interpolate-e2e', status: 'queued', request_id: 'req-interpolate' }];
  if (call.path === '/v1/wand/tool/video-interpolate-frames/tasks/interpolate-e2e') {
    return [200, { task_id: 'interpolate-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/interpolated.mp4` }, request_id: 'req-interpolate-done' }];
  }
  if (call.path === '/files/interpolated.mp4') return [200, Buffer.from('interpolated mp4')];
  /* TokenHub's WAND-Vega-Audio separation: a job submitted, asked about once, completed with the kept track */
  if (call.path === '/v1/wand/tool/audio-separate') return [200, { task_id: 'separate-e2e', status: 'queued', request_id: 'req-separate' }];
  if (call.path === '/v1/wand/tool/audio-separate/tasks/separate-e2e') {
    return [200, { task_id: 'separate-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/vocals.m4a` }, request_id: 'req-separate-done' }];
  }
  if (call.path === '/files/vocals.m4a') return [200, Buffer.from('separated m4a')];
  /* TokenHub's 音频降噪: the same kind of job */
  if (call.path === '/v1/wand/tool/audio-denoise') return [200, { task_id: 'denoise-e2e', status: 'queued', request_id: 'req-denoise' }];
  if (call.path === '/v1/wand/tool/audio-denoise/tasks/denoise-e2e') {
    return [200, { task_id: 'denoise-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/clean.flac` }, request_id: 'req-denoise-done' }];
  }
  if (call.path === '/files/clean.flac') return [200, Buffer.from('denoised flac')];
  /* TokenHub's 图片工具 jobs (图像修复, 图像超分, AI 扩图, AI 抠图, 图像擦除, 图像美颜): each a submission, a task query, then the picture */
  if (call.path === '/v1/wand/tool/image-repair') return [200, { task_id: 'repair-e2e', status: 'queued', request_id: 'req-repair' }];
  if (call.path === '/v1/wand/tool/image-repair/tasks/repair-e2e') {
    return [200, { task_id: 'repair-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/repaired.png` }, request_id: 'req-repair-done' }];
  }
  if (call.path === '/files/repaired.png') return [200, Buffer.from('repaired png')];
  if (call.path === '/v1/wand/tool/image-super-resolution') return [200, { task_id: 'upscale-e2e', status: 'queued', request_id: 'req-upscale' }];
  if (call.path === '/v1/wand/tool/image-super-resolution/tasks/upscale-e2e') {
    return [200, { task_id: 'upscale-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/upscaled.png` }, request_id: 'req-upscale-done' }];
  }
  if (call.path === '/files/upscaled.png') return [200, Buffer.from('upscaled png')];
  if (call.path === '/v1/wand/tool/image-outpainting') return [200, { task_id: 'outpaint-e2e', status: 'queued', request_id: 'req-outpaint' }];
  if (call.path === '/v1/wand/tool/image-outpainting/tasks/outpaint-e2e') {
    return [200, { task_id: 'outpaint-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/extended.png` }, request_id: 'req-outpaint-done' }];
  }
  if (call.path === '/files/extended.png') return [200, Buffer.from('extended png')];
  if (call.path === '/v1/wand/tool/image-cutout') return [200, { task_id: 'cutout-e2e', status: 'queued', request_id: 'req-cutout' }];
  if (call.path === '/v1/wand/tool/image-cutout/tasks/cutout-e2e') {
    return [200, { task_id: 'cutout-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/cutout.png` }, request_id: 'req-cutout-done' }];
  }
  if (call.path === '/files/cutout.png') return [200, Buffer.from('cutout png')];
  if (call.path === '/v1/wand/tool/image-erase-1.0') return [200, { task_id: 'erase-image-e2e', status: 'queued', request_id: 'req-image-erase' }];
  if (call.path === '/v1/wand/tool/image-erase-1.0/tasks/erase-image-e2e') {
    return [200, { task_id: 'erase-image-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/erased.png` }, request_id: 'req-image-erase-done' }];
  }
  if (call.path === '/files/erased.png') return [200, Buffer.from('image erased png')];
  if (call.path === '/v1/wand/tool/image-beauty-1.0') return [200, { task_id: 'beauty-e2e', status: 'queued', request_id: 'req-beauty' }];
  if (call.path === '/v1/wand/tool/image-beauty-1.0/tasks/beauty-e2e') {
    return [200, { task_id: 'beauty-e2e', status: 'completed', progress: 100, output: { file_url: `${base}/files/beautified.png` }, request_id: 'req-beauty-done' }];
  }
  if (call.path === '/files/beautified.png') return [200, Buffer.from('beautified png')];
  /* TokenHub's MiniMax-Video-H3 job: a submission, a task query, then the clip it made */
  if (call.path === '/v1/wand/minimax-video-v2/generation') return [200, { task_id: 'h3-e2e', request_id: 'req-h3' }];
  if (call.path === '/v1/wand/minimax-video-v2/tasks/h3-e2e') {
    return [200, { task: { id: 'h3-e2e', status: 'succeeded', content: { url: `${base}/files/clip.mp4` }, duration: 6 }, request_id: 'req-h3-done' }];
  }
  if (call.path === '/files/clip.mp4') return [200, Buffer.from('mp4')];
  /* TokenHub's Mureka-Music track: one synchronous request on any of its three addresses, then the file at the link it gave */
  if (/^\/v1\/wand\/mureka-music\/(generation|easy-generation|instrumental-generation)$/.test(call.path)) {
    return [200, { id: 'mureka-e2e', status: 'succeeded', watermarked: true, choices: [{ url: `${base}/files/song.mp3`, duration: 162630, id: 'c1' }],
      trace_id: 'trace-mureka-e2e', request_id: 'req-mureka-e2e' }];
  }
  /* TokenHub's MiniMax-Music-v3.0 track: one synchronous request, then the file at the link it gave */
  if (call.path === '/v1/wand/minimax-music/generation') {
    return [200, { data: { audio: `${base}/files/song.mp3`, status: 2 },
      extra_info: { music_duration: 25364, music_sample_rate: 44100, music_channel: 2, bitrate: 256000, music_size: 16000 },
      base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-music-e2e', request_id: 'req-music-e2e' }];
  }
  if (call.path === '/files/song.mp3') return [200, Buffer.alloc(16000)];
  /* TokenHub's custom-model-ll sound effect: one synchronous request, then the file at the signed link */
  if (call.path === '/v1/wand/ll-music/generation') {
    return [200, { RequestId: '2209436838499599077', Code: 0, Message: '查询成功',
      TaskInfo: { TaskId: 'sound-e2e', Status: 'success', TaskMessage: '处理完成',
        Res: { VideoUrl: '', MusicUrl: `${base}/files/effect.mp3`, VideoDuration: 0, AudioDurationMs: 5041 } },
      tokenhub_usage: { total_tokens: 7000 }, request_id: 'req-sfx-e2e' }];
  }
  if (call.path === '/files/effect.mp3') return [200, Buffer.alloc(16000, 1)];
  /* TokenHub's MiniMax voice clone: one synchronous request answering the voice id for the recording */
  if (call.path === '/v1/wand/minimax-tts/sync_clone') {
    return [200, { voice_id: 'minimax_cloned-e2e-0001', input_sensitive: false,
      demo_audio: `${base}/files/clone-preview.mp3`,
      extra_info: { audio_length: 1200, audio_sample_rate: 32000, audio_size: 24000, bitrate: 80000, word_count: 5, usage_characters: 12 },
      usage: { total_token: 321 },
      base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-clone-e2e', request_id: 'req-clone-e2e' }];
  }
  if (call.path === '/files/clone-preview.mp3') return [200, mp3(1.2)];
  /* TokenHub's MiniMax voice design: one synchronous request answering a new voice id and its preview line */
  if (call.path === '/v1/wand/minimax-tts/sync_design') {
    return [200, { voice_id: 'minimax_designed-e2e-0001', trial_audio: `${base}/files/design-preview.mp3`, input_sensitive: false,
      extra_info: { audio_length: 1500, audio_sample_rate: 32000, usage_characters: 14 },
      usage: { total_token: 64 },
      base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-design-e2e', request_id: 'req-design-e2e' }];
  }
  if (call.path === '/files/design-preview.mp3') return [200, mp3(1.5)];
  /* TokenHub's MiniMax voice query (the 音色管理 guide, §7.1): the account's voices and its voice slots */
  if (call.path === '/v1/wand/minimax-tts/resource/voice_query') {
    return [200, { base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-voices-e2e', total_count: 2,
      voice_slot: { limit: 10, used: 2, remaining: 8 },
      voices: [
        { voice_id: 'Chinese (Mandarin)_Warm_Girl', name: '暖阳阿暖', description: '温暖亲切的年轻女声', category: 'system',
          gender: 'female', age: 'youth', languages: ['zh', 'en'], labels: ['warm'], scenes: ['narration'], audio_url: `${base}/files/voice.mp3` },
        { voice_id: 'minimax_cloned-e2e-0001', name: 'My Clone', description: 'My own recording', category: 'clone',
          gender: 'male', age: 'youth', languages: ['zh'], labels: ['personal'], scenes: ['voice-over'], audio_url: '' },
      ] }];
  }
  /* TokenHub's WAND-Dubbing-STS-V1 voice query (the WAND AI 配音 guide, §3): the voices a voice-change job takes */
  if (call.path === '/v1/wand/dubbing/resource/voice_query') {
    return [200, { base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-dubbing-voices-e2e', total_count: 2,
      voices: [
        { voice_id: 's1_bella', name: 'Bella - Professional, Bright, Warm', description: '温暖、明亮且专业，带有标准美式口音和打磨细腻的叙事质感。',
          audio_url: `${base}/files/voice-sample.wav`, gender: 'female', age: 'middle_aged', languages: ['en'],
          labels: ['温柔'], scenes: ['音色转换'], category: 'system' },
        { voice_id: 's1_leo', name: 'Leo - Deep Narrator', description: '低沉男声。', audio_url: '', gender: 'male',
          age: 'youth', languages: ['zh'], scenes: ['解说', '音色转换'], category: 'system' },
      ] }];
  }
  /* TokenHub's MiniMax-Speech-2.8-HD voice-over: one synchronous request, the audio, then its word-level subtitle file */
  if (call.path === '/v1/wand/minimax-tts/sync_tts') {
    return [200, { id: 'th-tts-e2e', request_id: 'req-tts-e2e', trace_id: 'trace-tts-e2e', status: 'completed', error: null,
      data: { audio: `${base}/files/vo.mp3`, subtitle_file: `${base}/files/vo-subtitles.json`, status: 2 },
      extra_info: { audio_length: 2800, audio_sample_rate: 32000, audio_size: 16000, bitrate: 128000, audio_format: 'mp3', word_count: 9, usage_characters: 17 },
      base_resp: { status_code: 0, status_msg: 'success' } }];
  }
  if (call.path === '/files/vo.mp3') return [200, mp3(2.8)];
  if (call.path === '/files/vo-subtitles.json') {
    return [200, [
      { text: 'Hello there.', time_begin: 0, time_end: 900, text_begin: 0, text_end: 12, timestamped_words: [
        { text: 'Hello', time_begin: 0, time_end: 400, text_begin: 0, text_end: 5 },
        { text: 'there.', time_begin: 450, time_end: 900, text_begin: 6, text_end: 12 },
      ] },
      { text: 'How are you?', time_begin: 1800, time_end: 2600, text_begin: 13, text_end: 25, timestamped_words: [
        { text: 'How', time_begin: 1800, time_end: 2000 }, { text: 'are', time_begin: 2050, time_end: 2200 }, { text: 'you?', time_begin: 2250, time_end: 2600 },
      ] },
    ]];
  }
  /* TokenHub's WAND-ASR-V1 transcript: one synchronous request, sentences with millisecond timings */
  if (call.path === '/v1/wand/asrproxy/sync_transcribe') {
    return [200, { id: 'th-asr-e2e', object: 'asr.task', created_at: 1721808000, status: 'completed', request_id: 'req-asr-e2e',
      output: { source: 'en', duration_ms: 1230, text: 'One two.',
        sentences: [{ begin_ms: 100, end_ms: 400, text: 'One' }, { begin_ms: 500, end_ms: 900, text: 'two.' }],
        subtitle_url: `${base}/files/talk.srt` },
      usage: { total_token: 12 } }];
  }
  /* fal's queue: a request in, asked after, its result, then the file it made */
  if (call.path === '/queue/status') return [200, { status: 'COMPLETED' }];
  if (call.path === '/queue/result') return [200, { video: { url: `${base}/files/shot.mp4` } }];
  if (call.path === '/files/shot.mp4') return [200, Buffer.from('mp4')];
  /* NASA's library, open to everyone: a search, then the picture */
  if (call.path === '/search') return [200, { collection: { items: [{ data: [{ nasa_id: 'as11-44-6552', center: 'JSC' }], links: [{ href: `${base}/files/moon~large.jpg`, width: 1920, height: 1920 }] }] } }];
  if (call.path === '/files/moon~large.jpg') return [200, Buffer.from('jpeg')];
  if (call.method === 'POST' && /^\/(bytedance|fal-ai)\//.test(call.path)) return [200, { status_url: `${base}/queue/status`, response_url: `${base}/queue/result` }];
  return [404, {}];
}

before(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'of-get-'));
  service = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const url = new URL(req.url, 'http://x');
    const call = { method: req.method, path: url.pathname, headers: req.headers, body: Buffer.concat(chunks) };
    calls.push(call);
    const [status, body] = url.pathname === '/v1/media/ack' ? [200, {ok:true}] : (refuse ?? answer)(call);
    if (Buffer.isBuffer(body)) res.writeHead(status, { 'content-type': 'application/octet-stream' }).end(body);
    else res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((done) => service.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${service.address().port}`;
  Object.assign(process.env, {
    OPENFILM_HOME: join(scratch, 'home'), OPENFILM_LIBRARY: join(scratch, 'library'),
    OPENFILM_ELEVENLABS_URL: base, OPENFILM_FAL_URL: base, OPENFILM_OPENAI_URL: base, OPENFILM_MIMO_URL: base, OPENFILM_GROQ_URL: base, OPENFILM_CARTESIA_URL: base,
    OPENFILM_BRAVE_URL: base, OPENFILM_KEENABLE_URL: base, OPENFILM_FISHAUDIO_URL: base, OPENFILM_TOKENHUB_URL: base, OPENFILM_NASA_URL: base,
  });
  for (const p of [...listProviders(), { env: 'GOOGLE_API_KEY' }]) delete process.env[p.env];
  /* the services' code runs in Studio's plugin host, as in the app: one Studio for every run here */
  studio = await startStudio({ port: 0, openBrowser: () => {}, quietMs: 150 });
});
after(async () => {
  await studio?.close();
  service.close();
});

/** Whether any provider makes `verb`, connected or not. */
const made = (verb) => listProviders().some((p) => p.verbs.includes(verb));
/** A kind that is not connected, as the note names it: with the services that make it. */
const unconnected = (verb) => {
  const names = listProviders().filter((p) => p.verbs.includes(verb)).map((p) => p.name).sort((a, b) => a.localeCompare(b));
  return `${verb} (${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]})`;
};
const CONNECT_ONE = `Each works only once the person connects a service that makes it. ${WHERE_TO_CONNECT}`;
/** The kinds the fake answers, and who makes them here; every other kind goes to the first provider that makes it. */
const CHOSEN = { tts: 'elevenlabs', sfx: 'elevenlabs', music: 'elevenlabs', asr: 'elevenlabs', image: 'fal', video: 'fal', translate: 'openai' };

/** Every provider connected (a key each), and a choice for every kind something makes. */
function connectAll() {
  return changeSettings((s) => {
    for (const p of listProviders()) s.keys[p.id] = `${p.id}-test-0123456789`;
    for (const verb of [...Object.keys(VERBS), 'translate'].filter(made)) {
      const kind = kindOf(verb);
      s.use[kind] ??= CHOSEN[kind] ?? listProviders().find((p) => p.verbs.includes(kind)).id;
    }
  });
}
beforeEach(async () => { calls.length = 0; refuse = null; rmSync(providersFile(), { force: true }); await connectAll(); });

test('audio generation stays off with a connected provider, and an uncertain submission cannot be repeated', async () => {
  const root = project();
  const args = { out: 'score', prompt: 'A quiet piano piece' };
  await changeSettings((s) => { s.use.music = ''; });
  await assert.rejects(runGet(root, 'music', args, { via: 'elevenlabs' }), /is off in Settings/);
  assert.equal(calls.length, 0);

  /* voice-over and voice changing too, listing voices with them */
  await changeSettings((s) => { s.use.tts = ''; s.use.sts = ''; });
  await assert.rejects(runGet(root, 'tts', { out: 'line', text: 'Hello', voice: 'v1' }), /voice-over is off in Settings[^]*recordings already in the project/);
  await assert.rejects(runGet(root, 'voice', {}), /voice-over is off in Settings/);
  writeFileSync(join(root, 'take.wav'), 'RIFF');
  await assert.rejects(runGet(root, 'sts', { out: 'line', src: 'take.wav', voice: 'v1' }), /voice changing is off in Settings/);
  assert.equal(calls.length, 0);
  /* any other kind as well: images, when None is chosen for them */
  await changeSettings((s) => { s.use.image = ''; });
  await assert.rejects(runGet(root, 'image', { out: 'still', prompt: 'A red door' }), /images is off in Settings/);
  assert.equal(calls.length, 0);
  await changeSettings((s) => { delete s.use.image; });
  await changeSettings((s) => { s.use.tts = 'elevenlabs'; delete s.use.sts; });

  await changeSettings((s) => { s.use.music = 'elevenlabs'; });
  refuse = () => [502, { message: 'Bad gateway' }];
  await assert.rejects(runGet(root, 'music', args), /may already have been charged/);
  await assert.rejects(runGet(root, 'music', args), /An earlier ElevenLabs request may have been charged/);
  assert.equal(calls.filter((c) => c.path === '/v1/music').length, 1);

  refuse = null;
  await runGet(root, 'music', { ...args, fresh: true });
  assert.equal(calls.filter((c) => c.path === '/v1/music').length, 2);
  assert.deepEqual(await pendingRuns(root), []);
});

let projects = 0;
function project(film = { stage: { w: 1920, h: 1080 }, tracks: [] }) {
  const root = join(scratch, `p${++projects}`);
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'film.html'), filmHtml(film));
  return root;
}
const b64 = (text) => Buffer.from(text).toString('base64');
/** A multipart request's form, as the fake got it. */
const formOf = (call) => new Request('http://x', { method: 'POST', headers: { 'content-type': call.headers['content-type'] }, body: call.body }).formData();

test('tts: the file lands, its timed words a WebVTT beside it, and the receipt says what landed, not what it cost', async () => {
  const root = project();
  const text = await runGet(root, 'tts', { out: 'intro', text: SAID, voice: 'v-1' });
  const receipt = JSON.parse(text);
  assert.deepEqual(receipt, { src: 'assets/audio/vo/intro.mp3', dur: 2.8, voiceId: 'v-1', transcript: 'assets/audio/vo/intro.vtt' });
  assert.equal(readFileSync(join(root, 'assets/audio/vo/intro.mp3')).length, mp3(2.8).length);

  const [run] = calls;
  assert.equal(run.path, '/v1/text-to-speech/v-1/with-timestamps');
  assert.equal(run.headers['xi-api-key'], 'elevenlabs-test-0123456789');
  assert.deepEqual(JSON.parse(run.body), { text: SAID, model_id: 'eleven_v4' });

  assert.match(readFileSync(join(root, 'assets/audio/vo/intro.vtt'), 'utf8'), /00:00:01\.800 --> 00:00:02\.800\nHow <00:00:02\.050>are <00:00:02\.250>you\?/);
  const transcript = await readTranscript(root, 'assets/audio/vo/intro.mp3');
  assert.deepEqual(transcript.lines.map((l) => l.text), ['Hello there.', 'How are you?']);
  assert.ok(!existsSync(join(root, 'assets/index.jsonl')), 'no ledger');

  /* a voice-over without word times: no transcript, and the receipt says how to get one */
  refuse = () => [200, { audio_base64: mp3(1).toString('base64') }];
  const untimed = JSON.parse(await runGet(root, 'tts', { out: 'two', text: SAID, voice: 'v-1' }));
  assert.match(untimed.transcript, /^none: .*get asr/);
  assert.ok(!existsSync(join(root, 'assets/audio/vo/two.vtt')));
  refuse = null;

  /* voices come from the provider that speaks */
  const voices = JSON.parse(await runGet(root, 'voice', {}));
  assert.deepEqual(voices.voices.map((v) => v.voiceId), ['v-1']);
  assert.equal(calls.at(-1).path, '/v2/voices');
});

test('Fish Audio searches voices and saves a chosen voice through the Studio plugin host', async () => {
  const root = project();
  const voice = '0123456789abcdef0123456789abcdef';
  const pcm = new Uint8Array(44100 * 2);
  refuse = (call) => call.path === '/model'
    ? [200, { items: [{ _id: voice, title: 'Narrator', languages: ['zh'] }] }]
    : [200, Buffer.from(`data: ${JSON.stringify({ audio_base64: Buffer.from(pcm).toString('base64'), chunk_seq: 0, chunk_audio_offset_sec: 0,
      alignment: { audio_duration: 1, segments: [{ text: '你', start: 0.1, end: 0.4 }, { text: '好', start: 0.4, end: 0.8 }] } })}\n\n`)];
  const found = JSON.parse(await runGet(root, 'voice', { language: 'zh' }, { via: 'fishaudio' }));
  assert.equal(found.voices[0].voiceId, voice);
  const receipt = JSON.parse(await runGet(root, 'tts', { out: 'opening', text: '你好。', voice }, { via: 'fishaudio' }));
  /* the person's own voices, then the library's */
  assert.deepEqual(calls.map(c => c.path), ['/model', '/model', '/v1/tts/stream/with-timestamp']);
  assert.equal(calls[2].headers.authorization, 'Bearer fishaudio-test-0123456789');
  assert.equal(calls[2].headers.model, 's3-pro');
  assert.equal(receipt.voiceId, voice);
  assert.equal(receipt.src, 'assets/audio/vo/opening.wav');
  assert.equal(receipt.dur, 1);
  assert.deepEqual(readFileSync(join(root, receipt.src)), Buffer.from(wav(pcm, 44100)));
  assert.equal(receipt.transcript, 'assets/audio/vo/opening.vtt', 'its words, each with its time');
});

test('tts sends the performance tags to the voice provider and saves only the timed dialogue in WebVTT', async () => {
  const root = project();
  const said = '<emotion value="calm"/><speed ratio="1.05"/><volume ratio="1.0"/>Man, listen. <break time="400ms" />[laughter] Here we go.';
  const words = ['<emotion', 'value="calm"/><speed', 'ratio="1.05"/><volume', 'ratio="1.0"/>Man,', 'listen.',
    '<break', 'time="400ms" />', '[laughter]', 'Here', 'we', 'go.'];
  const start = [0, 0, 0, 0.2, 0.4, 0.8, 0.8, 1.2, 1.6, 1.8, 2];
  const end = [0, 0, 0, 0.35, 0.8, 1.2, 1.2, 1.6, 1.75, 1.95, 2.3];
  refuse = () => [200, Buffer.from([
    { type: 'chunk', data: Buffer.alloc(44100 * 2 * 3).toString('base64') },
    { type: 'timestamps', word_timestamps: { words, start, end } },
  ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''))];

  const receipt = JSON.parse(await runGet(root, 'tts', { out: 'directed', text: said, voice: 'v-1' }, { via: 'cartesia' }));
  assert.equal(JSON.parse(calls[0].body).transcript, said);
  assert.equal(receipt.transcript, 'assets/audio/vo/directed.vtt');
  assert.doesNotMatch(readFileSync(join(root, receipt.transcript), 'utf8'), /&lt;|laughter|ratio=/);
  const { lines } = await readTranscript(root, receipt.src);
  assert.deepEqual(lines.map(({ text, startMs, marks }) => ({ text, startMs, marks })), [
    { text: 'Man, listen.', startMs: 200, marks: [{ index: 0, startMs: 200 }, { index: 5, startMs: 400 }] },
    { text: 'Here we go.', startMs: 1600, marks: [{ index: 0, startMs: 1600 }, { index: 5, startMs: 1800 }, { index: 8, startMs: 2000 }] },
  ]);
});

test('a file is never written through a link the project brings under assets/', { skip: process.platform === 'win32' }, async () => {
  const root = project();
  const elsewhere = mkdtempSync(join(tmpdir(), 'of-elsewhere-'));
  mkdirSync(join(root, 'assets'), { recursive: true });
  symlinkSync(elsewhere, join(root, 'assets/audio'));
  await runGet(root, 'tts', { out: 'intro', text: SAID, voice: 'v-1' }).catch(() => {});
  assert.ok(!existsSync(join(elsewhere, 'vo/intro.mp3')), 'nothing landed outside the project');
});

test('wrong options are refused before anything is sent (exit 2)', async () => {
  const root = project();
  writeFileSync(join(root, 'note.txt'), 'x');
  const refused = async (verb, args, pattern) => {
    await assert.rejects(runGet(root, verb, args), (e) => e.code === 2 && pattern.test(e.message));
  };
  await refused('tts', { out: 'intro', text: 'hi' }, /needs --voice <voiceId>/);
  /* a folder or an extension is dropped (`vo/intro`, `intro.mp3` are `intro`: get-out.test.mjs), never a way out */
  await refused('tts', { out: '../intro', text: 'hi', voice: 'v' }, /^--out "\.\.\/intro" leaves the project\. --out is a name/);
  await refused('tts', { out: 'vo/intro:1', text: 'hi', voice: 'v' }, /^--out is a name/);
  await refused('tts', { out: 'intro', text: 'hi', voice: 'v', speed: '2' }, /tts has no --speed/);
  await refused('sfx', { out: 'ding', prompt: 'a chime', sec: '40' }, /--sec is a number from 0.5 to 22/);
  await refused('image', { out: 'hero', prompt: 'a key', ratio: '5:4' }, /--ratio is one of/);
  await refused('asr', { src: '../elsewhere.wav' }, /not a path inside the project/);
  await refused('asr', { src: 'missing.wav' }, /not in the project/);
  await refused('asr', { src: 'note.txt' }, /wants a sound or video file/);
  await refused('video', { out: 'shot', prompt: 'p', 'last-frame': 'note.txt' }, /wants a picture/);
  await refused('dance', {}, /there is no dance/);
  assert.equal(calls.length, 0);
});

test('a key at the spending limit set on it: the agent is told to stop and that the key\'s limit is what to change', async () => {
  const root = project();
  refuse = () => [403, { error: { message: 'Key limit exceeded (total limit). $200.03 of $200.00 used; does not reset.' } }];
  const told = [];
  await assert.rejects(runGet(root, 'music', { out: 'bed', prompt: 'calm pad', sec: '30' }, { tell: (n) => told.push(n), ask: async () => 'allow' }),
    (/** @type {any} */ e) => /the ElevenLabs key reached the spending limit set on it/.test(e.message) && /raise or remove that limit/.test(e.message) && !/did not accept your key/.test(e.message));
  assert.deepEqual(told, [], 'not a balance to top up');
  assert.ok(!existsSync(join(root, 'assets')));
});

test('not enough balance: the agent is told to stop and where the person tops it up, the person is told in Studio, nothing landed', async () => {
  const root = project();
  refuse = () => [402, { detail: { status: 'quota_exceeded', message: 'This request exceeds your quota.' } }];
  const told = [];
  const asked = [];
  await assert.rejects(runGet(root, 'music', { out: 'bed', prompt: 'calm pad', sec: '30' }, { tell: (n) => told.push(n), ask: async (s) => { asked.push(s); return 'allow'; } }), {
    message: 'This did not run: ElevenLabs doesn\'t have enough balance. The person can top it up at https://elevenlabs.io/app/subscription, or switch to another service. '
      + 'Nothing was made. Stop and tell them; do not run it again until they say so.',
  });
  assert.deepEqual(told, [{ kind: 'balance', provider: 'ElevenLabs', providerId: 'elevenlabs' }]);
  assert.deepEqual(asked, [], 'nothing to allow');
  assert.equal(calls.length, 1, 'not tried again');
  assert.ok(!existsSync(join(root, 'assets')));
  assert.equal(JSON.parse(calls[0].body).music_length_ms, 30_000);
});

test('the model: the person\'s choice for each kind of media, the provider\'s first otherwise, --model for one run', async () => {
  const root = project();
  await changeSettings((s) => { s.model = { tts: 'eleven_v4_turbo', music: 'music_v2' }; });
  const modelOf = async (verb, args, options) => {
    await runGet(root, verb, args, options);
    return JSON.parse(calls.at(-1).body).model_id;
  };
  assert.equal(await modelOf('tts', { out: 'intro', text: SAID, voice: 'v-1' }), 'eleven_v4_turbo');
  assert.equal(await modelOf('music', { out: 'bed', prompt: 'calm pad' }), 'music_v2');
  assert.equal(await modelOf('sfx', { out: 'ding', prompt: 'a chime' }), 'eleven_text_to_sound_v3', 'the first');
  assert.equal(await modelOf('music', { out: 'bed', prompt: 'calm pad' }, { model: 'music_v2_5' }), 'music_v2_5');
  await assert.rejects(runGet(root, 'sfx', { out: 'ding', prompt: 'a chime' }, { model: 'seedance-2.0' }), (e) => e.code === 2 && /--model is one of eleven_text_to_sound_v3 with ElevenLabs/.test(e.message));
});

test('video: the person confirms what will be made first, without amounts; no page means ask them and run again with --yes', async () => {
  const root = project();
  writeFileSync(join(root, 'first.png'), 'png');
  const args = { out: 'shot', prompt: 'a slow push into a glowing triangle', 'first-frame': 'first.png' };

  await assert.rejects(runGet(root, 'video', args, { ask: async () => null }), (e) => e.code === 1 && /expensive.*--yes/.test(e.message) && !/credit|\d/.test(e.message.replace('--yes', '')));
  assert.equal(calls.length, 0, 'nothing made');

  const asked = [];
  const receipt = JSON.parse(await runGet(root, 'video', args, { ask: async (spend) => { asked.push(spend); return 'allow'; } }));
  assert.deepEqual(asked, [{ kind: 'video', provider: 'fal.ai', model: 'Seedance 2.0', seconds: 5, resolution: '1080p', prompt: args.prompt }]);
  assert.equal(calls[0].path, '/bytedance/seedance-2.0/image-to-video');
  const sent = JSON.parse(calls[0].body);
  assert.deepEqual([sent.image_url, sent.duration], [`data:image/png;base64,${b64('png')}`, '5']);
  assert.equal(receipt.src, 'assets/video/shot.mp4');
  assert.equal(readFileSync(join(root, 'assets/video/shot.mp4'), 'utf8'), 'mp4');

  await assert.rejects(runGet(root, 'video', args, { ask: async () => 'deny' }), /chose not to make this video clip/);
  asked.length = 0;
  await runGet(root, 'video', args, { yes: true, ask: async (spend) => { asked.push(spend); return 'allow'; } });
  assert.deepEqual(asked, [], 'with --yes: no question');
});

test('video generation reads the selected linked reference pictures, including Windows metadata links', async (t) => {
  for (const metadata of [false, true]) await t.test(metadata ? 'metadata links on a share' : 'file-system links', {
    skip: !metadata && process.platform === 'win32' && 'links require Developer Mode',
  }, async () => {
    calls.length = 0;
    const root = project();
    const away = join(scratch, `references-${projects}`);
    mkdirSync(join(away, 'Pictures'), { recursive: true });
    writeFileSync(join(away, 'person.png'), 'selected person');
    writeFileSync(join(away, 'Pictures', 'scene.png'), 'selected scene');
    const mode = metadata ? { platform: 'win32', makeLink: async () => { throw Object.assign(new Error('share refuses reparse points'), { code: 'UNKNOWN' }); } } : {};
    await bringIn(root, 'assets', [join(away, 'person.png'), join(away, 'Pictures')], 'link', mode);
    const refs = ['assets/person.png', 'assets/Pictures/scene.png'];
    const receipt = JSON.parse(await runGet(root, 'video', { out: 'linked', prompt: 'Use the two selected pictures', 'input-reference': refs }, { yes: true }));
    assert.equal(receipt.src, 'assets/video/linked.mp4');
    const sent = JSON.parse(calls[0].body);
    assert.deepEqual(sent.image_urls, ['selected person', 'selected scene'].map((body) => `data:image/png;base64,${b64(body)}`));
    assert.equal(readFileSync(join(away, 'person.png'), 'utf8'), 'selected person', 'reading a reference does not change it');
    assert.ok(!metadata || !existsSync(join(root, 'assets/person.png')), 'metadata links need no copied file');
  });
});

test('a project cannot approve an external generation reference by forging its link metadata', async () => {
  const root = project();
  const privateFile = join(scratch, 'not-selected.png');
  writeFileSync(privateFile, 'private picture');
  mkdirSync(join(root, 'assets'));
  changeMediaReferences(root, () => [{ name: 'assets/forged.png', to: privateFile, directory: false, added: Date.now() }]);
  await assert.rejects(runGet(root, 'video', { out: 'refused', prompt: 'x', 'input-reference': ['assets/forged.png'] }, { yes: true }), /not a path inside the project/);
  assert.equal(calls.length, 0, 'nothing is uploaded or generated');
});

test('image: TokenHub WAND-Vega sends the prompt, size and reference pictures, waits for the task and lands the picture', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/image'), { recursive: true });
  writeFileSync(join(root, 'assets/image/a.png'), 'first picture');
  const receipt = JSON.parse(await runGet(root, 'image', { out: 'wand', prompt: 'a lighthouse',
    ratio: '1:1', size: '2k', ref: ['assets/image/a.png'] },
    { via: 'tokenhub', model: 'wand-vega-image-pro' }));
  assert.equal(receipt.src, 'assets/image/wand.png');
  assert.equal(readFileSync(join(root, 'assets/image/wand.png'), 'utf8'), 'png');
  const submitted = calls.find((c) => c.path === '/v1/wand/vega-images/generations');
  assert.ok(submitted, 'the WAND-Vega submission was made');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'wand-vega-image-pro', prompt: 'a lighthouse',
    input: [{ content: [{ type: 'input_image', image_url: `data:image/png;base64,${b64('first picture')}` }] }],
    size: '2048x2048' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/vega-images/tasks/wand-e2e'));
});

test('image: TokenHub Hy-Image-3.0 and Hy-Image-3.5-preview make one synchronous request each and land the picture it answers', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/image'), { recursive: true });
  writeFileSync(join(root, 'assets/image/a.png'), 'first picture');
  const v3 = JSON.parse(await runGet(root, 'image', { out: 'hy30', prompt: 'a lighthouse', ratio: '16:9', size: '1k',
    ref: ['assets/image/a.png'] },
    { via: 'tokenhub', model: 'hy-image-v3' }));
  assert.equal(v3.src, 'assets/image/hy30.png');
  assert.equal(v3.provider, 'tokenhub');
  assert.equal(v3.model, 'hy-image-v3');
  assert.equal(readFileSync(join(root, 'assets/image/hy30.png'), 'utf8'), 'png');
  const asked30 = calls.find((c) => c.path === '/v1/wand/hunyuan-image/v3-generation');
  assert.ok(asked30, 'the Hy-Image-3.0 request was made');
  assert.equal(asked30.method, 'POST');
  assert.equal(asked30.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(asked30.body), { model: 'hy-image-v3', prompt: 'a lighthouse',
    images: [`data:image/png;base64,${b64('first picture')}`], size: '1360x768' });

  calls.length = 0;
  const v35 = JSON.parse(await runGet(root, 'image', { out: 'hy35', prompt: 'a lighthouse', ratio: '16:9', size: '2k' },
    { via: 'tokenhub', model: 'hy-image-v3.5-preview' }));
  assert.equal(v35.src, 'assets/image/hy35.png');
  assert.equal(v35.provider, 'tokenhub');
  assert.equal(v35.model, 'hy-image-v3.5-preview');
  assert.equal(readFileSync(join(root, 'assets/image/hy35.png'), 'utf8'), 'png');
  const asked35 = calls.find((c) => c.path === '/v1/wand/hunyuan-image/v35-generation');
  assert.ok(asked35, 'the Hy-Image-3.5-preview request was made');
  assert.equal(asked35.method, 'POST');
  assert.equal(asked35.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(asked35.body), { model: 'hy-image-v3.5-preview',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'a lighthouse' }] }], size: '2728x1536' });
  assert.ok(!calls.some((c) => c.path.includes('/tasks/')), 'no task was polled');
});

test('video: TokenHub WAND-Vega-Video-1.0-Lite sends the prompt, resolution, duration and ratio, waits for the task and lands the clip', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'wand', prompt: 'a lighthouse at dusk',
    duration: '6', resolution: '2K', 'aspect-ratio': '9:16' },
    { yes: true, via: 'tokenhub', model: 'wand-vega-video-1.0-lite' }));
  assert.equal(receipt.src, 'assets/video/wand.mp4');
  assert.equal(receipt.model, 'wand-vega-video-1.0-lite');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.dur, 6);
  assert.equal(receipt.resolution, '2K');
  assert.equal(receipt.taskId, 'wand-video-e2e');
  assert.equal(receipt.requestId, 'req-wand-video-done');
  assert.match(receipt.madeWith, /^Made by TokenHub with WAND-Vega-Video-1\.0-Lite, .*not the person's choice/);
  assert.equal(readFileSync(join(root, 'assets/video/wand.mp4'), 'utf8'), 'mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/vega-videos/tasks');
  assert.ok(submitted, 'the WAND-Vega-Video-1.0-Lite submission was made');
  assert.equal(submitted.method, 'POST');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'wand-vega-video-1.0-lite',
    content: [{ type: 'text', text: 'a lighthouse at dusk' }], resolution: '2K', duration: 6, ratio: '9:16' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/vega-videos/tasks/wand-video-e2e'));
});

test('erase: TokenHub erases a clip of the project, sent inline with its model\'s version, and lands the erased clip; --src must be a clip', async () => {
  const root = project();
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'erase', { src: 'talk.mp4', out: 'talk-clean' }, { via: 'tokenhub', model: 'wand-video-erase-1.0-premium' }));
  assert.equal(receipt.src, 'assets/video/talk-clean.mp4');
  assert.equal(receipt.of, 'talk.mp4');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.model, 'wand-video-erase-1.0-premium');
  assert.equal(receipt.version, '1.0-premium');
  assert.equal(receipt.taskId, 'erase-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/talk-clean.mp4'), 'utf8'), 'erased mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/video-erase');
  assert.ok(submitted, 'the erase job was submitted');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, version: '1.0-premium' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/video-erase/tasks/erase-e2e'));
  writeFileSync(join(root, 'still.png'), 'png');
  await assert.rejects(runGet(root, 'erase', { src: 'still.png', out: 'x' }, { via: 'tokenhub' }), /--src wants a video file/);
});

test('dub: TokenHub dubs a clip of the project into another language, sent inline, and lands the dubbed clip; --src must be a clip and --lang one it takes', async () => {
  const root = project();
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'dub', { src: 'talk.mp4', out: 'talk-en', lang: 'en' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/video/talk-en.mp4');
  assert.equal(receipt.of, 'talk.mp4');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.model, 'wand-video-dubbing');
  assert.equal(receipt.dst_language, 'en');
  assert.equal(receipt.taskId, 'dub-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/talk-en.mp4'), 'utf8'), 'dubbed mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/dubbing');
  assert.ok(submitted, 'the dubbing job was submitted');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, dst_language: 'en' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/dubbing/tasks/dub-e2e'));
  writeFileSync(join(root, 'still.png'), 'png');
  await assert.rejects(runGet(root, 'dub', { src: 'still.png', out: 'x', lang: 'en' }, { via: 'tokenhub' }), /--src wants a video file/);
  await assert.rejects(runGet(root, 'dub', { src: 'talk.mp4', out: 'x', lang: 'ja' }, { via: 'tokenhub' }), /--lang is one of zh, en/);
  await assert.rejects(runGet(root, 'dub', { src: 'talk.mp4', out: 'x' }, { via: 'tokenhub' }), /dub needs --lang/);
});

test('enhance: TokenHub enhances a clip of the project with its settings, sent inline, and lands the enhanced clip; --src must be a clip', async () => {
  const root = project();
  writeFileSync(join(root, 'soft.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'enhance', { src: 'soft.mp4', out: 'clear', resolution: '1920x1080', codec: 'h265', fps: '60', 'max-video-bitrate': '5000' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/video/clear.mp4');
  assert.equal(receipt.of, 'soft.mp4');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.model, 'wand-video-enhance-premium');
  assert.equal(receipt.resolution, '1920x1080');
  assert.equal(receipt.codec, 'H265');
  assert.equal(receipt.fps, 60);
  assert.equal(receipt.max_video_bitrate, 5000);
  assert.equal(receipt.taskId, 'enhance-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/clear.mp4'), 'utf8'), 'enhanced mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/video-enhance-premium');
  assert.ok(submitted, 'the enhancement job was submitted');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, resolution: '1920x1080', codec: 'H265', fps: 60, max_video_bitrate: 5000 });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/video-enhance-premium/tasks/enhance-e2e'));
  writeFileSync(join(root, 'still.png'), 'png');
  await assert.rejects(runGet(root, 'enhance', { src: 'still.png', out: 'x' }, { via: 'tokenhub' }), /--src wants a video file/);
  await assert.rejects(runGet(root, 'enhance', { src: 'soft.mp4', out: 'x', codec: 'VP9' }, { via: 'tokenhub' }), /--codec.*H264, H265 or AV1/);
});

test('transcode: TokenHub transcodes a clip with its compression settings, lands it, and refuses ultra compression at a short side of 480 or less', async () => {
  const root = project();
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'transcode', { src: 'talk.mp4', out: 'talk-small', 'compress-type': 'ultra_compress', 'remove-audio': true, resolution: '1280x720' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/video/talk-small.mp4');
  assert.equal(receipt.of, 'talk.mp4');
  assert.equal(receipt.model, 'wand-video-transcode');
  assert.equal(receipt.resolution, '1280x720');
  assert.equal(receipt.compress_type, 'ultra_compress');
  assert.equal(receipt.remove_audio, true);
  assert.equal(receipt.taskId, 'transcode-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/talk-small.mp4'), 'utf8'), 'transcoded mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/video-transcode');
  assert.ok(submitted, 'the transcode job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, resolution: '1280x720', remove_audio: true, compress_type: 'ultra_compress' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/video-transcode/tasks/transcode-e2e'));
  await assert.rejects(runGet(root, 'transcode', { src: 'talk.mp4', out: 'x', 'compress-type': 'ultra_compress', resolution: '640x360' }, { via: 'tokenhub' }), /--compress-type.*short side over 480/);
  await assert.rejects(runGet(root, 'transcode', { src: 'talk.mp4', out: 'x', 'compress-type': 'fast' }, { via: 'tokenhub' }), /--compress-type is one of standard_compress, ultra_compress/);
  writeFileSync(join(root, 'still.png'), 'png');
  await assert.rejects(runGet(root, 'transcode', { src: 'still.png', out: 'x' }, { via: 'tokenhub' }), /--src wants a video file/);
});

test('color: TokenHub enhances a clip\'s colors at the level asked and lands it; --level is one the guide takes', async () => {
  const root = project();
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'color', { src: 'talk.mp4', out: 'vivid', level: 'Strong' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/video/vivid.mp4');
  assert.equal(receipt.of, 'talk.mp4');
  assert.equal(receipt.model, 'wand-video-enhance-color');
  assert.equal(receipt.level, 'Strong');
  assert.equal(receipt.taskId, 'color-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/vivid.mp4'), 'utf8'), 'colored mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/video-enhance-color');
  assert.ok(submitted, 'the color job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, level: 'Strong' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/video-enhance-color/tasks/color-e2e'));
  await assert.rejects(runGet(root, 'color', { src: 'talk.mp4', out: 'x', level: 'strong' }, { via: 'tokenhub' }), /--level is one of Weak, Normal, Strong/);
  /* the canvas's color tool sends the output settings beside the level, as the guide takes them */
  const settings = JSON.parse(await runGet(root, 'color', { src: 'talk.mp4', out: 'graded', level: 'Normal', resolution: '1920x1080', codec: 'H264', fps: '30', 'max-video-bitrate': '5000' }, { via: 'tokenhub' }));
  assert.equal(settings.level, 'Normal');
  const withSettings = calls.filter((c) => c.path === '/v1/wand/tool/video-enhance-color').at(-1);
  assert.deepEqual(JSON.parse(withSettings.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, level: 'Normal', resolution: '1920x1080', codec: 'H264', fps: 30, max_video_bitrate: 5000 });
});

test('privacy: TokenHub masks faces and plates in a clip of the project and lands it; --target and --effect are the guide\'s own', async () => {
  const root = project();
  writeFileSync(join(root, 'street.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'privacy', { src: 'street.mp4', out: 'street-safe', target: 'FacePlate', effect: 'Mosaic' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/video/street-safe.mp4');
  assert.equal(receipt.of, 'street.mp4');
  assert.equal(receipt.model, 'wand-video-privacy-mask');
  assert.equal(receipt.target, 'FacePlate');
  assert.equal(receipt.effect, 'Mosaic');
  assert.equal(receipt.taskId, 'privacy-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/street-safe.mp4'), 'utf8'), 'masked mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/video-privacy-mask');
  assert.ok(submitted, 'the privacy mask job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, target: 'FacePlate', effect: 'Mosaic' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/video-privacy-mask/tasks/privacy-e2e'));
  await assert.rejects(runGet(root, 'privacy', { src: 'street.mp4', out: 'x', target: 'face' }, { via: 'tokenhub' }), /--target is one of Face, FacePlate/);
  await assert.rejects(runGet(root, 'privacy', { src: 'street.mp4', out: 'x', effect: 'blur' }, { via: 'tokenhub' }), /--effect is one of Blur, Mosaic/);
});

test('interpolate: TokenHub interpolates a clip to the frame rate asked and lands it; --fps is required', async () => {
  const root = project();
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const receipt = JSON.parse(await runGet(root, 'interpolate', { src: 'talk.mp4', out: 'smooth', fps: '60' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/video/smooth.mp4');
  assert.equal(receipt.of, 'talk.mp4');
  assert.equal(receipt.model, 'wand-video-interpolate-frames');
  assert.equal(receipt.fps, 60);
  assert.equal(receipt.taskId, 'interpolate-e2e');
  assert.equal(readFileSync(join(root, 'assets/video/smooth.mp4'), 'utf8'), 'interpolated mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/video-interpolate-frames');
  assert.ok(submitted, 'the frame interpolation job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { video_url: `data:video/mp4;base64,${b64('mp4')}`, fps: 60 });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/video-interpolate-frames/tasks/interpolate-e2e'));
  await assert.rejects(runGet(root, 'interpolate', { src: 'talk.mp4', out: 'x' }, { via: 'tokenhub' }), /interpolate needs --fps/);
  await assert.rejects(runGet(root, 'interpolate', { src: 'talk.mp4', out: 'x', fps: '121' }, { via: 'tokenhub' }), /--fps is a whole number from 1 to 120/);
});

test('separate: TokenHub keeps the voice of a recording or of a video\'s sound and lands one audio file; every setting is the guide\'s', async () => {
  const root = project();
  writeFileSync(join(root, 'song.mp3'), 'mp3');
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const voice = JSON.parse(await runGet(root, 'separate', { src: 'song.mp3', out: 'vocals' }, { via: 'tokenhub' }));
  assert.equal(voice.src, 'assets/audio/separate/vocals.m4a');
  assert.equal(voice.of, 'song.mp3');
  assert.equal(voice.model, 'wand-audio-separate');
  assert.deepEqual(voice.track, ['Vocal'], 'the voice alone is kept by default');
  assert.equal(voice.container, 'm4a');
  assert.equal(voice.taskId, 'separate-e2e');
  assert.equal(readFileSync(join(root, 'assets/audio/separate/vocals.m4a'), 'utf8'), 'separated m4a');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/audio-separate');
  assert.ok(submitted, 'the separation job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { audio_url: `data:audio/mpeg;base64,${b64('mp3')}`, track: ['Vocal'] });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/audio-separate/tasks/separate-e2e'));
  calls.length = 0;
  const accompaniment = JSON.parse(await runGet(root, 'separate', { src: 'talk.mp4', out: 'backing', track: ['background'], scene: 'music', container: 'flac', 'sample-rate': '48000' }, { via: 'tokenhub' }));
  assert.equal(accompaniment.src, 'assets/audio/separate/backing.flac');
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === '/v1/wand/tool/audio-separate').body), { video_url: `data:video/mp4;base64,${b64('mp4')}`,
    track: ['Background'], scene: 'Music', container: 'flac', codec: 'flac', sample_rate: 48000 });
  assert.equal(readFileSync(join(root, 'assets/audio/separate/backing.flac'), 'utf8'), 'separated m4a');
  await assert.rejects(runGet(root, 'separate', { src: 'talk.mp4', out: 'x', track: 'melody' }, { via: 'tokenhub' }), /--track is one of vocal, background, sound/);
  await assert.rejects(runGet(root, 'separate', { src: 'talk.mp4', out: 'x', container: 'wav' }, { via: 'tokenhub' }), /--container is one of m4a, mp3, flac, ogg/);
  await assert.rejects(runGet(root, 'separate', { src: 'talk.mp4', out: 'x', scene: 'music', track: ['vocal', 'sound'] }, { via: 'tokenhub' }), /keeps Vocal, Background in the Music scene; Vocal and Sound is not one of them/);
  mkdirSync(join(root, 'assets/image'));
  writeFileSync(join(root, 'assets/image/a.png'), 'a picture');
  await assert.rejects(runGet(root, 'separate', { src: 'assets/image/a.png', out: 'x' }, { via: 'tokenhub' }), /--src wants a sound or video file; a\.png is not one/);
  assert.deepEqual(Object.entries(VERBS.separate.options).map(([n, o]) => flagHelp(n, o)), ['--src <path>', '--out <name>', '[--track <vocal|background|sound>]', '[--scene <normal|music>]',
    '[--container <m4a|mp3|flac|ogg>]', '[--codec <aac|mp3|ac3|flac>]', '[--sample-rate <32000|44100|48000>]', '[--fresh]'], 'the help the agent reads');
  assert.match(VERBS.separate.help, /--src a sound or video file/);
});

test('denoise: TokenHub takes the noise out of a recording or of a video\'s sound and lands one audio file; it takes the file settings only', async () => {
  const root = project();
  writeFileSync(join(root, 'lesson.mp3'), 'mp3');
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  const clean = JSON.parse(await runGet(root, 'denoise', { src: 'lesson.mp3', out: 'clean' }, { via: 'tokenhub' }));
  assert.equal(clean.src, 'assets/audio/denoise/clean.m4a');
  assert.equal(clean.model, 'wand-audio-denoise');
  assert.equal(clean.container, 'm4a');
  assert.equal(clean.track, undefined, 'no track is kept or dropped: the noise alone goes');
  assert.equal(clean.taskId, 'denoise-e2e');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/audio-denoise');
  assert.deepEqual(JSON.parse(submitted.body), { audio_url: `data:audio/mpeg;base64,${b64('mp3')}` });
  calls.length = 0;
  const speech = JSON.parse(await runGet(root, 'denoise', { src: 'talk.mp4', out: 'speech', container: 'flac', 'sample-rate': '32000' }, { via: 'tokenhub' }));
  assert.equal(speech.src, 'assets/audio/denoise/speech.flac');
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === '/v1/wand/tool/audio-denoise').body), { video_url: `data:video/mp4;base64,${b64('mp4')}`,
    container: 'flac', codec: 'flac', sample_rate: 32000 }, 'flac is the codec a flac file takes');
  assert.equal(readFileSync(join(root, 'assets/audio/denoise/speech.flac'), 'utf8'), 'denoised flac');
  await assert.rejects(runGet(root, 'denoise', { src: 'talk.mp4', out: 'x', track: 'vocal' }, { via: 'tokenhub' }), /denoise has no --track/);
  await assert.rejects(runGet(root, 'denoise', { src: 'talk.mp4', out: 'x', codec: 'h264' }, { via: 'tokenhub' }), /--codec is one of aac, mp3, ac3, flac/);
  assert.deepEqual(Object.entries(VERBS.denoise.options).map(([n, o]) => flagHelp(n, o)), ['--src <path>', '--out <name>', '[--container <m4a|mp3|flac|ogg>]', '[--codec <aac|mp3|ac3|flac>]',
    '[--sample-rate <32000|44100|48000>]', '[--fresh]'], 'the help the agent reads');
});

test('image-repair: TokenHub repairs a picture of the project, sent inline, and lands the repaired picture; --src must be a picture', async () => {
  const root = project();
  writeFileSync(join(root, 'old.jpg'), 'jpg');
  const receipt = JSON.parse(await runGet(root, 'image-repair', { src: 'old.jpg', out: 'restored' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/image/restored.png');
  assert.equal(receipt.of, 'old.jpg');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.model, 'wand-image-repair');
  assert.equal(receipt.taskId, 'repair-e2e');
  assert.equal(readFileSync(join(root, 'assets/image/restored.png'), 'utf8'), 'repaired png');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/image-repair');
  assert.ok(submitted, 'the image repair job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { image_url: `data:image/jpeg;base64,${b64('jpg')}` });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/image-repair/tasks/repair-e2e'));
  writeFileSync(join(root, 'talk.mp4'), 'mp4');
  await assert.rejects(runGet(root, 'image-repair', { src: 'talk.mp4', out: 'x' }, { via: 'tokenhub' }), /--src wants a picture/);
});

test('image-upscale: TokenHub upscales a picture with its mode and multiplier or target sides and lands it', async () => {
  const root = project();
  writeFileSync(join(root, 'small.png'), 'png');
  const receipt = JSON.parse(await runGet(root, 'image-upscale', { src: 'small.png', out: 'big', mode: 'percent', percent: '2.5' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/image/big.png');
  assert.equal(receipt.of, 'small.png');
  assert.equal(receipt.model, 'wand-image-super-resolution');
  assert.equal(receipt.mode, 'percent');
  assert.equal(receipt.percent, 2.5);
  assert.equal(receipt.taskId, 'upscale-e2e');
  assert.equal(readFileSync(join(root, 'assets/image/big.png'), 'utf8'), 'upscaled png');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/image-super-resolution');
  assert.ok(submitted, 'the image super-resolution job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { image_url: `data:image/png;base64,${b64('png')}`, mode: 'percent', percent: 2.5 });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/image-super-resolution/tasks/upscale-e2e'));
  const fixed = JSON.parse(await runGet(root, 'image-upscale', { src: 'small.png', out: 'fixed', mode: 'fixed', width: '1920', height: '1080' }, { via: 'tokenhub' }));
  assert.equal(fixed.width, 1920);
  assert.equal(fixed.height, 1080);
  assert.deepEqual(JSON.parse(calls.filter((c) => c.path === '/v1/wand/tool/image-super-resolution').at(-1).body),
    { image_url: `data:image/png;base64,${b64('png')}`, mode: 'fixed', width: 1920, height: 1080 });
  await assert.rejects(runGet(root, 'image-upscale', { src: 'small.png', out: 'x', mode: 'percent', percent: '0.5' }, { via: 'tokenhub' }), /--percent is a number from 1 to 10/);
  await assert.rejects(runGet(root, 'image-upscale', { src: 'small.png', out: 'x', mode: 'auto' }, { via: 'tokenhub' }), /--mode is one of percent, aspect, fixed/);
});

test('image-outpaint: TokenHub extends a picture with aspect ratio and width/height and lands it; the guide\'s ratios are checked', async () => {
  const root = project();
  writeFileSync(join(root, 'frame.png'), 'png');
  const receipt = JSON.parse(await runGet(root, 'image-outpaint', { src: 'frame.png', out: 'extended', 'aspect-ratio': '16:9', width: '1920', height: '1080' }, { via: 'tokenhub' }));
  assert.equal(receipt.src, 'assets/image/extended.png');
  assert.equal(receipt.of, 'frame.png');
  assert.equal(receipt.model, 'wand-image-outpainting');
  assert.equal(receipt.aspect_ratio, '16:9');
  assert.equal(receipt.width, 1920);
  assert.equal(receipt.height, 1080);
  assert.equal(receipt.taskId, 'outpaint-e2e');
  assert.equal(readFileSync(join(root, 'assets/image/extended.png'), 'utf8'), 'extended png');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/image-outpainting');
  assert.ok(submitted, 'the image outpainting job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { image_url: `data:image/png;base64,${b64('png')}`, aspect_ratio: '16:9', width: 1920, height: 1080 });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/image-outpainting/tasks/outpaint-e2e'));
  await assert.rejects(runGet(root, 'image-outpaint', { src: 'frame.png', out: 'x', 'aspect-ratio': '5:2' }, { via: 'tokenhub' }), /--aspect-ratio.*takes 1:1, 3:2/);
  await assert.rejects(runGet(root, 'image-outpaint', { src: 'frame.png', out: 'x', width: '100' }, { via: 'tokenhub' }), /--width is a whole number from 128 to 4096/);
  await assert.rejects(runGet(root, 'image-outpaint', { src: 'frame.png', out: 'x', width: '4096', height: '2304' }, { via: 'tokenhub' }), /shorter side at most 2048/);
});

test('cutout: TokenHub cuts out a picture with the model chosen (its version) and lands it', async () => {
  const root = project();
  writeFileSync(join(root, 'small.png'), 'png');
  const receipt = JSON.parse(await runGet(root, 'cutout', { src: 'small.png', out: 'subject' }, { via: 'tokenhub', model: 'wand-image-cutout-1.0-flash' }));
  assert.equal(receipt.src, 'assets/image/subject.png');
  assert.equal(receipt.of, 'small.png');
  assert.equal(receipt.model, 'wand-image-cutout-1.0-flash');
  assert.equal(receipt.version, '1.0-flash');
  assert.equal(receipt.taskId, 'cutout-e2e');
  assert.equal(readFileSync(join(root, 'assets/image/subject.png'), 'utf8'), 'cutout png');
  const submitted = calls.find((c) => c.path === '/v1/wand/tool/image-cutout');
  assert.ok(submitted, 'the cutout job was submitted');
  assert.deepEqual(JSON.parse(submitted.body), { image_url: `data:image/png;base64,${b64('png')}`, version: '1.0-flash' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/image-cutout/tasks/cutout-e2e'));
  /* one verb for the job: the tool TokenHub's cut-out once was is no verb now */
  await assert.rejects(runGet(root, 'image-cutout', { src: 'small.png', out: 'x' }, { via: 'tokenhub' }), /there is no image-cutout/);
});

test('image-erase and image-beauty: TokenHub erases from or retouches a picture with its prompt and lands it; --prompt is required', async () => {
  const root = project();
  writeFileSync(join(root, 'photo.png'), 'png');
  const erased = JSON.parse(await runGet(root, 'image-erase', { src: 'photo.png', out: 'clean', prompt: '擦除右下角的水印' }, { via: 'tokenhub' }));
  assert.equal(erased.src, 'assets/image/clean.png');
  assert.equal(erased.of, 'photo.png');
  assert.equal(erased.model, 'wand-image-erase-1.0');
  assert.equal(erased.prompt, '擦除右下角的水印');
  assert.equal(erased.taskId, 'erase-image-e2e');
  assert.equal(readFileSync(join(root, 'assets/image/clean.png'), 'utf8'), 'image erased png');
  const erasedSubmit = calls.find((c) => c.path === '/v1/wand/tool/image-erase-1.0');
  assert.ok(erasedSubmit, 'the image erase job was submitted');
  assert.deepEqual(JSON.parse(erasedSubmit.body), { image_url: `data:image/png;base64,${b64('png')}`, prompt: '擦除右下角的水印' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/image-erase-1.0/tasks/erase-image-e2e'));
  const retouched = JSON.parse(await runGet(root, 'image-beauty', { src: 'photo.png', out: 'pretty', prompt: '皮肤磨平一些，整体提亮' }, { via: 'tokenhub' }));
  assert.equal(retouched.src, 'assets/image/pretty.png');
  assert.equal(retouched.model, 'wand-image-beauty-1.0');
  assert.equal(retouched.prompt, '皮肤磨平一些，整体提亮');
  assert.equal(retouched.taskId, 'beauty-e2e');
  assert.equal(readFileSync(join(root, 'assets/image/pretty.png'), 'utf8'), 'beautified png');
  const beautySubmit = calls.find((c) => c.path === '/v1/wand/tool/image-beauty-1.0');
  assert.ok(beautySubmit, 'the image beauty job was submitted');
  assert.deepEqual(JSON.parse(beautySubmit.body), { image_url: `data:image/png;base64,${b64('png')}`, prompt: '皮肤磨平一些，整体提亮' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/tool/image-beauty-1.0/tasks/beauty-e2e'));
  await assert.rejects(runGet(root, 'image-erase', { src: 'photo.png', out: 'x' }, { via: 'tokenhub' }), /image-erase needs --prompt/);
  await assert.rejects(runGet(root, 'image-beauty', { src: 'photo.png', out: 'x' }, { via: 'tokenhub' }), /image-beauty needs --prompt/);
});

test('video: TokenHub hy-video-v1.5 makes a clip from the prompt with its ratio, or from one picture with a Base64 data URL, waits for the task and lands it', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'hy', prompt: 'a lighthouse at dusk', 'aspect-ratio': '9:16' },
    { yes: true, via: 'tokenhub', model: 'hy-video-v1.5' }));
  assert.equal(receipt.src, 'assets/video/hy.mp4');
  assert.equal(receipt.model, 'hy-video-v1.5');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.dur, 5);
  assert.equal(receipt.resolution, '720p');
  assert.equal(receipt.taskId, 'hy-video-e2e');
  assert.equal(receipt.requestId, 'req-hy-done');
  assert.equal(readFileSync(join(root, 'assets/video/hy.mp4'), 'utf8'), 'mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/hunyuan-video/generation');
  assert.ok(submitted, 'the hy-video-v1.5 submission was made');
  assert.equal(submitted.method, 'POST');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'hy-video-v1.5', prompt: 'a lighthouse at dusk',
    duration: 5, resolution: '720p', aspect_ratio: '9:16' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/hunyuan-video/tasks/hy-video-e2e'));

  /* from one picture: a Base64 data URL; the shape is the picture's, so --aspect-ratio is refused */
  calls.length = 0;
  writeFileSync(join(root, 'first.png'), 'png');
  await assert.rejects(runGet(root, 'video', { out: 'hy-shape', prompt: 'let the light turn', 'first-frame': 'first.png', 'aspect-ratio': '16:9' },
    { yes: true, via: 'tokenhub', model: 'hy-video-v1.5' }), /--aspect-ratio: hy-video-v1\.5 keeps the shape of the first frame/);
  assert.equal(calls.length, 0, 'no request was sent');
  const picture = JSON.parse(await runGet(root, 'video', { out: 'hy-picture', prompt: 'let the light turn',
    'first-frame': 'first.png' }, { yes: true, via: 'tokenhub', model: 'hy-video-v1.5' }));
  assert.equal(picture.src, 'assets/video/hy-picture.mp4');
  assert.equal(picture.dur, 5);
  assert.equal(picture.notes, undefined);
  assert.equal(readFileSync(join(root, 'assets/video/hy-picture.mp4'), 'utf8'), 'mp4');
  const fromPicture = calls.find((c) => c.path === '/v1/wand/hunyuan-video/generation');
  assert.ok(fromPicture, 'the hy-video-v1.5 picture submission was made');
  assert.deepEqual(JSON.parse(fromPicture.body), { model: 'hy-video-v1.5', prompt: 'let the light turn',
    image: `data:image/png;base64,${b64('png')}`, duration: 5, resolution: '720p' });
});

test('video: TokenHub WAND-Vega-Previs submits one text element and settings.aspect_ratio, is asked about by POST, lands the clip and leaves the length out of the approval', async () => {
  const root = project();
  const asked = [];
  await assert.rejects(runGet(root, 'video', { out: 'previs-long', prompt: 'a robot in the rain', 'aspect-ratio': '9:16', duration: '12' },
    { via: 'tokenhub', model: 'wand-vega-previs-1.0-pro', ask: async (spend) => { asked.push(spend); return 'allow'; } }),
  /--duration: WAND-Vega-Previs-1\.0-Pro has no length setting/);
  assert.equal(asked.length, 0, 'an unsupported duration is refused before approval');
  assert.equal(calls.length, 0, 'no request was sent');
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'previs', prompt: '一个机器人在雨夜街头慢慢走向镜头',
    'aspect-ratio': '9:16' },
    { via: 'tokenhub', model: 'wand-vega-previs-1.0-pro', ask: async (spend) => { asked.push(spend); return 'allow'; } }));
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].kind, asked[0].provider, asked[0].model, 'seconds' in asked[0], asked[0].prompt],
    ['video', 'TokenHub', 'WAND-Vega-Previs-1.0-Pro', false, '一个机器人在雨夜街头慢慢走向镜头'], 'no length is asked of a model that takes it in words');
  assert.equal(receipt.src, 'assets/video/previs.mp4');
  assert.equal(receipt.model, 'wand-vega-previs-1.0-pro');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.taskId, 'previs-e2e');
  assert.equal(receipt.requestId, 'req-previs');
  assert.equal(receipt.blenderUrl, 'https://cos.example/scene.blend');
  assert.equal(receipt.briefUrl, 'https://cos.example/brief.md');
  assert.equal(receipt.hasAudio, false);
  assert.equal(receipt.notes, undefined);
  assert.equal(readFileSync(join(root, 'assets/video/previs.mp4'), 'utf8'), 'mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/videos/previs');
  assert.ok(submitted, 'the WAND-Vega-Previs submission was made');
  assert.equal(submitted.method, 'POST');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'wand-vega-previs-1.0-pro',
    contents: [{ type: 'text', text: '一个机器人在雨夜街头慢慢走向镜头' }], settings: { aspect_ratio: '9:16' } });
  const query = calls.find((c) => c.path === '/v1/wand/videos/previs/query');
  assert.ok(query, 'the previs task was queried by POST');
  assert.equal(query.method, 'POST');
  assert.deepEqual(JSON.parse(query.body), { model: 'wand-vega-previs-1.0-pro', task_id: 'previs-e2e' });
});

test('video: TokenHub Kling-Video-v4 sends prompt and settings, approves its default 10 s at 1080p, and refuses a length outside the guide before asking', async () => {
  const root = project();
  const asked = [];
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'kling', prompt: 'a lighthouse at dusk' },
    { via: 'tokenhub', model: 'kling-video-v4', ask: async (spend) => { asked.push(spend); return 'allow'; } }));
  assert.deepEqual([asked[0].seconds, asked[0].resolution, asked[0].prompt], [10, '1080p', 'a lighthouse at dusk']);
  assert.equal(receipt.src, 'assets/video/kling.mp4');
  assert.equal(receipt.taskId, 'kling-e2e');
  assert.equal(receipt.requestId, 'req-kling-done');
  assert.equal(receipt.resolution, '1080p');
  const submitted = calls.find((c) => c.path === '/v1/wand/kling/text-to-video');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'kling-video-v4', prompt: 'a lighthouse at dusk',
    settings: { resolution: '1080p', aspect_ratio: '16:9', duration: 10 } });
  calls.length = 0; asked.length = 0;
  await assert.rejects(runGet(root, 'video', { out: 'bad', prompt: 'p', duration: '31' },
    { via: 'tokenhub', model: 'kling-video-v4', ask: async (spend) => { asked.push(spend); return 'allow'; } }), /--duration: Kling-Video-v4 makes 3 to 30 second clips; 31 is not one/);
  assert.equal(asked.length, 0, 'refused before approval');
  assert.equal(calls.length, 0, 'no request was sent');
});

test('video: TokenHub PixVerse-Video-v7 sends its text-to-video fields and refuses a resolution outside the guide before asking', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'pix', prompt: 'a lighthouse at dusk' }, { yes: true, via: 'tokenhub', model: 'pixverse-video-v7' }));
  assert.equal(receipt.src, 'assets/video/pix.mp4');
  assert.equal(receipt.taskId, 'pix-e2e');
  assert.equal(receipt.requestId, 'req-pix-done');
  const submitted = calls.find((c) => c.path === '/v1/wand/pixverse/text-to-video');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'pixverse-video-v7', prompt: 'a lighthouse at dusk', duration: 5, quality: '720p', aspect_ratio: '9:16' });
  calls.length = 0;
  await assert.rejects(runGet(root, 'video', { out: 'bad', prompt: 'p', resolution: '540p' }, { yes: true, via: 'tokenhub', model: 'pixverse-video-v7' }),
    /--resolution: PixVerse-Video-v7 makes 480p, 720p, 1080p, 2K clips; 540p is not one/);
  assert.equal(calls.length, 0, 'no request was sent');
});

test('video: TokenHub MAGI-Video-v2 takes a custom width:height ratio and refuses lengths outside 4 to 30 s before asking', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'magi', prompt: 'a lighthouse', 'aspect-ratio': '5:4', duration: '4' }, { yes: true, via: 'tokenhub', model: 'magi-video-v2' }));
  assert.equal(receipt.src, 'assets/video/magi.mp4');
  assert.equal(receipt.taskId, 'magi-e2e');
  const submitted = calls.find((c) => c.path === '/v1/wand/magi-video/generation');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'magi-video-v2', parts: [{ type: 'text', text: 'a lighthouse' }], duration: 4, aspectRatio: '5:4', resolution: '1080p' });
  calls.length = 0;
  await assert.rejects(runGet(root, 'video', { out: 'bad', prompt: 'p', duration: '31' }, { yes: true, via: 'tokenhub', model: 'magi-video-v2' }),
    /--duration: MAGI-Video-v2 makes 4 to 30 second clips; 31 is not one/);
  assert.equal(calls.length, 0, 'no request was sent');
});

test('video: TokenHub WAND-Vega-Motion-1.0-Lite accepts a document as --input-reference, which with the own key is refused as a local web-address need not a picture', async () => {
  const root = project();
  writeFileSync(join(root, 'deck.pdf'), 'pdf');
  await assert.rejects(runGet(root, 'video', { out: 'motion', prompt: 'a moon phase animation', 'input-reference': 'deck.pdf' },
    { via: 'tokenhub', model: 'wand-vega-motion-1.0-lite' }), /--input-reference: WAND-Vega-Motion-1\.0-Lite reads pictures, clips and recordings from web addresses/);
  assert.equal(calls.length, 0);
});

test('video: TokenHub WAND-Vega-Motion-1.0-Lite approves its targetSeconds in place of seconds and sends target_seconds only when asked', async () => {
  const root = project();
  const asked = [];
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'motion', prompt: 'a moon phase animation', 'target-seconds': '45' },
    { via: 'tokenhub', model: 'wand-vega-motion-1.0-lite', ask: async (spend) => { asked.push(spend); return 'allow'; } }));
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].provider, asked[0].model, asked[0].targetSeconds, 'seconds' in asked[0], asked[0].resolution],
    ['TokenHub', 'WAND-Vega-Motion-1.0-Lite', 45, false, '1080p']);
  assert.equal(receipt.taskId, 'motion-e2e');
  assert.equal(receipt.targetSeconds, 45);
  assert.equal(receipt.dur, 45);
  const submitted = calls.find((c) => c.path === '/v1/wand/vega-motion');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'wand-vega-motion-1.0-lite', type: 0, mode: 0, prompt: 'a moon phase animation',
    target_seconds: 45, resolution: '1080p', aspect: '16:9' });
  calls.length = 0;
  await runGet(root, 'video', { out: 'motion-auto', prompt: 'a moon phase animation' }, { yes: true, via: 'tokenhub', model: 'wand-vega-motion-1.0-lite' });
  const auto = calls.find((c) => c.path === '/v1/wand/vega-motion');
  assert.equal('target_seconds' in JSON.parse(auto.body), false, 'no target_seconds when not asked');
});

test('video: TokenHub MiniMax-Video-v2.3 approves its default 6 s, and Vidu-Video-q3.0-turbo and Vega RTC send their own fields', async () => {
  const root = project();
  const asked = [];
  const mm = JSON.parse(await runGet(root, 'video', { out: 'mm', prompt: 'a lighthouse' },
    { via: 'tokenhub', model: 'minimax-video-v2.3', ask: async (spend) => { asked.push(spend); return 'allow'; } }));
  assert.equal(asked[0].seconds, 6);
  assert.equal(mm.dur, 6);
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === '/v1/wand/minimax-video/generation').body),
    { model: 'minimax-video-v2.3', prompt: 'a lighthouse', duration: 6, resolution: '768P' });
  calls.length = 0;
  await assert.rejects(runGet(root, 'video', { out: 'mm-bad', prompt: 'p', duration: '5' }, { yes: true, via: 'tokenhub', model: 'minimax-video-v2.3' }),
    /--duration: MiniMax-Video-v2.3 makes 6, 10 second clips|--duration: MiniMax-Video-v2.3 makes 6 or 10 second clips/);
  assert.equal(calls.length, 0, 'no request was sent');
  const vidu = JSON.parse(await runGet(root, 'video', { out: 'vidu', prompt: 'a lighthouse' }, { yes: true, via: 'tokenhub', model: 'vidu-video-q3-turbo' }));
  assert.equal(vidu.taskId, 'vidu-e2e');
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === '/v1/wand/vidu/text-to-video').body),
    { model: 'vidu-video-q3-turbo', prompt: 'a lighthouse', duration: 5, aspect_ratio: '16:9' });
  calls.length = 0;
  const rtc = JSON.parse(await runGet(root, 'video', { out: 'rtc', prompt: 'a lighthouse' }, { yes: true, via: 'tokenhub', model: 'wand-vega-video-1.0-rtc' }));
  assert.equal(rtc.taskId, 'rtc-e2e');
  assert.equal(rtc.requestId, 'req-rtc-done');
  assert.deepEqual(JSON.parse(calls.find((c) => c.path === '/v1/wand/vega-videos-rtc/generation/async').body),
    { model: 'wand-vega-video-1.0-rtc', content: [{ type: 'text', text: 'a lighthouse' }], duration: 5, resolution: '720P', ratio: '16:9' });
});

test('video: TokenHub MiniMax-Video-H3 sends the prompt, resolution, duration and ratio, waits for the task and lands the clip', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'video', { out: 'h3', prompt: 'a lighthouse at dusk',
    duration: '6', resolution: '2K', 'aspect-ratio': '9:16' },
    { yes: true, via: 'tokenhub', model: 'minimax-video-h3' }));
  assert.equal(receipt.src, 'assets/video/h3.mp4');
  assert.equal(receipt.model, 'minimax-video-h3');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.dur, 6);
  assert.equal(receipt.resolution, '2K');
  assert.equal(readFileSync(join(root, 'assets/video/h3.mp4'), 'utf8'), 'mp4');
  const submitted = calls.find((c) => c.path === '/v1/wand/minimax-video-v2/generation');
  assert.ok(submitted, 'the MiniMax-Video-H3 submission was made');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'minimax-video-h3',
    content: [{ type: 'text', text: 'a lighthouse at dusk' }], resolution: '2K', duration: 6, ratio: '9:16' });
  assert.ok(calls.some((c) => c.path === '/v1/wand/minimax-video-v2/tasks/h3-e2e'));
});

test('music: TokenHub MiniMax-Music-v3.0 sends the prompt for auto-written lyrics, fetches the track and lands it', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'music', { out: 'bed', prompt: 'calm piano at dusk' },
    { via: 'tokenhub', model: 'minimax-music-v3.0' }));
  assert.equal(receipt.src, 'assets/audio/music/bed.mp3');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.model, 'minimax-music-v3.0');
  assert.equal(receipt.dur, 25.364);
  assert.equal(receipt.traceId, 'trace-music-e2e');
  assert.equal(readFileSync(join(root, 'assets/audio/music/bed.mp3')).length, 16000);
  const submitted = calls.find((c) => c.path === '/v1/wand/minimax-music/generation');
  assert.ok(submitted, 'the MiniMax-Music-v3.0 submission was made');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'minimax-music-v3.0', prompt: 'calm piano at dusk',
    lyrics_optimizer: true, output_format: 'url', audio_setting: { format: 'mp3' } });
});

test('music: TokenHub takes the song\'s own words, a track with no voice, the sample rate, the bitrate and an AI mark; a service without them is refused the words', async () => {
  const root = project();
  const submitted = () => JSON.parse(calls.filter((c) => c.path === '/v1/wand/minimax-music/generation').at(-1).body);
  const receipt = JSON.parse(await runGet(root, 'music', { out: 'song', prompt: '独立民谣, 忧郁', lyrics: '[Verse]\\n街灯微亮晚风轻抚\\n[Chorus]\\n推开木门香气弥漫' },
    { via: 'tokenhub', model: 'minimax-music-v2.6' }));
  assert.equal(receipt.src, 'assets/audio/music/song.mp3');
  assert.equal(receipt.model, 'minimax-music-v2.6');
  assert.deepEqual(submitted(), { model: 'minimax-music-v2.6', prompt: '独立民谣, 忧郁', lyrics: '[Verse]\n街灯微亮晚风轻抚\n[Chorus]\n推开木门香气弥漫',
    output_format: 'url', audio_setting: { format: 'mp3' } });
  await runGet(root, 'music', { out: 'piano', prompt: '舒缓的钢琴曲', instrumental: true, 'sample-rate': '44100', bitrate: '256000', watermark: true },
    { via: 'tokenhub', model: 'minimax-music-v3.0' });
  assert.deepEqual(submitted(), { model: 'minimax-music-v3.0', prompt: '舒缓的钢琴曲', is_instrumental: true, output_format: 'url',
    audio_setting: { format: 'mp3', sample_rate: 44100, bitrate: 256000 }, aigc_watermark: true });
  await runGet(root, 'music', { out: 'loop', prompt: 'lofi beat', 'sample-rate': '32000' }, { via: 'tokenhub' });
  assert.deepEqual(submitted().audio_setting, { format: 'mp3', sample_rate: 32000 });
  assert.equal('aigc_watermark' in submitted(), false);

  /* what the guide does not take is refused before anything is sent */
  const before = calls.length;
  await assert.rejects(runGet(root, 'music', { out: 'both', prompt: 'pop', lyrics: 'words', instrumental: true }, { via: 'tokenhub' }), /takes no --lyrics/);
  await assert.rejects(runGet(root, 'music', { out: 'long', prompt: 'pop', lyrics: 'x'.repeat(3501) }, { via: 'tokenhub' }), /takes lyrics of at most 3500 characters/);
  await assert.rejects(runGet(root, 'music', { out: 'rate', prompt: 'pop', 'sample-rate': '44100.5' }, { via: 'tokenhub' }), /--sample-rate is a whole number from 1 to 1000000/);
  /* a service that makes music from the prompt alone never sets the person's words aside unsaid */
  await assert.rejects(runGet(root, 'music', { out: 'other', prompt: 'pop', lyrics: 'words' }, { via: 'elevenlabs' }), /ElevenLabs takes no --lyrics for music/);
  await assert.rejects(runGet(root, 'music', { out: 'other', prompt: 'pop', instrumental: true }, { via: 'elevenlabs' }), /ElevenLabs takes no --instrumental for music/);
  await runGet(root, 'music', { out: 'unmarked', prompt: 'pop', watermark: true, 'sample-rate': '44100' }, { via: 'elevenlabs' });
  assert.ok(calls.slice(before).some((c) => c.path !== '/v1/wand/minimax-music/generation'), 'the sound and the mark are dropped for a service without them, and its track is made');
});

test('music: TokenHub Mureka-Music goes to the address of how the song is made: its own words (with the voice asked), the prompt alone (with kinds of music), or no voice; v9.5 is asked its length', async () => {
  const root = project();
  const sent = () => calls.filter((c) => /^\/v1\/wand\/mureka-music\//.test(c.path)).at(-1);
  const receipt = JSON.parse(await runGet(root, 'music', { out: 'city', prompt: 'pop, emotional', lyrics: '[Verse]\\nWalking through the city lights', singer: 'female' },
    { via: 'tokenhub', model: 'mureka-music-v9' }));
  assert.equal(receipt.model, 'mureka-music-v9');
  assert.equal(receipt.src, 'assets/audio/music/city.mp3');
  assert.equal(receipt.dur, 162.63);
  assert.equal(receipt.traceId, 'trace-mureka-e2e');
  assert.equal(readFileSync(join(root, 'assets/audio/music/city.mp3')).length, 16000);
  assert.equal(sent().path, '/v1/wand/mureka-music/generation');
  assert.deepEqual(JSON.parse(sent().body), { model: 'mureka-music-v9', n: 1, lyrics: '[Verse]\nWalking through the city lights', prompt: 'pop, emotional', gender: 'female' });
  await runGet(root, 'music', { out: 'hit', prompt: 'a bright summer love song', style: 'pop', sec: '45' }, { via: 'tokenhub', model: 'mureka-music-v9.5' });
  assert.equal(sent().path, '/v1/wand/mureka-music/easy-generation');
  assert.deepEqual(JSON.parse(sent().body), { model: 'mureka-music-v9.5', n: 1, prompt: 'a bright summer love song', styles: ['pop'], duration: 45 });
  await runGet(root, 'music', { out: 'study', prompt: 'lo-fi, cozy', instrumental: true }, { via: 'tokenhub', model: 'mureka-music-v9' });
  assert.equal(sent().path, '/v1/wand/mureka-music/instrumental-generation');
  assert.deepEqual(JSON.parse(sent().body), { model: 'mureka-music-v9', n: 1, prompt: 'lo-fi, cozy' });

  /* what the guide does not take is refused before anything is sent */
  const before = calls.length;
  await assert.rejects(runGet(root, 'music', { out: 'kind', prompt: 'pop', style: 'disco' }, { via: 'tokenhub', model: 'mureka-music-v9' }), /--style: Mureka-Music-v9 takes these kinds of music: pop, rock/);
  await assert.rejects(runGet(root, 'music', { out: 'voice', prompt: 'pop', singer: 'soprano' }, { via: 'tokenhub' }), /--singer is one of female, male/);
  await assert.rejects(runGet(root, 'music', { out: 'long', prompt: 'pop', lyrics: 'x'.repeat(5001) }, { via: 'tokenhub', model: 'mureka-music-v9' }), /takes lyrics of at most 5000 characters/);
  /* the voice and the kinds of music are hints a service without them goes without, its track made */
  await runGet(root, 'music', { out: 'novoice', prompt: 'pop', singer: 'male', style: 'jazz' }, { via: 'elevenlabs' });
  assert.equal(calls.slice(before).filter((c) => /mureka-music/.test(c.path)).length, 0, 'nothing was sent to Mureka');
});

test('sfx: TokenHub custom-model-ll-se-v2 turns the description and length into an effect, fetches and lands it', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'sfx', { out: 'rain', prompt: 'heavy rain on a metal roof', sec: '8' },
    { via: 'tokenhub', model: 'custom-model-ll-se-v2' }));
  assert.equal(receipt.src, 'assets/audio/sfx/rain.mp3');
  assert.equal(receipt.provider, 'tokenhub');
  assert.equal(receipt.model, 'custom-model-ll-se-v2');
  assert.equal(receipt.dur, 5.041);
  assert.equal(receipt.taskId, 'sound-e2e');
  assert.equal(receipt.requestId, 'req-sfx-e2e');
  assert.equal(readFileSync(join(root, 'assets/audio/sfx/rain.mp3')).length, 16000);
  const submitted = calls.find((c) => c.path === '/v1/wand/ll-music/generation');
  assert.ok(submitted, 'the custom-model-ll sound effect submission was made');
  assert.equal(submitted.method, 'POST');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'custom-model-ll-se-v2', text: 'heavy rain on a metal roof',
    duration_seconds: 8, output_format: 'mp3_44100_128' });
});

test('tts: TokenHub MiniMax-Speech-2.8-HD speaks the line, lands the MP3 with its timed words as WebVTT beside it', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'tts', { out: 'line', text: SAID, voice: 'minimax_55e81114-ce7e-4ca1' },
    { via: 'tokenhub', model: 'minimax-speech-2.8-hd' }));
  const { madeWith, ...rest } = receipt;
  assert.match(madeWith, /^Made by TokenHub with MiniMax-Speech-2\.8-HD, .*not the person's choice/);
  assert.deepEqual(rest, { src: 'assets/audio/vo/line.mp3', dur: 2.8, voiceId: 'minimax_55e81114-ce7e-4ca1', transcript: 'assets/audio/vo/line.vtt' });
  assert.equal(readFileSync(join(root, 'assets/audio/vo/line.mp3')).length, mp3(2.8).length);
  assert.match(readFileSync(join(root, 'assets/audio/vo/line.vtt'), 'utf8'), /00:00:01\.800 --> 00:00:02\.800\nHow <00:00:02\.050>are <00:00:02\.250>you\?/);
  const transcript = await readTranscript(root, 'assets/audio/vo/line.mp3');
  assert.deepEqual(transcript.lines.map((l) => l.text), ['Hello there.', 'How are you?']);
  const submitted = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_tts');
  assert.ok(submitted, 'the MiniMax-Speech-2.8-HD submission was made');
  assert.equal(submitted.method, 'POST');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body), { model: 'minimax-speech-2.8-hd', text: SAID,
    voice_setting: { voice_id: 'minimax_55e81114-ce7e-4ca1' }, audio_setting: { format: 'mp3', bitrate: 128000 },
    subtitle_enable: true, subtitle_type: 'word', output_format: 'url' });
});

test('tts: TokenHub clones a recording with MiniMax voice clone first, then speaks the line in the returned voice id', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  const sample = wav(new Uint8Array([1, 2, 3, 4, 5, 6]));
  writeFileSync(join(root, 'assets/upload/me.wav'), sample);
  const receipt = JSON.parse(await runGet(root, 'tts', { out: 'cloned', text: SAID, 'voice-sample': 'assets/upload/me.wav' },
    { via: 'tokenhub', model: 'minimax-speech-2.8-hd' }));
  const { madeWith, ...rest } = receipt;
  assert.match(madeWith, /^Made by TokenHub with MiniMax-Speech-2\.8-HD, .*not the person's choice/);
  assert.deepEqual(rest, { src: 'assets/audio/vo/cloned.mp3', dur: 2.8, voiceId: 'minimax_cloned-e2e-0001', transcript: 'assets/audio/vo/cloned.vtt' });
  const cloned = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_clone');
  assert.ok(cloned, 'the MiniMax voice clone request was made');
  assert.equal(cloned.method, 'POST');
  assert.equal(cloned.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(cloned.body), { model: 'minimax-voice-clone', audio_data: Buffer.from(sample).toString('base64'), tts_model: 'minimax-speech-2.8-hd' });
  const submitted = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_tts');
  assert.ok(submitted, 'the MiniMax-Speech-2.8-HD submission was made');
  assert.deepEqual(JSON.parse(submitted.body).voice_setting, { voice_id: 'minimax_cloned-e2e-0001' });
  assert.ok(calls.indexOf(cloned) < calls.indexOf(submitted), 'the recording was cloned before the line was spoken');
});

test('clone: TokenHub clones a recording into a voice of its own with a spoken preview line, lands the preview and keeps the voice in My voices as my:<uid>', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  const sample = wav(new Uint8Array([1, 2, 3, 4, 5, 6]));
  writeFileSync(join(root, 'assets/upload/me.wav'), sample);
  const receipt = JSON.parse(await runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'narrator', text: 'Hello from my own voice.', name: '我的旁白', language: 'zh' }, { via: 'tokenhub' }));
  const rest = receipt;
  const voice = voiceAssets().find((v) => v.uid === rest.voiceUid);
  assert.ok(voice, 'the cloned voice is kept in My voices');
  assert.equal(rest.voice, `my:${voice.uid}`);
  assert.equal(rest.name, '我的旁白');
  assert.equal(rest.text, 'Hello from my own voice.');
  assert.equal(rest.voice_id, 'minimax_cloned-e2e-0001');
  assert.equal(rest.demo_audio, 'assets/audio/clone/narrator.mp3');
  assert.equal(rest.dur, 1.2);
  assert.equal(rest.input_sensitive, false);
  assert.deepEqual(rest.extra_info, { audio_length: 1200, audio_sample_rate: 32000, audio_size: 24000, bitrate: 80000, word_count: 5, usage_characters: 12 });
  assert.deepEqual(rest.usage, { total_token: 321 });
  assert.deepEqual(rest.base_resp, { status_code: 0, status_msg: 'success' });
  assert.equal(rest.trace_id, 'trace-clone-e2e');
  assert.equal(rest.request_id, 'req-clone-e2e');
  assert.deepEqual(readFileSync(join(root, 'assets/audio/clone/narrator.mp3')), mp3(1.2), 'the preview audio is the recording the service made');
  assert.equal(voice.provider, 'tokenhub');
  assert.equal(voice.voiceId, 'minimax_cloned-e2e-0001');
  assert.equal(voice.name, '我的旁白');
  assert.equal(voice.language, 'zh');
  assert.equal(voice.status, 'ready');
  assert.equal(voice.preview, 'preview.mp3');
  assert.deepEqual(voice.models, ['minimax-speech-2.8-hd'], 'the one speech model the voice was cloned with');
  assert.equal(voice.connection, voiceConnection('tokenhub', 'tokenhub-test-0123456789'));
  assert.deepEqual(readFileSync(join(voiceFolder(voice.uid), 'preview.mp3')), mp3(1.2));
  assert.deepEqual(voice.clone.request, { model: 'minimax-voice-clone', tts_model: 'minimax-speech-2.8-hd', text: 'Hello from my own voice.', output_format: 'url', src: 'assets/upload/me.wav' });
  assert.equal(voice.clone.response.voice_id, 'minimax_cloned-e2e-0001');
  assert.equal(voice.clone.response.demo_audio, 'assets/audio/clone/narrator.mp3');
  assert.deepEqual(voice.clone.response.usage, { total_token: 321 });
  assert.deepEqual(voice.clone.response.base_resp, { status_code: 0, status_msg: 'success' });
  assert.equal(voice.clone.response.provider, undefined);
  assert.equal(voice.clone.response.model, undefined);
  const cloned = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_clone');
  assert.ok(cloned, 'the MiniMax voice clone request was made');
  assert.equal(cloned.method, 'POST');
  assert.equal(cloned.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(cloned.body), { model: 'minimax-voice-clone', audio_data: Buffer.from(sample).toString('base64'), tts_model: 'minimax-speech-2.8-hd', text: 'Hello from my own voice.', output_format: 'url' });

  /* the voice speaks a voice-over with the service that made it, by the id the service gave it: no second clone */
  calls.length = 0;
  const spoken = JSON.parse(await runGet(root, 'tts', { out: 'line', text: SAID, voice: rest.voice }));
  assert.equal(spoken.src, 'assets/audio/vo/line.mp3');
  assert.equal(spoken.voiceId, 'minimax_cloned-e2e-0001');
  assert.equal(spoken.dur, 2.8);
  assert.ok(!calls.some((c) => c.path === '/v1/wand/minimax-tts/sync_clone'), 'the voice was not cloned again');
  const submitted = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_tts');
  assert.ok(submitted, 'the voice-over was spoken by TokenHub');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(submitted.body).voice_setting, { voice_id: 'minimax_cloned-e2e-0001' });

  /* listed in My voices as available here, with what was asked and answered kept */
  const listed = await (await fetch(`${studio.origin}/api/voices`, { headers: { 'x-studio-key': studio.key } })).json();
  const shown = listed.voices.find((v) => v.uid === voice.uid);
  assert.equal(shown.id, rest.voice);
  assert.equal(shown.available, true);
  assert.equal(shown.mine, true);
  assert.equal(shown.previewUrl, `/api/voices/${voice.uid}/audio`);
  assert.equal(shown.clone.request.text, 'Hello from my own voice.');
  assert.equal(shown.clone.response.voice_id, 'minimax_cloned-e2e-0001');
  const preview = await fetch(`${studio.origin}/api/voices/${voice.uid}/audio`, { headers: { 'x-studio-key': studio.key } });
  assert.equal(preview.status, 200);
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), mp3(1.2));

  await removeVoice(voice.uid);
});

test('design: TokenHub designs a voice from words alone with a preview line, lands the preview and keeps the voice in My voices as my:<uid>', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'design', { prompt: 'A warm young female voice, gentle and clear', out: 'warm', text: 'Hello from a designed voice.', name: '温柔女声', language: 'zh' }, { via: 'tokenhub' }));
  const rest = receipt;
  const voice = voiceAssets().find((v) => v.uid === rest.voiceUid);
  assert.ok(voice, 'the designed voice is kept in My voices');
  assert.equal(rest.voice, `my:${voice.uid}`);
  assert.equal(rest.name, '温柔女声');
  assert.equal(rest.text, 'Hello from a designed voice.');
  assert.equal(rest.voice_id, 'minimax_designed-e2e-0001');
  assert.equal(rest.trial_audio, 'assets/audio/design/warm.mp3');
  assert.equal(rest.dur, 1.5);
  assert.equal(rest.input_sensitive, false);
  assert.equal(rest.trace_id, 'trace-design-e2e');
  assert.equal(rest.request_id, 'req-design-e2e');
  assert.deepEqual(readFileSync(join(root, 'assets/audio/design/warm.mp3')), mp3(1.5), 'the preview audio is the recording the service made');
  assert.equal(voice.kind, 'design');
  assert.equal(voice.provider, 'tokenhub');
  assert.equal(voice.voiceId, 'minimax_designed-e2e-0001');
  assert.equal(voice.name, '温柔女声');
  assert.equal(voice.language, 'zh');
  assert.equal(voice.status, 'ready');
  assert.equal(voice.preview, 'preview.mp3');
  assert.deepEqual(voice.models, ['minimax-speech-2.8-hd'], 'a designed voice is spoken by the voice-over model it was made with, not the design model');
  assert.equal(voice.engine, 'minimax');
  assert.equal(voice.connection, voiceConnection('tokenhub', 'tokenhub-test-0123456789'));
  assert.deepEqual(readFileSync(join(voiceFolder(voice.uid), 'preview.mp3')), mp3(1.5));
  assert.deepEqual(voice.clone.request, { model: 'minimax-voice-design', prompt: 'A warm young female voice, gentle and clear', preview_text: 'Hello from a designed voice.', output_format: 'url' });
  assert.equal(voice.clone.response.voice_id, 'minimax_designed-e2e-0001');
  assert.equal(voice.clone.response.trial_audio, 'assets/audio/design/warm.mp3');
  assert.equal(voice.clone.response.provider, undefined);
  assert.equal(voice.clone.response.model, undefined);
  const designed = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_design');
  assert.ok(designed, 'the MiniMax voice design request was made');
  assert.equal(designed.method, 'POST');
  assert.equal(designed.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(designed.body), { model: 'minimax-voice-design', prompt: 'A warm young female voice, gentle and clear', preview_text: 'Hello from a designed voice.', output_format: 'url' });
  assert.ok(!calls.some((c) => c.path === '/v1/wand/minimax-tts/sync_clone'), 'no recording was sent');
  /* no recording was needed: nothing was uploaded */
  assert.ok(!calls.some((c) => c.path.startsWith('/files/upload')), 'no upload was made');

  /* the designed voice speaks a voice-over with the service that made it, by the id the service gave it */
  calls.length = 0;
  const spoken = JSON.parse(await runGet(root, 'tts', { out: 'line', text: SAID, voice: rest.voice }));
  assert.equal(spoken.src, 'assets/audio/vo/line.mp3');
  assert.equal(spoken.voiceId, 'minimax_designed-e2e-0001');
  const submitted = calls.find((c) => c.path === '/v1/wand/minimax-tts/sync_tts');
  assert.ok(submitted, 'the voice-over was spoken by TokenHub');
  assert.deepEqual(JSON.parse(submitted.body).voice_setting, { voice_id: 'minimax_designed-e2e-0001' });

  /* listed in My voices as available here, with what was asked and answered kept */
  const listed = await (await fetch(`${studio.origin}/api/voices`, { headers: { 'x-studio-key': studio.key } })).json();
  const shown = listed.voices.find((v) => v.uid === voice.uid);
  assert.equal(shown.id, rest.voice);
  assert.equal(shown.available, true);
  assert.equal(shown.kind, 'design');
  assert.equal(shown.previewUrl, `/api/voices/${voice.uid}/audio`);
  assert.equal(shown.clone.request.prompt, 'A warm young female voice, gentle and clear');

  await removeVoice(voice.uid);
});

test('design: the description, the preview line of at most 500 characters and --out are checked before any request is sent', async () => {
  const root = project();
  calls.length = 0;
  await assert.rejects(runGet(root, 'design', { out: 'x', text: 'Hi' }, { via: 'tokenhub' }), /design needs --prompt/);
  await assert.rejects(runGet(root, 'design', { out: 'x', prompt: 'A warm voice' }, { via: 'tokenhub' }), /design needs --text/);
  await assert.rejects(runGet(root, 'design', { prompt: 'A warm voice', text: 'Hi' }, { via: 'tokenhub' }), /design needs --out/);
  await assert.rejects(runGet(root, 'design', { out: 'long', prompt: 'A warm voice', text: 'x'.repeat(501) }, { via: 'tokenhub' }), /at most 500 characters/);
  assert.equal(calls.length, 0, 'nothing was submitted');
});

test('clone: the voice belongs to the key that made it; another key, or no key, cannot speak it or list it as available', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  writeFileSync(join(root, 'assets/upload/me.wav'), wav(new Uint8Array([1, 2, 3, 4, 5, 6])));
  const { voice } = JSON.parse(await runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'kept', text: 'Kept for a while.' }, { via: 'tokenhub' }));
  const uid = voice.slice(3);
  try {
    await changeSettings((s) => { s.keys.tokenhub = 'tokenhub-other-9876543210'; });
    await assert.rejects(runGet(root, 'tts', { out: 'line', text: SAID, voice }), /cloned with another TokenHub key/);
    const other = await readSettings();
    assert.equal(other.keys.tokenhub, 'tokenhub-other-9876543210');
    const listed = await (await fetch(`${studio.origin}/api/voices`, { headers: { 'x-studio-key': studio.key } })).json();
    assert.equal(listed.voices.find((v) => v.uid === uid)?.available, false, 'not available with another key');
    await changeSettings((s) => { delete s.keys.tokenhub; });
    await assert.rejects(runGet(root, 'tts', { out: 'line', text: SAID, voice }), /Connect TokenHub in Settings → Services with the key that made this voice/);
  } finally { await removeVoice(uid); }
});

test('clone: a recording the service will not clone (no balance, sensitive, refused) lands nothing and keeps no voice; the line is required', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  writeFileSync(join(root, 'assets/upload/me.wav'), wav(new Uint8Array([1, 2, 3, 4, 5, 6])));
  const before = voiceAssets().length;
  await assert.rejects(runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'x' }, { via: 'tokenhub' }), (e) => e.code === 2 && /clone needs --text/.test(e.message));
  await assert.rejects(runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'x', text: '   ' }, { via: 'tokenhub' }), /--text needs a value/);
  assert.equal(calls.length, 0);
  refuse = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' }, request_id: 'req-clone-poor' }];
  await assert.rejects(runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'x', text: 'Hi.' }, { via: 'tokenhub' }), (e) => e.reason === 'balance' && /doesn't have enough balance/.test(e.message));
  refuse = () => [200, { voice_id: 'minimax_cloned-e2e-0001', input_sensitive: true, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-clone-sensitive' }];
  await assert.rejects(runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'x', text: 'Hi.' }, { via: 'tokenhub' }), (e) => e.rejected && /flagged as sensitive/.test(e.message) && /req-clone-sensitive/.test(e.message));
  refuse = () => [200, { base_resp: { status_code: 2013, status_msg: 'invalid audio' }, request_id: 'req-clone-bad' }];
  await assert.rejects(runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'x', text: 'Hi.' }, { via: 'tokenhub' }), (e) => e.rejected && /could not clone the voice: invalid audio/.test(e.message) && /req-clone-bad/.test(e.message));
  assert.equal(voiceAssets().length, before, 'no voice was kept');
  assert.ok(!existsSync(join(root, 'assets/audio/clone')), 'no preview landed');
});

test('clone: a voice made whose preview cannot be fetched is still kept in My voices, and the run says it may be charged, not to make it again', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  writeFileSync(join(root, 'assets/upload/me.wav'), wav(new Uint8Array([1, 2, 3, 4, 5, 6])));
  const before = new Set(voiceAssets().map((v) => v.uid));
  refuse = (call) => call.path === '/files/clone-preview.mp3' ? [404, { message: 'gone' }] : answer(call);
  let uid = '';
  await assert.rejects(runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'lost', text: 'Hi.', name: 'Lost preview' }, { via: 'tokenhub' }), (e) => {
    assert.match(e.message, /TokenHub cloned the voice \(voice_id minimax_cloned-e2e-0001, trace-clone-e2e, req-clone-e2e\), but its preview audio could not be fetched/);
    const kept = /kept in My voices as my:([\w-]+), without its preview/.exec(e.message);
    assert.ok(kept, e.message);
    uid = kept[1];
    assert.match(e.message, /may have been charged\. Do not make it again without the person's approval\./);
    return true;
  });
  try {
    const voice = voiceAssets().find((v) => v.uid === uid);
    assert.ok(voice && !before.has(uid), 'the voice was kept');
    assert.equal(voice.voiceId, 'minimax_cloned-e2e-0001');
    assert.equal(voice.name, 'Lost preview');
    assert.equal(voice.status, 'ready');
    assert.ok(!voice.preview, 'kept without a preview');
    assert.equal(voice.clone.response.request_id, 'req-clone-e2e');
    assert.ok(!existsSync(join(root, 'assets/audio/clone/lost.mp3')), 'no preview landed');
  } finally { if (uid) await removeVoice(uid); }
});

test('sts: a voice TokenHub cloned is changed into by its voice id with the key that made it, not by a recording it never kept', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  writeFileSync(join(root, 'assets/upload/me.wav'), wav(new Uint8Array([1, 2, 3, 4, 5, 6])));
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1:sample_rate=16000', '-ac', '1', join(root, 'assets/upload/take.wav')]);
  const { voice } = JSON.parse(await runGet(root, 'clone', { src: 'assets/upload/me.wav', out: 'mine', text: 'Mine.' }, { via: 'tokenhub' }));
  const uid = voice.slice(3);
  try {
    calls.length = 0;
    /* routed to TokenHub, the voice's service (whose voice changing needs a public address on the person's own key) */
    await assert.rejects(runGet(root, 'sts', { out: 'changed', src: 'assets/upload/take.wav', voice }), /TokenHub's WAND-Dubbing-STS-V1 reads the recording from a public web address/);
    assert.ok(!calls.some((c) => c.path === '/v1/wand/minimax-tts/sync_clone'), 'not cloned again');
    await assert.rejects(runGet(root, 'sts', { out: 'changed', src: 'assets/upload/take.wav', voice }, { via: 'elevenlabs' }), /must use the service connection it belongs to/);
    await changeSettings((s) => { s.keys.tokenhub = 'tokenhub-other-9876543210'; });
    await assert.rejects(runGet(root, 'sts', { out: 'changed', src: 'assets/upload/take.wav', voice }), /cloned with another TokenHub key/);
  } finally {
    await changeSettings((s) => { s.keys.tokenhub = 'tokenhub-test-0123456789'; });
    await removeVoice(uid);
  }
});

test('voice: TokenHub MiniMax voice query lists the account\'s voices in the shared fields, with its filters and voice slots', async () => {
  const root = project();
  const receipt = JSON.parse(await runGet(root, 'voice', { 'voice-type': 'clone', language: 'zh-CN', gender: 'm',
    labels: ['personal'], scenes: ['voice-over'], prompt: 'own' }, { via: 'tokenhub' }));
  assert.equal(receipt.provider, 'tokenhub');
  assert.deepEqual(receipt.voices, [
    { voiceId: 'minimax_cloned-e2e-0001', name: 'My Clone', language: 'zh', gender: 'm', description: 'My own recording' },
  ]);
  assert.deepEqual(receipt.notes, ['TokenHub voice slots: 2 used of 10, 8 remaining.']);
  const asked = calls.find((c) => c.path === '/v1/wand/minimax-tts/resource/voice_query');
  assert.ok(asked, 'the MiniMax voice query was made');
  assert.equal(asked.method, 'POST');
  assert.equal(asked.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(asked.body), { voice_type: 'clone', gender: 'male', languages: ['zh'], labels: ['personal'], scenes: ['voice-over'] });

  const matched = JSON.parse(await runGet(root, 'voice', { prompt: 'narration' }, { via: 'tokenhub' }));
  assert.deepEqual(matched.voices, [
    { voiceId: 'Chinese (Mandarin)_Warm_Girl', name: '暖阳阿暖', language: 'zh, en', gender: 'f', description: '温暖亲切的年轻女声' },
  ]);
  const missed = JSON.parse(await runGet(root, 'voice', { prompt: 'pirate' }, { via: 'tokenhub' }));
  assert.equal(missed.voices.length, 2, 'all the voices are shown when none matched');
  assert.ok(missed.notes.some((n) => /no voice matched "pirate"; these are others/.test(n)));
});

test('voice: TokenHub --for sts lists the WAND-Dubbing-STS-V1 voices the voice-change job takes, filtered here, for the provider chosen for voice changing', async () => {
  const root = project();
  calls.length = 0;
  const receipt = JSON.parse(await runGet(root, 'voice', { for: 'sts', language: 'zh', prompt: 'narrator' }, { via: 'tokenhub' }));
  assert.equal(receipt.provider, 'tokenhub');
  assert.deepEqual(receipt.voices, [
    { voiceId: 's1_leo', name: 'Leo - Deep Narrator', language: 'zh', gender: 'm', description: '低沉男声。', age: 'young',
      audioUrl: null, tags: ['解说', '音色转换'] },
  ]);
  assert.equal(receipt.notes, undefined);
  const asked = calls.find((c) => c.path === '/v1/wand/dubbing/resource/voice_query');
  assert.ok(asked, 'the dubbing voice query was made');
  assert.equal(asked.method, 'POST');
  assert.equal(asked.headers.authorization, 'Bearer tokenhub-test-0123456789');
  assert.deepEqual(JSON.parse(asked.body), {}, 'the endpoint takes no filters: the filters are applied here');
  assert.ok(!calls.some((c) => c.path === '/v1/wand/minimax-tts/resource/voice_query'), 'not the voice-over query');

  /* no --via: the person's provider for voice changing (TokenHub here) lists its own voices */
  await changeSettings((s) => { s.use.sts = 'tokenhub'; });
  calls.length = 0;
  const chosen = JSON.parse(await runGet(root, 'voice', { for: 'sts' }));
  assert.deepEqual(chosen.voices.map((v) => v.voiceId), ['s1_bella', 's1_leo']);
  assert.ok(calls.some((c) => c.path === '/v1/wand/dubbing/resource/voice_query'));
});

test('asr: TokenHub WAND-ASR-V1 posts the speech inline as MP3, lands its transcript beside the recording and is not made twice', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  const wav = join(root, 'assets/upload/talk.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1:sample_rate=48000', '-ac', '2', wav]);
  const receipt = JSON.parse(await runGet(root, 'asr', { src: 'assets/upload/talk.wav' }, { via: 'tokenhub', model: 'wand-asr-v1' }));
  const { madeWith, ...rest } = receipt;
  assert.match(madeWith, /^Made by TokenHub with WAND-ASR-V1, .*not the person's choice/);
  assert.deepEqual(rest, { src: 'assets/upload/talk.wav', dur: 1.23, text: 'One two.', transcript: 'assets/upload/talk.vtt' });
  assert.match(readFileSync(join(root, 'assets/upload/talk.vtt'), 'utf8'), /^WEBVTT\n\n00:00:00\.100 --> 00:00:01\.230\nOne <00:00:00\.500>two\./);
  const submitted = calls.find((c) => c.path === '/v1/wand/asrproxy/sync_transcribe');
  assert.ok(submitted, 'the WAND-ASR-V1 submission was made');
  assert.equal(submitted.method, 'POST');
  assert.equal(submitted.headers.authorization, 'Bearer tokenhub-test-0123456789');
  const body = JSON.parse(submitted.body.toString('utf8'));
  assert.deepEqual(Object.keys(body).sort(), ['data', 'model', 'voice_encode_format']);
  assert.equal(body.model, 'wand-asr-v1');
  assert.equal(body.voice_encode_format, 'mp3');
  const proxy = Buffer.from(body.data, 'base64');
  const at = proxy.toString('ascii', 0, 3) === 'ID3' ? 10 + ((proxy[6] << 21) | (proxy[7] << 14) | (proxy[8] << 7) | proxy[9]) : 0;
  assert.equal(proxy[at + 1] & 0xfe, 0xf2, 'MPEG-2 layer III');
  assert.equal((proxy[at + 2] >> 2) & 3, 2, '16 kHz');
  assert.equal(proxy[at + 3] >> 6, 3, 'mono');
  const transcribed = () => calls.filter((c) => c.path === '/v1/wand/asrproxy/sync_transcribe').length;
  assert.equal(transcribed(), 1);
  const again = JSON.parse(await runGet(root, 'asr', { src: 'assets/upload/talk.wav' }, { via: 'tokenhub', model: 'wand-asr-v1' }));
  assert.equal(again.skip, true);
  assert.equal(transcribed(), 1, 'not made twice');
});

test('asr: the speech alone is sent, its transcript lands beside the recording, and is not made twice', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  const wav = join(root, 'assets/upload/talk.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1:sample_rate=48000', '-ac', '2', wav]);
  const receipt = JSON.parse(await runGet(root, 'asr', { src: 'assets/upload/talk.wav' }));
  assert.deepEqual(receipt, { src: 'assets/upload/talk.wav', text: 'One two.', transcript: 'assets/upload/talk.vtt' });
  assert.match(readFileSync(join(root, 'assets/upload/talk.vtt'), 'utf8'), /^WEBVTT\n\n00:00:00\.100 --> .*\nOne <00:00:00\.500>two\./);
  const file = (await formOf(calls[0])).get('file');
  const proxy = Buffer.from(await file.arrayBuffer());
  assert.equal(file.name, 'talk.mp3', 'ElevenLabs takes its speech as MP3');
  const at = proxy.toString('ascii', 0, 3) === 'ID3' ? 10 + ((proxy[6] << 21) | (proxy[7] << 14) | (proxy[8] << 7) | proxy[9]) : 0;
  assert.equal(proxy[at + 1] & 0xfe, 0xf2, 'MPEG-2 layer III');
  assert.equal((proxy[at + 2] >> 2) & 3, 2, '16 kHz');
  assert.equal(proxy[at + 3] >> 6, 3, 'mono');

  const again = JSON.parse(await runGet(root, 'asr', { src: 'assets/upload/talk.wav' }));
  assert.equal(again.skip, true);
  assert.equal(again.text, 'One two.');
  const transcribed = () => calls.filter((c) => c.path === '/v1/speech-to-text').length;
  assert.equal(transcribed(), 1, 'transcribed once');
  await runGet(root, 'asr', { src: 'assets/upload/talk.wav', force: true });
  assert.equal(transcribed(), 2, '--force transcribes again');
});

test('sts: the part of a recording goes as 16 kHz speech, the changed voice lands as long as it, with the recording\'s own words of that part', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4:sample_rate=48000', '-ac', '2', join(root, 'assets/upload/talk.wav')]);
  writeFileSync(join(root, 'assets/upload/talk.vtt'), 'WEBVTT\n\n00:00:00.500 --> 00:00:01.500\nFirst line.\n\n00:00:02.200 --> 00:00:03.400\nSecond <00:00:02.900>line.\n');
  const receipt = JSON.parse(await runGet(root, 'sts', { out: 'talk-ada', src: 'assets/upload/talk.wav', voice: 'v-1', from: '2', to: '3.5' }));
  assert.deepEqual(receipt, { provider: 'elevenlabs', model: 'eleven_voice_changer_v2', src: 'assets/audio/vo/talk-ada.wav', dur: 1.52, voice: 'v-1', of: 'assets/upload/talk.wav' });
  const [run] = calls.filter((c) => c.path.startsWith('/v1/voice-changer/'));
  assert.equal(run.path, '/v1/voice-changer/v-1');
  const sent = await formOf(run);
  /* a second and a half of it, one channel at 16 kHz */
  assert.equal((await sent.get('audio').arrayBuffer()).byteLength, 1.5 * 16000 * 2);
  const landed = readFileSync(join(root, 'assets/audio/vo/talk-ada.wav'));
  assert.equal(landed.readUInt32LE(40), (1.5 * 24000 + 480) * 2, 'as long as the part, and 20 ms after');
  /* the words said in that part, at their times in it */
  const words = await readTranscript(root, 'assets/audio/vo/talk-ada.wav');
  assert.deepEqual(words.lines.map((l) => [l.text, l.startMs, l.endMs]), [['Second line.', 200, 1400]]);
  /* refused before anything is sent: too short, a part past the shortest */
  calls.length = 0;
  await assert.rejects(runGet(root, 'sts', { out: 'x', src: 'assets/upload/talk.wav', voice: 'v-1', from: '2', to: '2.1' }), /at least 0\.3 s/);
  await assert.rejects(runGet(root, 'sts', { out: 'x', src: 'assets/upload/talk.wav', voice: 'v-1', from: '3.9' }), /less than 0\.3 s/);
  assert.equal(calls.filter((c) => c.path.startsWith('/v1/voice-changer/')).length, 0);
});

test('sts: TokenHub WAND-Dubbing-STS-V1 needs a public address for the recording, so with the person\'s own key it is refused before any request', async () => {
  const root = project();
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1:sample_rate=16000', '-ac', '1', join(root, 'assets/upload/take.wav')]);
  calls.length = 0;
  await assert.rejects(runGet(root, 'sts', { out: 'changed', src: 'assets/upload/take.wav', voice: 'Chinese (Mandarin)_Warm_Girl' },
    { via: 'tokenhub', model: 'wand-dubbing-sts-v1' }), /TokenHub's WAND-Dubbing-STS-V1 reads the recording from a public web address .*with your own TokenHub key/);
  assert.equal(calls.filter((c) => c.path.startsWith('/v1/wand/dubbing/')).length, 0);
});

test('asr: a recording outside assets/ gets its transcript beside it too; the tools\' files are refused', async () => {
  const root = project();
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', join(root, 'talk.wav')]);
  assert.deepEqual(JSON.parse(await runGet(root, 'asr', { src: 'talk.wav' })), { src: 'talk.wav', text: 'One two.', transcript: 'talk.vtt' });
  assert.match(readFileSync(join(root, 'talk.vtt'), 'utf8'), /^WEBVTT\n\n00:00:00\.100 --> .*\nOne <00:00:00\.500>two\./);

  /* a video the film is made like, kept beside the film but not in it */
  mkdirSync(join(root, 'references'));
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
    '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', join(root, 'references/ref.mp4')]);
  assert.deepEqual(JSON.parse(await runGet(root, 'asr', { src: 'references/ref.mp4' })), { src: 'references/ref.mp4', text: 'One two.', transcript: 'references/ref.vtt' });
  assert.match(readFileSync(join(root, 'references/ref.vtt'), 'utf8'), /\nOne <00:00:00\.500>two\./);
  assert.equal(JSON.parse(await runGet(root, 'asr', { src: 'references/ref.mp4' })).skip, true, 'not made twice');

  /* files and folders starting with a dot are the tools': nothing is sent, nothing is written there */
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git/talk.wav'), 'RIFF');
  await assert.rejects(runGet(root, 'asr', { src: '.git/talk.wav' }), (e) => e.code === 2 && /belongs to the tools/.test(e.message));
  assert.ok(!existsSync(join(root, '.git/talk.vtt')));
  assert.equal(calls.filter((c) => c.path === '/v1/speech-to-text').length, 2);
});

test('asr: a MiMo transcript lands beside the recording, its words carrying the time each stretch was said', async () => {
  const root = project();
  mkdirSync(join(root, 'assets'), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', join(root, 'assets/talk.wav')]);
  refuse = () => [200, { choices: [{ message: { content: '你好，世界。Hello there.' } }], usage: { seconds: 4 } }];
  const receipt = JSON.parse(await runGet(root, 'asr', { src: 'assets/talk.wav' }, { via: 'mimo' }));
  /* MiMo named with --via, not the person's choice for transcripts: the receipt says what made it, to tell them */
  const { madeWith, ...rest } = receipt;
  assert.match(madeWith, /^Made by Xiaomi MiMo with .*not the person's choice/);
  assert.deepEqual(rest, { src: 'assets/talk.wav', text: '你好，世界。 Hello there.', transcript: 'assets/talk.vtt' });
  const sent = calls.at(-1);
  const body = JSON.parse(sent.body.toString('utf8'));
  assert.equal(sent.path, '/v1/chat/completions');
  assert.equal(sent.headers['api-key'], 'mimo-test-0123456789');
  assert.equal(body.model, 'mimo-v2.5-asr');
  assert.match(body.messages[0].content[0].input_audio.data, /^data:audio\/mpeg;base64,/);
  /* one line a sentence; each word a timestamp tag inside it, the first of a line the cue's own start */
  const vtt = readFileSync(join(root, 'assets/talk.vtt'), 'utf8');
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> 00:00:00\.\d{3}\n你<00:00:00\.\d{3}>好，<00:00:00\.\d{3}>世<00:00:00\.\d{3}>界。\n\n00:00:00\.\d{3} --> 00:00:01\.\d{3}\nHello <00:00:00\.\d{3}>there\.\n$/);
  assert.equal(JSON.parse(await runGet(root, 'asr', { src: 'assets/talk.wav' })).skip, true, 'not made twice');
});

test('tts: a line spoken as a chat completion lands as a WAV, with no transcript until asr makes one', async () => {
  const root = project();
  refuse = () => [200, { choices: [{ message: { content: '', audio: { data: Buffer.from(wav(new Uint8Array(32000), 16000)).toString('base64') } } }] }];
  const said = JSON.parse(await runGet(root, 'tts', { out: 'line', text: 'Hello there.', voice: 'Chloe' }, { via: 'mimo' }));
  const { madeWith, ...rest } = said;
  assert.match(madeWith, /not the person's choice/);
  assert.deepEqual(rest, { src: 'assets/audio/vo/line.wav', dur: 1, voiceId: 'Chloe', transcript: 'none: the service does not time words; `openfilm media get asr --src` makes one' });
  assert.ok(existsSync(join(root, 'assets/audio/vo/line.wav')));
  const body = JSON.parse(calls.at(-1).body.toString('utf8'));
  assert.equal(calls.at(-1).path, '/v1/chat/completions');
  assert.equal(body.model, 'mimo-v2.5-tts');
  assert.deepEqual(body.messages, [{ role: 'assistant', content: 'Hello there.' }]);
  assert.deepEqual(body.audio, { format: 'wav', voice: 'Chloe' });
});

test('what lands stays in assets/, and the receipt leaves out what it cost', async (t) => {
  const root = project();
  const fal = listProviders().find((p) => p.id === 'fal');
  t.mock.method(fal, 'run', async () => ({
    files: [
      { path: '../escape.txt', bytes: Buffer.from('x') }, { path: 'assets/../../escape2.txt', bytes: Buffer.from('x') }, { path: 'film.html', bytes: Buffer.from('{}') },
      { path: '/tmp/abs.txt', bytes: Buffer.from('x') }, { path: 'assets/image/ok.png', bytes: Buffer.from('png') },
    ],
    index: [{ src: '../escape.txt', kind: 'file' }],
    receipt: { images: [{ src: 'assets/image/ok.png' }], costUsd: 0.04, balance: 12 },
  }));
  const text = await runGet(root, 'image', { out: 'ok', prompt: 'a key' });
  assert.ok(existsSync(join(root, 'assets/image/ok.png')));
  assert.ok(!existsSync(join(scratch, 'escape.txt')) && !existsSync(join(root, '..', 'escape2.txt')));
  assert.notEqual(readFileSync(join(root, 'film.html'), 'utf8'), '{}');
  assert.deepEqual(JSON.parse(text), { images: [{ src: 'assets/image/ok.png' }] });
});

test('subtitles translate through the provider chosen for it: each line its own, kept beside the transcript', async () => {
  const root = project({ stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'vo', src: 'assets/audio/vo/intro.mp3' }] }] });
  await runGet(root, 'tts', { out: 'intro', text: SAID, voice: 'v-1' });
  const translate = await subtitleTranslator(root);
  const result = await translateFilmSubtitles(root, 'fr', { translate });
  assert.deepEqual(result, { language: 'fr', translated: ['assets/audio/vo/intro.mp3'], already: 0, same: 0, failed: [] });
  const sent = JSON.parse(calls.at(-1).body);
  assert.equal(calls.at(-1).headers.authorization, 'Bearer openai-test-0123456789');
  assert.deepEqual(JSON.parse(sent.input), { language: 'fr', lines: ['Hello there.', 'How are you?'] });
  const { cues, languages } = await filmCaptions(root, { duration: async () => 2.8 });
  assert.deepEqual(languages, ['fr']);
  assert.deepEqual(cues.map((c) => [c.text, c.alt?.fr]), [['Hello there.', 'Bonjour.'], ['How are you?', 'Comment ça va ?']]);
  assert.ok(existsSync(join(root, 'assets/audio/vo/intro.fr.vtt')));

  /* its key gone: nothing translates, and the route says to connect one */
  await changeSettings((s) => { delete s.keys.openai; });
  assert.equal(await subtitleTranslator(root), null);
});

test('in the app, the agent translates subtitles with its own model: the lines asked as JSON, its answer read even with words around it', async () => {
  const root = project({ stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'vo', src: 'assets/audio/vo/intro.mp3' }] }] });
  await runGet(root, 'tts', { out: 'intro', text: SAID, voice: 'v-1' });
  const asked = [];
  const askAgent = async (text) => { asked.push(text); return 'Here they are:\n```json\n{"lines": ["Hallo.", "Wie geht es dir?"]}\n```'; };
  const result = await translateFilmSubtitles(root, 'de', { translate: await subtitleTranslator(root, { askAgent }) });
  assert.deepEqual(result.translated, ['assets/audio/vo/intro.mp3']);
  assert.match(asked[0], /"de"/);
  assert.match(asked[0], /"lines":\["Hello there.","How are you\?"\]/);
  const { cues } = await filmCaptions(root, { duration: async () => 2.8 });
  assert.deepEqual(cues.map((c) => c.alt?.de), ['Hallo.', 'Wie geht es dir?']);

  /* no agent ready: the service connected for translating does it; with none, the route says to connect one */
  const none = async () => { throw Object.assign(new Error('No agent is connected.'), { code: 'no-agent' }); };
  await changeSettings((s) => { s.keys.openai = 'openai-test-0123456789'; s.use.translate = 'openai'; });
  const before = calls.length;
  assert.deepEqual((await translateFilmSubtitles(root, 'fr', { translate: await subtitleTranslator(root, { askAgent: none }) })).translated, ['assets/audio/vo/intro.mp3']);
  assert.equal(calls.length, before + 1);
  await changeSettings((s) => { delete s.keys.openai; });
  await assert.rejects(translateFilmSubtitles(root, 'es', { translate: await subtitleTranslator(root, { askAgent: none }) }), (e) => e.status === 409 && e.code === 'no-translator');
});

test('a post\'s words translate at the agent\'s lightest thinking; a line given back as it was is asked again apart', async () => {
  const root = project({ stage: { w: 1920, h: 1080 }, tracks: [] });
  const asked = [];
  const askAgent = async (text, _signal, _model, _images, _onText, how) => {
    asked.push({ lines: JSON.parse(text.slice(text.indexOf('{"language"'))).lines, how });
    return asked.length === 1 ? '{"lines": ["Toller Schnitt!", "I used Seedance for the second shot.", "OpenFilm"]}' : '{"lines": ["Ich habe Seedance für die zweite Einstellung benutzt."]}';
  };
  const translate = await subtitleTranslator(root, { askAgent });
  const got = await translate({ src: 'community', language: 'de', lines: ['剪得真好！', 'I used Seedance for the second shot.', 'OpenFilm'], times: [], text: '', words: [], dur: 0, kind: 'text' });
  assert.deepEqual(got, ['Toller Schnitt!', 'Ich habe Seedance für die zweite Einstellung benutzt.', 'OpenFilm'], 'a name alone stays as it is, not asked again');
  assert.deepEqual(asked.map((a) => a.lines.length), [3, 1]);
  assert.deepEqual(asked[0].how, { light: true });
});

test('Studio: GET /api/get lists what can be got, never who makes it; a video run asks the page showing the project', async () => {
  {
    const api = (path, init = {}) => fetch(`${studio.origin}${path}`, { ...init, headers: { 'x-studio-key': studio.key, 'content-type': 'application/json', ...init.headers } });
    const { verbs, note } = await (await api('/api/get')).json();
    const media = Object.entries(VERBS).filter(([verb]) => !WEB_VERBS.includes(verb) && made(verb));
    assert.deepEqual(verbs.map((v) => Object.keys(v)), media.map(([, spec]) => ['verb', 'help', ...(spec.dir ? ['dir'] : []), 'options']));
    assert.equal(note, null);
    /* web search and web pages too, for an agent without its own, when something makes them */
    assert.deepEqual((await (await api('/api/get?web=1')).json()).verbs.map((v) => v.verb), Object.keys(VERBS).filter(made));
    assert.equal(verbs.find((v) => v.verb === 'tts').options.out.required, true);
    assert.equal((await api('/api/get?verb=dance')).status, 400);

    const { project: opened } = await (await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: join(scratch, 'Shown') }) })).json();
    const stream = new WebSocket(`${studio.origin.replace(/^http/, 'ws')}/api/projects/${opened.id}/events`, { headers: { 'x-studio-key': studio.key } });
    const seen = [];
    const waiting = new Set();
    stream.onmessage = (e) => { seen.push(JSON.parse(String(e.data))); for (const check of [...waiting]) check(); };
    await new Promise((r) => { stream.onopen = r; });
    const next = (type) => new Promise((done) => {
      const check = () => {
        const index = seen.findIndex((e) => e.type === type);
        if (index >= 0) { waiting.delete(check); done(seen.splice(index, 1)[0]); }
      };
      waiting.add(check);
      check();
    });
    const requestVideo = (args, model) => api('/api/get', { method: 'POST', body: JSON.stringify({ folder: opened.path, verb: 'video', args, model }) }).then((r) => r.json());
    const answerAsk = (id, answer) => api(`/api/get/asks/${id}`, { method: 'POST', body: JSON.stringify(answer) });
    const running = requestVideo({ out: 'shot', prompt: 'p' });
    const { ask } = await next('ask');
    assert.deepEqual([ask.kind, ask.provider, ask.model, ask.seconds, ask.resolution], ['video', 'fal.ai', 'Seedance 2.0', 5, '1080p']);
    const feedback = '用 Seedance 2.0 Fast，改成 720p 和 7 秒。';
    assert.equal((await answerAsk(ask.id, { allow: true, feedback: '   ' })).status, 400);
    assert.deepEqual(await (await answerAsk(ask.id, { allow: true, feedback })).json(), { answered: true });
    assert.equal((await next('asked')).id, ask.id);
    const changed = await running;
    assert.equal(changed.ok, false);
    assert.ok(changed.text.includes(feedback));
    assert.match(changed.text, /without --yes/);
    assert.equal(calls.length, 0, 'feedback cannot submit the original proposal');
    assert.deepEqual(await (await answerAsk(ask.id, { allow: true })).json(), { answered: false });

    const revised = requestVideo({ out: 'shot', prompt: 'p', resolution: '720p', duration: '7' }, 'seedance-2.0-fast');
    const { ask: newAsk } = await Promise.race([next('ask'), revised.then((answer) => assert.fail(answer.text))]);
    assert.deepEqual([newAsk.model, newAsk.seconds, newAsk.resolution], ['Seedance 2.0 Fast', 7, '720p']);
    assert.equal(calls.length, 0, 'the revised proposal still waits for approval');
    assert.deepEqual(await (await answerAsk(newAsk.id, { allow: true })).json(), { answered: true });
    assert.equal((await next('asked')).id, newAsk.id);
    const answer = await revised;
    assert.equal(answer.ok, true);
    assert.equal(JSON.parse(answer.text).src, 'assets/video/shot.mp4');
    assert.equal(calls.filter(({ method }) => method === 'POST').length, 1);

    /* no balance: the page is told, with the provider to top up, and nothing waits for an answer */
    refuse = () => [402, { detail: { status: 'quota_exceeded' } }];
    const failed = await (await api('/api/get', { method: 'POST', body: JSON.stringify({ folder: opened.path, verb: 'sfx', args: { out: 'ding', prompt: 'a chime' } }) })).json();
    assert.deepEqual([failed.ok, failed.code], [false, 1]);
    assert.match(failed.text, /ElevenLabs doesn't have enough balance/);
    const { notice } = await next('notice');
    assert.deepEqual({ ...notice, id: typeof notice.id }, { id: 'string', kind: 'balance', provider: 'ElevenLabs', providerId: 'elevenlabs' });
    stream.close();

    const notProject = await (await api('/api/get', { method: 'POST', body: JSON.stringify({ folder: scratch, verb: 'tts', args: {} }) })).json();
    assert.deepEqual([notProject.ok, notProject.code], [false, 2]);
    assert.equal((await api('/api/get', { headers: { 'x-studio-key': 'wrong' } })).status, 401);
  }
});

const freePort = () => new Promise((done) => { const probe = netServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => done(port)); }); });

/**
 * The Studio a command started in `home` (its run.json) asked to quit, as the CLI asks one (studio/client.mjs replace),
 * and waited for; one still there after a while is ended, its supervisor first. It runs apart (detached): nothing
 * else stops it.
 */
async function quitStudio(home) {
  let run;
  try { run = JSON.parse(readFileSync(join(home, 'run.json'), 'utf8')); } catch { return; }
  await fetch(`${run.origin}/api/quit`, { method: 'POST', headers: { 'x-studio-key': run.key }, signal: AbortSignal.timeout(5000) }).catch(() => {});
  const pids = [run.supervisor, run.pid].filter(Boolean);
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (const end = Date.now() + 15_000; Date.now() < end && pids.some(alive);) await new Promise((r) => setTimeout(r, 100));
  for (const pid of pids.filter(alive)) process.kill(pid, 'SIGKILL');
}

test('openfilm get: what can be got here, connected, partly or not at all; wrong commands exit 2', { timeout: 60_000 }, async (t) => {
  const bin = fileURLToPath(new URL('../../../packages/openfilm/bin/openfilm.mjs', import.meta.url));
  /* the library's model, where this checkout has none, fetched from nowhere into a cache of the test's own */
  Object.assign(process.env, { OPENFILM_LIBRARY_CACHE: mkdtempSync(join(tmpdir(), 'get-library-')), OPENFILM_LIBRARY_URL: 'http://127.0.0.1:9/library' });
  /* the local services' models as that cache has them (none), not as this computer's own had them when the providers
     loaded: on a machine with a model installed, this process would list what the commands it runs do not */
  await listProviders().find((p) => p.id === 'local')?.refresh?.();
  const env = { ...process.env, OPENFILM_STUDIO_PORT: String(await freePort()) };
  const home = process.env.OPENFILM_HOME;
  /* each command waited for, never run with spawnSync: that holds this process still, and with it the fake services
     the Studio the commands start asks (a run stood five minutes so, far past the deadline, and left its Studio
     running). At the deadline (t.signal) the command running ends and no other starts, so the end below quits the only
     Studio there is */
  const cli = (cwd, args, more = {}) => new Promise((done) => execFile(process.execPath, [bin, 'media', 'get', ...args], { cwd, env: { ...env, ...more }, encoding: 'utf8', signal: t.signal },
    (error, stdout, stderr) => done({ status: error ? (typeof error.code === 'number' ? error.code : null) : 0, stdout, stderr })));
  const get = (cwd, ...args) => cli(cwd, args);
  const root = project();
  /* the listing as the CLI prints it: the verbs' names padded to the longest shown */
  /* the person's own media first (media-library-get.mjs), then OpenFilm's own library (src/library-search.mjs), but
     for one verb's help */
  const { myMediaVerb } = await import('../../../packages/openfilm/studio/server/media-library-get.mjs');
  const own = [myMediaVerb()];
  const free = libraryVerbs();
  const lines = (list, width) => list.flatMap((v) => [`  ${v.verb.padEnd(width)}  ${v.help}${v.dir ? ` Saved under ${v.dir}/.` : ''}`,
    `${' '.repeat(width + 4)}${Object.entries(v.options).map(([n, o]) => flagHelp(n, o)).join(' ')}`]);
  const library = (width) => ['Free, offline, the person\'s own media: look here first.', ...lines(own, width), '',
    'Free, offline, from OpenFilm\'s own library (CC0): search it next, and make only what neither has.', ...lines(free, width), ''];
  const listing = (verbs, { one = false } = {}) => {
    const width = Math.max(...[...(one ? [] : [...own, ...free].map((v) => v.verb)), ...verbs].map((v) => v.length));
    return [
      'openfilm media get <what> [--option value …]   media for this project, saved under assets/',
      '  --yes              the person already agreed to what it spends',
      '',
      ...(one ? [] : [...library(width), 'From a connected service:']),
      /* an opt-in option (web-search's objective) is listed only for a service that takes it: none connected here does */
      ...lines(verbs.map((verb) => ({ verb, ...VERBS[verb], options: Object.fromEntries(Object.entries(VERBS[verb].options).filter(([, o]) => !o.optIn)) })), width),
    ];
  };
  const media = Object.keys(VERBS).filter((verb) => !WEB_VERBS.includes(verb) && made(verb));
  try {
    /* everything connected: the verbs, and nothing else */
    const listed = await get(scratch);
    assert.equal(listed.status, 0, listed.stderr);
    assert.equal(listed.stdout, `${[...listing(media), '', services()].join('\n')}\n`);
    const one = await get(root, 'image', '--help');
    assert.equal(one.status, 0);
    assert.match(one.stdout, /--ratio <16:9\|9:16/);
    assert.doesNotMatch(one.stdout, /--voice/);

    /* --model: this run with another model than the person's choice */
    const modelled = await get(root, 'music', '--model', 'music_v2', '--out', 'bed', '--prompt', 'calm pad');
    assert.equal(modelled.status, 0, modelled.stdout);
    assert.equal(JSON.parse(calls.at(-1).body).model_id, 'music_v2');

    /* web search and web pages: listed for an agent without its own (OPENFILM_GET_WEB=1), when something makes them */
    const withWeb = await cli(scratch, [], { OPENFILM_GET_WEB: '1' });
    assert.equal(withWeb.stdout, `${[...listing(Object.keys(VERBS).filter(made)), '', services()].join('\n')}\n`);

    /* nothing connected: no verbs, what to do instead */
    rmSync(providersFile());
    const nothing = await get(scratch);
    assert.equal(nothing.status, 0, nothing.stderr);
    assert.equal(nothing.stdout, `${library(Math.max(...free.map((v) => v.verb.length))).join('\n')}\n`
      + 'Nothing is connected for media here: each kind works only once the person connects a service that makes it (below). '
      + 'Until then, take what OpenFilm\'s own library has (its verbs are free and need nothing connected), make sound and pictures in code, '
      + 'or use a service the person has a key for (with its API docs), and save them under assets/. '
      + `\`openfilm media get <what> --help\` shows what one kind takes (${media.join(', ')}).\n\n${services()}\n`);
    assert.match(services(), /^Media services, each used with the person's own key: Alibaba \(transcripts, sound effects\), Brave Search \(web search\), Cartesia \(voice-over\), Doubao \(voice-over, transcripts\), ElevenLabs \(voice-over, voice changing, sound effects, music, transcripts\), fal\.ai \(images, video, music, sound effects\), Firecrawl \(web search\), Fish Audio \(voice-over, transcripts\), .*, Microsoft Azure \(voice-over\), .*, Tavily \(web search\), TokenHub \(images, video, voice-over, voice changing, voice cloning, voice design, music, sound effects, transcripts, subtitles and watermarks erased, video dubbing and translation, video super-resolution, video transcoding, video color enhancement, video privacy masking, video frame interpolation, vocal and background sound separation, audio noise reduction, image repair, image super-resolution, image outpainting, backgrounds taken out, image erasing, image retouching\), Volcengine \(video, images, sound effects, music\), Xiaomi MiMo \(voice-over, transcripts\)\. Free, open to everyone, connected with no key: Internet Archive \(video search\), NASA \(image search, video search\), Wikimedia Commons \(image search, video search\)\. In Studio, the OpenFilm logo at the top left opens Settings/);

    /* partly: what is connected, then one line for the rest with the services that make each, then the services there
       are; never who makes what is connected */
    await changeSettings((s) => { s.keys.elevenlabs = 'xi-test-0123456789'; for (const v of ['tts', 'sfx', 'music', 'asr']) s.use[v] = 'elevenlabs'; });
    /* the voice changer too: ElevenLabs is the only one connected that changes voices, so it is what changes them */
    const spoken = ['voice', 'tts', 'sts', 'sfx', 'music', 'asr'];
    const rest = media.filter((v) => !spoken.includes(v));
    const partly = await get(scratch);
    assert.equal(partly.stdout, `${[...listing(spoken), '',
      `Not connected here: ${rest.map(unconnected).join(', ')}. ${CONNECT_ONE}`, '', services()].join('\n')}\n`);
    assert.doesNotMatch(partly.stdout.replace(services(), ''), /ElevenLabs|made by/i);
    const image = await get(root, 'image', '--help');
    assert.equal(image.stdout, `${[...listing(['image'], { one: true }), '',
      `Not connected here: ${unconnected('image')}. ${CONNECT_ONE}`].join('\n')}\n`);
    const unavailable = await get(root, 'image', '--out', 'hero', '--prompt', 'a key');
    assert.equal(unavailable.status, 1);
    assert.match(unavailable.stdout, /^Not connected here: image \(ComfyUI, fal\.ai, Google, OpenAI, OpenRouter, TokenHub or Volcengine\)\. .*with their own key/);
    assert.equal(unavailable.stdout, `Not connected here: ${unconnected('image')}. ${CONNECT_ONE} Tell the person. `
      + 'Until then, make it in code, or use a service the person has a key for (with its API docs), and save it under assets/.\n');

    /* a search of the library: answered by the Studio running, which keeps it loaded, as the CLI answers it itself */
    const studio = JSON.parse(readFileSync(join(process.env.OPENFILM_HOME, 'run.json'), 'utf8'));
    const ask = (body) => fetch(`${studio.origin}/api/get/library`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-studio-key': studio.key }, body: JSON.stringify(body) });
    const searched = await (await ask({ verb: 'sticker', args: { prompt: 'heart', limit: '3' } })).json();
    assert.deepEqual(searched, await libraryGet('sticker', { prompt: 'heart', limit: '3' }));
    assert.equal((await get(scratch, 'sticker', '--prompt', 'heart', '--limit', '3')).stdout, `${searched.lines.join('\n')}\n`);
    assert.equal((await ask({ verb: 'sticker', args: { take: 'openfilm/stickers/heart' } })).status, 400, 'taking one is the CLI\'s, in its project');
    assert.equal((await ask({ verb: 'transition', args: { prompt: 'glitch' } })).status, 400, 'transitions are the person\'s to pick in Studio');
    assert.equal((await ask({ verb: 'music', args: { prompt: 'calm' } })).status, 400);

    assert.equal((await get(scratch, 'tts', '--out', 'x')).status, 2, 'not in a project');
    /* a command used wrongly says so on standard error, as every action's command does */
    assert.match((await get(scratch, 'tts')).stderr, /is not in a project; `openfilm open` makes one/);
    /* (`a/b` would be taken as `b` and run) */
    const wrong = await get(root, 'tts', '--out', '../b', '--text', 'hi', '--voice', 'v');
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /--out "\.\.\/b" leaves the project\. --out is a name/);
    assert.equal((await get(root, 'tts', 'extra', '--out', 'x')).status, 2);
    assert.equal((await get(root, 'tts', '--via', 'nobody', '--out', 'x', '--text', 'hi', '--voice', 'v')).status, 2);
  } finally {
    await quitStudio(home);
  }
});

test('nothing connected: no verbs, and a note naming only what the services make', async () => {
  rmSync(providersFile());
  const { verbs, note } = await catalog();
  assert.deepEqual(verbs, []);
  assert.match(note, new RegExp(`\\(${Object.keys(VERBS).filter((v) => !WEB_VERBS.includes(v) && made(v)).join(', ')}\\)`));
  assert.doesNotMatch(note, /account/i);
  /* one kind: which services make it, and where the person connects one */
  assert.equal((await catalog('video')).note, `Not connected here: ${unconnected('video')}. ${CONNECT_ONE}`);
});

test('call: the person\'s own services are listed with what they do, and reached with their key', async () => {
  assert.equal((await catalog()).verbs.some((v) => v.verb === 'call'), false, 'listed only once there is one');
  assert.match((await catalog('call')).note, /added no services of their own/);
  await changeSettings((s) => { s.custom = [{ id: 'whisper', name: 'Whisper', url: `${base}/local`, key: 'local-key-1234', auth: 'Authorization: Bearer {key}', note: 'Transcribes, OpenAI style, word timings' }]; });
  const call = (await catalog()).verbs.find((v) => v.verb === 'call');
  assert.match(call.help, /--service whisper: Whisper at http:\/\/127\.0\.0\.1:\d+\/local\. Transcribes, OpenAI style, word timings/);
  assert.equal(call.help.includes('local-key-1234'), false);
  const root = project();
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'assets/vo.wav'), 'RIFF');
  refuse = () => [200, { text: 'hi', words: [{ word: 'hi', start: 0, end: 0.2 }] }];
  const said = await runGet(root, 'call', { service: 'whisper', path: '/v1/audio/transcriptions', file: 'file=assets/vo.wav', form: ['model=whisper-1'] });
  assert.match(said, /^Whisper answered 200 \(application\/json\):/);
  assert.equal(calls.at(-1).path, '/local/v1/audio/transcriptions');
  assert.equal(calls.at(-1).headers.authorization, 'Bearer local-key-1234');
  await assert.rejects(runGet(root, 'call', { service: 'nope' }), (e) => e.code === 2 && /There is no service nope: there is whisper/.test(e.message));
  await assert.rejects(runGet(root, 'call', { service: 'whisper', path: '//evil.com/' }), (e) => e.code === 2);
});

test('a voice-over spoken again without word timings: the last take\'s transcript goes, and the receipt says there is none', async () => {
  process.env.OPENFILM_TRASH_DIR ??= mkdtempSync(join(tmpdir(), 'of-trash-'));
  const root = project();
  mkdirSync(join(root, 'assets/audio/vo'), { recursive: true });
  writeFileSync(join(root, 'assets/audio/vo/intro.wav'), 'old take');
  writeFileSync(join(root, 'assets/audio/vo/intro.vtt'), 'WEBVTT\n\n00:00.000 --> 00:09.000\nThe old take, spoken slower\n');
  /* a WAV of a second of silence, as Groq answers (it times no words) */
  const wav = Buffer.alloc(44 + 32000);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 32000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
  await changeSettings((s) => { s.keys.groq = 'gsk-test-0123456789'; });
  refuse = (call) => (call.path === '/openai/v1/audio/speech' ? [200, wav] : [404, {}]);
  const said = await runGet(root, 'tts', { text: 'Hello', voice: 'troy', out: 'intro' }, { via: 'groq' });
  assert.equal(existsSync(join(root, 'assets/audio/vo/intro.vtt')), false);
  assert.match(said, /"transcript": "none: the service does not time words/);
});

test('what a run lands is on record with how it was made, and the run says so once', async () => {
  const root = project();
  const told = [];
  await runGet(root, 'sfx', { out: 'ding', prompt: 'a chime', sec: '1' }, { made: (at) => told.push(at) });
  const { readMade, madeView } = await import('../../../packages/openfilm/studio/server/media-made.mjs');
  const [record] = Object.values(readMade(root));
  assert.deepEqual({ path: record.path, verb: record.verb, via: record.via, by: record.by, model: record.model, args: record.args, refs: record.refs },
    { path: 'assets/audio/sfx/ding.mp3', verb: 'sfx', via: 'elevenlabs', by: 'ElevenLabs', model: 'eleven_text_to_sound_v3', args: { prompt: 'a chime', sec: 1 }, refs: [] });
  assert.deepEqual(told, [root]);
  assert.deepEqual((await madeView(root))['assets/audio/sfx/ding.mp3'].again, { verb: 'sfx', via: 'elevenlabs', model: 'eleven_text_to_sound_v3', args: { out: 'ding-2', prompt: 'a chime', sec: '1' } });
  /* asked again as the record says: a new file beside the first, a version of the same thing */
  const { again } = (await madeView(root))['assets/audio/sfx/ding.mp3'];
  refuse = (call) => (call.path === '/v1/sound-generation' ? [200, mp3(1.5)] : [404, {}]);
  await runGet(root, again.verb, again.args, { via: again.via, model: again.model });
  refuse = null;
  assert.ok(existsSync(join(root, 'assets/audio/sfx/ding-2.mp3')));
  assert.deepEqual((await madeView(root))['assets/audio/sfx/ding-2.mp3'].versions, ['assets/audio/sfx/ding.mp3', 'assets/audio/sfx/ding-2.mp3']);
  told.length = 1;
  /* a transcript makes no media: nothing more is said */
  mkdirSync(join(root, 'assets/upload'), { recursive: true });
  writeFileSync(join(root, 'assets/upload/talk.wav'), wav(new Uint8Array(32000), 16000));
  await runGet(root, 'asr', { src: 'assets/upload/talk.wav' }, { made: (at) => told.push(at) });
  assert.equal(told.length, 1);
});

test('what is found in a public collection keeps whose it is with the film: in its receipt, on record, and in CREDITS.md', async () => {
  const root = project();
  /* connected with no key */
  await changeSettings((s) => { s.keys.nasa = ''; });
  const receipt = JSON.parse(await runGet(root, 'image-search', { out: 'moon', prompt: 'moon' }, { via: 'nasa' }));
  const page = 'https://images.nasa.gov/details/as11-44-6552', license = 'https://www.nasa.gov/nasa-brand-center/images-and-media/';
  assert.deepEqual([receipt.creditsIn, receipt.images[0].credit, receipt.images[0].license, receipt.images[0].page], ['CREDITS.md', 'NASA/JSC', license, page]);
  assert.equal(readFileSync(join(root, 'CREDITS.md'), 'utf8'), `# Credits\n\n- assets/image/moon.jpg: NASA/JSC. ${page} ${license}\n`);
  const { readMade } = await import('../../../packages/openfilm/studio/server/media-made.mjs');
  const [record] = Object.values(readMade(root));
  assert.deepEqual([record.credit, record.page, record.by], ['NASA/JSC', page, 'NASA']);
  /* a service whose pictures are all under one licence of its own writes no such line */
  await runGet(root, 'sfx', { out: 'ding', prompt: 'a chime', sec: '1' });
  assert.equal(readFileSync(join(root, 'CREDITS.md'), 'utf8').split('\n').length, 4);
});

test('generated files retain multilingual names, spaces and URL punctuation on disk and in a film', async () => {
  const root = project();
  for (const out of ['春日长椅 01', '日本語 한글 🎬', 'नमस्ते', 'العَرَبِيَّة', 'Cafe\u0301', "take #1 + 100% & Bob's [$] (v2);=!"]) {
    const receipt = JSON.parse(await runGet(root, 'tts', { out, text: SAID, voice: 'v-1' }));
    const src = `assets/audio/vo/${out}.mp3`;
    assert.equal(receipt.src, src);
    assert.equal(readFileSync(join(root, src)).length, mp3(2.8).length);
    assert.ok(existsSync(join(root, `assets/audio/vo/${out}.vtt`)));
    const written = filmHtml({ stage: { w: 1920, h: 1080 }, tracks: [{ clips: [{ id: 'speech', src, at: 0, time: [0, 2.8] }] }] });
    const { doc, problems } = readFilmFile(written);
    assert.deepEqual(problems, []);
    assert.equal(doc.tracks[0].clips[0].src, src);
  }
});

test('invalid output names fail before contacting a paid provider', async () => {
  const root = project();
  /* (a folder in the project is dropped, `a\b` being `b` as on Windows: get-out.test.mjs) */
  for (const out of ['../outside', '..\\outside', 'vo/../../outside', '/tmp/outside', '..', '.hidden', 'a:b', 'a?b', 'a*b', 'a"b', 'a<b', 'a>b', 'a|b', 'a\0b', 'a\nb',
    'CON', 'aux', 'nul', 'LPT1', 'COM¹', 'vo/CON.mp3', 'trailing.', 'trailing ', '图'.repeat(81)]) {
    await assert.rejects(runGet(root, 'tts', { out, text: SAID, voice: 'v-1' }), (e) => e.code === 2, JSON.stringify(out));
  }
  assert.equal(calls.length, 0);
});

test('OpenFilm: a recording the lips follow (--audio) is refused before the person is asked, and nothing is sent', async () => {
  const { default: openfilm } = await import('../../../packages/openfilm/studio/server/providers/openfilm.mjs');
  const original = process.env.OPENFILM_API_URL;
  const root = project({ stage: { w: 1920, h: 1080 }, tracks: [] });
  mkdirSync(join(root, 'assets/audio/vo'), { recursive: true });
  writeFileSync(join(root, 'assets/audio/vo/line.wav'), 'wav');
  const asked = [], sent = [];
  refuse = (call) => {
    if (call.path === '/v1/media/models') return [200, { models: { video: [{ id: 'volcengine/doubao-seedance-2-0-fast-260128', name: 'Seedance 2.0 Fast', spec: { voice: 3 } }] } }];
    sent.push(call.path);
    return [500, {}];
  };
  try {
    process.env.OPENFILM_API_URL = base;
    await openfilm.refresh({ force: true });
    await changeSettings((s) => { s.keys.openfilm = 'ofk_test0123456789'; });
    await assert.rejects(runGet(root, 'video', { out: 'host', prompt: 'p', audio: 'assets/audio/vo/line.wav' }, { via: 'openfilm', ask: async (spend) => { asked.push(spend); return 'allow'; } }),
      /--audio: Seedance 2\.0 Fast cannot make lips follow a recording word for word\. No model of OpenFilm's service does: .*own fal key \(--via fal --model omnihuman-v2 or kling-avatar-v2\).*Nothing was made or charged/);
    assert.deepEqual([asked, sent], [[], []]);
  } finally {
    refuse = null;
    if (original === undefined) delete process.env.OPENFILM_API_URL;
    else process.env.OPENFILM_API_URL = original;
    await openfilm.refresh({ force: true }).catch(() => {});
    await changeSettings((s) => { delete s.keys.openfilm; });
  }
});

test('a service chosen with the person\'s own key that makes the kind no more: the run stops, and no credits are used', async () => {
  const { default: openfilm } = await import('../../../packages/openfilm/studio/server/providers/openfilm.mjs');
  const original = process.env.OPENFILM_API_URL;
  const root = project();
  mkdirSync(join(root, 'assets'), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', join(root, 'assets/talk.wav')]);
  const sent = [];
  refuse = (call) => {
    if (call.path === '/v1/media/models') return [200, { models: { asr: [{ id: 'elevenlabs/scribe_v2', name: 'Scribe v2' }] } }];
    sent.push(call.path);
    return call.path === '/v1/media/uploads' ? [404, {}] : [500, {}];
  };
  try {
    process.env.OPENFILM_API_URL = base;
    await openfilm.refresh({ force: true });
    /* as 0.5.8 kept it: OpenAI picked for transcripts in Settings, with a key; OpenFilm signed in to as well */
    await changeSettings((s) => { s.keys = { openai: 'sk-test0123456789', openfilm: 'ofk_test0123456789' }; s.use.asr = 'openai'; s.pin = ['asr']; });
    const error = await runGet(root, 'asr', { src: 'assets/talk.wav' }).then(() => null, (e) => e);
    assert.deepEqual(sent, [], 'nothing was sent to OpenFilm');
    assert.match(String(error?.message), /The person chose OpenAI for transcripts, and it does not make that now\. Nothing is sent.* choose another model/);
    /* what an agent reads first says it as well */
    const { note } = await catalog();
    assert.match(String(note), /The person chose OpenAI for transcripts/);
    assert.doesNotMatch(String(note), /Not connected here:[^.]*\basr\b/);
  } finally {
    refuse = null;
    if (original === undefined) delete process.env.OPENFILM_API_URL;
    else process.env.OPENFILM_API_URL = original;
    await openfilm.refresh({ force: true }).catch(() => {});
    await changeSettings((s) => { delete s.keys.openfilm; delete s.keys.openai; delete s.use.asr; s.pin = []; });
  }
});

test('OpenFilm video uploads real first and last frames unchanged and saves a result with special characters', async () => {
  const { default: openfilm } = await import('../../../packages/openfilm/studio/server/providers/openfilm.mjs');
  const original = process.env.OPENFILM_API_URL;
  const root = join(project(), '工程 🎬 #1 & 100%');
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'film.html'), filmHtml({ stage: { w: 1920, h: 1080 }, tracks: [] }));
  const first = "assets/首帧 Cafe\u0301 #1 + 100% & Bob's [`$].PNG";
  const last = 'assets/尾帧 日本語 한글 👩🏽‍🎨.png';
  const files = { [first]: Buffer.from('first picture'), [last]: Buffer.from('last picture') };
  for (const [path, bytes] of Object.entries(files)) writeFileSync(join(root, path), bytes);
  const out = "春日 🎬 #1 + 100% & Bob's [$]";
  const src = `assets/video/${out}.mp4`;
  const model = 'openrouter/bytedance/seedance-2.6';
  refuse = (call) => {
    if (call.path === '/v1/media/models') return [200, { models: { video: [{ id: model, name: 'Seedance 2.6' }] } }];
    /* a service from before uploads: the frames go with the run, as they are */
    if (call.path === '/v1/media/uploads') return [404, {}];
    assert.equal(call.path, '/v1/media/run');
    const body = JSON.parse(call.body.toString('utf8'));
    assert.equal(body.args['first-frame'], first);
    assert.equal(body.args['last-frame'], last);
    assert.deepEqual(body.inputs, Object.entries(files).map(([path, bytes]) => ({ path, base64: bytes.toString('base64') })));
    return [200, { files: [{ path: src, base64: b64('generated mp4') }], index: [{ src, kind: 'video', dur: 5 }], receipt: { src, dur: 5 } }];
  };
  try {
    process.env.OPENFILM_API_URL = base;
    await openfilm.refresh({ force: true });
    await changeSettings((s) => { s.keys.openfilm = 'ofk_test0123456789'; });
    const receipt = JSON.parse(await runGet(root, 'video', { out, prompt: '两人在长椅上相视而笑', 'first-frame': first, 'last-frame': last }, { via: 'openfilm', model, yes: true }));
    assert.equal(receipt.src, src);
    assert.equal(readFileSync(join(root, src), 'utf8'), 'generated mp4');
    assert.equal(calls.filter((call) => call.path === '/v1/media/run').length, 1);
  } finally {
    if (original === undefined) delete process.env.OPENFILM_API_URL;
    else process.env.OPENFILM_API_URL = original;
  }
});

test('a job on the person\'s own key cut off mid-run is waited for when the same run starts again; one over is let go', async (t) => {
  const root = project();
  const fal = listProviders().find((p) => p.id === 'fal');
  const resumed = [];
  let step = 0;
  t.mock.method(fal, 'run', async (_verb, _args, ctx) => {
    resumed.push(ctx.resume?.request_id ?? null);
    step++;
    if (step === 1) { await ctx.checkpoint({ request_id: 'job-1' }); throw Object.assign(new Error('fal.ai could not be reached (socket hang up).'), { unreached: true }); }
    if (step === 3) throw Object.assign(new Error('fal.ai answered 422: the prompt was refused'), { status: 422, answered: true });
    return { files: [{ path: 'assets/image/key.png', bytes: Buffer.from('png') }], index: [], receipt: { images: [{ src: 'assets/image/key.png' }] } };
  });
  const args = { out: 'key', prompt: 'a brass key' };
  await assert.rejects(runGet(root, 'image', args), /could not be reached/);
  await runGet(root, 'image', args);
  assert.deepEqual(resumed, [null, 'job-1'], 'the job taken before, waited for: not submitted and paid again');
  /* done: the next run of the same is a new one; a refused one is over too */
  await assert.rejects(runGet(root, 'image', { ...args, out: 'key2' }), /refused/);
  await runGet(root, 'image', { ...args, out: 'key2' });
  assert.deepEqual(resumed, [null, 'job-1', null, null]);
});

test('Google\'s video, run in the background, is kept with its run and waited for when it starts again; its pictures are not kept', async (t) => {
  const root = project();
  const google = listProviders().find((p) => p.id === 'google');
  const asked = [];
  let videos = 0;
  t.mock.method(google, 'run', async (verb, _args, ctx) => {
    asked.push([verb, ctx.resume?.id ?? null, typeof ctx.checkpoint]);
    if (verb === 'image') return { files: [{ path: 'assets/image/key.png', bytes: Buffer.from('png') }], index: [], receipt: { images: [{ src: 'assets/image/key.png' }] } };
    if (++videos === 1) { await ctx.checkpoint({ id: 'v1_kept' }); throw Object.assign(new Error('Google could not be reached (socket hang up).'), { unreached: true }); }
    return { files: [{ path: 'assets/video/dusk.mp4', bytes: Buffer.from('mp4') }], index: [{ src: 'assets/video/dusk.mp4', kind: 'video', dur: 8 }], receipt: { src: 'assets/video/dusk.mp4', dur: 8 } };
  });
  const args = { out: 'dusk', prompt: 'Dusk over the harbour', duration: '8' };
  await assert.rejects(runGet(root, 'video', args, { via: 'google', yes: true }), /could not be reached/);
  assert.deepEqual((await pendingRuns(root)).map(({ verb, via }) => ({ verb, via })), [{ verb: 'video', via: 'google' }]);
  await runGet(root, 'video', args, { via: 'google', yes: true });
  await runGet(root, 'image', { out: 'key', prompt: 'a brass key' }, { via: 'google' });
  assert.deepEqual(asked, [['video', null, 'function'], ['video', 'v1_kept', 'function'], ['image', null, 'undefined']],
    'the interaction taken before is asked after, not started and paid again; a picture is made at once and kept by no one');
  assert.deepEqual(await pendingRuns(root), []);
});

test('paid runs left pending are listed and collected from the project; one never taken is not started from there', async (t) => {
  const root = project();
  const fal = listProviders().find((p) => p.id === 'fal');
  let calls = 0, taken = true;
  t.mock.method(fal, 'run', async (_verb, _args, ctx) => {
    calls++;
    if (!ctx.resume) {
      if (taken) await ctx.checkpoint({ request_id: 'job-9' });
      throw Object.assign(new Error('fal.ai could not be reached (socket hang up).'), { unreached: true });
    }
    return { files: [{ path: 'assets/image/lost.png', bytes: Buffer.from('png') }], index: [], receipt: { images: [{ src: 'assets/image/lost.png' }] } };
  });
  await assert.rejects(runGet(root, 'image', { out: 'lost', prompt: 'a lost key' }), /could not be reached/);
  assert.deepEqual((await pendingRuns(root)).map(({ verb, out, via }) => ({ verb, out, via })), [{ verb: 'image', out: 'lost', via: 'fal' }]);
  const got = await recoverRuns(root); assert.deepEqual(got, { recovered: ['lost'], failed: [] }, JSON.stringify(got.failed));
  assert.ok(existsSync(join(root, 'assets/image/lost.png')));
  assert.deepEqual(await pendingRuns(root), []);
  /* asked, but never taken by the provider: nothing to collect, and not made (and paid) from here */
  taken = false;
  await assert.rejects(runGet(root, 'image', { out: 'never', prompt: 'never sent' }), /could not be reached/);
  const before = calls;
  const { recovered, failed } = await recoverRuns(root);
  assert.deepEqual(recovered, []);
  assert.match(failed[0]?.why ?? '', /never took this run/);
  assert.equal(calls, before, 'the provider was not asked to make it');
  assert.deepEqual(await pendingRuns(root), []);
});

test('web-search: `objective` is offered, and sent, only while a service that takes it serves the search', async () => {
  const searches = () => calls.filter((c) => c.path === '/res/v1/web/search' || c.path === '/v1/search');
  const options = async (via) => {
    await changeSettings((s) => { s.use['web-search'] = via; });
    return (await catalog('web-search')).verbs.find((v) => v.verb === 'web-search').options;
  };
  /* Brave does not take it: the options the agent sees are exactly the verb's own, less the opt-in one */
  const { objective: _, ...usual } = VERBS['web-search'].options;
  assert.deepEqual(await options('brave'), usual);
  assert.equal((await catalog()).verbs.some((v) => v.verb === 'web-search'), false, 'web search is listed only for an agent without its own');
  assert.deepEqual((await catalog(undefined, { web: true })).verbs.find((v) => v.verb === 'web-search').options, usual);
  /* what Brave is sent is the same with and without one given */
  const root = project();
  const usageListsObjective = (via, expected) => assert.rejects(
    runGet(root, 'web-search', { querry: 'blender' }, { via }),
    (e) => e.code === 2 && e.message.includes('--query') && e.message.includes('--objective') === expected,
  );
  await usageListsObjective(undefined, false);
  await usageListsObjective('keenable', true);
  await runGet(root, 'web-search', { query: 'blender' });
  await runGet(root, 'web-search', { query: 'blender', objective: 'Find the Blender site.' });
  const [plain, given] = searches();
  assert.equal(searches().length, 2);
  assert.equal(plain.path, '/res/v1/web/search');
  assert.deepEqual(given, plain);
  /* Keenable takes it: offered, and sent with the query only when given */
  calls.length = 0;
  assert.deepEqual(Object.keys(await options('keenable')), ['query', 'objective']);
  assert.equal((await options('keenable')).objective.optIn, undefined);
  await usageListsObjective(undefined, true);
  await usageListsObjective('brave', false);
  await runGet(root, 'web-search', { query: 'blender' });
  await runGet(root, 'web-search', { query: 'blender', objective: 'Find the Blender site.' });
  assert.deepEqual(searches().map((c) => JSON.parse(c.body.toString())), [
    { query: 'blender', max_results: 8 },
    { query: 'blender', max_results: 8, objective: 'Find the Blender site.' },
  ]);
  /* a blank one is refused where it is typed, as every option is */
  await assert.rejects(runGet(root, 'web-search', { query: 'blender', objective: '  ' }), (e) => e.code === 2 && /--objective needs a value/.test(e.message));
});
