import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const compile = name => ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = { exports: {} }; new Function('module', 'exports', 'require', compile('./reel-template.ts'))(loaded, loaded.exports, name => { throw Error('Unexpected runtime import ' + name); });
const { libraryKey, productLine, templateCost, templateLines, slotHint, blankProblems, applyBody, appliedLine, editFromRecipe, recipeNotice } = loaded.exports;

const slot = (key, label, max, use, required = true) => ({ key, label, max, example: '', use, required });
const shot = (key, kind, seconds, over = {}) => ({ key, label: 'Shot ' + key, kind, seconds, estimateMicros: kind === 'card' ? 0 : seconds * 69504, cuts: 2, ...over });
const ad = { id: 'product-ad-fast-cuts', version: 1, name: 'Product ad, fast cuts to music', description: '', presenter: 'optional', sound: 'track', slots: [slot('action', 'What someone does with it', 160, 'prompt'), slot('hook', 'Opening line', 40, 'drawn'), slot('name', 'Name on the end card', 40, 'drawn')],
  shots: [shot('reveal', 'product', 4, { reuse: 'product' }), shot('place', 'scenery', 3, { reuse: 'scenery' }), shot('use', 'hands', 4), shot('end', 'card', 2)], cuts: 7, lengthSeconds: 20.6, generatedSeconds: 11, estimateMicros: 11 * 69504, rate: { perSecondUsd: 0.07, readOn: '2026-12-08' } };
const talk = { ...ad, id: 'presenter-talks', name: 'Presenter talks about the product', presenter: 'required', sound: 'talking', slots: [slot('opening', 'First line', 110, 'spoken'), slot('voice', 'The voice', 200, 'prompt', false)] };
const product = (over = {}) => ({ id: 'p'.repeat(24), name: 'Hybrid sunscreen', revision: 3, photos: [{ assetId: 'a', mime: 'image/png', size: 10 }], clips: [], updatedAt: '', ...over });
const take = (sceneId, over = {}) => ({ id: 'take-' + sceneId, sceneId, position: 1, kind: 'silent', seconds: 4, durationMs: 4000, audio: false, chosen: true, assetId: 'asset-' + sceneId, mime: 'video/mp4', size: 2000000, ...over });
const ids = () => { let n = 0; return () => 'c' + ++n; };

test('a clip is kept in the library under the template and the shot it was made for', () => {
  assert.equal(libraryKey('product-ad-fast-cuts', 't-reveal'), 'product-ad-fast-cuts:reveal');
  assert.equal(productLine(product()), '1 photo, no logo, 0 clips');
  assert.equal(productLine(product({ photos: [{}, {}], logo: {}, clips: [{}] })), '2 photos, a logo, 1 clip');
});

test('a template says what it makes and what it is expected to cost, less what the product\'s library already holds', () => {
  assert.deepEqual(templateCost(ad), { shots: 3, seconds: 11, estimateMicros: 764544, reused: [] });
  const held = product({ clips: [{ key: 'product-ad-fast-cuts:reveal' }, { key: 'presenter-talks:still' }, { key: 'product-ad-fast-cuts:use' }, {}] });
  // Only a shot the template offers for reuse is filled from the library, and only a clip kept for this template's shot.
  assert.deepEqual(templateCost(ad, held), { shots: 2, seconds: 7, estimateMicros: 486528, reused: ['Shot reveal'] });
  const lines = templateLines(ad, held);
  assert.match(lines[0], /^The finished video is about 21 seconds in 7 cuts, cut from 3 clips/);
  assert.match(lines[1], /^2 clips and 7 seconds of video would be generated: about \$0\.49 on your own Google account, at about \$0\.07 a second\. This is not charged by starting from the template/);
  assert.equal(lines[2], 'Not generated again, because this product\'s library already holds a clip: “Shot reveal”.');
  assert.match(lines[3], /sound track you add yourself/);
  assert.equal(templateLines(talk).length, 3); assert.match(templateLines(talk)[2], /presenter’s own voice/);
});

test('each blank says who will read its words, and the blanks are checked before they are sent', () => {
  assert.equal(slotHint({ use: 'drawn' }), 'Drawn by Maple as text, exactly as written'); assert.equal(slotHint({ use: 'spoken' }), 'Spoken by the presenter'); assert.equal(slotHint({ use: 'prompt' }), 'Part of what the clip is asked to show');
  const blanks = { productId: 'p'.repeat(24), characterId: '', setting: 'A terrace', wording: { action: 'squeezes a little cream', hook: 'Sunscreen you will wear', name: 'Hybrid Sunscreen' } };
  assert.deepEqual(blankProblems(ad, blanks, product()), []);
  assert.deepEqual(blankProblems(ad, { ...blanks, setting: ' . ', wording: { ...blanks.wording, hook: ' ', name: 'x'.repeat(41), action: 'does {this}' } }, product({ photos: [] })),
    ['Add at least one photo of this product to the library: the clips are made to match it.', 'Say where the video is set.', '“What someone does with it” is up to 160 characters, with no braces.', 'Fill in “Opening line”.', '“Name on the end card” is up to 40 characters, with no braces.']);
  assert.deepEqual(blankProblems(ad, blanks, undefined), ['Choose the product.']);
  // A blank that is not required may be left empty; a presenter is needed only where the template says so.
  assert.deepEqual(blankProblems(talk, { ...blanks, wording: { opening: 'Try this one.' } }, product()), ['This template needs a presenter. Choose an approved character.']);
  assert.deepEqual(blankProblems(talk, { ...blanks, characterId: 'c'.repeat(24), wording: { opening: 'Try this one.' } }, product()), []);
});

