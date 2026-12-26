/**
 * A picture worked on by an image tool (图像修复, 图像超分, AI 扩图, AI 抠图, 图像擦除, 图像美颜): the picture on the left, the
 * guide's settings on the right (mode and multiplier or target sides, aspect ratio and size, version, prompt), the
 * model below. Confirmed, its node lands beside the picture wired from it and runs at once with the settings picked.
 * As a clip tool's window (clip-tools.tsx), the picture and the settings together.
 */
import React from 'react';
import { ArrowUp, Check, ChevronDown } from 'lucide-react';
import { useT } from 'openfilm/studio/react';
import type { MediaSources, ProjectFile as WorkspaceResource } from 'openfilm/studio';
import { ProviderMark } from 'openfilm/studio/ui';
import type { Choice } from './board';
import { CanvasModal } from './libraries';
import {
  CUTOUT_VERSIONS, OUTPAINT_RATIOS, initialImageToolForm, imageToolIssue, imageToolOptions,
  type ImageToolForm, type ImageToolOptions, type ImageToolVerb,
} from '../lib/canvas-image-tools';

const label = 'mb-1.5 text-[12px] text-[var(--cv-ink-3)]';
const hint = 'mt-1.5 text-[11.5px] leading-relaxed text-[var(--cv-ink-3)]';
const input = 'h-9 w-full rounded-[10px] border border-[var(--cv-line)] bg-[var(--cv-chip)] px-3 text-[13px] text-[var(--cv-ink)] outline-none transition placeholder:text-[var(--cv-ink-3)] focus:border-[var(--cv-ring)]';
const active = 'bg-[color-mix(in_srgb,#4aa3ff_18%,transparent)] text-[var(--cv-ink)] ring-1 ring-inset ring-[#4aa3ff]';
const idle = 'bg-[var(--cv-chip)] text-[var(--cv-ink-2)] hover:bg-[var(--cv-float-hover)]';

