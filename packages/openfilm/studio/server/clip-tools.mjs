// @ts-check
/**
 * What the canvas does to a clip on this computer, with ffmpeg, free: a part of it cut out (`trim`), its sound alone
 * (`audio`, as MP3: one for each of its sounds, a recording's microphone and computer sound kept apart), its picture
 * cropped to a shape (`crop`), its shots, each a still where the picture cuts (`shots`),
 * another clip joined on after it (`join`: a clip and its continuation, as one), and a long clip split into parts of
 * about one length or size (`split`), each cut placed in the rest after a sentence (`plan` asks where, without cutting).
 * What it makes lands in `assets/`, named after the clip and the tool, never over a file that is there.
 * A recording's words (`transcribe`) are not made here: the speech service set transcribes it (`get asr`), landing
 * its transcript beside it; the words come back.
 *
 *   POST /api/projects/:id/clip-tools  { op, path, from?, to?, ratio?, most?, force? }  →  { paths: [...], times?: [...], text?, lines?, transcript?, skip? }
 *   POST /api/projects/:id/clip-tools  { op: 'split', path, mode: 'duration' | 'size', every, plan? }  →  { paths, times, parts, by, step, skip? }
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { probe } from './derived.mjs';
import { inside, readable } from './files.mjs';
import { HttpError, json, readJson } from './http.mjs';
import { runGet } from './get.mjs';
import { readTranscript, transcriptIsCurrent, transcriptPath } from './transcripts.mjs';

/** the most shots taken from one clip */
const SHOTS_MAX = 24;
/** shots at least this far apart, s */
const SHOT_GAP = 0.7;
/** a picture of a shot at most this wide */
const SHOT_WIDTH = 1280;

/** @param {string[]} args @returns {Promise<string>} its stderr */
function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-hide_banner', '-y', ...args], { maxBuffer: 64 << 20, windowsHide: true }, (error, _stdout, stderr) => {
      if (!error) return resolve(String(stderr));
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return reject(new HttpError(501, 'ffmpeg is not installed'));
      reject(new HttpError(422, String(stderr).trim().split('\n').pop() || error.message));
    });
  });
}

/**
 * A free name for what a tool made of `rel`: `<clip>-<tool>.<ext>`, else `<clip>-<tool>-2.<ext>`, … in assets/, or in
 * assets/.canvas/ for what is only on the way to something (`work`: the shots the agent reads), out of the library.
 */
function freeName(/** @type {string} */ root, /** @type {string} */ rel, /** @type {string} */ tool, /** @type {string} */ ext, /** @type {Set<string>} */ held, work = false) {
  const base = basename(rel, extname(rel));
  for (let k = 1; ; k++) {
    const name = `assets/${work ? '.canvas/' : ''}${base}-${tool}${k > 1 ? `-${k}` : ''}${ext}`;
    const abs = inside(root, name);
    if (existsSync(abs) || taken.has(abs)) continue;
    /* held while it is made: two at once (two conversations trimming one clip) never get one name */
    taken.add(abs);
    held.add(abs);
    return name;
  }
}
/** the names given out whose files are being made (freeName) */
const taken = new Set();

const H264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const AAC = ['-c:a', 'aac', '-b:a', '192k'];
const even = (/** @type {number} */ n) => Math.max(2, Math.floor(n / 2) * 2);

/**
 * @param {string} root the project
 * @param {{ op?: unknown, path?: unknown, from?: unknown, to?: unknown, ratio?: unknown, most?: unknown, work?: unknown, then?: unknown, force?: unknown, mode?: unknown, every?: unknown, plan?: unknown }} body
 * @returns {Promise<ClipMade>}
 */
export async function clipTool(root, body) {
  /** @type {Set<string>} */
  const held = new Set();
  try { return await madeWith(root, body, held); }
  finally { for (const abs of held) taken.delete(abs); }
}

