import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import tokenhub, { MODELS, polling, routeOf, videoModelSpec } from './tokenhub.mjs';

const KEY = 'th-test-key-0123456789';
/** A silent 6 s 1280x720 MP4 (ftyp, moov: mvhd 6 s, trak: tkhd 1280x720), for the WAND-Vega-Previs landing tests. */
const PREVIS_MP4 = Buffer.from('AAAAFGZ0eXBpc29tAAAAAGlzb20AAADYbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAF3AAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAGR0cmFrAAAAXHRraGQAAAAAAAAAAAAAAAAAAAABAAAAAAAAF3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQAAAALQAAA=', 'base64');
let server;
let reply = () => [404, {}];
const seen = [];

before(async () => {
  server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    const call = { method: req.method, url: new URL(req.url, 'http://x'), headers: req.headers, body: raw ? JSON.parse(raw) : null, raw };
    seen.push(call);
    if (call.url.pathname === '/made.png') {
      res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from([137, 80, 78, 71]));
      return;
    }
    if (call.url.pathname === '/made.mp4') {
      res.writeHead(200, { 'content-type': 'video/mp4' }).end(Buffer.from('mp4'));
      return;
    }
    if (call.url.pathname === '/previs.mp4') {
      /* a silent 6 s 1280x720 clip: ftyp, moov(mvhd, trak(tkhd)) */
      res.writeHead(200, { 'content-type': 'video/mp4' }).end(PREVIS_MP4);
      return;
    }
    if (call.url.pathname === '/made.mp3') {
      res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(Buffer.alloc(16000));
      return;
    }
    if (call.url.pathname === '/changed.mp3') {
      res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(Buffer.alloc(16000, 1));
      return;
    }
    const [status, body] = await reply(call);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  process.env.OPENFILM_TOKENHUB_URL = `http://127.0.0.1:${server.address().port}`;
  polling.ms = 1;
});
after(() => server.close());

const ctx = (extra = {}) => ({ key: KEY, root: '/project', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
/** A run whose WAND-Vega job is submitted, polled once and completed. */
const answeredJob = () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'job-1', request_id: 'req-1' }]
    : [200, { task_id: 'job-1', status: 'completed', request_id: 'req-2', data: [{ url: `${base}/made.png` }] }];
};
/** The POST body of one image run. */
const bodyFor = async (args, model, extra = {}) => {
  seen.length = 0;
  await tokenhub.run('image', args, ctx({ model, ...extra }));
  return seen[0].body;
};
/** A run whose MiniMax H3 job is submitted, polled once and succeeded. */
const answeredVideo = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'h3-1', request_id: 'req-1' }];
    if (call.url.pathname.startsWith('/v1/wand/minimax-video-v2/tasks/')) {
      return [200, { task: { id: 'h3-1', status: 'succeeded', content: { url: `${base}/made.mp4` }, ...extra }, request_id: 'req-2' }];
    }
    return [404, {}];
  };
};
/** A video run's context: the project root is empty, so clip lengths are read from MP4 headers or the files' read. */
const vctx = (extra = {}) => ({ key: KEY, root: '', model: 'minimax-video-h3', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
/** The POST body of one MiniMax H3 run. */
const videoBody = async (args, extra = {}) => {
  seen.length = 0;
  await tokenhub.run('video', args, vctx(extra));
  return seen[0].raw;
};
/** A run whose MiniMax-Music-v3.0 track answers at once with a URL, its length in ms and base_resp success. */
const answeredMusic = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-music/generation') {
      return [200, { data: { audio: `${base}/made.mp3`, status: 2 }, trace_id: 'trace-music', request_id: 'req-music',
        extra_info: { music_duration: 25364, music_sample_rate: 44100, music_channel: 2, bitrate: 256000, music_size: 813651 },
        base_resp: { status_code: 0, status_msg: 'success' }, usage: { total_tokens: 100000 }, ...extra }];
    }
    return [404, {}];
  };
};
/** A music run's context. */
const mctx = (extra = {}) => ({ key: KEY, root: '', model: 'minimax-music-v3.0', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
/** A minimal MP4: a movie header of this length. */
function mp4(seconds) {
  const box = (type, ...parts) => { const body = Buffer.concat(parts); const head = Buffer.alloc(8); head.writeUInt32BE(8 + body.length); head.write(type, 4, 'ascii'); return Buffer.concat([head, body]); };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16);
  return new Uint8Array(Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('mvhd', mvhd))]));
}

test('the WAND-Vega and Hy-Image image models, MiniMax H3, WAND-Vega-Video-1.0-Lite and hy-video-v1.5 for video, the six MiniMax Speech models for voice-over, WAND-Dubbing-STS-V1 for voice changing, MiniMax-Music-v3.0 for music, custom-model-ll sound effects and WAND-ASR-V1 for transcripts are offered, with the guides\' shapes and limits', () => {
  assert.deepEqual(Object.keys(MODELS), ['image', 'video', 'tts', 'clone', 'design', 'sts', 'music', 'sfx', 'asr', 'erase', 'dub', 'enhance', 'transcode', 'color', 'privacy', 'interpolate', 'separate', 'denoise', 'image-repair', 'image-upscale', 'image-outpaint', 'cutout', 'image-erase', 'image-beauty']);
  assert.deepEqual(MODELS.image.map((m) => [m.id, m.name]), [
    ['wand-vega-image-pro', 'WAND-Vega-Image-1.0-Pro'],
    ['wand-vega-image-1.5-pro', 'WAND-Vega-Image-1.5-Pro'],
    ['wand-vega-image-flash', 'WAND-Vega-Image-1.0-Flash'],
    ['wand-vega-image-lite', 'WAND-Vega-Image-1.0-Lite'],
    ['hy-image-v3', 'Hy-Image-3.0'],
    ['hy-image-v3.5-preview', 'Hy-Image-3.5-preview'],
    ['hy-image-v3.5', 'Hy-Image-3.5'],
    ['vidu-image-q2', 'Vidu-Image-q2'],
    ['seedream-image-v5.5', 'Seedream-Image-v5.5'],
    ['seedream-image-v5.0-pro', 'Seedream-Image-v5.0-pro'],
    ['seedream-image-v5.0-flash', 'Seedream-Image-v5.0-flash'],
    ['seedream-image-v5.0-lite', 'Seedream-Image-v5.0-lite'],
    ['kling-image-v3', 'Kling-Image-v3'],
    ['kling-image-o1', 'Kling-Image-o1'],
    ['kling-image-v3-omni', 'Kling-Image-v3-omni'],
    ['kling-image-v4', 'Kling-Image-v4'],
    ['kling-image-v4-long', 'Kling-Image-v4-long'],
    ['hidream-image-o1-1.5', 'HiDream-O1-Image-1.5'],
    ['hidream-image-o1-1.5-edit', 'HiDream-O1-Image-Edit-1.5'],
    ['minimax-image-h3', 'MiniMax-H3-Image'],
    ['minimax-image-h3-highspeed', 'MiniMax-H3-Image-Highspeed'],
  ]);
  for (const model of MODELS.image.slice(0, 4)) {
    assert.deepEqual(model.spec, {
      ratios: ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'],
      sizes: ['1k', '2k', '4k'],
      refs: 10,
      counts: [1],
    });
  }
  const imageSpec = (id) => MODELS.image.find((m) => m.id === id)?.spec;
  const shapes = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'];
  const autoShapes = [...shapes, 'auto'];
  const viduShapes = ['16:9', '9:16', '1:1', '3:4', '4:3', '21:9', '2:3', '3:2', 'auto'];
  assert.deepEqual(imageSpec('hy-image-v3'), { ratios: shapes, sizes: ['1k'], refs: 3, counts: [1] },
    'Hy-Image-3.0 makes 1K pictures from at most 3 references');
  assert.deepEqual(imageSpec('hy-image-v3.5-preview'), { ratios: shapes, sizes: ['1k', '1.5k', '2k', '4k'], refs: 20, counts: [1] },
    'Hy-Image-3.5-preview makes 1K / 1.5K / 2K / 4K pictures from at most 20 references');
  assert.deepEqual(imageSpec('hy-image-v3.5'), { ratios: shapes, sizes: ['1k', '2k'], refs: 5, counts: [1, 2, 4] },
    'Hy-Image-3.5 makes up to 2K pictures from a user message\'s first 5 references, in groups');
  assert.deepEqual(imageSpec('vidu-image-q2'), { ratios: viduShapes, sizes: ['1080p', '2k', '4k'], refs: 7, counts: [1] },
    'Vidu-Image-q2 makes 1080p / 2K / 4K pictures in its shapes (and auto) from at most 7 references');
  for (const id of ['seedream-image-v5.5', 'seedream-image-v5.0-pro', 'seedream-image-v5.0-flash']) {
    assert.deepEqual(imageSpec(id), { ratios: shapes, sizes: ['1k', '1.5k', '2k'], refs: 10, counts: [1] },
      'Seedream v5.5 / v5.0-pro / v5.0-flash make 1K / 1.5K / 2K pictures from at most 10 references');
  }
  assert.deepEqual(imageSpec('seedream-image-v5.0-lite'), { ratios: shapes, sizes: ['2k', '3k', '4k'], refs: 14, counts: [1, 2, 4] },
    'Seedream v5.0-lite makes 2K / 3K / 4K pictures in groups of up to 15 from at most 14 references');
  assert.deepEqual(imageSpec('kling-image-v3'), { ratios: shapes, sizes: ['1k', '2k'], refs: 1, counts: [1, 2, 4] });
  assert.deepEqual(imageSpec('kling-image-o1'), { ratios: autoShapes, sizes: ['1k', '2k'], refs: 10, counts: [1, 2, 4] });
  assert.deepEqual(imageSpec('kling-image-v3-omni'), { ratios: autoShapes, sizes: ['1k', '2k', '4k'], refs: 10, counts: [1, 2, 4] });
  assert.deepEqual(imageSpec('kling-image-v4'), { ratios: autoShapes, sizes: ['2k', '4k', '8k'], refs: 10, counts: [1, 2, 4] });
  assert.deepEqual(imageSpec('kling-image-v4-long'), { ratios: [], sizes: ['1k', '2k'], refs: 3, counts: [1] });
  const hidreamShapes = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', 'auto'];
  assert.deepEqual(imageSpec('hidream-image-o1-1.5'), { ratios: hidreamShapes, refs: 0, counts: [1] });
  assert.deepEqual(imageSpec('hidream-image-o1-1.5-edit'), { ratios: hidreamShapes, refs: 6, counts: [1] });
  for (const id of ['minimax-image-h3', 'minimax-image-h3-highspeed']) {
    assert.deepEqual(imageSpec(id), { ratios: autoShapes, sizes: ['1k', '2k', '4k'], refs: 16, counts: [1, 2, 4] });
  }
  assert.deepEqual(MODELS.video.map((m) => [m.id, m.name]), [
    ['minimax-video-h3', 'MiniMax-Video-H3'],
    ['minimax-video-h3-highspeed', 'MiniMax-Video-H3-Highspeed'],
    ['minimax-video-h3-lite', 'MiniMax-Video-H3-Lite'],
    ['minimax-video-h3-max', 'MiniMax-Video-H3-Max'],
    ['minimax-video-v2.3', 'MiniMax-Video-v2.3'],
    ['minimax-video-v2.3-fast', 'MiniMax-Video-v2.3-fast'],
    ['kling-video-v4-flash', 'Kling-Video-v4-flash'],
    ['kling-video-v4', 'Kling-Video-v4'],
    ['kling-video-v3', 'Kling-Video-v3'],
    ['kling-video-v3-omni', 'Kling-Video-v3-omni'],
    ['kling-video-v3-turbo', 'Kling-Video-v3-turbo'],
    ['kling-video-o1', 'Kling-Video-O1'],
    ['kling-video-v2.6', 'Kling-Video-V2.6'],
    ['kling-video-v2.5-turbo', 'Kling-Video-V2.5-turbo'],
    ['kling-video-motion-control-v3.0', 'Kling-Video-Motion-Control-V3.0'],
    ['kling-video-motion-control-v2.6', 'Kling-Video-Motion-Control-V2.6'],
    ['pixverse-video-v7', 'PixVerse-Video-v7'],
    ['pixverse-video-v6.0', 'PixVerse-Video-v6'],
    ['pixverse-video-v6.0-max', 'PixVerse-Video-v6-max'],
    ['pixverse-video-c1', 'PixVerse-Video-c1'],
    ['pixverse-video-v5.6', 'PixVerse-Video-v5.6'],
    ['vidu-video-q4-preview', 'Vidu-Video-q4-preview'],
    ['vidu-video-q3-turbo', 'Vidu-Video-q3.0-turbo'],
    ['vidu-video-q3-pro', 'Vidu-Video-q3.0-pro'],
    ['vidu-video-q3', 'Vidu-Video-q3.0'],
    ['vidu-video-q2', 'Vidu-Video-q2.0'],
    ['vidu-video-q2-pro', 'Vidu-Video-q2.0-pro'],
    ['vidu-video-q2-turbo', 'Vidu-Video-q2.0-turbo'],
    ['magi-video-v2', 'MAGI-Video-v2'],
    ['wand-vega-motion-1.0-lite', 'WAND-Vega-Motion-1.0-Lite'],
    ['wand-vega-video-1.0-rtc', 'Vega RTC'],
    ['wand-vega-video-1.0-lite', 'WAND-Vega-Video-1.0-Lite'],
    ['hy-video-v1.5', 'hy-video-v1.5'],
    ['wand-vega-previs-1.0-pro', 'WAND-Vega-Previs-1.0-Pro'],
    ['wand-vega-previs-1.0-flash', 'WAND-Vega-Previs-1.0-Flash'],
    ['wand-vega-previs-1.0-lite', 'WAND-Vega-Previs-1.0-Lite'],
  ]);
  const videoSpec = (id) => MODELS.video.find((m) => m.id === id)?.spec;
  const h3 = videoSpec('minimax-video-h3');
  assert.deepEqual([h3.ratios, h3.seconds, h3.refs, h3.frames, h3.clip, h3.voice, h3.voiceNeedsVisual, h3.sizes, h3.defaultResolution],
    [['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], [4, 15], 9, true, 3, 3, true, ['768p', '2K'], '768p']);
  assert.deepEqual(h3.byMode.text, { ratios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], defaultRatio: '16:9' });
  assert.deepEqual(h3.byMode.first.ratios, []);
  assert.equal(h3.byMode.refs.defaultRatio, 'adaptive');
  assert.deepEqual([videoSpec('minimax-video-h3-max').seconds, videoSpec('minimax-video-h3-max').sizes], [[5, 15], ['480p', '768p']]);
  assert.equal(videoSpec('minimax-video-h3-lite').byMode.refs.ratioRequired, true);
  assert.equal(videoSpec('minimax-video-h3-lite').byMode.refs.defaultRatio, '16:9');
  assert.deepEqual([videoSpec('minimax-video-v2.3').only, videoSpec('minimax-video-v2.3').defaultSeconds, videoSpec('minimax-video-v2.3-fast').modes],
    [[6, 10], 6, ['first']]);
  const wand = videoSpec('wand-vega-video-1.0-lite');
  assert.deepEqual([wand.refs, wand.frames, wand.clip, wand.voice, wand.openUrl, wand.sizes, wand.defaultResolution],
    [9, true, 3, 3, ['image', 'video', 'audio'], ['768p', '1080p', '2K', '4K'], '768p']);
  assert.equal(videoModelSpec('wand-vega-video-1.0-lite', true).openUrl, undefined);
  assert.deepEqual([videoSpec('hy-video-v1.5').only, videoSpec('hy-video-v1.5').frames, videoSpec('hy-video-v1.5').byMode.first.ratios],
    [[5], 'first', []]);
  for (const id of ['wand-vega-previs-1.0-pro', 'wand-vega-previs-1.0-flash', 'wand-vega-previs-1.0-lite']) {
    const spec = videoSpec(id);
    const pro = id === 'wand-vega-previs-1.0-pro';
    assert.equal(spec.refs, 30);
    assert.equal(spec.untimed, true);
    assert.equal(Boolean(spec.reconstruct), pro);
    assert.ok(spec.openUrl.includes('image'));
    const linked = videoModelSpec(id, true);
    assert.equal(linked.refs, 30);
    assert.equal(linked.openUrl, undefined);
    assert.equal(Boolean(linked.reconstruct), pro);
  }
  assert.deepEqual([videoSpec('pixverse-video-v7').refs, videoSpec('pixverse-video-v7').clip, videoSpec('pixverse-video-v7').voice,
    videoSpec('pixverse-video-v7').seconds, videoSpec('pixverse-video-v7').sizes], [30, 5, 5, [3, 60], ['480p', '720p', '1080p', '2K']]);
  assert.equal(videoSpec('pixverse-video-v6.0-max').refs, 0);
  assert.deepEqual(videoSpec('pixverse-video-v5.6').only, [5, 8, 10]);
  assert.deepEqual([videoSpec('vidu-video-q4-preview').modes, videoSpec('vidu-video-q4-preview').sizes], [['first', 'refs'], ['540p', '720p', '1080p', '2K', '4K']]);
  assert.equal(videoSpec('vidu-video-q2-pro').byMode.refs.seconds[0], 0);
  assert.equal(videoSpec('vidu-video-q2-pro').clip, 1);
  assert.deepEqual([videoSpec('magi-video-v2').customRatios, videoSpec('magi-video-v2').seconds, videoSpec('magi-video-v2').sizes], [true, [4, 30], ['1080p']]);
  assert.deepEqual([videoSpec('wand-vega-motion-1.0-lite').untimed, videoSpec('wand-vega-motion-1.0-lite').targetSeconds, videoSpec('wand-vega-motion-1.0-lite').openUrl],
    [true, [30, 2700], ['image', 'video']]);
  assert.deepEqual([videoSpec('wand-vega-video-1.0-rtc').seconds, videoSpec('wand-vega-video-1.0-rtc').sizes, videoSpec('wand-vega-video-1.0-rtc').openUrl],
    [[4, 15], ['480p', '720p', '1080p'], ['image', 'video', 'audio']]);
  assert.equal(videoSpec('kling-video-motion-control-v3.0').control, true);
  assert.equal(videoSpec('kling-video-motion-control-v3.0').untimed, true);
  assert.equal(videoSpec('kling-video-v4').clip, 5);
  assert.equal(videoSpec('kling-video-v4').defaultResolution, '1080p');
  assert.equal(videoSpec('kling-video-v4').defaultSeconds, 10);
  assert.equal(videoSpec('kling-video-v2.6').only.length, 2);
  assert.deepEqual(MODELS.music.map((m) => [m.id, m.name]), [['minimax-music-v3.0', 'MiniMax-Music-v3.0'], ['minimax-music-v2.6', 'MiniMax-Music-v2.6'],
    ['mureka-music-v9', 'Mureka-Music-v9'], ['mureka-music-v9.5', 'Mureka-Music-v9.5']]);
  assert.deepEqual(MODELS.music.map((m) => m.spec), [MODELS.music[0].spec, MODELS.music[0].spec, MODELS.music[2].spec, MODELS.music[3].spec]);
  assert.deepEqual({ ...MODELS.music[0].spec }, { untimed: true, promptMax: 2000, lyrics: true, instrumental: true });
  assert.deepEqual({ ...MODELS.music[2].spec }, { untimed: true, promptMax: 1024, lyrics: true, instrumental: true, singer: true }, 'v9: no length setting');
  assert.deepEqual({ ...MODELS.music[3].spec }, { promptMax: 1024, lyrics: true, instrumental: true, singer: true }, 'v9.5: a length is asked of it');
  assert.deepEqual(tokenhub.takes, { music: ['lyrics', 'instrumental', 'singer', 'style', 'sample-rate', 'bitrate', 'watermark'] });
  assert.deepEqual(MODELS.sfx.map((m) => [m.id, m.name]), [['custom-model-ll-se-v2', 'Custom-Model-LL-SE-v2'], ['custom-model-ll-se-v3', 'Custom-Model-LL-SE-v3']]);
  assert.equal(MODELS.sfx[0].spec, undefined);
  assert.equal(MODELS.sfx[1].spec, undefined);
  const SPEECH = [
    ['minimax-speech-2.8-hd', 'MiniMax-Speech-2.8-HD'],
    ['minimax-speech-2.8-turbo', 'MiniMax-Speech-2.8-Turbo'],
    ['minimax-speech-2.6-hd', 'MiniMax-Speech-2.6-HD'],
    ['minimax-speech-2.6-turbo', 'MiniMax-Speech-2.6-Turbo'],
    ['minimax-speech-02-hd', 'MiniMax-Speech-02-HD'],
    ['minimax-speech-02-turbo', 'MiniMax-Speech-02-Turbo'],
  ];
  assert.deepEqual(MODELS.tts.map((m) => [m.id, m.name]), SPEECH, 'the 同步语音合成 guide\'s six models, its recommended 2.8-HD first');
  assert.ok(MODELS.tts.every((entry) => entry.spec === undefined));
  assert.deepEqual(MODELS.clone.map((m) => [m.id, m.name]), SPEECH, 'the speech models a clone speaks its preview and later lines with (its tts_model is any listed speech model)');
  assert.ok(MODELS.clone.every((entry) => entry.spec === undefined));
  assert.deepEqual(MODELS.design.map((m) => [m.id, m.name]), [['minimax-voice-design', 'MiniMax-Voice-Design']], 'the design-only model: it designs a voice from words, it does not speak a line');
  assert.equal(MODELS.design[0].spec, undefined);
  assert.deepEqual(MODELS.sts.map((m) => [m.id, m.name]), [['wand-dubbing-sts-v1', 'WAND-Dubbing-STS-V1']]);
  assert.equal(MODELS.sts[0].spec, undefined);
  assert.deepEqual(MODELS.asr.map((m) => [m.id, m.name]), [['wand-asr-v1', 'WAND-ASR-V1'], ['hy-asr-3.0-preview', 'Hy-ASR-3.0-Preview'], ['hy-asr-3.0', 'Hy ASR 3.0']]);
  assert.equal(MODELS.asr[0].spec, undefined);
  assert.deepEqual(MODELS.erase.map((m) => [m.id, m.name]), [
    ['wand-video-erase-1.0-lite', 'WAND-EraseVibe+ 1.0-Lite'], ['wand-video-erase-1.0-premium', 'WAND-EraseVibe+ 1.0-Premium'],
  ], 'lite first: the guide\'s default, quicker and cheaper');
  assert.deepEqual(MODELS.dub.map((m) => [m.id, m.name]), [['wand-video-dubbing', 'WAND-Video-Dubbing']]);
  assert.equal(MODELS.dub[0].spec, undefined);
  assert.deepEqual(MODELS.enhance.map((m) => [m.id, m.name]), [['wand-video-enhance-premium', 'WAND-Enhance+ Premium']]);
  assert.deepEqual(MODELS.transcode.map((m) => [m.id, m.name]), [['wand-video-transcode', 'WAND-Codec+ Transcode']]);
  assert.deepEqual(MODELS.color.map((m) => [m.id, m.name]), [['wand-video-enhance-color', 'WAND-Enhance+ Color']]);
  assert.deepEqual(MODELS.privacy.map((m) => [m.id, m.name]), [['wand-video-privacy-mask', 'WAND-Vega-VL Privacy Mask']]);
  assert.deepEqual(MODELS.interpolate.map((m) => [m.id, m.name]), [['wand-video-interpolate-frames', 'WAND-Enhance+ Interpolation']]);
  assert.deepEqual(MODELS.separate.map((m) => [m.id, m.name]), [['wand-audio-separate', 'WAND-Vega-Audio Separation']], 'the 人声背景声分离 guide\'s one model');
  assert.deepEqual(MODELS.denoise.map((m) => [m.id, m.name]), [['wand-audio-denoise', 'WAND-Vega-Audio Denoising']], 'the 音频降噪 guide\'s one model');
  for (const kind of ['enhance', 'transcode', 'color', 'privacy', 'interpolate', 'separate', 'denoise']) assert.equal(MODELS[kind][0].spec, undefined);
  assert.deepEqual(MODELS['image-repair'].map((m) => [m.id, m.name]), [['wand-image-repair', 'WAND-Enhance+ Image Repair']]);
  assert.deepEqual(MODELS['image-upscale'].map((m) => [m.id, m.name]), [['wand-image-super-resolution', 'WAND-Enhance+ Image Super-Resolution']]);
  assert.deepEqual(MODELS['image-outpaint'].map((m) => [m.id, m.name]), [['wand-image-outpainting', 'WAND-Vega-Image Outpainting']]);
  assert.deepEqual(MODELS.cutout.map((m) => [m.id, m.name]), [['wand-image-cutout-1.0-lite', 'WAND-Vega-Image Cutout 1.0-Lite'],
    ['wand-image-cutout-1.0-flash', 'WAND-Vega-Image Cutout 1.0-Flash']]);
  assert.deepEqual(MODELS['image-erase'].map((m) => [m.id, m.name]), [['wand-image-erase-1.0', 'WAND-Image-Erase-1.0 Agent']]);
  assert.deepEqual(MODELS['image-beauty'].map((m) => [m.id, m.name]), [['wand-image-beauty-1.0', 'WAND-Image-Beauty-1.0 Agent']]);
  for (const kind of ['image-repair', 'image-upscale', 'image-outpaint', 'cutout', 'image-erase', 'image-beauty']) assert.equal(MODELS[kind][0].spec, undefined);
  assert.deepEqual(tokenhub.verbs, ['voice', 'image', 'video', 'tts', 'sts', 'clone', 'design', 'music', 'sfx', 'asr', 'erase', 'dub', 'enhance', 'transcode', 'color', 'privacy', 'interpolate', 'separate', 'denoise', 'image-repair', 'image-upscale', 'image-outpaint', 'cutout', 'image-erase', 'image-beauty']);
  assert.equal(tokenhub.speechFormat, 'mp3');
  assert.equal(tokenhub.clones, true);
  assert.equal(tokenhub.stsVoices, true);
  assert.equal(tokenhub.modelSpec('video', 'wand-vega-video-1.0-lite').refs, 9);
  assert.equal(tokenhub.modelSpec('video', 'wand-vega-previs-1.0-pro').reconstruct, true);
  assert.equal(tokenhub.modelSpec('video', 'wand-vega-previs-1.0-flash').reconstruct, undefined);
  assert.equal(tokenhub.modelSpec('video', 'wand-vega-previs-1.0-pro').refs, 30);
  assert.equal(tokenhub.modelSpec('video', 'minimax-video-h3').refs, 9);
  assert.equal(tokenhub.modelSpec('image', 'wand-vega-image-pro'), undefined);
  assert.equal(tokenhub.modelSpec('image', 'hy-image-v3'), undefined);
  assert.equal(tokenhub.modelSpec('image', 'hy-image-v3.5-preview'), undefined);
});

test('the service links its key page, billing and the OpenFilm-tagged pricing page', () => {
  assert.equal(tokenhub.keysUrl, 'https://console.cloud.tencent.com/tokenhub/apikey');
  assert.equal(tokenhub.billingUrl, 'https://console.cloud.tencent.com/tokenhub');
  assert.equal(tokenhub.pricingUrl, 'https://cloud.tencent.com/document/product/1823/130055?platform=github-openfilm');
});

test('each model is sent to its guide\'s generation and task addresses', () => {
  for (const model of MODELS.image.slice(0, 4)) {
    assert.equal(routeOf(model.id).path, '/v1/wand/vega-images/generations');
    assert.equal(routeOf(model.id).query, '/v1/wand/vega-images/tasks/');
    assert.equal(routeOf(model.id).kind, 'image');
  }
  assert.deepEqual(routeOf('hy-image-v3'), {
    path: '/v1/wand/hunyuan-image/v3-generation', query: '', kind: 'image',
  });
  assert.deepEqual(routeOf('hy-image-v3.5-preview'), {
    path: '/v1/wand/hunyuan-image/v35-generation', query: '', kind: 'image',
  });
  assert.deepEqual(routeOf('hy-image-v3.5'), {
    path: '/v1/wand/hunyuan-image/generation', query: '', kind: 'image',
  });
  assert.deepEqual(routeOf('vidu-image-q2'), {
    path: '/v1/wand/vidu-image/generation', query: '/v1/wand/vidu-image/tasks/', kind: 'image',
  });
  for (const id of ['seedream-image-v5.5', 'seedream-image-v5.0-pro', 'seedream-image-v5.0-flash', 'seedream-image-v5.0-lite']) {
    assert.deepEqual(routeOf(id), { path: '/v1/wand/si-image/generation', query: '', kind: 'image' });
  }
  for (const id of ['kling-image-v3', 'kling-image-o1', 'kling-image-v3-omni']) {
    assert.deepEqual(routeOf(id), { path: '/v1/wand/kling-image/generation', query: '/v1/wand/kling-image/tasks/', kind: 'image' });
  }
  assert.deepEqual(routeOf('kling-image-v4'), {
    path: '/v1/wand/kling-image/image-generation', query: '/v1/wand/kling-image/tasks/', kind: 'image',
  });
  assert.deepEqual(routeOf('kling-image-v4-long'), {
    path: '/v1/wand/kling-image/long-image-generation', query: '/v1/wand/kling-image/tasks/', kind: 'image',
  });
  assert.deepEqual(routeOf('hidream-image-o1-1.5'), {
    path: '/v1/wand/hidream-image/images/generations', query: '', kind: 'image',
  });
  assert.deepEqual(routeOf('hidream-image-o1-1.5-edit'), {
    path: '/v1/wand/hidream-image/images/edits', query: '', kind: 'image',
  });
  for (const id of ['minimax-image-h3', 'minimax-image-h3-highspeed']) {
    assert.deepEqual(routeOf(id), { path: '/v1/wand/minimax-image/generation', query: '', kind: 'image' });
  }
  assert.deepEqual(routeOf('minimax-video-h3'), {
    path: '/v1/wand/minimax-video-v2/generation', query: '/v1/wand/minimax-video-v2/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('wand-vega-video-1.0-lite'), {
    path: '/v1/wand/vega-videos/tasks', query: '/v1/wand/vega-videos/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('hy-video-v1.5'), {
    path: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/', kind: 'video',
  });
  for (const id of ['wand-vega-previs-1.0-pro', 'wand-vega-previs-1.0-flash', 'wand-vega-previs-1.0-lite']) {
    assert.deepEqual(routeOf(id), { path: '/v1/wand/videos/previs', query: '/v1/wand/videos/previs/query', kind: 'video' });
  }
  assert.deepEqual(routeOf('minimax-video-v2.3'), { path: '/v1/wand/minimax-video/generation', query: '/v1/wand/minimax-video/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('minimax-video-h3-max'), { path: '/v1/wand/minimax-video-v2/generation', query: '/v1/wand/minimax-video-v2/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('kling-video-v4'), { path: '/v1/wand/kling/text-to-video', query: '/v1/wand/kling/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('kling-video-v3-omni'), { path: '/v1/wand/kling/omni-video', query: '/v1/wand/kling/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('kling-video-motion-control-v3.0'), { path: '/v1/wand/kling/motion-control', query: '/v1/wand/kling/tasks/', kind: 'video' });
  for (const id of ['pixverse-video-v7', 'pixverse-video-v6.0', 'pixverse-video-v6.0-max', 'pixverse-video-c1', 'pixverse-video-v5.6']) {
    assert.deepEqual(routeOf(id), { path: '/v1/wand/pixverse/text-to-video', query: '/v1/wand/pixverse/tasks/', kind: 'video' });
  }
  assert.deepEqual(routeOf('vidu-video-q3-turbo'), { path: '/v1/wand/vidu/text-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('vidu-video-q4-preview'), { path: '/v1/wand/vidu/image-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('vidu-video-q3'), { path: '/v1/wand/vidu/reference-to-video', query: '/v1/wand/vidu/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('magi-video-v2'), { path: '/v1/wand/magi-video/generation', query: '/v1/wand/magi-video/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('wand-vega-motion-1.0-lite'), { path: '/v1/wand/vega-motion', query: '/v1/wand/vega-motion/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('wand-vega-video-1.0-rtc'), { path: '/v1/wand/vega-videos-rtc/generation/async', query: '/v1/wand/vega-videos-rtc/tasks/', kind: 'video' });
  assert.deepEqual(routeOf('minimax-music-v3.0'), {
    path: '/v1/wand/minimax-music/generation', query: '', kind: 'music',
  });
  assert.deepEqual(routeOf('minimax-music-v2.6'), {
    path: '/v1/wand/minimax-music/generation', query: '', kind: 'music',
  });
  /* Mureka's own address is its lyrics way; its other two are chosen by how the song is made (makeMureka) */
  for (const model of ['mureka-music-v9', 'mureka-music-v9.5']) {
    assert.deepEqual(routeOf(model), { path: '/v1/wand/mureka-music/generation', query: '', kind: 'music' });
  }
  for (const model of MODELS.sfx) {
    assert.deepEqual(routeOf(model.id), { path: '/v1/wand/ll-music/generation', query: '', kind: 'sfx' });
  }
  for (const model of MODELS.tts) {
    assert.deepEqual(routeOf(model.id), {
      path: '/v1/wand/minimax-tts/sync_tts', query: '', kind: 'tts',
    }, `${model.id} shares the 同步语音合成 address`);
  }
  assert.deepEqual(routeOf('minimax-voice-design'), {
    path: '/v1/wand/minimax-tts/sync_design', query: '', kind: 'design',
  });
  assert.deepEqual(routeOf('wand-dubbing-sts-v1'), {
    path: '/v1/wand/dubbing/async_generation', query: '/v1/wand/dubbing/tasks/', kind: 'sts',
  });
  assert.deepEqual(routeOf('wand-asr-v1'), {
    path: '/v1/wand/asrproxy/sync_transcribe', query: '', kind: 'asr',
  });
  assert.deepEqual(routeOf('hy-asr-3.0-preview'), {
    path: '/v1/wand/asrproxy/sync_transcribe', query: '', kind: 'asr',
  }, 'Hy-ASR-3.0-Preview is the WAND sync endpoint under its own name');
  assert.deepEqual(routeOf('hy-asr-3.0'), {
    path: '/v1/tenlai/asrproxy/hy/sentence_recognition', query: '', kind: 'asr',
  });
  for (const model of MODELS.erase) {
    assert.deepEqual(routeOf(model.id), { path: '/v1/wand/tool/video-erase', query: '/v1/wand/tool/video-erase/tasks/', kind: 'erase' });
  }
  assert.deepEqual(routeOf('wand-video-dubbing'), { path: '/v1/wand/tool/dubbing', query: '/v1/wand/tool/dubbing/tasks/', kind: 'dub' });
  assert.deepEqual(routeOf('wand-video-enhance-premium'), { path: '/v1/wand/tool/video-enhance-premium', query: '/v1/wand/tool/video-enhance-premium/tasks/', kind: 'enhance' });
  assert.deepEqual(routeOf('wand-video-transcode'), { path: '/v1/wand/tool/video-transcode', query: '/v1/wand/tool/video-transcode/tasks/', kind: 'transcode' });
  assert.deepEqual(routeOf('wand-video-enhance-color'), { path: '/v1/wand/tool/video-enhance-color', query: '/v1/wand/tool/video-enhance-color/tasks/', kind: 'color' });
  assert.deepEqual(routeOf('wand-video-privacy-mask'), { path: '/v1/wand/tool/video-privacy-mask', query: '/v1/wand/tool/video-privacy-mask/tasks/', kind: 'privacy' });
  assert.deepEqual(routeOf('wand-video-interpolate-frames'), { path: '/v1/wand/tool/video-interpolate-frames', query: '/v1/wand/tool/video-interpolate-frames/tasks/', kind: 'interpolate' });
  assert.deepEqual(routeOf('wand-audio-separate'), { path: '/v1/wand/tool/audio-separate', query: '/v1/wand/tool/audio-separate/tasks/', kind: 'separate' });
  assert.deepEqual(routeOf('wand-audio-denoise'), { path: '/v1/wand/tool/audio-denoise', query: '/v1/wand/tool/audio-denoise/tasks/', kind: 'denoise' });
  assert.deepEqual(routeOf('wand-image-repair'), { path: '/v1/wand/tool/image-repair', query: '/v1/wand/tool/image-repair/tasks/', kind: 'image-repair' });
  assert.deepEqual(routeOf('wand-image-super-resolution'), { path: '/v1/wand/tool/image-super-resolution', query: '/v1/wand/tool/image-super-resolution/tasks/', kind: 'image-upscale' });
  assert.deepEqual(routeOf('wand-image-outpainting'), { path: '/v1/wand/tool/image-outpainting', query: '/v1/wand/tool/image-outpainting/tasks/', kind: 'image-outpaint' });
  for (const model of ['wand-image-cutout-1.0-lite', 'wand-image-cutout-1.0-flash']) {
    assert.deepEqual(routeOf(model), { path: '/v1/wand/tool/image-cutout', query: '/v1/wand/tool/image-cutout/tasks/', kind: 'image-cutout' });
  }
  assert.deepEqual(routeOf('wand-image-erase-1.0'), { path: '/v1/wand/tool/image-erase-1.0', query: '/v1/wand/tool/image-erase-1.0/tasks/', kind: 'image-erase' });
  assert.deepEqual(routeOf('wand-image-beauty-1.0'), { path: '/v1/wand/tool/image-beauty-1.0', query: '/v1/wand/tool/image-beauty-1.0/tasks/', kind: 'image-beauty' });
  assert.throws(() => routeOf('unknown-model'), /has no model/);
  assert.throws(() => routeOf('minimax-music-v1'), /has no model/);
  assert.throws(() => routeOf('mureka-music-v10'), /has no model/);
  assert.throws(() => routeOf('custom-model-ll-mg-v2'), /has no model/);
  assert.throws(() => routeOf('custom-model-ll-se-v1'), /has no model/);
  assert.throws(() => routeOf('minimax-speech-2.5-hd'), /has no model/);
  assert.throws(() => routeOf('tenlai-tts-v1.0'), /has no model/);
  assert.throws(() => routeOf('wand-dubbing-clone'), /has no model/);
  assert.throws(() => routeOf('hy-asr-3.0-pro'), /has no model/);
  assert.throws(() => routeOf('tenlai-asr-v1.0'), /has no model/);
});

test('image: a WAND-Vega job kept with the run is waited for on resume instead of submitted again', async () => {
  seen.length = 0;
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.url.pathname === '/v1/wand/vega-images/tasks/job-kept'
    ? [200, { task_id: 'job-kept', status: 'completed', request_id: 'req-kept', data: [{ url: `${base}/made.png` }] }] : [404, {}];
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'kept', size: '1024x1024' }, ctx({ model: 'wand-vega-image-pro', resume: { task: 'job-kept' } }));
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), ['GET /v1/wand/vega-images/tasks/job-kept', 'GET /made.png'], 'no submission was made');
  assert.equal(result.files[0].path, 'assets/image/kept.png');
});

test('a text-to-image job is submitted, waited for and landed', async () => {
  seen.length = 0;
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'job-1', request_id: 'req-1' }]
    : [200, { task_id: 'job-1', status: 'completed', request_id: 'req-2', data: [{ url: `${base}/made.png` }] }];
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'light', size: '1024x1024' }, ctx({ model: 'wand-vega-image-pro' }));
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/vega-images/generations');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(seen[0].body, { model: 'wand-vega-image-pro', prompt: 'a lighthouse', size: '1024x1024' });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/v1/wand/vega-images/tasks/job-1');
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.equal(result.files[0].path, 'assets/image/light.png');
  assert.equal(Buffer.from(result.files[0].bytes).toString('hex'), '89504e47');
  assert.equal(result.index[0].kind, 'image');
  assert.equal(result.index[0].from.model, 'wand-vega-image-pro');
  assert.equal(result.receipt.provider, 'tokenhub');
  assert.equal(result.receipt.src, 'assets/image/light.png');
});

test('--size 1k/2k/4k and --ratio become the WxH size the guide takes', async () => {
  answeredJob();
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'a', size: '1k', ratio: '1:1' }, 'wand-vega-image-pro'),
    { model: 'wand-vega-image-pro', prompt: 'a', size: '1024x1024' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'b', size: '2k', ratio: '16:9' }, 'wand-vega-image-pro'),
    { model: 'wand-vega-image-pro', prompt: 'a', size: '2728x1536' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'c', size: '4k', ratio: '9:16' }, 'wand-vega-image-pro'),
    { model: 'wand-vega-image-pro', prompt: 'a', size: '3072x5464' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'd', size: '1k' }, 'wand-vega-image-pro'),
    { model: 'wand-vega-image-pro', prompt: 'a', size: '1024x1024' }, 'a size without a shape is square');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'e' }, 'wand-vega-image-pro'),
    { model: 'wand-vega-image-pro', prompt: 'a' }, 'neither size nor shape: no size field');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'f', ratio: '21:9' }, 'wand-vega-image-lite'),
    { model: 'wand-vega-image-lite', prompt: 'a', size: '1568x672' }, 'a shape without a size uses 1K');
});

test('reference pictures go in input[].content[] in order, as data URLs or the addresses a link gives', async () => {
  answeredJob();
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'a', ref: ['assets/image/a.png', 'assets/image/b.jpg'] }, 'wand-vega-image-pro'),
    { model: 'wand-vega-image-pro', prompt: 'a', input: [{ content: [
      { type: 'input_image', image_url: 'data:image/png;base64,AQID' },
      { type: 'input_image', image_url: 'data:image/jpeg;base64,AQID' },
    ] }] });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'b', ref: ['assets/image/a.png'] }, 'wand-vega-image-1.5-pro',
    { link: async (path) => `https://relay.example/${path}` }),
  { model: 'wand-vega-image-1.5-pro', prompt: 'a', input: [{ content: [
    { type: 'input_image', image_url: 'https://relay.example/assets/image/a.png' },
  ] }] });
});

test('more than ten reference pictures are refused before any request is sent', async () => {
  answeredJob();
  const refs = Array.from({ length: 11 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: refs }, ctx({ model: 'wand-vega-image-pro' })),
    /wand-vega-image-pro takes at most 10 reference pictures; 11 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('only png or jpeg references are accepted, before any request is sent', async () => {
  answeredJob();
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'webp', ref: ['assets/image/a.webp'] },
    ctx({ model: 'wand-vega-image-pro' })), /takes png or jpeg reference pictures/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('reference pictures larger than 20 MB are refused, before any request is sent', async () => {
  answeredJob();
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'big', ref: ['assets/image/a.png'] },
    ctx({ model: 'wand-vega-image-pro', read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })),
  /takes reference pictures of at most 20 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('a prompt longer than 32000 characters is refused before any request is sent', async () => {
  answeredJob();
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(32001), out: 'long' }, ctx({ model: 'wand-vega-image-pro' })),
    /takes prompts of at most 32000 characters; this one has 32001/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await tokenhub.run('image', { prompt: 'x'.repeat(32000), out: 'ok' }, ctx({ model: 'wand-vega-image-pro' }));
  assert.equal(seen[0].body.prompt.length, 32000);
});

test('polling waits through queued and in_progress until completed', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'job-wait', request_id: 'req-wait' }];
    asked += 1;
    return [200, { task_id: 'job-wait', status: asked === 1 ? 'queued' : asked === 2 ? 'in_progress' : 'completed',
      ...(asked > 2 ? { data: [{ url: `${base}/made.png` }] } : {}) }];
  };
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'wait' }, ctx({ model: 'wand-vega-image-pro' }));
  assert.equal(seen.filter((c) => c.url.pathname === '/v1/wand/vega-images/tasks/job-wait').length, 3,
    'queued, in_progress and completed were each asked at the task address');
  assert.equal(result.files[0].path, 'assets/image/wait.png');
});

test('failed, cancelled and incomplete tasks say why and keep the request id', async () => {
  for (const status of ['failed', 'cancelled', 'incomplete']) {
    reply = (call) => call.method === 'POST' ? [200, { task_id: `job-${status}`, request_id: 'req-submit' }]
      : [200, { task_id: `job-${status}`, status, request_id: 'req-bad',
        ...(status === 'failed' ? { error: { message: 'content review' } } : {}) }];
    await assert.rejects(tokenhub.run('image', { prompt: 'a', out: `no-${status}` }, ctx({ model: 'wand-vega-image-pro' })), (error) => {
      assert.match(error.message, status === 'failed' ? /could not make it: content review/ : new RegExp(`could not make it: ${status}`));
      assert.match(error.message, /req-bad/);
      assert.match(error.message, new RegExp(`job-${status}`));
      return true;
    });
  }
});

test('a submission without a task_id is refused with what the gateway said, not polled', async () => {
  seen.length = 0;
  reply = () => [200, { request_id: 'req-nope', message: 'quota exceeded' }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'nope' }, ctx({ model: 'wand-vega-image-pro' })), (error) => {
    assert.match(error.message, /did not take the request: quota exceeded/);
    assert.match(error.message, /req-nope/);
    return true;
  });
  assert.equal(seen.length, 1, 'no task was polled');
});

test('a completed task without a picture url says so instead of saving nothing', async () => {
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'job-empty', request_id: 'req-1' }]
    : [200, { task_id: 'job-empty', status: 'completed', request_id: 'req-2', data: [] }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'none' }, ctx({ model: 'wand-vega-image-pro' })),
    /answered without the image/);
});

test('a hand-off run gives the picture address instead of downloading it', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredJob();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a', out: 'hand' }, ctx({ model: 'wand-vega-image-lite', handOff: true }));
  assert.deepEqual(result.files, [{ path: 'assets/image/hand.png', url: `${base}/made.png`, type: 'image/png' }]);
  assert.equal(seen.length, 2, 'the picture was not downloaded');
});

/** A synchronous Hy-Image answer with the picture URL at /made.png. */
const answeredHyImage = (model, extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = () => model === 'hy-image-v3'
    ? [200, { id: 'hy-img-1', created: 1785125529, data: [{ url: `${base}/made.png` }], request_id: 'req-hy-img', tokenhub_usage: { total_tokens: 1024 }, ...extra }]
    : [200, { id: '1374200352-WandImage-e2e', object: 'image.chat.completion.chunk', created: 1789720599, model: 'HY-Image-3.5-preview-4090-Tob-v1.2', round: 0,
      choices: [{ index: 0, delta: { type: 'image', image: { url: `${base}/made.png`, width: 1024, height: 1024, source: 'generate', tool_call_id: 'generate@call_0' } }, finish_reason: null }],
      usage: { total_tokens: 20000 }, tokenhub_usage: { total_tokens: 20000 }, request_id: 'req-hy-img', ...extra }];
};
/** The POST body of one Hy-Image run. */
const hyBody = async (args, model, extra = {}) => {
  answeredHyImage(model);
  seen.length = 0;
  await tokenhub.run('image', args, ctx({ model, ...extra }));
  return seen[0].body;
};

test('image: Hy-Image-3.0 is one synchronous request to its guide\'s endpoint and lands the picture it answered', async () => {
  answeredHyImage('hy-image-v3');
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'hy30', ratio: '16:9', size: '1k' }, ctx({ model: 'hy-image-v3' }));
  assert.equal(seen.length, 2, 'one request was sent and the picture was downloaded, with no task polled');
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/made.png');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/hunyuan-image/v3-generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'hy-image-v3', prompt: 'a lighthouse', size: '1360x768' });
  assert.equal(result.files[0].path, 'assets/image/hy30.png');
  assert.equal(Buffer.from(result.files[0].bytes).toString('hex'), '89504e47');
  assert.deepEqual(result.index, [{ src: 'assets/image/hy30.png', kind: 'image', from: { mode: 'generate', prompt: 'a lighthouse', provider: 'tokenhub', model: 'hy-image-v3' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'hy-image-v3', src: 'assets/image/hy30.png' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('image: Hy-Image-3.0 defaults to 1K in the asked shape, makes 1K only with a note for a larger --size, and leaves size out when neither is asked', async () => {
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'a' }, 'hy-image-v3'), { model: 'hy-image-v3', prompt: 'a' });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'b', ratio: '21:9' }, 'hy-image-v3'), { model: 'hy-image-v3', prompt: 'a', size: '1560x664' });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'c', size: '1k' }, 'hy-image-v3'), { model: 'hy-image-v3', prompt: 'a', size: '1024x1024' }, 'a size without a shape is square');
  answeredHyImage('hy-image-v3');
  seen.length = 0;
  const clamped = await tokenhub.run('image', { prompt: 'a', out: 'clamped', size: '4k', ratio: '3:2' }, ctx({ model: 'hy-image-v3' }));
  assert.deepEqual(seen[0].body, { model: 'hy-image-v3', prompt: 'a', size: '1248x832' });
  assert.deepEqual(clamped.receipt.notes, ['hy-image-v3 makes 1K pictures only: 1k']);
});

test('image: Hy-Image-3.0 refuses a prompt longer than 8192 characters before any request is sent', async () => {
  answeredHyImage('hy-image-v3');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(8193), out: 'long' }, ctx({ model: 'hy-image-v3' })),
    /hy-image-v3 takes prompts of at most 8192 characters; this one has 8193/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await tokenhub.run('image', { prompt: 'x'.repeat(8192), out: 'ok' }, ctx({ model: 'hy-image-v3' }));
  assert.equal(seen[0].body.prompt.length, 8192);
});

test('image: Hy-Image-3.0 sends up to 3 reference pictures in images[] as data URLs or links, and refuses larger or other files before any request', async () => {
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'refs', ref: ['assets/image/a.png', 'assets/image/b.jpg'] }, 'hy-image-v3'),
    { model: 'hy-image-v3', prompt: 'a', images: [
      `data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
      `data:image/jpeg;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
    ] });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'linked', ref: ['assets/image/a.png'] }, 'hy-image-v3', { link: async (path) => `https://relay.example/${path}` }),
    { model: 'hy-image-v3', prompt: 'a', images: ['https://relay.example/assets/image/a.png'] });
  const many = Array.from({ length: 4 }, (_, i) => `assets/image/${i}.png`);
  answeredHyImage('hy-image-v3');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'hy-image-v3' })),
    /hy-image-v3 takes at most 3 reference pictures; 4 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'webp', ref: ['assets/image/a.webp'] }, ctx({ model: 'hy-image-v3' })), /takes png or jpeg reference pictures/);
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'big', ref: ['assets/image/a.png'] },
    ctx({ model: 'hy-image-v3', read: async () => new Uint8Array(10 * 1024 * 1024 + 1) })), /takes reference pictures of at most 10 MB/);
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'linked', ref: ['assets/image/a.png'] },
    ctx({ model: 'hy-image-v3', link: async () => 'file:///a.png' })), /needs a public http or https web address/);
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'linkbig', ref: ['assets/image/a.png'] },
    ctx({ model: 'hy-image-v3', link: async (path) => `https://relay.example/${path}`, inputSize: () => 10 * 1024 * 1024 + 1 })),
  /takes reference pictures of at most 10 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('image: Hy-Image-3.0 reads an error envelope as a refusal, an HTTP refusal by what it said, and a missing url as missing', async () => {
  reply = () => [200, { error: { type: 'invalid_request_error', code: 'content_filter', message: 'input moderation rejected', request_id: 'req-mod' } }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'mod' }, ctx({ model: 'hy-image-v3' })), (error) => {
    assert.match(error.message, /TokenHub could not make it: input moderation rejected \(req-mod\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [422, { error: { type: 'invalid_request_error', code: 'content_filter', message: 'output moderation rejected', request_id: 'req-out' } }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'out' }, ctx({ model: 'hy-image-v3' })), (error) => {
    assert.match(error.message, /could not make it: output moderation rejected/);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [400, { message: 'bad parameter' }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'bad' }, ctx({ model: 'hy-image-v3' })), /TokenHub answered 400: bad parameter/);
  reply = () => [200, { id: 'x', data: [] }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'none' }, ctx({ model: 'hy-image-v3' })), /answered without the image/);
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'account balance insufficient' }, request_id: 'req-bal' }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'bal' }, ctx({ model: 'hy-image-v3' })), (error) => error.code === 'balance');
  reply = () => [200, { error: 'content blocked', trace_id: 'trace-str', request_id: 'req-str' }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'str' }, ctx({ model: 'hy-image-v3' })), (error) => {
    assert.match(error.message, /TokenHub could not make it: content blocked \(trace-str, req-str\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
});

test('image: a hand-off Hy-Image run gives the picture address instead of downloading it', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredHyImage('hy-image-v3');
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a', out: 'hand' }, ctx({ model: 'hy-image-v3', handOff: true }));
  assert.deepEqual(result.files, [{ path: 'assets/image/hand.png', url: `${base}/made.png`, type: 'image/png' }]);
  assert.equal(seen.length, 1, 'the picture was not downloaded');
});

test('image: Hy-Image-3.5-preview sends one user messages turn to its guide\'s endpoint and lands the picture choices[0].delta.image.url names', async () => {
  answeredHyImage('hy-image-v3.5-preview');
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'hy35', ratio: '16:9', size: '2k' }, ctx({ model: 'hy-image-v3.5-preview' }));
  assert.equal(seen.length, 2, 'one request was sent and the picture was downloaded, with no task polled');
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/made.png');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/hunyuan-image/v35-generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'hy-image-v3.5-preview',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'a lighthouse' }] }], size: '2728x1536' });
  assert.equal(result.files[0].path, 'assets/image/hy35.png');
  assert.equal(Buffer.from(result.files[0].bytes).toString('hex'), '89504e47');
  assert.deepEqual(result.index, [{ src: 'assets/image/hy35.png', kind: 'image', from: { mode: 'generate', prompt: 'a lighthouse', provider: 'tokenhub', model: 'hy-image-v3.5-preview' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'hy-image-v3.5-preview', src: 'assets/image/hy35.png' });
});

test('image: Hy-Image-3.5-preview makes the asked shape at 1K, 2K or 4K via size, and leaves it out when neither is asked', async () => {
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'a' }, 'hy-image-v3.5-preview'),
    { model: 'hy-image-v3.5-preview', messages: [{ role: 'user', content: [{ type: 'text', text: 'a' }] }] });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'b', ratio: '21:9' }, 'hy-image-v3.5-preview'),
    { model: 'hy-image-v3.5-preview', messages: [{ role: 'user', content: [{ type: 'text', text: 'a' }] }], size: '1560x664' });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'c', size: '4k' }, 'hy-image-v3.5-preview'),
    { model: 'hy-image-v3.5-preview', messages: [{ role: 'user', content: [{ type: 'text', text: 'a' }] }], size: '4096x4096' });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'd', ratio: '9:16', size: '4k' }, 'hy-image-v3.5-preview'),
    { model: 'hy-image-v3.5-preview', messages: [{ role: 'user', content: [{ type: 'text', text: 'a' }] }], size: '3072x5456' });
});

test('image: Hy-Image-3.5-preview sends up to 20 references as image_url elements after the text, and refuses larger or other files before any request', async () => {
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'refs', ref: ['assets/image/a.png', 'assets/image/b.jpg'] }, 'hy-image-v3.5-preview'),
    { model: 'hy-image-v3.5-preview', messages: [{ role: 'user', content: [
      { type: 'text', text: 'a' },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}` } },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from([1, 2, 3]).toString('base64')}` } },
    ] }] });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'linked', ref: ['assets/image/a.png'] }, 'hy-image-v3.5-preview', { link: async (path) => `https://relay.example/${path}` }),
    { model: 'hy-image-v3.5-preview', messages: [{ role: 'user', content: [
      { type: 'text', text: 'a' },
      { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/a.png' } },
    ] }] });
  const many = Array.from({ length: 21 }, (_, i) => `assets/image/${i}.png`);
  answeredHyImage('hy-image-v3.5-preview');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'hy-image-v3.5-preview' })),
    /hy-image-v3\.5-preview takes at most 20 reference pictures; 21 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'webp', ref: ['assets/image/a.webp'] }, ctx({ model: 'hy-image-v3.5-preview' })), /takes png or jpeg reference pictures/);
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'big', ref: ['assets/image/a.png'] },
    ctx({ model: 'hy-image-v3.5-preview', read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /takes reference pictures of at most 20 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('image: Hy-Image-3.5-preview reads an error frame and an HTTP refusal as refusals, and a missing image URL as missing', async () => {
  reply = () => [200, { id: 'abc123', object: 'image.chat.completion.chunk', round: 0,
    choices: [{ index: 0, delta: {}, finish_reason: 'error' }],
    error: { type: 'invalid_request_error', code: 'content_filter', message: 'input moderation rejected', request_id: 'req-mod' } }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'mod' }, ctx({ model: 'hy-image-v3.5-preview' })), (error) => {
    assert.match(error.message, /TokenHub could not make it: input moderation rejected \(req-mod\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [422, { error: { type: 'invalid_request_error', code: 'content_filter', message: 'output moderation rejected', request_id: 'req-out' } }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'out' }, ctx({ model: 'hy-image-v3.5-preview' })), (error) => {
    assert.match(error.message, /could not make it: output moderation rejected/);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { id: 'x', choices: [{ index: 0, delta: {}, finish_reason: null }] }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'none' }, ctx({ model: 'hy-image-v3.5-preview' })), /answered without the image/);
});

/** A synchronous image answer with data[0].url at /made.png. */
const answeredFlat = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = () => [200, { created: 1787309367, data: [{ url: `${base}/made.png` }], request_id: 'req-flat', ...extra }];
};
/** A synchronous choices-style answer (choices[0].delta.image.url) at /made.png. */
const answeredChoices = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = () => [200, { id: 'hy-final-1', status: 'succeeded',
    choices: [{ index: 0, delta: { type: 'image', image: { url: `${base}/made.png`, width: 1024, height: 1024, seed: 7 } }, finish_reason: null }],
    request_id: 'req-hy-final', tokenhub_usage: { total_tokens: 20000 }, ...extra }];
};
/** A Vidu job that is submitted and succeeds with one creation. */
const answeredVidu = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.method === 'POST'
    ? [200, { task_id: 'vidu-1', state: 'created', request_id: 'req-vidu-1' }]
    : [200, { state: 'success', creations: [{ url: `${base}/made.png` }], request_id: 'req-vidu-2', ...extra }];
};
/** A Kling v3-family job that is submitted and succeeds with one picture. */
const answeredKling3 = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.method === 'POST'
    ? [200, { code: 0, message: 'SUCCEED', request_id: 'req-k1', data: { task_id: 'kling-1', task_status: 'submitted' } }]
    : [200, { code: 0, message: 'SUCCEED', request_id: 'req-k2', data: { task_id: 'kling-1', task_status: 'succeed',
      task_result: { images: [{ index: 0, url: `${base}/made.png` }] }, ...extra } }];
};
/** A Kling v4 / v4-long job that is submitted and succeeds with one picture. */
const answeredKling4 = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.method === 'POST'
    ? [200, { code: 0, message: 'SUCCEED', request_id: 'req-k1', data: { id: 'kling-v4-1', status: 'submitted', message: '' } }]
    : [200, { code: 0, message: 'SUCCEED', request_id: 'req-k2', data: [{ id: 'kling-v4-1', status: 'succeeded', message: '',
      outputs: [{ type: 'image', url: `${base}/made.png` }], ...extra }] }];
};

test('image: Hy-Image-3.5 sends task_type, one user messages turn (text then at most 5 references) and size to its own endpoint', async () => {
  answeredChoices();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'hy35f', ratio: '16:9', size: '2k' }, ctx({ model: 'hy-image-v3.5' }));
  assert.equal(seen.length, 2, 'one request was sent and the picture was downloaded, with no task polled');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/hunyuan-image/generation');
  assert.deepEqual(seen[0].body, { model: 'hy-image-v3.5', task_type: 'text2image',
    messages: [{ role: 'user', content: 'a lighthouse' }], size: '2728x1536' });
  assert.equal(result.files[0].path, 'assets/image/hy35f.png');
  assert.deepEqual(result.index, [{ src: 'assets/image/hy35f.png', kind: 'image',
    from: { mode: 'generate', prompt: 'a lighthouse', provider: 'tokenhub', model: 'hy-image-v3.5' } }]);
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'a' }, 'hy-image-v3.5'),
    { model: 'hy-image-v3.5', task_type: 'text2image', messages: [{ role: 'user', content: 'a' }] });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'b', ratio: '21:9' }, 'hy-image-v3.5'),
    { model: 'hy-image-v3.5', task_type: 'text2image', messages: [{ role: 'user', content: 'a' }], size: '1560x664' });
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'c', size: '4k' }, 'hy-image-v3.5'),
    { model: 'hy-image-v3.5', task_type: 'text2image', messages: [{ role: 'user', content: 'a' }], size: '2048x2048' },
    'Hy-Image-3.5 makes up to 2K, so 4K goes to 2K');
});

test('image: Hy-Image-3.5 sends references as an image2image messages turn, keeps the first 5 and notes the rest', async () => {
  assert.deepEqual(await hyBody({ prompt: 'a', out: 'refs', ref: ['assets/image/a.png', 'assets/image/b.jpg'] }, 'hy-image-v3.5'),
    { model: 'hy-image-v3.5', task_type: 'image2image', messages: [{ role: 'user', content: [
      { type: 'text', text: 'a' },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}` } },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from([1, 2, 3]).toString('base64')}` } },
    ] }] });
  answeredChoices();
  const many = Array.from({ length: 6 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'hy-image-v3.5' })),
    /hy-image-v3\.5 takes at most 5 reference pictures; 6 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('image: Vidu-Image-q2 is a job submitted with prompt, images, aspect_ratio and resolution, polled until success and landed', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'vidu-1', state: 'created', prompt: 'a lighthouse', request_id: 'req-vidu-1' }];
    asked += 1;
    return [200, { state: asked === 1 ? 'processing' : 'success', model: 'vidu-image-q2',
      ...(asked > 1 ? { creations: [{ url: `${base}/made.png` }] } : {}), request_id: 'req-vidu-2' }];
  };
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'vidu', ratio: '16:9', size: '2k' }, ctx({ model: 'vidu-image-q2' }));
  assert.equal(seen[0].url.pathname, '/v1/wand/vidu-image/generation');
  assert.deepEqual(seen[0].body, { model: 'vidu-image-q2', prompt: 'a lighthouse', aspect_ratio: '16:9', resolution: '2K' });
  const polls = seen.filter((c) => c.url.pathname === '/v1/wand/vidu-image/tasks/vidu-1');
  assert.equal(polls.length, 2, 'processing and success were each asked at the task address');
  assert.equal(polls[0].method, 'GET');
  assert.equal(polls[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(result.files[0].path, 'assets/image/vidu.png');
  assert.equal(result.index[0].from.model, 'vidu-image-q2');
});

test('image: Vidu-Image-q2 maps 1k/2k/4k to 1080p/2K/4K, sends up to 7 references (webp too) and refuses long prompts before any request', async () => {
  answeredVidu();
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'a', size: '1k' }, 'vidu-image-q2'),
    { model: 'vidu-image-q2', prompt: 'a', resolution: '1080p' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'b', size: '4k', ratio: '3:4' }, 'vidu-image-q2'),
    { model: 'vidu-image-q2', prompt: 'a', aspect_ratio: '3:4', resolution: '4K' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'c', ref: ['assets/image/a.png', 'assets/image/b.webp'] }, 'vidu-image-q2'),
    { model: 'vidu-image-q2', prompt: 'a', images: [
      `data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
      `data:image/webp;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
    ] });
  const many = Array.from({ length: 8 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'vidu-image-q2' })),
    /vidu-image-q2 takes at most 7 reference pictures; 8 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(2001), out: 'long' }, ctx({ model: 'vidu-image-q2' })),
    /vidu-image-q2 takes prompts of at most 2000 characters; this one has 2001/);
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'gif', ref: ['assets/image/a.gif'] }, ctx({ model: 'vidu-image-q2' })),
    /takes png, jpg, jpeg or webp reference pictures/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('image: a failed Vidu task says why and keeps the request id and task id', async () => {
  seen.length = 0;
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'vidu-fail', state: 'created', request_id: 'req-vf-1' }]
    : [200, { state: 'failed', request_id: 'req-vf-2', message: 'content review' }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'fail' }, ctx({ model: 'vidu-image-q2' })), (error) => {
    assert.match(error.message, /could not make it: content review/);
    assert.match(error.message, /req-vf-2/);
    assert.match(error.message, /vidu-fail/);
    return true;
  });
});

test('image: Seedream is one synchronous request with images and a WxH size built from the tier and shape, and lands data[0].url', async () => {
  answeredFlat();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'sd', ratio: '16:9', size: '2k' }, ctx({ model: 'seedream-image-v5.0-pro' }));
  assert.equal(seen.length, 2, 'one request was sent and the picture was downloaded, with no task polled');
  assert.equal(seen[0].url.pathname, '/v1/wand/si-image/generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(seen[0].body, { model: 'seedream-image-v5.0-pro', prompt: 'a lighthouse', size: '2728x1536' });
  assert.equal(result.files[0].path, 'assets/image/sd.png');
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'seedream-image-v5.0-pro', src: 'assets/image/sd.png' });
});

test('image: Seedream tiers make square sizes without a shape, lite makes 2K/3K/4K only and notes a lower tier, and references include webp/heic', async () => {
  answeredFlat();
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'a', size: '1k' }, 'seedream-image-v5.5'),
    { model: 'seedream-image-v5.5', prompt: 'a', size: '1024x1024' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'b', ratio: '21:9' }, 'seedream-image-v5.5'),
    { model: 'seedream-image-v5.5', prompt: 'a', size: '1568x672' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'c', ratio: '16:9', size: '1k' }, 'seedream-image-v5.0-lite'),
    { model: 'seedream-image-v5.0-lite', prompt: 'a', size: '2728x1536' }, 'v5.0-lite starts at 2K');
  seen.length = 0;
  const lit = await tokenhub.run('image', { prompt: 'a', out: 'd', size: '1k' }, ctx({ model: 'seedream-image-v5.0-lite' }));
  assert.deepEqual(seen[0].body, { model: 'seedream-image-v5.0-lite', prompt: 'a', size: '2048x2048' });
  assert.deepEqual(lit.receipt.notes, ['seedream-image-v5.0-lite makes 2K, 3K, 4K pictures only: 2k']);
  seen.length = 0;
  const pro = await tokenhub.run('image', { prompt: 'a', out: 'e', size: '4k', ratio: '1:1' }, ctx({ model: 'seedream-image-v5.5' }));
  assert.deepEqual(seen[0].body, { model: 'seedream-image-v5.5', prompt: 'a', size: '2048x2048' });
  assert.deepEqual(pro.receipt.notes, ['seedream-image-v5.5 makes 1K, 1.5K, 2K pictures only: 2k']);
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'f', ref: ['assets/image/a.png', 'assets/image/b.heic', 'assets/image/c.webp'] }, 'seedream-image-v5.5'),
    { model: 'seedream-image-v5.5', prompt: 'a', images: [
      `data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
      `data:image/heic;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
      `data:image/webp;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
    ] });
  const many = Array.from({ length: 15 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'seedream-image-v5.0-lite' })),
    /seedream-image-v5\.0-lite takes at most 14 reference pictures; 15 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(601), out: 'long' }, ctx({ model: 'seedream-image-v5.0-flash' })),
    /seedream-image-v5.0-flash takes prompts of at most 600 characters; this one has 601/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('image: Kling-Image-v3 is a job with image as bare Base64 (or a URL), aspect_ratio and resolution, waited for and landed', async () => {
  answeredKling3();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'k3', ref: ['assets/image/a.png'], ratio: '16:9', size: '2k' },
    ctx({ model: 'kling-image-v3' }));
  assert.equal(seen[0].url.pathname, '/v1/wand/kling-image/generation');
  assert.deepEqual(seen[0].body, { model: 'kling-image-v3', prompt: 'a lighthouse', image: 'AQID', aspect_ratio: '16:9', resolution: '2k' });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/v1/wand/kling-image/tasks/kling-1');
  assert.equal(result.files[0].path, 'assets/image/k3.png');
  assert.equal(result.index[0].from.model, 'kling-image-v3');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'linked', ref: ['assets/image/a.png'] }, 'kling-image-v3',
    { link: async (path) => `https://relay.example/${path}` }),
  { model: 'kling-image-v3', prompt: 'a', image: 'https://relay.example/assets/image/a.png' });
});

test('image: Kling-Image-o1 and v3-omni send image_list, keep the v3 only single reference, and make 1K/2K (v3-omni also 4K)', async () => {
  answeredKling3();
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'o1', ref: ['assets/image/a.png', 'assets/image/b.jpg'], ratio: '1:1', size: '1k' }, 'kling-image-o1'),
    { model: 'kling-image-o1', prompt: 'a', image_list: ['AQID', 'AQID'], aspect_ratio: '1:1', resolution: '1k' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'omni', size: '4k' }, 'kling-image-v3-omni'),
    { model: 'kling-image-v3-omni', prompt: 'a', resolution: '4k' });
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'v3many', ref: ['assets/image/a.png', 'assets/image/b.png'] }, ctx({ model: 'kling-image-v3' })),
    /kling-image-v3 takes at most 1 reference picture; 2 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(2501), out: 'long' }, ctx({ model: 'kling-image-o1' })),
    /kling-image-o1 takes prompts of at most 2500 characters; this one has 2501/);
});

test('image: Kling-Image-v4 sends contents and settings, waits for its data[] task and lands outputs[0].url', async () => {
  answeredKling4();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'k4', ref: ['assets/image/a.png'], ratio: '1:1', size: '2k' },
    ctx({ model: 'kling-image-v4' }));
  assert.equal(seen[0].url.pathname, '/v1/wand/kling-image/image-generation');
  assert.deepEqual(seen[0].body, { model: 'kling-image-v4',
    contents: [{ type: 'prompt', text: 'a lighthouse' }, { type: 'refer_image', url: 'AQID' }],
    settings: { resolution: '2k', aspect_ratio: '1:1' } });
  assert.equal(seen[1].url.pathname, '/v1/wand/kling-image/tasks/kling-v4-1');
  assert.equal(result.files[0].path, 'assets/image/k4.png');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'text' }, 'kling-image-v4'),
    { model: 'kling-image-v4', contents: [{ type: 'prompt', text: 'a' }] });
  answeredKling4();
  seen.length = 0;
  const low = await tokenhub.run('image', { prompt: 'a', out: 'low', size: '1k' }, ctx({ model: 'kling-image-v4' }));
  assert.deepEqual(seen[0].body.settings, { resolution: '2k' });
  assert.deepEqual(low.receipt.notes, ['kling-image-v4 makes 2K, 4K, 8K pictures only: 2k']);
  await assert.rejects(tokenhub.run('image', { prompt: 'a'.repeat(50001), out: 'long' }, ctx({ model: 'kling-image-v4' })),
    /kling-image-v4 takes prompts where 英文\/50000 \+ 非英文\/21000 is at most 1/);
});

test('image: Kling-Image-v4-long is the ecommerce detail page skill, needs 1 to 3 references, takes no aspect ratio and waits for outputs[0].url', async () => {
  answeredKling4();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a product page', out: 'klong', ref: ['assets/image/a.png'], ratio: '16:9', size: '1k' },
    ctx({ model: 'kling-image-v4-long' }));
  assert.equal(seen[0].url.pathname, '/v1/wand/kling-image/long-image-generation');
  assert.deepEqual(seen[0].body, { model: 'kling-image-v4-long',
    contents: [{ type: 'prompt', text: 'a product page' }, { type: 'refer_image', url: 'AQID' }],
    settings: { skill: 'ecommerce', resolution: '1k' } });
  assert.equal(result.files[0].path, 'assets/image/klong.png');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'noref' }, ctx({ model: 'kling-image-v4-long' })),
    /makes ecommerce detail page long images and needs 1 to 3 reference pictures/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('image: Kling failure, balance code and empty output are told apart', async () => {
  seen.length = 0;
  reply = (call) => call.method === 'POST' ? [200, { code: 0, message: 'SUCCEED', request_id: 'req-kf-1', data: { task_id: 'kling-fail', task_status: 'submitted' } }]
    : [200, { code: 0, request_id: 'req-kf-2', data: { task_id: 'kling-fail', task_status: 'failed', task_status_msg: 'content review' } }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'fail' }, ctx({ model: 'kling-image-v3' })), (error) => {
    assert.match(error.message, /could not make it: content review/);
    assert.match(error.message, /req-kf-2/);
    assert.match(error.message, /kling-fail/);
    return true;
  });
  reply = () => [429, { code: 1101, message: '账户欠费', request_id: 'req-bal' }];
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'bal' }, ctx({ model: 'kling-image-v4' })), (error) => error.code === 'balance');
  answerEmptyKling4();
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'empty' }, ctx({ model: 'kling-image-v4' })), /answered without the image/);
});
function answerEmptyKling4() {
  reply = (call) => call.method === 'POST' ? [200, { code: 0, message: 'SUCCEED', request_id: 'req-k1', data: { id: 'k4-empty', status: 'submitted' } }]
    : [200, { code: 0, message: 'SUCCEED', request_id: 'req-k2', data: [{ id: 'k4-empty', status: 'succeeded', outputs: [] }] }];
}

test('image: HiDream-O1-Image-1.5 is one synchronous request whose size is the preset of --ratio, and lands data[0].url', async () => {
  answeredFlat();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'hd', ratio: '3:2' }, ctx({ model: 'hidream-image-o1-1.5' }));
  assert.equal(seen.length, 2, 'one request was sent and the picture was downloaded, with no task polled');
  assert.equal(seen[0].url.pathname, '/v1/wand/hidream-image/images/generations');
  assert.deepEqual(seen[0].body, { model: 'hidream-image-o1-1.5', prompt: 'a lighthouse', size: '2496x1664' });
  assert.equal(result.files[0].path, 'assets/image/hd.png');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'auto' }, 'hidream-image-o1-1.5'),
    { model: 'hidream-image-o1-1.5', prompt: 'a' }, 'no ratio: no size, so the model chooses');
  seen.length = 0;
  const wide = await tokenhub.run('image', { prompt: 'a', out: 'wide', ratio: '21:9' }, ctx({ model: 'hidream-image-o1-1.5' }));
  assert.deepEqual(seen[0].body, { model: 'hidream-image-o1-1.5', prompt: 'a', size: '2560x1440' }, '21:9 has no preset and goes to the nearest, 16:9');
  assert.deepEqual(wide.receipt.notes, ['hidream-image-o1-1.5 makes 16:9, 9:16, 1:1, 4:3, 3:4, 3:2, 2:3 pictures only: 16:9']);
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(5001), out: 'long' }, ctx({ model: 'hidream-image-o1-1.5' })),
    /hidream-image-o1-1.5 takes prompts of at most 5000 characters; this one has 5001/);
});

test('image: HiDream-O1-Image-Edit-1.5 sends 1 to 6 references on the edits endpoint, and the text model refuses references', async () => {
  answeredFlat();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a red dress', out: 'hd-edit', ref: ['assets/image/a.png', 'assets/image/b.webp'], ratio: '16:9' },
    ctx({ model: 'hidream-image-o1-1.5-edit' }));
  assert.equal(seen[0].url.pathname, '/v1/wand/hidream-image/images/edits');
  assert.deepEqual(seen[0].body, { model: 'hidream-image-o1-1.5-edit', prompt: 'a red dress',
    images: [`data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
      `data:image/webp;base64,${Buffer.from([1, 2, 3]).toString('base64')}`], size: '2560x1440' });
  assert.equal(result.files[0].path, 'assets/image/hd-edit.png');
  const seven = Array.from({ length: 7 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: seven }, ctx({ model: 'hidream-image-o1-1.5-edit' })),
    /hidream-image-o1-1\.5-edit takes at most 6 reference pictures; 7 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'noref' }, ctx({ model: 'hidream-image-o1-1.5-edit' })),
    /edits pictures and needs 1 to 6 reference pictures/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  answeredFlat();
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'dropped', ref: ['assets/image/a.png'] }, ctx({ model: 'hidream-image-o1-1.5' })),
    /hidream-image-o1-1\.5 takes no reference pictures; 1 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'heic', ref: ['assets/image/a.heic'] }, ctx({ model: 'hidream-image-o1-1.5-edit' })),
    /takes png, jpg, jpeg, bmp, tiff, webp or gif reference pictures/);
});

test('image: MiniMax H3-Image is one synchronous request to generation or edits with aspect_ratio and area, and lands data[0].url', async () => {
  answeredFlat();
  seen.length = 0;
  const result = await tokenhub.run('image', { prompt: 'a lighthouse', out: 'mm', ratio: '16:9', size: '2k' }, ctx({ model: 'minimax-image-h3' }));
  assert.equal(seen.length, 2, 'one request was sent and the picture was downloaded, with no task polled');
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-image/generation');
  assert.deepEqual(seen[0].body, { model: 'minimax-image-h3', prompt: 'a lighthouse', aspect_ratio: '16:9', area: '2K' });
  assert.equal(result.files[0].path, 'assets/image/mm.png');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'refs', ref: ['assets/image/a.png'], size: '1k' }, 'minimax-image-h3'),
    { model: 'minimax-image-h3', prompt: 'a', images: [{ image_url: 'data:image/png;base64,AQID' }], area: '1K' });
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-image/edits', 'references go to the edits endpoint');
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'wide', ratio: '21:9', size: '4k' }, 'minimax-image-h3-highspeed'),
    { model: 'minimax-image-h3-highspeed', prompt: 'a', aspect_ratio: '21:9', area: '4K' });
  assert.deepEqual(await bodyFor({ prompt: 'a', out: 'plain' }, 'minimax-image-h3'), { model: 'minimax-image-h3', prompt: 'a' },
    'no ratio or size: neither aspect_ratio nor area');
});

test('image: MiniMax H3-Image refuses more than 16 references and long prompts before any request, and lets the edits endpoint land a hand-off link', async () => {
  answeredFlat();
  const many = Array.from({ length: 17 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'minimax-image-h3-highspeed' })),
    /minimax-image-h3-highspeed takes at most 16 reference pictures; 17 were given/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(32001), out: 'long' }, ctx({ model: 'minimax-image-h3' })),
    /minimax-image-h3 takes prompts of at most 32000 characters; this one has 32001/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredFlat();
  seen.length = 0;
  const hand = await tokenhub.run('image', { prompt: 'a', out: 'hand', ref: ['assets/image/a.png'] }, ctx({ model: 'minimax-image-h3', handOff: true }));
  assert.deepEqual(hand.files, [{ path: 'assets/image/hand.png', url: `${base}/made.png`, type: 'image/png' }]);
  assert.equal(seen.length, 1, 'the picture was not downloaded');
});

test('video: a text-to-video job is submitted with text, resolution, duration and ratio, waited for and landed', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'h3-text', request_id: 'req-1' }];
    return [200, { task: { id: 'h3-text', status: 'succeeded', content: { url: `${base}/made.mp4` }, duration: 6 }, request_id: 'req-2' }];
  };
  const result = await tokenhub.run('video', { out: 'clip', prompt: 'a lighthouse at dusk', duration: 6, resolution: '2K', 'aspect-ratio': '9:16' }, vctx());
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-video-v2/generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(JSON.parse(seen[0].raw), { model: 'minimax-video-h3',
    content: [{ type: 'text', text: 'a lighthouse at dusk' }], resolution: '2K', duration: 6, ratio: '9:16' });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/v1/wand/minimax-video-v2/tasks/h3-text');
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.equal(result.files[0].path, 'assets/video/clip.mp4');
  assert.equal(Buffer.from(result.files[0].bytes).toString(), 'mp4');
  assert.equal(result.index[0].src, 'assets/video/clip.mp4');
  assert.equal(result.index[0].kind, 'video');
  assert.equal(result.index[0].from.model, 'minimax-video-h3');
  assert.equal(result.index[0].from.resolution, '2K');
  assert.equal(result.receipt.provider, 'tokenhub');
  assert.equal(result.receipt.model, 'minimax-video-h3');
  assert.equal(result.receipt.src, 'assets/video/clip.mp4');
  assert.equal(result.receipt.resolution, '2K');
  assert.equal(result.receipt.taskId, 'h3-text');
  assert.equal(result.receipt.hasAudio, true);
});

test('video: text-to-video defaults to 16:9 at 768P; lengths, resolutions and shapes outside the guide are refused', async () => {
  answeredVideo();
  assert.deepEqual(JSON.parse(await videoBody({ prompt: 'a', out: 'a' })),
    { model: 'minimax-video-h3', content: [{ type: 'text', text: 'a' }], resolution: '768P', duration: 5, ratio: '16:9' });
  seen.length = 0;
  for (const args of [{ duration: 2 }, { duration: 30 }]) {
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', ...args }, vctx()),
      /--duration: MiniMax-Video-H3 makes 4 to 15 second clips/);
  }
  for (const args of [{ 'aspect-ratio': 'adaptive' }, { 'aspect-ratio': '3:2' }]) {
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', ...args }, vctx()),
      /--aspect-ratio: MiniMax-Video-H3 makes 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 clips/);
  }
  assert.equal(seen.length, 0, 'nothing was submitted');
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'c', 'aspect-ratio': '9:16' })).ratio, '9:16');
});


test('video: --resolution maps to 768P or 2K; unsupported resolutions and shapes are refused', async () => {
  answeredVideo();
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'a', resolution: '2K' })).resolution, '2K');
  seen.length = 0;
  for (const res of ['1080p', '4K', '720p']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', resolution: res }, vctx()),
      new RegExp(`--resolution: MiniMax-Video-H3 makes 768p, 2K clips; ${res} is not one`));
  }
  for (const shape of ['3:2', '9:21', '2:3']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'aspect-ratio': shape }, vctx()),
      /--aspect-ratio: MiniMax-Video-H3 makes 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 clips/);
  }
  assert.equal(seen.length, 0, 'nothing was submitted');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'f', resolution: '2K', 'aspect-ratio': '3:4' }, vctx());
  assert.equal(result.receipt.resolution, '2K');
  assert.equal(result.receipt.notes, undefined);
});


test('video: --first-frame and --last-frame go as image_url elements with first_frame / last_frame roles and no ratio', async () => {
  answeredVideo();
  const body = JSON.parse(await videoBody({ prompt: 'between', out: 'f', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.jpg', duration: 8 }));
  assert.deepEqual(body, { model: 'minimax-video-h3', content: [
    { type: 'text', text: 'between' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AQID' }, role: 'last_frame' },
  ], resolution: '768P', duration: 8 });
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'between', out: 'g', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' }, vctx()),
    /--aspect-ratio: MiniMax-Video-H3 keeps the shape of the first frame|takes no aspect ratio for this kind of clip/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: references go as reference_image / reference_video / reference_audio roles, links or data URLs, ratio optional', async () => {
  answeredVideo();
  const body = JSON.parse(await videoBody({ prompt: 'p', out: 'r', 'input-reference': ['assets/image/a.png', 'assets/image/b.webp'],
    video: 'references/c.mp4', voice: 'assets/audio/line.mp3', duration: 10, 'aspect-ratio': '21:9' }));
  assert.deepEqual(body, { model: 'minimax-video-h3', content: [
    { type: 'text', text: 'p' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' }, role: 'reference_image' },
    { type: 'image_url', image_url: { url: 'data:image/webp;base64,AQID' }, role: 'reference_image' },
    { type: 'video_url', video_url: { url: 'data:video/mp4;base64,AQID' }, role: 'reference_video' },
    { type: 'audio_url', audio_url: { url: 'data:audio/mpeg;base64,AQID' }, role: 'reference_audio' },
  ], resolution: '768P', duration: 10, ratio: '21:9' });
  const asked = JSON.parse(await videoBody({ prompt: 'p', out: 'r2', 'input-reference': ['assets/image/a.png'], 'aspect-ratio': 'adaptive' }));
  assert.equal(asked.ratio, undefined, 'adaptive is the guide default for references: left out');
  const linked = JSON.parse(await videoBody({ prompt: 'p', out: 'r3', 'input-reference': ['assets/image/a.png'], video: 'c.mov', voice: 'v.wav' },
    { link: async (path) => `https://relay.example/${path}` }));
  assert.equal(linked.content[1].image_url.url, 'https://relay.example/assets/image/a.png');
  assert.equal(linked.content[2].video_url.url, 'https://relay.example/c.mov');
  assert.equal(linked.content[3].audio_url.url, 'https://relay.example/v.wav');
});

test('video: the guide\'s media types for data URLs: heic, quicktime and mpeg', async () => {
  answeredVideo();
  const body = JSON.parse(await videoBody({ prompt: 'p', out: 'm', 'input-reference': ['assets/image/a.heic'], video: 'c.mov', voice: 'v.mp3' }));
  assert.equal(body.content[1].image_url.url, 'data:image/heic;base64,AQID');
  assert.equal(body.content[2].video_url.url, 'data:video/quicktime;base64,AQID');
  assert.equal(body.content[3].audio_url.url, 'data:audio/mpeg;base64,AQID');
});

test('video: frames and references do not mix: the two forms are refused together', async () => {
  answeredVideo();
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'mix', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.png', video: 'references/c.mp4' }, vctx()),
  /--input-reference: MiniMax-Video-H3 takes frames or reference pictures, not both/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'mix2', 'first-frame': 'assets/image/a.png',
    'input-reference': 'assets/image/b.png' }, vctx()),
  /--input-reference: MiniMax-Video-H3 takes frames or reference pictures, not both/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: reference caps: 9 pictures, 3 clips, 3 recordings and 12 items in all are refused beyond; a recording needs a picture or clip; --audio is refused', async () => {
  answeredVideo();
  const refs = Array.from({ length: 10 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'capped', 'input-reference': refs }, vctx()),
    /--input-reference: MiniMax-Video-H3 takes at most 9 reference pictures; 10 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: ['1.mp4', '2.mp4', '3.mp4', '4.mp4'] }, vctx()), /accepts up to 3 clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: ['1.wav', '2.wav', '3.wav', '4.wav'] }, vctx()), /accepts up to 3 recordings/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': refs.slice(0, 9),
    video: ['1.mp4', '2.mp4', '3.mp4'], voice: '1.wav' }, vctx()), /at most 12 reference items in all \(9 pictures, 3 clips, 3 recordings\): 13 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: 'v.wav' }, vctx()), /needs a reference picture or clip alongside the recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', audio: 'line.wav' }, vctx()), /takes no recording for lips to follow/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const okay = await tokenhub.run('video', { prompt: 'a', out: 'ok', 'input-reference': refs.slice(0, 9) }, vctx());
  assert.equal(okay.index[0].from.refs.length, 9);
});


test('video: unsupported file types and oversized files are refused before any request is sent', async () => {
  answeredVideo();
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': ['assets/image/a.gif'] }, vctx()),
    /takes jpg, jpeg, png, webp, heic or heif pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: 'references/c.avi' }, vctx()), /takes mp4 or mov clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': ['assets/image/a.png'], voice: 'assets/audio/a.ogg' }, vctx()),
    /takes wav or mp3 recordings/);
  assert.equal(seen.length, 0);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': ['assets/image/a.png'] },
    vctx({ read: async () => new Uint8Array(30 * 1024 * 1024 + 1) })), /takes pictures of at most 30 MB/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: 'c.mp4' },
    vctx({ read: async () => new Uint8Array(50 * 1024 * 1024 + 1) })), /takes clips of at most 50 MB/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': ['assets/image/a.png'], voice: 'v.wav' },
    vctx({ read: async () => new Uint8Array(15 * 1024 * 1024 + 1) })), /takes recordings of at most 15 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: a prompt longer than 7000 characters is refused before any request is sent', async () => {
  answeredVideo();
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(7001), out: 'long' }, vctx()),
    /takes prompts of at most 7000 characters; this one has 7001/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const body = JSON.parse(await videoBody({ prompt: 'x'.repeat(7000), out: 'ok' }));
  assert.equal(body.content[0].text.length, 7000);
});

test('video: reference clips must be 2 to 15 s each and 15 s in all, checked before any request is sent', async () => {
  answeredVideo();
  const files = { 'references/long.mp4': mp4(10), 'references/short.mp4': mp4(1.2), 'references/eight.mp4': mp4(8), 'references/ok.mp4': mp4(9) };
  const read = async (p) => files[/** @type {keyof typeof files} */ (p)];
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'references/short.mp4' }, vctx({ read })),
    /takes reference clips of 2 to 15 s, and references\/short\.mp4 is 1\.2 s/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'references/long.mp4' }, vctx({ read: async () => mp4(16) })),
    /takes reference clips of 2 to 15 s, and references\/long\.mp4 is 16 s/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: ['references/long.mp4', 'references/eight.mp4'] }, vctx({ read })),
    /takes up to 15 s of reference video in all, and these are 18 s/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await tokenhub.run('video', { prompt: 'p', out: 'ok', video: 'references/ok.mp4' }, vctx({ read }));
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-video-v2/generation');
});

test('video: polling waits through queued and running until succeeded', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'h3-wait', request_id: 'req-wait' }];
    asked += 1;
    return [200, { task: { id: 'h3-wait', status: asked === 1 ? 'queued' : asked === 2 ? 'running' : 'succeeded',
      ...(asked > 2 ? { content: { url: `${base}/made.mp4` } } : {}) }, request_id: 'req-q' }];
  };
  const result = await tokenhub.run('video', { prompt: 'a lighthouse', out: 'wait' }, vctx());
  assert.equal(seen.filter((c) => c.url.pathname === '/v1/wand/minimax-video-v2/tasks/h3-wait').length, 3,
    'queued, running and succeeded were each asked at the task address');
  assert.equal(result.files[0].path, 'assets/video/wait.mp4');
});

test('video: failed, cancelled and expired tasks say why and keep the task and request ids', async () => {
  for (const status of ['failed', 'cancelled', 'expired']) {
    reply = (call) => {
      if (call.method === 'POST') return [200, { task_id: `h3-${status}`, request_id: 'req-submit' }];
      return [200, { task: { id: `h3-${status}`, status, ...(status === 'failed' ? { error: { code: '1026', message: 'content review' } } : {}) }, request_id: 'req-bad' }];
    };
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: `no-${status}` }, vctx()), (error) => {
      assert.match(error.message, status === 'failed' ? /could not make it: content review/ : new RegExp(`could not make it: ${status}`));
      assert.match(error.message, /req-bad/);
      assert.match(error.message, new RegExp(`h3-${status}`));
      return true;
    });
  }
});

test('video: a submission without a task_id is refused with what the gateway said, not polled', async () => {
  seen.length = 0;
  reply = () => [200, { request_id: 'req-nope', error: { type: 'invalid_request_error', message: 'ratio is required' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'nope' }, vctx()), (error) => {
    assert.match(error.message, /did not take the request: ratio is required/);
    assert.match(error.message, /req-nope/);
    return true;
  });
  assert.equal(seen.length, 1, 'no task was polled');
});

test('video: a succeeded task without a clip url says so instead of saving nothing', async () => {
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'h3-empty', request_id: 'req-1' }]
    : [200, { task: { id: 'h3-empty', status: 'succeeded', content: {} }, request_id: 'req-2' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'none' }, vctx()), /answered without the video/);
});

test('video: a hand-off run gives the clip address instead of downloading it', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredVideo({ duration: 6 });
  seen.length = 0;
  const result = await tokenhub.run('video', { prompt: 'a', out: 'hand', duration: 6 }, vctx({ handOff: true }));
  assert.deepEqual(result.files, [{ path: 'assets/video/hand.mp4', url: `${base}/made.mp4`, type: 'video/mp4' }]);
  assert.equal(seen.length, 2, 'the clip was not downloaded');
});

/** A run whose WAND-Vega-Video-1.0-Lite job is submitted and polled once to success. */
const answeredWandVideo = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/vega-videos/tasks') {
      return [201, { id: 'wand-v1', model: 'wand-vega-video-1.0-lite', status: 'queued' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/vega-videos/tasks/wand-v1') {
      return [200, { id: 'wand-v1', model: 'wand-vega-video-1.0-lite', status: 'succeeded',
        content: { video_url: `${base}/made.mp4`, ...extra } }];
    }
    return [404, {}];
  };
};
/** A WAND-Vega-Video-1.0-Lite or hy-video-v1.5 run's context; `link` gives project files web addresses as OpenFilm's service does. */
const wctx = (extra = {}) => vctx({ model: 'wand-vega-video-1.0-lite', ...extra });
/** The POST body of one WAND-Vega-Video-1.0-Lite or hy-video-v1.5 run. */
const wandBody = async (args, model = 'wand-vega-video-1.0-lite', extra = {}) => {
  seen.length = 0;
  await tokenhub.run('video', { out: 'clip', prompt: 'p', ...args }, wctx({ model, ...extra }));
  return seen[0].body;
};
/** A run whose hy-video-v1.5 job is submitted and polled once to success. */
const answeredHyVideo = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/hunyuan-video/generation') {
      return [200, { task_id: 'hy-v1', created: 1787108411, request_id: 'req-hy-submit' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/hunyuan-video/tasks/hy-v1') {
      return [200, { task_id: 'hy-v1', created: 1787108411, status: 'succeeded', error: null,
        videos: [{ url: `${base}/made.mp4`, audio_url: '', generate_info: '' }], tokenhub_usage: { total_tokens: 150000 }, request_id: 'req-hy-done', ...extra }];
    }
    return [404, {}];
  };
};
/** The web address a link gives in WAND's media tests. */
const relay = async (path) => `https://relay.example/${path}`;

test('video: WAND-Vega-Video-1.0-Lite text-to-video is submitted to the guide\'s endpoint, polled until succeeded and landed', async () => {
  answeredWandVideo();
  seen.length = 0;
  const checkpoints = [];
  const result = await tokenhub.run('video', { out: 'clip', prompt: 'a lighthouse at dusk', duration: 6, resolution: '1080p', 'aspect-ratio': '9:16' },
    wctx({ checkpoint: async (job) => checkpoints.push(job) }));
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/vega-videos/tasks');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'wand-vega-video-1.0-lite',
    content: [{ type: 'text', text: 'a lighthouse at dusk' }], resolution: '1080P', duration: 6, ratio: '9:16' });
  assert.deepEqual(checkpoints, [{ task: 'wand-v1' }]);
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/v1/wand/vega-videos/tasks/wand-v1');
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.equal(result.files[0].path, 'assets/video/clip.mp4');
  assert.equal(Buffer.from(result.files[0].bytes).toString(), 'mp4');
  assert.deepEqual(result.index, [{ src: 'assets/video/clip.mp4', kind: 'video', dur: 6, hasAudio: true, from: {
    mode: 'generate', prompt: 'a lighthouse at dusk', provider: 'tokenhub', model: 'wand-vega-video-1.0-lite', resolution: '1080p', sec: 6,
  } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'wand-vega-video-1.0-lite', src: 'assets/video/clip.mp4', dur: 6,
    hasAudio: true, resolution: '1080p', taskId: 'wand-v1' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('video: WAND-Vega-Video-1.0-Lite defaults to 768P, 5 s and adaptive ratio (left out); lengths outside 4 to 15 s are refused', async () => {
  answeredWandVideo();
  assert.deepEqual(await wandBody({ prompt: 'a', out: 'a' }),
    { model: 'wand-vega-video-1.0-lite', content: [{ type: 'text', text: 'a' }], resolution: '768P', duration: 5 });
  assert.equal((await wandBody({ prompt: 'a', out: 'd', 'aspect-ratio': 'adaptive' })).ratio, undefined, 'adaptive is the guide default: left out');
  seen.length = 0;
  for (const duration of [2, 30]) {
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', duration }, wctx()),
      /--duration: WAND-Vega-Video-1.0-Lite makes 4 to 15 second clips/);
  }
  await assert.rejects(tokenhub.run('video', { out: 'x' }, wctx()), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: WAND-Vega-Video-1.0-Lite resolutions and shapes are used as asked and others are refused', async () => {
  answeredWandVideo();
  assert.equal((await wandBody({ prompt: 'a', out: 'a', resolution: '768p' })).resolution, '768P');
  assert.equal((await wandBody({ prompt: 'a', out: 'b', resolution: '1080p' })).resolution, '1080P');
  assert.equal((await wandBody({ prompt: 'a', out: 'c', resolution: '4K' })).resolution, '4K');
  assert.equal((await wandBody({ prompt: 'a', out: 'e', 'aspect-ratio': '3:4' })).ratio, '3:4');
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', resolution: '720p' }, wctx()),
    /--resolution: WAND-Vega-Video-1.0-Lite makes 768p, 1080p, 2K, 4K clips; 720p is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'aspect-ratio': '1:2' }, wctx()),
    /--aspect-ratio: WAND-Vega-Video-1.0-Lite makes 21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive clips; 1:2 is not one/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'h', resolution: '2K', 'aspect-ratio': '16:9' }, wctx());
  assert.equal(result.receipt.resolution, '2K');
  assert.equal(result.index[0].from.resolution, '2K');
  assert.equal(result.receipt.notes, undefined);
});


test('video: WAND-Vega-Video-1.0-Lite frames and references go in content[] with their roles, through web addresses only', async () => {
  answeredWandVideo();
  const body = await wandBody({ prompt: 'between', out: 'f', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.jpg',
    duration: 8, 'aspect-ratio': '16:9' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(body, { model: 'wand-vega-video-1.0-lite', content: [
    { type: 'text', text: 'between' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/a.png' }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/b.jpg' }, role: 'last_frame' },
  ], resolution: '768P', duration: 8, ratio: '16:9' }, 'the guide takes an explicit ratio beside a frame');
  assert.deepEqual(await wandBody({ prompt: 'p', out: 'r', 'input-reference': ['assets/image/a.png', 'assets/image/b.png'],
    video: 'references/c.mp4', voice: 'assets/audio/line.mp3', duration: 10, 'aspect-ratio': '21:9' },
  'wand-vega-video-1.0-lite', { link: relay }), { model: 'wand-vega-video-1.0-lite', content: [
    { type: 'text', text: 'p' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/a.png' }, role: 'reference_image' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/b.png' }, role: 'reference_image' },
    { type: 'video_url', video_url: { url: 'https://relay.example/references/c.mp4' }, role: 'reference_video' },
    { type: 'audio_url', audio_url: { url: 'https://relay.example/assets/audio/line.mp3' }, role: 'reference_audio' },
  ], resolution: '768P', duration: 10, ratio: '21:9' });
  assert.equal((await wandBody({ prompt: 'p', out: 'r2', 'input-reference': ['assets/image/a.png'], 'aspect-ratio': 'adaptive' },
    'wand-vega-video-1.0-lite', { link: relay })).ratio, undefined, 'adaptive is the guide default for references: left out');
  const recorded = await tokenhub.run('video', { prompt: 'p', out: 'recorded', video: 'references/c.mp4', voice: 'assets/audio/line.mp3' },
    wctx({ link: relay }));
  assert.equal(recorded.index[0].from.clip, 'references/c.mp4');
  assert.equal(recorded.index[0].from.voice, 'assets/audio/line.mp3');
  seen.length = 0;
  for (const args of [
    { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' },
    { prompt: 'p', out: 'x', video: 'references/c.mp4', 'voice': 'v.wav' },
  ]) {
    await assert.rejects(tokenhub.run('video', args, wctx()), /reads pictures, clips and recordings from web addresses \(Base64 inline is not supported yet\).*with your own TokenHub key it cannot reach/);
  }
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' },
    wctx({ link: async () => 'file:///a.png' })), /needs a public http or https web address/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Video-1.0-Lite caps: 9 pictures, 3 clips, 3 recordings and 12 items in all are refused beyond; a recording needs a picture or clip; --audio is refused', async () => {
  answeredWandVideo();
  const refs = Array.from({ length: 10 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'capped', 'input-reference': refs }, wctx({ link: relay })),
    /--input-reference: WAND-Vega-Video-1.0-Lite takes at most 9 reference pictures; 10 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: ['1.mp4', '2.mp4', '3.mp4', '4.mp4'] }, wctx({ link: relay })),
    /--video: WAND-Vega-Video-1\.0-Lite accepts up to 3 reference clips; 4 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: ['1.wav', '2.wav', '3.wav', '4.wav'] }, wctx({ link: relay })),
    /--voice: WAND-Vega-Video-1\.0-Lite accepts up to 3 reference recordings; 4 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': refs.slice(0, 9),
    video: ['1.mp4', '2.mp4', '3.mp4'], voice: '1.wav' }, wctx({ link: relay })),
  /WAND-Vega-Video-1\.0-Lite takes at most 12 reference items in all.*13 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: 'v.wav' }, wctx({ link: relay })),
    /--voice: WAND-Vega-Video-1\.0-Lite needs a reference picture or clip alongside the recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', audio: 'line.wav' }, wctx({ link: relay })),
    /--audio: WAND-Vega-Video-1\.0-Lite takes no recording for lips to follow/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'last-frame': 'assets/image/b.png' }, wctx({ link: relay })),
    /--last-frame needs --first-frame/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: WAND-Vega-Video-1.0-Lite sends every content element with the role it was given', async () => {
  answeredWandVideo();
  const body = await wandBody({ prompt: 'p', out: 'mix', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    video: 'references/c.mp4' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(body.content.map((/** @type {any} */ c) => [c.type, c.role ?? null]),
    [['text', null], ['image_url', 'first_frame'], ['image_url', 'last_frame'], ['video_url', 'reference_video']]);
  const result = await tokenhub.run('video', { prompt: 'p', out: 'mix2', 'first-frame': 'assets/image/a.png',
    'input-reference': 'assets/image/c.png' }, wctx({ link: relay }));
  assert.equal(result.index[0].from.firstFrame, 'assets/image/a.png');
  assert.equal(result.index[0].from.refs[0], 'assets/image/c.png');
  assert.equal(result.receipt.notes, undefined);
});


test('video: WAND-Vega-Video-1.0-Lite polls through queued and running; failures and malformed answers say why with ids', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST') return [201, { id: 'wand-wait', model: 'wand-vega-video-1.0-lite', status: 'queued' }];
    asked += 1;
    return [200, { id: 'wand-wait', status: asked === 1 ? 'queued' : asked === 2 ? 'running' : 'succeeded',
      ...(asked > 2 ? { content: { video_url: `${base}/made.mp4` } } : {}) }];
  };
  const waited = await tokenhub.run('video', { prompt: 'a lighthouse', out: 'wait' }, wctx());
  assert.equal(seen.filter((c) => c.url.pathname === '/v1/wand/vega-videos/tasks/wand-wait').length, 3,
    'queued, running and succeeded were each asked at the task address');
  assert.equal(waited.files[0].path, 'assets/video/wait.mp4');

  seen.length = 0;
  reply = (call) => call.method === 'POST'
    ? [201, { id: 'wand-bad', model: 'wand-vega-video-1.0-lite', status: 'queued' }]
    : [200, { id: 'wand-bad', status: 'failed', error: { code: 'TaskTimeout', message: 'task timed out' }, request_id: 'req-bad' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'bad' }, wctx()), (error) => {
    assert.equal(error.message, 'TokenHub could not make it: task timed out (wand-bad, req-bad).');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.filter((c) => c.method === 'GET').length, 1, 'polled once, then stopped');

  seen.length = 0;
  reply = () => [200, { request_id: 'req-nope', error: { code: 'invalid_request_error', message: 'ratio is required' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'nope' }, wctx()), (error) => {
    assert.equal(error.message, 'TokenHub did not take the request: ratio is required (req-nope).');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.length, 1, 'no task was polled');

  reply = () => [400, { error: { code: 'invalid_request_error', message: 'bad parameter' }, request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'http' }, wctx()),
    /TokenHub could not make it: bad parameter \(req-400\)\./);
  reply = () => [429, { error: { code: '1101', message: 'Account in arrears (postpaid)' }, request_id: 'req-429' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'broke' }, wctx()), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'key' }, wctx()), /did not accept your key \(401\)/);

  reply = (call) => call.method === 'POST'
    ? [201, { id: 'wand-empty', model: 'wand-vega-video-1.0-lite', status: 'queued' }]
    : [200, { id: 'wand-empty', status: 'succeeded', content: {} }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'none' }, wctx()), /answered without the video/);

  answeredWandVideo();
  seen.length = 0;
  const handed = await tokenhub.run('video', { prompt: 'a', out: 'hand', duration: 6 }, wctx({ handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/video/hand.mp4', url: `${base}/made.mp4`, type: 'video/mp4' }]);
  assert.equal(seen.length, 2, 'the clip was not downloaded');
  assert.equal(handed.receipt.dur, 6, 'without the file the length asked is all that is known');
});

/** A run whose WAND-Vega-Previs job is submitted at `path`, asked about by POST and completed. */
const answeredPrevis = (extra = {}, submit = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && (call.url.pathname === '/v1/wand/videos/previs' || call.url.pathname === '/v1/wand/videos/previs/reconstruct')) {
      return [200, { task_id: 'previs-v1', request_id: 'req-previs-submit', ...submit }];
    }
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/videos/previs/query') {
      return [200, { status: 'success', video_url: `${base}/previs.mp4`, blender_url: 'https://cos.example/scene.blend',
        brief_url: 'https://cos.example/brief.md', ...extra }];
    }
    return [404, {}];
  };
};
/** A WAND-Vega-Previs run's context; `link` gives project files web addresses as OpenFilm's service does. */
const pctx = (extra = {}) => vctx({ model: 'wand-vega-previs-1.0-pro', ...extra });
/** The POST body of one WAND-Vega-Previs run. */
const previsBody = async (args, model = 'wand-vega-previs-1.0-pro', extra = {}) => {
  seen.length = 0;
  await tokenhub.run('video', { out: 'previs', prompt: 'p', ...args }, pctx({ model, ...extra }));
  return seen[0].body;
};

test('video: WAND-Vega-Previs submits one text element and settings.aspect_ratio, polls by POST with model and task_id, and lands the clip', async () => {
  answeredPrevis();
  seen.length = 0;
  const checkpoints = [];
  const result = await tokenhub.run('video', { out: 'previs', prompt: '一个机器人在雨夜街头慢慢走向镜头', 'aspect-ratio': '9:16' },
    pctx({ checkpoint: async (job) => checkpoints.push(job) }));
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/videos/previs');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'wand-vega-previs-1.0-pro',
    contents: [{ type: 'text', text: '一个机器人在雨夜街头慢慢走向镜头' }], settings: { aspect_ratio: '9:16' } });
  assert.deepEqual(checkpoints, [{ task: 'previs-v1' }]);
  assert.equal(seen[1].method, 'POST');
  assert.equal(seen[1].url.pathname, '/v1/wand/videos/previs/query');
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(seen[1].body, { model: 'wand-vega-previs-1.0-pro', task_id: 'previs-v1' });
  assert.equal(result.files[0].path, 'assets/video/previs.mp4');
  assert.deepEqual(result.files[0].bytes, new Uint8Array(PREVIS_MP4));
  assert.deepEqual(result.index, [{ src: 'assets/video/previs.mp4', kind: 'video', w: 1280, h: 720, dur: 6, hasAudio: false, from: {
    mode: 'generate', prompt: '一个机器人在雨夜街头慢慢走向镜头', provider: 'tokenhub', model: 'wand-vega-previs-1.0-pro', sec: 6,
  } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'wand-vega-previs-1.0-pro', src: 'assets/video/previs.mp4', dur: 6,
    width: 1280, height: 720, hasAudio: false, taskId: 'previs-v1', requestId: 'req-previs-submit',
    blenderUrl: 'https://cos.example/scene.blend', briefUrl: 'https://cos.example/brief.md' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('video: WAND-Vega-Previs leaves settings out when no shape is asked; duration, resolution and unsupported shapes are refused', async () => {
  answeredPrevis();
  assert.deepEqual(await previsBody({ prompt: 'a', out: 'a' }), { model: 'wand-vega-previs-1.0-pro',
    contents: [{ type: 'text', text: 'a' }] });
  for (const model of ['wand-vega-previs-1.0-flash', 'wand-vega-previs-1.0-lite']) {
    assert.deepEqual(await previsBody({ prompt: 'a', out: 'c' }, model), { model, contents: [{ type: 'text', text: 'a' }] });
  }
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'aspect-ratio': 'adaptive' }, pctx()), /--aspect-ratio: WAND-Vega-Previs-1\.0-Pro makes/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'aspect-ratio': '3:2' }, pctx()), /--aspect-ratio: WAND-Vega-Previs-1\.0-Pro makes/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', duration: 12 }, pctx()), /--duration: WAND-Vega-Previs-1\.0-Pro has no length setting/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', resolution: '1080p' }, pctx()), /--resolution: WAND-Vega-Previs-1\.0-Pro has no resolution setting/);
  await assert.rejects(tokenhub.run('video', { out: 'x' }, pctx()), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: WAND-Vega-Previs reference pictures go as image_url elements with public urls (up to 30), through web addresses only', async () => {
  answeredPrevis();
  const body = await previsBody({ prompt: '参考图片的人物造型', out: 'refs', 'input-reference': ['assets/image/a.png', 'assets/image/b.jpg'],
    'aspect-ratio': '16:9' }, 'wand-vega-previs-1.0-pro', { link: relay });
  assert.deepEqual(body, { model: 'wand-vega-previs-1.0-pro', contents: [
    { type: 'text', text: '参考图片的人物造型' },
    { type: 'image_url', url: 'https://relay.example/assets/image/a.png' },
    { type: 'image_url', url: 'https://relay.example/assets/image/b.jpg' },
  ], settings: { aspect_ratio: '16:9' } });
  const many = Array.from({ length: 31 }, (_, i) => `assets/image/${i}.png`);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'many', 'input-reference': many }, pctx({ link: relay })),
    /--input-reference: WAND-Vega-Previs-1\.0-Pro takes at most 30 reference pictures; 31 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, pctx()),
    /reads pictures, clips and recordings from web addresses \(Base64 inline is not supported yet\).*with your own TokenHub key it cannot reach/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, pctx({ link: async () => 'file:///a.png' })),
    /needs a public http or https web address/);
  for (const [args, message] of [
    [{ 'first-frame': 'assets/image/a.png' }, /--first-frame: WAND-Vega-Previs-1\.0-Pro takes reference pictures with --input-reference, not a first frame/],
    [{ 'last-frame': 'assets/image/b.png' }, /--last-frame: WAND-Vega-Previs-1\.0-Pro takes reference pictures with --input-reference, not frames/],
    [{ voice: 'assets/audio/line.mp3' }, /--voice: WAND-Vega-Previs-1\.0-Pro takes no recording/],
    [{ audio: 'line.wav' }, /--audio: WAND-Vega-Previs-1\.0-Pro takes no recording/],
  ]) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', ...args }, pctx({ link: relay })), message);
  }
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: WAND-Vega-Previs turns a wired clip into the Pro reconstruct job with a video_url element and refuses reference pictures alongside it', async () => {
  answeredPrevis();
  seen.length = 0;
  const result = await tokenhub.run('video', { prompt: '保持动作不变。', out: 'keep-motion', video: 'assets/街舞.mp4',
    'aspect-ratio': '9:16' }, pctx({ link: relay }));
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/videos/previs/reconstruct');
  assert.deepEqual(seen[0].body, { model: 'wand-vega-previs-1.0-pro', contents: [
    { type: 'text', text: '保持动作不变。' },
    { type: 'video_url', url: 'https://relay.example/assets/街舞.mp4' },
  ], settings: { aspect_ratio: '9:16' } });
  assert.equal(seen[1].url.pathname, '/v1/wand/videos/previs/query');
  assert.deepEqual(seen[1].body, { model: 'wand-vega-previs-1.0-pro', task_id: 'previs-v1' });
  assert.deepEqual(result.index, [{ src: 'assets/video/keep-motion.mp4', kind: 'video', w: 1280, h: 720, dur: 6, hasAudio: false, from: {
    mode: 'generate', prompt: '保持动作不变。', provider: 'tokenhub', model: 'wand-vega-previs-1.0-pro', sec: 6, clip: 'assets/街舞.mp4',
  } }]);
  assert.equal(result.receipt.notes, undefined);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'assets/街舞.mp4', 'input-reference': 'assets/image/a.png' }, pctx({ link: relay })),
    /--input-reference: WAND-Vega-Previs-1\.0-Pro turns a clip into a white model without reference pictures; give a clip or reference pictures, not both/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'assets/街舞.mp4' }, pctx()),
    /--video: WAND-Vega-Previs-1\.0-Pro reads pictures, clips and recordings from web addresses \(Base64 inline is not supported yet\).*with your own TokenHub key it cannot reach/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: ['assets/a.mp4', 'assets/b.mp4'] }, pctx({ link: relay })),
    /--video: WAND-Vega-Previs-1\.0-Pro takes 1 source clip: 2 were given/);
  for (const model of ['wand-vega-previs-1.0-flash', 'wand-vega-previs-1.0-lite']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'assets/街舞.mp4' }, pctx({ model, link: relay })),
      /--video: WAND-Vega-Previs-1\.0-(Flash|Lite) turns a clip into a white-model previs clip only in the Pro model/);
  }
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: WAND-Vega-Previs failed status and refusals say the guide\'s error_message and keep the task id', async () => {
  reply = (call) => {
    if (call.url.pathname === '/v1/wand/videos/previs') return [200, { task_id: 'previs-bad', request_id: 'req-bad' }];
    if (call.url.pathname === '/v1/wand/videos/previs/query') return [200, { status: 'failed', error_message: 'render failed', video_url: '' }];
    return [404, {}];
  };
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, pctx()), /could not make it: render failed \(previs-bad, req-bad\)/);
  reply = (call) => call.url.pathname === '/v1/wand/videos/previs' ? [409, { error: { message: 'previous task not success' } }] : [404, {}];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, pctx()), /could not make it: previous task not success/);
  reply = (call) => call.url.pathname === '/v1/wand/videos/previs'
    ? [200, { task_id: 'previs-none', request_id: 'req-none' }]
    : [200, { status: 'success', video_url: '' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, pctx()), /answered without the previs video/);
  reply = (call) => {
    if (call.url.pathname === '/v1/wand/videos/previs') return [200, { task_id: 'previs-resume' }];
    if (call.url.pathname === '/v1/wand/videos/previs/query') return [200, { status: 'success', video_url: `${process.env.OPENFILM_TOKENHUB_URL}/previs.mp4` }];
    return [404, {}];
  };
  seen.length = 0;
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, pctx({ resume: { task: 'previs-resume' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/videos/previs/query', 'a resumed run asks about its task instead of submitting it again');
  assert.deepEqual(seen[0].body, { model: 'wand-vega-previs-1.0-pro', task_id: 'previs-resume' });
  assert.equal(resumed.receipt.taskId, 'previs-resume');
});

test('video: a job kept with the run is waited for on resume instead of submitted again', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/vega-videos/tasks/kept-1'
    ? [200, { id: 'kept-1', status: 'succeeded', content: { video_url: `${base}/made.mp4` } }] : [404, {}];
  const result = await tokenhub.run('video', { prompt: 'a', out: 'kept' }, wctx({ resume: { task: 'kept-1' } }));
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), ['GET /v1/wand/vega-videos/tasks/kept-1', 'GET /made.mp4'],
    'no submission was made');
  assert.equal(result.receipt.taskId, 'kept-1');
});

test('video: hy-video-v1.5 text-to-video sends model, prompt, aspect_ratio, fixed 5 s and 720p, waits and lands', async () => {
  answeredHyVideo();
  seen.length = 0;
  const result = await tokenhub.run('video', { out: 'clip', prompt: 'a puppy runs', duration: 5, resolution: '720p', 'aspect-ratio': '1:1' },
    wctx({ model: 'hy-video-v1.5' }));
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/hunyuan-video/generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'hy-video-v1.5', prompt: 'a puppy runs', duration: 5, resolution: '720p', aspect_ratio: '1:1' });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/v1/wand/hunyuan-video/tasks/hy-v1');
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.equal(result.files[0].path, 'assets/video/clip.mp4');
  assert.equal(Buffer.from(result.files[0].bytes).toString(), 'mp4');
  assert.deepEqual(result.index, [{ src: 'assets/video/clip.mp4', kind: 'video', dur: 5, hasAudio: true, from: {
    mode: 'generate', prompt: 'a puppy runs', provider: 'tokenhub', model: 'hy-video-v1.5', resolution: '720p', sec: 5,
  } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'hy-video-v1.5', src: 'assets/video/clip.mp4', dur: 5,
    hasAudio: true, resolution: '720p', taskId: 'hy-v1', requestId: 'req-hy-done' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('video: hy-video-v1.5 fixed 5 s, 720p and shapes outside the guide are refused; no shape defaults to 16:9; prompt is required without a picture', async () => {
  answeredHyVideo();
  assert.deepEqual(await wandBody({ prompt: 'a', out: 'a' }, 'hy-video-v1.5'), { model: 'hy-video-v1.5', prompt: 'a', duration: 5, resolution: '720p', aspect_ratio: '16:9' });
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', duration: 10 }, wctx({ model: 'hy-video-v1.5' })), /--duration: hy-video-v1\.5 makes 5 second clips; 10 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', resolution: '1080p' }, wctx({ model: 'hy-video-v1.5' })), /--resolution: hy-video-v1\.5 makes 720p clips; 1080p is not one/);
  for (const ratio of ['21:9', 'adaptive', '16:10']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'aspect-ratio': ratio }, wctx({ model: 'hy-video-v1.5' })),
      /--aspect-ratio: hy-video-v1\.5 makes 16:9, 9:16, 1:1, 4:3, 3:4 clips/);
  }
  await assert.rejects(tokenhub.run('video', { out: 'x' }, wctx({ model: 'hy-video-v1.5' })), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: hy-video-v1.5 image-to-video sends the picture inline as a data URL (jpg is jpeg, png is png), or linked; no aspect_ratio; prompt is optional', async () => {
  answeredHyVideo();
  assert.deepEqual(await wandBody({ 'first-frame': 'assets/image/a.png' }, 'hy-video-v1.5'), {
    model: 'hy-video-v1.5', prompt: 'p', image: 'data:image/png;base64,AQID', duration: 5, resolution: '720p',
  });
  assert.deepEqual(await wandBody({ 'first-frame': 'assets/image/a.jpg' }, 'hy-video-v1.5'), {
    model: 'hy-video-v1.5', prompt: 'p', image: 'data:image/jpeg;base64,AQID', duration: 5, resolution: '720p',
  });
  const noPrompt = await wandBody({ 'first-frame': 'assets/image/a.jpeg', prompt: '' }, 'hy-video-v1.5');
  assert.equal(noPrompt.prompt, undefined, 'image-to-video takes no prompt');
  assert.equal(noPrompt.image, 'data:image/jpeg;base64,AQID');
  seen.length = 0;
  const result = await tokenhub.run('video', { prompt: 'turn her head', out: 'turn', 'first-frame': 'assets/image/a.png' }, wctx({ model: 'hy-video-v1.5' }));
  assert.equal(seen[0].body.aspect_ratio, undefined, 'image-to-video keeps the picture\'s shape');
  assert.equal(seen[0].body.image_url, undefined);
  assert.equal(result.receipt.notes, undefined);
  assert.equal(result.index[0].from.firstFrame, 'assets/image/a.png');
  assert.equal((await wandBody({ 'first-frame': 'assets/image/a.png' }, 'hy-video-v1.5', { link: relay })).image_url,
    'https://relay.example/assets/image/a.png');
  assert.equal((await wandBody({ 'first-frame': 'assets/image/a.png' }, 'hy-video-v1.5', { link: relay })).image, undefined);
  seen.length = 0;
  const linked = [];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'big', 'first-frame': 'assets/image/a.png' },
    wctx({ model: 'hy-video-v1.5', link: async (path) => { linked.push(path); return `https://relay.example/${path}`; }, inputSize: () => 10 * 1024 * 1024 + 1 })),
  /--first-frame: hy-video-v1\.5 takes pictures of at most 10 MB/);
  assert.deepEqual(linked, [], 'nothing was linked');
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'gif', 'first-frame': 'assets/image/a.gif' }, wctx({ model: 'hy-video-v1.5' })),
    /--first-frame: hy-video-v1\.5 takes jpg, jpeg or png pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'huge', 'first-frame': 'assets/image/a.png' },
    wctx({ model: 'hy-video-v1.5', read: async () => new Uint8Array(10 * 1024 * 1024 + 1) })),
  /--first-frame: hy-video-v1\.5 takes pictures of at most 10 MB/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'weird', 'first-frame': 'assets/image/a.png' },
    wctx({ model: 'hy-video-v1.5', link: async () => 'file:///a.png' })), /needs a public http or https web address/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'shape', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' },
    wctx({ model: 'hy-video-v1.5' })), /--aspect-ratio: hy-video-v1\.5 keeps the shape of the first frame: it takes no aspect-ratio/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});


test('video: hy-video-v1.5 refuses clips, recordings, last frames, references and --audio before any request', async () => {
  answeredHyVideo();
  seen.length = 0;
  const run = (args) => tokenhub.run('video', { prompt: 'p', out: 'x', ...args }, wctx({ model: 'hy-video-v1.5' }));
  await assert.rejects(run({ 'input-reference': 'assets/image/a.png' }),
    /--input-reference: hy-video-v1\.5 starts from one picture given with --first-frame; it takes no reference pictures\./);
  await assert.rejects(run({ video: 'references/c.mp4' }), /--video: hy-video-v1\.5 makes a clip from words or one picture, not from a clip\./);
  await assert.rejects(run({ voice: 'v.wav' }), /--voice: hy-video-v1\.5 takes no recording\./);
  await assert.rejects(run({ audio: 'line.wav' }), /--audio: hy-video-v1\.5 takes no recording for lips to follow/);
  await assert.rejects(run({ 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png' }),
    /--last-frame: hy-video-v1\.5 takes one picture as its first frame: there is no last frame\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: hy-video-v1.5 polls through queued and running; submit failure envelopes, failed tasks and malformed answers say why with ids', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'hy-wait', created: 1, request_id: 'req-hy-submit' }];
    asked += 1;
    return [200, { task_id: 'hy-wait', status: asked === 1 ? 'queued' : asked === 2 ? 'running' : 'succeeded',
      ...(asked > 2 ? { videos: [{ url: `${base}/made.mp4` }] } : {}) }];
  };
  const waited = await tokenhub.run('video', { prompt: 'a', out: 'wait' }, wctx({ model: 'hy-video-v1.5' }));
  assert.equal(seen.filter((c) => c.url.pathname === '/v1/wand/hunyuan-video/tasks/hy-wait').length, 3,
    'queued, running and succeeded were each asked at the task address');
  assert.equal(waited.files[0].path, 'assets/video/wait.mp4');

  seen.length = 0;
  reply = () => [200, { task_id: '', status: 'failed', error: { code: '1300', message: 'Trigger the platform strategy' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'blocked' }, wctx({ model: 'hy-video-v1.5' })), (error) => {
    assert.equal(error.message, 'TokenHub did not take the request: Trigger the platform strategy.');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.length, 1, 'no task was polled');

  seen.length = 0;
  reply = (call) => call.method === 'POST'
    ? [200, { task_id: 'hy-bad', created: 1, request_id: 'req-hy-submit' }]
    : [200, { task_id: 'hy-bad', status: 'failed', error: { code: 'InternalServiceError', message: 'generate video failed' }, request_id: 'req-bad' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'bad' }, wctx({ model: 'hy-video-v1.5' })), (error) => {
    assert.equal(error.message, 'TokenHub could not make it: generate video failed (hy-bad, req-bad).');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.filter((c) => c.method === 'GET').length, 1, 'polled once, then stopped');

  reply = () => [400, { task_id: '', status: 'failed', error: { code: '1200', message: 'Invalid request parameters' }, request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'http' }, wctx({ model: 'hy-video-v1.5' })),
    /TokenHub could not make it: Invalid request parameters \(req-400\)\./);
  reply = () => [429, { error: { code: '1102', message: 'Resource pack depleted or expired' }, request_id: 'req-429' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'broke' }, wctx({ model: 'hy-video-v1.5' })), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'key' }, wctx({ model: 'hy-video-v1.5' })), /did not accept your key \(401\)/);

  reply = (call) => call.method === 'POST'
    ? [200, { task_id: 'hy-empty', created: 1 }]
    : [200, { task_id: 'hy-empty', status: 'succeeded', error: null, videos: [] }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'none' }, wctx({ model: 'hy-video-v1.5' })), /answered without the video/);

  answeredHyVideo();
  seen.length = 0;
  const handed = await tokenhub.run('video', { prompt: 'a', out: 'hand' }, wctx({ model: 'hy-video-v1.5', handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/video/hand.mp4', url: `${base}/made.mp4`, type: 'video/mp4' }]);
  assert.equal(seen.length, 2, 'the clip was not downloaded');
  assert.equal(handed.receipt.dur, 5, 'without the file the fixed length is all that is known');
});

test('music: a MiniMax-Music-v3.0 track is one request with auto-written lyrics, fetched and landed', async () => {
  answeredMusic();
  seen.length = 0;
  const result = await tokenhub.run('music', { out: 'bed', prompt: 'calm piano at dusk' }, mctx());
  assert.equal(seen.length, 2, 'the music request and the download of its file');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-music/generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(seen[0].body, { model: 'minimax-music-v3.0', prompt: 'calm piano at dusk',
    lyrics_optimizer: true, output_format: 'url', audio_setting: { format: 'mp3' } });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/made.mp3');
  assert.equal(result.files[0].path, 'assets/audio/music/bed.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/music/bed.mp3', kind: 'audio', dur: 25.364,
    from: { mode: 'generate', prompt: 'calm piano at dusk', provider: 'tokenhub', model: 'minimax-music-v3.0' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'minimax-music-v3.0', src: 'assets/audio/music/bed.mp3', dur: 25.364, traceId: 'trace-music' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('music: --sec is noted as the model has no length setting, and prompts over 2000 characters are refused before any request', async () => {
  answeredMusic();
  seen.length = 0;
  const result = await tokenhub.run('music', { prompt: 'lofi beat', out: 'loop', sec: 30 }, mctx());
  assert.equal(seen[0].body.prompt, 'lofi beat', 'the prompt is not changed by --sec');
  assert.deepEqual(result.index[0].from, { mode: 'generate', prompt: 'lofi beat', sec: 30, provider: 'tokenhub', model: 'minimax-music-v3.0' });
  assert.ok(result.receipt.notes.some((n) => /--sec: MiniMax-Music-v3\.0 has no length setting/.test(n)));
  seen.length = 0;
  await assert.rejects(tokenhub.run('music', { prompt: 'x'.repeat(2001), out: 'long' }, mctx()),
    /--prompt: MiniMax-Music-v3\.0 takes prompts of at most 2000 characters; this one has 2001/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const full = await tokenhub.run('music', { prompt: 'y'.repeat(2000), out: 'full' }, mctx());
  assert.equal(seen[0].body.prompt.length, 2000);
  assert.equal(full.receipt.src, 'assets/audio/music/full.mp3');
});

test('music: --lyrics are the song\'s own words (a line each, the guide\'s structure tags kept) and no lyrics_optimizer is sent; v2.6 is served the same way', async () => {
  answeredMusic();
  seen.length = 0;
  const lyrics = '[Verse]\n街灯微亮晚风轻抚\n影子拉长独自漫步\n[Chorus]\n推开木门香气弥漫';
  const result = await tokenhub.run('music', { out: 'song', prompt: '独立民谣, 忧郁', lyrics }, mctx({ model: 'minimax-music-v2.6' }));
  assert.deepEqual(seen[0].body, { model: 'minimax-music-v2.6', prompt: '独立民谣, 忧郁', lyrics, output_format: 'url', audio_setting: { format: 'mp3' } });
  assert.deepEqual(result.index[0].from, { mode: 'generate', prompt: '独立民谣, 忧郁', lyrics, provider: 'tokenhub', model: 'minimax-music-v2.6' });
  assert.equal(result.receipt.model, 'minimax-music-v2.6');
  /* the line break as an agent writes it on a command line: the two characters `\n` are a new line */
  seen.length = 0;
  await tokenhub.run('music', { out: 'escaped', prompt: 'pop', lyrics: '[Verse]\\nfirst line\\nsecond line\r\nthird' }, mctx());
  assert.equal(seen[0].body.lyrics, '[Verse]\nfirst line\nsecond line\nthird');
  assert.equal('lyrics_optimizer' in seen[0].body, false);
  seen.length = 0;
  await tokenhub.run('music', { out: 'edge', prompt: 'pop', lyrics: 'x'.repeat(3500) }, mctx());
  assert.equal(seen[0].body.lyrics.length, 3500, 'the cap itself is taken');
  seen.length = 0;
  await assert.rejects(tokenhub.run('music', { out: 'long', prompt: 'pop', lyrics: 'x'.repeat(3501) }, mctx()),
    /--lyrics: MiniMax-Music-v3\.0 takes lyrics of at most 3500 characters; this one has 3501\./);
  assert.equal(seen.length, 0, 'nothing was submitted for a refused request');
  /* words that are only spaces are no words: the lyrics are written from the prompt, as when none were given */
  seen.length = 0;
  await tokenhub.run('music', { out: 'blank', prompt: 'pop', lyrics: '  \n ' }, mctx());
  assert.equal('lyrics' in seen[0].body, false);
  assert.equal(seen[0].body.lyrics_optimizer, true);
});

test('music: --instrumental is sent as is_instrumental with no lyrics, and takes no --lyrics; the prompt is its own', async () => {
  answeredMusic();
  seen.length = 0;
  const result = await tokenhub.run('music', { out: 'piano', prompt: '舒缓的钢琴曲, 适合专注学习', instrumental: true }, mctx());
  assert.deepEqual(seen[0].body, { model: 'minimax-music-v3.0', prompt: '舒缓的钢琴曲, 适合专注学习', is_instrumental: true,
    output_format: 'url', audio_setting: { format: 'mp3' } });
  assert.deepEqual(result.index[0].from, { mode: 'generate', prompt: '舒缓的钢琴曲, 适合专注学习', instrumental: true, provider: 'tokenhub', model: 'minimax-music-v3.0' });
  await assert.rejects(tokenhub.run('music', { out: 'both', prompt: 'pop', lyrics: 'words', instrumental: true }, mctx()),
    /--instrumental: MiniMax-Music-v3\.0 makes a track with no voice: it takes no --lyrics\./);
  await assert.rejects(tokenhub.run('music', { out: 'words', prompt: 'x'.repeat(2001), instrumental: true }, mctx()),
    /takes prompts of at most 2000 characters; this one has 2001/);
  assert.equal(seen.length, 2, 'only the instrumental request and its download were made');
});

test('music: --sample-rate and --bitrate go in audio_setting and --watermark as aigc_watermark; each is left out unasked', async () => {
  answeredMusic();
  seen.length = 0;
  const result = await tokenhub.run('music', { out: 'fine', prompt: 'jazz', 'sample-rate': 44100, bitrate: 256000, watermark: true }, mctx());
  assert.deepEqual(seen[0].body, { model: 'minimax-music-v3.0', prompt: 'jazz', lyrics_optimizer: true, output_format: 'url',
    audio_setting: { format: 'mp3', sample_rate: 44100, bitrate: 256000 }, aigc_watermark: true });
  assert.deepEqual(result.index[0].from, { mode: 'generate', prompt: 'jazz', sampleRate: 44100, bitrate: 256000, watermark: true, provider: 'tokenhub', model: 'minimax-music-v3.0' });
  seen.length = 0;
  await tokenhub.run('music', { out: 'rate', prompt: 'jazz', 'sample-rate': 32000 }, mctx());
  assert.deepEqual(seen[0].body.audio_setting, { format: 'mp3', sample_rate: 32000 });
  assert.equal('aigc_watermark' in seen[0].body, false);
  seen.length = 0;
  await tokenhub.run('music', { out: 'notwatermark', prompt: 'jazz', watermark: false }, mctx());
  assert.equal('aigc_watermark' in seen[0].body, false);
  for (const bad of ['sample-rate', 'bitrate']) {
    for (const value of ['44100.5', 0, -1, 'loud']) {
      await assert.rejects(tokenhub.run('music', { out: 'bad', prompt: 'jazz', [bad]: value }, mctx()), new RegExp(`--${bad}: a whole number`));
    }
  }
  assert.equal(seen.length, 2, 'nothing was submitted for a refused value');
});

/** A run whose Mureka-Music track answers at once: succeeded, one choice with a URL and its length in ms. */
const answeredMureka = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    const route = ['/v1/wand/mureka-music/generation', '/v1/wand/mureka-music/easy-generation', '/v1/wand/mureka-music/instrumental-generation'].includes(call.url.pathname);
    if (call.method === 'POST' && route) {
      return [200, { id: 'mureka-task', created_at: 1790166087, finished_at: 1790166137, model: 'mureka-9', status: 'succeeded', watermarked: true,
        choices: [{ url: `${base}/made.mp3`, flac_url: `${base}/made.flac`, duration: 162630, id: '162503562821633', lyrics_sections: [] }],
        trace_id: 'trace-mureka', tokenhub_usage: { total_tokens: 33000 }, request_id: 'req-mureka', ...extra }];
    }
    return [404, {}];
  };
};
const rctx = (extra = {}) => mctx({ model: 'mureka-music-v9', ...extra });

test('music: Mureka with the words written from the prompt goes to easy-generation, with the kinds of music asked; the file is fetched and landed', async () => {
  answeredMureka();
  seen.length = 0;
  const result = await tokenhub.run('music', { out: 'hit', prompt: '一首明亮夏日氛围、带有抓耳副歌的情歌', style: ['Pop', 'rock'] }, rctx());
  assert.equal(seen.length, 2, 'the music request and the download of its file');
  assert.equal(seen[0].url.pathname, '/v1/wand/mureka-music/easy-generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9', n: 1, prompt: '一首明亮夏日氛围、带有抓耳副歌的情歌', styles: ['pop', 'rock'] });
  assert.equal(result.files[0].path, 'assets/audio/music/hit.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/music/hit.mp3', kind: 'audio', dur: 162.63,
    from: { mode: 'generate', prompt: '一首明亮夏日氛围、带有抓耳副歌的情歌', styles: ['pop', 'rock'], provider: 'tokenhub', model: 'mureka-music-v9' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'mureka-music-v9', src: 'assets/audio/music/hit.mp3', dur: 162.63, traceId: 'trace-mureka' });
  seen.length = 0;
  await tokenhub.run('music', { out: 'plain', prompt: 'lofi' }, rctx());
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9', n: 1, prompt: 'lofi' }, 'no styles, none sent');
});

test('music: Mureka with its own words goes to generation (the lyrics, their style, the voice), and with no voice to instrumental-generation', async () => {
  answeredMureka();
  seen.length = 0;
  const lyrics = '[Verse]\nWalking through the city lights at midnight\n[Chorus]\nHold on to the memories';
  const sung = await tokenhub.run('music', { out: 'city', prompt: 'pop, emotional, slow tempo', lyrics, singer: 'female' }, rctx({ model: 'mureka-music-v9.5' }));
  assert.equal(seen[0].url.pathname, '/v1/wand/mureka-music/generation');
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9.5', n: 1, lyrics, prompt: 'pop, emotional, slow tempo', gender: 'female' });
  assert.deepEqual(sung.index[0].from, { mode: 'generate', prompt: 'pop, emotional, slow tempo', lyrics, singer: 'female', provider: 'tokenhub', model: 'mureka-music-v9.5' });
  seen.length = 0;
  await tokenhub.run('music', { out: 'nostyle', prompt: 'pop', lyrics: '[Verse]\\nwords' }, rctx());
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9', n: 1, lyrics: '[Verse]\nwords', prompt: 'pop' }, 'no voice asked, none sent');
  seen.length = 0;
  const quiet = await tokenhub.run('music', { out: 'study', prompt: 'lo-fi, cozy, warm piano', instrumental: true }, rctx());
  assert.equal(seen[0].url.pathname, '/v1/wand/mureka-music/instrumental-generation');
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9', n: 1, prompt: 'lo-fi, cozy, warm piano' });
  assert.deepEqual(quiet.index[0].from, { mode: 'generate', prompt: 'lo-fi, cozy, warm piano', instrumental: true, provider: 'tokenhub', model: 'mureka-music-v9' });
  await assert.rejects(tokenhub.run('music', { out: 'both', prompt: 'pop', lyrics: 'words', instrumental: true }, rctx()),
    /--instrumental: Mureka-Music-v9 makes a track with no voice: it takes no --lyrics\./);
});

test('music: Mureka v9.5 is asked for the length (--sec), v9 is not; what the guide does not take for a way is left out and noted', async () => {
  answeredMureka();
  seen.length = 0;
  const timed = await tokenhub.run('music', { out: 'short', prompt: 'pop', sec: 45, style: 'jazz', singer: 'male', 'sample-rate': 44100, watermark: true }, rctx({ model: 'mureka-music-v9.5' }));
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9.5', n: 1, prompt: 'pop', styles: ['jazz'], duration: 45 });
  assert.deepEqual(timed.index[0].from, { mode: 'generate', prompt: 'pop', styles: ['jazz'], sec: 45, provider: 'tokenhub', model: 'mureka-music-v9.5' });
  assert.deepEqual(timed.receipt.notes, [
    '--singer: Mureka-Music-v9.5 takes a voice only for a song with its own words; it was left out',
    '--sec: Mureka-Music-v9.5 was asked for 45 seconds; the track is as long as it made it',
    '--sample-rate: Mureka-Music-v9.5 takes no such setting; it was left out',
    '--watermark: Mureka-Music-v9.5 takes no such setting; it was left out (the service marks the end of every track itself, 5 seconds)',
  ]);
  seen.length = 0;
  const untimed = await tokenhub.run('music', { out: 'long', prompt: 'pop', sec: 12.6 }, rctx());
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9', n: 1, prompt: 'pop' });
  assert.ok(untimed.receipt.notes.some((n) => /--sec: Mureka-Music-v9 has no length setting/.test(n)));
  assert.equal('sec' in untimed.index[0].from, false);
  seen.length = 0;
  const styled = await tokenhub.run('music', { out: 'styled', prompt: 'pop', lyrics: '[Verse]\nwords', style: 'rock' }, rctx());
  assert.deepEqual(seen[0].body, { model: 'mureka-music-v9', n: 1, lyrics: '[Verse]\nwords', prompt: 'pop' });
  assert.ok(styled.receipt.notes.some((n) => /--style: .* only when the words are written from the prompt/.test(n)));
});

test('music: Mureka refuses what its guide caps or does not name before any request: the caps by way, a kind of music it does not have', async () => {
  answeredMureka();
  seen.length = 0;
  await assert.rejects(tokenhub.run('music', { out: 'a', prompt: 'x'.repeat(2001) }, rctx()), /--prompt: Mureka-Music-v9 takes prompts of at most 2000 characters; this one has 2001\./);
  await assert.rejects(tokenhub.run('music', { out: 'b', prompt: 'x'.repeat(1025), lyrics: '[Verse]\nwords' }, rctx()),
    /--prompt: Mureka-Music-v9 takes a style of at most 1024 characters beside the song's own words; this one has 1025\./);
  await assert.rejects(tokenhub.run('music', { out: 'c', prompt: 'x'.repeat(1025), instrumental: true }, rctx()),
    /--prompt: Mureka-Music-v9 takes prompts of at most 1024 characters for a track with no voice; this one has 1025\./);
  await assert.rejects(tokenhub.run('music', { out: 'd', prompt: 'pop', lyrics: 'x'.repeat(5001) }, rctx()), /--lyrics: Mureka-Music-v9 takes lyrics of at most 5000 characters; this one has 5001\./);
  await assert.rejects(tokenhub.run('music', { out: 'e', prompt: 'pop', style: 'disco' }, rctx()), /--style: Mureka-Music-v9 takes these kinds of music: pop, rock, jazz, r&b, edm, ambient, folk, latin, k-pop, j-pop, house, gospel, lo-fi\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
  seen.length = 0;
  await tokenhub.run('music', { out: 'edge', prompt: 'x'.repeat(2000) }, rctx());
  assert.equal(seen[0].body.prompt.length, 2000, 'the cap itself is taken');
});

test('music: Mureka\'s answer that is not succeeded is a refusal (failed, cancelled) or an unfinished run not said to be refused (timed out); quota is the balance', async () => {
  const run = (args) => tokenhub.run('music', { out: 'x', prompt: 'pop', ...args }, rctx());
  reply = () => [200, { status: 'failed', failed_reason: 'content review failed', id: 't1', trace_id: 'trace-f', request_id: 'req-f' }];
  await assert.rejects(run({}), (error) => {
    assert.match(error.message, /TokenHub could not make it: content review failed \(trace-f, req-f, t1\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { status: 'cancelled', id: 't2', request_id: 'req-c' }];
  await assert.rejects(run({}), (error) => { assert.match(error.message, /could not make it: cancelled \(req-c, t2\)/); assert.equal(error.rejected, true); return true; });
  reply = () => [200, { status: 'timeouted', id: 't3', trace_id: 'trace-t' }];
  await assert.rejects(run({}), (error) => { assert.match(error.message, /did not finish making it: timeouted \(trace-t, t3\)\. Tell the person before trying again: it may have been charged\./); assert.equal(error.rejected, undefined); return true; });
  reply = () => [200, { status: 'succeeded', id: 't4', choices: [] }];
  await assert.rejects(run({}), /answered without the music/);
  reply = () => [200, { status: 'succeeded', choices: [{ url: 'not a link' }] }];
  await assert.rejects(run({}), /answered without a music file address/);
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' } }];
  await assert.rejects(run({}), (error) => error.code === 'balance');
  reply = () => [200, { error: { type: 'invalid_request_error', message: 'model is required' }, request_id: 'req-e' }];
  await assert.rejects(run({}), (error) => { assert.match(error.message, /could not make it: model is required \(req-e\)\./); assert.equal(error.rejected, true); return true; });
  /* the guide's error statuses */
  reply = () => [451, { error: { message: 'request params did not pass the safety check', type: 'invalid_request_error' } }];
  await assert.rejects(run({}), (error) => { assert.match(error.message, /could not make it: request params did not pass the safety check \(it did not pass review\)\./); assert.equal(error.rejected, true); return true; });
  reply = () => [429, { error: { message: 'You exceeded your current quota, please check your billing details', type: 'insufficient_quota' } }];
  await assert.rejects(run({}), (error) => error.code === 'balance');
  reply = () => [429, { error: { message: 'Rate limit reached for requests' } }];
  await assert.rejects(run({}), (error) => { assert.match(error.message, /could not make it: Rate limit reached for requests\./); assert.equal(error.rejected, true); return true; });
  reply = () => [400, 'bad request'];
  await assert.rejects(run({}), (error) => { assert.match(error.message, /could not make it: bad request\./); assert.equal(error.rejected, true); return true; });
  reply = () => [401, { error: { message: 'Invalid Authentication' } }];
  await assert.rejects(run({}), /did not accept your key|answered 401/);
  reply = () => [503, { error: { message: 'The engine is currently overloaded' } }];
  await assert.rejects(run({}), (error) => { assert.equal(error.rejected, undefined, 'a service failure is not a refusal'); return true; });
  /* a hand-off run keeps the link */
  answeredMureka();
  seen.length = 0;
  const handed = await tokenhub.run('music', { out: 'hand', prompt: 'pop' }, rctx({ handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/audio/music/hand.mp3', url: `${process.env.OPENFILM_TOKENHUB_URL}/made.mp3`, type: 'audio/mpeg' }]);
  assert.equal(seen.length, 1);
});

test('music: base_resp failures on HTTP 200 are refused with the reason and ids; 1008 is the account\'s balance', async () => {
  reply = () => [200, { data: { status: 1 }, trace_id: 'trace-bad', request_id: 'req-bad',
    base_resp: { status_code: 1026, status_msg: 'input content sensitive' } }];
  await assert.rejects(tokenhub.run('music', { prompt: 'x', out: 'bad' }, mctx()), (error) => {
    assert.match(error.message, /TokenHub could not make it: input content sensitive \(trace-bad, req-bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' }, trace_id: 't', request_id: 'r' }];
  await assert.rejects(tokenhub.run('music', { prompt: 'x', out: 'broke' }, mctx()), (error) => error.code === 'balance');
  reply = () => [200, { error: { type: 'invalid_request_error', message: 'model is required' }, request_id: 'req-top' }];
  await assert.rejects(tokenhub.run('music', { prompt: 'x', out: 'top' }, mctx()), /TokenHub could not make it: model is required \(req-top\)\./);
  reply = () => [400, { base_resp: { status_code: 2013, status_msg: 'invalid model or parameter' }, trace_id: 'trace-400', request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('music', { prompt: 'x', out: 'http' }, mctx()),
    /TokenHub could not make it: invalid model or parameter \(trace-400, req-400\)\./);
  reply = () => [200, { data: { audio: `${process.env.OPENFILM_TOKENHUB_URL}/made.mp3`, status: 2 },
    base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-ok' }];
  seen.length = 0;
  const fallback = await tokenhub.run('music', { prompt: 'x', out: 'measured' }, mctx());
  assert.equal(fallback.receipt.dur, 1, 'without extra_info the mp3 is measured at 128 kbps');
  assert.equal(fallback.receipt.traceId, 'trace-ok');
});

test('music: an answer without audio or with an address that is no link is refused; a hand-off run keeps the link', async () => {
  reply = () => [200, { data: { status: 1 }, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-empty' }];
  await assert.rejects(tokenhub.run('music', { prompt: 'x', out: 'none' }, mctx()), /answered without the music/);
  reply = () => [200, { data: { audio: 'not a link', status: 2 }, base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('music', { prompt: 'x', out: 'weird' }, mctx()), /answered without a music file address/);
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredMusic();
  seen.length = 0;
  const result = await tokenhub.run('music', { prompt: 'x', out: 'hand' }, mctx({ handOff: true }));
  assert.deepEqual(result.files, [{ path: 'assets/audio/music/hand.mp3', url: `${base}/made.mp3`, type: 'audio/mpeg' }]);
  assert.equal(seen.length, 1, 'the track was not downloaded');
  assert.equal(result.receipt.dur, 25.364);
  assert.equal(result.index[0].from.model, 'minimax-music-v3.0');
});

/** A run whose custom-model-ll sound effect answers at once with a signed URL, its length in ms and success. */
const answeredSfx = (extra = {}, info = {}, res = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/ll-music/generation') {
      return [200, { RequestId: '2209436838499599077', Code: 0, Message: '查询成功',
        TaskInfo: { TaskId: 'sound_sfx-1', Status: 'success', TaskMessage: '处理完成',
          Res: { VideoUrl: '', MusicUrl: `${base}/made.mp3`, VideoDuration: 0, AudioDurationMs: 5041, ...res }, ...info },
        tokenhub_usage: { total_tokens: 7000 }, request_id: 'req-sfx', ...extra }];
    }
    return [404, {}];
  };
};
/** A sound-effect run's context. */
const sctx = (extra = {}) => ({ key: KEY, root: '', model: 'custom-model-ll-se-v2', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

test('sfx: a custom-model-ll-se-v2 sound effect is one sync request with the text and length, fetched and landed', async () => {
  answeredSfx();
  seen.length = 0;
  const result = await tokenhub.run('sfx', { out: 'rain', prompt: 'heavy rain on a metal roof', sec: 8 }, sctx());
  assert.equal(seen.length, 2, 'the sound effect request and the download of its file');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/ll-music/generation');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'custom-model-ll-se-v2', text: 'heavy rain on a metal roof', duration_seconds: 8, output_format: 'mp3_44100_128' });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/made.mp3');
  assert.equal(seen[1].headers.authorization, undefined, 'the key is not sent for the file');
  assert.equal(result.files[0].path, 'assets/audio/sfx/rain.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/sfx/rain.mp3', kind: 'audio', dur: 5.041,
    from: { mode: 'generate', prompt: 'heavy rain on a metal roof', sec: 8, provider: 'tokenhub', model: 'custom-model-ll-se-v2' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'custom-model-ll-se-v2', src: 'assets/audio/sfx/rain.mp3', dur: 5.041,
    taskId: 'sound_sfx-1', requestId: 'req-sfx' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('sfx: se-v3 is offered, --sec is optional and clamped to 0.5–30, and the prompt is required before any request', async () => {
  answeredSfx();
  seen.length = 0;
  const v3 = await tokenhub.run('sfx', { prompt: 'a light 0.3-second key click', out: 'click' }, sctx({ model: 'custom-model-ll-se-v3' }));
  assert.deepEqual(seen[0].body, { model: 'custom-model-ll-se-v3', text: 'a light 0.3-second key click', output_format: 'mp3_44100_128' });
  assert.deepEqual(v3.index[0].from, { mode: 'generate', prompt: 'a light 0.3-second key click', provider: 'tokenhub', model: 'custom-model-ll-se-v3' });
  assert.equal(v3.receipt.taskId, 'sound_sfx-1');
  seen.length = 0;
  await tokenhub.run('sfx', { prompt: 'thunder', out: 'low', sec: 0.1 }, sctx());
  assert.equal(seen[0].body.duration_seconds, 0.5);
  seen.length = 0;
  await tokenhub.run('sfx', { prompt: 'thunder', out: 'high', sec: 80 }, sctx());
  assert.equal(seen[0].body.duration_seconds, 30);
  assert.equal(seen[0].body.model, 'custom-model-ll-se-v2', 'the first model is the default');
  seen.length = 0;
  await assert.rejects(tokenhub.run('sfx', { out: 'none' }, sctx()), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('sfx: gateway refusals, failed tasks and malformed answers are refused with the reason and ids', async () => {
  reply = () => [200, { RequestId: 'gw-sfx-bad', Code: 400002, Message: 'model is not enabled', request_id: 'req-sfx-bad' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'bad' }, sctx()), (error) => {
    assert.match(error.message, /TokenHub could not make it: model is not enabled \(gw-sfx-bad, req-sfx-bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [400, { RequestId: 'gw-sfx-400', Code: 400001, Message: 'invalid parameter', request_id: 'req-sfx-400' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'http' }, sctx()),
    /TokenHub could not make it: invalid parameter \(gw-sfx-400, req-sfx-400\)\./);
  reply = () => [200, { RequestId: 'gw-sfx-fail', Code: 0, Message: '查询成功', TaskInfo: { TaskId: 'sound_bad', Status: 'failed', TaskMessage: 'generation failed' }, request_id: 'req-sfx-fail' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'failed' }, sctx()),
    /TokenHub could not make it: generation failed \(gw-sfx-fail, req-sfx-fail, sound_bad\)\./);
  reply = () => [200, { RequestId: 'gw-sfx-error', Code: 0, TaskInfo: { TaskId: 'sound-e', Status: 'success', Res: { MusicUrl: `${process.env.OPENFILM_TOKENHUB_URL}/made.mp3`, AudioDurationMs: 1000 } },
    error: { type: 'invalid_request_error', message: 'text is required' }, request_id: 'req-sfx-error' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'err' }, sctx()),
    /TokenHub could not make it: text is required \(gw-sfx-error, req-sfx-error, sound-e\)\./);
  reply = () => [200, { RequestId: 'gw-sfx-unfinished', Code: 0, TaskInfo: { TaskId: 'sound-u', Status: 'process', TaskMessage: '任务已接收，处理中' }, request_id: 'req-sfx-u' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'slow' }, sctx()), /answered without the sound effect/);
  reply = () => [200, { RequestId: 'gw-sfx-empty', Code: 0, TaskInfo: { TaskId: 'sound-empty', Status: 'success', Res: { MusicUrl: '' } }, request_id: 'req-sfx-empty' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'none' }, sctx()), /answered without the sound effect/);
  reply = () => [200, { RequestId: 'gw-sfx-weird', Code: 0, TaskInfo: { TaskId: 'sound-weird', Status: 'success', Res: { MusicUrl: 'not a link' } }, request_id: 'req-sfx-weird' }];
  await assert.rejects(tokenhub.run('sfx', { prompt: 'x', out: 'weird' }, sctx()), /answered without a sound effect file address/);
});

test('sfx: without AudioDurationMs the MP3 is measured, and a hand-off run keeps the link', async () => {
  answeredSfx({}, {}, { AudioDurationMs: undefined });
  const fallback = await tokenhub.run('sfx', { prompt: 'x', out: 'measured' }, sctx());
  assert.equal(fallback.receipt.dur, 1, '16000 bytes at 128 kbps');
  assert.equal(fallback.receipt.requestId, 'req-sfx');
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredSfx();
  seen.length = 0;
  const result = await tokenhub.run('sfx', { prompt: 'x', out: 'hand' }, sctx({ handOff: true }));
  assert.deepEqual(result.files, [{ path: 'assets/audio/sfx/hand.mp3', url: `${base}/made.mp3`, type: 'audio/mpeg' }]);
  assert.equal(seen.length, 1, 'the effect was not downloaded');
  assert.equal(result.receipt.dur, 5.041);
  assert.equal(result.index[0].from.model, 'custom-model-ll-se-v2');
});

/** A run whose MiniMax-Speech-2.8-HD line answers at once with a URL, word timings in a subtitle file and base_resp success. */
const answeredTts = (extra = {}, data = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-tts/sync_clone') {
      return [200, { voice_id: 'minimax_cloned-0001', input_sensitive: false,
        base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-clone', request_id: 'req-clone' }];
    }
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-tts/sync_tts') {
      return [200, { id: 'th_tts_1', request_id: 'req-tts', trace_id: 'trace-tts', status: 'completed', error: null,
        data: { audio: `${base}/made.mp3`, subtitle_file: `${base}/vo-subtitles.json`, status: 2, ...data },
        extra_info: { audio_length: 4752, audio_sample_rate: 32000, audio_size: 16000, bitrate: 128000, audio_format: 'mp3', word_count: 2, usage_characters: 12 },
        base_resp: { status_code: 0, status_msg: 'success' }, ...extra }];
    }
    if (call.method === 'GET' && call.url.pathname === '/vo-subtitles.json') {
      return [200, [
        { word: 'Hello', time_begin: 0, time_end: 400, word_begin: 0, word_end: 5 },
        { word: 'there.', time_begin: 450, time_end: 900, word_begin: 6, word_end: 12 },
      ]];
    }
    return [404, {}];
  };
};
/** A tts run's context. */
const tctx = (extra = {}) => ({ key: KEY, root: '', model: 'minimax-speech-2.8-hd', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

test('tts: MiniMax-Speech-2.8-HD speaks the line with word subtitles, fetches the MP3 and the subtitle file and lands both', async () => {
  answeredTts();
  seen.length = 0;
  const result = await tokenhub.run('tts', { out: 'line', text: 'Hello there.', voice: 'minimax_55e81114-ce7e-4ca1' }, tctx());
  assert.equal(seen.length, 3, 'the speech request, the download of its audio and of its subtitle file');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-tts/sync_tts');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, {
    model: 'minimax-speech-2.8-hd', text: 'Hello there.', voice_setting: { voice_id: 'minimax_55e81114-ce7e-4ca1' },
    audio_setting: { format: 'mp3', bitrate: 128000 },
    subtitle_enable: true, subtitle_type: 'word', output_format: 'url',
  });
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].url.pathname, '/made.mp3');
  assert.equal(seen[2].method, 'GET');
  assert.equal(seen[2].url.pathname, '/vo-subtitles.json');
  assert.equal(seen[1].headers.authorization, undefined, 'the key is not sent for the file');
  assert.equal(seen[2].headers.authorization, undefined, 'the key is not sent for the subtitle file');
  assert.equal(result.files[0].path, 'assets/audio/vo/line.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/vo/line.mp3', kind: 'audio', dur: 4.752, text: 'Hello there.', voice: 'minimax_55e81114-ce7e-4ca1',
    words: [{ token: 'Hello', start: 0, end: 0.4 }, { token: 'there.', start: 0.45, end: 0.9 }],
    from: { mode: 'synth', text: 'Hello there.', voice: 'minimax_55e81114-ce7e-4ca1', provider: 'tokenhub', model: 'minimax-speech-2.8-hd' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'minimax-speech-2.8-hd', src: 'assets/audio/vo/line.mp3', dur: 4.752,
    voice: 'minimax_55e81114-ce7e-4ca1', words: 2, traceId: 'trace-tts', requestId: 'req-tts' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('tts: word timings may come inline in data.subtitle or from a sentence-level subtitle file; unreadable ones leave the audio alone', async () => {
  answeredTts({}, { subtitle_file: undefined, subtitle: { timestamped_words: [
    { word: 'Hello', time_begin: 0, time_end: 400 },
    { text: 'there.', time_begin: 450, time_end: 900 },
    { word: '', time_begin: 1, time_end: 2 },
    { word: 'bad', time_begin: -1, time_end: 2 },
    { word: 'late', time_begin: 500, time_end: 400 },
  ] } });
  seen.length = 0;
  const inline = await tokenhub.run('tts', { out: 'inline', text: 'Hello there.', voice: 'v' }, tctx());
  assert.equal(seen.length, 2, 'no subtitle file was downloaded');
  assert.deepEqual(inline.index[0].words, [
    { token: 'Hello', start: 0, end: 0.4 }, { token: 'there.', start: 0.45, end: 0.9 }, { token: 'late', start: 0.5, end: 0.5 },
  ]);
  assert.equal(inline.receipt.words, 3);
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredTts({}, { subtitle_file: `${base}/vo-sentences.json` });
  const first = reply;
  reply = (call) => call.url.pathname === '/vo-sentences.json'
    ? [200, [{ text: 'Hello there.', time_begin: 0, time_end: 900, timestamped_words: [
      { text: 'Hello', time_begin: 100, time_end: 400 }, { text: 'there.', time_begin: 450, time_end: 900 },
    ] }]]
    : first(call);
  const nested = await tokenhub.run('tts', { out: 'nested', text: 'Hello there.', voice: 'v' }, tctx());
  assert.deepEqual(nested.index[0].words, [{ token: 'Hello', start: 0.1, end: 0.4 }, { token: 'there.', start: 0.45, end: 0.9 }]);
  assert.equal(nested.receipt.words, 2);
  answeredTts();
  const second = reply;
  reply = (call) => call.url.pathname === '/vo-subtitles.json' ? [404, {}] : second(call);
  const untimed = await tokenhub.run('tts', { out: 'untimed', text: 'Hello there.', voice: 'v' }, tctx());
  assert.equal(untimed.files[0].path, 'assets/audio/vo/untimed.mp3');
  assert.equal(untimed.index[0].words, undefined);
  assert.equal(untimed.receipt.words, 0);
});

test('tts: the line must have text and a voice and be under 10000 characters, checked before any request is sent', async () => {
  answeredTts();
  seen.length = 0;
  await assert.rejects(tokenhub.run('tts', { out: 'x', text: 'Hi' }, tctx()), /--voice is required\./);
  await assert.rejects(tokenhub.run('tts', { out: 'x', voice: 'v' }, tctx()), /--text is required\./);
  await assert.rejects(tokenhub.run('tts', { out: 'long', text: 'x'.repeat(10000), voice: 'v' }, tctx()),
    /--text: MiniMax-Speech-2\.8-HD takes text shorter than 10000 characters; this one has 10000\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const full = await tokenhub.run('tts', { out: 'full', text: 'y'.repeat(9999), voice: 'v' }, tctx());
  assert.equal(seen[0].body.text.length, 9999);
  assert.equal(full.receipt.src, 'assets/audio/vo/full.mp3');
});

test('tts: each MiniMax Speech model speaks the same request under its own model name, and the text cap names the model asked for', async () => {
  for (const [id, name] of [['minimax-speech-02-turbo', 'MiniMax-Speech-02-Turbo'], ['minimax-speech-2.6-hd', 'MiniMax-Speech-2.6-HD']]) {
    answeredTts();
    seen.length = 0;
    const made = await tokenhub.run('tts', { out: 'line', text: 'Hello there.', voice: 'minimax_55e81114-ce7e-4ca1' }, tctx({ model: id }));
    assert.equal(seen[0].url.pathname, '/v1/wand/minimax-tts/sync_tts');
    const sent = seen[0].body;
    assert.equal(sent.model, id);
    assert.deepEqual(Object.keys(sent).sort(), ['audio_setting', 'model', 'output_format', 'subtitle_enable', 'subtitle_type', 'text', 'voice_setting']);
    assert.equal(made.receipt.model, id);
    assert.equal(made.index[0].from.model, id);
    seen.length = 0;
    await assert.rejects(tokenhub.run('tts', { out: 'long', text: 'x'.repeat(10000), voice: 'v' }, tctx({ model: id })),
      new RegExp(`--text: ${name} takes text shorter than 10000 characters; this one has 10000\\.`));
    assert.equal(seen.length, 0, 'nothing was submitted');
  }
});

test('tts: a missing audio_length is measured from the MP3, and a hand-off run keeps the link', async () => {
  answeredTts({ extra_info: { bitrate: 256000, audio_format: 'mp3' } });
  const measured = await tokenhub.run('tts', { out: 'measured', text: 'Hello there.', voice: 'v' }, tctx());
  assert.equal(measured.receipt.dur, 0.5, '16000 bytes at 256 kbps');
  const base = process.env.OPENFILM_TOKENHUB_URL;
  answeredTts();
  seen.length = 0;
  const hand = await tokenhub.run('tts', { out: 'hand', text: 'Hello there.', voice: 'minimax_55e81114-ce7e-4ca1' }, tctx({ handOff: true }));
  assert.deepEqual(hand.files, [{ path: 'assets/audio/vo/hand.mp3', url: `${base}/made.mp3`, type: 'audio/mpeg' }]);
  assert.equal(seen.length, 2, 'the audio was not downloaded; the subtitle file was');
  assert.equal(hand.receipt.dur, 4.752);
  assert.equal(hand.index[0].from.model, 'minimax-speech-2.8-hd');
});

test('tts: base_resp failures on HTTP 200 are refused with the reason and ids; 1008 is the account\'s balance', async () => {
  reply = () => [200, { status: 'completed', data: { status: 1 }, trace_id: 'trace-bad', request_id: 'req-bad',
    base_resp: { status_code: 1026, status_msg: 'input content sensitive' } }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'bad', voice: 'v' }, tctx()), (error) => {
    assert.match(error.message, /TokenHub could not make it: input content sensitive \(trace-bad, req-bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' }, trace_id: 't', request_id: 'r' }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'broke', voice: 'v' }, tctx()), (error) => error.code === 'balance');
  reply = () => [200, { error: { type: 'invalid_request_error', message: 'model is required' }, request_id: 'req-top' }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'top', voice: 'v' }, tctx()), (error) => {
    assert.match(error.message, /TokenHub could not make it: model is required \(req-top\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { status: 'failed', request_id: 'req-failed' }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'failed', voice: 'v' }, tctx()),
    /TokenHub could not make it: failed \(req-failed\)\./);
  reply = () => [400, { base_resp: { status_code: 2013, status_msg: 'invalid model or parameter' }, trace_id: 'trace-400', request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'http', voice: 'v' }, tctx()),
    /TokenHub could not make it: invalid model or parameter \(trace-400, req-400\)\./);
  reply = () => [402, { error: { message: 'Insufficient Balance', code: '403004', type: 'gateway_error', request_id: 'req-402' } }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'broke-http', voice: 'v' }, tctx()), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.', code: '401002', type: 'gateway_error', request_id: 'req-401' } }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'key', voice: 'v' }, tctx()), /did not accept your key \(401\)/);
});

test('tts: a recording given with --voice-sample is cloned first, and its returned voice_id speaks the line', async () => {
  answeredTts();
  seen.length = 0;
  const sample = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
  const read = async (path) => { assert.equal(path, 'assets/upload/me.wav'); return sample; };
  const result = await tokenhub.run('tts', { out: 'line', text: 'Hello there.', 'voice-sample': 'assets/upload/me.wav' }, tctx({ read }));
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), [
    'POST /v1/wand/minimax-tts/sync_clone', 'POST /v1/wand/minimax-tts/sync_tts', 'GET /made.mp3', 'GET /vo-subtitles.json',
  ]);
  const clone = seen[0];
  assert.equal(clone.headers.authorization, `Bearer ${KEY}`);
  assert.equal(clone.headers['content-type'], 'application/json');
  assert.deepEqual(clone.body, { model: 'minimax-voice-clone', audio_data: Buffer.from(sample).toString('base64'), tts_model: 'minimax-speech-2.8-hd' });
  assert.equal(seen[1].body.voice_setting.voice_id, 'minimax_cloned-0001');
  assert.deepEqual(result.index, [{ src: 'assets/audio/vo/line.mp3', kind: 'audio', dur: 4.752, text: 'Hello there.', voice: 'minimax_cloned-0001',
    words: [{ token: 'Hello', start: 0, end: 0.4 }, { token: 'there.', start: 0.45, end: 0.9 }],
    from: { mode: 'synth', text: 'Hello there.', voice: 'minimax_cloned-0001', provider: 'tokenhub', model: 'minimax-speech-2.8-hd' } }]);
  assert.equal(result.receipt.voice, 'minimax_cloned-0001');
});

test('tts: a voice sample must be an mp3, m4a or wav recording of at most 20 MB, checked before any request is sent', async () => {
  answeredTts();
  seen.length = 0;
  await assert.rejects(tokenhub.run('tts', { out: 'x', text: 'Hi', 'voice-sample': 'assets/upload/me.ogg' }, tctx()),
    /--voice-sample: MiniMax 音色复刻 takes mp3, m4a or wav recordings; assets\/upload\/me\.ogg is not one\./);
  await assert.rejects(tokenhub.run('tts', { out: 'x', text: 'Hi', 'voice-sample': 'assets/upload/me.wav' }, tctx({ read: async () => new Uint8Array(0) })),
    /--voice-sample: assets\/upload\/me\.wav is empty\./);
  await assert.rejects(tokenhub.run('tts', { out: 'x', text: 'Hi', 'voice-sample': 'assets/upload/me.wav' },
    tctx({ read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /at most 20 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('tts: clone failures are refused with the reason and ids; 1008 is the account\'s balance', async () => {
  const sampleArgs = { text: 'x', out: 'clone', 'voice-sample': 'assets/upload/me.wav' };
  seen.length = 0;
  reply = () => [200, { trace_id: 'trace-bad', request_id: 'req-bad', base_resp: { status_code: 1026, status_msg: 'input content sensitive' } }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), (error) => {
    assert.match(error.message, /TokenHub could not clone the voice: input content sensitive \(trace-bad, req-bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.length, 1, 'no speech was asked for');
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-tts/sync_clone');
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' } }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), (error) => error.code === 'balance');
  reply = () => [200, { error: { message: 'model is required' }, request_id: 'req-top' }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), /TokenHub could not clone the voice: model is required \(req-top\)\./);
  reply = () => [400, { base_resp: { status_code: 2013, status_msg: 'invalid model or parameter' }, trace_id: 'trace-400', request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), /TokenHub could not clone the voice: invalid model or parameter \(trace-400, req-400\)\./);
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), /did not accept your key \(401\)/);
  reply = () => [200, { input_sensitive: false, base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), /answered without a voice id/);
  reply = () => [200, null];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), /answered without a voice id/);
  reply = () => [200, { voice_id: 'v', input_sensitive: true, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-sensitive' }];
  await assert.rejects(tokenhub.run('tts', sampleArgs, tctx()), (error) => {
    assert.match(error.message, /TokenHub could not clone the voice: the recording was flagged as sensitive \(req-sensitive\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
});

/** A run whose MiniMax-Voice-Design answers at once with a new voice id and a preview audio link. */
const answeredDesign = (extra = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-tts/sync_design') {
      return [200, { voice_id: 'minimax_designed-0001', trial_audio: `${base}/made.mp3`, input_sensitive: false,
        extra_info: { audio_length: 4752 }, usage: { total_tokens: 50 },
        base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-design', request_id: 'req-design', ...extra }];
    }
    return [404, {}];
  };
};
/** A voice-design run's context. */
const desctx = (extra = {}) => ({ key: KEY, root: '', model: 'minimax-voice-design', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

test('design: MiniMax-Voice-Design designs a voice from words, fetches its preview audio and lands it', async () => {
  answeredDesign();
  seen.length = 0;
  const result = await tokenhub.run('design', { out: 'warm', prompt: 'A warm young female voice, gentle and clear', text: 'Hello there.' }, desctx());
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), [
    'POST /v1/wand/minimax-tts/sync_design', 'GET /made.mp3',
  ]);
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, {
    model: 'minimax-voice-design', prompt: 'A warm young female voice, gentle and clear', preview_text: 'Hello there.', output_format: 'url',
  });
  assert.equal(seen[1].headers.authorization, undefined, 'the key is not sent for the preview file');
  assert.equal(result.files[0].path, 'assets/audio/design/warm.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/design/warm.mp3', kind: 'sound', dur: 4.752,
    from: { mode: 'design', prompt: 'A warm young female voice, gentle and clear', provider: 'tokenhub', model: 'minimax-voice-design' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'minimax-voice-design', voice_id: 'minimax_designed-0001',
    trial_audio: 'assets/audio/design/warm.mp3', dur: 4.752, input_sensitive: false, extra_info: { audio_length: 4752 },
    usage: { total_tokens: 50 }, base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-design', request_id: 'req-design' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('design: the voice description and the preview line are required, and the line is at most 500 characters, checked before any request is sent', async () => {
  answeredDesign();
  seen.length = 0;
  await assert.rejects(tokenhub.run('design', { out: 'x', text: 'Hi' }, desctx()), /--prompt is required\./);
  await assert.rejects(tokenhub.run('design', { out: 'x', prompt: 'A warm voice' }, desctx()), /--text is required\./);
  await assert.rejects(tokenhub.run('design', { out: 'long', prompt: 'A warm voice', text: 'x'.repeat(501) }, desctx()),
    /--text: a voice-design preview line is at most 500 characters; this one has 501\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
  const full = await tokenhub.run('design', { out: 'full', prompt: 'A warm voice', text: 'y'.repeat(500) }, desctx());
  assert.equal(seen[0].body.preview_text.length, 500);
  assert.equal(full.receipt.trial_audio, 'assets/audio/design/full.mp3');
});

test('design: failures are refused with the reason and ids; 1008 is the account\'s balance; a missing voice id or preview audio says so', async () => {
  const args = { out: 'clone', prompt: 'A warm voice', text: 'Hello there.' };
  seen.length = 0;
  reply = () => [200, { trace_id: 'trace-bad', request_id: 'req-bad', base_resp: { status_code: 1026, status_msg: 'input content sensitive' } }];
  await assert.rejects(tokenhub.run('design', args, desctx()), (error) => {
    assert.match(error.message, /TokenHub could not design the voice: input content sensitive \(trace-bad, req-bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-tts/sync_design');
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' } }];
  await assert.rejects(tokenhub.run('design', args, desctx()), (error) => error.code === 'balance');
  reply = () => [200, { error: { message: 'model is required' }, request_id: 'req-top' }];
  await assert.rejects(tokenhub.run('design', args, desctx()), /TokenHub could not design the voice: model is required \(req-top\)\./);
  reply = () => [400, { base_resp: { status_code: 2013, status_msg: 'invalid model or parameter' }, trace_id: 'trace-400', request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('design', args, desctx()), /TokenHub could not design the voice: invalid model or parameter \(trace-400, req-400\)\./);
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('design', args, desctx()), /did not accept your key \(401\)/);
  reply = () => [200, { input_sensitive: false, base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('design', args, desctx()), /answered without a voice id/);
  reply = () => [200, null];
  await assert.rejects(tokenhub.run('design', args, desctx()), /answered without a voice id/);
  reply = () => [200, { voice_id: 'v', input_sensitive: true, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-sensitive' }];
  await assert.rejects(tokenhub.run('design', args, desctx()), (error) => {
    assert.match(error.message, /TokenHub could not design the voice: the description was flagged as sensitive \(req-sensitive\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { voice_id: 'v', base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-none' }];
  await assert.rejects(tokenhub.run('design', args, desctx()), (error) => {
    assert.match(error.message, /TokenHub designed the voice \(voice_id v, req-none\), but it answered without the preview audio it was asked to make\./);
    assert.equal(error.voiceMade.voice_id, 'v');
    assert.equal(error.voiceMade.request_id, 'req-none');
    return true;
  });
  reply = () => [200, { voice_id: 'v', trial_audio: 'not a link', base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('design', args, desctx()), (error) => /its preview audio has no web address/.test(error.message) && error.voiceMade?.voice_id === 'v');
});

test('design: a preview that cannot be fetched loses not the voice: the error carries its voice id and the answer\'s ids', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.url.pathname === '/v1/wand/minimax-tts/sync_design'
    ? [200, { voice_id: 'minimax_designed-0002', trial_audio: `${base}/gone.mp3`, extra_info: { audio_length: 1000 }, usage: { total_tokens: 9 },
      base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-d', request_id: 'req-d' }]
    : [404, {}];
  await assert.rejects(tokenhub.run('design', { out: 'warm', prompt: 'A warm voice', text: 'Hello there.' }, desctx()), (error) => {
    assert.match(error.message, /TokenHub designed the voice \(voice_id minimax_designed-0002, trace-d, req-d\), but its preview audio could not be fetched/);
    assert.deepEqual(error.voiceMade, { provider: 'tokenhub', model: 'minimax-voice-design', voice_id: 'minimax_designed-0002', input_sensitive: false,
      extra_info: { audio_length: 1000 }, usage: { total_tokens: 9 }, base_resp: { status_code: 0, status_msg: 'success' }, trace_id: 'trace-d', request_id: 'req-d' });
    assert.notEqual(error.rejected, true, 'not a refusal: the voice was made');
    return true;
  });
});

/** A voice-clone run's context: the recording given with --src. */
const clonectx = (extra = {}) => ({ key: KEY, root: '', model: 'minimax-speech-2.8-hd', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([9, 8, 7]), ...extra });

test('clone: MiniMax 音色复刻 clones the recording, fetches its preview and lands it; a preview that cannot be fetched keeps the voice id', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  let preview = `${base}/made.mp3`;
  reply = (call) => call.url.pathname === '/v1/wand/minimax-tts/sync_clone'
    ? [200, { voice_id: 'minimax_cloned-0001', demo_audio: preview, extra_info: { audio_length: 2000 },
      base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-clone' }]
    : [404, {}];
  seen.length = 0;
  const args = { out: 'me', src: 'assets/upload/me.wav', text: 'Hello there.' };
  const result = await tokenhub.run('clone', args, clonectx());
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), ['POST /v1/wand/minimax-tts/sync_clone', 'GET /made.mp3']);
  assert.deepEqual(seen[0].body, { model: 'minimax-voice-clone', audio_data: Buffer.from([9, 8, 7]).toString('base64'),
    tts_model: 'minimax-speech-2.8-hd', text: 'Hello there.', output_format: 'url' });
  assert.equal(result.files[0].path, 'assets/audio/clone/me.mp3');
  assert.equal(result.receipt.voice_id, 'minimax_cloned-0001');
  assert.equal(result.receipt.demo_audio, 'assets/audio/clone/me.mp3');
  assert.equal(result.receipt.request_id, 'req-clone');

  preview = `${base}/gone.mp3`;
  await assert.rejects(tokenhub.run('clone', args, clonectx()), (error) => {
    assert.match(error.message, /TokenHub cloned the voice \(voice_id minimax_cloned-0001, req-clone\), but its preview audio could not be fetched/);
    assert.equal(error.voiceMade.voice_id, 'minimax_cloned-0001');
    assert.equal(error.voiceMade.model, 'minimax-speech-2.8-hd');
    return true;
  });
  preview = 'not a link';
  await assert.rejects(tokenhub.run('clone', args, clonectx()), (error) => error.voiceMade?.voice_id === 'minimax_cloned-0001');
  await assert.rejects(tokenhub.run('clone', { ...args, src: 'assets/upload/me.mp4' }, clonectx()), /takes mp3, m4a or wav recordings/);
});

test('tts: an answer without audio or with an address that is no link is refused', async () => {
  reply = () => [200, { status: 'completed', data: { status: 1 }, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-empty' }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'none', voice: 'v' }, tctx()), /answered without the voice-over/);
  reply = () => [200, { status: 'completed', data: { audio: 'not a link', status: 2 }, base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'weird', voice: 'v' }, tctx()), /answered without an audio file address/);
  reply = () => [200, null];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'null', voice: 'v' }, tctx()), /answered without the voice-over/);
  reply = () => [200, { status: 'completed', data: null, base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('tts', { text: 'x', out: 'empty', voice: 'v' }, tctx()), /answered without the voice-over/);
});

/** A run whose WAND-Dubbing-STS-V1 job is submitted, polled while in progress and completed with its MP3 (44.1 kHz mono, 64 kbps). */
const answeredSts = (extra = {}, output = {}, usage = {}) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  let polls = 0;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/dubbing/async_generation') {
      return [200, { request_id: 'req-sts-submit', id: 'th_sts-1', created_at: 1753172400, status: 'queued' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/dubbing/tasks/th_sts-1') {
      polls += 1;
      if (polls === 1) return [200, { request_id: 'req-sts-poll', id: 'th_sts-1', object: 'dubbing.task', status: 'in_progress' }];
      return [200, { request_id: 'req-sts-done', id: 'th_sts-1', object: 'dubbing.task', created_at: 1753172410, status: 'completed',
        output: { result_url: `${base}/changed.mp3`, ...output }, usage: { total_tokens: 5838, duration: 2, ...usage }, ...extra }];
    }
    return [404, {}];
  };
};
/** A voice-change run's context: a project file with a public address. */
const stsctx = (extra = {}) => ({ key: KEY, root: '', model: 'wand-dubbing-sts-v1', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), link: async (path) => `https://files.example.com/${path.split('/').pop()}`, ...extra });

test('sts: WAND-Dubbing-STS-V1 sends the public address and voice, waits for the job and lands the MP3', async () => {
  answeredSts();
  seen.length = 0;
  const linked = [];
  const result = await tokenhub.run('sts', { out: 'changed', src: 'assets/upload/take.wav', voice: 'minimax_voice-1' },
    stsctx({ link: async (path) => { linked.push(path); return `https://files.example.com/${path.split('/').pop()}`; } }));
  assert.deepEqual(linked, ['assets/upload/take.wav']);
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), [
    'POST /v1/wand/dubbing/async_generation', 'GET /v1/wand/dubbing/tasks/th_sts-1', 'GET /v1/wand/dubbing/tasks/th_sts-1', 'GET /changed.mp3',
  ]);
  const submit = seen[0];
  assert.equal(submit.headers.authorization, `Bearer ${KEY}`);
  assert.equal(submit.headers['content-type'], 'application/json');
  assert.deepEqual(submit.body, { model: 'wand-dubbing-sts-v1', input_url: 'https://files.example.com/take.wav', voice_id: 'minimax_voice-1' });
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[2].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[3].headers.authorization, undefined, 'the key is not sent for the file');
  assert.equal(result.files[0].path, 'assets/audio/vo/changed.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/vo/changed.mp3', kind: 'audio', dur: 2, voice: 'minimax_voice-1',
    from: { mode: 'sts', src: 'assets/upload/take.wav', voice: 'minimax_voice-1', provider: 'tokenhub', model: 'wand-dubbing-sts-v1' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'wand-dubbing-sts-v1', src: 'assets/audio/vo/changed.mp3', dur: 2,
    voice: 'minimax_voice-1', of: 'assets/upload/take.wav', taskId: 'th_sts-1', requestId: 'req-sts-done' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('sts: a job kept with the run is waited for on resume: nothing is linked, cloned or submitted again', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.url.pathname === '/v1/wand/dubbing/tasks/th_sts-kept'
    ? [200, { request_id: 'req-kept', id: 'th_sts-kept', status: 'completed', output: { result_url: `${base}/changed.mp3` }, usage: { duration: 2 } }] : [404, {}];
  seen.length = 0;
  const linked = [];
  const result = await tokenhub.run('sts', { out: 'changed', src: 'assets/upload/take.wav', 'voice-sample': 'assets/upload/mine.wav' },
    stsctx({ resume: { task: 'th_sts-kept' }, link: async (path) => { linked.push(path); return `https://files.example.com/${path.split('/').pop()}`; } }));
  assert.deepEqual(linked, [], 'the recording was not linked again');
  assert.ok(seen.every((c) => c.method === 'GET'), 'nothing was submitted again');
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), ['GET /v1/wand/dubbing/tasks/th_sts-kept', 'GET /changed.mp3']);
  assert.equal(result.receipt.taskId, 'th_sts-kept');
  assert.equal(result.files[0].path, 'assets/audio/vo/changed.mp3');
});

test('sts: a recording without a public address, a missing voice and an asked part are refused before any request', async () => {
  answeredSts();
  seen.length = 0;
  await assert.rejects(tokenhub.run('sts', { out: 'x', src: 'take.wav', voice: 'v' }, sctx()), /with your own TokenHub key it cannot reach a file on this computer/);
  await assert.rejects(tokenhub.run('sts', { out: 'x', src: 'take.wav' }, stsctx()), /--voice is required/);
  await assert.rejects(tokenhub.run('sts', { out: 'x', src: 'take.wav', voice: 'v', from: 1, to: 2 }, stsctx()), /not a part of it/);
  await assert.rejects(tokenhub.run('sts', { out: 'x', src: 'take.wav', voice: 'v', track: 2 }, stsctx()), /not a part of it/);
  await assert.rejects(tokenhub.run('sts', { out: 'x', src: 'take.wav', voice: 'v' }, stsctx({ link: async () => 'file:///take.wav' })), /needs a public http or https web address/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('sts: task failures and malformed answers are refused with the reason and ids; a hand-off keeps the link', async () => {
  seen.length = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { request_id: 'req-sts-submit', id: 'th_sts-bad', status: 'queued' }];
    if (call.url.pathname === '/v1/wand/dubbing/tasks/th_sts-bad') {
      return [200, { request_id: 'req-sts-failed', id: 'th_sts-bad', status: 'failed',
        error: { code: '400002', message: 'voice_id is not supported by the upstream engine', message_zh: '音色不受支持', type: 'CodeInvalidParameter',
          source: 'client', request_id: 'req-sts-error' } }];
    }
    return [404, {}];
  };
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), (error) => {
    assert.match(error.message, /TokenHub could not change the voice: voice_id is not supported by the upstream engine \(th_sts-bad, req-sts-failed, req-sts-error\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.filter((c) => c.method === 'GET').length, 1, 'polled once, then stopped');
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'req-sts-submit', id: 'th_sts-b', status: 'queued' }] : [404, {}];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), /TokenHub answered 404/);
  reply = () => [400, { error: { message: 'model is required', code: '400001' }, request_id: 'req-sts-400' }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), /TokenHub could not change the voice: model is required \(req-sts-400\)\./);
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), /did not accept your key \(401\)/);
  reply = () => [200, { base_resp: { status_code: 1026, status_msg: 'input content sensitive' }, request_id: 'req-sts-base' }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), (error) => {
    assert.match(error.message, /TokenHub could not change the voice: input content sensitive \(req-sts-base\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'account balance insufficient' } }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), (error) => error.code === 'balance');
  reply = () => [200, { Code: 400002, Message: 'bad code', request_id: 'req-sts-code' }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()),
    /TokenHub could not change the voice: bad code \(req-sts-code\)\./);
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'req-sts-submit', id: 'th_sts-str', status: 'queued' }]
    : [200, { id: 'th_sts-str', status: 'failed', error: 'voice is gone', request_id: 'req-sts-str' }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()),
    /TokenHub could not change the voice: voice is gone \(th_sts-str, req-sts-str\)\./);
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'req-sts-submit', id: 'th_sts-plain', status: 'queued' }]
    : [200, { id: 'th_sts-plain', status: 'failed', request_id: 'req-sts-plain' }];
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()),
    /TokenHub could not change the voice: failed \(th_sts-plain, req-sts-plain\)\./);
  answeredSts({}, { result_url: '' });
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), /answered without the voice-change recording/);
  answeredSts({}, { result_url: 'not-a-link' });
  await assert.rejects(tokenhub.run('sts', { out: 'bad', src: 'take.wav', voice: 'v' }, stsctx()), /answered without a voice-change file address/);
  seen.length = 0;
  answeredSts({}, {}, { duration: 7 });
  const handed = await tokenhub.run('sts', { out: 'kept', src: 'take.wav', voice: 'v' }, stsctx({ handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/audio/vo/kept.mp3', url: `${process.env.OPENFILM_TOKENHUB_URL}/changed.mp3`, type: 'audio/mpeg' }]);
  assert.equal(handed.receipt.dur, 7, 'without the file, the billed seconds are all that is known');
  assert.equal(seen.filter((c) => c.url.pathname === '/changed.mp3').length, 0, 'nothing was fetched');
});

test('sts: a voice recording given with --voice-sample is cloned first, then its returned voice_id changes the voice', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-tts/sync_clone') {
      return [200, { voice_id: 'minimax_cloned-9001', input_sensitive: false, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-clone' }];
    }
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/dubbing/async_generation') {
      return [200, { request_id: 'req-sts-submit', id: 'th_sts-2', status: 'queued' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/dubbing/tasks/th_sts-2') {
      return [200, { request_id: 'req-sts-done', id: 'th_sts-2', status: 'completed', output: { result_url: `${base}/changed.mp3` }, usage: { duration: 2 } }];
    }
    return [404, {}];
  };
  seen.length = 0;
  const sample = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
  const result = await tokenhub.run('sts', { out: 'mine', src: 'take.wav', voice: 'my:ada', 'voice-sample': 'assets/upload/me.wav' },
    stsctx({ read: async (path) => { assert.equal(path, 'assets/upload/me.wav'); return sample; } }));
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), [
    'POST /v1/wand/minimax-tts/sync_clone', 'POST /v1/wand/dubbing/async_generation', 'GET /v1/wand/dubbing/tasks/th_sts-2', 'GET /changed.mp3',
  ]);
  assert.deepEqual(seen[0].body, { model: 'minimax-voice-clone', audio_data: Buffer.from(sample).toString('base64'), tts_model: 'minimax-speech-2.8-hd' });
  assert.equal(seen[1].body.voice_id, 'minimax_cloned-9001');
  assert.equal(result.receipt.voice, 'my:ada');
  assert.equal(result.index[0].from.mode, 'sts');
});

/** A run whose MiniMax voice query answers the account's voices (system, clone and design) and its voice slots. */
const answeredVoices = (extra = {}) => {
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-tts/resource/voice_query') {
      return [200, { base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-voices', total_count: 3,
        voice_slot: { limit: 10, used: 3, remaining: 7 },
        voices: [
          { voice_id: 'Chinese (Mandarin)_Warm_Girl', name: '暖阳阿暖', description: '温暖亲切的年轻女声', category: 'system',
            gender: 'female', age: 'youth', languages: ['zh', 'en'], labels: ['warm'], scenes: ['narration'], audio_url: 'https://audio.example.com/a.mp3' },
          { voice_id: 'minimax_cloned-0001', name: 'My Clone', description: 'My own voice', category: 'clone',
            gender: 'male', age: 'middle_aged', languages: ['zh'], labels: ['personal'], scenes: ['voice-over'], audio_url: 'https://audio.example.com/b.mp3' },
          { voice_id: 'design-0002', name: '', description: '', category: 'design',
            gender: 'unknown', age: 'unknown', languages: [], labels: [], scenes: [], audio_url: '' },
        ], ...extra }];
    }
    return [404, {}];
  };
};
/** A voice run's context. */
const voctx = (extra = {}) => ({ key: KEY, root: '', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
/** The one request of one voice query. */
const voiceCall = async (args) => {
  answeredVoices();
  seen.length = 0;
  await tokenhub.run('voice', args, voctx());
  return seen[0];
};

test('voice: the account\'s voices are asked for at the guide\'s query address, unfiltered by default, in the fields every service gives', async () => {
  answeredVoices();
  seen.length = 0;
  const result = await tokenhub.run('voice', {}, voctx());
  assert.equal(seen.length, 1, 'one free query, no file fetched');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-tts/resource/voice_query');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, {}, 'no filter given is the guide\'s empty body: every voice');
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.index, []);
  assert.deepEqual(result.receipt, {
    provider: 'tokenhub',
    voices: [
      { voiceId: 'Chinese (Mandarin)_Warm_Girl', name: '暖阳阿暖', language: 'zh, en', gender: 'f', description: '温暖亲切的年轻女声' },
      { voiceId: 'minimax_cloned-0001', name: 'My Clone', language: 'zh', gender: 'm', description: 'My own voice' },
      { voiceId: 'design-0002', name: 'design-0002', language: null, gender: null, description: null },
    ],
    notes: ['TokenHub voice slots: 3 used of 10, 7 remaining.'],
  });
});

test('voice: every guide filter goes in the query body only when given, and --language narrows to its language code', async () => {
  assert.deepEqual((await voiceCall({ 'voice-id': 'minimax_cloned-0001', 'voice-type': 'clone', 'voice-name': 'my',
    description: 'own', gender: 'm', age: 'middle_aged', language: 'zh-CN', labels: ['personal', 'warm'], scenes: 'voice-over' })).body, {
    voice_id: 'minimax_cloned-0001', voice_type: 'clone', voice_name: 'my', description: 'own',
    gender: 'male', age: 'middle_aged', languages: ['zh'], labels: ['personal', 'warm'], scenes: ['voice-over'],
  });
  assert.deepEqual((await voiceCall({ gender: 'f', language: 'en_US', labels: 'warm', scenes: ['narration'] })).body,
    { gender: 'female', languages: ['en'], labels: ['warm'], scenes: ['narration'] });
  assert.deepEqual((await voiceCall({ gender: 'unknown', age: 'unknown', 'voice-type': 'design' })).body,
    { gender: 'unknown', age: 'unknown', voice_type: 'design' });
});

test('voice: --prompt searches names, descriptions, labels and scenes, falling back to all with a note when nothing matches', async () => {
  answeredVoices();
  const warm = await tokenhub.run('voice', { prompt: '温暖 narration' }, voctx());
  assert.deepEqual(warm.receipt.voices.map((v) => v.voiceId), ['Chinese (Mandarin)_Warm_Girl']);
  const tagged = await tokenhub.run('voice', { prompt: 'personal' }, voctx());
  assert.deepEqual(tagged.receipt.voices.map((v) => v.voiceId), ['minimax_cloned-0001']);
  const about = await tokenhub.run('voice', { prompt: 'own voice' }, voctx());
  assert.deepEqual(about.receipt.voices.map((v) => v.voiceId), ['minimax_cloned-0001']);
  const missed = await tokenhub.run('voice', { prompt: 'yodeling' }, voctx());
  assert.equal(missed.receipt.voices.length, 3, 'all the voices are shown when none matched');
  assert.deepEqual(missed.receipt.notes, ['no voice matched "yodeling"; these are others', 'TokenHub voice slots: 3 used of 10, 7 remaining.']);
});

test('voice: --limit caps the list with a note, and a clone or design list that is empty says when they join it', async () => {
  answeredVoices();
  const short = await tokenhub.run('voice', { limit: 1 }, voctx());
  assert.equal(short.receipt.voices.length, 1);
  assert.deepEqual(short.receipt.notes, [
    'TokenHub has 3 voices matching; showing 1 (use --limit to show more)',
    'TokenHub voice slots: 3 used of 10, 7 remaining.',
  ]);
  reply = () => [200, { base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-empty', total_count: 0 }];
  const clone = await tokenhub.run('voice', { 'voice-type': 'clone' }, voctx());
  assert.deepEqual(clone.receipt, { provider: 'tokenhub', voices: [],
    notes: ['Cloned and designed voices are listed after they are first used for a voice-over.'] });
  const design = await tokenhub.run('voice', { 'voice-type': 'design' }, voctx());
  assert.deepEqual(design.receipt.notes, ['Cloned and designed voices are listed after they are first used for a voice-over.']);
  const system = await tokenhub.run('voice', { 'voice-type': 'system' }, voctx());
  assert.equal(system.receipt.notes, undefined, 'a system list with none has nothing to explain');
});

test('voice: entries without a voice_id are left out, a partial voice_slot says what it knows, and total_count 0 with no voices is empty', async () => {
  reply = () => [200, { base_resp: { status_code: 0, status_msg: 'success' }, total_count: 3, voice_slot: { used: 2 },
    voices: [null, { name: 'no id' }, { voice_id: 'v-1', name: 'One', gender: 'MALE', languages: 'zh' }] }];
  const odd = await tokenhub.run('voice', {}, voctx());
  assert.deepEqual(odd.receipt, { provider: 'tokenhub',
    voices: [{ voiceId: 'v-1', name: 'One', language: 'zh', gender: 'm', description: null }],
    notes: ['TokenHub voice slots: 2 used of ?, ? remaining.'] });
  reply = () => [200, { base_resp: { status_code: 0, status_msg: 'success' }, total_count: 0 }];
  const none = await tokenhub.run('voice', {}, voctx());
  assert.deepEqual(none.receipt, { provider: 'tokenhub', voices: [] });
});

test('voice: gateway refusals on HTTP 200 and kept 4xx answers are refused with the reason and ids; 1008 is the account\'s balance', async () => {
  reply = () => [200, { base_resp: { status_code: 1026, status_msg: 'input content sensitive' }, trace_id: 'trace-bad', request_id: 'req-bad' }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), (error) => {
    assert.match(error.message, /TokenHub could not list voices: input content sensitive \(trace-bad, req-bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' }, trace_id: 't', request_id: 'r' }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), (error) => error.code === 'balance');
  reply = () => [200, { error: { code: '502001', message: 'voice_id not found' }, trace_id: 'trace-err', request_id: 'req-err' }];
  await assert.rejects(tokenhub.run('voice', { 'voice-id': 'nope' }, voctx()), (error) => {
    assert.match(error.message, /TokenHub could not list voices: voice_id not found \(trace-err, req-err\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [400, { base_resp: { status_code: 2013, status_msg: 'invalid model or parameter' }, trace_id: 'trace-400', request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), /TokenHub could not list voices: invalid model or parameter \(trace-400, req-400\)\./);
  reply = () => [429, { error: { message: 'too many requests', code: '429001' }, request_id: 'req-429' }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), (error) => {
    assert.match(error.message, /TokenHub could not list voices: too many requests \(req-429\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [402, { error: { message: 'Insufficient Balance', code: '403004', type: 'gateway_error', request_id: 'req-402' } }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.', code: '401002', type: 'gateway_error', request_id: 'req-401' } }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), /did not accept your key \(401\)/);
});

test('voice: invalid filters are refused before any request, and answers without a voice list or missing counted voices are refused', async () => {
  seen.length = 0;
  await assert.rejects(tokenhub.run('voice', { 'voice-type': 'premium' }, voctx()),
    /--voice-type: TokenHub takes system, clone, design; premium is not one\./);
  await assert.rejects(tokenhub.run('voice', { age: 'old' }, voctx()),
    /--age: TokenHub takes child, teenager, youth, middle_aged, senior, unknown; old is not one\./);
  await assert.rejects(tokenhub.run('voice', { gender: 'other' }, voctx()),
    /--gender: TokenHub takes m, f or unknown; other is not one\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
  reply = () => [200, { base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), /answered without the voice list\./);
  reply = () => [200, null];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), /answered without the voice list\./);
  reply = () => [200, { base_resp: { status_code: 0 }, total_count: 2 }];
  await assert.rejects(tokenhub.run('voice', {}, voctx()), /answered without the voices it counted\./);
});

/** A run whose WAND-Dubbing-STS-V1 voice query answers every voice the voice-change job takes (the WAND AI 配音 guide, §3). */
const answeredDubbingVoices = (extra = {}) => {
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/dubbing/resource/voice_query') {
      return [200, { base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-dubbing-voices', total_count: 4,
        voices: [
          { voice_id: 's1_bella', name: 'Bella - Professional, Bright, Warm', description: '温暖、明亮且专业，带有标准美式口音和打磨细腻的叙事质感。',
            audio_url: 'https://audio.example.com/bella.wav', gender: 'female', age: 'middle_aged', languages: ['en', 'zh'],
            labels: ['温柔', '知性'], scenes: ['教学', '音色转换'], category: 'system' },
          { voice_id: 's1_leo', name: 'Leo - Deep Narrator', description: '低沉男声', audio_url: 'https://audio.example.com/leo.wav',
            gender: 'male', age: 'youth', languages: ['zh'], scenes: ['解说', '音色转换'], category: 'system' },
          { voice_id: 's1_mystery', name: '', description: '', audio_url: 'javascript:alert(1)', gender: 'unknown', age: 'unknown',
            languages: [], category: 'system' },
          { name: 'missing id' },
        ], ...extra }];
    }
    return [404, {}];
  };
};

test('voice --for sts: the voices for WAND-Dubbing-STS-V1 are asked for with an empty body and listed with preview and tags', async () => {
  answeredDubbingVoices();
  seen.length = 0;
  const result = await tokenhub.run('voice', { for: 'sts' }, voctx());
  assert.equal(seen.length, 1, 'one free query, no file fetched');
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/dubbing/resource/voice_query');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, {}, 'the guide\'s empty body');
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.index, []);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', voices: [
    { voiceId: 's1_bella', name: 'Bella - Professional, Bright, Warm', language: 'en, zh', gender: 'f',
      description: '温暖、明亮且专业，带有标准美式口音和打磨细腻的叙事质感。', age: 'middle',
      audioUrl: 'https://audio.example.com/bella.wav', tags: ['温柔', '知性', '教学', '音色转换'] },
    { voiceId: 's1_leo', name: 'Leo - Deep Narrator', language: 'zh', gender: 'm', description: '低沉男声', age: 'young',
      audioUrl: 'https://audio.example.com/leo.wav', tags: ['解说', '音色转换'] },
    { voiceId: 's1_mystery', name: 's1_mystery', language: null, gender: null, description: null, age: null, audioUrl: null, tags: [] },
  ] });
});

test('voice --for sts: filters and prompt narrow the list here, since the endpoint ignores them, with an empty body always', async () => {
  answeredDubbingVoices();
  const ids = async (args) => {
    seen.length = 0;
    const result = await tokenhub.run('voice', { for: 'sts', ...args }, voctx());
    assert.deepEqual(seen[0].body, {}, 'the endpoint takes no filters');
    assert.equal(seen[0].url.pathname, '/v1/wand/dubbing/resource/voice_query');
    return result.receipt.voices.map((v) => v.voiceId);
  };
  assert.deepEqual(await ids({ language: 'zh-CN' }), ['s1_bella', 's1_leo']);
  assert.deepEqual(await ids({ language: 'en' }), ['s1_bella']);
  assert.deepEqual(await ids({ gender: 'f' }), ['s1_bella']);
  assert.deepEqual(await ids({ gender: 'unknown' }), ['s1_mystery']);
  assert.deepEqual(await ids({ age: 'middle_aged' }), ['s1_bella']);
  assert.deepEqual(await ids({ age: 'unknown' }), ['s1_mystery']);
  assert.deepEqual(await ids({ 'voice-id': 's1_leo' }), ['s1_leo']);
  assert.deepEqual(await ids({ 'voice-name': 'bella' }), ['s1_bella']);
  assert.deepEqual(await ids({ description: '低沉' }), ['s1_leo']);
  assert.deepEqual(await ids({ labels: ['温柔'] }), ['s1_bella']);
  assert.deepEqual(await ids({ scenes: ['音色转换'] }), ['s1_bella', 's1_leo']);
  assert.deepEqual(await ids({ scenes: ['解说'], prompt: 'deep' }), ['s1_leo']);
  assert.deepEqual(await ids({ 'voice-type': 'system' }), ['s1_bella', 's1_leo', 's1_mystery']);
  assert.deepEqual(await ids({ 'voice-type': 'clone' }), []);
  const limited = await tokenhub.run('voice', { for: 'sts', limit: 1 }, voctx());
  assert.equal(limited.receipt.voices.length, 1);
  assert.deepEqual(limited.receipt.notes, ['TokenHub has 3 voices matching; showing 1 (use --limit to show more)']);
  const missed = await tokenhub.run('voice', { for: 'sts', prompt: 'robot' }, voctx());
  assert.equal(missed.receipt.voices.length, 3);
  assert.deepEqual(missed.receipt.notes, ['no voice matched "robot"; these are others']);
});

test('voice --for sts: a bad --for and invalid filters are refused before any request; gateway refusals and malformed answers are refused', async () => {
  seen.length = 0;
  await assert.rejects(tokenhub.run('voice', { for: 'mp3' }, voctx()), /--for: TokenHub takes tts or sts; mp3 is not one\./);
  await assert.rejects(tokenhub.run('voice', { for: 'sts', 'voice-type': 'premium' }, voctx()),
    /--voice-type: TokenHub takes system, clone, design; premium is not one\./);
  await assert.rejects(tokenhub.run('voice', { for: 'sts', age: 'old' }, voctx()),
    /--age: TokenHub takes child, teenager, youth, middle_aged, senior, unknown; old is not one\./);
  await assert.rejects(tokenhub.run('voice', { for: 'sts', gender: 'other' }, voctx()),
    /--gender: TokenHub takes m, f or unknown; other is not one\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
  reply = () => [200, { base_resp: { status_code: 1026, status_msg: 'input content sensitive' }, trace_id: 'trace-dub', request_id: 'req-dub' }];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), (error) => {
    assert.match(error.message, /TokenHub could not list voices: input content sensitive \(trace-dub, req-dub\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [400, { base_resp: { status_code: 400002, status_msg: 'bad parameter' }, request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), /TokenHub could not list voices: bad parameter \(req-400\)\./);
  reply = () => [429, { error: { message: 'too many requests' }, request_id: 'req-429' }];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), /TokenHub could not list voices: too many requests \(req-429\)\./);
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), /did not accept your key \(401\)/);
  reply = () => [200, { base_resp: { status_code: 0, status_msg: 'success' } }];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), /answered without the voice list\./);
  reply = () => [200, null];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), /answered without the voice list\./);
  reply = () => [200, { base_resp: { status_code: 0 }, total_count: 2 }];
  await assert.rejects(tokenhub.run('voice', { for: 'sts' }, voctx()), /answered without the voices it counted\./);
});

/** A run whose WAND-ASR-V1 transcript answers at once with sentences and millisecond timings. */
const answeredAsr = (extra = {}, output = {}) => {
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/asrproxy/sync_transcribe') {
      return [200, { id: 'th_asr_1', object: 'asr.task', created_at: 1721808000, status: 'completed', request_id: 'req-asr',
        output: { source: 'zh', duration_ms: 15230, text: '大家好，欢迎来到今天的会议 今天我们讨论产品规划',
          sentences: [
            { begin_ms: 500, end_ms: 3200, text: '大家好，欢迎来到今天的会议' },
            { begin_ms: 3500, end_ms: 5800, text: '今天我们讨论产品规划' },
          ], subtitle_url: 'https://cos.example.com/subtitle/x.srt', ...output },
        usage: { total_token: 761 }, ...extra }];
    }
    return [404, {}];
  };
};
/** An asr run's context. */
const actx = (extra = {}) => ({ key: KEY, root: '', model: 'wand-asr-v1', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
/** A little WAV header: what `read` gives for speech the engine copied, or a test's own. */
const wavBytes = new Uint8Array(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.from([1, 2, 3, 4])]));

test('asr: WAND-ASR-V1 speech is posted inline as Base64 to the sync endpoint and its sentences become timed tokens', async () => {
  answeredAsr();
  seen.length = 0;
  const result = await tokenhub.run('asr', { src: 'assets/talk.wav' }, actx({ read: async () => wavBytes }));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].method, 'POST');
  assert.equal(seen[0].url.pathname, '/v1/wand/asrproxy/sync_transcribe');
  assert.equal(seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[0].headers['content-type'], 'application/json');
  assert.deepEqual(seen[0].body, { model: 'wand-asr-v1', data: Buffer.from(wavBytes).toString('base64'), voice_encode_format: 'wav' });
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.index, [{ src: 'assets/talk.wav', dur: 15.23, text: '大家好，欢迎来到今天的会议 今天我们讨论产品规划', transcribed: true, words: [
    { token: '大家好，欢迎来到今天的会议', start: 0.5, end: 3.2 },
    { token: '今天我们讨论产品规划', start: 3.5, end: 5.8 },
  ] }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'wand-asr-v1', src: 'assets/talk.wav', dur: 15.23,
    text: '大家好，欢迎来到今天的会议 今天我们讨论产品规划', words: 2, language: 'zh', requestId: 'req-asr' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('asr: MP3 and Ogg speech name their coding, other bytes are left to auto, and Hy-ASR-3.0-Preview is the WAND sync endpoint under its own name', async () => {
  answeredAsr({}, { text: 'One two.', sentences: [] });
  const mp3 = new Uint8Array(Buffer.concat([Buffer.from('ID3'), Buffer.alloc(12)]));
  seen.length = 0;
  const one = await tokenhub.run('asr', { src: 'line.mp3' }, actx({ model: undefined, read: async () => mp3 }));
  assert.deepEqual(seen[0].body, { model: 'wand-asr-v1', data: Buffer.from(mp3).toString('base64'), voice_encode_format: 'mp3' });
  assert.equal(one.receipt.model, 'wand-asr-v1');
  seen.length = 0;
  await tokenhub.run('asr', { src: 'frame.mp3' }, actx({ read: async () => new Uint8Array([0xff, 0xfb, 0x90, 0x00]) }));
  assert.equal(seen[0].body.voice_encode_format, 'mp3');
  const ogg = new Uint8Array(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(12)]));
  seen.length = 0;
  await tokenhub.run('asr', { src: 'line.ogg' }, actx({ read: async () => ogg }));
  assert.equal(seen[0].body.voice_encode_format, 'ogg');
  seen.length = 0;
  await tokenhub.run('asr', { src: 'line.m4a' }, actx({ read: async () => new Uint8Array([1, 2, 3]) }));
  assert.deepEqual(seen[0].body, { model: 'wand-asr-v1', data: 'AQID' });
  await tokenhub.run('asr', { src: 'line.wav' }, actx({ model: 'hy-asr-3.0-preview', read: async () => wavBytes }));
  assert.deepEqual(seen.at(-1).body, { model: 'hy-asr-3.0-preview', data: Buffer.from(wavBytes).toString('base64'), voice_encode_format: 'wav' });
  assert.equal(seen.at(-1).url.pathname, '/v1/wand/asrproxy/sync_transcribe');
});

test('asr: Hy ASR 3.0 posts short speech to Tenlai\'s sentence recognition with its length, and its text alone is the transcript', async () => {
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/tenlai/asrproxy/hy/sentence_recognition') {
      return [200, { output: { duration_ms: 15230, text: '大家好，欢迎来到今天的会议 今天我们讨论产品规划', request_id: 'req-hy', status: 'completed' } }];
    }
    return [404, {}];
  };
  const line = actx({ model: 'hy-asr-3.0' });
  seen.length = 0;
  const result = await tokenhub.run('asr', { src: 'assets/line.wav' }, { ...line, read: async () => wavBytes });
  assert.equal(seen[0].url.pathname, '/v1/tenlai/asrproxy/hy/sentence_recognition');
  assert.deepEqual(seen[0].body, { model: 'hy-asr-3.0', source_type: 1, data: Buffer.from(wavBytes).toString('base64'), data_len: wavBytes.length, voice_encode_format: 'wav' });
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.index, [{ src: 'assets/line.wav', dur: 15.23, text: '大家好，欢迎来到今天的会议 今天我们讨论产品规划', words: [], transcribed: true }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'hy-asr-3.0', src: 'assets/line.wav', dur: 15.23,
    text: '大家好，欢迎来到今天的会议 今天我们讨论产品规划', words: 0, requestId: 'req-hy' });
  /* the guide names pcm, wav, mp3, silk, speex, m4a, aac and amr to it, told from the file's first bytes (hyCodingOf): without the name the service closes the connection, so what cannot be named is refused here, unsent */
  seen.length = 0;
  await tokenhub.run('asr', { src: 'line.mp3' }, { ...line, read: async () => new Uint8Array(Buffer.concat([Buffer.from('ID3'), Buffer.alloc(12)])) });
  assert.deepEqual(seen[0].body, { model: 'hy-asr-3.0', source_type: 1, data: Buffer.from('ID3' + '\0'.repeat(12)).toString('base64'), data_len: 15, voice_encode_format: 'mp3' });
  const headed = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p))));
  const mp4 = (brand) => headed([0, 0, 0, 0x18], 'ftyp', brand, '\0\0\0\0');
  const cases = [
    [mp4('M4A '), 'm4a'], [headed([0xff, 0xf1, 0x60, 0x40]), 'aac'], ['#!AMR\n', 'amr'], ['#!SILK_V3', 'silk'],
    /* a sync word with a layer is MP3, not ADTS */
    [[0xff, 0xfb, 0x90, 0x00], 'mp3'],
  ];
  for (const [bytes, coding] of cases) {
    seen.length = 0;
    reply = () => [200, { output: { duration_ms: 1000, text: 'ok' }, status: 'completed', request_id: 'req-coding' }];
    await tokenhub.run('asr', { src: 'line.bin' }, { ...line, read: async () => headed(bytes) });
    assert.equal(seen[0].body.voice_encode_format, coding, `${coding} is named`);
    assert.equal(seen[0].body.data_len, bytes.length);
  }
  /* a video, and a coding OpenFilm cannot tell, are refused before anything is sent: the service answers "Audio decoding failed" for a clip with a picture, and closes the connection otherwise */
  const ogg = headed('OggS', '\0\0\0\0\0\0\0\0\0\0\0\0');
  seen.length = 0;
  await assert.rejects(tokenhub.run('asr', { src: 'clip.mp4' }, { ...line, read: async () => mp4('isom') }),
    /Hy ASR 3\.0 transcribes sound, not a video file: clip\.mp4 has a picture in it\. Save its sound as a WAV or MP3 first\./);
  await assert.rejects(tokenhub.run('asr', { src: 'line.ogg' }, { ...line, read: async () => ogg }),
    /Hy ASR 3\.0 takes sound coded as pcm, wav, mp3, silk, speex, m4a, aac or amr, and OpenFilm cannot tell how line\.ogg is coded\. Save it as a WAV or MP3 first\./);
  assert.equal(seen.length, 0, 'nothing is sent of what the service cannot take');
  /* from a web address when the run gives one */
  seen.length = 0;
  await tokenhub.run('asr', { src: 'line.wav' }, { ...line, read: async () => wavBytes, link: async () => 'https://example.com/line.wav' });
  assert.deepEqual(seen[0].body, { model: 'hy-asr-3.0', source_type: 0, input_url: 'https://example.com/line.wav', voice_encode_format: 'wav' });
  /* a failed status and an error are refused, with the request id the answer carries in output */
  reply = () => [200, { output: { status: 'failed', request_id: 'req-bad', error: { code: 'InvalidParameter', message: 'bad data' } } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, { ...line, read: async () => wavBytes }), /TokenHub could not transcribe it: bad data \(req-bad\)/);
  reply = () => [200, { output: { status: 'queued' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, { ...line, read: async () => wavBytes }), /could not transcribe it: queued/);
  reply = () => [200, { output: { duration_ms: 1000 } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, { ...line, read: async () => wavBytes }), /answered without the transcript/);
  /* as the gateway says it, with HTTP 200: the code and the message in its words, and its request id */
  reply = () => [200, { Response: { Error: { Code: 'InvalidParameterValue', Message: 'audio exceeds limit, duration 65000 ms, base64 2773336 bytes' }, RequestId: 'd590-4adc' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'long.wav' }, { ...line, read: async () => wavBytes }),
    /TokenHub could not transcribe it: InvalidParameterValue: audio exceeds limit, duration 65000 ms, base64 2773336 bytes \(d590-4adc\)/);
  reply = () => [200, { Response: { Error: { Code: 'InvalidParameterValue', Message: 'Audio decoding failed, please check the audio format!' }, RequestId: 'ce275cb8' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, { ...line, read: async () => wavBytes }), /InvalidParameterValue: Audio decoding failed/);
});

test('asr: Hy ASR 3.0 takes at most 3 MB, raw and as Base64, said before anything is sent; WAND-ASR-V1 and Hy-ASR-3.0-Preview take 75 MB', async () => {
  reply = () => [404, {}];
  const mb = 1024 * 1024;
  const big = new Uint8Array(3 * mb + 1);
  seen.length = 0;
  await assert.rejects(tokenhub.run('asr', { src: 'big.wav' }, actx({ model: 'hy-asr-3.0', read: async () => big })),
    /Hy ASR 3\.0 transcribes at most 60 seconds of sound, files of at most 3 MB \(3 MB as Base64 too\); big\.wav is 3\.0 MB/);
  /* 2.4 MB fits the file's limit but is over 3 MB once Base64 */
  const base64Big = new Uint8Array(Math.round(2.4 * mb));
  await assert.rejects(tokenhub.run('asr', { src: 'big.wav' }, actx({ model: 'hy-asr-3.0', read: async () => base64Big })),
    /files of at most 3 MB \(3 MB as Base64 too\); big\.wav is larger as Base64/);
  assert.equal(seen.length, 0, 'nothing is sent of a file the guide cannot take');
  const fits = new Uint8Array(2 * mb);
  fits.set(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]));
  reply = () => [200, { output: { duration_ms: 1000, text: 'ok', status: 'completed' } }];
  await tokenhub.run('asr', { src: 'two.wav' }, actx({ model: 'hy-asr-3.0', read: async () => fits }));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].body.data_len, 2 * mb);
  const over = new Uint8Array(75 * mb + 1);
  seen.length = 0;
  for (const model of ['wand-asr-v1', 'hy-asr-3.0-preview']) {
    await assert.rejects(tokenhub.run('asr', { src: 'big.wav' }, actx({ model, read: async () => over })),
      new RegExp(`${model === 'wand-asr-v1' ? 'WAND-ASR-V1' : 'Hy-ASR-3\\.0-Preview'} transcribes at most 30 minutes of audio or video, files of at most 75 MB sent inline \\(100 MB as Base64\\); big\\.wav is 76 MB`));
  }
  assert.equal(seen.length, 0);
});

test('asr: sentence text builds the text when output.text is missing, empty speech is an empty transcript, and missing output is refused', async () => {
  answeredAsr({}, { text: undefined, sentences: [
    { begin_ms: 0, end_ms: 1000, text: 'One' }, { begin_ms: 1500, text: 'Two' }, { begin_ms: -1, end_ms: 3, text: 'Bad' }, { text: 'No time' },
  ] });
  const joined = await tokenhub.run('asr', { src: 'a.wav' }, actx());
  assert.equal(joined.index[0].text, 'One Two Bad No time');
  assert.deepEqual(joined.index[0].words, [{ token: 'One', start: 0, end: 1 }, { token: 'Two', start: 1.5, end: 1.5 }]);
  answeredAsr({}, { text: '', sentences: [] });
  const silent = await tokenhub.run('asr', { src: 'silent.wav' }, actx());
  assert.deepEqual(silent.index, [{ src: 'silent.wav', dur: 15.23, text: '', words: [], transcribed: true }]);
  assert.equal(silent.receipt.text, '');
  assert.equal(silent.receipt.words, 0);
  answeredAsr({}, { duration_ms: undefined, sentences: [{ begin_ms: 0, end_ms: 1000, text: 'Hi' }] });
  const untimed = await tokenhub.run('asr', { src: 'u.wav' }, actx());
  assert.equal('dur' in untimed.index[0], false, 'no duration is written when the answer gave none');
  assert.equal('dur' in untimed.receipt, false);
  reply = () => [200, { id: 'th_empty', status: 'completed', request_id: 'req-empty' }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /answered without the transcript/);
  reply = () => [200, { status: 'completed', output: {} }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /answered without the transcript/);
  reply = () => [200, null];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /answered without the transcript/);
});

test('asr: refusals come from the gateway error, failed tasks keep their ids, and 402 is the account\'s balance', async () => {
  reply = () => [400, { error: { message: 'The request parameter data is invalid or missing.', code: '400002', type: 'gateway_error', request_id: 'req-400' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /TokenHub answered 400: The request parameter data is invalid or missing\./);
  reply = () => [402, { error: { message: 'Insufficient Balance', code: '403004', type: 'gateway_error', request_id: 'req-402' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.', code: '401002', type: 'gateway_error', request_id: 'req-401' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /did not accept your key \(401\)/);
  reply = () => [200, { id: 'th_bad', status: 'failed', request_id: 'req-bad', error: { message: 'audio is too long' } }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), (error) => {
    assert.match(error.message, /TokenHub could not transcribe it: audio is too long \(req-bad, th_bad\)\./);
    assert.equal(error.rejected, true);
    return true;
  });
  reply = () => [200, { id: 'th_bad2', status: 'failed', request_id: 'req-bad2', error: 'audio is too long' }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /TokenHub could not transcribe it: audio is too long \(req-bad2, th_bad2\)\./);
  reply = () => [200, { status: 'queued', request_id: 'req-q' }];
  await assert.rejects(tokenhub.run('asr', { src: 'a.wav' }, actx()), /could not transcribe it: queued/);
});

test('asr: speech over 75 MB is refused before any request', async () => {
  seen.length = 0;
  const big = new Uint8Array(75 * 1024 * 1024 + 1);
  await assert.rejects(tokenhub.run('asr', { src: 'assets/long.wav' }, actx({ read: async () => big })),
    /transcribes at most 30 minutes of audio or video, files of at most 75 MB sent inline \(100 MB as Base64\); assets\/long\.wav is 76 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

/** A run whose erase job is submitted, asked about while it runs, and completed with the clip. */
const answeredErase = (steps = ['queued', 'in_progress']) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/tool/video-erase') return [200, { task_id: 'erase-1', status: 'queued', request_id: 'req-1' }];
    if (call.url.pathname === '/v1/wand/tool/video-erase/tasks/erase-1') {
      const status = steps[asked++];
      return [200, status ? { task_id: 'erase-1', status, progress: 50, request_id: 'req-q' }
        : { task_id: 'erase-1', status: 'completed', progress: 100, output: { file_url: `${base}/made.mp4` }, request_id: 'req-2' }];
    }
    return [404, {}];
  };
};
const ectx = (extra = {}) => ({ key: KEY, root: '', model: 'wand-video-erase-1.0-lite', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

test('erase: lite sends the clip inline as a data URL with version 1.0-lite, waits for the task and lands the clip', async () => {
  answeredErase();
  seen.length = 0;
  const made = await tokenhub.run('erase', { src: 'assets/video/talk.mov', out: 'talk-clean' }, ectx());
  const post = seen[0];
  assert.equal(post.method, 'POST');
  assert.equal(post.url.pathname, '/v1/wand/tool/video-erase');
  assert.equal(post.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(post.body, { video_url: `data:video/quicktime;base64,${Buffer.from([1, 2, 3]).toString('base64')}`, version: '1.0-lite' });
  assert.deepEqual(seen.slice(1).map((c) => c.url.pathname), [
    '/v1/wand/tool/video-erase/tasks/erase-1', '/v1/wand/tool/video-erase/tasks/erase-1', '/v1/wand/tool/video-erase/tasks/erase-1', '/made.mp4',
  ]);
  assert.equal(made.files[0].path, 'assets/video/talk-clean.mp4');
  assert.deepEqual(Buffer.from(made.files[0].bytes).toString(), 'mp4');
  assert.deepEqual(made.index[0], { src: 'assets/video/talk-clean.mp4', kind: 'video',
    from: { mode: 'erase', src: 'assets/video/talk.mov', provider: 'tokenhub', model: 'wand-video-erase-1.0-lite', version: '1.0-lite' } });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-erase-1.0-lite', src: 'assets/video/talk-clean.mp4', of: 'assets/video/talk.mov',
    version: '1.0-lite', taskId: 'erase-1', requestId: 'req-2' });
});

test('erase: premium sends version 1.0-premium, a linked clip by its address, and a hand-off keeps the result link', async () => {
  answeredErase([]);
  seen.length = 0;
  const made = await tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx({
    model: 'wand-video-erase-1.0-premium', link: async () => 'https://files.example/a.mp4', handOff: true,
    read: async () => { throw new Error('a linked clip is not read'); } }));
  assert.deepEqual(seen[0].body, { video_url: 'https://files.example/a.mp4', version: '1.0-premium' });
  assert.equal(made.files[0].url, `${process.env.OPENFILM_TOKENHUB_URL}/made.mp4`);
  assert.equal(made.files[0].type, 'video/mp4');
  assert.ok(!seen.some((c) => c.url.pathname === '/made.mp4'), 'a hand-off run does not download it');
});

test('erase: a clip over 20 MB, or no --src, is refused before any request is sent', async () => {
  answeredErase();
  seen.length = 0;
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/big.mp4', out: 'x' }, ectx({ read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/big.mp4', out: 'x' }, ectx({ inputSize: () => 21 * 1024 * 1024 })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('erase', { out: 'x' }, ectx()), /src/);
  assert.equal(seen.length, 0);
});

test('erase: InsufficientQuota is the balance; SourceFileError and RequestTooLarge say what to do; failed tasks keep their ids', async () => {
  reply = () => [402, { error: { code: 'InsufficientQuota', message: 'The account balance is insufficient.' }, request_id: 'r-1' }];
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx()), (e) => e.code === 'balance');
  reply = () => [413, { error: { code: 'RequestTooLarge', message: 'The request entity is larger than the limit allowed.' }, request_id: 'r-2' }];
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx()), (e) => e.rejected && /too large to send/.test(e.message) && /r-2/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'erase-9', status: 'queued', request_id: 'r-3' }]
    : [200, { task_id: 'erase-9', status: 'failed', progress: 0, error: { code: 'SourceFileError', message: 'The source file could not be downloaded or decoded.' }, request_id: 'r-4' }];
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx()), (e) => e.rejected && /could not download or decode assets\/video\/a\.mp4/.test(e.message) && /erase-9/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'erase-8', status: 'queued' }]
    : [200, { task_id: 'erase-8', status: 'failed', error: { code: 'FailedOperation', message: 'Operation failed.' }, request_id: 'r-5' }];
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx()), /FailedOperation: Operation failed\. \(erase-8, r-5\)/);
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'r-6' }] : [404, {}];
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx()), /no task id \(r-6\)/);
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'erase-7' }] : [200, { task_id: 'erase-7', status: 'completed', output: {} }];
  await assert.rejects(tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx()), /without the erased clip/);
});

test('erase: the task is kept as it is taken, and a run given it back waits for it instead of submitting again', async () => {
  answeredErase([]);
  const kept = [];
  await tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx({ checkpoint: async (job) => { kept.push(job); } }));
  assert.deepEqual(kept, [{ task: 'erase-1' }]);
  answeredErase(['in_progress']);
  seen.length = 0;
  const made = await tokenhub.run('erase', { src: 'assets/video/a.mp4', out: 'a' }, ectx({ resume: { task: 'erase-1' } }));
  assert.ok(!seen.some((c) => c.method === 'POST'), 'nothing is submitted again');
  assert.equal(made.receipt.taskId, 'erase-1');
});

/** A run whose video dubbing job is submitted, asked about while it runs, and completed with the dubbed clip. */
const answeredDub = (steps = ['queued', 'in_progress']) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/tool/dubbing') return [200, { task_id: 'dub-1', status: 'queued', request_id: 'req-1' }];
    if (call.url.pathname === '/v1/wand/tool/dubbing/tasks/dub-1') {
      const status = steps[asked++];
      return [200, status ? { task_id: 'dub-1', status, progress: 0, request_id: 'req-q' }
        : { task_id: 'dub-1', status: 'completed', progress: 100, output: { file_url: `${base}/made.mp4` }, request_id: 'req-2' }];
    }
    return [404, {}];
  };
};
const dctx = (extra = {}) => ({ key: KEY, root: '', model: 'wand-video-dubbing', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

test('dub: sends the clip inline and dst_language, waits for the task and lands the dubbed clip', async () => {
  answeredDub();
  seen.length = 0;
  const made = await tokenhub.run('dub', { src: 'assets/video/talk.mov', out: 'talk-en', lang: 'en' }, dctx());
  const post = seen[0];
  assert.equal(post.method, 'POST');
  assert.equal(post.url.pathname, '/v1/wand/tool/dubbing');
  assert.equal(post.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(post.body, { video_url: `data:video/quicktime;base64,${Buffer.from([1, 2, 3]).toString('base64')}`, dst_language: 'en' });
  assert.deepEqual(seen.slice(1).map((c) => c.url.pathname), [
    '/v1/wand/tool/dubbing/tasks/dub-1', '/v1/wand/tool/dubbing/tasks/dub-1', '/v1/wand/tool/dubbing/tasks/dub-1', '/made.mp4',
  ]);
  assert.equal(made.files[0].path, 'assets/video/talk-en.mp4');
  assert.deepEqual(Buffer.from(made.files[0].bytes).toString(), 'mp4');
  assert.deepEqual(made.index[0], { src: 'assets/video/talk-en.mp4', kind: 'video',
    from: { mode: 'dub', src: 'assets/video/talk.mov', provider: 'tokenhub', model: 'wand-video-dubbing', dst_language: 'en' } });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-dubbing', src: 'assets/video/talk-en.mp4', of: 'assets/video/talk.mov',
    dst_language: 'en', taskId: 'dub-1', requestId: 'req-2' });
});

test('dub: a linked clip goes by its address, a hand-off keeps the result link, zh is taken', async () => {
  answeredDub([]);
  seen.length = 0;
  const made = await tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'zh' }, dctx({
    link: async () => 'https://files.example/a.mp4', handOff: true,
    read: async () => { throw new Error('a linked clip is not read'); } }));
  assert.deepEqual(seen[0].body, { video_url: 'https://files.example/a.mp4', dst_language: 'zh' });
  assert.equal(made.files[0].url, `${process.env.OPENFILM_TOKENHUB_URL}/made.mp4`);
  assert.equal(made.files[0].type, 'video/mp4');
  assert.ok(!seen.some((c) => c.url.pathname === '/made.mp4'), 'a hand-off run does not download it');
});

test('dub: a clip over 20 MB, no --src, no --lang or one other than zh|en is refused before any request is sent', async () => {
  answeredDub();
  seen.length = 0;
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/big.mp4', out: 'x', lang: 'en' }, dctx({ read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/big.mp4', out: 'x', lang: 'en' }, dctx({ inputSize: () => 21 * 1024 * 1024 })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('dub', { out: 'x', lang: 'en' }, dctx()), /src/);
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'x' }, dctx()), /--lang.*takes zh or en; none was given/);
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'x', lang: 'ja' }, dctx()), /--lang.*takes zh or en; ja/);
  assert.equal(seen.length, 0);
});

test('dub: InsufficientQuota is the balance; SourceFileError and RequestTooLarge say what to do; failed tasks keep their ids', async () => {
  reply = () => [402, { error: { code: 'InsufficientQuota', message: 'The account balance is insufficient.' }, request_id: 'r-1' }];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), (e) => e.code === 'balance');
  reply = () => [413, { error: { code: 'RequestTooLarge', message: 'The request entity is larger than the limit allowed.' }, request_id: 'r-2' }];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), (e) => e.rejected && /too large to send/.test(e.message) && /r-2/.test(e.message));
  reply = () => [400, { error: { code: 'InvalidParameterValue.DstLanguage', message: 'The value of dst_language is not supported.' }, request_id: 'r-l' }];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), (e) => e.rejected && /does not dub into en/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'dub-9', status: 'queued', request_id: 'r-3' }]
    : [200, { task_id: 'dub-9', status: 'failed', progress: 0, error: { code: 'SourceFileError', message: 'The source file could not be downloaded or decoded.' }, request_id: 'r-4' }];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), (e) => e.rejected && /could not download or decode assets\/video\/a\.mp4/.test(e.message) && /has sound to translate/.test(e.message) && /dub-9/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'dub-8', status: 'queued' }]
    : [200, { task_id: 'dub-8', status: 'failed', error: { code: 'FailedOperation', message: 'Operation failed.' }, request_id: 'r-5' }];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), /FailedOperation: Operation failed\. \(dub-8, r-5\)/);
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'r-6' }] : [404, {}];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), /no task id \(r-6\)/);
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'dub-7' }] : [200, { task_id: 'dub-7', status: 'completed', output: {} }];
  await assert.rejects(tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'en' }, dctx()), /without the dubbed clip/);
});

test('dub: the task is kept as it is taken (with its language), and a run given it back waits for it instead of submitting again', async () => {
  answeredDub([]);
  const kept = [];
  await tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'zh' }, dctx({ checkpoint: async (job) => { kept.push(job); } }));
  assert.deepEqual(kept, [{ task: 'dub-1', lang: 'zh' }]);
  answeredDub(['in_progress']);
  seen.length = 0;
  const made = await tokenhub.run('dub', { src: 'assets/video/a.mp4', out: 'a', lang: 'zh' }, dctx({ resume: { task: 'dub-1', lang: 'zh' } }));
  assert.ok(!seen.some((c) => c.method === 'POST'), 'nothing is submitted again');
  assert.equal(made.receipt.taskId, 'dub-1');
});

/* ── the other 视频工具 guides: super-resolution, transcode, color, privacy mask and frame interpolation ── */

/** A run whose 视频工具 job is submitted, asked about while it runs, and completed with the clip. */
const answeredVideoTool = (path, taskId, steps = ['queued', 'in_progress']) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === path) return [200, { task_id: taskId, status: 'queued', request_id: 'req-1' }];
    if (call.url.pathname === `${path}/tasks/${taskId}`) {
      const status = steps[asked++];
      return [200, status ? { task_id: taskId, status, progress: 0, request_id: 'req-q' }
        : { task_id: taskId, status: 'completed', progress: 100, output: { file_url: `${base}/made.mp4` }, request_id: 'req-2' }];
    }
    return [404, {}];
  };
};
const vtoolCtx = (model, extra = {}) => ({ key: KEY, root: '', model, signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
const b64 = (bytes) => Buffer.from(bytes).toString('base64');

/* ── the 音频工具 guide: 人声背景声分离 ── */

const SEPARATE = 'wand-audio-separate';
const SEPARATE_PATH = '/v1/wand/tool/audio-separate';

test('separate: a recording goes in audio_url, a clip in video_url; the voice is kept by default and the track lands as audio', async () => {
  answeredVideoTool(SEPARATE_PATH, 'sep-1');
  seen.length = 0;
  const voice = await tokenhub.run('separate', { src: 'assets/audio/song.wav', out: 'voice' }, vtoolCtx(SEPARATE));
  const post = seen[0];
  assert.equal(post.method, 'POST');
  assert.equal(post.url.pathname, SEPARATE_PATH);
  assert.equal(post.headers.authorization, `Bearer ${KEY}`);
  assert.equal(post.headers['content-type'], 'application/json');
  assert.deepEqual(post.body, { audio_url: `data:audio/wav;base64,${b64([1, 2, 3])}`, track: ['Vocal'] }, 'the guide\'s defaults are left to it');
  assert.deepEqual(seen.slice(1).map((c) => c.url.pathname), [`${SEPARATE_PATH}/tasks/sep-1`, `${SEPARATE_PATH}/tasks/sep-1`, `${SEPARATE_PATH}/tasks/sep-1`, '/made.mp4']);
  assert.equal(voice.files[0].path, 'assets/audio/separate/voice.m4a');
  assert.equal(Buffer.from(voice.files[0].bytes).toString(), 'mp4');
  assert.deepEqual(voice.index[0], { src: 'assets/audio/separate/voice.m4a', kind: 'audio',
    from: { mode: 'separate', src: 'assets/audio/song.wav', provider: 'tokenhub', model: SEPARATE, track: ['Vocal'] } });
  assert.deepEqual(voice.receipt, { provider: 'tokenhub', model: SEPARATE, src: 'assets/audio/separate/voice.m4a', of: 'assets/audio/song.wav',
    container: 'm4a', track: ['Vocal'], taskId: 'sep-1', requestId: 'req-2' });

  answeredVideoTool(SEPARATE_PATH, 'sep-2', []);
  seen.length = 0;
  const accompaniment = await tokenhub.run('separate', { src: 'assets/video/concert.mov', out: 'music', scene: 'Music', track: 'background', container: 'flac', 'sample-rate': 48000 },
    vtoolCtx(SEPARATE));
  assert.deepEqual(seen[0].body, { video_url: `data:video/quicktime;base64,${b64([1, 2, 3])}`, track: ['Background'], scene: 'Music', container: 'flac', codec: 'flac', sample_rate: 48000 },
    'a codec goes with a container that is not m4a');
  assert.equal(accompaniment.files[0].path, 'assets/audio/separate/music.flac');
  assert.equal(accompaniment.receipt.container, 'flac');
});

test('separate: the other track combinations, the codecs each container takes, a public address, and a hand-off run', async () => {
  answeredVideoTool(SEPARATE_PATH, 'sep-3', []);
  seen.length = 0;
  const noVoice = await tokenhub.run('separate', { src: 'https://cdn.example/a.mp4?sig=1', out: 'novoice', track: ['background', 'sound'] }, vtoolCtx(SEPARATE));
  assert.deepEqual(seen.find((c) => c.method === 'POST').body, { video_url: 'https://cdn.example/a.mp4?sig=1', track: ['Background', 'Sound'] }, 'a web address is sent as it is');
  assert.equal(noVoice.receipt.track.length, 2);
  seen.length = 0;
  await tokenhub.run('separate', { src: 'https://cdn.example/a.mp3', out: 'x', track: 'Sound, Vocal', container: 'mp3' }, vtoolCtx(SEPARATE));
  assert.deepEqual(seen.find((c) => c.method === 'POST').body, { audio_url: 'https://cdn.example/a.mp3', track: ['Vocal', 'Sound'], container: 'mp3', codec: 'mp3' }, 'commas are split and the guide\'s order is kept');
  seen.length = 0;
  await tokenhub.run('separate', { src: 'https://cdn.example/a.mp3', out: 'y', codec: 'mp3' }, vtoolCtx(SEPARATE));
  assert.deepEqual(seen.find((c) => c.method === 'POST').body, { audio_url: 'https://cdn.example/a.mp3', track: ['Vocal'], codec: 'mp3' }, 'mp3 in an m4a file needs only the codec');
  seen.length = 0;
  const handed = await tokenhub.run('separate', { src: 'https://cdn.example/a.mp4', out: 'z', container: 'ogg' }, vtoolCtx(SEPARATE, { handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/audio/separate/z.ogg', url: `${process.env.OPENFILM_TOKENHUB_URL}/made.mp4`, type: 'audio/ogg' }]);
  seen.length = 0;
  const linked = await tokenhub.run('separate', { src: 'assets/audio/a.wav', out: 'w' }, vtoolCtx(SEPARATE, { link: async () => 'https://cdn.example/a.wav', read: async () => { throw new Error('not read'); } }));
  assert.deepEqual(seen.find((c) => c.method === 'POST').body, { audio_url: 'https://cdn.example/a.wav', track: ['Vocal'] });
  assert.equal(linked.receipt.src, 'assets/audio/separate/w.m4a');
});

test('separate: every setting is checked against the guide before anything is sent', async () => {
  answeredVideoTool(SEPARATE_PATH, 'sep-4', []);
  seen.length = 0;
  const bad = [
    [{ src: 'a.mp3', out: 'x', track: 'melody' }, /--track: TokenHub's 人声背景声分离 keeps vocal, background or sound; melody is not one\./],
    [{ src: 'a.mp3', out: 'x', track: 'vocal,background' }, /--track: .* keeps Vocal, Background, Sound, Background and Sound, Vocal and Sound in the Normal scene; Vocal and Background is not one of them\./],
    [{ src: 'a.mp3', out: 'x', scene: 'music', track: 'vocal,sound' }, /--track: .* keeps Vocal, Background in the Music scene; Vocal and Sound is not one of them\./],
    [{ src: 'a.mp3', out: 'x', scene: 'concert' }, /--scene: TokenHub's 人声背景声分离 takes normal or music; concert is not one\./],
    [{ src: 'a.mp3', out: 'x', container: 'wav' }, /--container: .* takes m4a, mp3, flac, ogg; wav is not one\./],
    [{ src: 'a.mp3', out: 'x', container: 'ogg', codec: 'aac' }, /--codec: .* takes flac with a ogg file; aac is not one\./],
    [{ src: 'a.mp3', out: 'x', codec: 'opus' }, /--codec: .* takes aac, mp3, ac3 with a m4a file; opus is not one\./],
    [{ src: 'a.mp3', out: 'x', 'sample-rate': 22050 }, /--sample-rate: .* takes a sample rate of 32000, 44100, 48000; 22050 is not one\./],
    [{ src: 'a.mp3', 'sample-rate': 44100 }, /--out is a name/],
  ];
  for (const [args, pattern] of bad) await assert.rejects(tokenhub.run('separate', args, vtoolCtx(SEPARATE)), pattern);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await tokenhub.run('separate', { src: 'https://cdn.example/a.mp3', out: 'ok', 'sample-rate': '44100' }, vtoolCtx(SEPARATE));
  assert.deepEqual(seen.find((c) => c.method === 'POST').body, { audio_url: 'https://cdn.example/a.mp3', track: ['Vocal'] }, 'the default sample rate, as digits, is the guide\'s own and is left out');
});

test('denoise: a recording or a clip is sent with the file settings only, and the cleaned track lands as audio', async () => {
  const path = '/v1/wand/tool/audio-denoise';
  answeredVideoTool(path, 'den-1');
  seen.length = 0;
  const made = await tokenhub.run('denoise', { src: 'assets/upload/lesson.mp3', out: 'clean' }, vtoolCtx('wand-audio-denoise'));
  const post = seen[0];
  assert.equal(post.url.pathname, path);
  assert.deepEqual(post.body, { audio_url: `data:audio/mpeg;base64,${b64([1, 2, 3])}` }, 'the guide\'s defaults are left to it: nothing says how much noise to remove');
  assert.deepEqual(seen.slice(1).map((c) => c.url.pathname), [`${path}/tasks/den-1`, `${path}/tasks/den-1`, `${path}/tasks/den-1`, '/made.mp4']);
  assert.equal(made.files[0].path, 'assets/audio/denoise/clean.m4a');
  assert.deepEqual(made.index[0], { src: 'assets/audio/denoise/clean.m4a', kind: 'audio',
    from: { mode: 'denoise', src: 'assets/upload/lesson.mp3', provider: 'tokenhub', model: 'wand-audio-denoise' } });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-audio-denoise', src: 'assets/audio/denoise/clean.m4a', of: 'assets/upload/lesson.mp3',
    container: 'm4a', taskId: 'den-1', requestId: 'req-2' });
  answeredVideoTool(path, 'den-2', []);
  seen.length = 0;
  const ogg = await tokenhub.run('denoise', { src: 'https://cdn.example/talk.mp4', out: 'speech', container: 'ogg', 'sample-rate': '32000' }, vtoolCtx('wand-audio-denoise'));
  assert.deepEqual(seen.find((c) => c.method === 'POST').body, { video_url: 'https://cdn.example/talk.mp4', container: 'ogg', codec: 'flac', sample_rate: 32000 });
  assert.equal(ogg.files[0].path, 'assets/audio/denoise/speech.ogg');
  seen.length = 0;
  await assert.rejects(tokenhub.run('denoise', { src: 'a.mp3', out: 'x', container: 'ogg', codec: 'mp3' }, vtoolCtx('wand-audio-denoise')),
    /--codec: TokenHub's 音频降噪 takes flac with a ogg file; mp3 is not one\./);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('separate: a task that fails is a refusal with its code, a quota used up is the account\'s, and a run started again waits for its task', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  reply = (call) => call.url.pathname === `${SEPARATE_PATH}/tasks/sep-5`
    ? [200, { task_id: 'sep-5', status: 'failed', progress: 100, error: { code: 'InvalidParameterValue', message: 'no usable audio track' }, request_id: 'req-f' }]
    : [404, {}];
  await assert.rejects(tokenhub.run('separate', { src: 'a.mp4', out: 'x' }, vtoolCtx(SEPARATE, { resume: { task: 'sep-5' } })),
    /TokenHub could not separate the voice from the background sound: InvalidParameterValue: no usable audio track \(sep-5, req-f\)\./);
  reply = () => [429, { request_id: 'req-q', error: { message: 'quota', type: 'quota_exceeded' } }];
  await assert.rejects(tokenhub.run('separate', { src: 'a.mp4', out: 'x' }, vtoolCtx(SEPARATE)), /balance|quota/i);
  answeredVideoTool(SEPARATE_PATH, 'sep-6', ['in_progress']);
  const kept = [];
  const made = await tokenhub.run('separate', { src: 'a.mp4', out: 'x' }, vtoolCtx(SEPARATE, { checkpoint: async (job) => { kept.push(job); } }));
  assert.deepEqual(kept, [{ task: 'sep-6' }]);
  answeredVideoTool(SEPARATE_PATH, 'sep-6', []);
  seen.length = 0;
  const again = await tokenhub.run('separate', { src: 'a.mp4', out: 'x' }, vtoolCtx(SEPARATE, { resume: { task: 'sep-6' } }));
  assert.ok(!seen.some((c) => c.method === 'POST'), 'nothing is submitted again');
  assert.equal(again.receipt.taskId, 'sep-6');
  assert.ok(!again.index[0].dur, 'a web address has no length to read');
  assert.equal(base, process.env.OPENFILM_TOKENHUB_URL);
});

test('enhance: sends the clip inline with its output settings (codec in upper case), waits for the task and lands the enhanced clip', async () => {
  const path = '/v1/wand/tool/video-enhance-premium';
  answeredVideoTool(path, 'enh-1');
  seen.length = 0;
  const made = await tokenhub.run('enhance', { src: 'assets/video/soft.mov', out: 'clear', resolution: '1920x1080', codec: 'h265', fps: 60, 'max-video-bitrate': 5000 },
    vtoolCtx('wand-video-enhance-premium'));
  const post = seen[0];
  assert.equal(post.method, 'POST');
  assert.equal(post.url.pathname, path);
  assert.equal(post.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(post.body, { video_url: `data:video/quicktime;base64,${Buffer.from([1, 2, 3]).toString('base64')}`,
    resolution: '1920x1080', codec: 'H265', fps: 60, max_video_bitrate: 5000 });
  assert.deepEqual(seen.slice(1).map((c) => c.url.pathname), [`${path}/tasks/enh-1`, `${path}/tasks/enh-1`, `${path}/tasks/enh-1`, '/made.mp4']);
  assert.equal(made.files[0].path, 'assets/video/clear.mp4');
  assert.equal(Buffer.from(made.files[0].bytes).toString(), 'mp4');
  assert.deepEqual(made.index[0], { src: 'assets/video/clear.mp4', kind: 'video',
    from: { mode: 'enhance', src: 'assets/video/soft.mov', provider: 'tokenhub', model: 'wand-video-enhance-premium',
      resolution: '1920x1080', codec: 'H265', fps: 60, max_video_bitrate: 5000 } });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-enhance-premium', src: 'assets/video/clear.mp4', of: 'assets/video/soft.mov',
    resolution: '1920x1080', codec: 'H265', fps: 60, max_video_bitrate: 5000, taskId: 'enh-1', requestId: 'req-2' });

  answeredVideoTool(path, 'enh-2', []);
  seen.length = 0;
  const plain = await tokenhub.run('enhance', { src: 'assets/video/a.mp4', out: 'a' }, vtoolCtx('wand-video-enhance-premium'));
  assert.deepEqual(seen[0].body, { video_url: `data:video/mp4;base64,${b64([1, 2, 3])}` }, 'the guide\'s defaults are left to it');
  assert.deepEqual(plain.receipt, { provider: 'tokenhub', model: 'wand-video-enhance-premium', src: 'assets/video/a.mp4', of: 'assets/video/a.mp4',
    taskId: 'enh-2', requestId: 'req-2' });
});

test('transcode: sends compress_type, remove_audio and the output settings, waits for the task and lands the transcoded clip', async () => {
  const path = '/v1/wand/tool/video-transcode';
  answeredVideoTool(path, 'tr-1');
  seen.length = 0;
  const made = await tokenhub.run('transcode', { src: 'assets/video/a.mp4', out: 'small', codec: 'AV1', 'remove-audio': true, 'compress-type': 'ultra_compress', 'max-video-bitrate': 800 },
    vtoolCtx('wand-video-transcode'));
  assert.deepEqual(seen[0].body, { video_url: `data:video/mp4;base64,${b64([1, 2, 3])}`, codec: 'AV1', max_video_bitrate: 800, remove_audio: true, compress_type: 'ultra_compress' });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-transcode', src: 'assets/video/small.mp4', of: 'assets/video/a.mp4',
    codec: 'AV1', max_video_bitrate: 800, remove_audio: true, compress_type: 'ultra_compress', taskId: 'tr-1', requestId: 'req-2' });
  assert.deepEqual(made.index[0].from, { mode: 'transcode', src: 'assets/video/a.mp4', provider: 'tokenhub', model: 'wand-video-transcode',
    codec: 'AV1', max_video_bitrate: 800, remove_audio: true, compress_type: 'ultra_compress' });
});

test('color: sends the case-sensitive level (or none), waits for the task and lands the color-enhanced clip', async () => {
  const path = '/v1/wand/tool/video-enhance-color';
  answeredVideoTool(path, 'col-1');
  seen.length = 0;
  const made = await tokenhub.run('color', { src: 'assets/video/a.mp4', out: 'vivid', level: 'Normal' }, vtoolCtx('wand-video-enhance-color'));
  assert.deepEqual(seen[0].body, { video_url: `data:video/mp4;base64,${b64([1, 2, 3])}`, level: 'Normal' });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-enhance-color', src: 'assets/video/vivid.mp4', of: 'assets/video/a.mp4',
    level: 'Normal', taskId: 'col-1', requestId: 'req-2' });
  answeredVideoTool(path, 'col-2', []);
  seen.length = 0;
  const plain = await tokenhub.run('color', { src: 'assets/video/a.mp4', out: 'a' }, vtoolCtx('wand-video-enhance-color'));
  assert.deepEqual(seen[0].body, { video_url: `data:video/mp4;base64,${b64([1, 2, 3])}` });
  assert.equal(plain.receipt.level, undefined);
});

test('privacy: sends the case-sensitive target and effect, waits through progress 0, and lands the masked clip (a linked clip by its address)', async () => {
  const path = '/v1/wand/tool/video-privacy-mask';
  answeredVideoTool(path, 'pm-1', ['queued', 'in_progress', 'in_progress']);
  seen.length = 0;
  const made = await tokenhub.run('privacy', { src: 'assets/video/a.mp4', out: 'safe', target: 'FacePlate', effect: 'Mosaic' }, vtoolCtx('wand-video-privacy-mask'));
  assert.deepEqual(seen[0].body, { video_url: `data:video/mp4;base64,${b64([1, 2, 3])}`, target: 'FacePlate', effect: 'Mosaic' });
  assert.equal(seen.filter((c) => c.url.pathname === `${path}/tasks/pm-1`).length, 4);
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-privacy-mask', src: 'assets/video/safe.mp4', of: 'assets/video/a.mp4',
    target: 'FacePlate', effect: 'Mosaic', taskId: 'pm-1', requestId: 'req-2' });

  answeredVideoTool(path, 'pm-2', []);
  seen.length = 0;
  const linked = await tokenhub.run('privacy', { src: 'assets/video/a.mp4', out: 'a' }, vtoolCtx('wand-video-privacy-mask', {
    link: async () => 'https://files.example/a.mp4', handOff: true,
    read: async () => { throw new Error('a linked clip is not read'); } }));
  assert.deepEqual(seen[0].body, { video_url: 'https://files.example/a.mp4' });
  assert.equal(linked.files[0].url, `${process.env.OPENFILM_TOKENHUB_URL}/made.mp4`);
  assert.equal(linked.files[0].type, 'video/mp4');
  assert.ok(!seen.some((c) => c.url.pathname === '/made.mp4'), 'a hand-off run does not download it');
});

test('interpolate: sends fps and the output settings, waits for the task and lands the interpolated clip', async () => {
  const path = '/v1/wand/tool/video-interpolate-frames';
  answeredVideoTool(path, 'ip-1');
  seen.length = 0;
  const made = await tokenhub.run('interpolate', { src: 'assets/video/a.mp4', out: 'smooth', fps: '60', resolution: '1920x1080' }, vtoolCtx('wand-video-interpolate-frames'));
  assert.deepEqual(seen[0].body, { video_url: `data:video/mp4;base64,${b64([1, 2, 3])}`, fps: 60, resolution: '1920x1080' });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-video-interpolate-frames', src: 'assets/video/smooth.mp4', of: 'assets/video/a.mp4',
    fps: 60, resolution: '1920x1080', taskId: 'ip-1', requestId: 'req-2' });
});

test('视频工具: each guide\'s options are checked strictly before any request is sent; a clip over 20 MB or no --src is refused', async () => {
  const m = 'wand-video-enhance-premium', t = 'wand-video-transcode', c = 'wand-video-enhance-color', p = 'wand-video-privacy-mask', i = 'wand-video-interpolate-frames';
  seen.length = 0;
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', resolution: '1900' }, vtoolCtx(m)), /--resolution.*宽x高/);
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', resolution: '100x1080' }, vtoolCtx(m)), /sides from 128 to 8192/);
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', codec: 'VP9' }, vtoolCtx(m)), /--codec.*H264, H265 or AV1; VP9/);
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', fps: 121 }, vtoolCtx(m)), /--fps.*from 1 to 120/);
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', fps: 29.5 }, vtoolCtx(m)), /--fps.*whole frame rate/);
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', 'max-video-bitrate': 127 }, vtoolCtx(m)), /--max-video-bitrate.*128 to 35000/);
  await assert.rejects(tokenhub.run('enhance', { src: 'a.mp4', out: 'x', container: 'MOV' }, vtoolCtx(m)), /--container.*MP4/);
  await assert.rejects(tokenhub.run('transcode', { src: 'a.mp4', out: 'x', 'compress-type': 'ultra_compress', resolution: '640x360' }, vtoolCtx(t)), /--compress-type.*short side over 480/);
  await assert.rejects(tokenhub.run('transcode', { src: 'a.mp4', out: 'x', 'compress-type': 'fast' }, vtoolCtx(t)), /--compress-type.*standard_compress or ultra_compress/);
  await assert.rejects(tokenhub.run('color', { src: 'a.mp4', out: 'x', level: 'weak' }, vtoolCtx(c)), /--level.*Weak, Normal, Strong; weak/);
  await assert.rejects(tokenhub.run('privacy', { src: 'a.mp4', out: 'x', target: 'face' }, vtoolCtx(p)), /--target.*Face or FacePlate; face/);
  await assert.rejects(tokenhub.run('privacy', { src: 'a.mp4', out: 'x', effect: 'blur' }, vtoolCtx(p)), /--effect.*Blur or Mosaic; blur/);
  await assert.rejects(tokenhub.run('interpolate', { src: 'a.mp4', out: 'x' }, vtoolCtx(i)), /--fps.*needs a target frame rate from 1 to 120/);
  await assert.rejects(tokenhub.run('interpolate', { src: 'a.mp4', out: 'x', fps: 60, resolution: '3840x2400' }, vtoolCtx(i)), /short side of at most 2160/);
  await assert.rejects(tokenhub.run('enhance', { src: 'assets/video/big.mp4', out: 'x' }, vtoolCtx(m, { read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('enhance', { src: 'assets/video/big.mp4', out: 'x' }, vtoolCtx(m, { inputSize: () => 21 * 1024 * 1024 })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('enhance', { out: 'x' }, vtoolCtx(m)), /src/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('视频工具: InsufficientQuota is the balance; SourceFileError, RequestTooLarge and each guide\'s codes say what to do; failed tasks keep their ids', async () => {
  const t = 'wand-video-transcode';
  const args = { src: 'assets/video/a.mp4', out: 'a' };
  reply = () => [402, { error: { code: 'InsufficientQuota', message: 'The account balance is insufficient.' }, request_id: 'r-1' }];
  await assert.rejects(tokenhub.run('transcode', args, vtoolCtx(t)), (e) => e.code === 'balance');
  reply = () => [413, { error: { code: 'RequestTooLarge', message: 'The request entity is larger than the limit allowed.' }, request_id: 'r-2' }];
  await assert.rejects(tokenhub.run('transcode', args, vtoolCtx(t)), (e) => e.rejected && /too large to send/.test(e.message) && /r-2/.test(e.message));
  reply = () => [400, { error: { code: 'FailedOperation.MediaType', message: 'The media type is not supported.' }, request_id: 'r-m' }];
  await assert.rejects(tokenhub.run('transcode', args, vtoolCtx(t)), (e) => e.rejected && /not a media type the transcoder takes/.test(e.message));
  reply = () => [400, { error: { code: 'InvalidParameterValue.CompressType', message: 'The compress type is not supported for the output resolution.' }, request_id: 'r-c' }];
  await assert.rejects(tokenhub.run('transcode', args, vtoolCtx(t)), (e) => e.rejected && /short side over 480/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'enh-9', status: 'queued', request_id: 'r-3' }]
    : [200, { task_id: 'enh-9', status: 'failed', progress: 0, error: { code: 'SourceFileError', message: 'The source file could not be downloaded or decoded.' }, request_id: 'r-4' }];
  await assert.rejects(tokenhub.run('enhance', args, vtoolCtx('wand-video-enhance-premium')), (e) => e.rejected && /could not download or decode assets\/video\/a\.mp4/.test(e.message) && /enh-9/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'enh-8', status: 'queued' }]
    : [200, { task_id: 'enh-8', status: 'failed', error: { code: 'FailedOperation', message: 'Operation failed.' }, request_id: 'r-5' }];
  await assert.rejects(tokenhub.run('enhance', args, vtoolCtx('wand-video-enhance-premium')), /FailedOperation: Operation failed\. \(enh-8, r-5\)/);
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'r-6' }] : [404, {}];
  await assert.rejects(tokenhub.run('enhance', args, vtoolCtx('wand-video-enhance-premium')), /no task id \(r-6\)/);
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'enh-7' }] : [200, { task_id: 'enh-7', status: 'completed', output: {} }];
  await assert.rejects(tokenhub.run('enhance', args, vtoolCtx('wand-video-enhance-premium')), /without the enhanced clip/);
});

test('视频工具: the task is kept as it is taken, and a run given it back waits for it instead of submitting again', async () => {
  const path = '/v1/wand/tool/video-enhance-premium';
  answeredVideoTool(path, 'enh-1', []);
  const kept = [];
  await tokenhub.run('enhance', { src: 'assets/video/a.mp4', out: 'a' }, vtoolCtx('wand-video-enhance-premium', { checkpoint: async (job) => { kept.push(job); } }));
  assert.deepEqual(kept, [{ task: 'enh-1' }]);
  answeredVideoTool(path, 'enh-1', ['in_progress']);
  seen.length = 0;
  const made = await tokenhub.run('enhance', { src: 'assets/video/a.mp4', out: 'a' }, vtoolCtx('wand-video-enhance-premium', { resume: { task: 'enh-1' } }));
  assert.ok(!seen.some((c) => c.method === 'POST'), 'nothing is submitted again');
  assert.equal(made.receipt.taskId, 'enh-1');
});

/* ── the 图片工具 guides: image repair, super-resolution, outpainting, cutout, erasing and beauty ── */

/** A run whose 图片工具 job is submitted, asked about while it runs, and completed with the picture. */
const answeredImageTool = (path, taskId, steps = ['queued', 'in_progress']) => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === path) return [200, { task_id: taskId, status: 'queued', request_id: 'req-1' }];
    if (call.url.pathname === `${path}/tasks/${taskId}`) {
      const status = steps[asked++];
      return [200, status ? { task_id: taskId, status, progress: 30, request_id: 'req-q' }
        : { task_id: taskId, status: 'completed', progress: 100, output: { file_url: `${base}/made.png` }, request_id: 'req-2' }];
    }
    return [404, {}];
  };
};
const ictx = (model, extra = {}) => ({ key: KEY, root: '', model, signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

test('image-repair: sends the picture inline, waits for the task and lands the repaired picture', async () => {
  const path = '/v1/wand/tool/image-repair';
  answeredImageTool(path, 'rep-1');
  seen.length = 0;
  const made = await tokenhub.run('image-repair', { src: 'assets/image/old.jpg', out: 'restored' }, ictx('wand-image-repair'));
  const post = seen[0];
  assert.equal(post.method, 'POST');
  assert.equal(post.url.pathname, path);
  assert.equal(post.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(post.body, { image_url: `data:image/jpeg;base64,${b64([1, 2, 3])}` });
  assert.deepEqual(seen.slice(1).map((c) => c.url.pathname), [`${path}/tasks/rep-1`, `${path}/tasks/rep-1`, `${path}/tasks/rep-1`, '/made.png']);
  assert.equal(made.files[0].path, 'assets/image/restored.png');
  assert.equal(Buffer.from(made.files[0].bytes).toString('hex'), '89504e47');
  assert.deepEqual(made.index[0], { src: 'assets/image/restored.png', kind: 'image',
    from: { mode: 'image-repair', src: 'assets/image/old.jpg', provider: 'tokenhub', model: 'wand-image-repair' } });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-image-repair', src: 'assets/image/restored.png', of: 'assets/image/old.jpg',
    taskId: 'rep-1', requestId: 'req-2' });

  answeredImageTool(path, 'rep-2', []);
  seen.length = 0;
  const linked = await tokenhub.run('image-repair', { src: 'assets/image/a.png', out: 'a' }, ictx('wand-image-repair', {
    link: async () => 'https://files.example/a.png', handOff: true,
    read: async () => { throw new Error('a linked picture is not read'); } }));
  assert.deepEqual(seen[0].body, { image_url: 'https://files.example/a.png' });
  assert.equal(linked.files[0].url, `${process.env.OPENFILM_TOKENHUB_URL}/made.png`);
  assert.equal(linked.files[0].type, 'image/png');
  assert.ok(!seen.some((c) => c.url.pathname === '/made.png'), 'a hand-off run does not download it');
});

test('image-upscale: sends mode with its multiplier or target sides, waits for the task and lands the picture', async () => {
  const path = '/v1/wand/tool/image-super-resolution';
  answeredImageTool(path, 'up-1');
  seen.length = 0;
  const made = await tokenhub.run('image-upscale', { src: 'assets/image/a.png', out: 'sharp', mode: 'percent', percent: 2.5 }, ictx('wand-image-super-resolution'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, mode: 'percent', percent: 2.5 });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-image-super-resolution', src: 'assets/image/sharp.png', of: 'assets/image/a.png',
    mode: 'percent', percent: 2.5, taskId: 'up-1', requestId: 'req-2' });
  assert.deepEqual(made.index[0].from, { mode: 'image-upscale', src: 'assets/image/a.png', provider: 'tokenhub', model: 'wand-image-super-resolution',
    mode: 'percent', percent: 2.5 });

  answeredImageTool(path, 'up-2', []);
  seen.length = 0;
  await tokenhub.run('image-upscale', { src: 'assets/image/a.png', out: 'a', mode: 'fixed', width: 1920, height: 1080 }, ictx('wand-image-super-resolution'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, mode: 'fixed', width: 1920, height: 1080 });
  answeredImageTool(path, 'up-3', []);
  seen.length = 0;
  await tokenhub.run('image-upscale', { src: 'assets/image/a.png', out: 'a', mode: 'aspect', 'long-side': '2560', 'short-side': 1440 }, ictx('wand-image-super-resolution'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, mode: 'aspect', long_side: 2560, short_side: 1440 });
});

test('image-outpaint: sends aspect_ratio and width/height as given, waits for the task and lands the extended picture', async () => {
  const path = '/v1/wand/tool/image-outpainting';
  answeredImageTool(path, 'op-1');
  seen.length = 0;
  const made = await tokenhub.run('image-outpaint', { src: 'assets/image/a.png', out: 'wide', 'aspect-ratio': '16:9', width: 1920, height: 1080 },
    ictx('wand-image-outpainting'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, aspect_ratio: '16:9', width: 1920, height: 1080 });
  assert.deepEqual(made.receipt, { provider: 'tokenhub', model: 'wand-image-outpainting', src: 'assets/image/wide.png', of: 'assets/image/a.png',
    aspect_ratio: '16:9', width: 1920, height: 1080, taskId: 'op-1', requestId: 'req-2' });
  answeredImageTool(path, 'op-2', []);
  seen.length = 0;
  /* a shape alone is refused by the service ("aspect_ratio must be used together with width or height"): a height is given */
  await tokenhub.run('image-outpaint', { src: 'assets/image/a.png', out: 'a', 'aspect-ratio': '4:5' }, ictx('wand-image-outpainting'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, aspect_ratio: '4:5', height: 1350 },
    'without the picture\'s size, 1080 from the long side');
});

test('image-outpaint: a shape asked for alone is sent with a height that holds the whole picture at that shape, within the guide\'s limits', async () => {
  const path = '/v1/wand/tool/image-outpainting';
  /** A PNG's first bytes, as wide and as tall as asked (what imageSize reads). */
  const pngHead = (w, h) => {
    const b = Buffer.alloc(33);
    Buffer.from('89504e470d0a1a0a', 'hex').copy(b, 0);
    b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return new Uint8Array(b);
  };
  const bodyOf = async (bytes, args) => {
    answeredImageTool(path, 'op-s', []);
    seen.length = 0;
    await tokenhub.run('image-outpaint', { src: 'assets/image/a.png', out: 's', ...args }, ictx('wand-image-outpainting', { read: async () => bytes }));
    return seen[0].body;
  };
  const pick = ({ image_url, ...rest }) => rest;
  /* already that shape: its own height, nothing to extend but the sides the service decides */
  assert.deepEqual(pick(await bodyOf(pngHead(1536, 864), { 'aspect-ratio': '16:9' })), { aspect_ratio: '16:9', height: 864 });
  /* a square widened: the height that keeps all of it, 16:9 around it */
  assert.deepEqual(pick(await bodyOf(pngHead(1024, 1024), { 'aspect-ratio': '16:9' })), { aspect_ratio: '16:9', height: 1024 });
  /* a square made tall: the height that keeps all of it, 9:16 around it */
  assert.deepEqual(pick(await bodyOf(pngHead(1024, 1024), { 'aspect-ratio': '9:16' })), { aspect_ratio: '9:16', height: 1820 });
  /* too big for the guide: the most it takes (the shorter side at most 2048, the longer at most 4096) */
  assert.deepEqual(pick(await bodyOf(pngHead(4000, 4000), { 'aspect-ratio': '16:9' })), { aspect_ratio: '16:9', height: 2048 });
  assert.deepEqual(pick(await bodyOf(pngHead(4000, 4000), { 'aspect-ratio': '21:9' })), { aspect_ratio: '21:9', height: 1755 });
  assert.deepEqual(pick(await bodyOf(pngHead(4000, 4000), { 'aspect-ratio': '9:16' })), { aspect_ratio: '9:16', height: 3641 });
  /* sides given are sent as they are, with or without a shape */
  assert.deepEqual(pick(await bodyOf(pngHead(1024, 1024), { width: '1920' })), { width: 1920 });
  assert.deepEqual(pick(await bodyOf(pngHead(1024, 1024), { 'aspect-ratio': '16:9', width: '1920' })), { aspect_ratio: '16:9', width: 1920 });
  /* a picture whose size cannot be read: 1080 from the long side */
  assert.deepEqual(pick(await bodyOf(new Uint8Array([1, 2, 3]), { 'aspect-ratio': '16:9' })), { aspect_ratio: '16:9', height: 1080 });
});

test('cutout: each of its two models sends the guide\'s version for it, waits for the task and lands the cut-out picture', async () => {
  const path = '/v1/wand/tool/image-cutout';
  answeredImageTool(path, 'cut-1');
  seen.length = 0;
  const lite = await tokenhub.run('cutout', { src: 'assets/image/a.png', out: 'subject' }, ictx('wand-image-cutout-1.0-lite'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, version: '1.0-lite' });
  assert.deepEqual(lite.receipt, { provider: 'tokenhub', model: 'wand-image-cutout-1.0-lite', src: 'assets/image/subject.png', of: 'assets/image/a.png',
    version: '1.0-lite', taskId: 'cut-1', requestId: 'req-2' });
  assert.deepEqual(lite.index[0], { src: 'assets/image/subject.png', kind: 'image',
    from: { mode: 'cutout', src: 'assets/image/a.png', provider: 'tokenhub', model: 'wand-image-cutout-1.0-lite', version: '1.0-lite' } });

  seen.length = 0;
  const flash = await tokenhub.run('cutout', { src: 'assets/image/a.png', out: 'subject' }, ictx('wand-image-cutout-1.0-flash'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, version: '1.0-flash' });
  assert.equal(flash.receipt.version, '1.0-flash');

  /* the version is the model's, never an argument's */
  seen.length = 0;
  await tokenhub.run('cutout', { src: 'assets/image/a.png', out: 'again', version: '2.0' }, ictx('wand-image-cutout-1.0-lite'));
  assert.equal(seen[0].body.version, '1.0-lite');
});

test('image-erase and image-beauty: send the trimmed prompt, wait for the task and land the picture', async () => {
  answeredImageTool('/v1/wand/tool/image-erase-1.0', 'er-1');
  seen.length = 0;
  const erased = await tokenhub.run('image-erase', { src: 'assets/image/a.png', out: 'clean', prompt: '  擦除右下角的水印  ' }, ictx('wand-image-erase-1.0'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, prompt: '擦除右下角的水印' });
  assert.deepEqual(erased.receipt, { provider: 'tokenhub', model: 'wand-image-erase-1.0', src: 'assets/image/clean.png', of: 'assets/image/a.png',
    prompt: '擦除右下角的水印', taskId: 'er-1', requestId: 'req-2' });

  answeredImageTool('/v1/wand/tool/image-beauty-1.0', 'be-1');
  seen.length = 0;
  const retouched = await tokenhub.run('image-beauty', { src: 'assets/image/a.png', out: 'pretty', prompt: '皮肤磨平一些，整体提亮' }, ictx('wand-image-beauty-1.0'));
  assert.deepEqual(seen[0].body, { image_url: `data:image/png;base64,${b64([1, 2, 3])}`, prompt: '皮肤磨平一些，整体提亮' });
  assert.equal(retouched.receipt.src, 'assets/image/pretty.png');
  assert.equal(retouched.receipt.prompt, '皮肤磨平一些，整体提亮');
  assert.equal(retouched.receipt.taskId, 'be-1');
});

test('图片工具: each guide\'s settings are checked strictly before any request is sent; a picture over 20 MB or no --src is refused', async () => {
  const ctx = (model) => ictx(model);
  seen.length = 0;
  await assert.rejects(tokenhub.run('image-erase', { src: 'a.png', out: 'x', prompt: '   ' }, ctx('wand-image-erase-1.0')), /--prompt.*needs a prompt of what to erase/);
  await assert.rejects(tokenhub.run('image-beauty', { src: 'a.png', out: 'x' }, ctx('wand-image-beauty-1.0')), /--prompt.*needs a prompt of what to retouch/);
  await assert.rejects(tokenhub.run('image-upscale', { src: 'a.png', out: 'x', mode: 'auto' }, ctx('wand-image-super-resolution')), /--mode.*takes percent, aspect, fixed; auto/);
  await assert.rejects(tokenhub.run('image-upscale', { src: 'a.png', out: 'x', mode: 'percent', percent: 0.9 }, ctx('wand-image-super-resolution')), /--percent.*1 to 10/);
  await assert.rejects(tokenhub.run('image-upscale', { src: 'a.png', out: 'x', percent: 10.1 }, ctx('wand-image-super-resolution')), /--percent.*1 to 10/);
  await assert.rejects(tokenhub.run('image-upscale', { src: 'a.png', out: 'x', mode: 'fixed', width: 0 }, ctx('wand-image-super-resolution')), /--width.*1 to 10240/);
  await assert.rejects(tokenhub.run('image-upscale', { src: 'a.png', out: 'x', mode: 'aspect', 'short-side': 10241 }, ctx('wand-image-super-resolution')), /--short-side.*1 to 10240/);
  await assert.rejects(tokenhub.run('image-outpaint', { src: 'a.png', out: 'x', 'aspect-ratio': '5:2' }, ctx('wand-image-outpainting')), /--aspect-ratio.*takes 1:1, 3:2/);
  await assert.rejects(tokenhub.run('image-outpaint', { src: 'a.png', out: 'x', width: 127 }, ctx('wand-image-outpainting')), /--width.*128 to 4096/);
  await assert.rejects(tokenhub.run('image-outpaint', { src: 'a.png', out: 'x', height: 4097 }, ctx('wand-image-outpainting')), /--height.*128 to 4096/);
  await assert.rejects(tokenhub.run('image-outpaint', { src: 'a.png', out: 'x', width: 4096, height: 2304 }, ctx('wand-image-outpainting')), /shorter side at most 2048/);
  await assert.rejects(tokenhub.run('image-repair', { src: 'assets/image/big.png', out: 'x' }, ictx('wand-image-repair', { read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('image-repair', { src: 'assets/image/big.png', out: 'x' }, ictx('wand-image-repair', { inputSize: () => 21 * 1024 * 1024 })), /at most 20 MB/);
  await assert.rejects(tokenhub.run('image-repair', { out: 'x' }, ictx('wand-image-repair')), /src/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('图片工具: quota is the balance, a key refusal names the key, refusals and failed tasks keep their ids', async () => {
  const args = { src: 'assets/image/a.png', out: 'a' };
  const run = () => tokenhub.run('image-repair', args, ictx('wand-image-repair'));
  reply = () => [429, { error: { type: 'quota_exceeded', message: 'Quota exceeded.' }, request_id: 'r-1' }];
  await assert.rejects(run(), (e) => e.code === 'balance');
  reply = () => [401, { error: { type: 'invalid_api_key', message: 'The API key is missing or invalid.' }, request_id: 'r-k' }];
  await assert.rejects(run(), /did not accept your key \(401\)/);
  reply = () => [400, { error: { type: 'invalid_request_error', message: 'image_url is missing' }, request_id: 'r-2' }];
  await assert.rejects(run(), (e) => e.rejected && /invalid_request_error: image_url is missing \(r-2\)/.test(e.message));
  reply = () => [429, { error: { type: 'rate_limit_exceeded', message: 'Too many requests.' }, request_id: 'r-3' }];
  await assert.rejects(run(), (e) => e.rejected && /rate_limit_exceeded: Too many requests\. \(r-3\)/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'rep-9', status: 'queued', request_id: 'r-4' }]
    : [200, { task_id: 'rep-9', status: 'failed', progress: 100, error: { code: 'InvalidParameterValue', message: 'the picture is not supported' }, request_id: 'r-5' }];
  await assert.rejects(run(), (e) => e.rejected && /InvalidParameterValue: the picture is not supported \(rep-9, r-5\)/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'rep-8' }]
    : [200, { task_id: 'rep-8', status: 'failed', error: { code: 'InternalError', message: 'internal error' }, request_id: 'r-6' }];
  await assert.rejects(run(), /InternalError: internal error \(rep-8, r-6\)/);
  reply = (call) => call.method === 'POST' ? [200, { request_id: 'r-7' }] : [404, {}];
  await assert.rejects(run(), /no task id \(r-7\)/);
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'rep-7' }] : [200, { task_id: 'rep-7', status: 'completed', output: {} }];
  await assert.rejects(run(), /without the repaired picture/);
});

test('图片工具: the task is kept as it is taken, and a run given it back waits for it instead of submitting again', async () => {
  const path = '/v1/wand/tool/image-repair';
  answeredImageTool(path, 'rep-1', []);
  const kept = [];
  await tokenhub.run('image-repair', { src: 'assets/image/a.png', out: 'a' }, ictx('wand-image-repair', { checkpoint: async (job) => { kept.push(job); } }));
  assert.deepEqual(kept, [{ task: 'rep-1' }]);
  answeredImageTool(path, 'rep-1', ['in_progress']);
  seen.length = 0;
  const made = await tokenhub.run('image-repair', { src: 'assets/image/a.png', out: 'a' }, ictx('wand-image-repair', { resume: { task: 'rep-1' } }));
  assert.ok(!seen.some((c) => c.method === 'POST'), 'nothing is submitted again');
  assert.equal(made.receipt.taskId, 'rep-1');
});

/* ── the other video guides: PixVerse, Kling, Vidu, MAGI, WAND Motion, Vega RTC and MiniMax v2.3 ── */

const madeBase = () => process.env.OPENFILM_TOKENHUB_URL;
/** A run whose PixVerse job submits, waits one poll and succeeds. */
const answeredPix = (extra = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname.startsWith('/v1/wand/pixverse/') && !call.url.pathname.includes('/tasks/')) {
      return [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { video_id: 'pix-1' }, request_id: 'req-pix-submit' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/pixverse/tasks/pix-1') {
      return [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { id: 'pix-1', status: 1, url: `${base}/made.mp4` }, request_id: 'req-pix-done', ...extra }];
    }
    return [404, {}];
  };
};
/** A run whose Kling video job submits, waits one poll and succeeds. */
const answeredKling = (extra = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname.startsWith('/v1/wand/kling/') && !call.url.pathname.includes('/tasks/')) {
      return [200, { code: 0, message: 'SUCCEED', request_id: 'req-kl-submit', data: { id: 'kl-1', status: 'submitted' } }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/kling/tasks/kl-1') {
      return [200, { code: 0, message: 'SUCCEED', request_id: 'req-kl-done', data: [{ id: 'kl-1', status: 'succeeded',
        outputs: [{ type: 'video', url: `${base}/made.mp4`, duration: '5' }] }], ...extra }];
    }
    return [404, {}];
  };
};
/** A run whose Vidu video job submits, waits one poll and succeeds. */
const answeredViduVideo = (extra = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && /^\/v1\/wand\/vidu\/(text-to-video|image-to-video|reference-to-video|start-end-to-video)$/.test(call.url.pathname)) {
      return [200, { task_id: 'vd-1', state: 'created', request_id: 'req-vd-submit' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/vidu/tasks/vd-1') {
      return [200, { task_id: 'vd-1', state: 'success', creations: [{ url: `${base}/made.mp4` }], request_id: 'req-vd-done', ...extra }];
    }
    return [404, {}];
  };
};
/** A run whose MAGI job submits, waits one poll and succeeds. */
const answeredMagi = (extra = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/magi-video/generation') return [200, { id: 'mg-1', request_id: 'req-mg-submit' }];
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/magi-video/tasks/mg-1') {
      return [200, { id: 'mg-1', status: 'succeeded', output: { videoUrl: `${base}/made.mp4` }, error: null, request_id: 'req-mg-done', ...extra }];
    }
    return [404, {}];
  };
};
/** A run whose WAND-Vega-Motion job submits, waits one poll and succeeds. */
const answeredMotion = (extra = {}, result = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/vega-motion') {
      return [200, { task_id: 'mo-1', status: 'PROCESSING', request_id: 'req-mo-submit' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/vega-motion/tasks/mo-1') {
      return [200, { task_id: 'mo-1', status: 'SUCCEEDED', message: 'success', request_id: 'req-mo-done',
        result: { video_url: `${base}/made.mp4`, duration: 30, width: 1920, height: 1080, resolution: '1080p', ...result }, ...extra }];
    }
    return [404, {}];
  };
};
/** A run whose Vega RTC async job submits, waits one poll and succeeds. */
const answeredRtc = (extra = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/vega-videos-rtc/generation/async') {
      return [200, { task_id: 'rt-1' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/vega-videos-rtc/tasks/rt-1') {
      return [200, { task: { id: 'rt-1', status: 'succeeded', content: { url: `${base}/made.mp4` }, duration: 5, resolution: '720P', ratio: '16:9' },
        request_id: 'req-rt-done', ...extra }];
    }
    return [404, {}];
  };
};
/** A run whose MiniMax v2.3 / v2.3-fast job submits, waits one poll and succeeds. */
const answeredMmV1 = (extra = {}) => {
  const base = madeBase();
  reply = (call) => {
    if (call.method === 'POST' && call.url.pathname === '/v1/wand/minimax-video/generation') {
      return [200, { task_id: 'mv-1', base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-mv-submit' }];
    }
    if (call.method === 'GET' && call.url.pathname === '/v1/wand/minimax-video/tasks/mv-1') {
      return [200, { task_id: 'mv-1', status: 'Success', content: { url: `${base}/made.mp4` }, video_width: 1366, video_height: 768,
        base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'req-mv-done', ...extra }];
    }
    return [404, {}];
  };
};
/** Run one video model and return its first request (and the result). */
const runV = async (model, args, extra = {}) => {
  seen.length = 0;
  const result = await tokenhub.run('video', { out: 'clip', ...args }, vctx({ model, ...extra }));
  return { result, calls: seen.slice(), body: seen[0]?.body };
};

test('video: PixVerse text-to-video uses its own route, duration, quality and aspect_ratio, defaults 5 s / 720p / 9:16 and refuses others', async () => {
  answeredPix();
  const { result, calls, body } = await runV('pixverse-video-v7', { prompt: 'a lighthouse' });
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url.pathname, '/v1/wand/pixverse/text-to-video');
  assert.deepEqual(body, { model: 'pixverse-video-v7', prompt: 'a lighthouse', duration: 5, quality: '720p', aspect_ratio: '9:16' });
  assert.equal(calls[1].url.pathname, '/v1/wand/pixverse/tasks/pix-1');
  assert.equal(result.files[0].path, 'assets/video/clip.mp4');
  assert.equal(result.receipt.taskId, 'pix-1');
  assert.equal(result.receipt.requestId, 'req-pix-done');
  assert.equal(result.receipt.resolution, '720p');
  const v7 = await runV('pixverse-video-v7', { prompt: 'p', duration: 60, resolution: '2K', 'aspect-ratio': '21:9' });
  assert.deepEqual([v7.body.duration, v7.body.quality, v7.body.aspect_ratio], [60, '2k', '21:9']);
  const v6 = await runV('pixverse-video-v6.0', { prompt: 'p', 'aspect-ratio': '21:9' });
  assert.deepEqual([v6.body.quality, v6.body.aspect_ratio], ['720p', '21:9']);
  const v5 = await runV('pixverse-video-v5.6', { prompt: 'p', duration: 8, resolution: '1080p', 'aspect-ratio': '4:3' });
  assert.deepEqual([v5.body.duration, v5.body.quality, v5.body.aspect_ratio], [8, '1080p', '4:3']);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', resolution: '540p' }, vctx({ model: 'pixverse-video-v7' })),
    /--resolution: PixVerse-Video-v7 makes 480p, 720p, 1080p, 2K clips; 540p is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 2 }, vctx({ model: 'pixverse-video-v7' })),
    /--duration: PixVerse-Video-v7 makes 3 to 60 second clips; 2 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 6 }, vctx({ model: 'pixverse-video-v5.6' })),
    /--duration: PixVerse-Video-v5.6 makes 5, 8 or 10 second clips; 6 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 10, resolution: '1080p' }, vctx({ model: 'pixverse-video-v5.6' })),
    /--duration: PixVerse-Video-v5.6 at 1080p makes 5 or 8 second clips; 10 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': '1:2' }, vctx({ model: 'pixverse-video-v6.0' })),
    /--aspect-ratio: PixVerse-Video-v6 makes 16:9, 4:3, 1:1, 3:4, 9:16, 2:3, 3:2, 21:9 clips; 1:2 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(5001), out: 'x' }, vctx({ model: 'pixverse-video-v7' })),
    /takes prompts of at most 5000 characters; this one has 5001/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': '3:2' }, vctx({ model: 'pixverse-video-v5.6' })),
    /makes 16:9, 4:3, 1:1, 3:4, 9:16 clips/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: PixVerse image-to-video and start-end-to-video use their own routes and img fields, with no aspect_ratio', async () => {
  answeredPix();
  const image = await runV('pixverse-video-v7', { prompt: 'p', 'first-frame': 'assets/image/a.png' });
  assert.equal(image.calls[0].url.pathname, '/v1/wand/pixverse/image-to-video');
  assert.deepEqual(image.body, { model: 'pixverse-video-v7', prompt: 'p', img_id: 'data:image/png;base64,AQID', duration: 5, quality: '720p' });
  const ends = await runV('pixverse-video-v6.0', { prompt: 'p', 'first-frame': 'assets/image/a.jpg', 'last-frame': 'assets/image/b.png' });
  assert.equal(ends.calls[0].url.pathname, '/v1/wand/pixverse/start-end-to-video');
  assert.deepEqual(ends.body, { model: 'pixverse-video-v6.0', prompt: 'p', first_frame_img: 'data:image/jpeg;base64,AQID',
    last_frame_img: 'data:image/png;base64,AQID', duration: 5, quality: '720p' });
  for (const model of ['pixverse-video-v6.0-max', 'pixverse-video-c1', 'pixverse-video-v5.6']) {
    const text = await runV(model, { prompt: 'p' });
    assert.ok(text.body.model === model);
  }
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' }, vctx({ model: 'pixverse-video-v7' })),
    /--aspect-ratio: PixVerse-Video-v7 keeps the shape of the input pictures: it takes no aspect-ratio/);
  for (const model of ['pixverse-video-v7', 'pixverse-video-v6.0-max']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png' }, vctx({ model })),
      /--last-frame: .* takes one image as its first frame: there is no last frame/);
  }
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'last-frame': 'assets/image/b.png' }, vctx({ model: 'pixverse-video-v6.0' })),
    /--last-frame needs --first-frame/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: PixVerse reference-to-video sends image_references, video_references and audio_references and caps them without truncating', async () => {
  answeredPix();
  const ref = await runV('pixverse-video-v7', { prompt: 'p', 'input-reference': ['assets/image/a.png'], video: 'references/c.mp4', voice: 'assets/audio/line.mp3' });
  assert.equal(ref.calls[0].url.pathname, '/v1/wand/pixverse/reference-to-video');
  assert.deepEqual(ref.body, { model: 'pixverse-video-v7', prompt: 'p',
    image_references: [{ img_id: 'data:image/png;base64,AQID' }],
    video_references: [{ video_url: 'data:video/mp4;base64,AQID' }],
    audio_references: [{ audio_url: 'data:audio/mpeg;base64,AQID' }],
    duration: 5, quality: '720p', aspect_ratio: '16:9' });
  const auto = await runV('pixverse-video-v7', { prompt: 'p', 'input-reference': 'assets/image/a.png', 'aspect-ratio': 'auto' });
  assert.equal(auto.body.aspect_ratio, 'auto');
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'pixverse-video-v6.0-max' })),
    /--input-reference: PixVerse-Video-v6-max takes no reference pictures; 1 were given/);
  for (const model of ['pixverse-video-v6.0-max', 'pixverse-video-c1', 'pixverse-video-v5.6']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'references/c.mp4' }, vctx({ model })),
      /--video: .* takes no reference clips; 1 were given/);
  }
  const many = Array.from({ length: 31 }, (_, i) => `assets/image/${i}.png`);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': many }, vctx({ model: 'pixverse-video-v7' })),
    /--input-reference: PixVerse-Video-v7 takes at most 30 reference pictures; 31 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 8 }, (_, i) => `assets/image/${i}.png`) }, vctx({ model: 'pixverse-video-v6.0' })),
    /--input-reference: PixVerse-Video-v6 takes at most 7 reference pictures; 8 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', voice: 'assets/audio/line.mp3' }, vctx({ model: 'pixverse-video-v6.0' })),
    /--voice: PixVerse-Video-v6 takes no reference recordings/);
  const clip = { 'references/c.mp4': mp4(31) };
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png', video: 'references/c.mp4' },
    vctx({ model: 'pixverse-video-v7', read: async (p) => clip[p] ?? new Uint8Array([1, 2, 3]) })), /takes up to 30 s of reference video in all/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: PixVerse errors and balance codes are told apart, failures keep ids, polls wait and resume waits', async () => {
  replied(200, { ErrCode: 500090, ErrMsg: 'Insufficient balance', Resp: null, request_id: 'req-b' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'pixverse-video-v7' })), (e) => e.code === 'balance');
  replied(200, { ErrCode: 400017, ErrMsg: 'invalid param', Resp: null, request_id: 'req-e' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'pixverse-video-v7' })), (e) => e.rejected && /invalid param \(req-e\)/.test(e.message));
  let asked = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { video_id: 'pix-w' }, request_id: 'r1' }];
    asked += 1;
    return asked < 2 ? [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { status: 5 }, request_id: 'r2' }]
      : [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { status: 1, url: `${madeBase()}/made.mp4` }, request_id: 'r3' }];
  };
  const waited = await tokenhub.run('video', { prompt: 'p', out: 'w' }, vctx({ model: 'pixverse-video-v7' }));
  assert.equal(waited.files[0].path, 'assets/video/w.mp4');
  reply = (call) => call.method === 'POST' ? [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { video_id: 'pix-b' }, request_id: 'r1' }]
    : [200, { ErrCode: 0, ErrMsg: 'Success', Resp: { status: 8 }, request_id: 'r-bad' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'pixverse-video-v7' })),
    (e) => e.rejected && /generation failed \(pix-b, r-bad\)/.test(e.message));
  seen.length = 0;
  replied(200, { ErrCode: 0, ErrMsg: 'Success', Resp: { status: 1, url: `${madeBase()}/made.mp4` }, request_id: 'r-resume' });
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'pixverse-video-v7', resume: { task: 'pix-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/pixverse/tasks/pix-kept');
  assert.equal(resumed.receipt.taskId, 'pix-kept');
});
/** A single answer for every request in a test. */
function replied(status, body) { reply = () => [status, body]; }

test('video: Kling text-to-video sends model, prompt and settings (resolution, aspect_ratio, duration) per model and refuses others', async () => {
  answeredKling();
  const v4 = await runV('kling-video-v4', { prompt: 'a lighthouse' });
  assert.equal(v4.calls[0].url.pathname, '/v1/wand/kling/text-to-video');
  assert.deepEqual(v4.body, { model: 'kling-video-v4', prompt: 'a lighthouse', settings: { resolution: '1080p', aspect_ratio: '16:9', duration: 10 } });
  assert.equal(v4.calls[1].url.pathname, '/v1/wand/kling/tasks/kl-1');
  assert.equal(v4.result.receipt.taskId, 'kl-1');
  assert.equal(v4.result.receipt.requestId, 'req-kl-done');
  assert.equal(v4.result.receipt.resolution, '1080p');
  const flash = await runV('kling-video-v4-flash', { prompt: 'p', duration: 20, resolution: '720p', 'aspect-ratio': '21:9' });
  assert.deepEqual(flash.body.settings, { resolution: '720p', aspect_ratio: '21:9', duration: 20 });
  const v3 = await runV('kling-video-v3', { prompt: 'p', duration: 3, resolution: '4K' });
  assert.deepEqual(v3.body.settings, { resolution: '4k', aspect_ratio: '16:9', duration: 3 });
  const v26 = await runV('kling-video-v2.6', { prompt: 'p', duration: 10 });
  assert.deepEqual(v26.body.settings, { resolution: '720p', aspect_ratio: '16:9', duration: 10 });
  const omni = await runV('kling-video-v3-omni', { prompt: 'p', duration: 5 });
  assert.equal(omni.calls[0].url.pathname, '/v1/wand/kling/omni-video');
  assert.deepEqual(omni.body, { model: 'kling-video-v3-omni', contents: [{ type: 'prompt', text: 'p' }], settings: { resolution: '720p', aspect_ratio: '16:9', duration: 5 } });
  seen.length = 0;
  for (const [model, args, re] of [
    ['kling-video-v4', { duration: 31 }, /makes 3 to 30 second clips; 31 is not one/],
    ['kling-video-v3', { duration: 2 }, /makes 3 to 15 second clips; 2 is not one/],
    ['kling-video-v2.6', { duration: 6 }, /makes 5 or 10 second clips; 6 is not one/],
    ['kling-video-v4-flash', { resolution: '1080p' }, /makes 720p clips; 1080p is not one/],
    ['kling-video-v3', { 'aspect-ratio': '21:9' }, /makes 16:9, 9:16, 1:1 clips; 21:9 is not one/],
    ['kling-video-v3', { prompt: 'x'.repeat(3073) }, /takes prompts of at most 3072 characters/],
    ['kling-video-v3-turbo', { prompt: 'x'.repeat(2501) }, /takes prompts of at most 2500 characters/],
    ['kling-video-v4', { prompt: 'x'.repeat(26001) }, /英文\/26000 \+ 非英文\/11000 is at most 1/],
  ]) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', ...args }, vctx({ model })), re);
  }
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Kling image-to-video sends prompt and frame contents with no aspect_ratio, with each model\'s own frames and resolution rules', async () => {
  answeredKling();
  const v4 = await runV('kling-video-v4', { prompt: 'p', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.jpg', duration: 5 });
  assert.equal(v4.calls[0].url.pathname, '/v1/wand/kling/image-to-video');
  assert.deepEqual(v4.body, { model: 'kling-video-v4', contents: [
    { type: 'prompt', text: 'p' }, { type: 'first_frame', url: 'data:image/png;base64,AQID' }, { type: 'last_frame', url: 'data:image/jpeg;base64,AQID' },
  ], settings: { resolution: '1080p', duration: 5 } });
  const v3 = await runV('kling-video-v3', { prompt: 'p', 'first-frame': 'assets/image/a.png', resolution: '4K' });
  assert.deepEqual(v3.body.settings, { resolution: '4k', duration: 5 });
  seen.length = 0;
  for (const model of ['kling-video-v4-flash', 'kling-video-v3-turbo']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png' }, vctx({ model })),
      /--last-frame: .* takes one image as its first frame: there is no last frame/);
  }
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' }, vctx({ model: 'kling-video-v4' })),
    /--aspect-ratio: .* keeps the shape of the input picture: it takes no aspect-ratio/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png', resolution: '1080p' }, vctx({ model: 'kling-video-v2.6' })),
    /--resolution: Kling-Video-V2.6 makes clips between first and last frames at 720p only; 1080p is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png' }, vctx({ model: 'kling-video-v2.5-turbo' })),
    /--resolution: Kling-Video-V2.5-turbo makes clips between first and last frames at 1080p only; 720p is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' },
    vctx({ model: 'kling-video-v4', read: async () => new Uint8Array(30 * 1024 * 1024 + 1) })), /takes pictures of at most 30 MB/);
  const flashBig = await runV('kling-video-v4-flash', { prompt: 'p', 'first-frame': 'assets/image/a.png' }, { link: relay, inputSize: () => 40 * 1024 * 1024 });
  assert.equal(flashBig.body.contents[1].url, 'https://relay.example/assets/image/a.png', 'v4-flash takes pictures up to 50 MB');
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(3000), out: 'x', 'first-frame': 'assets/image/a.png' }, vctx({ model: 'kling-video-v3' })),
    /--prompt: Kling-Video-v3 takes prompts of at most 2500 characters; this one has 3000/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.gif' }, vctx({ model: 'kling-video-v4' })),
    /takes jpg, jpeg or png pictures/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Kling omni-video sends refer_image, feature_video and frames per model, and keeps each model\'s combination rules', async () => {
  answeredKling();
  const v4 = await runV('kling-video-v4', { prompt: 'p', 'input-reference': ['assets/image/a.png'], video: 'https://cdn.example/motion.mp4' });
  assert.equal(v4.calls[0].url.pathname, '/v1/wand/kling/omni-video');
  assert.deepEqual(v4.body, { model: 'kling-video-v4', contents: [
    { type: 'prompt', text: 'p' }, { type: 'refer_image', url: 'data:image/png;base64,AQID' }, { type: 'feature_video', url: 'https://cdn.example/motion.mp4' },
  ], settings: { resolution: '1080p', aspect_ratio: 'adaptive', duration: 10 } });
  const flash = await runV('kling-video-v4-flash', { prompt: 'p', 'input-reference': 'assets/image/a.png', video: 'https://cdn.example/motion.mp4', 'aspect-ratio': '16:9' });
  assert.deepEqual(flash.body.settings, { resolution: '720p', aspect_ratio: '16:9', duration: 10 });
  const omni = await runV('kling-video-v3-omni', { prompt: 'p', 'first-frame': 'assets/image/a.png', 'input-reference': 'assets/image/b.png', video: 'https://cdn.example/motion.mp4' });
  assert.deepEqual(omni.body.contents.map((c) => c.type), ['prompt', 'first_frame', 'refer_image', 'feature_video']);
  assert.deepEqual(omni.body.settings, { resolution: '720p', duration: 5 });
  const o1 = await runV('kling-video-o1', { prompt: 'p', 'first-frame': 'assets/image/a.png', duration: 10 });
  assert.deepEqual(o1.body.contents.map((c) => c.type), ['prompt', 'first_frame']);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png', video: 'assets/m.mp4' }, vctx({ model: 'kling-video-v4' })),
    /reads pictures, clips and recordings from public web addresses/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 11 }, (_, i) => `assets/image/${i}.png`) }, vctx({ model: 'kling-video-v4' })),
    /--input-reference: Kling-Video-v4 takes at most 10 reference pictures; 11 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: ['https://cdn.example/1.mp4', 'https://cdn.example/2.mp4', 'https://cdn.example/3.mp4', 'https://cdn.example/4.mp4', 'https://cdn.example/5.mp4', 'https://cdn.example/6.mp4'] }, vctx({ model: 'kling-video-v4' })),
    /--video: Kling-Video-v4 takes at most 5 reference clips; 6 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'input-reference': Array.from({ length: 5 }, (_, i) => `assets/image/${i}.png`), video: 'https://cdn.example/m.mp4' }, vctx({ model: 'kling-video-v3-omni' })),
    /--input-reference: Kling-Video-v3-omni takes at most 4 reference pictures alongside a reference clip; 5 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png', video: 'https://cdn.example/m.mp4' }, vctx({ model: 'kling-video-v3-omni' })),
    /--last-frame: Kling-Video-v3-omni takes no last frame with a reference clip/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'input-reference': 'assets/image/b.png' }, vctx({ model: 'kling-video-o1' })),
    /--input-reference: Kling-Video-O1 takes no reference pictures alongside first or last frames/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', duration: 7 }, vctx({ model: 'kling-video-o1' })),
    /--duration: Kling-Video-O1 makes 5 or 10 second clips from a first frame alone; 7 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', voice: 'assets/audio/a.mp3' }, vctx({ model: 'kling-video-v4' })),
    /--voice: Kling-Video-v4 takes a voice id made in Kling's voice manager/);
  const clips = { 'assets/a.mp4': mp4(16), 'assets/b.mp4': mp4(16) };
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: ['assets/a.mp4', 'assets/b.mp4'] },
    vctx({ model: 'kling-video-v4', link: relay, read: async (p) => clips[p] ?? new Uint8Array([1]) })), /takes up to 30 s of reference video in all/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Kling motion-control sends image and motion video with character_orientation and resolution, and refuses other settings', async () => {
  answeredKling();
  const motion = await runV('kling-video-motion-control-v3.0', { 'first-frame': 'assets/image/a.png', video: 'https://cdn.example/motion.mp4', prompt: 'p', resolution: '1080p' });
  assert.equal(motion.calls[0].url.pathname, '/v1/wand/kling/motion-control');
  assert.deepEqual(motion.body, { model: 'kling-video-motion-control-v3.0', contents: [
    { type: 'prompt', text: 'p' }, { type: 'image', url: 'data:image/png;base64,AQID' }, { type: 'video', url: 'https://cdn.example/motion.mp4' },
  ], settings: { character_orientation: 'image', resolution: '1080p' } });
  const noPrompt = await runV('kling-video-motion-control-v2.6', { 'first-frame': 'assets/image/a.png', video: 'https://cdn.example/motion.mp4' });
  assert.deepEqual(noPrompt.body.contents.map((c) => c.type), ['image', 'video']);
  assert.deepEqual(noPrompt.body.settings, { character_orientation: 'image', resolution: '720p' });
  const faceVideo = await runV('kling-video-motion-control-v3.0', { 'first-frame': 'assets/image/a.png', video: 'assets/m.mp4', 'character-orientation': 'video' },
    { link: relay, read: async (p) => p === 'assets/m.mp4' ? mp4(20) : new Uint8Array([1]) });
  assert.equal(faceVideo.body.settings.character_orientation, 'video');
  assert.equal(faceVideo.result.receipt.characterOrientation, 'video');
  const linked = await runV('kling-video-motion-control-v2.6', { 'first-frame': 'assets/image/a.png', video: 'assets/m.mp4' }, { link: relay });
  assert.equal(linked.body.contents[1].url, 'https://relay.example/assets/m.mp4');
  seen.length = 0;
  // the prompt is optional; only a missing image or clip is refused
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'https://cdn.example/m.mp4' }, vctx({ model: 'kling-video-motion-control-v3.0' })),
    /--first-frame: Kling-Video-Motion-Control-V3.0 needs one image of the person/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' }, vctx({ model: 'kling-video-motion-control-v3.0' })),
    /--video: Kling-Video-Motion-Control-V3.0 needs one motion reference clip/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', video: 'https://cdn.example/m.mp4', duration: 5 }, vctx({ model: 'kling-video-motion-control-v3.0' })),
    /--duration: Kling-Video-Motion-Control-V3.0 follows the motion clip's length|has no length setting/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', video: 'https://cdn.example/m.mp4', 'aspect-ratio': '16:9' }, vctx({ model: 'kling-video-motion-control-v3.0' })),
    /--aspect-ratio: Kling-Video-Motion-Control-V3.0 follows the motion clip's shape/);
  const clips = { 'assets/m.mp4': mp4(11) };
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', video: 'assets/m.mp4' },
    vctx({ model: 'kling-video-motion-control-v3.0', link: relay, read: async (p) => clips[p] ?? new Uint8Array([1, 2, 3]) })), /takes motion clips of at most 10 s/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Kling errors, balance, failed tasks and resume are told apart', async () => {
  replied(429, { code: 1101, message: '账户欠费', request_id: 'req-bal' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'kling-video-v4' })), (e) => e.code === 'balance');
  replied(200, { code: 1201, message: 'invalid param', request_id: 'req-1201' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'kling-video-v4' })), (e) => e.rejected && /invalid param \(req-1201\)/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { code: 0, message: 'SUCCEED', request_id: 'r1', data: { id: 'kl-bad', status: 'submitted' } }]
    : [200, { code: 0, request_id: 'r2', data: [{ id: 'kl-bad', status: 'failed', message: 'content review' }] }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'kling-video-v4' })), (e) => e.rejected && /content review.*r2.*kl-bad/.test(e.message));
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/kling/tasks/kl-kept'
    ? [200, { code: 0, request_id: 'r-kept', data: [{ id: 'kl-kept', status: 'succeeded', outputs: [{ type: 'video', url: `${madeBase()}/made.mp4` }] }] }] : [404, {}];
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'kling-video-v4', resume: { task: 'kl-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/kling/tasks/kl-kept');
  assert.equal(resumed.receipt.taskId, 'kl-kept');
});

test('video: Vidu text-to-video and image-to-video use their own routes, images and duration ranges, omitting resolution unless asked', async () => {
  answeredViduVideo();
  const text = await runV('vidu-video-q3-turbo', { prompt: 'a lighthouse' });
  assert.equal(text.calls[0].url.pathname, '/v1/wand/vidu/text-to-video');
  assert.deepEqual(text.body, { model: 'vidu-video-q3-turbo', prompt: 'a lighthouse', duration: 5, aspect_ratio: '16:9' });
  assert.equal(text.calls[1].url.pathname, '/v1/wand/vidu/tasks/vd-1');
  assert.equal(text.result.receipt.taskId, 'vd-1');
  assert.equal(text.result.receipt.requestId, 'req-vd-done');
  assert.equal(text.result.receipt.resolution, '720p');
  const explicit = await runV('vidu-video-q3-turbo', { prompt: 'p', duration: 16, resolution: '1080p', 'aspect-ratio': '1:1' });
  assert.deepEqual(explicit.body, { model: 'vidu-video-q3-turbo', prompt: 'p', duration: 16, aspect_ratio: '1:1', resolution: '1080p' });
  const q4 = await runV('vidu-video-q4-preview', { 'first-frame': 'assets/image/a.jpg', prompt: 'p', duration: 3, resolution: '2K' });
  assert.equal(q4.calls[0].url.pathname, '/v1/wand/vidu/image-to-video');
  assert.deepEqual(q4.body, { model: 'vidu-video-q4-preview', images: ['data:image/jpeg;base64,AQID'], prompt: 'p', duration: 3, resolution: '2K' });
  const noPrompt = await runV('vidu-video-q2-pro', { 'first-frame': 'assets/image/a.png' });
  assert.equal(noPrompt.body.prompt, undefined);
  const ends = await runV('vidu-video-q3-pro', { 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png', prompt: 'p' });
  assert.equal(ends.calls[0].url.pathname, '/v1/wand/vidu/start-end-to-video');
  assert.deepEqual(ends.body.images, ['data:image/png;base64,AQID', 'data:image/png;base64,AQID']);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': '16:9' }, vctx({ model: 'vidu-video-q3' })), /not from words alone|makes no clip from words alone/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 0 }, vctx({ model: 'vidu-video-q3-turbo' })), /makes 1 to 16 second clips; 0 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', resolution: '2K' }, vctx({ model: 'vidu-video-q3-turbo' })), /makes 540p, 720p, 1080p clips; 2K is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': '21:9' }, vctx({ model: 'vidu-video-q3-turbo' })), /makes 16:9, 9:16, 3:4, 4:3, 1:1 clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 2, 'first-frame': 'assets/image/a.png' }, vctx({ model: 'vidu-video-q4-preview' })), /makes 3 to 16 second clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' }, vctx({ model: 'vidu-video-q3-turbo' })),
    /--aspect-ratio: Vidu-Video-q3.0-turbo keeps the shape of the input pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(5001), out: 'x' }, vctx({ model: 'vidu-video-q3-turbo' })), /takes prompts of at most 5000 characters/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Vidu reference-to-video sends images/videos per model, requires a prompt of 2000 characters and refuses over caps', async () => {
  answeredViduVideo();
  const ref = await runV('vidu-video-q3-turbo', { prompt: 'p', 'input-reference': ['assets/image/a.png', 'assets/image/b.webp'] });
  assert.equal(ref.calls[0].url.pathname, '/v1/wand/vidu/reference-to-video');
  assert.deepEqual(ref.body, { model: 'vidu-video-q3-turbo', prompt: 'p', images: ['data:image/png;base64,AQID', 'data:image/webp;base64,AQID'],
    duration: 5, aspect_ratio: '16:9' });
  const q2pro = await runV('vidu-video-q2-pro', { prompt: 'p', 'input-reference': 'assets/image/a.png', video: 'references/c.mp4', duration: 0 });
  assert.deepEqual(q2pro.body, { model: 'vidu-video-q2-pro', prompt: 'p', images: ['data:image/png;base64,AQID'],
    videos: ['data:video/mp4;base64,AQID'], duration: 0, aspect_ratio: '16:9' });
  const q4 = await runV('vidu-video-q4-preview', { prompt: 'p', 'input-reference': Array.from({ length: 15 }, (_, i) => `assets/image/${i}.png`), resolution: '4K' });
  assert.equal(q4.body.images.length, 15);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 16 }, (_, i) => `assets/image/${i}.png`) }, vctx({ model: 'vidu-video-q4-preview' })),
    /takes at most 15 reference pictures; 16 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 5 }, (_, i) => `assets/image/${i}.png`) }, vctx({ model: 'vidu-video-q2-pro' })),
    /takes at most 4 reference pictures; 5 were given/);
  for (const model of ['vidu-video-q3-turbo', 'vidu-video-q4-preview', 'vidu-video-q2']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png', video: 'references/c.mp4' }, vctx({ model })),
      /--video: .* takes no reference clip/);
  }
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(2001), out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'vidu-video-q3-turbo' })),
    /takes prompts of at most 2000 characters; this one has 2001/);
  await assert.rejects(tokenhub.run('video', { out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'vidu-video-q3-turbo' })), /--prompt is required/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'vidu-video-q3-pro' })),
    /takes no reference pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'input-reference': 'assets/image/b.png' }, vctx({ model: 'vidu-video-q3-turbo' })),
    /takes frames or references, not both/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Vidu errors, balance (CreditInsufficient), state failed and resume are told apart', async () => {
  replied(200, { error: { code: 'FieldInvalid', message: 'bad field' }, request_id: 'req-vf' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'vidu-video-q3-turbo' })), (e) => e.rejected && /bad field \(req-vf\)/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'vd-bad', state: 'created', request_id: 'r1' }]
    : [200, { task_id: 'vd-bad', state: 'failed', err_code: 'CreditInsufficient', request_id: 'r2' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'vidu-video-q3-turbo' })), (e) => e.code === 'balance');
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'vd-bad', state: 'created', request_id: 'r1' }]
    : [200, { task_id: 'vd-bad', state: 'failed', err_code: 'AuditSubmitIllegal', message: 'submit is illegal', request_id: 'r2' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'vidu-video-q3-turbo' })),
    (e) => e.rejected && /submit is illegal.*r2.*vd-bad/.test(e.message));
  let polled = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'vd-wait', state: 'created', request_id: 'r1' }];
    polled += 1;
    return polled < 2 ? [200, { task_id: 'vd-wait', state: 'processing' }] : [200, { task_id: 'vd-wait', state: 'success', creations: [{ url: `${madeBase()}/made.mp4` }], request_id: 'r2' }];
  };
  const waited = await tokenhub.run('video', { prompt: 'p', out: 'w' }, vctx({ model: 'vidu-video-q3-turbo' }));
  assert.equal(waited.files[0].path, 'assets/video/w.mp4');
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/vidu/tasks/vd-kept'
    ? [200, { task_id: 'vd-kept', state: 'success', creations: [{ url: `${madeBase()}/made.mp4` }], request_id: 'r-k' }] : [404, {}];
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'vidu-video-q3-turbo', resume: { task: 'vd-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/vidu/tasks/vd-kept');
  assert.equal(resumed.receipt.taskId, 'vd-kept');
});

test('video: MAGI sends text and multimodal parts, any width:height ratio, duration 4 to 30 s at 1080p and strictly refuses others', async () => {
  answeredMagi();
  const text = await runV('magi-video-v2', { prompt: 'a lighthouse' });
  assert.equal(text.calls[0].url.pathname, '/v1/wand/magi-video/generation');
  assert.deepEqual(text.body, { model: 'magi-video-v2', parts: [{ type: 'text', text: 'a lighthouse' }], duration: 5, aspectRatio: '16:9', resolution: '1080p' });
  assert.equal(text.calls[1].url.pathname, '/v1/wand/magi-video/tasks/mg-1');
  assert.equal(text.result.receipt.taskId, 'mg-1');
  assert.equal(text.result.receipt.requestId, 'req-mg-done');
  const custom = await runV('magi-video-v2', { prompt: 'p', duration: 30, 'aspect-ratio': '5:4', 'input-reference': 'assets/image/a.png',
    video: 'assets/c.mp4', voice: 'assets/a.mp3' }, { link: async (p) => `https://relay.example/${p}` });
  assert.equal(custom.body.aspectRatio, '5:4');
  assert.deepEqual(custom.body.duration, 30);
  assert.deepEqual(custom.body.parts, [
    { type: 'text', text: 'p' },
    { type: 'reference_image', image: { url: 'https://relay.example/assets/image/a.png' } },
    { type: 'reference_video', video: { url: 'https://relay.example/assets/c.mp4' } },
    { type: 'reference_audio', audio: { url: 'https://relay.example/assets/a.mp3' } },
  ]);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 3 }, vctx({ model: 'magi-video-v2' })), /makes 4 to 30 second clips; 3 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 31 }, vctx({ model: 'magi-video-v2' })), /makes 4 to 30 second clips; 31 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', resolution: '720p' }, vctx({ model: 'magi-video-v2' })), /makes 1080p clips; 720p is not one/);
  for (const ratio of ['0:5', '16', '1:0', '123456:1', '16:9:1']) {
    await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': ratio }, vctx({ model: 'magi-video-v2' })), /takes 宽:高 such as 16:9/);
  }
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(15001), out: 'x' }, vctx({ model: 'magi-video-v2' })), /takes prompts of at most 15000 characters/);
  await assert.rejects(tokenhub.run('video', { out: 'x' }, vctx({ model: 'magi-video-v2' })), /--prompt is required/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' }, vctx({ model: 'magi-video-v2' })),
    /--first-frame: MAGI-Video-v2 takes reference pictures with --input-reference, not a first frame/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: MAGI references must be public HTTPS addresses with their types and caps, and media lengths are checked when known', async () => {
  answeredMagi();
  const linked = await runV('magi-video-v2', { prompt: 'p', 'input-reference': ['assets/image/a.png'] }, { link: relay });
  assert.deepEqual(linked.body.parts[1], { type: 'reference_image', image: { url: 'https://relay.example/assets/image/a.png' } });
  const direct = await runV('magi-video-v2', { prompt: 'p', 'input-reference': ['https://cdn.example/ref.png'], video: 'https://cdn.example/clip.mp4', voice: 'https://cdn.example/sound.wav' });
  assert.deepEqual(direct.body.parts.map((p) => p.type), ['text', 'reference_image', 'reference_video', 'reference_audio']);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'magi-video-v2' })),
    /reads pictures, clips and recordings from public web addresses/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'http://cdn.example/a.png' }, vctx({ model: 'magi-video-v2' })),
    /takes public https addresses/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': `https://cdn.example/${'a'.repeat(8190)}.png` }, vctx({ model: 'magi-video-v2' })),
    /takes addresses of at most 8192 characters/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 11 }, (_, i) => `https://cdn.example/${i}.png`) }, vctx({ model: 'magi-video-v2' })),
    /takes at most 10 reference pictures; 11 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: Array.from({ length: 6 }, (_, i) => `https://cdn.example/${i}.mp4`) }, vctx({ model: 'magi-video-v2' })),
    /takes at most 5 reference clips; 6 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', voice: Array.from({ length: 6 }, (_, i) => `https://cdn.example/${i}.mp3`) }, vctx({ model: 'magi-video-v2' })),
    /takes at most 5 reference recordings; 6 were given/);
  const files = { 'assets/c.mp4': mp4(1.5) };
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'assets/c.mp4' }, vctx({ model: 'magi-video-v2', link: relay, read: async (p) => files[p] ?? new Uint8Array([1]) })),
    /takes reference clips of 2 to 30 s/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.svg' }, vctx({ model: 'magi-video-v2', link: relay })),
    /takes jpeg, png, webp, bmp, tiff, gif, heic or heif pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'https://cdn.example/clip.avi' }, vctx({ model: 'magi-video-v2' })),
    /takes mp4 or mov clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', voice: 'assets/a.ogg' }, vctx({ model: 'magi-video-v2', link: relay })),
    /takes wav or mp3 recordings/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: MAGI errors, balance codes 1100/1101/1102, failed tasks and resume are told apart', async () => {
  replied(429, { error: { code: '1101', message: 'Account in arrears' }, request_id: 'r-bal' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'magi-video-v2' })), (e) => e.code === 'balance');
  replied(400, { error: { code: '1201', message: 'Invalid parameters' }, request_id: 'r-400' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'magi-video-v2' })), (e) => e.rejected && /Invalid parameters \(r-400\)/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { id: 'mg-bad', request_id: 'r1' }]
    : [200, { id: 'mg-bad', status: 'failed', output: null, error: { code: 'content_policy_violation', message: 'Input or output did not pass moderation.' }, request_id: 'r2' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'magi-video-v2' })),
    (e) => e.rejected && /Input or output did not pass moderation\..*r2.*mg-bad/.test(e.message));
  let polled = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { id: 'mg-wait', request_id: 'r1' }];
    polled += 1;
    return polled < 2 ? [200, { id: 'mg-wait', status: 'processing', output: null, error: null }]
      : [200, { id: 'mg-wait', status: 'succeeded', output: { videoUrl: `${madeBase()}/made.mp4` }, error: null, request_id: 'r2' }];
  };
  const waited = await tokenhub.run('video', { prompt: 'p', out: 'w' }, vctx({ model: 'magi-video-v2' }));
  assert.equal(waited.files[0].path, 'assets/video/w.mp4');
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/magi-video/tasks/mg-kept'
    ? [200, { id: 'mg-kept', status: 'succeeded', output: { videoUrl: `${madeBase()}/made.mp4` }, error: null, request_id: 'r-k' }] : [404, {}];
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'magi-video-v2', resume: { task: 'mg-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/magi-video/tasks/mg-kept');
  assert.equal(resumed.receipt.taskId, 'mg-kept');
});

test('video: WAND-Vega-Motion sends model, type 0, mode 0, prompt, target_seconds (only when asked), resolution and aspect', async () => {
  answeredMotion();
  const basic = await runV('wand-vega-motion-1.0-lite', { prompt: 'a moon phase animation' });
  assert.equal(basic.calls[0].url.pathname, '/v1/wand/vega-motion');
  assert.deepEqual(basic.body, { model: 'wand-vega-motion-1.0-lite', type: 0, mode: 0, prompt: 'a moon phase animation', resolution: '1080p', aspect: '16:9' });
  assert.equal(basic.calls[1].url.pathname, '/v1/wand/vega-motion/tasks/mo-1');
  assert.equal(basic.result.files[0].path, 'assets/video/clip.mp4');
  assert.equal(basic.result.receipt.taskId, 'mo-1');
  assert.equal(basic.result.receipt.requestId, 'req-mo-done');
  assert.equal(basic.result.receipt.dur, 30);
  const targeted = await runV('wand-vega-motion-1.0-lite', { prompt: 'p', 'target-seconds': 60, 'aspect-ratio': '9:16' });
  assert.deepEqual([targeted.body.target_seconds, targeted.body.aspect], [60, '9:16']);
  assert.equal(targeted.result.receipt.targetSeconds, 60);
  const files = await runV('wand-vega-motion-1.0-lite', { prompt: 'p', 'input-reference': ['assets/moon.pdf'], video: 'assets/clip.mp4' },
    { link: async (p) => `https://relay.example/${p}` });
  assert.deepEqual(files.body.files, [{ url: 'https://relay.example/assets/moon.pdf' }, { url: 'https://relay.example/assets/clip.mp4' }]);
  seen.length = 0;
  for (const [args, re] of [
    [{ prompt: 'p', duration: 5 }, /--duration: WAND-Vega-Motion-1[.]0-Lite takes no --duration: set the length with --target-seconds/],
    [{ prompt: 'p', 'target-seconds': 10 }, /takes a whole number of seconds from 30 to 2700/],
    [{ prompt: 'p', 'target-seconds': 30.5 }, /takes a whole number of seconds from 30 to 2700/],
    [{ prompt: 'p', resolution: '720p' }, /makes 1080p clips; 720p is not one/],
    [{ prompt: 'p', 'aspect-ratio': '1:1' }, /makes 16:9, 9:16 clips; 1:1 is not one/],
    [{ prompt: 'x'.repeat(6001) }, /takes prompts of at most 6000 characters/],
    [{ prompt: '   ' }, /--prompt is required/],
    [{ prompt: 'p', 'first-frame': 'assets/a.png' }, /--first-frame: WAND-Vega-Motion-1[.]0-Lite takes reference pictures with --input-reference, not a first frame/],
    [{ prompt: 'p', voice: 'assets/a.wav' }, /--voice: WAND-Vega-Motion-1[.]0-Lite takes no recording/],
  ]) {
    await assert.rejects(tokenhub.run('video', { out: 'x', ...args }, vctx({ model: 'wand-vega-motion-1.0-lite' })), re);
  }
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Motion files must be HTTPS addresses of supported types and counts; errors, failed tasks and resume are told apart', async () => {
  answeredMotion();
  await runV('wand-vega-motion-1.0-lite', { prompt: 'p', 'input-reference': 'https://cdn.example/moon.pdf' });
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/moon.pdf' }, vctx({ model: 'wand-vega-motion-1.0-lite' })),
    /reads pictures, clips and recordings from public web addresses/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'http://cdn.example/a.pdf' }, vctx({ model: 'wand-vega-motion-1.0-lite' })),
    /takes public https addresses/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'https://cdn.example/file.exe' }, vctx({ model: 'wand-vega-motion-1.0-lite' })),
    /takes files whose web address ends in a supported suffix/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 6 }, (_, i) => `https://cdn.example/${i}.pdf`) }, vctx({ model: 'wand-vega-motion-1.0-lite' })),
    /takes at most 5 documents in all; 6 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: ['https://cdn.example/1.mp4', 'https://cdn.example/2.mp4'] }, vctx({ model: 'wand-vega-motion-1.0-lite' })),
    /takes at most 1 clips in all; 2 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 21 }, (_, i) => `https://cdn.example/${i}.png`) }, vctx({ model: 'wand-vega-motion-1.0-lite' })),
    /takes at most 20 pictures in all|at most 20 files/);
  const files = { 'assets/long.mp4': mp4(601) };
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'assets/long.mp4' },
    vctx({ model: 'wand-vega-motion-1.0-lite', link: relay, read: async (p) => files[p] ?? new Uint8Array([1]) })), /at most 600 s/);
  replied(400, { error: { code: 'INVALID_PARAMETER', message: 'bad parameter' }, request_id: 'req-mo-400' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'wand-vega-motion-1.0-lite' })), (e) => e.rejected && /bad parameter \(req-mo-400\)/.test(e.message));
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'mo-bad', status: 'PROCESSING', request_id: 'r1' }]
    : [200, { task_id: 'mo-bad', status: 'FAILED', message: 'render failed', request_id: 'r2' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'wand-vega-motion-1.0-lite' })), (e) => e.rejected && /render failed.*mo-bad.*r2/.test(e.message));
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/vega-motion/tasks/mo-kept'
    ? [200, { task_id: 'mo-kept', status: 'SUCCEEDED', result: { video_url: `${madeBase()}/made.mp4`, duration: 60 }, request_id: 'r-k' }] : [404, {}];
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'wand-vega-motion-1.0-lite', resume: { task: 'mo-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/vega-motion/tasks/mo-kept');
  assert.equal(resumed.receipt.taskId, 'mo-kept');
});

test('video: Vega RTC sends content, duration and uppercase resolution, defaults ratios per form, and refuses the rest', async () => {
  answeredRtc();
  const text = await runV('wand-vega-video-1.0-rtc', { prompt: 'a cat in a garden' });
  assert.equal(text.calls[0].url.pathname, '/v1/wand/vega-videos-rtc/generation/async');
  assert.deepEqual(text.body, { model: 'wand-vega-video-1.0-rtc', content: [{ type: 'text', text: 'a cat in a garden' }], duration: 5, resolution: '720P', ratio: '16:9' });
  assert.equal(text.calls[1].url.pathname, '/v1/wand/vega-videos-rtc/tasks/rt-1');
  assert.equal(text.result.receipt.taskId, 'rt-1');
  assert.equal(text.result.receipt.requestId, 'req-rt-done');
  assert.equal(text.result.receipt.resolution, '720p');
  const explicit = await runV('wand-vega-video-1.0-rtc', { prompt: 'p', duration: 15, resolution: '1080p', 'aspect-ratio': '1:1' });
  assert.deepEqual([explicit.body.duration, explicit.body.resolution, explicit.body.ratio], [15, '1080P', '1:1']);
  const first = await runV('wand-vega-video-1.0-rtc', { prompt: 'p', 'first-frame': 'https://cdn.example/a.png' });
  assert.deepEqual(first.body.content[1], { type: 'image_url', image_url: { url: 'https://cdn.example/a.png' }, role: 'first_frame' });
  assert.equal(first.body.ratio, 'adaptive');
  const refs = await runV('wand-vega-video-1.0-rtc', { prompt: 'p', 'input-reference': 'https://cdn.example/a.png', video: 'https://cdn.example/c.mp4', voice: 'https://cdn.example/v.mp3' });
  assert.deepEqual(refs.body.content.slice(1).map((c) => [c.type, c.role]), [['image_url', 'reference_image'], ['video_url', 'reference_video'], ['audio_url', 'reference_audio']]);
  assert.equal(refs.body.ratio, 'adaptive');
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 3 }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /makes 4 to 15 second clips; 3 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 16 }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /makes 4 to 15 second clips; 16 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', resolution: '540p' }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /makes 480p, 720p, 1080p clips; 540p is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': 'auto' }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /makes 21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive clips/);
  await assert.rejects(tokenhub.run('video', { out: 'x' }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /--prompt is required/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', audio: 'line.wav' }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /takes no recording for lips to follow/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Vega RTC refuses frames with references, recordings without visual, media addresses that are not public and over caps', async () => {
  answeredRtc();
  await runV('wand-vega-video-1.0-rtc', { prompt: 'p', 'first-frame': 'assets/image/a.png' }, { link: relay });
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'https://cdn.example/a.png', 'input-reference': 'https://cdn.example/b.png' }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    /takes frames or references, not both/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', voice: 'https://cdn.example/v.mp3' }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    /needs a reference picture or clip alongside the recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    /reads pictures, clips and recordings from .*web addresses/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': Array.from({ length: 10 }, (_, i) => `https://cdn.example/${i}.png`) }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    /takes at most 9 reference pictures; 10 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'https://cdn.example/a.png', video: Array.from({ length: 4 }, (_, i) => `https://cdn.example/${i}.mp4`) }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    /takes at most 3 reference clips; 4 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'https://cdn.example/a.png', voice: Array.from({ length: 4 }, (_, i) => `https://cdn.example/${i}.mp3`) }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    /takes at most 3 reference recordings; 4 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'wand-vega-video-1.0-rtc', inputSize: () => 31 * 1024 * 1024, link: relay })),
    /takes pictures of at most 30 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: Vega RTC errors, failed task.error, polling and resume are told apart', async () => {
  replied(400, { error: { message: "invalid 'duration': 3 (must be 4~15 seconds)", type: 'video_generation_user_error', code: 'InvalidParameter' } });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'wand-vega-video-1.0-rtc' })), (e) => e.rejected && /invalid 'duration'/.test(e.message));
  replied(401, { error: { message: 'AuthFailure.MissingAuthorization', code: 'AuthFailure.MissingAuthorization' } });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'wand-vega-video-1.0-rtc' })), /did not accept your key \(401\)/);
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'rt-bad' }]
    : [200, { task: { id: 'rt-bad', status: 'failed', content: { url: '' }, error: 'video generation failed' }, request_id: 'r-bad' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'wand-vega-video-1.0-rtc' })),
    (e) => e.rejected && /video generation failed \(rt-bad, r-bad\)/.test(e.message));
  let polled = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'rt-wait' }];
    polled += 1;
    return polled < 2 ? [200, { task: { id: 'rt-wait', status: 'running', content: { url: '' } } }]
      : [200, { task: { id: 'rt-wait', status: 'succeeded', content: { url: `${madeBase()}/made.mp4` } }, request_id: 'r2' }];
  };
  const waited = await tokenhub.run('video', { prompt: 'p', out: 'w' }, vctx({ model: 'wand-vega-video-1.0-rtc' }));
  assert.equal(waited.files[0].path, 'assets/video/w.mp4');
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/vega-videos-rtc/tasks/rt-kept'
    ? [200, { task: { id: 'rt-kept', status: 'succeeded', content: { url: `${madeBase()}/made.mp4` } }, request_id: 'r-k' }] : [404, {}];
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'wand-vega-video-1.0-rtc', resume: { task: 'rt-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/vega-video-rtc/tasks/rt-kept'.replace('vega-video-rtc', 'vega-videos-rtc'));
  assert.equal(resumed.receipt.taskId, 'rt-kept');
});

test('video: MiniMax v2.3 and v2.3-fast send flat fields to the V1 endpoints with 768P/1080P and 6/10 s rules', async () => {
  answeredMmV1();
  const text = await runV('minimax-video-v2.3', { prompt: 'a lighthouse' });
  assert.equal(text.calls[0].url.pathname, '/v1/wand/minimax-video/generation');
  assert.deepEqual(text.body, { model: 'minimax-video-v2.3', prompt: 'a lighthouse', duration: 6, resolution: '768P' });
  assert.equal(text.calls[1].url.pathname, '/v1/wand/minimax-video/tasks/mv-1');
  assert.equal(text.result.receipt.taskId, 'mv-1');
  assert.equal(text.result.receipt.requestId, 'req-mv-done');
  assert.equal(text.result.receipt.resolution, '768p');
  const ten = await runV('minimax-video-v2.3', { prompt: 'p', duration: 10 });
  assert.deepEqual([ten.body.duration, ten.body.resolution], [10, '768P']);
  const hd = await runV('minimax-video-v2.3', { prompt: 'p', resolution: '1080p' });
  assert.deepEqual([hd.body.duration, hd.body.resolution], [6, '1080P']);
  const first = await runV('minimax-video-v2.3', { 'first-frame': 'assets/image/a.jpg', 'last-frame': 'assets/image/b.webp', prompt: 'turn' });
  assert.deepEqual(first.body, { model: 'minimax-video-v2.3', prompt: 'turn', first_frame_image: 'data:image/jpeg;base64,AQID',
    last_frame_image: 'data:image/webp;base64,AQID', duration: 6, resolution: '768P' });
  const noPrompt = await runV('minimax-video-v2.3', { 'first-frame': 'assets/image/a.png' });
  assert.equal(noPrompt.body.prompt, undefined);
  const fast = await runV('minimax-video-v2.3-fast', { 'first-frame': 'assets/image/a.png' });
  assert.deepEqual([fast.body.model, fast.body.first_frame_image, fast.body.duration], ['minimax-video-v2.3-fast', 'data:image/png;base64,AQID', 6]);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 5 }, vctx({ model: 'minimax-video-v2.3' })), /makes 6 or 10 second clips; 5 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', duration: 10, resolution: '1080p' }, vctx({ model: 'minimax-video-v2.3' })),
    /--duration: MiniMax-Video-v2.3 at 1080P makes 6 second clips only; 10 is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', resolution: '720p' }, vctx({ model: 'minimax-video-v2.3' })), /makes 768p, 1080p clips; 720p is not one/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'aspect-ratio': '16:9' }, vctx({ model: 'minimax-video-v2.3' })), /takes no aspect ratio/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'input-reference': 'assets/image/a.png' }, vctx({ model: 'minimax-video-v2.3' })), /takes no reference pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', video: 'references/c.mp4' }, vctx({ model: 'minimax-video-v2.3' })), /makes a clip from words or a first frame/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', voice: 'assets/a.wav' }, vctx({ model: 'minimax-video-v2.3' })), /takes no recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', audio: 'line.wav' }, vctx({ model: 'minimax-video-v2.3' })), /takes no recording for lips to follow/);
  await assert.rejects(tokenhub.run('video', { prompt: 'x'.repeat(2001), out: 'x' }, vctx({ model: 'minimax-video-v2.3' })), /takes prompts of at most 2000 characters/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'minimax-video-v2.3-fast' })), /--first-frame: MiniMax-Video-v2.3-fast makes clips from a first frame only/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png' }, vctx({ model: 'minimax-video-v2.3-fast' })),
    /--last-frame: MiniMax-Video-v2.3-fast takes a first frame only/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.gif' }, vctx({ model: 'minimax-video-v2.3' })),
    /takes jpg, jpeg, png or webp pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' },
    vctx({ model: 'minimax-video-v2.3', read: async () => new Uint8Array(20 * 1024 * 1024 + 1) })), /takes pictures of at most 20 MB/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: MiniMax v2.3 errors use base_resp (1008 balance, 2013 refused), Fail reads base_resp.status_msg, polls and resume', async () => {
  replied(400, { base_resp: { status_code: 2013, status_msg: 'bad parameter' }, request_id: 'req-2013' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'minimax-video-v2.3' })), (e) => e.rejected && /bad parameter \(req-2013\)/.test(e.message));
  replied(200, { base_resp: { status_code: 1008, status_msg: 'insufficient balance' }, task_id: '', request_id: 'req-1008' });
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'minimax-video-v2.3' })), (e) => e.code === 'balance');
  reply = (call) => call.method === 'POST' ? [200, { task_id: 'mv-bad', base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'r1' }]
    : [200, { task_id: 'mv-bad', status: 'Fail', base_resp: { status_code: 0, status_msg: 'content review failed' }, request_id: 'r2' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x' }, vctx({ model: 'minimax-video-v2.3' })),
    (e) => e.rejected && /content review failed.*mv-bad.*r2/.test(e.message));
  let polled = 0;
  reply = (call) => {
    if (call.method === 'POST') return [200, { task_id: 'mv-wait', base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'r1' }];
    polled += 1;
    return polled < 2 ? [200, { task_id: 'mv-wait', status: 'Processing', base_resp: { status_code: 0, status_msg: 'success' } }]
      : [200, { task_id: 'mv-wait', status: 'Success', content: { url: `${madeBase()}/made.mp4` }, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'r2' }];
  };
  const waited = await tokenhub.run('video', { prompt: 'p', out: 'w' }, vctx({ model: 'minimax-video-v2.3' }));
  assert.equal(waited.files[0].path, 'assets/video/w.mp4');
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/minimax-video/tasks/mv-kept'
    ? [200, { task_id: 'mv-kept', status: 'Success', content: { url: `${madeBase()}/made.mp4` }, base_resp: { status_code: 0, status_msg: 'success' }, request_id: 'r-k' }] : [404, {}];
  const resumed = await tokenhub.run('video', { prompt: 'p', out: 'r' }, vctx({ model: 'minimax-video-v2.3', resume: { task: 'mv-kept' } }));
  assert.equal(seen[0].url.pathname, '/v1/wand/minimax-video/tasks/mv-kept');
  assert.equal(resumed.receipt.taskId, 'mv-kept');
});
