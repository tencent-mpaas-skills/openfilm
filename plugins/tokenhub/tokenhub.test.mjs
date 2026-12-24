import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import tokenhub, { MODELS, polling, routeOf, videoModelSpec } from './tokenhub.mjs';

const KEY = 'th-test-key-0123456789';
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

test('the WAND-Vega and Hy-Image image models, MiniMax H3, WAND-Vega-Video-1.0-Lite and hy-video-v1.5 for video, MiniMax-Speech-2.8-HD for voice-over, WAND-Dubbing-STS-V1 for voice changing, MiniMax-Music-v3.0 for music, custom-model-ll sound effects and WAND-ASR-V1 for transcripts are offered, with the guides\' shapes and limits', () => {
  assert.deepEqual(Object.keys(MODELS), ['image', 'video', 'tts', 'clone', 'design', 'sts', 'music', 'sfx', 'asr', 'erase', 'dub']);
  assert.deepEqual(MODELS.image.map((m) => [m.id, m.name]), [
    ['wand-vega-image-pro', 'WAND-Vega-Image-1.0-Pro'],
    ['wand-vega-image-1.5-pro', 'WAND-Vega-Image-1.5-Pro'],
    ['wand-vega-image-flash', 'WAND-Vega-Image-1.0-Flash'],
    ['wand-vega-image-lite', 'WAND-Vega-Image-1.0-Lite'],
    ['hy-image-v3', 'Hy-Image-3.0'],
    ['hy-image-v3.5-preview', 'Hy-Image-3.5-preview'],
  ]);
  for (const model of MODELS.image.slice(0, 4)) {
    assert.deepEqual(model.spec, {
      ratios: ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'],
      sizes: ['1k', '2k', '4k'],
      refs: 10,
    });
  }
  assert.deepEqual(MODELS.image[4].spec, {
    ratios: ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'], sizes: ['1k'], refs: 3,
  }, 'Hy-Image-3.0 makes 1K pictures from at most 3 references');
  assert.deepEqual(MODELS.image[5].spec, {
    ratios: ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'], sizes: ['1k', '2k', '4k'], refs: 20,
  }, 'Hy-Image-3.5-preview makes 1K to 4K pictures from at most 20 references');
  assert.deepEqual(MODELS.video.map((m) => [m.id, m.name]), [
    ['minimax-video-h3', 'MiniMax-Video-H3'],
    ['wand-vega-video-1.0-lite', 'WAND-Vega-Video-1.0-Lite'],
    ['hy-video-v1.5', 'hy-video-v1.5'],
  ]);
  assert.deepEqual(MODELS.video[0].spec, {
    ratios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    seconds: [4, 15], refs: 9, frames: true, clip: 3, voice: 3, voiceNeedsVisual: true,
    sizes: ['768p', '2K'], defaultResolution: '768p',
  });
  assert.deepEqual(MODELS.video[1].spec, {
    ratios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    seconds: [4, 15], refs: 0, frames: false, sizes: ['768p', '1080p', '2K', '4K'], defaultResolution: '768p',
  }, 'with the person\'s own key WAND takes words alone: its files go only as web addresses');
  assert.deepEqual(MODELS.video[2].spec, {
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], only: [5], refs: 0, frames: 'first', sizes: ['720p'], defaultResolution: '720p',
  });
  assert.deepEqual(videoModelSpec('wand-vega-video-1.0-lite', true), {
    ratios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    seconds: [4, 15], refs: 9, frames: true, clip: 3, voice: 3, voiceNeedsVisual: true,
    sizes: ['768p', '1080p', '2K', '4K'], defaultResolution: '768p',
  }, 'where the run can link files WAND takes frames, reference pictures, clips and recordings');
  assert.deepEqual(videoModelSpec('hy-video-v1.5', true), videoModelSpec('hy-video-v1.5'));
  assert.deepEqual(videoModelSpec('minimax-video-h3', true), MODELS.video[0].spec);
  assert.equal(videoModelSpec('unknown-model'), undefined);
  assert.deepEqual(MODELS.music.map((m) => [m.id, m.name]), [['minimax-music-v3.0', 'MiniMax-Music-v3.0']]);
  assert.equal(MODELS.music[0].spec, undefined);
  assert.deepEqual(MODELS.sfx.map((m) => [m.id, m.name]), [['custom-model-ll-se-v2', 'Custom-Model-LL-SE-v2'], ['custom-model-ll-se-v3', 'Custom-Model-LL-SE-v3']]);
  assert.equal(MODELS.sfx[0].spec, undefined);
  assert.equal(MODELS.sfx[1].spec, undefined);
  assert.deepEqual(MODELS.tts.map((m) => [m.id, m.name]), [['minimax-speech-2.8-hd', 'MiniMax-Speech-2.8-HD']]);
  assert.equal(MODELS.tts[0].spec, undefined);
  assert.deepEqual(MODELS.clone.map((m) => [m.id, m.name]), [['minimax-speech-2.8-hd', 'MiniMax-Speech-2.8-HD']], 'the speech model a clone speaks its preview and later lines with');
  assert.equal(MODELS.clone[0].spec, undefined);
  assert.deepEqual(MODELS.design.map((m) => [m.id, m.name]), [['minimax-voice-design', 'MiniMax-Voice-Design']], 'the design-only model: it designs a voice from words, it does not speak a line');
  assert.equal(MODELS.design[0].spec, undefined);
  assert.deepEqual(MODELS.sts.map((m) => [m.id, m.name]), [['wand-dubbing-sts-v1', 'WAND-Dubbing-STS-V1']]);
  assert.equal(MODELS.sts[0].spec, undefined);
  assert.deepEqual(MODELS.asr.map((m) => [m.id, m.name]), [['wand-asr-v1', 'WAND-ASR-V1']]);
  assert.equal(MODELS.asr[0].spec, undefined);
  assert.deepEqual(MODELS.erase.map((m) => [m.id, m.name]), [
    ['wand-video-erase-1.0-lite', 'WAND-EraseVibe+ 1.0-Lite'], ['wand-video-erase-1.0-premium', 'WAND-EraseVibe+ 1.0-Premium'],
  ], 'lite first: the guide\'s default, quicker and cheaper');
  assert.deepEqual(MODELS.dub.map((m) => [m.id, m.name]), [['wand-video-dubbing', 'WAND-Video-Dubbing']]);
  assert.equal(MODELS.dub[0].spec, undefined);
  assert.deepEqual(tokenhub.verbs, ['voice', 'image', 'video', 'tts', 'sts', 'clone', 'design', 'music', 'sfx', 'asr', 'erase', 'dub']);
  assert.equal(tokenhub.speechFormat, 'mp3');
  assert.equal(tokenhub.clones, true);
  assert.equal(tokenhub.stsVoices, true);
  assert.equal(tokenhub.modelSpec('video', 'wand-vega-video-1.0-lite').refs, 9);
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
  assert.deepEqual(routeOf('minimax-video-h3'), {
    path: '/v1/wand/minimax-video-v2/generation', query: '/v1/wand/minimax-video-v2/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('wand-vega-video-1.0-lite'), {
    path: '/v1/wand/vega-videos/tasks', query: '/v1/wand/vega-videos/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('hy-video-v1.5'), {
    path: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('minimax-music-v3.0'), {
    path: '/v1/wand/minimax-music/generation', query: '', kind: 'music',
  });
  for (const model of MODELS.sfx) {
    assert.deepEqual(routeOf(model.id), { path: '/v1/wand/ll-music/generation', query: '', kind: 'sfx' });
  }
  assert.deepEqual(routeOf('minimax-speech-2.8-hd'), {
    path: '/v1/wand/minimax-tts/sync_tts', query: '', kind: 'tts',
  });
  assert.deepEqual(routeOf('minimax-voice-design'), {
    path: '/v1/wand/minimax-tts/sync_design', query: '', kind: 'design',
  });
  assert.deepEqual(routeOf('wand-dubbing-sts-v1'), {
    path: '/v1/wand/dubbing/async_generation', query: '/v1/wand/dubbing/tasks/', kind: 'sts',
  });
  assert.deepEqual(routeOf('wand-asr-v1'), {
    path: '/v1/wand/asrproxy/sync_transcribe', query: '', kind: 'asr',
  });
  for (const model of MODELS.erase) {
    assert.deepEqual(routeOf(model.id), { path: '/v1/wand/tool/video-erase', query: '/v1/wand/tool/video-erase/tasks/', kind: 'erase' });
  }
  assert.deepEqual(routeOf('wand-video-dubbing'), { path: '/v1/wand/tool/dubbing', query: '/v1/wand/tool/dubbing/tasks/', kind: 'dub' });
  assert.throws(() => routeOf('unknown-model'), /has no model/);
  assert.throws(() => routeOf('minimax-music-v2.6'), /has no model/);
  assert.throws(() => routeOf('mureka-music-v9'), /has no model/);
  assert.throws(() => routeOf('custom-model-ll-mg-v2'), /has no model/);
  assert.throws(() => routeOf('custom-model-ll-se-v1'), /has no model/);
  assert.throws(() => routeOf('minimax-speech-2.8-turbo'), /has no model/);
  assert.throws(() => routeOf('tenlai-tts-v1.0'), /has no model/);
  assert.throws(() => routeOf('wand-dubbing-clone'), /has no model/);
  assert.throws(() => routeOf('hy-asr-3.0-preview'), /has no model/);
  assert.throws(() => routeOf('tenlai-asr-v1.0'), /has no model/);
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

test('at most ten reference pictures are sent, and the rest are noted', async () => {
  answeredJob();
  const refs = Array.from({ length: 11 }, (_, i) => `assets/image/${i}.png`);
  const said = [];
  const body = await bodyFor({ prompt: 'a', out: 'many', ref: refs }, 'wand-vega-image-pro', { say: (line) => said.push(line) });
  assert.equal(body.input[0].content.length, 10);
  assert.ok(said.some((line) => /takes 10 reference pictures: 1 were left out/.test(line)));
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

test('a prompt longer than 8192 characters is refused before any request is sent', async () => {
  answeredJob();
  seen.length = 0;
  await assert.rejects(tokenhub.run('image', { prompt: 'x'.repeat(8193), out: 'long' }, ctx({ model: 'wand-vega-image-pro' })),
    /takes prompts of at most 8192 characters; this one has 8193/);
  assert.equal(seen.length, 0, 'nothing was submitted');
  await tokenhub.run('image', { prompt: 'x'.repeat(8192), out: 'ok' }, ctx({ model: 'wand-vega-image-pro' }));
  assert.equal(seen[0].body.prompt.length, 8192);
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
  const truncated = await tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'hy-image-v3' }));
  assert.equal(seen[0].body.images.length, 3);
  assert.deepEqual(truncated.receipt.notes, ['hy-image-v3 takes 3 reference pictures: 1 were left out.']);
  seen.length = 0;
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
  const truncated = await tokenhub.run('image', { prompt: 'a', out: 'many', ref: many }, ctx({ model: 'hy-image-v3.5-preview' }));
  assert.equal(seen[0].body.messages[0].content.length, 21, 'the text and 20 references');
  assert.deepEqual(truncated.receipt.notes, ['hy-image-v3.5-preview takes 20 reference pictures: 1 were left out.']);
  seen.length = 0;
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

test('video: text-to-video defaults to 16:9 at 768P; lengths outside 4 to 15 s are clamped and noted', async () => {
  answeredVideo();
  assert.deepEqual(JSON.parse(await videoBody({ prompt: 'a', out: 'a' })),
    { model: 'minimax-video-h3', content: [{ type: 'text', text: 'a' }], resolution: '768P', duration: 5, ratio: '16:9' });
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'b', duration: 2 })).duration, 4);
  const long = JSON.parse(await videoBody({ prompt: 'a', out: 'c', duration: 30, 'aspect-ratio': 'adaptive' }));
  assert.equal(long.duration, 15);
  assert.equal(long.ratio, '16:9', 'adaptive is 16:9 from text alone');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'd', duration: 2, 'aspect-ratio': 'adaptive' }, vctx());
  assert.ok(result.receipt.notes.some((n) => /4 to 15 second clips: 4 s/.test(n)));
  assert.ok(result.receipt.notes.some((n) => /16:9 from text alone/.test(n)));
});