/**
 * What a tool made: its files; for `transcribe`, the words (`text`, plain) and its transcript's lines with their times
 * (`lines`, the recording's own milliseconds, as in its WebVTT); for `split`, where each cut fell (`times`), each part
 * (`parts`, with how the cut after it was placed), what the cuts were placed by (`by`: `sentence`, the transcript's
 * rests; `pause`, its silences; `time`, evenly) and the length each part was kept within (`step`, seconds).
 * @typedef {{ paths: string[], times?: number[], text?: string, lines?: { text: string, startMs: number, endMs: number }[], transcript?: string, skip?: boolean,
 *   parts?: { from: number, to: number, how?: 'sentence' | 'pause' | 'time' }[], by?: 'sentence' | 'pause' | 'time', step?: number }} ClipMade
 */
/** @param {string} root @param {Parameters<typeof clipTool>[1]} body @param {Set<string>} held @returns {Promise<ClipMade>} */
async function madeWith(root, body, held) {
  if (typeof body.path !== 'string') throw new HttpError(400, 'path: the clip');
  const rel = body.path;
  const src = readable(root, rel);
  /* a recording's words: the speech service set transcribes it (`get asr`), the transcript beside it; nothing here
     needs a picture, so it is answered before the picture is asked for */
  if (body.op === 'transcribe') {
    const force = body.force === true;
    const had = !force && await transcriptIsCurrent(root, rel);
    try { await runGet(root, 'asr', { src: rel, ...(force ? { force: true } : {}) }, { yes: true }); }
    catch (e) {
      /** @type {{ code?: unknown, status?: unknown }} */
      const err = /** @type {any} */ (e);
      const message = e instanceof Error ? e.message : String(e);
      if (err?.code === 'not-connected' || err?.status === 401 || /^Not connected here:/.test(message) || /^Turned off by the person:/.test(message)) {
        throw new HttpError(409, message, { code: 'not-connected' });
      }
      if (err?.code === 2) throw new HttpError(400, message);
      throw new HttpError(422, message);
    }
    const read = await readTranscript(root, rel);
    const lines = (read?.lines ?? []).map(({ text, startMs, endMs }) => ({ text, startMs, endMs }));
    return { paths: [], text: lines.map((l) => l.text).join('\n'), lines, transcript: transcriptPath(rel), skip: had };
  }
  const facts = await probe(root, rel);
  if (!facts.width) throw new HttpError(422, `${rel} has no picture`);
  const length = facts.duration ?? 0;
  if (body.op === 'trim') {
    const from = Math.max(0, Number(body.from) || 0);
    const to = Math.min(length || Infinity, Number(body.to) || length);
    if (!(to - from >= 0.1)) throw new HttpError(400, 'from, to: a part at least 0.1 s long');
    const out = freeName(root, rel, 'trim', '.mp4', held);
    /* every sound of it kept, each as it was (a recording may hold several apart) */
    await ffmpeg(['-ss', String(from), '-i', src, '-t', String(to - from), '-map', '0:v:0', '-map', '0:a?', ...H264, ...AAC, inside(root, out)]);
    return { paths: [out] };
  }
  if (body.op === 'audio') {
    if (!facts.audio) throw new HttpError(422, 'no-audio');
    /* MP3: what every service that takes a recording takes (Seedance refuses AAC) */
    const paths = [];
    for (let n = 1; n <= (facts.sounds ?? 1); n++) {
      const out = freeName(root, rel, n > 1 ? `audio-${n}` : 'audio', '.mp3', held);
      await ffmpeg(['-i', src, '-vn', '-map', `0:a:${n - 1}`, '-c:a', 'libmp3lame', '-b:a', '192k', inside(root, out)]);
      paths.push(out);
    }
    return { paths };
  }
  if (body.op === 'crop') {
    const [rw, rh] = String(body.ratio ?? '').split(':').map(Number);
    if (!(rw > 0 && rh > 0)) throw new HttpError(400, 'ratio: w:h');
    const W = facts.width, H = facts.height ?? 0;
    const wide = W / H > rw / rh;
    const w = even(wide ? (H * rw) / rh : W), h = even(wide ? H : (W * rh) / rw);
    const out = freeName(root, rel, `${rw}x${rh}`, '.mp4', held);
    await ffmpeg(['-i', src, '-vf', `crop=${w}:${h}`, '-map', '0:v:0', '-map', '0:a?', ...H264, ...AAC, inside(root, out)]);
    return { paths: [out] };
  }
  if (body.op === 'shots') {
    const most = Math.min(SHOTS_MAX, Math.max(1, Math.round(Number(body.most) || SHOTS_MAX)));
    /* how much each frame changes from the one before (scaled down: only the change counts) */
    const log = await ffmpeg(['-i', src, '-an', '-vf', "scale=320:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score", '-f', 'null', '-']);
    const scores = [...log.matchAll(/pts_time:([\d.]+)[^\n]*\n[^\n]*lavfi\.scene_score=([\d.]+)/g)].map((m) => ({ t: Number(m[1]), s: Number(m[2]) }));
    const times = shotTimes(scores, length, most);
    const dir = freeName(root, rel, 'shots', '', held, body.work === true);
    const abs = inside(root, dir);
    const temp = `${abs}.part`;
    await rm(temp, { recursive: true, force: true });
    await mkdir(temp, { recursive: true });
    try {
      /* each shot's still from its middle, clear of the changes into and out of it */
      for (const [i, t] of times.entries()) {
        const middle = (t + (times[i + 1] ?? length)) / 2;
        await ffmpeg(['-ss', String(Math.min(Math.max(0, length - 0.05), middle)), '-i', src, '-frames:v', '1', '-vf', `scale='min(${SHOT_WIDTH}\\,iw)':-2`, join(temp, `shot-${String(i + 1).padStart(2, '0')}.png`)]);
      }
      await mkdir(dirname(abs), { recursive: true });
      await rename(temp, abs);
      const names = (await readdir(abs)).filter((n) => n.endsWith('.png')).sort();
      return { paths: names.map((n) => `${dir}/${n}`), times: times.slice(0, names.length) };
    } catch (e) {
      await rm(temp, { recursive: true, force: true });
      throw e;
    }
  }
  if (body.op === 'split') {
    const mode = body.mode === 'size' ? 'size' : 'duration';
    const every = Number(body.every);
    if (!(every > 0)) throw new HttpError(400, 'every: how long or how big each part may be');
    /* by size: the clip's own bytes a second say how long a part of that size is (the parts are made again, so it is near) */
    const step = mode === 'size' ? (every * 1048576) / ((await stat(src)).size / length) : every;
    if (!(step > 0)) throw new HttpError(400, 'every: how long or how big each part may be');
    /* at most 200 parts: each is encoded whole, so a smaller step would be hours of work for clips of no length */
    const tooMany = () => new HttpError(400, 'every: too small, more than 200 parts');
    if (length / step > 200) throw tooMany();
    /* where speech rests: after each line of a current transcript (the pause that follows it, its first part), else in
       each silence; nothing, for a clip with no sound or no words made out */
    /** @type {{ sentence: number[], pause: [number, number][] }} */
    const rests = { sentence: [], pause: [] };
    if (await transcriptIsCurrent(root, rel)) {
      const lines = ((await readTranscript(root, rel))?.lines ?? []).filter((l) => l.text.trim() && l.endMs > l.startMs);
      rests.sentence = lines.map((l, i) => {
        const end = l.endMs / 1000;
        const next = lines[i + 1] ? lines[i + 1].startMs / 1000 : end;
        /* the middle of the pause after the sentence, within 0.35 s of its last word: a cut in the quiet, not on a word */
        return next > end ? end + Math.min((next - end) / 2, 0.35) : end;
      });
    }
    if (!rests.sentence.length && facts.audio) {
      /* ffmpeg's silences: under -35 dB for 0.35 s or more */
      const log = await ffmpeg(['-i', src, '-vn', '-sn', '-dn', '-af', 'silencedetect=noise=-35dB:d=0.35', '-f', 'null', '-']);
      const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
      const ends = [...log.matchAll(/silence_end: (-?[\d.]+)/g)].map((m) => Number(m[1]));
      rests.pause = /** @type {[number, number][]} */ (ends.map((end, i) => [Math.max(0, starts[i] ?? 0), end]).filter(([a, b]) => b > a));
    }
    const plan = splitPoints(length, step, rests.sentence, rests.pause);
    /** @type {ClipMade} */
    const answer = { paths: [], times: plan.cuts.map((c) => c.at), parts: plan.parts, by: plan.by, step };
    /* already within: nothing to split, the clip is the one part */
    if (plan.parts.length < 2) return { ...answer, parts: [{ from: 0, to: length }], skip: true };
    if (plan.parts.length > 200) throw tooMany();
    if (body.plan === true) return answer;
    try {
      for (const [i, part] of plan.parts.entries()) {
        const out = freeName(root, rel, `split-${i + 1}`, '.mp4', held);
        answer.paths.push(out);
        await ffmpeg(['-ss', String(part.from), '-i', src, '-t', String(part.to - part.from), '-map', '0:v:0', '-map', '0:a?', ...H264, ...AAC, inside(root, out)]);
      }
      return answer;
    } catch (e) {
      /* all the parts or none: those made before the one that failed go, and what was written of it */
      await Promise.all(answer.paths.map((out) => rm(inside(root, out), { force: true })));
      throw e;
    }
  }
  if (body.op === 'join') {
    if (typeof body.then !== 'string') throw new HttpError(400, 'then: the clip to join on');
    const next = readable(root, body.then);
    const more = await probe(root, body.then);
    /* both at the first's size and rate; one with no sound gets silence, so the joined clip has sound throughout */
    const W = even(facts.width), H = even(facts.height ?? 0), fps = facts.fps || 24;
    const fit = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p`;
    const quiet = (/** @type {number} */ s) => ['-f', 'lavfi', '-t', String(s || 0.1), '-i', 'anullsrc=r=48000:cl=stereo'];
    const sound = (/** @type {boolean} */ has, /** @type {number} */ i, /** @type {number} */ q) => `[${has ? `${i}:a:0` : `${q}:a`}]aresample=48000,aformat=channel_layouts=stereo[a${i}]`;
    const out = freeName(root, rel, 'extended', '.mp4', held);
    await ffmpeg(['-i', src, '-i', next, ...quiet(length), ...quiet(more.duration ?? 0),
      '-filter_complex', `[0:v]${fit}[v0];[1:v]${fit}[v1];${sound(facts.audio, 0, 2)};${sound(more.audio, 1, 3)};[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`,
      '-map', '[v]', '-map', '[a]', ...H264, ...AAC, inside(root, out)]);
    return { paths: [out] };
  }
  throw new HttpError(400, 'op: trim, audio, crop, shots, join, split or transcribe');
}

/**
 * Where a clip is split into parts none longer than `step` seconds. From the start on, what is left is shared evenly
 * among as few parts as it takes, and the next cut moved, within reach of where that falls and never past the step, to
 * the nearest rest after a sentence (`sentences`, seconds) or, where no sentence rests near, to the middle of a silence
 * (`pauses`, each its start and end); else it stays. A cut moved earlier may take one part more; none is ever longer
 * than the step, and none much shorter than an even share. `by` says what the cuts were placed by: `sentence`, `pause`,
 * or `time` (evenly); each part says how the cut after it was placed (`how`; the last part ends with the clip).
 * @param {number} length @param {number} step @param {number[]} sentences @param {[number, number][]} pauses
 * @returns {{ parts: { from: number, to: number, how?: 'sentence' | 'pause' | 'time' }[], cuts: { at: number, how: 'sentence' | 'pause' | 'time' }[], by: 'sentence' | 'pause' | 'time' }}
 */
export function splitPoints(length, step, sentences, pauses) {
  const round = (/** @type {number} */ n) => Math.round(n * 100) / 100;
  /** the place nearest `ideal` that lies from `lo` to `hi`, else null */
  const nearest = (/** @type {number} */ ideal, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number[]} */ places) => {
    /** @type {number | null} */
    let best = null;
    for (const at of places) {
      if (at >= lo && at <= hi && (best == null || Math.abs(at - ideal) < Math.abs(best - ideal))) best = at;
    }
    return best;
  };
  const silences = pauses.map(([a, b]) => (a + b) / 2);
  /** @type {{ at: number, how: 'sentence' | 'pause' | 'time' }[]} */
  const cuts = [];
  /* a part over by less than a frame or two is within the step still */
  for (let from = 0; length - from > step + 0.05;) {
    const share = (length - from) / Math.ceil((length - from - 0.05) / step);
    const ideal = from + share;
    const reach = Math.min(share * 0.35, 8);
    const lo = ideal - reach, hi = Math.min(ideal + reach, from + step);
    /* a sentence's rest first (the middle of the pause after it); a silence where none is near; else where it falls */
    const sentence = nearest(ideal, lo, hi, sentences);
    const at = sentence ?? nearest(ideal, lo, hi, silences);
    cuts.push({ at: round(at ?? ideal), how: at == null ? 'time' : sentence == null ? 'pause' : 'sentence' });
    from = at ?? ideal;
  }
  if (!cuts.length) return { parts: [], cuts, by: 'time' };
  const edges = [0, ...cuts.map((c) => c.at), length];
  /* what the cuts were placed by: the best of them, sentence rests over silences */
  const by = cuts.some((c) => c.how === 'sentence') ? 'sentence' : cuts.some((c) => c.how === 'pause') ? 'pause' : 'time';
  /* each part with how the cut after it was placed; the last ends with the clip */
  return { parts: edges.slice(1).map((to, i) => ({ from: round(edges[i]), to: round(to), ...(cuts[i] ? { how: cuts[i].how } : {}) })), cuts, by };
}

/**
 * Where a clip's shots begin, from how much each frame changes (`s`, ffmpeg's scene score at `t`): its start, then the
 * frames that change far more than the clip's own usual (a cut, or a wipe's or push's peak), the strongest first, at
 * least SHOT_GAP apart. A clip with no such change (one long shot): evenly spaced stills instead.
 * @param {{ t: number, s: number }[]} scores @param {number} length @param {number} most
 */
export function shotTimes(scores, length, most) {
  /* the clip's usual change (its median and median spread: one strong cut does not raise the bar for the others) */
  const middle = (/** @type {number[]} */ v) => { const o = [...v].sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : 0; };
  const usual = middle(scores.map((x) => x.s));
  const spread = middle(scores.map((x) => Math.abs(x.s - usual)));
  const bar = Math.max(0.05, usual + 10 * spread);
  const picked = [0];
  for (const { t } of scores.filter((x) => x.s >= bar).sort((a, b) => b.s - a.s)) {
    if (picked.length >= most) break;
    if (picked.every((p) => Math.abs(p - t) >= SHOT_GAP)) picked.push(t);
  }
  if (picked.length < 2 && length >= 4) {
    const n = Math.min(most, Math.max(3, Math.round(length / 2.5)));
    return Array.from({ length: n }, (_, i) => Math.round(((i * length) / n) * 100) / 100);
  }
  return picked.sort((a, b) => a - b).map((t) => Math.round(t * 100) / 100);
}

/** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {string} root @param {string} rest */
export async function clipToolsRoute(req, res, root, rest) {
  if (rest !== 'clip-tools' || req.method !== 'POST') return false;
  json(res, 200, await clipTool(root, /** @type {any} */ (await readJson(req))));
  return true;
}
