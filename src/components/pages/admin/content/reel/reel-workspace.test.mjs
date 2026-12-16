import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const load = (name, needs = {}) => {
  const code = ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, m = { exports: {} };
  new Function('module', 'exports', 'require', code)(m, m.exports, (id) => { if (needs[id]) return needs[id]; throw Error('Unexpected runtime import ' + id); });
  return m.exports;
};
const model = load('./model.ts'), assemble = load('./assemble.ts'), renderer = load('../reel-renderer.ts'), draw = load('./draw.ts', { '../reel-renderer': renderer, './assemble': assemble });
const scene = (id, over = {}) => ({ id, durationMs: 3000, narration: 'Press it slowly.', onScreenText: '', visualDirection: '', ...over });
const board = (over = {}) => ({ scenes: [scene('a'), scene('b'), scene('c')], beats: [], details: {}, continuity: { product: '', people: '', wardrobe: '', setting: '', lighting: '', grade: '', props: '', camera: '', exclude: '' }, locked: [], ...over });
const look = { background: '#fff4dd', foreground: '#092d49', accent: '#016499', brand: 'Blue Tokai' };

test('a locked scene is never changed, removed or split, and can be moved', () => {
  const b = board({ locked: ['b'] });
  assert.equal(model.patchScene(b, 'b', { narration: 'x' }), b);
  assert.equal(model.patchDetail(b, 'b', { subject: 'x' }), b);
  assert.equal(model.removeScene(b, 'b'), b);
  assert.equal(model.splitScene(b, 'b', 1500, 'n'), b);
  assert.deepEqual(model.moveScene(b, 1, 0).scenes.map((s) => s.id), ['b', 'a', 'c']);
  assert.deepEqual(model.toggleLock(b, 'b').locked, []);
});
test('scenes are added, copied, split and ordered without losing a word or a millisecond', () => {
  const b = board({ scenes: [scene('a', { narration: 'one two three four five six' }), scene('b')] });
  const split = model.splitScene(b, 'a', 1000, 'n');
  assert.deepEqual(split.scenes.map((s) => [s.id, s.durationMs]), [['a', 1000], ['n', 2000], ['b', 3000]]);
  assert.equal(split.scenes[0].narration + ' ' + split.scenes[1].narration, 'one two three four five six');
  assert.equal(model.splitScene(b, 'a', 200, 'n'), b);
  const copy = model.duplicateScene({ ...b, details: { a: model.blankDetail({ subject: 'press' }) } }, 'a', 'n');
  assert.equal(copy.scenes[1].id, 'n'); assert.equal(copy.details.n.subject, 'press'); assert.notEqual(copy.details.n, copy.details.a);
  assert.deepEqual(model.addScene(b, 0, 'n').scenes.map((s) => s.id), ['a', 'n', 'b']);
  assert.equal(model.moveScene(b, 0, 9), b);
  assert.equal(model.removeScene(board({ scenes: [scene('a')] }), 'a').scenes.length, 1);
});
test('new words put a checked claim back to unchecked, and only a claim with a source can be checked', () => {
  const b = board({ scenes: [scene('a', { claims: [{ id: 'c', text: 'x', status: 'verified', readOn: '2026-12-01', sourceUrl: 'https://a.test/p' }, { id: 'd', text: 'y', status: 'cut' }] })] });
  const next = model.patchScene(b, 'a', { narration: 'New words' }).scenes[0].claims;
  assert.deepEqual(next[0], { id: 'c', text: 'New words', status: 'unverified', sourceUrl: 'https://a.test/p' }); assert.equal(next[1].status, 'cut');
  assert.equal(model.patchScene(b, 'a', { durationMs: 2000 }).scenes[0].claims[0].status, 'verified');
  const loose = board({ scenes: [scene('a', { claims: [{ id: 'c', text: 'x', status: 'unverified' }] })] });
  assert.equal(model.confirmClaim(loose, 'a', 'c', '2026-12-16').scenes[0].claims[0].status, 'unverified');
});
test('undo takes back one change at a time, and typing in one field is one change', () => {
  let h = model.start(1);
  h = model.change(h, 2, 'words'); h = model.change(h, 3, 'words'); h = model.change(h, 4, 'length');
  assert.equal(model.undo(h).now, 3); assert.equal(model.undo(model.undo(h)).now, 1); assert.equal(model.redo(model.undo(h)).now, 4); assert.equal(model.undo(model.start(1)).now, 1);
});
test('there is one next step, in the order storyboard, pictures, video, review', () => {
  const at = (over) => model.nextStage({ hasScript: true, directed: true, dirty: false, approved: true, missing: 0, picturesState: 'approved', hasRender: true, renderCurrent: true, reviewed: true, musts: 0, attached: false, ...over });
  assert.deepEqual([at({ hasScript: false }), at({ directed: false }), at({ dirty: true, approved: false }), at({ approved: false, missing: 2 }), at({ missing: 2 }), at({ picturesState: 'none' }), at({ picturesState: 'returned' }), at({ picturesState: 'requested' }), at({ hasRender: false }), at({ renderCurrent: false }), at({ reviewed: false }), at({}), at({ attached: true })],
    ['script', 'direction', 'save', 'approve-board', 'pictures', 'send-pictures', 'send-pictures', 'review-pictures', 'video', 'video', 'check', 'attach', 'done']);
});
test('captions break evenly, never across a sentence, and not after a word that leans on the next', () => {
  assert.deepEqual(assemble.phrases('The guide gives 45 seconds to one minute as the range for the plunge.'), ['The guide gives 45 seconds', 'to one minute as the range', 'for the plunge.']);
  assert.deepEqual(assemble.phrases('Stop. Press slowly.'), ['Stop.', 'Press slowly.']); assert.deepEqual(assemble.phrases('  '), []);
  for (const text of ['Rushing the plunge can leave grit in the cup.', 'Serve immediately after plunging to avoid over-extraction.']) { const list = assemble.phrases(text); assert.equal(list.join(' '), text); assert.ok(list.every((p) => p.length <= 32)); }
  assert.deepEqual(assemble.twoLines('to one minute as the range', () => false), ['to one minute', 'as the range']); assert.deepEqual(assemble.twoLines('Press slowly.', () => true), ['Press slowly.']);
  const cues = assemble.timeCaptions('Stop. Press slowly and wait for a full minute before you pour.', 1000, 4000, 'a');
  assert.equal(cues[0].startMs, 1000); assert.equal(cues.at(-1).endMs, 5000); cues.slice(1).forEach((c, i) => assert.equal(c.startMs, cues[i].endMs));
});
const picture = (id) => ({ id: id.repeat(24), mime: 'image/png', size: 9, outdated: false, uploaded: true });
const track = (id, sceneId, words, over = {}) => ({ assetId: id.repeat(24), name: 'v', mime: 'audio/mp4', size: 9, durationMs: 3600, approximate: false, role: 'voice', sceneId, words, rights: { confirmed: true, at: '', mine: true }, ...over });
const base = (over = {}) => ({ scenes: [scene('a', { onScreenText: 'Slowly' }), scene('b')], details: { b: model.blankDetail({ transition: 'dissolve', movement: 'hold' }) }, pictures: new Map([['a', picture('1')], ['b', picture('2')]]), takes: [], tracks: [], settings: assemble.defaultSettings, ...over });
test('a still is held until its voice has ended; a line made for other words is not used', () => {
  const p = assemble.plan(base({ tracks: [track('3', 'a', 'Press it slowly.'), track('4', 'b', 'Older words')] }));
  assert.equal(p.spans[0].to, 3850); assert.equal(p.spans[0].stretched, true); assert.deepEqual(p.voice.map((v) => v.sceneId), ['a']);
  assert.equal(p.spans[1].from, 3450); assert.equal(p.spans[1].joinMs, 400); assert.equal(p.totalMs, 6450);
  assert.ok(p.cues.filter((c) => c.sceneId === 'a').every((c) => c.endMs <= 3600));
});
test('a clip is never held past its end, and a scene with neither clip nor picture is named', () => {
  const take = { id: '5'.repeat(24), sceneId: 'a', position: 1, kind: 'silent', seconds: 3, durationMs: 2500, audio: false, chosen: true, assetId: '6'.repeat(24), mime: 'video/mp4', size: 9 };
  const p = assemble.plan(base({ takes: [take], pictures: new Map() })); assert.equal(p.spans[0].to, 2500); assert.deepEqual(p.missing, [2]);
  const fast = assemble.plan(base({ takes: [take], settings: { ...assemble.defaultSettings, clips: { a: { inMs: 500, speed: 2 } } } })); assert.equal(fast.spans[0].to, 1000);
});
test('the saved edit names only stored files, keeps each scene, and is recognised until something changes', () => {
  const input = base({ tracks: [track('3', 'a', 'Press it slowly.')], settings: { ...assemble.defaultSettings, music: { assetId: '7'.repeat(24), startMs: 0 } } }), p = assemble.plan(input);
  const edit = assemble.toEdit(p, { overlays: new Map([['a', '8'.repeat(24)]]), captions: new Map(p.cues.map((c) => [c.text, '9'.repeat(24)])) }, input.settings);
  assert.deepEqual(edit.cuts.map((c) => [c.sceneId, c.source.assetId[0], c.join, c.motion ?? null]), [['a', '1', 'cut', 'push-in'], ['b', '2', 'dissolve', null]]);
  assert.equal(edit.cuts[0].overlay.enter, 'rise'); assert.equal(edit.cuts[1].look, 'fade'); assert.equal(edit.captions.y + 420 <= 1920 - 340, true); assert.equal(edit.duck, true);
  const saved = { revision: 1, updatedAt: '', ...edit }; assert.equal(assemble.editCurrent(saved, p, input.settings), true); assert.deepEqual(assemble.settingsOf(saved).music, input.settings.music);
  assert.equal(assemble.editCurrent(saved, assemble.plan({ ...input, scenes: [input.scenes[0], scene('b', { durationMs: 2000 })] }), input.settings), false);
  assert.equal(assemble.editCurrent(saved, p, { ...input.settings, musicDb: -20 }), false); assert.equal(assemble.editCurrent(null, p, input.settings), false);
});
test('words are set in the brand\'s own colours only where they can be read', () => {
  assert.equal(draw.inkOn('#016499', look), '#fff4dd'); assert.equal(draw.inkOn('#fff4dd', look), '#092d49');
  assert.equal(draw.inkOn('#888888', { ...look, background: '#999999', foreground: '#777777' }), '#111111'); assert.ok(draw.contrast('#ffffff', '#000000') > 20);
});