test('video: --resolution maps to 768P or 2K (1080p and 4K included), and unsupported shapes snap to the nearest', async () => {
  answeredVideo();
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'a', resolution: '1080p' })).resolution, '768P');
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'b', resolution: '4K' })).resolution, '2K');
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'c', resolution: '720p' })).resolution, '768P');
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'd', 'aspect-ratio': '3:2' })).ratio, '4:3');
  assert.equal(JSON.parse(await videoBody({ prompt: 'a', out: 'e', 'aspect-ratio': '9:21' })).ratio, '9:16');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'f', resolution: '4K', 'aspect-ratio': '2:3' }, vctx());
  assert.equal(result.receipt.resolution, '2K');
  assert.ok(result.receipt.notes.some((n) => /768p, 2K: 2K/.test(n)));
  assert.ok(result.receipt.notes.some((n) => /clips: 3:4/.test(n)));
});

test('video: --first-frame and --last-frame go as image_url elements with first_frame / last_frame roles and no ratio', async () => {
  answeredVideo();
  const body = JSON.parse(await videoBody({ prompt: 'between', out: 'f', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.jpg', duration: 8, 'aspect-ratio': '16:9' }));
  assert.deepEqual(body, { model: 'minimax-video-h3', content: [
    { type: 'text', text: 'between' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AQID' }, role: 'last_frame' },
  ], resolution: '768P', duration: 8 });
  const result = await tokenhub.run('video', { prompt: 'between', out: 'g', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' }, vctx());
  assert.ok(result.receipt.notes.some((n) => /keeps the shape of the first frame: it was left out/.test(n)));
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

test('video: with a clip or a recording a first frame becomes a reference picture, and --last-frame is left out', async () => {
  answeredVideo();
  const body = JSON.parse(await videoBody({ prompt: 'p', out: 'mix', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.png', video: 'references/c.mp4' }));
  assert.deepEqual(body.content.map((c) => [c.type, c.role ?? null]),
    [['text', null], ['image_url', 'reference_image'], ['video_url', 'reference_video']]);
  const result = await tokenhub.run('video', { prompt: 'p', out: 'mix2', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.png', video: 'references/c.mp4' }, vctx());
  assert.match(result.receipt.notes.join(' '), /--first-frame: with a reference clip it was given as a reference picture, and --last-frame was left out/);
});

test('video: reference caps: 9 pictures kept, 3 clips and 3 recordings at most, 12 in all; a recording needs a picture or clip; --audio is refused', async () => {
  answeredVideo();
  const refs = Array.from({ length: 11 }, (_, i) => `assets/image/${i}.png`);
  const result = await tokenhub.run('video', { prompt: 'a', out: 'capped', 'input-reference': refs }, vctx());
  assert.equal(result.index[0].from.refs.length, 9);
  assert.ok(result.receipt.notes.some((n) => /takes 9 reference pictures: 2 were left out/.test(n)));
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: ['1.mp4', '2.mp4', '3.mp4', '4.mp4'] }, vctx()), /accepts up to 3 clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: ['1.wav', '2.wav', '3.wav', '4.wav'] }, vctx()), /accepts up to 3 recordings/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': ['assets/image/0.png', 'assets/image/1.png', 'assets/image/2.png', 'assets/image/3.png', 'assets/image/4.png', 'assets/image/5.png', 'assets/image/6.png', 'assets/image/7.png', 'assets/image/8.png'],
    video: ['1.mp4', '2.mp4', '3.mp4'], voice: '1.wav' }, vctx()), /at most 12 reference items in all \(9 pictures, 3 clips, 3 recordings\): 13 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: 'v.wav' }, vctx()), /needs a reference picture or clip alongside the recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', audio: 'line.wav' }, vctx()), /takes no recording for lips to follow/);
  assert.equal(seen.length, 0, 'nothing was submitted');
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

test('video: WAND-Vega-Video-1.0-Lite defaults to 768P, 5 s and adaptive ratio (left out); lengths 4 to 15 s clamp with notes', async () => {
  answeredWandVideo();
  assert.deepEqual(await wandBody({ prompt: 'a', out: 'a' }),
    { model: 'wand-vega-video-1.0-lite', content: [{ type: 'text', text: 'a' }], resolution: '768P', duration: 5 });
  assert.equal((await wandBody({ prompt: 'a', out: 'b', duration: 2 })).duration, 4);
  assert.equal((await wandBody({ prompt: 'a', out: 'c', duration: 30 })).duration, 15);
  assert.equal((await wandBody({ prompt: 'a', out: 'd', 'aspect-ratio': 'adaptive' })).ratio, undefined, 'adaptive is the guide default: left out');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'e', duration: 2, 'aspect-ratio': 'adaptive' }, wctx());
  assert.deepEqual(result.receipt.notes, ['WAND-Vega-Video-1.0-Lite makes 4 to 15 second clips: 4 s']);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { out: 'x' }, wctx()), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Video-1.0-Lite resolutions and shapes snap to the nearest with a note', async () => {
  answeredWandVideo();
  assert.equal((await wandBody({ prompt: 'a', out: 'a', resolution: '768p' })).resolution, '768P');
  assert.equal((await wandBody({ prompt: 'a', out: 'b', resolution: '1080p' })).resolution, '1080P');
  assert.equal((await wandBody({ prompt: 'a', out: 'c', resolution: '4K' })).resolution, '4K');
  assert.equal((await wandBody({ prompt: 'a', out: 'd', resolution: '720p' })).resolution, '768P');
  assert.equal((await wandBody({ prompt: 'a', out: 'e', 'aspect-ratio': '3:2' })).ratio, '4:3');
  assert.equal((await wandBody({ prompt: 'a', out: 'f', 'aspect-ratio': '9:21' })).ratio, '9:16');
  assert.equal((await wandBody({ prompt: 'a', out: 'g', 'aspect-ratio': '2:3' })).ratio, '3:4');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'h', resolution: '720p', 'aspect-ratio': '3:2' }, wctx());
  assert.equal(result.receipt.resolution, '768p');
  assert.equal(result.index[0].from.resolution, '768p');
  assert.deepEqual(result.receipt.notes, [
    'WAND-Vega-Video-1.0-Lite makes 768p, 1080p, 2K, 4K: 768p',
    'WAND-Vega-Video-1.0-Lite makes 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 clips: 4:3',
  ]);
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

test('video: WAND-Vega-Video-1.0-Lite caps: 9 reference pictures kept, 3 clips and 3 recordings at most, 12 items in all; a recording needs a picture or clip; --audio is refused', async () => {
  answeredWandVideo();
  const refs = Array.from({ length: 11 }, (_, i) => `assets/image/${i}.png`);
  const result = await tokenhub.run('video', { prompt: 'a', out: 'capped', 'input-reference': refs }, wctx({ link: relay }));
  assert.equal(result.index[0].from.refs.length, 9);
  assert.ok(result.receipt.notes.some((n) => /takes 9 reference pictures: 2 were left out/.test(n)));
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: ['1.mp4', '2.mp4', '3.mp4', '4.mp4'] }, wctx({ link: relay })),
    /--video: WAND-Vega-Video-1\.0-Lite accepts up to 3 reference clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: ['1.wav', '2.wav', '3.wav', '4.wav'] }, wctx({ link: relay })),
    /--voice: WAND-Vega-Video-1\.0-Lite accepts up to 3 reference recordings/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': Array.from({ length: 9 }, (_, i) => `assets/image/${i}.png`),
    video: ['1.mp4', '2.mp4', '3.mp4'], voice: '1.wav' }, wctx({ link: relay })),
  /WAND-Vega-Video-1\.0-Lite takes at most 12 reference items in all \(9 pictures, 3 clips, 3 recordings\): 13 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: 'v.wav' }, wctx({ link: relay })),
    /--voice: WAND-Vega-Video-1\.0-Lite needs a reference picture or clip alongside the recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', audio: 'line.wav' }, wctx({ link: relay })),
    /--audio: WAND-Vega-Video-1\.0-Lite takes no recording for lips to follow/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'last-frame': 'assets/image/b.png' }, wctx({ link: relay })),
    /--last-frame needs --first-frame/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Video-1.0-Lite with a clip or recording turns a first frame into a reference picture and leaves a last frame out', async () => {
  answeredWandVideo();
  const body = await wandBody({ prompt: 'p', out: 'mix', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    video: 'references/c.mp4' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(body.content.map((/** @type {any} */ c) => [c.type, c.role ?? null]),
    [['text', null], ['image_url', 'reference_image'], ['video_url', 'reference_video']]);
  const result = await tokenhub.run('video', { prompt: 'p', out: 'mix2', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.png', video: 'references/c.mp4' }, wctx({ link: relay }));
  assert.match(result.receipt.notes.join(' '), /--first-frame: with a reference clip it was given as a reference picture, and --last-frame was left out/);
  const framed = await wandBody({ prompt: 'p', out: 'framed', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    'input-reference': 'assets/image/c.png' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(framed.content.map((/** @type {any} */ c) => [c.type, c.role ?? null]),
    [['text', null], ['image_url', 'first_frame'], ['image_url', 'last_frame']], 'the frames are used, the reference picture left out');
  const framedRun = await tokenhub.run('video', { prompt: 'p', out: 'framed2', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    'input-reference': 'assets/image/c.png' }, wctx({ link: relay }));
  assert.match(framedRun.receipt.notes.join(' '), /reference pictures go with a clip made from the prompt: the frames were used/);
  const voiced = await tokenhub.run('video', { prompt: 'p', out: 'voiced', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    voice: 'assets/audio/line.mp3' }, wctx({ link: relay }));
  assert.match(voiced.receipt.notes.join(' '), /--first-frame: with --voice it was given as a reference picture, and --last-frame was left out/);
  assert.equal(voiced.index[0].from.voice, 'assets/audio/line.mp3');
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

test('video: hy-video-v1.5 fixed 5 s and 720p are noted when asked otherwise; shapes snap to the nearest; prompt is required without a picture', async () => {
  answeredHyVideo();
  const body = await wandBody({ prompt: 'a', out: 'a', duration: 10, resolution: '1080p', 'aspect-ratio': '21:9' }, 'hy-video-v1.5');
  assert.deepEqual(body, { model: 'hy-video-v1.5', prompt: 'a', duration: 5, resolution: '720p', aspect_ratio: '16:9' });
  assert.equal((await wandBody({ prompt: 'a', out: 'b', 'aspect-ratio': 'adaptive' }, 'hy-video-v1.5')).aspect_ratio, undefined,
    'adaptive is left to the model');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'c', duration: 10, resolution: '1080p', 'aspect-ratio': '21:9' },
    wctx({ model: 'hy-video-v1.5' }));
  assert.deepEqual(result.receipt.notes, [
    'hy-video-v1.5 makes 5 second clips: 5 s',
    'hy-video-v1.5 makes 720p only: 720p',
    'hy-video-v1.5 makes 16:9, 9:16, 1:1, 4:3, 3:4 clips: 16:9',
  ]);
  seen.length = 0;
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
  const result = await tokenhub.run('video', { prompt: 'turn her head', out: 'turn', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' },
    wctx({ model: 'hy-video-v1.5' }));
  assert.equal(seen[0].body.aspect_ratio, undefined, 'image-to-video keeps the picture\'s shape');
  assert.equal(seen[0].body.image_url, undefined);
  assert.match(result.receipt.notes.join(' '), /--aspect-ratio: hy-video-v1\.5 keeps the shape of the first frame: it was left out/);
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

test('asr: MP3 and Ogg speech name their coding, other bytes are left to auto, and wand-asr-v1 is the only model', async () => {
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
  assert.equal(seen.at(-1).body.model, 'wand-asr-v1', 'another ASR model is not adapted');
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
