import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { clipTool, shotTimes, splitPoints } from './clip-tools.mjs';
import { probe } from './derived.mjs';

/** a project with a 4 s clip: two scenes (a cut at 2 s) and a tone */
function project() {
  const root = mkdtempSync(join(tmpdir(), 'clip-tools-'));
  mkdirSync(join(root, 'assets'));
  mkdirSync(join(root, '.openfilm'));
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:d=2:r=24', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=2:r=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-filter_complex', '[0:v][1:v]concat=n=2:v=1[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(root, 'assets/clip.mp4')]);
  return root;
}

test('a clip: a part cut out, its sound alone, cropped to a shape, its shots where it cuts; never over a file there', async (t) => {
  const root = project();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const trim = await clipTool(root, { op: 'trim', path: 'assets/clip.mp4', from: 1, to: 3 });
  assert.deepEqual(trim.paths, ['assets/clip-trim.mp4']);
  assert.ok(Math.abs((await probe(root, 'assets/clip-trim.mp4')).duration - 2) < 0.15);
  assert.deepEqual((await clipTool(root, { op: 'trim', path: 'assets/clip.mp4', from: 0, to: 1 })).paths, ['assets/clip-trim-2.mp4']);
  const sound = await clipTool(root, { op: 'audio', path: 'assets/clip.mp4' });
  assert.deepEqual(sound.paths, ['assets/clip-audio.mp3']);
  const tall = await clipTool(root, { op: 'crop', path: 'assets/clip.mp4', ratio: '9:16' });
  const facts = await probe(root, tall.paths[0]);
  assert.equal(tall.paths[0], 'assets/clip-9x16.mp4');
  assert.deepEqual([facts.width, facts.height], [100, 180]);
  const shots = await clipTool(root, { op: 'shots', path: 'assets/clip.mp4' });
  assert.deepEqual(shots.paths, ['assets/clip-shots/shot-01.png', 'assets/clip-shots/shot-02.png']);
  assert.equal(shots.times[0], 0);
  assert.ok(Math.abs(shots.times[1] - 2) < 0.1);
  assert.ok(existsSync(join(root, 'assets/clip-shots/shot-02.png')));
  /* the shots the agent reads stay out of the library */
  assert.equal((await clipTool(root, { op: 'shots', path: 'assets/clip.mp4', work: true })).paths[0], 'assets/.canvas/clip-shots/shot-01.png');
  /* a clip and its continuation as one: the continuation (smaller, silent) at the first's size, with silence */
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=green:s=160x90:d=1.5:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'assets/more.mp4')]);
  const joined = await clipTool(root, { op: 'join', path: 'assets/clip.mp4', then: 'assets/more.mp4' });
  assert.deepEqual(joined.paths, ['assets/clip-extended.mp4']);
  const whole = await probe(root, 'assets/clip-extended.mp4');
  assert.ok(Math.abs(whole.duration - 5.5) < 0.15);
  assert.deepEqual([whole.width, whole.height, whole.audio], [320, 180, true]);
  await assert.rejects(clipTool(root, { op: 'trim', path: '../outside.mp4', from: 0, to: 1 }));
  await assert.rejects(clipTool(root, { op: 'spin', path: 'assets/clip.mp4' }), /op:/);
});

test('two at once on one clip (two conversations, say) never get one name, and a name is free again once its file is there', async (t) => {
  const root = project();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [a, b] = await Promise.all([
    clipTool(root, { op: 'trim', path: 'assets/clip.mp4', from: 0, to: 1 }),
    clipTool(root, { op: 'trim', path: 'assets/clip.mp4', from: 2, to: 4 }),
  ]);
  /* whichever is ready first takes the first name */
  assert.deepEqual([...a.paths, ...b.paths].sort(), ['assets/clip-trim-2.mp4', 'assets/clip-trim.mp4']);
  assert.ok(Math.abs((await probe(root, a.paths[0])).duration - 1) < 0.15, 'each its own part');
  assert.ok(Math.abs((await probe(root, b.paths[0])).duration - 2) < 0.15);
  rmSync(join(root, 'assets/clip-trim.mp4'));
  assert.deepEqual((await clipTool(root, { op: 'trim', path: 'assets/clip.mp4', from: 0, to: 1 })).paths, ['assets/clip-trim.mp4'], 'let go once made');
});