test('the request names the template, the product, the presenter when there is one, and only the blanks that were filled', () => {
  const body = applyBody(talk, { productId: 'p'.repeat(24), characterId: 'c'.repeat(24), setting: '  A sunlit\n room ', wording: { opening: '  Try   this one. ', voice: ' ', stray: 'not a blank of this template' } }, 7);
  assert.deepEqual(body, { revision: 7, templateId: 'presenter-talks', productId: 'p'.repeat(24), characterId: 'c'.repeat(24), setting: 'A sunlit room', wording: { opening: 'Try this one.' }, confirmed: true });
  assert.equal('characterId' in applyBody(ad, { productId: 'p'.repeat(24), characterId: '', setting: 'A terrace', wording: {} }, 1), false);
  assert.equal(appliedLine({ template: { id: 'x', name: 'Product ad, fast cuts to music' }, scenes: 9, productAssetIds: [], reused: ['reveal'], toGenerate: { shots: 7, seconds: 27 }, mayGenerate: true }),
    'The storyboard, the clip plan and the cut list were filled from “Product ad, fast cuts to music”. 1 shot came from the product’s library and is not generated again. 7 clips (27 seconds) are left to generate under Clips, where the cost is shown first.');
  assert.match(appliedLine({ template: { id: 'x', name: 'T' }, scenes: 2, productAssetIds: [], reused: ['a', 'b'], toGenerate: { shots: 0, seconds: 0 }, mayGenerate: true }), /2 shots came from the product’s library and are not generated again\. Every shot already has a clip\.$/);
});

const recipe = { id: 'product-ad-fast-cuts', name: 'Product ad, fast cuts to music', productName: 'Hybrid sunscreen', sound: 'track', shots: [{ sceneId: 't-reveal', label: 'A bar of light reveals the product' }, { sceneId: 't-use', label: 'The product in use' }, { sceneId: 't-end', label: 'End card' }],
  cuts: [{ sceneId: 't-reveal', kind: 'take', fromMs: 400, toMs: 2000, speed: 1, text: 'Sunscreen you will wear', place: 'upper', join: 'cut' }, { sceneId: 't-use', kind: 'take', fromMs: 400, toMs: 1900, speed: 1, join: 'cut' }, { sceneId: 't-reveal', kind: 'take', fromMs: 2200, toMs: 3600, speed: 1, join: 'cut' },
    { sceneId: 't-use', kind: 'take', fromMs: 2100, toMs: 3500, speed: 1, text: 'Out now', join: 'dissolve', joinMs: 400 }, { sceneId: 't-end', kind: 'card', fromMs: 0, toMs: 2000, speed: 1, text: 'Hybrid Sunscreen', place: 'lower', join: 'dissolve', joinMs: 400 }] };

test('the template\'s cut list becomes an edit of the chosen takes: two cuts from one take, text to be drawn, and an end card', () => {
  const built = editFromRecipe(recipe, [take('t-reveal'), take('t-use'), take('t-reveal', { id: 'older', chosen: false })], ids(), { cutMinSeconds: 0.3 });
  assert.deepEqual(built.items, [
    { kind: 'take', cut: { id: 'c1', source: { kind: 'take', takeId: 'take-t-reveal' }, inMs: 400, outMs: 2000, speed: 1, join: 'cut' }, text: 'Sunscreen you will wear', place: 'upper' },
    { kind: 'take', cut: { id: 'c2', source: { kind: 'take', takeId: 'take-t-use' }, inMs: 400, outMs: 1900, speed: 1, join: 'cut' } },
    { kind: 'take', cut: { id: 'c3', source: { kind: 'take', takeId: 'take-t-reveal' }, inMs: 2200, outMs: 3600, speed: 1, join: 'cut' } },
    { kind: 'take', cut: { id: 'c4', source: { kind: 'take', takeId: 'take-t-use' }, inMs: 2100, outMs: 3500, speed: 1, join: 'dissolve', joinMs: 400 }, text: 'Out now', place: 'lower' },
    { kind: 'card', id: 'c5', text: 'Hybrid Sunscreen', ms: 2000, join: 'dissolve', joinMs: 400 }]);
  assert.deepEqual(built.missing, []); assert.deepEqual(built.sound, { kind: 'none' }); assert.equal(built.wantsTrack, true); assert.equal(built.voiceMissing, false);
  assert.equal(built.lengthMs, 1600 + 1500 + 1400 + 1000 + 1600);
  assert.equal(recipeNotice(built, false), 'An edit from the template: 5 cuts, 3 with text drawn by Maple. Add your sound track below, tick that you may use it, and choose it as the sound. Check it, then save it.');
  assert.match(recipeNotice(built, true), /The sound is your track\. Snap the cuts to its beat if it has a steady one\./);
  assert.match(recipeNotice(built, true, 'drawn'), /The end card carries the product’s logo\./); assert.match(recipeNotice(built, true, 'unread'), /logo could not be read, so the end card is text only\./);
});

