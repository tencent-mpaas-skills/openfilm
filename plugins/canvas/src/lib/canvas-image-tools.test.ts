import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_TOOL_VERBS, initialImageToolForm, imageToolIssue, imageToolOptions, imageToolRequest, isImageToolVerb,
  type ImageToolForm, type ImageToolVerb,
} from './canvas-image-tools.ts';

test('each image tool starts from its guide\'s defaults: super-resolution at 2x, cutout at 1.0-lite, prompts empty', () => {
  for (const verb of IMAGE_TOOL_VERBS) {
    const form = initialImageToolForm(verb);
    assert.equal(form.scaleMode, 'percent');
    assert.equal(form.percent, verb === 'image-upscale' ? '2' : '');
    assert.equal(form.width, '');
    assert.equal(form.height, '');
    assert.equal(form.longSide, '');
    assert.equal(form.shortSide, '');
    assert.equal(form.aspectRatio, '');
    assert.equal(form.version, '1.0-lite');
    assert.equal(form.prompt, '');
  }
  assert.equal(isImageToolVerb('image-beauty'), true);
  assert.equal(isImageToolVerb('image'), false);
  assert.equal(isImageToolVerb(undefined), false);
  assert.deepEqual(imageToolOptions('image-repair', initialImageToolForm('image-repair')), {});
});

test('image tool settings are checked against the guides\' limits', () => {
  const check = (verb: ImageToolVerb, patch: Partial<ImageToolForm>) => imageToolIssue(verb, { ...initialImageToolForm(verb), ...patch });
  /* 图像超分 */
  assert.equal(check('image-upscale', {}), null, 'percent mode at 2x');
  assert.equal(check('image-upscale', { percent: '' }), null, 'percent left to the service');
  assert.equal(check('image-upscale', { percent: '1' }), null);
  assert.equal(check('image-upscale', { percent: '10' }), null);
  assert.equal(check('image-upscale', { percent: '2.5' }), null);
  assert.equal(check('image-upscale', { percent: '0.9' }), 'percent');
  assert.equal(check('image-upscale', { percent: '10.1' }), 'percent');
  assert.equal(check('image-upscale', { percent: 'two' }), 'percent');
  assert.equal(check('image-upscale', { scaleMode: 'fixed', width: '1920', height: '1080' }), null);
  assert.equal(check('image-upscale', { scaleMode: 'fixed', width: '0' }), 'upscaleSize');
  assert.equal(check('image-upscale', { scaleMode: 'fixed', width: '10241' }), 'upscaleSize');
  assert.equal(check('image-upscale', { scaleMode: 'fixed', height: '1080.5' }), 'upscaleSize');
  assert.equal(check('image-upscale', { scaleMode: 'aspect', longSide: '1', shortSide: '10240' }), null);
  assert.equal(check('image-upscale', { scaleMode: 'aspect', shortSide: '10241' }), 'upscaleSize');
  assert.equal(check('image-upscale', { scaleMode: 'percent', percent: '2', width: '0' }), null, 'sizes of another mode are not sent');
  /* AI 扩图 */
  assert.equal(check('image-outpaint', { aspectRatio: '16:9' }), null);
  assert.equal(check('image-outpaint', { aspectRatio: '5:2' }), 'aspectRatio');
  assert.equal(check('image-outpaint', {}), 'outpaintTarget');
  assert.equal(check('image-outpaint', { width: '1920' }), null);
  assert.equal(check('image-outpaint', { height: '1080' }), null);
  assert.equal(check('image-outpaint', { width: '127' }), 'outpaintSize');
  assert.equal(check('image-outpaint', { width: '4097' }), 'outpaintSize');
  assert.equal(check('image-outpaint', { width: '4096', height: '2048' }), null);
  assert.equal(check('image-outpaint', { width: '4096', height: '2304' }), 'outpaintShort');
  assert.equal(check('image-outpaint', { aspectRatio: '4:5', width: '1920', height: '1080' }), null);
  /* prompts */
  assert.equal(check('image-erase', { prompt: '擦除右下角的水印' }), null);
  assert.equal(check('image-erase', {}), 'promptRequired');
  assert.equal(check('image-erase', { prompt: '   ' }), 'promptRequired');
  assert.equal(check('image-beauty', {}), 'promptRequired');
  assert.equal(check('image-beauty', { prompt: '皮肤磨平一些，整体提亮' }), null);
  assert.equal(check('image-repair', {}), null);
});

test('an image tool request carries its settings under the get command\'s flags', () => {
  const opts = (verb: ImageToolVerb, patch: Partial<ImageToolForm>) => imageToolOptions(verb, { ...initialImageToolForm(verb), ...patch });
  assert.deepEqual(imageToolRequest('image-repair', 'assets/image/a.jpg', 'fixed', {}),
    { verb: 'image-repair', args: { src: 'assets/image/a.jpg', out: 'fixed' } });
  assert.deepEqual(imageToolRequest('image-upscale', 'a.png', 'big', opts('image-upscale', { percent: '2.5' })),
    { verb: 'image-upscale', args: { src: 'a.png', out: 'big', mode: 'percent', percent: '2.5' } });
  assert.deepEqual(imageToolRequest('image-upscale', 'a.png', 'big', opts('image-upscale', { scaleMode: 'aspect', longSide: '2560', shortSide: '1440', width: '99' })),
    { verb: 'image-upscale', args: { src: 'a.png', out: 'big', mode: 'aspect', 'long-side': '2560', 'short-side': '1440' } },
    'only the sides of the chosen mode are sent');
  assert.deepEqual(imageToolRequest('image-upscale', 'a.png', 'big', opts('image-upscale', { scaleMode: 'fixed', width: '1920', height: '1080' })),
    { verb: 'image-upscale', args: { src: 'a.png', out: 'big', mode: 'fixed', width: '1920', height: '1080' } });
  assert.deepEqual(imageToolRequest('image-outpaint', 'a.png', 'wide', opts('image-outpaint', { aspectRatio: '16:9', width: '1920', height: '1080' })),
    { verb: 'image-outpaint', args: { src: 'a.png', out: 'wide', 'aspect-ratio': '16:9', width: '1920', height: '1080' } });
  assert.deepEqual(imageToolRequest('image-outpaint', 'a.png', 'wide', opts('image-outpaint', { aspectRatio: '4:5' })),
    { verb: 'image-outpaint', args: { src: 'a.png', out: 'wide', 'aspect-ratio': '4:5' } });
  assert.deepEqual(imageToolRequest('image-cutout', 'a.png', 'subject', opts('image-cutout', { version: '1.0-flash' })),
    { verb: 'image-cutout', args: { src: 'a.png', out: 'subject', version: '1.0-flash' } });
  assert.deepEqual(imageToolRequest('image-erase', 'a.png', 'clean', opts('image-erase', { prompt: '  擦除水印  ' })),
    { verb: 'image-erase', args: { src: 'a.png', out: 'clean', prompt: '擦除水印' } });
  assert.deepEqual(imageToolRequest('image-beauty', 'a.png', 'pretty', opts('image-beauty', { prompt: '整体提亮' })),
    { verb: 'image-beauty', args: { src: 'a.png', out: 'pretty', prompt: '整体提亮' } });
});
