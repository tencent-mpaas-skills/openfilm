/**
 * A clip worked on by a video tool (大模型超分增强, 极速高清转码, 视频色彩增强, 视频隐私打码, 视频插帧), or a recording or a clip's
 * sound worked on by 人声背景声分离: the clip (or the recording, heard) playing on the left, the guide's settings on the
 * right (resolution, codec, fps, highest bitrate, compression, colour strength, privacy target and effect; for the
 * separation its tracks, scene, file container, codec and sample rate), the model below. Confirmed, its node lands
 * beside the clip wired from it and runs at once with the settings picked. As a clip tool's window (clip-tools.tsx),
 * the picture and the settings together.
 */
import React from 'react';
import { ArrowUp, Check, ChevronDown } from 'lucide-react';
import { useT, useVideoPlayback } from 'openfilm/studio/react';
import type { MediaSources, ProjectFile as WorkspaceResource } from 'openfilm/studio';
import { ProviderMark } from 'openfilm/studio/ui';
import type { Choice } from './board';
import { CanvasModal } from './libraries';
import {
  SEPARATE_CODECS, SEPARATE_RATES, SEPARATE_TRACKS, VIDEO_CODECS, initialVideoToolForm, isAudioToolVerb, videoToolIssue, videoToolOptions,
  type SeparateContainer, type SeparateScene, type VideoToolForm, type VideoToolOptions, type VideoToolVerb,
} from '../lib/canvas-video-tools';

const label = 'mb-1.5 text-[12px] text-[var(--cv-ink-3)]';
const hint = 'mt-1.5 text-[11.5px] leading-relaxed text-[var(--cv-ink-3)]';
const input = 'h-9 w-full rounded-[10px] border border-[var(--cv-line)] bg-[var(--cv-chip)] px-3 text-[13px] text-[var(--cv-ink)] outline-none transition placeholder:text-[var(--cv-ink-3)] focus:border-[var(--cv-ring)]';
const active = 'bg-[color-mix(in_srgb,#4aa3ff_18%,transparent)] text-[var(--cv-ink)] ring-1 ring-inset ring-[#4aa3ff]';
const idle = 'bg-[var(--cv-chip)] text-[var(--cv-ink-2)] hover:bg-[var(--cv-float-hover)]';

/** A row of settings to pick one of (two or three across), each with what the guide says of it underneath. */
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