test('a shot with no chosen take is left out and named, a short take is used as far as it goes, and a server without dissolves cuts hard', () => {
  const built = editFromRecipe(recipe, [take('t-use', { durationMs: 2300 })], ids(), { cutMinSeconds: 0.3 }, false);
  // The first cut that survives starts with a hard cut; the second cut of the short take would be 0.2 s, which is not a cut.
  assert.deepEqual(built.items, [{ kind: 'take', cut: { id: 'c1', source: { kind: 'take', takeId: 'take-t-use' }, inMs: 400, outMs: 1900, speed: 1, join: 'cut' } }, { kind: 'card', id: 'c2', text: 'Hybrid Sunscreen', ms: 2000, join: 'cut' }]);
  assert.deepEqual(built.missing, ['A bar of light reveals the product']);
  assert.match(recipeNotice(built, false), /Left out, because no take is chosen for it: “A bar of light reveals the product”\./);
  // A card with no words is not a card.
  assert.equal(editFromRecipe({ ...recipe, cuts: [{ ...recipe.cuts[4], text: undefined }] }, [], ids(), { cutMinSeconds: 0.3 }).items.length, 0);
});

test('where the sound is the presenter\'s voice, the talking take\'s cuts start where the video has got to, whatever was left out', () => {
  const talking = { id: 'presenter-talks', name: 'Presenter talks about the product', productName: 'Hybrid sunscreen', sound: 'talking', talkingSceneId: 't-talk', shots: [{ sceneId: 't-hands', label: 'Hands with the product' }],
    cuts: [{ sceneId: 't-talk', kind: 'take', fromMs: 0, toMs: 5500, speed: 1, join: 'cut' }, { sceneId: 't-hands', kind: 'take', fromMs: 500, toMs: 2500, speed: 1, join: 'cut' }, { sceneId: 't-talk', kind: 'take', fromMs: 7500, toMs: 13000, speed: 1, join: 'cut' },
      { sceneId: 't-still', kind: 'take', fromMs: 500, toMs: 2500, speed: 1, join: 'cut' }, { sceneId: 't-talk', kind: 'take', fromMs: 15000, toMs: 20000, speed: 1, join: 'cut' }, { sceneId: 't-end', kind: 'card', fromMs: 0, toMs: 2000, speed: 1, text: 'Hybrid Sunscreen', join: 'dissolve', joinMs: 400 }] };
  const voice = take('t-talk', { kind: 'talking', audio: true, durationMs: 25000, seconds: 25 });
  const all = editFromRecipe(talking, [voice, take('t-hands'), take('t-still')], ids(), { cutMinSeconds: 0.3 });
  assert.deepEqual(all.items.filter(item => item.kind === 'take' && item.cut.source.takeId === 'take-t-talk').map(item => [item.cut.inMs, item.cut.outMs]), [[0, 5500], [7500, 13000], [15000, 20000]]);
  assert.deepEqual(all.sound, { kind: 'asset', assetId: 'asset-t-talk', startMs: 0 }); assert.equal(all.wantsTrack, false);
  // With the second cutaway missing, the last talking cut moves two seconds earlier so the lips still match the voice.
  const less = editFromRecipe(talking, [voice, take('t-hands')], ids(), { cutMinSeconds: 0.3 });
  assert.deepEqual(less.items.filter(item => item.kind === 'take' && item.cut.source.takeId === 'take-t-talk').map(item => [item.cut.inMs, item.cut.outMs]), [[0, 5500], [7500, 13000], [13000, 18000]]);
  assert.deepEqual(less.missing, ['t-still']);
  // A talking take that came out shorter is used as far as it goes.
  const short = editFromRecipe(talking, [{ ...voice, durationMs: 16000 }, take('t-hands'), take('t-still')], ids(), { cutMinSeconds: 0.3 });
  assert.deepEqual(short.items.filter(item => item.kind === 'take' && item.cut.source.takeId === 'take-t-talk').map(item => [item.cut.inMs, item.cut.outMs]), [[0, 5500], [7500, 13000], [15000, 16000]]);
  // Without the talking take there is no voice to cut to, and the edit says so.
  const none = editFromRecipe(talking, [take('t-hands')], ids(), { cutMinSeconds: 0.3 });
  assert.deepEqual(none.sound, { kind: 'none' }); assert.equal(none.voiceMissing, true); assert.match(recipeNotice(none, false), /Choose the talking take first: its voice is the sound of this video\./);
});
