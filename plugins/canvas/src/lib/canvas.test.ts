import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIDEO_TOOL_VERBS } from './canvas-video-tools.ts';
import { IMAGE_TOOL_VERBS } from './canvas-image-tools.ts';
import {
  askedNode, forMode, isCloneSample, isOwnPreset, madeFits, madePath, repairNames, switchSound, spokenText, canvasId, canvasKey, wiredVoice, copyOf, emptyHistory, inputsChanged, inputsKey, inputsOf, isStale, lengthOf, lengthRange, makeName, makeRequest, mergeCanvasDocs, modeOf, modesFor, nextOrder, ratioOf, readCanvasDoc, receiptOf, redo, remember, reorder, separateGroupEdges, wireSources, undo, withVersion,
  type CanvasDoc,
} from './canvas.ts';

test('a first-frame model with mixed references can send a lone reference video from canvas', () => {
  const spec = { frames: 'first' as const, refs: 9, clip: true, voice: true, seconds: [5, 30] as [number, number], referenceMaxSeconds: 15 };
  const node = { id: 'v', make: 'video' as const, x: 0, y: 0, prompt: 'Keep the camera move', opts: { sec: 22 } };
  const clip = { from: 'v1', media: 'video' as const, path: 'assets/source video.mp4' };
  assert.deepEqual(modesFor(spec), ['text', 'omni', 'first', 'refs']);
  assert.deepEqual(makeRequest(node, [clip], 'edit', spec), {
    verb: 'video', unused: 0,
    args: { out: 'edit', prompt: 'Keep the camera move', duration: '15', video: 'assets/source video.mp4' },
  });
  assert.equal(makeRequest(node, [], 'edit', spec).args.duration, '22');
});

test('Vega RTC makes a clip from words alone: the way picker\'s references, with nothing wired in, are words alone', () => {
  /* the TokenHub guide's spec: words, frames or references, each way with its own shapes */
  const shapes = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive'];
  const rtc = {
    ratios: shapes, seconds: [4, 15] as [number, number], frames: true, refs: 9, clip: 3, voice: 3, voiceNeedsVisual: true,
    sizes: ['480p', '720p', '1080p'], defaultResolution: '720p', defaultSeconds: 5, modes: ['text', 'first', 'firstLast', 'refs', 'omni'] as const,
    byMode: {
      text: { ratios: shapes, defaultRatio: '16:9' }, first: { ratios: shapes, defaultRatio: 'adaptive' }, firstLast: { ratios: shapes, defaultRatio: 'adaptive' },
      refs: { ratios: shapes, defaultRatio: 'adaptive', refs: 9, clip: 3, voice: 3, frames: false }, omni: { ratios: shapes, defaultRatio: 'adaptive', refs: 9, clip: 3, voice: 3, frames: true },
    },
  };
  const v = { id: 'v', make: 'video' as const, x: 0, y: 0, prompt: '一只猫在花园里散步，镜头缓慢推近' };
  assert.deepEqual(modesFor(rtc), ['text', 'omni', 'first', 'firstLast', 'refs']);
  assert.equal(modeOf(undefined, rtc, 0), 'text', 'nothing picked, nothing wired: words alone');
  assert.equal(modeOf({ mode: 'omni' }, rtc, 0), 'text', 'the picker\'s references with nothing wired in: words alone, not a refusal');
  assert.equal(modeOf({ mode: 'refs' }, rtc, 0), 'text');
  assert.equal(modeOf({ mode: 'omni' }, rtc, 1), 'omni', 'a picture wired in: references');
  assert.equal(modeOf({ mode: 'omni' }, rtc, 0, true), 'omni', 'a clip wired in: references');
  assert.equal(modeOf({ mode: 'first' }, rtc, 0), 'first', 'frames stay frames: the node says what it is missing');
  assert.equal(modeOf({ mode: 'omni' }, { ...rtc, modes: ['first', 'firstLast', 'omni'] as const }, 0), 'omni', 'a model with no way from words alone keeps its refusal');
  assert.deepEqual(makeRequest({ ...v, opts: { mode: 'omni' } }, [], 'cat', rtc), {
    verb: 'video', unused: 0,
    args: { out: 'cat', prompt: '一只猫在花园里散步，镜头缓慢推近', duration: '5', 'aspect-ratio': '16:9' },
  }, '文生视频: no picture, the length and 16:9 of its words-alone way');
  assert.equal(makeRequest({ ...v, opts: { mode: 'omni' } }, [], 'cat', rtc).error, undefined);
  const pictured = makeRequest({ ...v, opts: { mode: 'omni' } }, [{ from: 'p', media: 'image' as const, path: 'assets/cat.png' }], 'cat', rtc);
  assert.equal(pictured.error, undefined);
  assert.deepEqual(pictured.args['input-reference'], ['assets/cat.png']);
  assert.equal(pictured.args['aspect-ratio'], 'adaptive', 'with a picture, its references\' own shape');
});

test('a saved mixed-reference node submits every supported wired reference in its own media order', () => {
  const spec = { refs: 10, clip: 5, voice: 5, frames: true };
  const node = { id: 'make', make: 'video' as const, x: 0, y: 0, prompt: 'Use the references', opts: { mode: 'omni' as const } };
  const inputs = [
    { from: 'photo', media: 'image', path: 'assets/character.jpg' },
    { from: 'a', media: 'video', path: 'assets/a.mp4' },
    { from: 'voice', media: 'audio', path: 'assets/voice.wav' },
    { from: 'b', media: 'video', path: 'assets/b.mp4' },
  ] as const;
  const result = makeRequest(node, inputs, 'scene', spec);
  assert.equal(result.unused, 0);
  assert.equal(result.args['first-frame'], undefined);
  assert.deepEqual(result.args.video, ['assets/a.mp4', 'assets/b.mp4']);
  assert.deepEqual(result.args['input-reference'], ['assets/character.jpg']);
  assert.equal(result.args.voice, 'assets/voice.wav');
});

test('a board as sent is read node by node: notes and files, and edges between nodes it has', () => {
  assert.deepEqual(readCanvasDoc({
    nodes: [
      { id: 'a', x: 1, y: 2, w: 240, h: 140, text: 'Open on the city' },
      { id: 'b', x: 300, y: 0, path: 'assets/dawn.mp4' },
      { id: 'b', x: 0, y: 0, text: 'twice' },
      { id: 'c', x: 'far', y: 0, text: 'nowhere' },
      { id: 'd', x: 0, y: 0 },
    ],
    edges: [{ id: 'e1', from: 'a', to: 'b' }, { id: 'e2', from: 'a', to: 'gone' }, null],
  }), {
    nodes: [{ id: 'a', x: 1, y: 2, w: 240, h: 140, text: 'Open on the city' }, { id: 'b', x: 300, y: 0, path: 'assets/dawn.mp4' }],
    edges: [{ id: 'e1', from: 'a', to: 'b' }],
  });
  assert.deepEqual(readCanvasDoc(null), { nodes: [], edges: [] });
});

test('a note is read with its color, and with none for gray or one there is not', () => {
  assert.deepEqual(readCanvasDoc({
    nodes: [
      { id: 'a', x: 0, y: 0, text: 'tinted', color: 'green' },
      { id: 'b', x: 0, y: 0, text: 'plain', color: 'gray' },
      { id: 'c', x: 0, y: 0, text: 'odd', color: 'teal' },
    ],
    edges: [],
  }).nodes, [
    { id: 'a', x: 0, y: 0, text: 'tinted', color: 'green' },
    { id: 'b', x: 0, y: 0, text: 'plain' },
    { id: 'c', x: 0, y: 0, text: 'odd' },
  ]);
});

test('two boards that say the same have one key; ids are new each time', () => {
  const doc = { nodes: [{ id: 'a', x: 0, y: 0, text: '' }], edges: [] };
  assert.equal(canvasKey(doc), canvasKey(structuredClone(doc)));
  assert.notEqual(canvasKey(doc), canvasKey({ ...doc, nodes: [{ ...doc.nodes[0]!, x: 1 }] }));
  assert.notEqual(canvasId('n'), canvasId('n'));
  assert.match(canvasId('e'), /^e/);
});

test('a group is read with its color, a node with its group', () => {
  assert.deepEqual(readCanvasDoc({ nodes: [
    { id: 'g', x: 0, y: 0, w: 400, h: 300, group: 'Opening', color: 'teal' },
    { id: 'a', x: 10, y: 20, text: 'in it', parent: 'g' },
  ], edges: [] }).nodes, [
    { id: 'g', x: 0, y: 0, w: 400, h: 300, group: 'Opening', color: 'gray' },
    { id: 'a', x: 10, y: 20, parent: 'g', text: 'in it' },
  ]);
});

