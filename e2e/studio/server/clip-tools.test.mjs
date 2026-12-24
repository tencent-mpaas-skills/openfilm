import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changeSettings, providersFile } from '../../../packages/openfilm/studio/server/keys.mjs';
import { listProviders } from '../../../packages/openfilm/studio/server/providers/index.mjs';
import { startStudio } from '../../../packages/openfilm/studio/server/server.mjs';

/* OpenFilm's service is asked what it offers: nowhere here (a port that refuses at once) */
process.env.OPENFILM_API_URL ??= 'http://127.0.0.1:9';

/** A fake ElevenLabs on 127.0.0.1 answering speech-to-text as it does. `calls` records every request. */
let service, base, scratch, studio;
const calls = [];

function answer(call) {
  if (call.path === '/v1/speech-to-text') {
    return [200, { text: 'First line. Second line.', words: [
      { type: 'word', text: 'First', start: 0.1, end: 0.4 }, { type: 'word', text: 'line.', start: 0.5, end: 0.9 },
      { type: 'word', text: 'Second', start: 1.4, end: 1.8 }, { type: 'word', text: 'line.', start: 1.9, end: 2.2 },
    ] }];
  }
  return [404, {}];
}

before(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'of-clip-tools-'));
  service = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const url = new URL(req.url, 'http://x');
    const call = { method: req.method, path: url.pathname, headers: req.headers, body: Buffer.concat(chunks) };
    calls.push(call);
    const [status, body] = answer(call);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((done) => service.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${service.address().port}`;
  Object.assign(process.env, { OPENFILM_HOME: join(scratch, 'home'), OPENFILM_LIBRARY: join(scratch, 'library'), OPENFILM_ELEVENLABS_URL: base });
  for (const p of [...listProviders(), { env: 'GOOGLE_API_KEY' }]) delete process.env[p.env];
  studio = await startStudio({ port: 0, openBrowser: () => {}, quietMs: 150 });
});
after(async () => {
  await studio?.close();
  service.close();
});
beforeEach(() => { calls.length = 0; });

const api = (path, init = {}) => fetch(`${studio.origin}${path}`, { ...init, headers: { 'x-studio-key': studio.key, 'content-type': 'application/json', ...init.headers } });
/** a project with one 2 s recording (a tone, as mp3) */
async function project(name) {
  const { project: opened } = await (await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: join(scratch, name) }) })).json();
  mkdirSync(join(opened.path, 'assets'), { recursive: true });
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'libmp3lame', '-b:a', '128k', join(opened.path, 'assets/voice.mp3')]);
  return opened;
}
const connectAsr = () => changeSettings((s) => { s.keys.elevenlabs = 'elevenlabs-test-0123456789'; s.use.asr = 'elevenlabs'; });
const transcribe = (id, body) => api(`/api/projects/${id}/clip-tools`, { method: 'POST', body: JSON.stringify({ op: 'transcribe', ...body }) });

test('transcribe: a recording\'s words come back as text, its transcript lands beside it, and is not made twice unless forced', async () => {
  await rmSync(providersFile(), { force: true });
  await connectAsr();
  const opened = await project('Transcribed');
  const first = await (await transcribe(opened.id, { path: 'assets/voice.mp3' })).json();
  assert.equal(first.skip, false);
  assert.equal(first.transcript, 'assets/voice.vtt');
  assert.equal(first.text, 'First line.\nSecond line.');
  assert.deepEqual(first.lines.map((l) => l.text), ['First line.', 'Second line.']);
  for (const l of first.lines) assert.ok(Number.isFinite(l.startMs) && l.endMs > l.startMs, 'each line has its times');
  assert.deepEqual(first.paths, []);
  assert.match(readFileSync(join(opened.path, 'assets/voice.vtt'), 'utf8'), /^WEBVTT\n\n/);
  const sent = () => calls.filter((c) => c.path === '/v1/speech-to-text').length;
  assert.equal(sent(), 1);

  /* the second time: its text again, without asking the service */
  const again = await (await transcribe(opened.id, { path: 'assets/voice.mp3' })).json();
  assert.equal(again.skip, true);
  assert.equal(again.text, first.text);
  assert.deepEqual(again.lines, first.lines);
  assert.equal(sent(), 1, 'not made twice');

  /* forced: made again */
  const forced = await (await transcribe(opened.id, { path: 'assets/voice.mp3', force: true })).json();
  assert.equal(forced.skip, false);
  assert.equal(sent(), 2, 'made again when forced');
});

test('transcribe: nothing connected to write speech down is refused as not connected, and leaves the recording as it was', async () => {
  await rmSync(providersFile(), { force: true });
  const opened = await project('Unconnected');
  const res = await transcribe(opened.id, { path: 'assets/voice.mp3' });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.code, 'not-connected');
  assert.match(body.error, /Not connected here: asr/);
  assert.equal(calls.length, 0);
  await assert.rejects(async () => readFileSync(join(opened.path, 'assets/voice.vtt')));
});

test('transcribe: a path outside the project or missing is refused; the other tools still want a picture', async () => {
  await connectAsr();
  const opened = await project('Refused');
  writeFileSync(join(scratch, 'outside.mp3'), 'not ours');
  assert.equal((await transcribe(opened.id, { path: '../outside.mp3' })).status, 400);
  assert.equal((await transcribe(opened.id, { path: 'assets/missing.mp3' })).status, 400);
  assert.equal(calls.length, 0);
  /* a recording has no picture: the picture tools and transcribe both say so, differently */
  const cut = await api(`/api/projects/${opened.id}/clip-tools`, { method: 'POST', body: JSON.stringify({ op: 'trim', path: 'assets/voice.mp3', from: 0, to: 1 }) });
  assert.equal(cut.status, 422);
  assert.match((await cut.json()).error, /has no picture/);
});
