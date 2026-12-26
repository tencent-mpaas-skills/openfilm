import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIDEO_TOOL_VERBS, initialVideoToolForm, isVideoToolVerb, videoToolIssue, videoToolOptions, videoToolRequest,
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
