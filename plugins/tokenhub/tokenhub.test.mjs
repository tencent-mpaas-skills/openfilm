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
test('only the four WAND-Vega image models and Hy-Image-3.0 / Hy-Image-3.5-preview, WAND-Vega-Video-1.0-Lite and hy-video-v1.5 for video, WAND-Dubbing-STS-V1 for voice changing and WAND-ASR-V1 for transcripts are offered, with the guides\' shapes and limits', () => {
  assert.deepEqual(Object.keys(MODELS), ['image', 'video', 'sts', 'asr']);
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
    ['wand-vega-video-1.0-lite', 'WAND-Vega-Video-1.0-Lite'],
    ['hy-video-v1.5', 'hy-video-v1.5'],
  ]);
  assert.deepEqual(MODELS.video[0].spec, {
    ratios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    seconds: [4, 15], refs: 0, frames: false, sizes: ['768p', '1080p', '2K', '4K'], defaultResolution: '768p',
  }, 'with the person\'s own key WAND takes words alone: its files go only as web addresses');
  assert.deepEqual(MODELS.video[1].spec, {
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], only: [5], refs: 0, frames: 'first', sizes: ['720p'], defaultResolution: '720p',
  });
  assert.deepEqual(videoModelSpec('wand-vega-video-1.0-lite', true), {
    ratios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    seconds: [4, 15], refs: 9, frames: true, clip: 3, voice: 3, voiceNeedsVisual: true,
    sizes: ['768p', '1080p', '2K', '4K'], defaultResolution: '768p',
  }, 'where the run can link files WAND takes frames, reference pictures, clips and recordings');
  assert.deepEqual(videoModelSpec('hy-video-v1.5', true), videoModelSpec('hy-video-v1.5'));
  assert.equal(videoModelSpec('unknown-model'), undefined);
  assert.deepEqual(MODELS.sts.map((m) => [m.id, m.name]), [['wand-dubbing-sts-v1', 'WAND-Dubbing-STS-V1']]);
  assert.equal(MODELS.sts[0].spec, undefined);
  assert.deepEqual(MODELS.asr.map((m) => [m.id, m.name]), [['wand-asr-v1', 'WAND-ASR-V1']]);
  assert.equal(MODELS.asr[0].spec, undefined);
  assert.deepEqual(tokenhub.verbs, ['voice', 'image', 'video', 'sts', 'asr']);
  assert.equal(tokenhub.speechFormat, 'mp3');
  assert.equal(tokenhub.stsVoices, true);
  assert.equal(tokenhub.modelSpec('video', 'wand-vega-video-1.0-lite').refs, 9);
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
  assert.deepEqual(routeOf('wand-vega-video-1.0-lite'), {
    path: '/v1/wand/vega-videos/tasks', query: '/v1/wand/vega-videos/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('hy-video-v1.5'), {
    path: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/', kind: 'video',
  });
  assert.deepEqual(routeOf('wand-dubbing-sts-v1'), {
    path: '/v1/wand/dubbing/async_generation', query: '/v1/wand/dubbing/tasks/', kind: 'sts',
  });
  assert.deepEqual(routeOf('wand-asr-v1'), {
    path: '/v1/wand/asrproxy/sync_transcribe', query: '', kind: 'asr',
  });
  assert.throws(() => routeOf('unknown-model'), /has no model/);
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
/** A video run's context; `link` gives project files web addresses as OpenFilm's service does. */
const vctx = (extra = {}) => ({ key: KEY, root: '', model: 'wand-vega-video-1.0-lite', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });
/** The POST body of one video run. */
const videoBody = async (args, model = 'wand-vega-video-1.0-lite', extra = {}) => {
  seen.length = 0;
  await tokenhub.run('video', { out: 'clip', prompt: 'p', ...args }, vctx({ model, ...extra }));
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
    vctx({ checkpoint: async (job) => checkpoints.push(job) }));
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
  assert.deepEqual(await videoBody({ prompt: 'a', out: 'a' }),
    { model: 'wand-vega-video-1.0-lite', content: [{ type: 'text', text: 'a' }], resolution: '768P', duration: 5 });
  assert.equal((await videoBody({ prompt: 'a', out: 'b', duration: 2 })).duration, 4);
  assert.equal((await videoBody({ prompt: 'a', out: 'c', duration: 30 })).duration, 15);
  assert.equal((await videoBody({ prompt: 'a', out: 'd', 'aspect-ratio': 'adaptive' })).ratio, undefined, 'adaptive is the guide default: left out');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'e', duration: 2, 'aspect-ratio': 'adaptive' }, vctx());
  assert.deepEqual(result.receipt.notes, ['WAND-Vega-Video-1.0-Lite makes 4 to 15 second clips: 4 s']);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { out: 'x' }, vctx()), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Video-1.0-Lite resolutions and shapes snap to the nearest with a note', async () => {
  answeredWandVideo();
  assert.equal((await videoBody({ prompt: 'a', out: 'a', resolution: '768p' })).resolution, '768P');
  assert.equal((await videoBody({ prompt: 'a', out: 'b', resolution: '1080p' })).resolution, '1080P');
  assert.equal((await videoBody({ prompt: 'a', out: 'c', resolution: '4K' })).resolution, '4K');
  assert.equal((await videoBody({ prompt: 'a', out: 'd', resolution: '720p' })).resolution, '768P');
  assert.equal((await videoBody({ prompt: 'a', out: 'e', 'aspect-ratio': '3:2' })).ratio, '4:3');
  assert.equal((await videoBody({ prompt: 'a', out: 'f', 'aspect-ratio': '9:21' })).ratio, '9:16');
  assert.equal((await videoBody({ prompt: 'a', out: 'g', 'aspect-ratio': '2:3' })).ratio, '3:4');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'h', resolution: '720p', 'aspect-ratio': '3:2' }, vctx());
  assert.equal(result.receipt.resolution, '768p');
  assert.equal(result.index[0].from.resolution, '768p');
  assert.deepEqual(result.receipt.notes, [
    'WAND-Vega-Video-1.0-Lite makes 768p, 1080p, 2K, 4K: 768p',
    'WAND-Vega-Video-1.0-Lite makes 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 clips: 4:3',
  ]);
});

