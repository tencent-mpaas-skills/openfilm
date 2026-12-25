import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameOnOpen, takeNameOnOpen } from './name-on-open.ts';

/** Studio's pages share localStorage (in the app, each project tab is its own WebContentsView on this origin). */
const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  },
});

test('a project just made names itself once, in the page in front only', () => {
  assert.equal(takeNameOnOpen('p1', true), false, 'nothing asked for before it was made');
  nameOnOpen('p1');
  assert.equal(takeNameOnOpen('p2', true), false, 'another project opening does not take it');
  assert.equal(takeNameOnOpen('p1', false), false, 'a page kept behind takes no focus, and keeps the ask');
  assert.equal(takeNameOnOpen('p1', true), true, 'the page in front opens its title in rename');
  assert.equal(takeNameOnOpen('p1', true), false, 'only once');
});

test('making another project replaces the one waiting to be named', () => {
  nameOnOpen('a');
  nameOnOpen('b');
  assert.equal(takeNameOnOpen('a', true), false);
  assert.equal(takeNameOnOpen('b', true), true);
});

test('an ask from an earlier session does not open rename', () => {
  storage.set('openfilm.nameOnOpen', JSON.stringify({ projectId: 'old', at: Date.now() - 120_000 }));
  assert.equal(takeNameOnOpen('old', true), false);
});

test('something else written to the key is ignored', () => {
  storage.set('openfilm.nameOnOpen', '{');
  assert.equal(takeNameOnOpen('p1', true), false);
  storage.set('openfilm.nameOnOpen', JSON.stringify({ projectId: 'p1' }));
  assert.equal(takeNameOnOpen('p1', true), false, 'an ask without a time is not used');
});