test('shots begin where a clip changes far more than its usual, at least 0.7 s apart; a single long shot is spaced evenly', () => {
  const calm = Array.from({ length: 240 }, (_, i) => ({ t: i / 24, s: 0.004 + (i % 7) * 0.001 }));
  /* a wipe peaking at 3.0 s over three frames, a cut at 6.5 s */
  const peak = (t) => (Math.abs(t - 3) < 0.01 ? 0.18 : Math.abs(t - 3) < 0.05 ? 0.1 : Math.abs(t - 6.5) < 0.03 ? 0.6 : null);
  const changes = calm.map((x) => (peak(x.t) ? { ...x, s: peak(x.t) } : x));
  assert.deepEqual(shotTimes(changes, 10, 24), [0, 3, 6.5]);
  assert.deepEqual(shotTimes(calm, 10, 24), [0, 2.5, 5, 7.5]);
  /* room for two: the start and the strongest change */
  assert.deepEqual(shotTimes(changes, 10, 2), [0, 6.5]);
});

test('a long clip is split into even parts none over the step, each cut moved to the rest after a sentence, else a silence, else where it falls', () => {
  /* 100 s within 40 s: three parts of 33.3 s, cut where they meet */
  const even = splitPoints(100, 40, [], []);
  assert.deepEqual(even.cuts.map((c) => [c.at, c.how]), [[33.33, 'time'], [66.67, 'time']]);
  assert.equal(even.by, 'time');
  assert.deepEqual(even.parts, [{ from: 0, to: 33.33, how: 'time' }, { from: 33.33, to: 66.67, how: 'time' }, { from: 66.67, to: 100 }]);
  /* a sentence ending near each cut (within reach: a third of a part, at most 8 s): the pause after it */
  const spoken = splitPoints(100, 40, [30, 33.9, 70], []);
  assert.deepEqual(spoken.cuts.map((c) => [c.at, c.how]), [[33.9, 'sentence'], [70, 'sentence']], 'the nearer sentence rest over the farther');
  assert.equal(spoken.by, 'sentence');
  assert.deepEqual(spoken.parts[2], { from: 70, to: 100 }, 'the last part ends with the clip');
  /* no sentence near the second cut: a silence there */
  const mixed = splitPoints(100, 40, [33.9], [[60, 63]]);
  assert.deepEqual(mixed.cuts.map((c) => [c.at, c.how]), [[33.9, 'sentence'], [61.5, 'pause']]);
  assert.equal(mixed.by, 'sentence', 'sentences where any cut found one');
  assert.equal(splitPoints(100, 40, [], [[60, 63]]).by, 'pause');
  /* a rest out of reach is not used */
  assert.deepEqual(splitPoints(100, 40, [90], [[49, 52]]).cuts.map((c) => c.how), ['time', 'time']);
  /* already within the step: nothing to split */
  assert.deepEqual(splitPoints(30, 40, [], []), { parts: [], cuts: [], by: 'time' });
  assert.deepEqual(splitPoints(40, 40, [], []), { parts: [], cuts: [], by: 'time' });
  /* a rest past the step is not used, though near: no part is longer than asked */
  assert.deepEqual(splitPoints(10, 3.5, [1.2, 4.4], []).cuts.map((c) => [c.at, c.how]), [[3.33, 'time'], [6.67, 'time']]);
  /* a cut moved earlier leaves more than the parts left hold: one part more, none over the step */
  const full = splitPoints(60, 30, [24], []);
  assert.deepEqual(full.parts.map((p) => [p.from, p.to, p.how]), [[0, 24, 'sentence'], [24, 42, 'time'], [42, 60, undefined]]);
  /* whatever the rests, every part is within the step and none is a sliver */
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let n = 0; n < 2000; n++) {
    const length = 5 + random() * 600, step = 1 + random() * 60;
    const rests = Array.from({ length: Math.floor(random() * 80) }, () => random() * length);
    const half = Math.floor(rests.length / 2);
    const { parts } = splitPoints(length, step, rests.slice(0, half), rests.slice(half).map((at) => [at, at + 0.4]));
    for (const p of parts) {
      assert.ok(p.to - p.from <= step + 0.06, `${length} by ${step}: a part of ${p.to - p.from}`);
      assert.ok(p.to - p.from >= step * 0.3, `${length} by ${step}: a sliver of ${p.to - p.from}`);
    }
  }
  assert.equal(splitPoints(10, 3.5, [], []).parts.length, 3);
});

