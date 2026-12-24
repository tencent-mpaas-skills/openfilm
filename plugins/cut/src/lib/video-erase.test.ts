import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, readFilm } from '@openfilm/film';
import type { Clip, TimelineBlock } from '@openfilm/film/page';
import { canErase, eraseName, eraseOps, eraseWays } from './video-erase.ts';

const block = (b: Partial<TimelineBlock>): TimelineBlock => ({ id: 'b', title: 'Talk', startMs: 4000, endMs: 7000, kind: 'video', lane: 'v1', role: 'video', clipId: 'c', loc: 't1c0', src: 'assets/talk.mp4', ...b } as TimelineBlock);

test('a video file a clip plays can be erased; not a sound, a picture held as a clip, nor a block with no file', () => {
  assert.equal(canErase(block({})), true);
  assert.equal(canErase(block({ reverse: true })), true, 'played backwards it plays the erased file backwards');
  assert.equal(canErase(block({ kind: 'voice' })), false);
  assert.equal(canErase(block({ src: 'assets/still.png' })), false);
  assert.equal(canErase(block({ src: undefined })), false);
  assert.equal(canErase(block({ clipId: undefined })), false);
});

test('the models that erase now: the person\'s own key\'s first, else OpenFilm\'s credits; lite and premium told apart', () => {
  const provider = (id: string, erase: string[], source: 'file' | null = 'file') => ({ id, name: id === 'tokenhub' ? 'TokenHub' : id, source, verbs: erase.length ? ['erase'] : ['tts'],
    models: erase.length ? { erase: erase.map((m) => ({ id: m, name: m.toUpperCase() })) } : {} });
  const state = (...providers: ReturnType<typeof provider>[]) => ({ providers }) as never;
  assert.deepEqual(eraseWays(state(provider('openfilm', ['tokenhub/wand-video-erase-1.0-lite']), provider('tokenhub', ['wand-video-erase-1.0-lite', 'wand-video-erase-1.0-premium']))), [
    { via: 'tokenhub', model: 'wand-video-erase-1.0-lite', name: 'WAND-VIDEO-ERASE-1.0-LITE', service: 'TokenHub', tier: 'lite' },
    { via: 'tokenhub', model: 'wand-video-erase-1.0-premium', name: 'WAND-VIDEO-ERASE-1.0-PREMIUM', service: 'TokenHub', tier: 'premium' },
  ]);
  assert.deepEqual(eraseWays(state(provider('openfilm', ['tokenhub/wand-video-erase-1.0-lite']), provider('tokenhub', ['wand-video-erase-1.0-lite'], null))).map((w) => w.via), ['openfilm']);
  assert.deepEqual(eraseWays(state(provider('tokenhub', ['wand-video-erase-1.0-lite'], null))), []);
  assert.deepEqual(eraseWays(null), []);
});

test('the erased file\'s name: the file\'s own, no dot or folder, and another model another name', () => {
  const lite = { via: 'tokenhub', model: 'wand-video-erase-1.0-lite' };
  assert.match(eraseName('assets/video/短剧 第1集.v2.mp4', lite), /^短剧 第1集 v2 erased [0-9a-z]+$/);
  assert.notEqual(eraseName('a.mp4', lite), eraseName('a.mp4', { ...lite, model: 'wand-video-erase-1.0-premium' }));
  assert.equal(eraseName('a.mp4', lite), eraseName('a.mp4', lite));
});

test('the erased file\'s name stays within what get takes (120 characters, 240 bytes), however long the file\'s own and in any script', () => {
  const lite = { via: 'tokenhub', model: 'wand-video-erase-1.0-lite' };
  const fits = (name: string) => name.length <= 120 && new TextEncoder().encode(name).length <= 240 && !/[\uD800-\uDFFF](?![\uDC00-\uDFFF])/.test(name.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ''));
  for (const own of ['短'.repeat(200), 'a'.repeat(300), '🎬'.repeat(120), `${'a'.repeat(89)}🎬tail`, '\u007fx']) {
    const name = eraseName(`assets/video/${own}.mp4`, lite);
    assert.ok(fits(name), `${name.length} characters, ${new TextEncoder().encode(name).length} bytes`);
    assert.match(name, / erased [0-9a-z]+$/);
  }
  assert.ok(eraseName(`${'短'.repeat(200)}.mp4`, lite).startsWith('短'.repeat(66)), 'as much of it as fits, whole characters');
  assert.match(eraseName(`${'a'.repeat(89)}🎬tail.mp4`, lite), /^a{89} erased/, 'never half an emoji');
});

/* the edit applied by the server's own code, and the film read back strictly, as a host reads film.html */
const after = (film: unknown, ops: unknown[]) => readFilm(structuredClone(applyOps(film as never, ops as never))).doc as { tracks: { clips: (Clip & Record<string, unknown>)[] }[] };

test('the erased file in the clip\'s place: the same part of it, its place, speed and volume kept', () => {
  const clip = { id: 'c', src: 'talk.mp4', at: 4, time: [1.5, 7.5], speed: 2, volume: 0.8 } as unknown as Clip;
  const film = { stage: { w: 640, h: 360 }, tracks: [{ clips: [clip] }] };
  const [changed] = after(film, eraseOps(clip, 'assets/video/talk erased x.mp4')).tracks[0]!.clips;
  assert.equal(changed!.src, 'assets/video/talk erased x.mp4');
  assert.deepEqual([changed!.at, changed!.time, changed!.speed, changed!.volume], [4, [1.5, 7.5], 2, 0.8]);
});