test('undo goes back to the board before each change, redo forward again; a new change ends the redos', () => {
  const a = { nodes: [], edges: [] };
  const b = { nodes: [{ id: 'n', x: 0, y: 0, text: '' }], edges: [] };
  const c = { nodes: [{ id: 'n', x: 5, y: 0, text: '' }], edges: [] };
  let h = remember(emptyHistory(), a);
  h = remember(h, b);
  assert.equal(remember(h, b).past.length, 2, 'the same board twice is one step');
  const back = undo(h, c)!;
  assert.deepEqual(back.doc, b);
  const back2 = undo(back.history, back.doc)!;
  assert.deepEqual(back2.doc, a);
  assert.equal(undo(back2.history, back2.doc), null);
  const fwd = redo(back2.history, back2.doc)!;
  assert.deepEqual(fwd.doc, b);
  assert.deepEqual(redo(fwd.history, fwd.doc)!.doc, c);
  assert.deepEqual(remember(fwd.history, b).future, []);
});

test('a copy is new nodes with their edges between them, a group with what is in it', () => {
  const doc = {
    nodes: [
      { id: 'g', x: 0, y: 0, w: 400, h: 300, group: 'G', color: 'blue' as const },
      { id: 'a', x: 10, y: 20, text: 'a', parent: 'g' },
      { id: 'b', x: 500, y: 0, path: 'assets/b.mp4' },
      { id: 'c', x: 900, y: 0, text: 'c' },
    ],
    edges: [{ id: 'e1', from: 'a', to: 'b' }, { id: 'e2', from: 'b', to: 'c' }],
  };
  const copy = copyOf(doc, new Set(['g', 'b']), { x: 40, y: 40 });
  assert.equal(copy.nodes.length, 3);
  const [g, a, b] = copy.nodes;
  assert.deepEqual({ x: g!.x, y: g!.y, group: g!.group }, { x: 40, y: 40, group: 'G' });
  assert.deepEqual({ x: a!.x, y: a!.y, parent: a!.parent }, { x: 10, y: 20, parent: g!.id }, 'in its copied group, where it was');
  assert.deepEqual({ x: b!.x, path: b!.path }, { x: 540, path: 'assets/b.mp4' });
  assert.ok(copy.nodes.every((n) => !['g', 'a', 'b'].includes(n.id)));
  assert.deepEqual(copy.edges.map((e) => [e.from, e.to]), [[a!.id, b!.id]], 'only the edges between copies');
});

test('a making node is read with what it made; the one shown is one of them, the last when it names none', () => {
  const [n] = readCanvasDoc({ nodes: [{ id: 'm', x: 0, y: 0, make: 'video', prompt: 'dawn', opts: { sec: 6, frames: true, odd: 1 },
    versions: ['assets/video/a.mp4', 'assets/video/b.mp4', 3], path: 'assets/video/elsewhere.mp4', made: 'k', by: { agent: 'codex', session: 's1' } }], edges: [] }).nodes;
  assert.deepEqual(n, { id: 'm', x: 0, y: 0, make: 'video', prompt: 'dawn', opts: { sec: 6, frames: true },
    versions: ['assets/video/a.mp4', 'assets/video/b.mp4'], path: 'assets/video/b.mp4', made: 'k', by: { agent: 'codex', session: 's1' } });
  assert.deepEqual(readCanvasDoc({ nodes: [{ id: 'm', x: 0, y: 0, make: 'hologram' }], edges: [] }).nodes, []);
});

test('a video tool node keeps what its run asks for (lang, fps, level, compress, target, maskEffect, resolution, codec, maxVideoBitrate, removeAudio) and drops what it does not', () => {
  const read = (preset: string, opts: Record<string, unknown>) => readCanvasDoc({ nodes: [{ id: 'm', x: 0, y: 0, make: 'video', prompt: '', preset, opts }], edges: [] }).nodes[0];
  assert.deepEqual(read('dub', { lang: 'zh' })?.opts, { lang: 'zh' });
  assert.deepEqual(read('interpolate', { fps: 60 })?.opts, { fps: 60 });
  assert.deepEqual(read('transcode', { compress: 'ultra_compress' })?.opts, { compress: 'ultra_compress' });
  assert.deepEqual(read('color', { level: 'Strong' })?.opts, { level: 'Strong' });
  assert.deepEqual(read('privacy', { target: 'FacePlate', maskEffect: 'Mosaic' })?.opts, { target: 'FacePlate', maskEffect: 'Mosaic' });
  assert.deepEqual(read('enhance', { resolution: '1920x1080', codec: 'H265', fps: 60, maxVideoBitrate: 5000 })?.opts,
    { resolution: '1920x1080', codec: 'H265', fps: 60, maxVideoBitrate: 5000 });
  assert.deepEqual(read('transcode', { resolution: '1280x720', codec: 'AV1', removeAudio: true, compress: 'ultra_compress' })?.opts,
    { resolution: '1280x720', codec: 'AV1', removeAudio: true, compress: 'ultra_compress' });
  assert.equal(read('color', { level: 'strong' })?.opts, undefined, 'only the levels the guide takes');
  assert.equal(read('privacy', { target: 'face', maskEffect: 'blur' })?.opts, undefined);
  assert.equal(read('interpolate', { fps: '60' })?.opts, undefined, 'a frame rate is a number');
  assert.equal(read('enhance', { codec: 'VP9', removeAudio: 'yes', maxVideoBitrate: '5000' })?.opts, undefined);
});

test('the presets that say themselves how a node is made are one list: the panel and the node menu exempt the same nodes of choosing a model', () => {
  for (const preset of ['cutout', 'erase', 'dub', 'clone', 'design', ...VIDEO_TOOL_VERBS, ...IMAGE_TOOL_VERBS]) assert.equal(isOwnPreset(preset), true, preset);
  for (const preset of [undefined, '', 'cogito', 'veo', 'sora']) assert.equal(isOwnPreset(preset), false, String(preset));
});

test('an image tool node keeps its settings (scaleMode, percent, width, height, longSide, shortSide, aspectRatio) and drops invalid ones', () => {
  const read = (preset: string, opts: Record<string, unknown>) => readCanvasDoc({ nodes: [{ id: 'm', x: 0, y: 0, make: 'image', prompt: '', preset, opts }], edges: [] }).nodes[0];
  assert.deepEqual(read('image-upscale', { scaleMode: 'aspect', percent: 2.5, longSide: 2560, shortSide: 1440 })?.opts,
    { scaleMode: 'aspect', percent: 2.5, longSide: 2560, shortSide: 1440 });
  assert.deepEqual(read('image-outpaint', { aspectRatio: '16:9', width: 1920, height: 1080 })?.opts, { aspectRatio: '16:9', width: 1920, height: 1080 });
  /* a board saved while TokenHub's cut-out was a tool of its own: the node is the cut-out node now, without the tool's settings */
  const old = readCanvasDoc({ nodes: [{ id: 'm', x: 0, y: 0, make: 'image', prompt: '', preset: 'image-cutout', opts: { version: '1.0-flash' } }], edges: [] }).nodes[0];
  assert.equal(old?.preset, 'cutout');
  assert.equal(old?.opts, undefined);
  assert.equal(read('image-upscale', { scaleMode: 'auto', percent: '2', version: '2.0' })?.opts, undefined);
});

