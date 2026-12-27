import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIDEO_TOOL_VERBS, initialVideoToolForm, isAudioToolVerb, isVideoToolVerb, videoToolIssue, videoToolOptions, videoToolRequest,
  type VideoToolForm, type VideoToolVerb,
} from './canvas-video-tools.ts';

test('each video tool starts from its guide\'s defaults: interpolate asks for a frame rate (60), privacy only its target and effect', () => {
  for (const verb of VIDEO_TOOL_VERBS) {
    const form = initialVideoToolForm(verb);
    assert.equal(form.codec, 'H264');
    assert.equal(form.compress, 'standard_compress');
    assert.equal(form.removeAudio, false);
    assert.equal(form.level, 'Weak');
    assert.equal(form.target, 'Face');
    assert.equal(form.effect, 'Blur');
    assert.equal(form.fps, verb === 'interpolate' ? '60' : '');
    assert.equal(form.resolution, '');
  }
  assert.equal(isVideoToolVerb('enhance'), true);
  assert.equal(isVideoToolVerb('motion'), false);
  assert.equal(isVideoToolVerb(undefined), false);
  assert.deepEqual(videoToolOptions('privacy', initialVideoToolForm('privacy')), { target: 'Face', maskEffect: 'Blur' });
});

test('video tool settings are checked against the guides\' limits', () => {
  const check = (verb: VideoToolVerb, patch: Partial<VideoToolForm>) => videoToolIssue(verb, { ...initialVideoToolForm(verb), ...patch });
  assert.equal(check('enhance', { resolution: '1920x1080' }), null);
  assert.equal(check('enhance', { resolution: '1920x1080', fps: '120', maxVideoBitrate: '35000' }), null);
  assert.equal(check('enhance', { resolution: '128x128', fps: '1', maxVideoBitrate: '128' }), null);
  assert.equal(check('enhance', { resolution: '1900' }), 'resolution');
  assert.equal(check('enhance', { resolution: '100x1080' }), 'resolutionRange');
  assert.equal(check('enhance', { resolution: '9000x1080' }), 'resolutionRange');
  assert.equal(check('enhance', { fps: '0' }), 'fps');
  assert.equal(check('enhance', { fps: '121' }), 'fps');
  assert.equal(check('enhance', { fps: '29.5' }), 'fps');
  assert.equal(check('enhance', { maxVideoBitrate: '127' }), 'bitrate');
  assert.equal(check('enhance', { maxVideoBitrate: '35001' }), 'bitrate');
  assert.equal(check('transcode', { compress: 'ultra_compress', resolution: '640x360' }), 'resolutionUltraShort');
  assert.equal(check('transcode', { compress: 'ultra_compress', resolution: '854x480' }), 'resolutionUltraShort');
  assert.equal(check('transcode', { compress: 'ultra_compress', resolution: '1280x720' }), null);
  assert.equal(check('transcode', { compress: 'standard_compress', resolution: '640x360' }), null);
  assert.equal(check('interpolate', { fps: '' }), 'fpsRequired');
  assert.equal(check('interpolate', { fps: '60', resolution: '3840x2160' }), null, 'short side 2160 is allowed');
  assert.equal(check('interpolate', { fps: '60', resolution: '3840x2400' }), 'resolutionMaxShort');
  assert.equal(check('privacy', {}), null);
});

test('a video tool request carries its settings under the get command\'s flags', () => {
  assert.deepEqual(videoToolRequest('enhance', 'assets/video/a.mp4', 'clear', videoToolOptions('enhance', { ...initialVideoToolForm('enhance'), resolution: '1920 x 1080', codec: 'H265', fps: '60', maxVideoBitrate: '5000' })),
    { verb: 'enhance', args: { src: 'assets/video/a.mp4', out: 'clear', resolution: '1920x1080', codec: 'H265', fps: '60', 'max-video-bitrate': '5000' } });
  assert.deepEqual(videoToolRequest('enhance', 'assets/video/a.mp4', 'a', videoToolOptions('enhance', initialVideoToolForm('enhance'))),
    { verb: 'enhance', args: { src: 'assets/video/a.mp4', out: 'a', codec: 'H264' } }, 'resolution, fps and bitrate left to the service');
  assert.deepEqual(videoToolRequest('transcode', 'a.mp4', 'small', videoToolOptions('transcode', { ...initialVideoToolForm('transcode'), compress: 'ultra_compress', removeAudio: true, codec: 'AV1' })),
    { verb: 'transcode', args: { src: 'a.mp4', out: 'small', codec: 'AV1', 'compress-type': 'ultra_compress', 'remove-audio': 'true' } });
  assert.deepEqual(videoToolRequest('color', 'a.mp4', 'vivid', videoToolOptions('color', { ...initialVideoToolForm('color'), level: 'Strong' })),
    { verb: 'color', args: { src: 'a.mp4', out: 'vivid', codec: 'H264', level: 'Strong' } });
  assert.deepEqual(videoToolRequest('privacy', 'a.mp4', 'safe', videoToolOptions('privacy', { ...initialVideoToolForm('privacy'), target: 'FacePlate', effect: 'Mosaic' })),
    { verb: 'privacy', args: { src: 'a.mp4', out: 'safe', target: 'FacePlate', effect: 'Mosaic' } });
  assert.deepEqual(videoToolRequest('interpolate', 'a.mp4', 'smooth', videoToolOptions('interpolate', { ...initialVideoToolForm('interpolate'), fps: '120', resolution: '1920x1080' })),
    { verb: 'interpolate', args: { src: 'a.mp4', out: 'smooth', resolution: '1920x1080', codec: 'H264', fps: '120' } });
});

