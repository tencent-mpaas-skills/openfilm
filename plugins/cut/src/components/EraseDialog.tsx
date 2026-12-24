/**
 * Erase subtitles (擦除字幕, the clip's menu): the video file a clip plays, its
 * burned-in subtitles (or a watermark) erased and the frames filled in where they were (lib/video-erase,
 * `openfilm media get erase`).
 *
 * The person picks a model of a connected service (a lite one that erases subtitles, a premium one that erases
 * watermarks too). The erased clip is made and seen here first; "Use it in the clip" puts it in the clip's place, one
 * step to undo. Nothing on the timeline moves: the erased file is as long as the one it was made from. Where no service
 * here erases, it says which to connect, and opens Settings › Services on it.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { connectService, makeMedia } from 'openfilm/studio';
import { receiptOf } from 'openfilm/make';
import { useProviders, useT } from 'openfilm/studio/react';
import { Card, CardActions, CardButton } from 'openfilm/studio/ui';
import type { TimelineBlock } from '@openfilm/film/page';
import { eraseName, eraseWays } from '../lib/video-erase';

export function EraseDialog({ block, folder, folderUrl, onUse, onClose }: {
  block: TimelineBlock;
  /** the project's folder, as `openfilm media get` is run in it */
  folder: string;
  /** where its files are seen from (the projects' origin) */
  folderUrl: string;
  /** The erased file put in the clip's place: null, or why not. */
  onUse: (src: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const t = useT();
  const { state } = useProviders();
  const ways = eraseWays(state);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [making, setMaking] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [made, setMade] = React.useState<{ src: string; url: string } | null>(null);
  const run = React.useRef<AbortController | null>(null);
  const keyOf = (w: { via: string; model: string }) => `${w.via}/${w.model}`;
  const chosen = ways.find((w) => keyOf(w) === picked) ?? ways[0] ?? null;

  /* a run still going is let go of with the dialog */
  React.useEffect(() => () => { run.current?.abort(); }, []);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !making) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [making, onClose]);

  const go = async () => {
    if (!chosen || making || !block.src) return;
    setMaking(true); setProblem(null); setMade(null);
    const controller = new AbortController();
    run.current = controller;
    try {
      const text = await makeMedia(folder, 'erase', { src: block.src, out: eraseName(block.src, chosen) }, { via: chosen.via, model: chosen.model, yes: true }, controller.signal);
      const receipt = receiptOf<{ src?: string }>(text);
      if (!receipt.src) throw new Error(t('plugin.cut.videoErase.failed'));
      setMade({ src: receipt.src, url: `${new URL(receipt.src.split('/').map(encodeURIComponent).join('/'), folderUrl).href}?v=${Date.now()}` });
    } catch (error) {
      if (!controller.signal.aborted) setProblem(error instanceof Error && error.message ? error.message : t('plugin.cut.videoErase.failed'));
    } finally {
      run.current = null;
      setMaking(false);
    }
  };
  const use = async () => {
    if (!made || making) return;
    setMaking(true); setProblem(null);
    try {
      const why = await onUse(made.src);
      if (why) setProblem(why); else onClose();
    } finally { setMaking(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]" onClick={() => { if (!making) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t('plugin.cut.videoErase.title')} data-video-erase="" className="w-full max-w-[460px]" onClick={(e) => e.stopPropagation()}>
        <Card title={t('plugin.cut.videoErase.title')} body={block.title} onClose={making ? undefined : onClose}>
          {!ways.length ? (
            <div className="mt-3 rounded-md bg-[var(--bg-field)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--text)]">
              {t('plugin.cut.videoErase.needService')}
              <div className="mt-2"><CardButton weight="primary" onClick={() => { connectService('tokenhub'); onClose(); }}>{t('plugin.cut.videoErase.connect')}</CardButton></div>
            </div>
          ) : (
            <div role="radiogroup" aria-label={t('plugin.cut.videoErase.model')} className="mt-3 grid gap-1">
              {ways.map((w) => {
                const on = chosen && keyOf(w) === keyOf(chosen);
                return (
                  <button key={keyOf(w)} type="button" role="radio" aria-checked={Boolean(on)} data-video-erase-model={w.model} disabled={making}
                    onClick={() => { setPicked(keyOf(w)); setMade(null); setProblem(null); }}
                    className={`rounded-md px-2.5 py-2 text-left outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] disabled:cursor-default ${on ? 'bg-[var(--bg-field)] ring-1 ring-[var(--accent)]' : 'hover:bg-[var(--bg-field)]'}`}>
                    <span className={`block truncate text-[12.5px] font-medium ${on ? 'text-[var(--accent)]' : 'text-[var(--text)]'}`}>{w.name}</span>
                    <span className="block truncate text-[11px] text-[var(--text-faint)]">{w.tier ? t(`plugin.cut.videoErase.${w.tier}`) : w.service}</span>
                  </button>
                );
              })}
            </div>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-faint)]">{t('plugin.cut.videoErase.note')}</p>
          {chosen ? <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-faint)]">{chosen.via === 'openfilm' ? t('plugin.cut.videoErase.credits') : t('plugin.cut.videoErase.paid').replace('{service}', chosen.service)}</p> : null}
          {made ? (
            <div className="mt-2.5">
              <p className="mb-1 text-[11px] text-[var(--text-muted)]">{t('plugin.cut.videoErase.result')}</p>
              <video controls autoPlay muted src={made.url} aria-label={t('plugin.cut.videoErase.result')} className="max-h-[36vh] w-full rounded-md bg-black" />
            </div>
          ) : null}
          {problem ? <p role="alert" className="mt-1.5 break-words text-[11.5px] text-[var(--err)]">{problem}</p> : null}
          <CardActions>
            <CardButton weight="quiet" disabled={making} onClick={onClose}>{t('plugin.cut.confirm.cancel')}</CardButton>
            {made ? (
              <CardButton weight="primary" data-video-erase-use="" disabled={making} onClick={() => void use()}>{t('plugin.cut.videoErase.use')}</CardButton>
            ) : (
              <CardButton weight="primary" data-video-erase-go="" disabled={!chosen || making} onClick={() => void go()}>
                {making ? <Loader2 size={13} className="animate-spin" /> : null}{t(making ? 'plugin.cut.videoErase.making' : 'plugin.cut.videoErase.go')}
              </CardButton>
            )}
          </CardActions>
        </Card>
      </div>
    </div>,
    document.body,
  );
}
