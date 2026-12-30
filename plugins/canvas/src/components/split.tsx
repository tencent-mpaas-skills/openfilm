/**
 * A long clip split into parts on this computer, free: each part kept within a length (seconds) or a size (MB), every
 * cut in the rest after a sentence where speech is made out (a transcript's lines, else the clip's silences). The plan,
 * where each cut falls, is asked as the setting changes and shown on the clip's track and as a list; Enter splits.
 */
import React from 'react';
import { Check, LoaderCircle, Pause, Play } from 'lucide-react';
import { useT, useVideoPlayback } from 'openfilm/studio/react';
import type { MediaSources, ProjectFile as WorkspaceResource } from 'openfilm/studio';
import { tenthsClock } from '../lib/clock';
import { CanvasModal } from './libraries';
import { Filmstrip } from './trim';

export type SplitMode = 'duration' | 'size';
export type SplitHow = 'sentence' | 'pause' | 'time';
/** Where a clip would be cut: each part with how the cut after it was placed, what placed the cuts, the seconds each part is kept within. */
export interface SplitPlan { parts: { from: number; to: number; how?: SplitHow }[]; by: SplitHow; step: number; skip: boolean }

/** what each way asks first */
export const SPLIT_DEFAULTS: Record<SplitMode, string> = { duration: '30', size: '50' };
const clock = tenthsClock;
/** how a cut is drawn, by what placed it: a sentence's rest blue, a silence green, evenly gray */
const CUT_COLOR: Record<SplitHow, string> = { sentence: '#4aa3ff', pause: '#58c08a', time: '#8a8f98' };