test('separate: keeps the voice alone by default in an m4a file, and asks for the tracks, scene, file and sample rate as the guide names them', () => {
  const form = initialVideoToolForm('separate');
  assert.deepEqual([form.tracks, form.scene, form.container, form.audioCodec, form.sampleRate], [['vocal'], 'normal', 'm4a', 'aac', '']);
  assert.deepEqual(videoToolOptions('separate', form), { tracks: ['vocal'] }, "the guide's defaults are left to the service");
  assert.deepEqual(videoToolRequest('separate', 'a.mp4', 'vocals', videoToolOptions('separate', form)), { verb: 'separate', args: { src: 'a.mp4', out: 'vocals', track: 'vocal' } });
  const backing = { ...form, tracks: ['background' as const], scene: 'music' as const, container: 'flac' as const, audioCodec: 'flac' as const, sampleRate: '48000' };
  assert.equal(videoToolIssue('separate', backing), null);
  assert.deepEqual(videoToolOptions('separate', backing), { tracks: ['background'], scene: 'music', container: 'flac', audioCodec: 'flac', sampleRate: 48000 });
  assert.deepEqual(videoToolRequest('separate', 'a.mp4', 'backing', videoToolOptions('separate', backing)),
    { verb: 'separate', args: { src: 'a.mp4', out: 'backing', track: 'background', scene: 'music', container: 'flac', codec: 'flac', 'sample-rate': '48000' } });
  const noVoice = { ...form, tracks: ['background' as const, 'sound' as const] };
  assert.equal(videoToolIssue('separate', noVoice), null, 'background with sound effects leaves the voice out');
  assert.equal(videoToolRequest('separate', 'a.mp4', 'x', videoToolOptions('separate', noVoice)).args.track, 'background+sound');
  assert.equal(videoToolIssue('separate', { ...form, tracks: ['vocal', 'sound'] }), null, 'voice with sound effects leaves the background music out');
  const mp3 = { ...form, container: 'mp3' as const, audioCodec: 'mp3' as const };
  assert.deepEqual(videoToolOptions('separate', mp3), { tracks: ['vocal'], container: 'mp3', audioCodec: 'mp3' }, 'a codec goes with a container that is not m4a');
  assert.deepEqual(videoToolOptions('separate', { ...form, audioCodec: 'mp3' }), { tracks: ['vocal'], audioCodec: 'mp3' }, 'mp3 in an m4a file needs only the codec');
  assert.deepEqual(videoToolOptions('separate', { ...form, sampleRate: '44100' }), { tracks: ['vocal'], sampleRate: 44100 });
  assert.deepEqual(videoToolOptions('separate', { ...form, sampleRate: '22050' }), { tracks: ['vocal'] }, 'a rate the guide does not take is not asked for');
});

test('separate: a combination the scene does not keep, or a codec its file does not take, is wrong before anything is sent', () => {
  const form = initialVideoToolForm('separate');
  const check = (patch: Partial<VideoToolForm>) => videoToolIssue('separate', { ...form, ...patch });
  assert.equal(check({ tracks: [] }), 'tracks');
  assert.equal(check({ tracks: ['vocal', 'background'] }), 'tracks', 'the voice and the background together are not a track the guide keeps');
  assert.equal(check({ tracks: ['vocal', 'background', 'sound'] }), 'tracks');
  assert.equal(check({ scene: 'music', tracks: ['sound'] }), 'tracks', 'sound effects belong to the speech scene');
  assert.equal(check({ scene: 'music', tracks: ['background', 'sound'] }), 'tracks', 'music keeps one track alone');
  assert.equal(check({ scene: 'music', tracks: ['vocal'] }), null);
  assert.equal(check({ container: 'ogg' }), 'audioCodec', 'ogg is flac, not the default aac');
  assert.equal(check({ container: 'ogg', audioCodec: 'flac' }), null);
  assert.equal(check({ container: 'm4a', audioCodec: 'ac3' }), null);
  assert.equal(check({ container: 'mp3', audioCodec: 'aac' }), 'audioCodec');
});

test('denoise: takes only the file settings, as the separation does, and asks for no track or scene', () => {
  const form = initialVideoToolForm('denoise');
  assert.deepEqual(videoToolOptions('denoise', form), {}, "the guide's defaults are left to the service, and nothing says how much noise to remove");
  assert.deepEqual(videoToolRequest('denoise', 'lesson.mp3', 'clean', videoToolOptions('denoise', form)), { verb: 'denoise', args: { src: 'lesson.mp3', out: 'clean' } });
  const ogg = { ...form, container: 'ogg', audioCodec: 'flac', sampleRate: '32000' };
  assert.equal(videoToolIssue('denoise', ogg), null);
  assert.deepEqual(videoToolRequest('denoise', 'lesson.mp3', 'clean', videoToolOptions('denoise', ogg)),
    { verb: 'denoise', args: { src: 'lesson.mp3', out: 'clean', container: 'ogg', codec: 'flac', 'sample-rate': '32000' } });
  assert.equal(videoToolIssue('denoise', { ...form, tracks: [] }), null, 'no tracks are its business');
  assert.equal(videoToolIssue('denoise', { ...form, container: 'ogg' }), 'audioCodec', 'the codec must fit the file, as for the separation');
  assert.equal(isAudioToolVerb('denoise'), true);
  assert.equal(isAudioToolVerb('interpolate'), false);
});