test('what is wired into a node comes in its edges\' order; words and pictures, what a node made too', () => {
  const doc = {
    nodes: [
      { id: 'n1', x: 0, y: 0, text: 'cold blue dawn' },
      { id: 'n2', x: 0, y: 0, text: '  ' },
      { id: 'f1', x: 0, y: 0, path: 'assets/a.png' },
      { id: 'f2', x: 0, y: 0, path: 'assets/x.zip' },
      { id: 'm1', x: 0, y: 0, make: 'image' as const, versions: ['assets/image/b.png'], path: 'assets/image/b.png' },
      { id: 'v', x: 0, y: 0, make: 'video' as const, prompt: 'a slow push in' },
    ],
    edges: [
      { id: 'e1', from: 'f1', to: 'v', order: 1 }, { id: 'e2', from: 'n1', to: 'v', order: 0 }, { id: 'e3', from: 'm1', to: 'v' },
      { id: 'e4', from: 'n2', to: 'v' }, { id: 'e5', from: 'f2', to: 'v' }, { id: 'e6', from: 'v', to: 'n1' },
    ],
  };
  const mediaOf = (p: string) => (p.endsWith('.png') ? 'image' as const : null);
  const inputs = inputsOf(doc, 'v', mediaOf);
  assert.deepEqual(inputs, [{ from: 'n1', text: 'cold blue dawn' }, { from: 'f1', path: 'assets/a.png', media: 'image' }, { from: 'm1', path: 'assets/image/b.png', media: 'image' }]);
  const v = doc.nodes[5] as typeof doc.nodes[5] & { make: 'video' };
  assert.deepEqual(makeRequest(v, inputs, 'push'), {
    verb: 'video', unused: 0,
    args: { out: 'push', prompt: 'cold blue dawn\n\na slow push in', duration: '5', 'input-reference': ['assets/a.png', 'assets/image/b.png'] },
  });
  assert.deepEqual(makeRequest({ ...v, opts: { frames: true, sec: 99, ratio: '9:16' } }, inputs, 'push').args,
    { out: 'push', prompt: 'cold blue dawn\n\na slow push in', duration: '30', 'aspect-ratio': '9:16', 'first-frame': 'assets/a.png', 'last-frame': 'assets/image/b.png' });
  assert.deepEqual(makeRequest({ ...v, make: 'image' }, inputs, 'still').args,
    { out: 'still', prompt: 'cold blue dawn\n\na slow push in', ratio: '16:9', ref: ['assets/a.png', 'assets/image/b.png'] }, 'a picture is made from the pictures wired in');
  /* within what the model makes */
  const heygen = { ratios: ['16:9', '9:16'], seconds: [5, 30] as [number, number], refs: 0, frames: true };
  assert.deepEqual(makeRequest({ ...v, opts: { sec: 4, ratio: '4:3' } }, inputs, 'push', heygen).args,
    { out: 'push', prompt: 'cold blue dawn\n\na slow push in', duration: '5', 'aspect-ratio': '16:9', 'first-frame': 'assets/a.png' },
    'a model that takes no references starts from the first picture');
  assert.deepEqual(makeRequest({ ...v, opts: { mode: 'firstLast' } }, inputs, 'push', heygen).args['last-frame'], 'assets/image/b.png', 'between two frames when asked');
  assert.equal(makeRequest({ ...v, opts: { mode: 'text' } }, inputs, 'push').unused, 2, 'from the words alone, the pictures are left');
  assert.deepEqual(modesFor(heygen), ['text', 'first', 'firstLast']);
  assert.deepEqual(modesFor({ refs: 9, frames: true, voice: true }), ['text', 'omni', 'first', 'firstLast', 'refs']);
  /* Muse Video 2 takes no frames: words, its pictures as references, and clips and recordings through OpenFilm's service */
  const muse = { ratios: ['16:9', '9:16', '4:3', '3:4', '1:1', '21:9'], seconds: [4, 30] as [number, number], refs: 20, frames: false, voice: 5, clip: 5, sizes: ['720p'] };
  assert.deepEqual(modesFor(muse), ['text', 'omni', 'refs']);
  assert.deepEqual(modesFor({ ...muse, voice: undefined, clip: undefined }), ['text', 'refs'], 'with your own key, no clip or recording');
  assert.deepEqual(makeRequest({ ...v, opts: { mode: 'firstLast', sec: 45, ratio: '21:9' } }, inputs, 'push', muse).args,
    { out: 'push', prompt: 'cold blue dawn\n\na slow push in', duration: '30', 'aspect-ratio': '21:9', 'input-reference': ['assets/a.png', 'assets/image/b.png'] },
    'a board that asked for two frames gives them as references');
  assert.deepEqual(makeRequest({ ...v, opts: { frames: true } }, inputs, 'push', { refs: 1, frames: false }).args['input-reference'], ['assets/a.png'], 'one that takes no frames, references, as many as it takes');
  assert.equal(makeRequest({ ...v, opts: { sec: 7 } }, inputs, 'push', { only: [5, 10] }).args.duration, '5');
  /* WAND-Vega-Previs: no length picker, pictures as references only, shapes strictly within its list */
  const previs = { ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], refs: 30, frames: false, untimed: true };
  assert.deepEqual(modesFor(previs), ['text', 'refs']);
  assert.deepEqual(makeRequest({ ...v, opts: { sec: 12, ratio: '4:3' } }, inputs, 'previs', previs), {
    verb: 'video', unused: 0,
    args: { out: 'previs', prompt: 'cold blue dawn\n\na slow push in', 'aspect-ratio': '4:3', 'input-reference': ['assets/a.png', 'assets/image/b.png'] },
  }, 'no --duration, no first frame: pictures are references, the shape asked');
  const badRatio = makeRequest({ ...v, opts: { ratio: '3:2' } }, inputs, 'previs', previs);
  assert.match(badRatio.error ?? '', /makes 16:9, 9:16, 1:1, 4:3, 3:4, 21:9 clips, not 3:2/);
  assert.deepEqual(makeRequest({ ...v, opts: { frames: true } }, inputs, 'previs', previs).args, {
    out: 'previs', prompt: 'cold blue dawn\n\na slow push in', 'input-reference': ['assets/a.png', 'assets/image/b.png'],
  }, 'a board that asked for frames gives them as references');
  assert.deepEqual(makeRequest({ ...v, opts: { ratio: '16:9' } }, [], 'previs', previs).args,
    { out: 'previs', prompt: 'a slow push in', 'aspect-ratio': '16:9' }, 'words alone');
  assert.equal(lengthOf('video', 12, previs), null, 'no length is asked of a model that takes it in words');
  /* WAND-Vega-Previs Pro turns a wired clip into a white-model previs clip (reconstruct): the clip is the source, not a reference */
  const reconstruct = { ...previs, reconstruct: true };
  const clip = { from: 'clip', media: 'video' as const, path: 'assets/街舞.mp4' };
  assert.deepEqual(modesFor(reconstruct), ['text', 'omni', 'refs']);
  assert.deepEqual(makeRequest({ ...v, opts: { sec: 12 } }, [clip], 'white-model', reconstruct), {
    verb: 'video', unused: 0,
    args: { out: 'white-model', prompt: 'a slow push in', video: 'assets/街舞.mp4' },
  }, 'a wired clip is the source: no duration');
  assert.match(makeRequest({ ...v }, [clip, ...inputs], 'white-model', reconstruct).error ?? '', /white model takes no reference pictures/);
  assert.deepEqual(modesFor({ ...reconstruct, refs: 0 }), ['text', 'omni']);
  assert.deepEqual(makeRequest({ ...v }, [clip], 'own', { ...reconstruct, refs: 0 }), {
    verb: 'video', unused: 0,
    args: { out: 'own', prompt: 'a slow push in', video: 'assets/街舞.mp4' },
  }, 'with your own key a wired clip still goes to the model, which says where a web address is needed');
  assert.deepEqual(makeRequest({ ...v, make: 'image', opts: { quality: 'high' } }, inputs, 'still', { refs: 1, qualities: ['low', 'high'] }).args,
    { out: 'still', prompt: 'cold blue dawn\n\na slow push in', ratio: '16:9', quality: 'high', ref: ['assets/a.png'] });
  assert.equal(makeRequest({ ...v, make: 'image' }, inputs, 'still', { refs: 0 }).unused, 2, 'a model that takes no pictures leaves them');
  assert.deepEqual(makeRequest({ ...v, make: 'image', opts: { size: '2k', transparent: true } }, [], 'cut', { sizes: ['1k', '2k'], transparent: true }).args,
    { out: 'cut', prompt: 'a slow push in', ratio: '16:9', size: '2k', transparent: 'true' });
  assert.equal(makeRequest({ ...v, make: 'image', opts: { size: '4k', transparent: true } }, [], 'cut', { sizes: ['1k'] }).args.size, undefined, 'only what the model makes');
  assert.equal(makeRequest({ ...v, opts: { size: '1080p' } }, [], 'push', { sizes: ['720p', '1080p'] }).args.resolution, '1080p');
  /* a GIF of so many frames, an SVG, and a picture redrawn where a mask or a markup says, as the model makes them */
  const gpt = { formats: ['png', 'gif', 'svg'], mask: true, markup: true };
  const still = [{ from: 'p', path: 'assets/a.png', media: 'image' as const }];
  assert.deepEqual(makeRequest({ ...v, make: 'image', opts: { format: 'gif', gifFrames: 6, frameMs: 120 } }, [], 'g', gpt).args, { out: 'g', prompt: 'a slow push in', ratio: '16:9', format: 'gif', frames: '6', 'frame-ms': '120' });
  assert.equal(makeRequest({ ...v, make: 'image', opts: { format: 'gif' } }, [], 'g', { refs: 4 }).args.format, undefined, 'only a model that makes GIFs');
  assert.equal(makeRequest({ ...v, make: 'image', opts: { mask: 'assets/mask.png' } }, still, 'r', gpt).args.mask, 'assets/mask.png');
  assert.equal(makeRequest({ ...v, make: 'image', opts: { mask: 'assets/mask.png' } }, [], 'r', gpt).args.mask, undefined, 'a mask goes with the picture it redraws');
  assert.equal(makeRequest({ ...v, make: 'image', opts: { markup: 'assets/m.png' } }, still, 'r', gpt).args.markup, 'assets/m.png');
  assert.deepEqual(readCanvasDoc({ nodes: [{ id: 'n', x: 0, y: 0, make: 'image', opts: { format: 'gif', gifFrames: 6, mask: 'assets/mask.png' } }], edges: [] }).nodes[0]!.opts, { format: 'gif', gifFrames: 6, mask: 'assets/mask.png' });
  assert.match(makeName({ ...v, prompt: 'A slow push-in, at dawn!' }, 36), /^a-slow-push-in-10$/);
  assert.match(makeName({ ...v, prompt: '黎明' }, 1296), /^video-100$/);
  /* two made in the same moment never share a name (a file each); a preset names it when its words do not */
  assert.notEqual(makeName({ ...v, prompt: '' }, 1296), makeName({ ...v, prompt: '' }, 1296));
  assert.match(makeName({ ...v, prompt: '', preset: 'fullBody' }, 46656), /^full-body-1000$/);
});

