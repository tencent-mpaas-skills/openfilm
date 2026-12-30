import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAR_DEFAULT, BAR_KEY, barLayout, keepBar, migrateBars, readBars, type BarStorage } from './bar-layout.ts';

const OLD_VIDEO = ['edit', 'extend', 'motion', 'frames', 'trim', 'audio', 'erase', 'dub', 'shots', 'agent', 'addToFilm'];
const VERSION_KEY = 'openfilm.canvas.toolbar.v';

/** a storage a test can seed and read back */
function storage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  const store: BarStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
  return { store, data };
}

test('the default bars are short for video and full for image', () => {
  assert.deepEqual(barLayout('video', storage().store), ['edit', 'audio', 'erase', 'dub', 'agent']);
  assert.deepEqual(barLayout('image', storage().store), BAR_DEFAULT.image);
  assert.deepEqual(barLayout('video', storage().store), BAR_DEFAULT.video);
  /* a recording's bar too: its tools in the person's order, the rest under More */
  assert.deepEqual(barLayout('audio', storage().store), ['transcribe', 'separate', 'denoise', 'addToFilm']);
  const audio = storage();
  keepBar('audio', ['addToFilm', 'transcribe'], audio.store);
  assert.deepEqual(barLayout('audio', audio.store), ['addToFilm', 'transcribe']);
  keepBar('audio', null, audio.store);
  assert.deepEqual(barLayout('audio', audio.store), BAR_DEFAULT.audio, 'back to the default');
});

test('readBars reads without writing', () => {
  const { store, data } = storage();
  assert.deepEqual(readBars(store), {});
  assert.equal(data.size, 0, 'reading never writes');
});

test('a saved copy of the old default follows the new one', () => {
  const { store, data } = storage({ [BAR_KEY]: JSON.stringify({ video: OLD_VIDEO }) });
  migrateBars(store);
  assert.equal(readBars(store).video, undefined, 'the old video bar is dropped, so the default is used');
  assert.equal(JSON.parse(data.get(BAR_KEY) ?? '{}').video, undefined);
  assert.equal(data.get(VERSION_KEY), '1');
});

test('a layout the person arranged is kept', () => {
  const arranged = ['trim', 'frames', 'edit', 'audio'];
  const { store } = storage({ [BAR_KEY]: JSON.stringify({ video: arranged }) });
  migrateBars(store);
  assert.deepEqual(readBars(store).video, arranged);
});

test('migrating only the video bar leaves an image bar alone', () => {
  const { store } = storage({ [BAR_KEY]: JSON.stringify({ video: OLD_VIDEO, image: ['edit', 'create'] }) });
  migrateBars(store);
  assert.equal(readBars(store).video, undefined);
  assert.deepEqual(readBars(store).image, ['edit', 'create']);
});

test('migration runs once per version', () => {
  const { store, data } = storage({ [BAR_KEY]: JSON.stringify({ video: OLD_VIDEO }) });
  migrateBars(store);
  const afterFirst = new Map(data);
  migrateBars(store);
  assert.deepEqual(data, afterFirst, 'the version mark makes the second run a no-op');
});

test('keepBar writes the bar, and null restores the default', () => {
  const { store } = storage();
  keepBar('video', ['edit', 'trim'], store);
  assert.deepEqual(readBars(store).video, ['edit', 'trim']);
  keepBar('video', null, store);
  assert.equal(readBars(store).video, undefined);
});

test('something else written to the key is ignored', () => {
  for (const bad of ['{', 'null', '"x"', '[1,2]']) {
    const { store } = storage({ [BAR_KEY]: bad });
    assert.deepEqual(readBars(store), {}, `readBars ignores ${bad}`);
    migrateBars(store); // does not throw
  }
});