test('video: WAND-Vega-Video-1.0-Lite frames and references go in content[] with their roles, through web addresses only', async () => {
  answeredWandVideo();
  const body = await videoBody({ prompt: 'between', out: 'f', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.jpg',
    duration: 8, 'aspect-ratio': '16:9' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(body, { model: 'wand-vega-video-1.0-lite', content: [
    { type: 'text', text: 'between' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/a.png' }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/b.jpg' }, role: 'last_frame' },
  ], resolution: '768P', duration: 8, ratio: '16:9' }, 'the guide takes an explicit ratio beside a frame');
  assert.deepEqual(await videoBody({ prompt: 'p', out: 'r', 'input-reference': ['assets/image/a.png', 'assets/image/b.png'],
    video: 'references/c.mp4', voice: 'assets/audio/line.mp3', duration: 10, 'aspect-ratio': '21:9' },
  'wand-vega-video-1.0-lite', { link: relay }), { model: 'wand-vega-video-1.0-lite', content: [
    { type: 'text', text: 'p' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/a.png' }, role: 'reference_image' },
    { type: 'image_url', image_url: { url: 'https://relay.example/assets/image/b.png' }, role: 'reference_image' },
    { type: 'video_url', video_url: { url: 'https://relay.example/references/c.mp4' }, role: 'reference_video' },
    { type: 'audio_url', audio_url: { url: 'https://relay.example/assets/audio/line.mp3' }, role: 'reference_audio' },
  ], resolution: '768P', duration: 10, ratio: '21:9' });
  assert.equal((await videoBody({ prompt: 'p', out: 'r2', 'input-reference': ['assets/image/a.png'], 'aspect-ratio': 'adaptive' },
    'wand-vega-video-1.0-lite', { link: relay })).ratio, undefined, 'adaptive is the guide default for references: left out');
  const recorded = await tokenhub.run('video', { prompt: 'p', out: 'recorded', video: 'references/c.mp4', voice: 'assets/audio/line.mp3' },
    vctx({ link: relay }));
  assert.equal(recorded.index[0].from.clip, 'references/c.mp4');
  assert.equal(recorded.index[0].from.voice, 'assets/audio/line.mp3');
  seen.length = 0;
  for (const args of [
    { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' },
    { prompt: 'p', out: 'x', video: 'references/c.mp4', 'voice': 'v.wav' },
  ]) {
    await assert.rejects(tokenhub.run('video', args, vctx()), /reads pictures, clips and recordings from web addresses \(Base64 inline is not supported yet\).*with your own TokenHub key it cannot reach/);
  }
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'x', 'first-frame': 'assets/image/a.png' },
    vctx({ link: async () => 'file:///a.png' })), /needs a public http or https web address/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Video-1.0-Lite caps: 9 reference pictures kept, 3 clips and 3 recordings at most, 12 items in all; a recording needs a picture or clip; --audio is refused', async () => {
  answeredWandVideo();
  const refs = Array.from({ length: 11 }, (_, i) => `assets/image/${i}.png`);
  const result = await tokenhub.run('video', { prompt: 'a', out: 'capped', 'input-reference': refs }, vctx({ link: relay }));
  assert.equal(result.index[0].from.refs.length, 9);
  assert.ok(result.receipt.notes.some((n) => /takes 9 reference pictures: 2 were left out/.test(n)));
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', video: ['1.mp4', '2.mp4', '3.mp4', '4.mp4'] }, vctx({ link: relay })),
    /--video: WAND-Vega-Video-1\.0-Lite accepts up to 3 reference clips/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: ['1.wav', '2.wav', '3.wav', '4.wav'] }, vctx({ link: relay })),
    /--voice: WAND-Vega-Video-1\.0-Lite accepts up to 3 reference recordings/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'input-reference': Array.from({ length: 9 }, (_, i) => `assets/image/${i}.png`),
    video: ['1.mp4', '2.mp4', '3.mp4'], voice: '1.wav' }, vctx({ link: relay })),
  /WAND-Vega-Video-1\.0-Lite takes at most 12 reference items in all \(9 pictures, 3 clips, 3 recordings\): 13 were given/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', voice: 'v.wav' }, vctx({ link: relay })),
    /--voice: WAND-Vega-Video-1\.0-Lite needs a reference picture or clip alongside the recording/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', audio: 'line.wav' }, vctx({ link: relay })),
    /--audio: WAND-Vega-Video-1\.0-Lite takes no recording for lips to follow/);
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'x', 'last-frame': 'assets/image/b.png' }, vctx({ link: relay })),
    /--last-frame needs --first-frame/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: WAND-Vega-Video-1.0-Lite with a clip or recording turns a first frame into a reference picture and leaves a last frame out', async () => {
  answeredWandVideo();
  const body = await videoBody({ prompt: 'p', out: 'mix', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    video: 'references/c.mp4' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(body.content.map((/** @type {any} */ c) => [c.type, c.role ?? null]),
    [['text', null], ['image_url', 'reference_image'], ['video_url', 'reference_video']]);
  const result = await tokenhub.run('video', { prompt: 'p', out: 'mix2', 'first-frame': 'assets/image/a.png',
    'last-frame': 'assets/image/b.png', video: 'references/c.mp4' }, vctx({ link: relay }));
  assert.match(result.receipt.notes.join(' '), /--first-frame: with a reference clip it was given as a reference picture, and --last-frame was left out/);
  const framed = await videoBody({ prompt: 'p', out: 'framed', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    'input-reference': 'assets/image/c.png' }, 'wand-vega-video-1.0-lite', { link: relay });
  assert.deepEqual(framed.content.map((/** @type {any} */ c) => [c.type, c.role ?? null]),
    [['text', null], ['image_url', 'first_frame'], ['image_url', 'last_frame']], 'the frames are used, the reference picture left out');
  const framedRun = await tokenhub.run('video', { prompt: 'p', out: 'framed2', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    'input-reference': 'assets/image/c.png' }, vctx({ link: relay }));
  assert.match(framedRun.receipt.notes.join(' '), /reference pictures go with a clip made from the prompt: the frames were used/);
  const voiced = await tokenhub.run('video', { prompt: 'p', out: 'voiced', 'first-frame': 'assets/image/a.png', 'last-frame': 'assets/image/b.png',
    voice: 'assets/audio/line.mp3' }, vctx({ link: relay }));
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
  const waited = await tokenhub.run('video', { prompt: 'a lighthouse', out: 'wait' }, vctx());
  assert.equal(seen.filter((c) => c.url.pathname === '/v1/wand/vega-videos/tasks/wand-wait').length, 3,
    'queued, running and succeeded were each asked at the task address');
  assert.equal(waited.files[0].path, 'assets/video/wait.mp4');

  seen.length = 0;
  reply = (call) => call.method === 'POST'
    ? [201, { id: 'wand-bad', model: 'wand-vega-video-1.0-lite', status: 'queued' }]
    : [200, { id: 'wand-bad', status: 'failed', error: { code: 'TaskTimeout', message: 'task timed out' }, request_id: 'req-bad' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'bad' }, vctx()), (error) => {
    assert.equal(error.message, 'TokenHub could not make it: task timed out (wand-bad, req-bad).');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.filter((c) => c.method === 'GET').length, 1, 'polled once, then stopped');

  seen.length = 0;
  reply = () => [200, { request_id: 'req-nope', error: { code: 'invalid_request_error', message: 'ratio is required' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'nope' }, vctx()), (error) => {
    assert.equal(error.message, 'TokenHub did not take the request: ratio is required (req-nope).');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.length, 1, 'no task was polled');

  reply = () => [400, { error: { code: 'invalid_request_error', message: 'bad parameter' }, request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'http' }, vctx()),
    /TokenHub could not make it: bad parameter \(req-400\)\./);
  reply = () => [429, { error: { code: '1101', message: 'Account in arrears (postpaid)' }, request_id: 'req-429' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'broke' }, vctx()), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'key' }, vctx()), /did not accept your key \(401\)/);

  reply = (call) => call.method === 'POST'
    ? [201, { id: 'wand-empty', model: 'wand-vega-video-1.0-lite', status: 'queued' }]
    : [200, { id: 'wand-empty', status: 'succeeded', content: {} }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'none' }, vctx()), /answered without the video/);

  answeredWandVideo();
  seen.length = 0;
  const handed = await tokenhub.run('video', { prompt: 'a', out: 'hand', duration: 6 }, vctx({ handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/video/hand.mp4', url: `${base}/made.mp4`, type: 'video/mp4' }]);
  assert.equal(seen.length, 2, 'the clip was not downloaded');
  assert.equal(handed.receipt.dur, 6, 'without the file the length asked is all that is known');
});

test('video: a job kept with the run is waited for on resume instead of submitted again', async () => {
  const base = process.env.OPENFILM_TOKENHUB_URL;
  seen.length = 0;
  reply = (call) => call.url.pathname === '/v1/wand/vega-videos/tasks/kept-1'
    ? [200, { id: 'kept-1', status: 'succeeded', content: { video_url: `${base}/made.mp4` } }] : [404, {}];
  const result = await tokenhub.run('video', { prompt: 'a', out: 'kept' }, vctx({ resume: { task: 'kept-1' } }));
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), ['GET /v1/wand/vega-videos/tasks/kept-1', 'GET /made.mp4'],
    'no submission was made');
  assert.equal(result.receipt.taskId, 'kept-1');
});