/** A row of settings to pick one of (one to three across), each with what the guide says of it underneath. */
function Options<T extends string>({ title, value, choices, columns, onChange }: {
  title: string;
  value: T;
  choices: ReadonlyArray<{ value: T; label: string; about?: string }>;
  columns: 1 | 2 | 3;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <div className={label}>{title}</div>
      <div className={`grid gap-2 ${columns === 3 ? 'grid-cols-3' : columns === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {choices.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
            className={`rounded-[10px] px-2.5 py-2 text-left text-[12.5px] transition ${value === o.value ? active : idle}`}>
            <span className="block">{o.label}</span>
            {o.about ? <span className="mt-0.5 block text-[11px] leading-snug opacity-75">{o.about}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ImageToolEditor({ verb, file, sources, choices, first, onClose, onMake }: {
  verb: ImageToolVerb;
  file: WorkspaceResource;
  sources: MediaSources;
  /** the connected models that do it (one per way), the one to show first */
  choices: readonly Choice[];
  first?: Choice;
  onClose: () => void;
  onMake: (choice: Choice, opts: ImageToolOptions) => void;
}) {
  const t = useT();
  const key = (c: Choice) => `${c.via}/${c.model ?? ''}`;
  const [picked, setPicked] = React.useState(() => choices.find((c) => first && key(c) === key(first)) ?? choices[0]);
  const [modelsOpen, setModelsOpen] = React.useState(false);
  const [form, setForm] = React.useState<ImageToolForm>(() => initialImageToolForm(verb));
  const set = <K extends keyof ImageToolForm>(field: K, value: ImageToolForm[K]) => setForm((f) => ({ ...f, [field]: value }));
  const issue = imageToolIssue(verb, form);
  const issueText = issue ? t(`plugin.canvas.canvas.imageTools.error.${issue}`) : '';
  const sent = React.useRef(false);
  const submit = () => {
    if (!picked || issue || sent.current) return;
    sent.current = true;
    onMake(picked, imageToolOptions(verb, form));
  };
  const title = t(`plugin.canvas.canvas.${verb}.title`);
  const caption = t(`plugin.canvas.canvas.${verb}.caption`);

  return (
    <CanvasModal label={title} onClose={onClose}>
      <div className="flex items-center gap-3 px-5 pr-16 pt-4">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className="truncate text-[12px] text-[var(--cv-ink-3)]">{caption}</span>
      </div>
      <div className="flex min-h-0 flex-1 gap-5 p-5">
        <div className="flex min-w-0 flex-1 items-center justify-center rounded-[14px] bg-black/40">
          <img src={sources.file(file)} alt="" draggable={false} className="max-h-full max-w-full rounded-[10px] object-contain" />
        </div>
        <aside className="flex w-[360px] shrink-0 flex-col gap-4 overflow-y-auto pr-1">
          {verb === 'image-repair' ? (
            <p className="rounded-[10px] bg-[var(--cv-chip)] px-3 py-3 text-[12.5px] leading-relaxed text-[var(--cv-ink-3)]">{t('plugin.canvas.canvas.image-repair.noParams')}</p>
          ) : null}
          {verb === 'image-upscale' ? (
            <>
              <div>
                <Options title={t('plugin.canvas.canvas.image-upscale.mode')} value={form.scaleMode} columns={3}
                  choices={[
                    { value: 'percent', label: t('plugin.canvas.canvas.image-upscale.modePercent') },
                    { value: 'aspect', label: t('plugin.canvas.canvas.image-upscale.modeAspect') },
                    { value: 'fixed', label: t('plugin.canvas.canvas.image-upscale.modeFixed') },
                  ]} onChange={(value) => set('scaleMode', value)} />
                <p className={hint}>{t(`plugin.canvas.canvas.image-upscale.mode${form.scaleMode === 'percent' ? 'Percent' : form.scaleMode === 'aspect' ? 'Aspect' : 'Fixed'}About`)}</p>
              </div>
              {form.scaleMode === 'percent' ? (
                <div>
                  <div className={label}>{t('plugin.canvas.canvas.image-upscale.percent')}</div>
                  <input type="text" inputMode="decimal" value={form.percent} onChange={(event) => set('percent', event.target.value)}
                    placeholder="2.0" className={input} aria-label={t('plugin.canvas.canvas.image-upscale.percent')} />
                  <p className={hint}>{t('plugin.canvas.canvas.image-upscale.percentHint')}</p>
                </div>
              ) : form.scaleMode === 'fixed' ? (
                <div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className={label}>{t('plugin.canvas.canvas.image-upscale.width')}</div>
                      <input type="text" inputMode="numeric" value={form.width} onChange={(event) => set('width', event.target.value)}
                        placeholder="1920" className={input} aria-label={t('plugin.canvas.canvas.image-upscale.width')} />
                    </div>
                    <div>
                      <div className={label}>{t('plugin.canvas.canvas.image-upscale.height')}</div>
                      <input type="text" inputMode="numeric" value={form.height} onChange={(event) => set('height', event.target.value)}
                        placeholder="1080" className={input} aria-label={t('plugin.canvas.canvas.image-upscale.height')} />
                    </div>
                  </div>
                  <p className={hint}>{t('plugin.canvas.canvas.image-upscale.sizeHint')}</p>
                </div>
              ) : (
                <div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className={label}>{t('plugin.canvas.canvas.image-upscale.longSide')}</div>
                      <input type="text" inputMode="numeric" value={form.longSide} onChange={(event) => set('longSide', event.target.value)}
                        placeholder="2560" className={input} aria-label={t('plugin.canvas.canvas.image-upscale.longSide')} />
                    </div>
                    <div>
                      <div className={label}>{t('plugin.canvas.canvas.image-upscale.shortSide')}</div>
                      <input type="text" inputMode="numeric" value={form.shortSide} onChange={(event) => set('shortSide', event.target.value)}
                        placeholder="1440" className={input} aria-label={t('plugin.canvas.canvas.image-upscale.shortSide')} />
                    </div>
                  </div>
                  <p className={hint}>{t('plugin.canvas.canvas.image-upscale.sizeHint')}</p>
                </div>
              )}
            </>
          ) : null}
          {verb === 'image-outpaint' ? (
            <>
              <div>
                <div className={label}>{t('plugin.canvas.canvas.image-outpaint.aspectRatio')}</div>
                <select value={form.aspectRatio} onChange={(event) => set('aspectRatio', event.target.value)} className={input}
                  aria-label={t('plugin.canvas.canvas.image-outpaint.aspectRatio')}>
                  <option value="">{t('plugin.canvas.canvas.image-outpaint.aspectNone')}</option>
                  {OUTPAINT_RATIOS.map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}
                </select>
              </div>
              <div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className={label}>{t('plugin.canvas.canvas.image-outpaint.width')}</div>
                    <input type="text" inputMode="numeric" value={form.width} onChange={(event) => set('width', event.target.value)}
                      placeholder="1920" className={input} aria-label={t('plugin.canvas.canvas.image-outpaint.width')} />
                  </div>
                  <div>
                    <div className={label}>{t('plugin.canvas.canvas.image-outpaint.height')}</div>
                    <input type="text" inputMode="numeric" value={form.height} onChange={(event) => set('height', event.target.value)}
                      placeholder="1080" className={input} aria-label={t('plugin.canvas.canvas.image-outpaint.height')} />
                  </div>
                </div>
                <p className={hint}>{t('plugin.canvas.canvas.image-outpaint.sizeHint')}</p>
              </div>
            </>
          ) : null}
          {verb === 'image-cutout' ? (
            <Options title={t('plugin.canvas.canvas.image-cutout.version')} value={form.version} columns={1}
              choices={CUTOUT_VERSIONS.map((version) => ({
                value: version,
                label: t(`plugin.canvas.canvas.image-cutout.version${version === '1.0-lite' ? 'Lite' : 'Flash'}`),
                about: t(`plugin.canvas.canvas.image-cutout.version${version === '1.0-lite' ? 'Lite' : 'Flash'}About`),
              }))} onChange={(value) => set('version', value)} />
          ) : null}
          {verb === 'image-erase' || verb === 'image-beauty' ? (
            <div>
              <div className={label}>{t(`plugin.canvas.canvas.${verb}.prompt`)}</div>
              <textarea rows={4} value={form.prompt} onChange={(event) => set('prompt', event.target.value)} autoFocus
                placeholder={t(`plugin.canvas.canvas.${verb}.promptPlaceholder`)}
                className={`${input} h-auto min-h-[96px] resize-none py-2 leading-relaxed`} aria-label={t(`plugin.canvas.canvas.${verb}.prompt`)} />
              <p className={hint}>{t(`plugin.canvas.canvas.${verb}.promptHint`)}</p>
            </div>
          ) : null}
        </aside>
      </div>
      <div className="px-4 pb-4">
        {issueText ? <p role="alert" className="mb-2 px-2 text-[12px] leading-relaxed text-[#ff8a8a]">{issueText}</p> : null}
        <div className="flex items-center justify-between gap-3 rounded-[20px] border-[0.5px] !border-[var(--cv-float-line)] bg-[var(--cv-float)] py-2.5 pl-4 pr-2.5 shadow-[var(--cv-float-shadow)]">
          {picked ? (
            <div className="relative min-w-0">
              <button type="button" onClick={() => setModelsOpen((v) => !v)}
                className="flex h-9 min-w-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] text-[var(--cv-ink-2)] transition hover:bg-[var(--cv-float-hover)] hover:text-[var(--cv-ink)]">
                <ProviderMark id={picked.via} size={15} /><span className="max-w-[300px] truncate">{picked.name}</span><ChevronDown size={13} />
              </button>
              {modelsOpen ? (
                <div className="of-menu cv-bar-up absolute bottom-full left-0 z-20 mb-2 max-h-[320px] w-[300px] overflow-y-auto">
                  {choices.map((m) => (
                    <button key={key(m)} type="button" onClick={() => { setPicked(m); setModelsOpen(false); }} className="of-menu-item">
                      <span className="of-menu-icon"><ProviderMark id={m.via} size={15} /></span>
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                      {key(m) === key(picked) ? <Check aria-hidden /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : <span />}
          <button type="button" aria-label={t('plugin.canvas.canvas.imageTools.make')} title={issueText || undefined} disabled={Boolean(issue) || !picked} onClick={submit}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--cv-invert)] px-4 text-[13px] font-medium text-[var(--cv-on-invert)] transition hover:opacity-90 disabled:bg-[var(--cv-chip)] disabled:text-[var(--cv-ink-3)]">
            {t('plugin.canvas.canvas.imageTools.make')}<ArrowUp size={16} />
          </button>
        </div>
      </div>
    </CanvasModal>
  );
}