test('a shape a model offers is kept, auto included; one it does not takes the nearest numeric shape', () => {
  const offered = { ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9', 'auto'] };
  assert.equal(ratioOf('auto', offered), 'auto');
  assert.equal(ratioOf('4:3', offered), '4:3');
  assert.equal(ratioOf('5:4', offered), '4:3', '5:4 is nearer 4:3 than 1:1');
  assert.equal(ratioOf('5:4', { ratios: ['auto', '1:1', '16:9'] }), '1:1', 'auto is not measured as a number');
  assert.equal(ratioOf('auto', { ratios: ['auto'] }), 'auto', 'a model that only says auto');
  assert.equal(ratioOf(undefined, offered), '16:9', 'the usual shape when none is asked');
  assert.equal(ratioOf(undefined, { ratios: ['auto'] }), 'auto', 'a model that only says auto keeps auto');
});

test('a node is stale when what it would be asked is not what it made the one shown from', () => {
  const node = { id: 'v', x: 0, y: 0, make: 'image' as const, prompt: 'dawn', path: 'assets/image/a.png', versions: ['assets/image/a.png'] };
  const inputs = [{ from: 'n', text: 'cold' }];
  const made = { ...node, made: inputsKey(node, inputs) };
  assert.equal(isStale(made, inputs), false);
  assert.equal(isStale(made, [{ from: 'n', text: 'warm' }]), true);
  assert.equal(isStale({ ...made, prompt: 'dusk' }, inputs), true);
  /* said on the node only when what is wired in changed: its own words and settings changed, the person knows */
  assert.equal(inputsChanged({ ...made, prompt: 'dusk' }, inputs), false);
  assert.equal(inputsChanged(made, [{ from: 'n', text: 'warm' }]), true);
  assert.equal(inputsChanged({ ...made, made: 'abc' }, [{ from: 'n', text: 'warm' }]), false, 'a key from before, of one part: not said');
  assert.equal(isStale({ ...node }, []), false, 'nothing known it was made from');
});

test('a node made and left as it is is not stale, whatever its service was asked in its place', () => {
  const still = { from: 'p', path: 'assets/a.png', media: 'image' as const };
  const now = { nameOf: () => 'Mia', sizeOf: () => ({ w: 1080, h: 1920 }), spec: { frames: true, refs: 4 }, voice: 'anna' };
  const node = { id: 'v', x: 0, y: 0, prompt: 'dawn', path: 'assets/v', versions: ['assets/v'] };
  const clip = { ...node, make: 'video' as const, opts: { sec: 5, mode: 'first' as const } };
  const named = { ...node, make: 'image' as const, prompt: '@Mia at dawn' };
  const voice = { ...node, make: 'tts' as const };
  assert.deepEqual(askedNode(clip, [still], now).opts, { sec: 5, mode: 'first', ratio: '9:16' });
  assert.equal(askedNode(named, [still], now).prompt, 'Mia (reference picture 1) at dawn');
  assert.deepEqual(askedNode(voice, [], now).opts, { voice: 'anna' });
  assert.deepEqual(askedNode({ ...clip, opts: { ...clip.opts, ratio: '1:1' } }, [still], now).opts, { sec: 5, mode: 'first', ratio: '1:1' }, 'a shape picked is kept');
  for (const [n, inputs, old] of [
    [clip, [still], '17wl81c-wre0cn'], [named, [still], '8wzvht-wre0cn'], [voice, [], '1a7jxsm-w7k42t'],
  ] as const) {
    const stale = (x: CanvasDoc['nodes'][number], into: Parameters<typeof isStale>[1] = inputs) => isStale(x, into, askedNode(x, into, now));
    /* the key kept now, and the one 0.5.5 kept */
    for (const made of [inputsKey(n, inputs), old]) {
      const kept = { ...n, made };
      assert.equal(stale(kept), false);
      assert.equal(stale({ ...kept, prompt: 'dusk' }), true, 'its words changed');
      assert.equal(stale({ ...kept, model: 'other' }), true, 'its model changed');
      assert.equal(stale(kept, [{ ...still, path: 'assets/b.png' }]), true, 'what is wired in changed');
    }
  }
});

test('a node is not stale for its board being saved and opened again', () => {
  /* the settings in the order they were picked, one of them off again */
  const node = { id: 'v', x: 0, y: 0, make: 'video' as const, prompt: 'dawn', path: 'v.mp4', versions: ['v.mp4'], opts: { mode: 'first' as const, ratio: '9:16', count: 1, transparent: false } };
  const [opened] = readCanvasDoc({ nodes: [{ ...node, made: inputsKey(node, []) }], edges: [] }).nodes;
  assert.equal(isStale(opened!, []), false);
  assert.equal(isStale({ ...opened!, opts: { ...opened!.opts, ratio: '1:1' } }, []), true);
});

test('a planned length and a character orientation are kept when the board is saved and opened again', () => {
  const node = { id: 'v', x: 0, y: 0, make: 'video' as const, prompt: '', path: 'v.mp4', versions: ['v.mp4'], opts: { targetSeconds: 60, orientation: 'video' as const } };
  const [opened] = readCanvasDoc({ nodes: [{ ...node, made: inputsKey(node, []) }], edges: [] }).nodes;
  assert.deepEqual(opened!.opts, { targetSeconds: 60, orientation: 'video' });
  assert.equal(isStale(opened!, []), false);
  assert.equal(isStale({ ...opened!, opts: { ...opened!.opts, targetSeconds: 90 } }, []), true);
  assert.equal(isStale({ ...opened!, opts: { ...opened!.opts, orientation: 'image' } }, []), true);
  /* what is not one of them is left out */
  assert.equal(readCanvasDoc({ nodes: [{ ...node, opts: { targetSeconds: '60', orientation: 'sideways' } }], edges: [] }).nodes[0]!.opts, undefined);
});

test('a new edge goes after the others into its node; one can be put first', () => {
  const doc = { nodes: [], edges: [{ id: 'a', from: 'x', to: 'v', order: 0 }, { id: 'b', from: 'y', to: 'v', order: 1 }, { id: 'c', from: 'z', to: 'w' }] };
  assert.equal(nextOrder(doc, 'v'), 2);
  assert.equal(nextOrder(doc, 'w'), 0);
  assert.deepEqual(reorder(doc, 'v', 'b').map((e) => [e.id, e.order]), [['a', 1], ['b', 0], ['c', undefined]]);
});

test('what a node made is its newest version, shown', () => {
  assert.deepEqual(withVersion({ versions: ['a', 'b'], path: 'a', made: 'k1' }, { path: 'c', made: 'k2' }), { versions: ['a', 'b', 'c'], path: 'c', made: 'k2' });
  assert.deepEqual(withVersion({}, { path: 'a', made: 'k' }), { versions: ['a'], path: 'a', made: 'k' });
});

test('a receipt is read past the lines a service says while it works', () => {
  assert.deepEqual(receiptOf('Taking the background out on this computer with BiRefNet Lite…\n{\n "src": "assets/a-cutout.png"\n}'), { src: 'assets/a-cutout.png' });
  assert.deepEqual(receiptOf('{"src":"assets/b.png"}'), { src: 'assets/b.png' });
});

test('a node read back keeps the style, the camera move and the camera picked for it', () => {
  const doc = readCanvasDoc({ nodes: [{ id: 'a', x: 0, y: 0, make: 'image', prompt: '', opts: { ratio: '1:1', style: 'anime', effect: 'orbit', camera: 'film35|auto|18|2_8' } }], edges: [] });
  assert.deepEqual(doc.nodes[0]!.opts, { ratio: '1:1', style: 'anime', effect: 'orbit', camera: 'film35|auto|18|2_8' });
});

test('a board changed here and by an agent meanwhile merges by node: each side keeps what only it changed, the person\'s stands where both did', () => {
  const base: CanvasDoc = { nodes: [{ id: 'a', x: 0, y: 0, text: 'one' }, { id: 'b', x: 400, y: 0, text: 'two' }, { id: 'g', x: 0, y: 400, group: 'Shots', color: 'gray' }, { id: 'c', x: 10, y: 10, parent: 'g', text: 'in it' }], edges: [{ id: 'e', from: 'a', to: 'b' }] };
  /* the person moved a, rewrote b and took the group away (and what was in it with it) */
  const ours: CanvasDoc = { nodes: [{ id: 'a', x: 50, y: 0, text: 'one' }, { id: 'b', x: 400, y: 0, text: 'two, again' }], edges: [{ id: 'e', from: 'a', to: 'b' }] };
  /* an agent rewrote b too, added a note wired from a, and put a node in the group */
  const theirs: CanvasDoc = { nodes: [...base.nodes.map((n) => (n.id === 'b' ? { ...n, text: 'the agent\'s' } : n)), { id: 'n', x: 0, y: 800, text: 'new' }, { id: 'd', x: 20, y: 20, parent: 'g', text: 'also in it' }],
    edges: [...base.edges, { id: 'f', from: 'a', to: 'n' }] };
  const merged = mergeCanvasDocs(base, ours, theirs);
  assert.deepEqual(merged.nodes.map((n) => n.id), ['a', 'b', 'n', 'd']);
  assert.equal(merged.nodes[0]!.x, 50);
  assert.equal(merged.nodes[1]!.text, 'two, again', 'both changed it: the person\'s');
  assert.equal(merged.nodes[3]!.parent, undefined, 'its group is gone: in none');
  assert.deepEqual(merged.edges.map((e) => e.id), ['e', 'f']);
  /* nothing changed on one side: the other's whole */
  assert.equal(canvasKey(mergeCanvasDocs(base, base, theirs)), canvasKey(readCanvasDoc(theirs)));
  assert.equal(canvasKey(mergeCanvasDocs(base, ours, base)), canvasKey(readCanvasDoc(ours)));
});

test('a cloned voice made on the board speaks in a voice-over wired from it', () => {
  const doc: CanvasDoc = {
    nodes: [
      { id: 'rec', x: 0, y: 0, path: 'assets/me.wav' },
      { id: 'c', x: 0, y: 0, make: 'tts', preset: 'clone', prompt: '', opts: { text: 'Hello there', voice: 'my:abc', voiceName: 'Me' }, path: 'assets/clone/x.mp3', versions: ['assets/clone/x.mp3'] },
      { id: 't', x: 0, y: 0, make: 'tts', prompt: '' },
      { id: 't2', x: 0, y: 0, make: 'tts', prompt: '', opts: { voice: 'en-US-1' } },
    ],
    edges: [{ id: 'e1', from: 'rec', to: 'c' }, { id: 'e2', from: 'c', to: 't' }, { id: 'e3', from: 'c', to: 't2' }],
  };
  const media = (p: string) => (p.endsWith('.mp3') || p.endsWith('.wav') ? 'audio' as const : null);
  const into = inputsOf(doc, 't', media);
  assert.equal(into.length, 1);
  assert.equal(wiredVoice(into), 'my:abc');
  const t = doc.nodes[2] as Extract<CanvasDoc['nodes'][number], { make: unknown }>;
  const asked = askedNode(t, into, { nameOf: () => '', sizeOf: () => undefined, voice: 'en-US-1' });
  assert.equal(asked.opts?.voice, 'my:abc');
  const req = makeRequest(t, into, 'say', undefined);
  assert.deepEqual(req, { verb: 'tts', args: { out: 'say', text: '', voice: 'my:abc' }, unused: 0 });
  /* a voice picked on the node wins over the one wired in */
  const picked = inputsKey(t, into);
  const own = makeRequest({ ...t, opts: { voice: 'en-US-1' } }, into, 'say', undefined);
  assert.equal(own.args.voice, 'en-US-1');
  assert.equal(own.unused, 1);
  assert.notEqual(picked, inputsKey({ ...t, opts: { voice: 'en-US-1' } }, into));
});

test('a board keeps the preview text and the cloned voice a clone node carries', () => {
  const doc = readCanvasDoc({ nodes: [{ id: 'c', x: 0, y: 0, make: 'tts', preset: 'clone', opts: { text: 'Hello', voice: 'my:abc', voiceName: 'Me', bogus: 1 }, versions: ['assets/a.mp3'], path: 'assets/a.mp3' }], edges: [] });
  const c = doc.nodes[0] as Extract<CanvasDoc['nodes'][number], { make: unknown }>;
  assert.deepEqual(c.opts, { text: 'Hello', voice: 'my:abc', voiceName: 'Me' });
  /* the voice the clone made is kept on the node when it lands, and counts as asked for */
  const landed = withVersion({ ...c, opts: { text: 'Hello' } }, { path: 'assets/a.mp3', made: 'k', opts: { voice: 'my:abc', voiceName: 'Me' } });
  assert.deepEqual(landed.opts, { text: 'Hello', voice: 'my:abc', voiceName: 'Me' });
  assert.equal(landed.path, 'assets/a.mp3');
});

test('a designed voice made on the board speaks in a voice-over wired from it, and a board keeps its description and preview text', () => {
  const doc: CanvasDoc = {
    nodes: [
      { id: 'd', x: 0, y: 0, make: 'tts', preset: 'design', prompt: '', opts: { describe: 'A warm young female voice', text: 'Hello there', voice: 'my:def', voiceName: 'Warm' }, path: 'assets/audio/design/x.mp3', versions: ['assets/audio/design/x.mp3'] },
      { id: 't', x: 0, y: 0, make: 'tts', prompt: '' },
    ],
    edges: [{ id: 'e1', from: 'd', to: 't' }],
  };
  const media = (p: string) => (p.endsWith('.mp3') ? 'audio' as const : null);
  const into = inputsOf(doc, 't', media);
  assert.equal(into.length, 1);
  assert.equal(wiredVoice(into), 'my:def');
  const t = doc.nodes[1] as Extract<CanvasDoc['nodes'][number], { make: unknown }>;
  const asked = askedNode(t, into, { nameOf: () => '', sizeOf: () => undefined, voice: 'en-US-1' });
  assert.equal(asked.opts?.voice, 'my:def');
  const req = makeRequest(t, into, 'say', undefined);
  assert.deepEqual(req, { verb: 'tts', args: { out: 'say', text: '', voice: 'my:def' }, unused: 0 });
  const read = readCanvasDoc({ nodes: [{ id: 'd', x: 0, y: 0, make: 'tts', preset: 'design', opts: { describe: 'A warm young female voice', text: 'Hello', voice: 'my:def', voiceName: 'Warm', bogus: 1 }, versions: ['assets/a.mp3'], path: 'assets/a.mp3' }], edges: [] });
  const d = read.nodes[0] as Extract<CanvasDoc['nodes'][number], { make: unknown }>;
  assert.deepEqual(d.opts, { describe: 'A warm young female voice', text: 'Hello', voice: 'my:def', voiceName: 'Warm' });
});

test('a clone node keeps the recording uploaded on it; switched to another kind, it is kept but never sent', () => {
  const read = readCanvasDoc({ nodes: [{ id: 'c', x: 0, y: 0, make: 'tts', preset: 'clone', opts: { text: 'Hello', sample: 'assets/upload/me.wav' } }], edges: [] });
  const c = read.nodes[0] as Extract<CanvasDoc['nodes'][number], { make: unknown }>;
  assert.equal(c.opts?.sample, 'assets/upload/me.wav');
  for (const make of ['tts', 'music', 'sfx'] as const) {
    const switched = { ...c, make, preset: undefined, prompt: 'words', opts: { ...c.opts, voice: 'v' } };
    const req = makeRequest(switched, [], 'out', undefined);
    assert.ok(!JSON.stringify(req.args).includes('me.wav'), `${make} is not sent the clone's recording`);
    assert.equal(req.unused, 0);
  }
});

test('names saved untranslated by an earlier version are said in words again; others are left as they are', () => {
  const words: Record<string, string> = { 'plugin.canvas.canvas.presets.names.design': '音色设计' };
  const t = (key: string) => words[key] ?? key;
  const doc = readCanvasDoc({ nodes: [
    { id: 'a', x: 0, y: 0, text: 'x', title: 'plugin.canvas.canvas.presets.names.design_转为文字' },
    { id: 'b', x: 0, y: 0, make: 'tts', title: 'plugin.canvas.canvas.presets.names.design_转为文字_语音 2' },
    { id: 'c', x: 0, y: 0, make: 'tts', title: 'plugin.canvas.canvas.presets.names.unknown_x' },
    { id: 'd', x: 0, y: 0, text: 'y', title: '旁白' },
  ], edges: [] });
  const fixed = repairNames(doc, t);
  assert.deepEqual(fixed.nodes.map((n) => n.title), ['音色设计_转为文字', '音色设计_转为文字_语音 2', 'plugin.canvas.canvas.presets.names.unknown_x', '旁白']);
  const clean = readCanvasDoc({ nodes: [{ id: 'd', x: 0, y: 0, text: 'y', title: '旁白' }], edges: [] });
  assert.equal(repairNames(clean, t), clean, 'nothing to put right: the same board');
});

test('a note read aloud is said without its Markdown marks or a transcript\'s times', () => {
  assert.equal(spokenText('# 第一幕\n\n**你好**，*世界*。\n\n- 第一点\n- [x] 第二点\n1. 第三点\n\n> 引用的话\n\n[链接文字](https://x.y) ![图](a.png)\n\n---\n\n`代码`'),
    '第一幕\n\n你好，世界。\n\n第一点\n第二点\n第三点\n\n引用的话\n\n链接文字\n\n代码');
  assert.equal(spokenText('[00:00.0 – 00:01.8] First line.\n[1:02:05.4 – 1:02:07.0] Second line.'), 'First line.\nSecond line.');
  assert.equal(spokenText('<p style="text-align: center">居中 &amp; <u>下划线</u></p>'), '居中 & 下划线');
  assert.equal(spokenText('价格 5 \\* 3 \\# 号，a*b 不变'), '价格 5 * 3 # 号，a*b 不变');
  assert.equal(spokenText('2026 年 3 月'), '2026 年 3 月');
});

test('a voice-over made from a note wired in speaks its words, not its marks', () => {
  const node = { id: 's', make: 'tts' as const, x: 0, y: 0, prompt: '' };
  const req = makeRequest(node, [{ from: 'n', text: '## 旁白\n\n**欢迎**来到 OpenFilm。' }], 'say', undefined);
  assert.deepEqual(req.args, { out: 'say', text: '旁白\n\n欢迎来到 OpenFilm。', voice: '' });
});

test('the file a run made is read from its receipt, a designed voice\'s preview (`trial_audio`) too', () => {
  assert.equal(madePath({ src: 'assets/a.mp4' }), 'assets/a.mp4');
  assert.equal(madePath({ images: [{ src: 'assets/p.png' }] }), 'assets/p.png');
  assert.equal(madePath({ voice_id: 'v', demo_audio: 'assets/audio/clone/c.mp3' }), 'assets/audio/clone/c.mp3');
  assert.equal(madePath({ voice_id: 'v', trial_audio: 'assets/audio/design/d.mp3', voice: 'my:1' }), 'assets/audio/design/d.mp3');
  assert.equal(madePath({ voice_id: 'v' }), undefined);
  assert.equal(madePath({ src: '', images: [] }), undefined);
});

test('only an mp3, m4a or wav recording is a voice to clone; an mp4 or other sound is not', () => {
  for (const ok of ['assets/upload/me.mp3', 'a/B.M4A', 'x.wav']) assert.ok(isCloneSample(ok), ok);
  for (const no of ['assets/upload/me.mp4', 'a.mov', 'b.aac', 'c.flac', 'd.ogg', 'wav', 'e.wav.mp4']) assert.ok(!isCloneSample(no), no);
});

test('an audio node wired with something else gives no voice', () => {
  const doc: CanvasDoc = { nodes: [{ id: 'rec', x: 0, y: 0, path: 'assets/me.wav' }], edges: [] };
  const media = () => 'audio' as const;
  assert.equal(wiredVoice(inputsOf(doc, 'rec', media)), undefined);
  const plain = makeRequest({ id: 't', x: 0, y: 0, make: 'tts', prompt: 'hi' } as Extract<CanvasDoc['nodes'][number], { make: 'tts' }>, [{ from: 'rec', path: 'assets/me.wav', media: 'audio' }], 'say');
  assert.equal(plain.args.voice, '');
  assert.equal(plain.unused, 1);
});

test('a sound node switched to another kind takes only what that kind uses: no voice made or chosen crosses into a clone or design', () => {
  const tts = { voice: 'en-US-1', voiceName: 'Ada', sec: 8 };
  assert.deepEqual(switchSound(tts, 'tts', 'clone'), { sec: 8 }, 'a chosen voice is not a voice made');
  assert.deepEqual(switchSound(tts, 'tts', 'music'), tts, 'between voice-over, music and sound effects it stays');
  const clone = { text: 'Hello', sample: 'assets/upload/me.wav', voice: 'my:abc', voiceName: 'Me' };
  assert.equal(switchSound(clone, 'clone', 'tts'), undefined, 'a voice-over is not given the clone\'s voice, line or recording');
  assert.deepEqual(switchSound(clone, 'clone', 'design'), { text: 'Hello' }, 'the preview line goes between the two');
  const design = { describe: 'A warm voice', text: 'Hi', voice: 'my:def' };
  assert.deepEqual(switchSound(design, 'design', 'clone'), { text: 'Hi' });
  assert.equal(switchSound(design, 'design', 'design'), design, 'the same kind: as it is');
  assert.equal(switchSound(undefined, 'tts', 'clone'), undefined);
  /* switched, a node is not ready, and wires no voice on */
  const doc: CanvasDoc = { nodes: [{ id: 'c', x: 0, y: 0, make: 'tts', preset: 'clone', prompt: '', opts: switchSound(tts, 'tts', 'clone'), path: 'assets/vo/a.mp3' },
    { id: 't', x: 0, y: 0, make: 'tts', prompt: '' }], edges: [{ id: 'e', from: 'c', to: 't' }] };
  assert.equal(wiredVoice(inputsOf(doc, 't', () => 'audio')), undefined);
});

test('what a run made lands only on a node still of its kind', () => {
  assert.equal(madeFits({ preset: 'clone' }, 'clone'), true);
  assert.equal(madeFits({ preset: 'design' }, 'clone'), false);
  assert.equal(madeFits({}, 'clone'), false, 'switched to a voice-over meanwhile');
  assert.equal(madeFits({}, 'tts'), true);
  assert.equal(madeFits({ preset: 'clone' }, 'tts'), false, 'switched to a clone meanwhile');
  assert.equal(madeFits({ preset: 'erase' }, 'erase'), true);
});

test('a voice-over is stale once the voice wired into it changes, though the file wired is the same', () => {
  const t = { id: 't', x: 0, y: 0, make: 'tts' as const, prompt: 'Hi' };
  const a = [{ from: 'c', path: 'assets/audio/clone/x.mp3', media: 'audio' as const, voice: 'my:abc' }];
  const b = [{ ...a[0]!, voice: 'my:def' }];
  const kept = { ...t, path: 'assets/audio/vo/t.mp3', made: inputsKey(t, a) };
  assert.equal(isStale(kept, a), false);
  assert.equal(isStale(kept, b), true, 'another voice');
  /* a file wired with no voice keys as it always did */
  const plain = [{ from: 'r', path: 'assets/me.wav', media: 'audio' as const }];
  assert.equal(inputsKey(t, plain).split('-')[1], inputsKey(t, [{ ...plain[0]!, voice: '' }]).split('-')[1]);
});

test('a board merged with an agent\'s keeps the agent\'s rename of a title that was repaired here', () => {
  const words: Record<string, string> = { 'plugin.canvas.canvas.presets.names.clone': '音色复刻' };
  const t = (key: string) => words[key] ?? key;
  const raw = readCanvasDoc({ nodes: [{ id: 'a', x: 0, y: 0, make: 'tts', preset: 'clone', title: 'plugin.canvas.canvas.presets.names.clone' }, { id: 'b', x: 0, y: 0, text: 'x' }], edges: [] });
  const mine = repairNames(raw, t);
  const moved = { ...mine, nodes: mine.nodes.map((n) => (n.id === 'b' ? { ...n, x: 40 } : n)) };
  const theirs = { ...raw, nodes: raw.nodes.map((n) => (n.id === 'a' ? { ...n, title: '旁白音色' } : n)) };
  const merged = mergeCanvasDocs(repairNames(raw, t), moved, repairNames(theirs, t));
  assert.equal(merged.nodes.find((n) => n.id === 'a')?.title, '旁白音色', 'the repair here is not the person\'s change');
  assert.equal(merged.nodes.find((n) => n.id === 'b')?.x, 40);
});

test('a single group wire follows member changes, preserves explicit inputs and survives ungrouping', () => {
  const target = { id: 'v', x: 500, y: 0, make: 'video' as const, path: 'video.mp4' };
  const doc: CanvasDoc = { nodes: [
    { id: 'g', x: 0, y: 0, group: 'References' },
    { id: 'a', x: 200, y: 0, parent: 'g', path: 'a.png' },
    { id: 'b', x: 0, y: 0, parent: 'g', path: 'b.png' },
    { id: 'c', x: 0, y: 200, parent: 'g', text: 'a quiet street' },
    target,
  ], edges: [{ id: 'group', from: 'g', to: 'v', order: 0 }] };
  const inputs = () => inputsOf(doc, 'v', () => 'image');
  assert.deepEqual(inputs().map((i) => i.from), ['a', 'b', 'c']);
  const made = { ...target, made: inputsKey(target, inputs()) };
  doc.nodes.push({ id: 'd', x: 0, y: 400, parent: 'g', make: 'image' });
  assert.deepEqual(wireSources(doc, 'v').map(({ node }) => node.id), ['a', 'b', 'c', 'd']);
  doc.nodes.at(-1)!.path = 'd.png';
  assert.ok(inputsChanged(made, inputs()));
  delete doc.nodes[2]!.parent;
  assert.deepEqual(inputs().map((i) => i.from), ['a', 'c', 'd']);
  doc.edges.push({ id: 'single', from: 'a', to: 'v', order: 1 });
  const before = inputs();
  assert.deepEqual(before.map((i) => i.from), ['c', 'd', 'a']);
  assert.deepEqual(makeRequest(target, before, 'take', { refs: 3 }).args['input-reference'], ['d.png', 'a.png']);
  doc.edges = separateGroupEdges(doc, new Set(['g']));
  doc.nodes.shift();
  assert.deepEqual(inputs(), before);
  assert.equal(doc.edges.length, 3);
  assert.equal(doc.edges[2]!.id, 'single');
});

test('a group cannot feed its destination back into itself, even on an imported board', () => {
  const doc = readCanvasDoc({ nodes: [
    { id: 'g', x: 0, y: 0, group: 'References' },
    { id: 't', x: 0, y: 0, parent: 'g', text: 'target' },
  ], edges: [{ id: 'e', from: 'g', to: 't' }] });
  assert.deepEqual(wireSources(doc, 't'), []);
});

test('ComfyUI audio keeps the workflow voice and duration when switching models', () => {
  const base = { id: 'sound', x: 0, y: 0, prompt: 'Welcome', opts: { sec: 30, voice: 'other-service' } };
  const speech = { ...base, make: 'tts' as const };
  assert.deepEqual(makeRequest(speech, [], 'intro', { workflowAudio: true }).args, { out: 'intro', text: 'Welcome' });
  assert.equal(makeRequest(speech, [], 'intro').args.voice, 'other-service');
  assert.deepEqual(makeRequest({ ...base, make: 'music' }, [], 'theme', { workflowAudio: true }).args, { out: 'theme', prompt: 'Welcome' });
});

test('a music model with no length setting is asked for none, and takes the song\'s own words or no voice as its spec says', () => {
  const minimax = { untimed: true, promptMax: 2000, lyrics: true, instrumental: true };
  const node = { id: 'm', x: 0, y: 0, make: 'music' as const, prompt: '独立民谣, 忧郁', opts: { sec: 60 } };
  /* the length remembered on the node is not sent: a track is as long as the model makes it */
  assert.deepEqual(makeRequest(node, [], 'theme', minimax).args, { out: 'theme', prompt: '独立民谣, 忧郁' });
  assert.equal(makeRequest(node, [], 'theme').args.sec, '60', 'a model that says nothing keeps the length asked');
  /* own lyrics: the note wired in is the song, not the prompt; the words written on the node are added after it */
  const note = { from: 'n', edge: 'e', text: '[Verse]\n街灯微亮晚风轻抚' };
  const own = makeRequest({ ...node, opts: { songWords: 'lyrics' as const, lyrics: '[Chorus]\n推开木门香气弥漫' } }, [note], 'song', minimax);
  assert.deepEqual(own.args, { out: 'song', prompt: '独立民谣, 忧郁', lyrics: '[Verse]\n街灯微亮晚风轻抚\n\n[Chorus]\n推开木门香气弥漫' });
  assert.deepEqual(makeRequest({ ...node, opts: { songWords: 'lyrics' } }, [note], 'song', minimax).args, { out: 'song', prompt: '独立民谣, 忧郁', lyrics: '[Verse]\n街灯微亮晚风轻抚' });
  assert.deepEqual(makeRequest({ ...node, opts: { songWords: 'lyrics', lyrics: '[Chorus]\n推开木门香气弥漫' } }, [], 'song', minimax).args, { out: 'song', prompt: '独立民谣, 忧郁', lyrics: '[Chorus]\n推开木门香气弥漫' });
  const none = makeRequest({ ...node, opts: { songWords: 'lyrics' } }, [], 'song', minimax);
  assert.match(none.error ?? '', /needs the song's words/);
  assert.equal('lyrics' in none.args, false);
  /* no voice: the notes wired in still describe the music, as they do when the words are written from the prompt */
  const quiet = makeRequest({ ...node, opts: { songWords: 'instrumental' } }, [note], 'piano', minimax);
  assert.deepEqual(quiet.args, { out: 'piano', prompt: '[Verse]\n街灯微亮晚风轻抚\n\n独立民谣, 忧郁', instrumental: 'true' });
  /* the voice it is sung in, where the model takes one (Mureka): a song with its own words only */
  const mureka = { ...minimax, promptMax: 1024, singer: true };
  assert.deepEqual(makeRequest({ ...node, opts: { songWords: 'lyrics', lyrics: 'words', singer: 'female' } }, [], 'song', mureka).args, { out: 'song', prompt: '独立民谣, 忧郁', lyrics: 'words', singer: 'female' });
  assert.equal('singer' in makeRequest({ ...node, opts: { songWords: 'lyrics', lyrics: 'words', singer: 'male' } }, [], 'song', minimax).args, false, 'a model that takes no voice is not asked for one');
  assert.equal('singer' in makeRequest({ ...node, opts: { songWords: 'instrumental', singer: 'male' } }, [], 'piano', mureka).args, false, 'nor is a track with no voice');
  /* what the model does not take is neither asked for nor sent */
  assert.deepEqual(makeRequest({ ...node, opts: { songWords: 'instrumental', lyrics: 'words', sec: 60 } }, [note], 'piano', { lyrics: true }).args, { out: 'piano', prompt: '[Verse]\n街灯微亮晚风轻抚\n\n独立民谣, 忧郁', sec: '60' });
  assert.deepEqual(makeRequest({ ...node, opts: { songWords: 'lyrics', lyrics: 'words' } }, [], 'piano', { untimed: true }).args, { out: 'piano', prompt: '独立民谣, 忧郁' });
  /* the prompt's cap, as the guide's */
  const long = makeRequest({ ...node, prompt: 'x'.repeat(2001) }, [], 'long', minimax);
  assert.match(long.error ?? '', /takes prompts of at most 2000 characters; this one has 2001/);
  /* a saved board keeps the song's words, and they stay with music alone */
  const read = readCanvasDoc({ nodes: [{ id: 'm', x: 0, y: 0, make: 'music', prompt: 'p', opts: { songWords: 'lyrics', lyrics: '[Verse]\nwords' } }], edges: [] }).nodes[0];
  assert.deepEqual(read.opts, { songWords: 'lyrics', lyrics: '[Verse]\nwords' });
  const switched = switchSound({ songWords: 'lyrics', lyrics: 'words', sec: 20 }, 'music', 'sfx');
  assert.deepEqual(switched, { sec: 20 });
  assert.deepEqual(switchSound({ songWords: 'instrumental' }, 'sfx', 'music'), { songWords: 'instrumental' }, 'back on music, the way it was asked is kept');
  assert.deepEqual(switchSound({ songWords: 'instrumental', sec: 20 }, 'music', 'music'), { songWords: 'instrumental', sec: 20 });
});


test('strict video specs refuse what their guide does not take: over caps, missing pictures or clips, unsupported ratios, URL-only files and target seconds', () => {
  const v = { id: 'v', x: 0, y: 0, make: 'video' as const, prompt: 'dawn' };
  const picture = { from: 'a', path: 'assets/a.png', media: 'image' as const };
  const clip = { from: 'c', path: 'assets/c.mp4', media: 'video' as const };
  const h3 = {
    ratios: ['16:9', '9:16'], seconds: [4, 15] as [number, number], defaultSeconds: 5, frames: true, refs: 9, clip: 3, voice: 3, voiceNeedsVisual: true,
    sizes: ['768p', '2K'], defaultResolution: '768p', modes: ['text', 'omni', 'first', 'firstLast', 'refs'] as const,
    byMode: {
      text: { ratios: ['16:9', '9:16'], defaultRatio: '16:9' },
      first: { ratios: [] }, firstLast: { ratios: [] },
      refs: { ratios: ['16:9', '9:16', 'adaptive'], defaultRatio: 'adaptive' },
      omni: { ratios: ['16:9', '9:16', 'adaptive'], defaultRatio: 'adaptive' },
    },
  };
  assert.deepEqual(makeRequest({ ...v }, [], 'h3', h3).args, { out: 'h3', prompt: 'dawn', duration: '5', 'aspect-ratio': '16:9' });
  assert.deepEqual(makeRequest({ ...v }, [picture], 'h3', h3).args,
    { out: 'h3', prompt: 'dawn', duration: '5', 'input-reference': ['assets/a.png'], 'aspect-ratio': 'adaptive' });
  assert.deepEqual(makeRequest({ ...v, opts: { mode: 'first', ratio: '16:9' } }, [picture], 'h3', h3).args,
    { out: 'h3', prompt: 'dawn', duration: '5', 'first-frame': 'assets/a.png' }, 'a board that asks for frames sends no ratio');
  const tooMany = Array.from({ length: 10 }, (_, i) => ({ from: `p${i}`, path: `assets/p${i}.png`, media: 'image' as const }));
  assert.match(makeRequest({ ...v }, tooMany, 'h3', h3).error ?? '', /at most 9 reference pictures/);
  assert.match(makeRequest({ ...v, opts: { ratio: '1:1' } }, [], 'h3', h3).error ?? '', /makes 16:9, 9:16 clips, not 1:1/);
  /* a custom width:height model keeps the asked shape and refuses a malformed one */
  const magi = {
    ratios: ['16:9', '9:16'], defaultRatio: '16:9', customRatios: true, seconds: [4, 30] as [number, number], frames: false, refs: 10, clip: 5, voice: 5,
    promptRequired: true, promptMax: 20, modes: ['text', 'refs', 'omni'] as const,
    byMode: {
      text: { ratios: ['16:9', '9:16'], defaultRatio: '16:9' },
      refs: { ratios: ['16:9', '9:16'], defaultRatio: '16:9', refs: 10, clip: 5, voice: 5 },
      omni: { ratios: ['16:9', '9:16'], defaultRatio: '16:9', refs: 10, clip: 5, voice: 5 },
    },
  };
  assert.equal(makeRequest({ ...v, opts: { ratio: '5:4' } }, [], 'magi', magi).args['aspect-ratio'], '5:4');
  assert.match(makeRequest({ ...v, prompt: 'x'.repeat(21) }, [], 'magi', magi).error ?? '', /at most 20 characters/);
  const weighted = { ...magi, promptWeighted: { ascii: 10, other: 5 } };
  assert.match(makeRequest({ ...v, prompt: 'x'.repeat(11) }, [], 'w', weighted).error ?? '', /英文\/10 \+ 非英文\/5/);
  assert.match(makeRequest({ ...v, opts: { ratio: '0:5' } }, [], 'magi', magi).error ?? '', /width:height/);
  /* target seconds instead of a length: omitted unless asked, and checked within 30 to 2700 */
  const motion = {
    ratios: ['16:9', '9:16'], defaultRatio: '16:9', untimed: true, targetSeconds: [30, 2700] as [number, number], frames: false, refs: 20, clip: 1,
    promptRequired: true, modes: ['text', 'refs', 'omni'] as const,
    byMode: {
      text: { ratios: ['16:9', '9:16'], defaultRatio: '16:9' },
      refs: { ratios: ['16:9', '9:16'], defaultRatio: '16:9', refs: 20, clip: 0 },
      omni: { ratios: ['16:9', '9:16'], defaultRatio: '16:9', refs: 20, clip: 1 },
    },
  };
  assert.deepEqual(makeRequest({ ...v, opts: { targetSeconds: 60 } }, [], 'motion', motion).args,
    { out: 'motion', prompt: 'dawn', 'aspect-ratio': '16:9', 'target-seconds': '60' });
  assert.equal('target-seconds' in makeRequest({ ...v }, [], 'motion', motion).args, false);
  assert.equal('duration' in makeRequest({ ...v }, [], 'motion', motion).args, false);
  assert.match(makeRequest({ ...v, opts: { targetSeconds: 10 } }, [], 'motion', motion).error ?? '', /target length is 30 to 2700 seconds/);
  const deck = { from: 'd', path: 'assets/deck.pdf', media: 'file' as const };
  assert.deepEqual(makeRequest({ ...v }, [deck], 'motion-file', motion),
    { verb: 'video', unused: 0, args: { out: 'motion-file', prompt: 'dawn', 'aspect-ratio': '16:9', 'input-reference': ['assets/deck.pdf'] } },
    'Motion takes documents, text and 3D files as its reference files');
  assert.equal(makeRequest({ ...v }, [deck], 'h3-file', h3).unused, 1, 'other video models cannot take a document');
  /* a motion-control model takes a picture and a motion clip together as its source */
  const control = { ratios: [], frames: false, refs: 1, clip: 1, untimed: true, control: true, modes: ['omni'] as const, promptRequired: false, sizes: ['720p', '1080p'] };
  assert.deepEqual(makeRequest({ ...v, opts: { size: '1080p' } }, [picture, clip], 'ctl', control),
    { verb: 'video', unused: 0, args: { out: 'ctl', prompt: 'dawn', resolution: '1080p', 'first-frame': 'assets/a.png', video: 'assets/c.mp4' } });
  assert.match(makeRequest({ ...v }, [picture], 'ctl', control).error ?? '', /needs a motion clip wired in/);
  assert.match(makeRequest({ ...v }, [clip], 'ctl', control).error ?? '', /needs a picture of the person wired in/);
  /* files that must be public web addresses are refused for a run that cannot link them, and taken when it can */
  const wand = {
    ratios: ['16:9', '9:16', 'adaptive'], defaultRatio: 'adaptive', seconds: [4, 15] as [number, number], frames: true, refs: 9, clip: 3, voice: 3,
    voiceNeedsVisual: true, openUrl: ['image', 'video', 'audio'] as ('image' | 'video' | 'audio')[], modes: ['text', 'first', 'firstLast', 'refs', 'omni'] as const,
  };
  assert.match(makeRequest({ ...v }, [picture], 'wand', wand).error ?? '', /needs public web addresses for pictures/);
  assert.match(makeRequest({ ...v }, [clip], 'wand', wand).error ?? '', /needs a public web address for the clip/);
  assert.deepEqual(makeRequest({ ...v }, [picture], 'wand', { ...wand, openUrl: undefined }).args['input-reference'], ['assets/a.png']);
});

test('a way of making a clip takes its own lengths, shapes and defaults, and ratioOf keeps the default shape', () => {
  const spec = {
    ratios: ['16:9'], seconds: [1, 16] as [number, number], defaultSeconds: 5,
    byMode: {
      text: { seconds: [1, 16] as [number, number], ratios: ['16:9', '9:16'], defaultRatio: '16:9' },
      first: { seconds: [3, 16] as [number, number], ratios: [] as string[] },
      refs: { seconds: [0, 10] as [number, number], ratios: ['16:9', '9:16'], defaultRatio: '16:9' },
    },
  };
  assert.deepEqual(lengthRange('video', spec, 'first'), [3, 16]);
  assert.deepEqual(lengthRange('video', spec, 'refs'), [0, 10]);
  assert.deepEqual(lengthRange('video', spec, 'text'), [1, 16]);
  assert.equal(ratioOf(undefined, forMode(spec, 'refs')), '16:9');
  assert.equal(ratioOf(undefined, { ratios: ['16:9', '9:16'], defaultRatio: '9:16' }), '9:16');
  assert.equal(ratioOf(undefined, forMode(spec, 'first')), '16:9');
});