export function SplitEditor({ file, sources, frameAt, onClose, onPlan, onSplit }: {
  file: WorkspaceResource;
  sources: MediaSources;
  /** a frame of the clip at a time, for its track */
  frameAt?: (ms: number) => string;
  onClose: () => void;
  /** where the cuts would fall for a setting, nothing made */
  onPlan: (mode: SplitMode, every: number) => Promise<SplitPlan>;
  /** the parts made beside the clip; whether they were */
  onSplit: (mode: SplitMode, every: number) => Promise<boolean>;
}) {
  const t = useT();
  const playback = useVideoPlayback(file, sources);
  const status = playback.message(t);
  const video = React.useRef<HTMLVideoElement>(null);
  const [length, setLength] = React.useState((file.durationMs ?? 0) / 1000);
  const [mode, setMode] = React.useState<SplitMode>('duration');
  const [text, setText] = React.useState(SPLIT_DEFAULTS.duration);
  const [planned, setPlanned] = React.useState<{ mode: SplitMode; every: number; plan: SplitPlan } | null>(null);
  const [failed, setFailed] = React.useState('');
  const [part, setPart] = React.useState<[number, number] | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const partNow = React.useRef(part);
  partNow.current = part;
  const every = Number(text.trim());
  const valid = text.trim() !== '' && Number.isFinite(every) && every > 0;

  /* the plan of the setting as it is: one of an older setting is neither shown nor split by */
  const plan = planned && valid && planned.mode === mode && planned.every === every ? planned.plan : null;
  const planOf = React.useRef(onPlan);
  planOf.current = onPlan;

  /* asked once the person stops changing the setting; an answer to an older setting is dropped */
  React.useEffect(() => {
    setFailed('');
    setPart(null);
    if (!valid) return;
    let dropped = false;
    const ask = setTimeout(() => {
      planOf.current(mode, every).then((got) => { if (!dropped) setPlanned({ mode, every, plan: got }); })
        .catch((e: unknown) => { if (!dropped) setFailed(e instanceof Error ? e.message : String(e)); });
    }, 350);
    return () => { dropped = true; clearTimeout(ask); };
  }, [mode, every, valid, file.path]);

  /* playing keeps to the part picked: round again at its end */
  React.useEffect(() => {
    let frame = 0;
    const tick = () => {
      const v = video.current;
      if (v && partNow.current && !v.paused && v.currentTime >= partNow.current[1]) v.currentTime = partNow.current[0];
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  const listen = (picked: [number, number] | null) => {
    const v = video.current;
    setPart(picked);
    if (v && picked) v.currentTime = picked[0];
  };
  const play = () => {
    const v = video.current;
    if (!v) return;
    if (!v.paused) { v.pause(); return; }
    const first = plan?.parts[0];
    const bounds = part ?? (first ? ([first.from, first.to] as [number, number]) : null);
    if (v && bounds && (v.currentTime < bounds[0] || v.currentTime >= bounds[1] - 0.05)) v.currentTime = bounds[0];
    void v.play().catch(() => {});
  };
  const done = async () => {
    if (busy || !valid || !plan || plan.skip) return;
    setBusy(true);
    try { if (await onSplit(mode, every)) onClose(); } finally { setBusy(false); }
  };
  React.useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.key !== 'Enter' || (event.target as HTMLElement).closest('input, textarea')) return;
      event.preventDefault(); event.stopPropagation(); void done();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const parts = plan?.parts ?? [];
  const pct = (s: number) => `${length ? Math.min(100, Math.max(0, (s / length) * 100)) : 0}%`;
  const way = (how: SplitHow | undefined) => (how ? t(`plugin.canvas.canvas.clipTools.splitHow.${how}`) : '');
  const limit = mode === 'duration' ? t('plugin.canvas.canvas.clipTools.splitEverySeconds') : t('plugin.canvas.canvas.clipTools.splitEveryMB');
  const picked = (m: SplitMode) => `flex h-8 items-center rounded-[8px] px-3 text-[12.5px] transition ${mode === m ? 'bg-[var(--cv-modal)] text-[var(--cv-ink)] shadow-sm' : 'text-[var(--cv-ink-2)] hover:text-[var(--cv-ink)]'}`;

  return (
    <CanvasModal label={t('plugin.canvas.canvas.clipTools.split')} onClose={onClose}>
      <div className="flex items-center gap-3 px-5 pr-16 pt-4">
        <span className="text-[14px] font-semibold">{t('plugin.canvas.canvas.clipTools.split')}</span>
        <span className="text-[12px] text-[var(--cv-ink-3)]">{t('plugin.canvas.canvas.clipTools.splitHint')}</span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <video ref={video} src={playback.src} onError={playback.onError} hidden={Boolean(status)} playsInline preload="auto" className="max-h-full max-w-full rounded-[10px] bg-black"
          onLoadedMetadata={(event) => { const d = event.currentTarget.duration; if (Number.isFinite(d)) setLength(d); }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={play} />
        {status ? <p role="status" className="text-sm text-[var(--cv-ink-3)]">{status}</p> : null}
      </div>
      <div className="px-5 pb-3">
        {/* the clip's track: its parts side by side, each cut a line in the color of what placed it */}
        <div className="relative h-14 touch-none select-none rounded-[10px] bg-[var(--cv-chip)]">
          <Filmstrip length={length} frameAt={frameAt} />
          {parts.map((p, i) => (
            <button key={i} type="button" title={`${clock(p.from)} – ${clock(p.to)}${p.how ? ` · ${way(p.how)}` : ''}`} onClick={() => listen([p.from, p.to])}
              className="absolute inset-y-0 border-l-2 first:border-l-0 last:rounded-r-[10px]" style={{ left: pct(p.from), width: pct(p.to - p.from), borderColor: CUT_COLOR[p.how ?? 'time'] }}>
              <span className={`absolute inset-x-1 bottom-1 truncate text-left text-[11px] tabular-nums text-white drop-shadow ${part && part[0] === p.from ? 'font-semibold' : 'opacity-80'}`}>{i + 1} · {clock(p.to - p.from)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pb-3">
        <div className="flex items-center rounded-[10px] bg-[var(--cv-chip)] p-0.5">
          <button type="button" className={picked('duration')} onClick={() => { setMode('duration'); setText(SPLIT_DEFAULTS.duration); }}>{t('plugin.canvas.canvas.clipTools.splitDuration')}</button>
          <button type="button" className={picked('size')} onClick={() => { setMode('size'); setText(SPLIT_DEFAULTS.size); }}>{t('plugin.canvas.canvas.clipTools.splitSize')}</button>
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-[var(--cv-ink-2)]">{limit}
          <input type="number" inputMode="decimal" min="0" step={mode === 'duration' ? '1' : 'any'} value={text} aria-label={limit}
            onChange={(event) => setText(event.target.value)}
            className="h-8 w-24 rounded-[8px] bg-[var(--cv-chip)] px-2 text-[13px] text-[var(--cv-ink)] outline-none focus:ring-2 focus:ring-[#4aa3ff]" />
        </label>
        <span className="text-[12px] text-[var(--cv-ink-3)]">
          {plan && !plan.skip ? t('plugin.canvas.canvas.clipTools.splitCount').replace('{n}', String(parts.length)) : ''}
          {plan && mode === 'size' ? ` · ${t('plugin.canvas.canvas.clipTools.splitSizeNote')}` : ''}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t !border-[var(--cv-float-line)] px-5 py-3">
        {!valid ? <p className="text-[12.5px] text-[var(--cv-ink-3)]">{t('plugin.canvas.canvas.clipTools.splitInvalid')}</p> : null}
        {failed ? <p role="alert" className="text-[12.5px] text-[#e5564a]">{failed}</p> : null}
        {plan?.skip ? <p className="text-[12.5px] text-[var(--cv-ink-3)]">{t('plugin.canvas.canvas.clipTools.splitTooShort').replace('{n}', `${every}${mode === 'duration' ? t('plugin.canvas.canvas.clipTools.splitUnitSeconds') : ' MB'}`)}</p> : null}
        {plan && !plan.skip ? (
          <table className="w-full border-collapse text-[12.5px]">
            <tbody>
              {parts.map((p, i) => (
                <tr key={i} className={`cursor-pointer hover:bg-[var(--cv-float-hover)] ${part && part[0] === p.from ? 'bg-[var(--cv-float-hover)]' : ''}`} onClick={() => listen([p.from, p.to])}>
                  <td className="w-10 py-1 pl-2 tabular-nums text-[var(--cv-ink-3)]">{i + 1}</td>
                  <td className="py-1 tabular-nums text-[var(--cv-ink-2)]">{clock(p.from)} – {clock(p.to)}</td>
                  <td className="py-1 pr-4 tabular-nums text-[var(--cv-ink-2)]">{t('plugin.canvas.canvas.clipTools.splitPartLen').replace('{s}', (p.to - p.from).toFixed(1))}</td>
                  <td className="py-1 pr-2 text-right text-[var(--cv-ink-3)]">{p.how ? t('plugin.canvas.canvas.clipTools.splitCutAt').replace('{how}', way(p.how)) : t('plugin.canvas.canvas.clipTools.splitEnds')}</td>
                  <td className="w-3 py-1 pr-2">{p.how ? <span className="block h-3 w-0.5 rounded-full" style={{ background: CUT_COLOR[p.how] }} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {plan && !plan.skip ? <p className="mt-2 text-[12px] text-[var(--cv-ink-3)]">{t(`plugin.canvas.canvas.clipTools.splitSource.${plan.by}`)}</p> : null}
      </div>
      <div className="flex items-center gap-3 border-t !border-[var(--cv-float-line)] px-5 py-3.5">
        <button type="button" aria-label={t(playing ? 'plugin.canvas.canvas.clipTools.pause' : 'plugin.canvas.canvas.clipTools.play')} onClick={play} disabled={!parts.length}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--cv-chip)] text-[var(--cv-ink)] transition hover:bg-[var(--cv-float-hover)] disabled:opacity-35">
          {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="translate-x-px" />}
        </button>
        <span className="text-[12.5px] tabular-nums text-[var(--cv-ink-3)]">{part ? `${clock(part[0])} – ${clock(part[1])}` : ''}</span>
        <span className="flex-1" />
        <button type="button" title="Enter" aria-busy={busy} disabled={busy || !valid || !plan || plan.skip} onClick={() => { void done(); }}
          className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--cv-invert)] px-4 text-[13px] font-medium text-[var(--cv-on-invert)] transition hover:opacity-90 disabled:opacity-60">
          {busy ? <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" /> : <Check size={13} />}{t('plugin.canvas.canvas.clipTools.splitApply')}
        </button>
      </div>
    </CanvasModal>
  );
}