export function VideoToolEditor({ verb, file, sources, choices, first, onClose, onMake }: {
  verb: VideoToolVerb;
  file: WorkspaceResource;
  sources: MediaSources;
  /** the connected models that do it (one per way), the one to show first */
  choices: readonly Choice[];
  first?: Choice;
  onClose: () => void;
  onMake: (choice: Choice, opts: VideoToolOptions) => void;
}) {
  const t = useT();
  const playback = useVideoPlayback(file, sources);
  const status = playback.message(t);
  const key = (c: Choice) => `${c.via}/${c.model ?? ''}`;
  const [picked, setPicked] = React.useState(() => choices.find((c) => first && key(c) === key(first)) ?? choices[0]);
  const [modelsOpen, setModelsOpen] = React.useState(false);
  const [form, setForm] = React.useState<VideoToolForm>(() => initialVideoToolForm(verb));
  const set = <K extends keyof VideoToolForm>(field: K, value: VideoToolForm[K]) => setForm((f) => ({ ...f, [field]: value }));
  const issue = videoToolIssue(verb, form);
  const issueText = issue ? t(`plugin.canvas.canvas.videoTools.error.${issue}`) : '';
  const sent = React.useRef(false);
  const submit = () => {
    if (!picked || issue || sent.current) return;
    sent.current = true;
    onMake(picked, videoToolOptions(verb, form));
  };
  const title = t(`plugin.canvas.canvas.${verb}.title`);
  const caption = t(`plugin.canvas.canvas.${verb}.caption`);
  const fpsPlaceholder = t(`plugin.canvas.canvas.videoTools.${verb === 'enhance' ? 'fpsPlaceholderDefault' : 'fpsPlaceholderSource'}`);
  const fpsHint = t(`plugin.canvas.canvas.videoTools.${verb === 'enhance' ? 'fpsHintEnhance' : verb === 'color' ? 'fpsHintColor' : verb === 'interpolate' ? 'fpsHintInterpolate' : 'fpsHintSource'}`);
  const resolutionHint = t(`plugin.canvas.canvas.videoTools.${verb === 'interpolate' ? 'resolutionHintMax' : 'resolutionHint'}`);

  return (
    <CanvasModal label={title} onClose={onClose}>
      <div className="flex items-center gap-3 px-5 pr-16 pt-4">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className="truncate text-[12px] text-[var(--cv-ink-3)]">{caption}</span>
      </div>
      <div className="flex min-h-0 flex-1 gap-5 p-5">
        <div className="flex min-w-0 flex-1 items-center justify-center rounded-[14px] bg-black/40">
          {isAudioToolVerb(verb) && file.kind !== 'video' ? (
            /* the recording itself, heard: there is no picture to show */
            <audio src={sources.file(file)} controls className="w-full max-w-[420px]" aria-label={title} />
          ) : status ? <p role="status" className="text-sm text-[var(--cv-ink-3)]">{status}</p>
            : <video src={playback.src} onError={playback.onError} autoPlay loop muted playsInline controls className="max-h-full max-w-full rounded-[10px]" />}
        </div>
        <aside className="flex w-[360px] shrink-0 flex-col gap-4 overflow-y-auto pr-1">
          {verb === 'transcode' ? (
            <Options title={t('plugin.canvas.canvas.videoTools.compressType')} value={form.compress} columns={2}
              choices={[
                { value: 'standard_compress', label: t('plugin.canvas.canvas.transcode.standard'), about: t('plugin.canvas.canvas.transcode.standardAbout') },
                { value: 'ultra_compress', label: t('plugin.canvas.canvas.transcode.ultra'), about: t('plugin.canvas.canvas.transcode.ultraAbout') },
              ]} onChange={(value) => set('compress', value)} />
          ) : null}
          {verb === 'color' ? (
            <Options title={t('plugin.canvas.canvas.videoTools.level')} value={form.level} columns={1}
              choices={[
                { value: 'Weak', label: t('plugin.canvas.canvas.color.weak'), about: t('plugin.canvas.canvas.color.weakAbout') },
                { value: 'Normal', label: t('plugin.canvas.canvas.color.normal'), about: t('plugin.canvas.canvas.color.normalAbout') },
                { value: 'Strong', label: t('plugin.canvas.canvas.color.strong'), about: t('plugin.canvas.canvas.color.strongAbout') },
              ]} onChange={(value) => set('level', value)} />
          ) : null}
          {verb === 'privacy' ? (
            <>
              <Options title={t('plugin.canvas.canvas.privacy.target')} value={form.target} columns={2}
                choices={[
                  { value: 'Face', label: t('plugin.canvas.canvas.privacy.targetFace'), about: t('plugin.canvas.canvas.privacy.targetFaceAbout') },
                  { value: 'FacePlate', label: t('plugin.canvas.canvas.privacy.targetPlate'), about: t('plugin.canvas.canvas.privacy.targetPlateAbout') },
                ]} onChange={(value) => set('target', value)} />
              <Options title={t('plugin.canvas.canvas.privacy.effect')} value={form.effect} columns={2}
                choices={[
                  { value: 'Blur', label: t('plugin.canvas.canvas.privacy.effectBlur'), about: t('plugin.canvas.canvas.privacy.effectBlurAbout') },
                  { value: 'Mosaic', label: t('plugin.canvas.canvas.privacy.effectMosaic'), about: t('plugin.canvas.canvas.privacy.effectMosaicAbout') },
                ]} onChange={(value) => set('effect', value)} />
            </>
          ) : null}
          {verb === 'interpolate' ? (
            <div>
              <div className={label}>{t('plugin.canvas.canvas.videoTools.fps')}</div>
              <div className="flex gap-2">
                <input type="text" inputMode="numeric" value={form.fps} onChange={(event) => set('fps', event.target.value)} placeholder="60"
                  className={input} aria-label={t('plugin.canvas.canvas.videoTools.fps')} />
                {([60, 120] as const).map((n) => (
                  <button key={n} type="button" onClick={() => set('fps', String(n))}
                    className={`h-9 shrink-0 rounded-[10px] px-3 text-[12px] transition ${form.fps === String(n) ? active : idle}`}>{t(`plugin.canvas.canvas.interpolate.fps${n}`)}</button>
                ))}
              </div>
              <p className={hint}>{fpsHint}</p>
            </div>
          ) : null}
          {isAudioToolVerb(verb) ? (
            <>
              {verb === 'separate' ? <>
              <div>
                <div className={label}>{t('plugin.canvas.canvas.separate.tracks')}</div>
                <div className="grid grid-cols-3 gap-2">
                  {SEPARATE_TRACKS.map((track) => {
                    const on = form.tracks.includes(track);
                    return (
                      <button key={track} type="button" aria-pressed={on} onClick={() => set('tracks', on ? form.tracks.filter((x) => x !== track) : form.scene === 'music' ? [track] : [...form.tracks, track])}
                        className={`rounded-[10px] px-2.5 py-2 text-left text-[12.5px] transition ${on ? active : idle}`}>
                        <span className="block">{t(`plugin.canvas.canvas.separate.track.${track}`)}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug opacity-75">{t(`plugin.canvas.canvas.separate.trackAbout.${track}`)}</span>
                      </button>
                    );
                  })}
                </div>
                <p className={hint}>{t('plugin.canvas.canvas.separate.tracksHint')}</p>
              </div>
              <Options title={t('plugin.canvas.canvas.separate.scene')} value={form.scene} columns={2}
                choices={[
                  { value: 'normal', label: t('plugin.canvas.canvas.separate.sceneNames.normal'), about: t('plugin.canvas.canvas.separate.sceneAbout.normal') },
                  { value: 'music', label: t('plugin.canvas.canvas.separate.sceneNames.music'), about: t('plugin.canvas.canvas.separate.sceneAbout.music') },
                ]}
                onChange={(value: SeparateScene) => {
                  /* the music scene keeps the voice or the accompaniment alone */
                  setForm((f) => ({ ...f, scene: value, tracks: value === 'music' && (f.tracks.length > 1 || f.tracks.includes('sound')) ? ['vocal'] : f.tracks }));
                }} />
              </> : null}
              <Options title={t('plugin.canvas.canvas.separate.container')} value={form.container} columns={2}
                choices={(Object.keys(SEPARATE_CODECS) as SeparateContainer[]).map((container) => ({ value: container, label: container.toUpperCase() }))}
                onChange={(value: SeparateContainer) => setForm((f) => ({ ...f, container: value, audioCodec: SEPARATE_CODECS[value][0] }))} />
              <Options title={t('plugin.canvas.canvas.separate.codec')} value={form.audioCodec} columns={3}
                choices={(SEPARATE_CODECS[form.container] as readonly VideoToolForm['audioCodec'][]).map((codec) => ({ value: codec, label: codec.toUpperCase() }))}
                onChange={(value) => set('audioCodec', value)} />
              <div>
                <Options title={t('plugin.canvas.canvas.separate.sampleRate')} value={form.sampleRate} columns={3}
                  choices={[String(SEPARATE_RATES[1]), String(SEPARATE_RATES[0]), String(SEPARATE_RATES[2])].map((rate) => ({ value: rate, label: t(`plugin.canvas.canvas.separate.sampleRates.${rate}`) }))}
                  onChange={(value) => set('sampleRate', value)} />
                <p className={hint}>{t('plugin.canvas.canvas.separate.sampleRateHint')}</p>
              </div>
            </>
          ) : null}
          {verb !== 'privacy' && !isAudioToolVerb(verb) ? (
            <>
              <div>
                <div className={label}>{t('plugin.canvas.canvas.videoTools.resolution')}</div>
                <input type="text" value={form.resolution} onChange={(event) => set('resolution', event.target.value)}
                  placeholder={t('plugin.canvas.canvas.videoTools.resolutionPlaceholder')} className={input} aria-label={t('plugin.canvas.canvas.videoTools.resolution')} />
                <p className={hint}>{resolutionHint}</p>
              </div>
              <div>
                <Options title={t('plugin.canvas.canvas.videoTools.codec')} value={form.codec} columns={3}
                  choices={VIDEO_CODECS.map((codec) => ({ value: codec, label: codec }))} onChange={(value) => set('codec', value)} />
                <p className={hint}>{t('plugin.canvas.canvas.videoTools.codecHint')}</p>
              </div>
              {verb !== 'interpolate' ? (
                <div>
                  <div className={label}>{t('plugin.canvas.canvas.videoTools.fps')}</div>
                  <input type="text" inputMode="numeric" value={form.fps} onChange={(event) => set('fps', event.target.value)} placeholder={fpsPlaceholder}
                    className={input} aria-label={t('plugin.canvas.canvas.videoTools.fps')} />
                  <p className={hint}>{fpsHint}</p>
                </div>
              ) : null}
              <div>
                <div className={label}>{t('plugin.canvas.canvas.videoTools.maxVideoBitrate')}</div>
                <input type="text" inputMode="numeric" value={form.maxVideoBitrate} onChange={(event) => set('maxVideoBitrate', event.target.value)}
                  placeholder={t('plugin.canvas.canvas.videoTools.maxVideoBitratePlaceholder')} className={input} aria-label={t('plugin.canvas.canvas.videoTools.maxVideoBitrate')} />
                <p className={hint}>{t('plugin.canvas.canvas.videoTools.maxVideoBitrateHint')}</p>
              </div>
            </>
          ) : null}
          {verb === 'transcode' ? (
            <button type="button" role="switch" aria-checked={form.removeAudio} onClick={() => set('removeAudio', !form.removeAudio)}
              className={`flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left transition ${form.removeAudio ? active : idle}`}>
              <span className="min-w-0">
                <span className="block text-[13px]">{t('plugin.canvas.canvas.videoTools.removeAudio')}</span>
                <span className="mt-0.5 block text-[11.5px] leading-snug opacity-75">{t('plugin.canvas.canvas.videoTools.removeAudioHint')}</span>
              </span>
              <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${form.removeAudio ? 'justify-end bg-[#4aa3ff]' : 'justify-start bg-[var(--cv-line)]'}`}>
                <span className="h-4 w-4 rounded-full bg-white shadow" />
              </span>
            </button>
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
          <button type="button" aria-label={t('plugin.canvas.canvas.videoTools.make')} title={issueText || undefined} disabled={Boolean(issue) || !picked} onClick={submit}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--cv-invert)] px-4 text-[13px] font-medium text-[var(--cv-on-invert)] transition hover:opacity-90 disabled:bg-[var(--cv-chip)] disabled:text-[var(--cv-ink-3)]">
            {t('plugin.canvas.canvas.videoTools.make')}<ArrowUp size={16} />
          </button>
        </div>
      </div>
    </CanvasModal>
  );
}