test('video: hy-video-v1.5 text-to-video sends model, prompt, aspect_ratio, fixed 5 s and 720p, waits and lands', async () => {
  answeredHyVideo();
  seen.length = 0;
  const result = await tokenhub.run('video', { out: 'clip', prompt: 'a puppy runs', duration: 5, resolution: '720p', 'aspect-ratio': '1:1' },
    vctx({ model: 'hy-video-v1.5' }));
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
  const body = await videoBody({ prompt: 'a', out: 'a', duration: 10, resolution: '1080p', 'aspect-ratio': '21:9' }, 'hy-video-v1.5');
  assert.deepEqual(body, { model: 'hy-video-v1.5', prompt: 'a', duration: 5, resolution: '720p', aspect_ratio: '16:9' });
  assert.equal((await videoBody({ prompt: 'a', out: 'b', 'aspect-ratio': 'adaptive' }, 'hy-video-v1.5')).aspect_ratio, undefined,
    'adaptive is left to the model');
  const result = await tokenhub.run('video', { prompt: 'a', out: 'c', duration: 10, resolution: '1080p', 'aspect-ratio': '21:9' },
    vctx({ model: 'hy-video-v1.5' }));
  assert.deepEqual(result.receipt.notes, [
    'hy-video-v1.5 makes 5 second clips: 5 s',
    'hy-video-v1.5 makes 720p only: 720p',
    'hy-video-v1.5 makes 16:9, 9:16, 1:1, 4:3, 3:4 clips: 16:9',
  ]);
  seen.length = 0;
  await assert.rejects(tokenhub.run('video', { out: 'x' }, vctx({ model: 'hy-video-v1.5' })), /--prompt is required/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: hy-video-v1.5 image-to-video sends the picture inline as a data URL (jpg is jpeg, png is png), or linked; no aspect_ratio; prompt is optional', async () => {
  answeredHyVideo();
  assert.deepEqual(await videoBody({ 'first-frame': 'assets/image/a.png' }, 'hy-video-v1.5'), {
    model: 'hy-video-v1.5', prompt: 'p', image: 'data:image/png;base64,AQID', duration: 5, resolution: '720p',
  });
  assert.deepEqual(await videoBody({ 'first-frame': 'assets/image/a.jpg' }, 'hy-video-v1.5'), {
    model: 'hy-video-v1.5', prompt: 'p', image: 'data:image/jpeg;base64,AQID', duration: 5, resolution: '720p',
  });
  const noPrompt = await videoBody({ 'first-frame': 'assets/image/a.jpeg', prompt: '' }, 'hy-video-v1.5');
  assert.equal(noPrompt.prompt, undefined, 'image-to-video takes no prompt');
  assert.equal(noPrompt.image, 'data:image/jpeg;base64,AQID');
  const result = await tokenhub.run('video', { prompt: 'turn her head', out: 'turn', 'first-frame': 'assets/image/a.png', 'aspect-ratio': '16:9' },
    vctx({ model: 'hy-video-v1.5' }));
  assert.equal(seen[0].body.aspect_ratio, undefined, 'image-to-video keeps the picture\'s shape');
  assert.equal(seen[0].body.image_url, undefined);
  assert.match(result.receipt.notes.join(' '), /--aspect-ratio: hy-video-v1\.5 keeps the shape of the first frame: it was left out/);
  assert.equal(result.index[0].from.firstFrame, 'assets/image/a.png');
  assert.equal((await videoBody({ 'first-frame': 'assets/image/a.png' }, 'hy-video-v1.5', { link: relay })).image_url,
    'https://relay.example/assets/image/a.png');
  assert.equal((await videoBody({ 'first-frame': 'assets/image/a.png' }, 'hy-video-v1.5', { link: relay })).image, undefined);
  seen.length = 0;
  const linked = [];
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'big', 'first-frame': 'assets/image/a.png' },
    vctx({ model: 'hy-video-v1.5', link: async (path) => { linked.push(path); return `https://relay.example/${path}`; }, inputSize: () => 10 * 1024 * 1024 + 1 })),
  /--first-frame: hy-video-v1\.5 takes pictures of at most 10 MB/);
  assert.deepEqual(linked, [], 'nothing was linked');
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'gif', 'first-frame': 'assets/image/a.gif' }, vctx({ model: 'hy-video-v1.5' })),
    /--first-frame: hy-video-v1\.5 takes jpg, jpeg or png pictures/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'huge', 'first-frame': 'assets/image/a.png' },
    vctx({ model: 'hy-video-v1.5', read: async () => new Uint8Array(10 * 1024 * 1024 + 1) })),
  /--first-frame: hy-video-v1\.5 takes pictures of at most 10 MB/);
  await assert.rejects(tokenhub.run('video', { prompt: 'p', out: 'weird', 'first-frame': 'assets/image/a.png' },
    vctx({ model: 'hy-video-v1.5', link: async () => 'file:///a.png' })), /needs a public http or https web address/);
  assert.equal(seen.length, 0, 'nothing was submitted');
});