test('a long clip is split into parts of a length or a size, cut after sentences or in silences; a plan says where without cutting', async (t) => {
  const root = project();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  /* where it would cut, nothing made */
  const plan = await clipTool(root, { op: 'split', path: 'assets/clip.mp4', mode: 'duration', every: 1.5, plan: true });
  assert.deepEqual([plan.paths, plan.times, plan.by, plan.step], [[], [1.33, 2.67], 'time', 1.5]);
  assert.deepEqual(plan.parts.map((p) => Math.round((p.to - p.from) * 100)), [133, 134, 133]);
  /* the clip's tone never rests: cut evenly, three parts, each as long as planned */
  const made = await clipTool(root, { op: 'split', path: 'assets/clip.mp4', mode: 'duration', every: 1.5 });
  assert.deepEqual(made.paths, ['assets/clip-split-1.mp4', 'assets/clip-split-2.mp4', 'assets/clip-split-3.mp4']);
  for (const [i, path] of made.paths.entries()) {
    assert.ok(Math.abs((await probe(root, path)).duration - (made.parts[i].to - made.parts[i].from)) < 0.15, `${path} as long as its part`);
  }
  /* by size: the clip's bytes a second say the length of a part of that size (here, about half the clip each) */
  const half = (await stat(join(root, 'assets/clip.mp4'))).size / 2 / 1048576;
  const sized = await clipTool(root, { op: 'split', path: 'assets/clip.mp4', mode: 'size', every: half, plan: true });
  assert.equal(sized.parts.length, 2);
  assert.ok(sized.step > 1.9 && sized.step < 2.1);
  /* already within: the one part, nothing made */
  const whole = await clipTool(root, { op: 'split', path: 'assets/clip.mp4', mode: 'duration', every: 60 });
  assert.deepEqual([whole.paths, whole.skip, whole.parts], [[], true, [{ from: 0, to: 4 }]]);
  await assert.rejects(clipTool(root, { op: 'split', path: 'assets/clip.mp4', every: 0 }), /every:/);
  await assert.rejects(clipTool(root, { op: 'split', path: 'assets/clip.mp4', every: 0.01 }), /200 parts/, 'no more than 200 parts');
  await assert.rejects(clipTool(root, { op: 'split', path: '../outside.mp4', every: 1 }), undefined);
  /* one part that cannot be made (a link to nowhere has its name): none is left, neither those before it */
  if (process.platform !== 'win32') {
    rmSync(join(root, 'assets/clip-split-2.mp4'));
    symlinkSync(join(root, 'nowhere/clip.mp4'), join(root, 'assets/clip-split-2.mp4'));
    await assert.rejects(clipTool(root, { op: 'split', path: 'assets/clip.mp4', mode: 'duration', every: 1.5 }));
    assert.ok(!existsSync(join(root, 'assets/clip-split-1-2.mp4')), 'the first part went with it');
  }
  /* a current transcript: the pause after each sentence is where it cuts */
  writeFileSync(join(root, 'assets/clip.vtt'), 'WEBVTT\n\n00:00.000 --> 00:01.700\n第一句。\n\n00:02.300 --> 00:03.900\n第二句。\n');
  const spoken = await clipTool(root, { op: 'split', path: 'assets/clip.mp4', mode: 'duration', every: 2, plan: true });
  assert.deepEqual([spoken.times, spoken.parts.map((p) => p.how), spoken.by], [[2], ['sentence', undefined], 'sentence'], 'the middle of the pause, within 0.35 s of the last word');
  /* a clip whose sound falls silent every other while, no transcript: the middle of a silence */
  mkdirSync(join(root, 'assets', 'talk'));
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=320x180:d=4:r=24',
    '-f', 'lavfi', '-i', "aevalsrc='if(lt(mod(t,2),1.3),0.5*sin(2*PI*440*t),0)':d=4:s=48000", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(root, 'assets/talk/voice.mp4')]);
  const quiet = await clipTool(root, { op: 'split', path: 'assets/talk/voice.mp4', mode: 'duration', every: 2.5, plan: true });
  assert.deepEqual([quiet.times, quiet.parts.map((p) => p.how), quiet.by], [[1.65], ['pause', undefined], 'pause']);
});