test('video: hy-video-v1.5 refuses clips, recordings, last frames, references and --audio before any request', async () => {
  answeredHyVideo();
  seen.length = 0;
  const run = (args) => tokenhub.run('video', { prompt: 'p', out: 'x', ...args }, vctx({ model: 'hy-video-v1.5' }));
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
  const waited = await tokenhub.run('video', { prompt: 'a', out: 'wait' }, vctx({ model: 'hy-video-v1.5' }));
  assert.equal(seen.filter((c) => c.url.pathname === '/v1/wand/hunyuan-video/tasks/hy-wait').length, 3,
    'queued, running and succeeded were each asked at the task address');
  assert.equal(waited.files[0].path, 'assets/video/wait.mp4');

  seen.length = 0;
  reply = () => [200, { task_id: '', status: 'failed', error: { code: '1300', message: 'Trigger the platform strategy' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'blocked' }, vctx({ model: 'hy-video-v1.5' })), (error) => {
    assert.equal(error.message, 'TokenHub did not take the request: Trigger the platform strategy.');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.length, 1, 'no task was polled');

  seen.length = 0;
  reply = (call) => call.method === 'POST'
    ? [200, { task_id: 'hy-bad', created: 1, request_id: 'req-hy-submit' }]
    : [200, { task_id: 'hy-bad', status: 'failed', error: { code: 'InternalServiceError', message: 'generate video failed' }, request_id: 'req-bad' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'bad' }, vctx({ model: 'hy-video-v1.5' })), (error) => {
    assert.equal(error.message, 'TokenHub could not make it: generate video failed (hy-bad, req-bad).');
    assert.equal(error.rejected, true);
    return true;
  });
  assert.equal(seen.filter((c) => c.method === 'GET').length, 1, 'polled once, then stopped');

  reply = () => [400, { task_id: '', status: 'failed', error: { code: '1200', message: 'Invalid request parameters' }, request_id: 'req-400' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'http' }, vctx({ model: 'hy-video-v1.5' })),
    /TokenHub could not make it: Invalid request parameters \(req-400\)\./);
  reply = () => [429, { error: { code: '1102', message: 'Resource pack depleted or expired' }, request_id: 'req-429' }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'broke' }, vctx({ model: 'hy-video-v1.5' })), (error) => error.code === 'balance');
  reply = () => [401, { error: { message: 'The API Key does not exist or signature verification failed.' } }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'key' }, vctx({ model: 'hy-video-v1.5' })), /did not accept your key \(401\)/);

  reply = (call) => call.method === 'POST'
    ? [200, { task_id: 'hy-empty', created: 1 }]
    : [200, { task_id: 'hy-empty', status: 'succeeded', error: null, videos: [] }];
  await assert.rejects(tokenhub.run('video', { prompt: 'a', out: 'none' }, vctx({ model: 'hy-video-v1.5' })), /answered without the video/);

  answeredHyVideo();
  seen.length = 0;
  const handed = await tokenhub.run('video', { prompt: 'a', out: 'hand' }, vctx({ model: 'hy-video-v1.5', handOff: true }));
  assert.deepEqual(handed.files, [{ path: 'assets/video/hand.mp4', url: `${base}/made.mp4`, type: 'video/mp4' }]);
  assert.equal(seen.length, 2, 'the clip was not downloaded');
  assert.equal(handed.receipt.dur, 5, 'without the file the fixed length is all that is known');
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
  const result = await tokenhub.run('sts', { out: 'changed', src: 'assets/upload/take.wav', voice: 'wand_voice-1' },
    stsctx({ link: async (path) => { linked.push(path); return `https://files.example.com/${path.split('/').pop()}`; } }));
  assert.deepEqual(linked, ['assets/upload/take.wav']);
  assert.deepEqual(seen.map((c) => `${c.method} ${c.url.pathname}`), [
    'POST /v1/wand/dubbing/async_generation', 'GET /v1/wand/dubbing/tasks/th_sts-1', 'GET /v1/wand/dubbing/tasks/th_sts-1', 'GET /changed.mp3',
  ]);
  const submit = seen[0];
  assert.equal(submit.headers.authorization, `Bearer ${KEY}`);
  assert.equal(submit.headers['content-type'], 'application/json');
  assert.deepEqual(submit.body, { model: 'wand-dubbing-sts-v1', input_url: 'https://files.example.com/take.wav', voice_id: 'wand_voice-1' });
  assert.equal(seen[1].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[2].headers.authorization, `Bearer ${KEY}`);
  assert.equal(seen[3].headers.authorization, undefined, 'the key is not sent for the file');
  assert.equal(result.files[0].path, 'assets/audio/vo/changed.mp3');
  assert.equal(result.files[0].bytes.length, 16000);
  assert.deepEqual(result.index, [{ src: 'assets/audio/vo/changed.mp3', kind: 'audio', dur: 2, voice: 'wand_voice-1',
    from: { mode: 'sts', src: 'assets/upload/take.wav', voice: 'wand_voice-1', provider: 'tokenhub', model: 'wand-dubbing-sts-v1' } }]);
  assert.deepEqual(result.receipt, { provider: 'tokenhub', model: 'wand-dubbing-sts-v1', src: 'assets/audio/vo/changed.mp3', dur: 2,
    voice: 'wand_voice-1', of: 'assets/upload/take.wav', taskId: 'th_sts-1', requestId: 'req-sts-done' });
  assert.deepEqual(result.cost, { note: 'billed by TokenHub to your key' });
});

test('sts: a recording without a public address, a missing voice and an asked part are refused before any request', async () => {
  answeredSts();
  seen.length = 0;
  await assert.rejects(tokenhub.run('sts', { out: 'x', src: 'take.wav', voice: 'v' }, stsctx({ link: undefined })), /with your own TokenHub key it cannot reach a file on this computer/);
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

/** A voice run's context. */
const voctx = (extra = {}) => ({ key: KEY, root: '', signal: new AbortController().signal, say: () => {},
  read: async () => new Uint8Array([1, 2, 3]), ...extra });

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
  await assert.rejects(tokenhub.run('voice', { for: 'mp3' }, voctx()), /--for: TokenHub takes sts; mp3 is not one\./);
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

test('asr: MP3 and Ogg speech name their coding, other bytes are left to auto', async () => {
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
