import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const compile = name => ts.transpileModule(readFileSync(new URL(name, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const load = (name, require) => { const loaded = { exports: {} }; new Function('module', 'exports', 'require', compile(name))(loaded, loaded.exports, require); return loaded.exports; };
const renderer = load('./reel-renderer.ts', () => { throw Error('Unexpected runtime import'); });
const { cutMs, editMs, editFromChosen, sourceLine, editProblems, editBody, renderLine, activeRender, attachNeedsTick, readyRender, missingLine, drawOverlay, drawCard, trackMime, trackProblem, trackLine, beatLine, snapToBeat } = load('./reel-edit.ts', name => { if (name === './reel-renderer') return renderer; throw Error('Unexpected runtime import ' + name); });

const limits = { cuts: 60, totalSeconds: 180, cutMinSeconds: 0.3, cutMaxSeconds: 30, width: 1080, height: 1920, fps: 30, outputBytes: 26214400 };
const take = (n, over = {}) => ({ id: 't' + n, sceneId: 'scene-' + n, position: n, kind: 'silent', seconds: 4, durationMs: 4032, audio: true, chosen: true, assetId: 'a' + n, mime: 'video/mp4', size: 2000000, ...over });
const cut = (n, over = {}) => ({ id: 'c' + n, source: { kind: 'take', takeId: 't' + n }, inMs: 0, outMs: 2000, speed: 1, join: 'cut', ...over });
const render = (over = {}) => ({ id: 'r1', state: 'rendered', editRevision: 3, seconds: 12.4, cuts: 5, assetId: 'x'.repeat(24), mime: 'video/mp4', size: 5 * 1048576, createdAt: '', ...over });

test('a cut lasts its span at its speed, an image its span, and a dissolve shares its time between two cuts', () => {
  assert.equal(cutMs(cut(1, { inMs: 500, outMs: 3500, speed: 2 })), 1500);
  assert.equal(cutMs(cut(1, { source: { kind: 'image', assetId: 'i' }, outMs: 1500, speed: 4 })), 1500);
  const cuts = [cut(1), cut(2, { join: 'dissolve', joinMs: 400 }), cut(3, { join: 'dissolve' })];
  assert.equal(editMs(cuts), 6000 - 400 - 500);
  // A server without the dissolve filter joins with hard cuts, so the length is the plain sum.
  assert.equal(editMs(cuts, false), 6000);
});

test('a first edit is the chosen take of each scene in storyboard order, and says which scenes it leaves out', () => {
  let n = 0; const id = () => 'new-' + ++n;
  const takes = [take(3, { kind: 'talking' }), take(1), take(2, { chosen: false }), take(1, { id: 't1-old', chosen: false }), take(4, { position: null })];
  const first = editFromChosen(takes, id);
  assert.deepEqual(first.cuts, [{ id: 'new-1', source: { kind: 'take', takeId: 't1' }, inMs: 0, outMs: 4032, speed: 1, join: 'cut' }, { id: 'new-2', source: { kind: 'take', takeId: 't3' }, inMs: 0, outMs: 4032, speed: 1, join: 'cut' }]);
  assert.deepEqual(first.missing, [2]); assert.equal(first.talking.id, 't3'); assert.deepEqual(first.sound, { kind: 'none' });
  assert.equal(missingLine(first.missing), 'Scene 2 has no chosen take and is left out.');
  assert.equal(missingLine([2, 5]), 'Scenes 2 and 5 have no chosen take and are left out.'); assert.equal(missingLine([]), '');
  assert.equal(sourceLine(first.cuts[1], takes), 'Scene 3, talking take of 4.0 s');
  assert.equal(sourceLine(cut(9), takes), 'A take that is no longer stored'); assert.equal(sourceLine(cut(1, { source: { kind: 'image', assetId: 'i' } }), takes), 'A card or image, held');
});

test('an edit is checked in words before it is sent', () => {
  const takes = [take(1), take(2)];
  assert.deepEqual(editProblems([], takes, limits, true), ['Add at least one cut.']);
  assert.deepEqual(editProblems([cut(1), cut(2, { join: 'dissolve', joinMs: 400 })], takes, limits, true), []);
  assert.deepEqual(editProblems([cut(1, { outMs: 5000 })], takes, limits, true), ['Cut 1 runs past the end of its take (4.0 s).']);
  assert.deepEqual(editProblems([cut(1, { inMs: 2000, outMs: 1000 })], takes, limits, true), ['Cut 1 ends before it begins.']);
  assert.deepEqual(editProblems([cut(1, { outMs: 1000, speed: 4 })], takes, limits, true), ['Cut 1 would last 0.25 s on screen. A cut lasts 0.3 to 30 s.']);
  assert.deepEqual(editProblems([cut(1, { outMs: 1200, speed: 4 })], takes, limits, true), []);
  assert.deepEqual(editProblems([cut(9)], takes, limits, true), ['Cut 1 uses a take that is no longer stored.']);
  assert.deepEqual(editProblems([cut(1, { overlay: { assetId: 'o', fadeMs: 1200 } })], takes, limits, true), ['The text on cut 1 fades for longer than the cut lasts.']);
  assert.deepEqual(editProblems([cut(1), cut(2, { join: 'dissolve', joinMs: 1500 })], takes, limits, true), ['The dissolve into cut 2 is longer than half of the cuts it joins.']);
  // Where the server cannot dissolve, a dissolve is not held against the edit.
  assert.deepEqual(editProblems([cut(1), cut(2, { join: 'dissolve', joinMs: 1500 })], takes, limits, false), []);
  assert.deepEqual(editProblems(Array.from({ length: 61 }, (_, n) => cut(1, { id: 'c' + n })), takes, limits, true), ['An edit holds up to 60 cuts.']);
  assert.match(editProblems(Array.from({ length: 50 }, (_, n) => cut(1, { id: 'c' + n, outMs: 4000 })), takes, limits, true)[0], /^This edit would last 200\.0 s\. A reel is put together up to 180 s\.$/);
});

test('the edit is sent as IDs and numbers, with a hard cut first and dissolve times only for dissolves', () => {
  const body = editBody([cut(1, { join: 'dissolve', joinMs: 300, inMs: 500.4 }), cut(2, { join: 'dissolve' }), cut(3, { source: { kind: 'image', assetId: 'i' }, inMs: 700, speed: 3, overlay: { assetId: 'o', fadeMs: 200 } })], { kind: 'asset', assetId: 'a2', startMs: 0 });
  assert.deepEqual(body, { cuts: [{ id: 'c1', source: { kind: 'take', takeId: 't1' }, inMs: 500, outMs: 2000, speed: 1, join: 'cut' }, { id: 'c2', source: { kind: 'take', takeId: 't2' }, inMs: 0, outMs: 2000, speed: 1, join: 'dissolve', joinMs: 500 },
    { id: 'c3', source: { kind: 'image', assetId: 'i' }, inMs: 0, outMs: 2000, speed: 1, overlay: { assetId: 'o', fadeMs: 200 }, join: 'cut' }], sound: { kind: 'asset', assetId: 'a2', startMs: 0 } });
});

test('a render is described where it stands, and a finished one of the saved edit can be attached', () => {
  assert.equal(renderLine(render({ state: 'queued' })), 'Waiting to start: 12.4 s from 5 cuts. One video is put together at a time on the server.');
  assert.match(renderLine(render({ state: 'running' })), /^Putting the video together: 12\.4 s from 5 cuts\./);
  assert.equal(renderLine(render()), 'Ready: 12.4 s from 5 cuts, 5.0 MB.');
  assert.equal(renderLine(render({ state: 'failed', error: 'The video tool could not put this edit together.' })), 'The video was not made. The video tool could not put this edit together.');
  const view = { edit: { revision: 3 }, renders: [render({ id: 'r2', state: 'running' }), render(), render({ id: 'r0', editRevision: 2 })] };
  assert.equal(activeRender(view).id, 'r2'); assert.equal(readyRender(view).id, 'r1');
  assert.equal(readyRender({ edit: { revision: 4 }, renders: view.renders }), undefined);
  // Attaching past unapproved stills waits for the tick; approved stills need none.
  assert.equal(attachNeedsTick(false, false), true); assert.equal(attachNeedsTick(false, true), false); assert.equal(attachNeedsTick(true, false), false);
});

test('text is drawn by Maple onto a clear frame, inside the margins, and refused when it does not fit', () => {
  const calls = []; const ctx = { font: '', fillStyle: '', textBaseline: '', textAlign: '', clearRect: (...a) => calls.push(['clear', ...a]), fillRect: (...a) => calls.push(['rect', ...a]), fillText: (...a) => calls.push(['text', ...a]), measureText(text) { return { width: text.length * parseInt(/(\d+)px/.exec(this.font)[1], 10) * 0.5 }; } };
  const lower = drawOverlay(ctx, 'One vase is enough', 'lower');
  assert.deepEqual(calls[0], ['clear', 0, 0, 1080, 1920]);
  const plate = calls.find(c => c[0] === 'rect'), words = calls.filter(c => c[0] === 'text');
  assert.equal(plate[1], 96); assert.equal(plate[3], 888); assert.ok(plate[2] > 1920 * 0.5 && plate[2] + plate[4] <= 1920 * 0.84, 'the plate sits in the lower third, above the bottom margin');
  assert.equal(words.map(w => w[1]).join(' '), 'One vase is enough'); assert.ok(words.every(w => w[2] === 120)); assert.ok(lower.fontSize >= 24);
  assert.ok(drawOverlay(ctx, 'Top', 'upper').top < 1920 * 0.2); assert.ok(Math.abs(drawOverlay(ctx, 'Middle', 'centre').top - 1920 / 2) < 120);
  assert.throws(() => drawOverlay(ctx, 'word '.repeat(400), 'lower'), /does not fit/);
  calls.length = 0; const card = drawCard(ctx, 'Sun protection you will want to wear');
  assert.deepEqual(calls[0], ['rect', 0, 0, 1080, 1920]); assert.ok(card.lines >= 1); assert.ok(calls.filter(c => c[0] === 'text').every(c => c[2] === 96));
  assert.equal('logo' in card, false);
  // With a logo, the stored picture is set above the text at its own proportions, inside its box, and the two are centred together.
  const drawing = { ...ctx, measureText: ctx.measureText, drawImage: (...a) => calls.push(['image', ...a]) }, picture = { name: 'the stored logo' };
  calls.length = 0; const branded = drawCard(drawing, 'Hybrid Sunscreen', undefined, { image: picture, width: 1200, height: 400 });
  const placed = calls.find(c => c[0] === 'image');
  assert.deepEqual(placed, ['image', picture, 96, branded.logo.y, 480, 160]); assert.deepEqual(branded.logo, { x: 96, y: branded.logo.y, width: 480, height: 160 });
  assert.equal(branded.top, branded.logo.y + 160 + 56); assert.ok(calls.filter(c => c[0] === 'text').every(c => c[3] >= branded.top));
  const block = branded.lines * branded.fontSize * 1.2; assert.ok(Math.abs((branded.logo.y + (160 + 56 + block) / 2) - 960) <= 1, 'logo and text are centred together');
  // A tall logo is held to the height of its box; a small one is enlarged at most one and a half times.
  assert.deepEqual(drawCard(drawing, 'x', undefined, { image: picture, width: 300, height: 900 }).logo, { x: 96, y: drawCard(drawing, 'x', undefined, { image: picture, width: 300, height: 900 }).logo.y, width: 107, height: 320 });
  const small = drawCard(drawing, 'x', undefined, { image: picture, width: 100, height: 50 }).logo; assert.equal(small.width, 150); assert.equal(small.height, 75);
  // A canvas that cannot place a picture, or a logo with no size, leaves a text card.
  assert.equal('logo' in drawCard(ctx, 'x', undefined, { image: picture, width: 100, height: 50 }), false); assert.equal('logo' in drawCard(drawing, 'x', undefined, { image: picture, width: 0, height: 50 }), false);
});

test('a sound track is an MP3 or M4A of up to 20 MiB, and is shown only as a named file with its length', () => {
  assert.equal(trackMime({ name: 'a.mp3', type: 'audio/mpeg' }), 'audio/mpeg'); assert.equal(trackMime({ name: 'a.MP3', type: '' }), 'audio/mpeg');
  assert.equal(trackMime({ name: 'a.m4a', type: 'audio/x-m4a' }), 'audio/mp4'); assert.equal(trackMime({ name: 'a.m4a', type: '' }), 'audio/mp4'); assert.equal(trackMime({ name: 'a.m4a', type: 'audio/mp4' }), 'audio/mp4');
  for (const file of [{ name: 'a.wav', type: 'audio/wav' }, { name: 'a.mp3.exe', type: 'application/octet-stream' }, { name: 'a.html', type: 'text/html' }, { name: 'a.aac', type: 'audio/aac' }]) assert.equal(trackMime(file), null);
  assert.equal(trackProblem({ name: 'a.wav', type: 'audio/wav', size: 10 }), 'Choose an MP3 or M4A file.');
  assert.equal(trackProblem({ name: 'a.mp3', type: 'audio/mpeg', size: 21 * 1048576 }), 'Choose a sound track of up to 20 MiB.'); assert.equal(trackProblem({ name: 'a.mp3', type: 'audio/mpeg', size: 5 * 1048576 }), '');
  const track = { assetId: 'a', name: 'summer theme.mp3', mime: 'audio/mpeg', size: 3.4 * 1048576, durationMs: 125400, approximate: true, rights: { confirmed: false } };
  assert.equal(trackLine(track), 'summer theme.mp3 · about 2:05 · MP3, 3.4 MB');
  assert.equal(trackLine({ ...track, mime: 'audio/mp4', approximate: false, durationMs: 30000 }), 'summer theme.mp3 · 0:30 · M4A, 3.4 MB');
  assert.equal(beatLine(track), '');
  assert.equal(beatLine({ ...track, beats: { found: true, bpm: 103.99, offsetMs: 441, confidence: 5.8, steady: true } }), 'Its beat is steady at 104.0 beats a minute, so cuts can be snapped to it.');
  assert.match(beatLine({ ...track, beats: { found: true, bpm: 113, offsetMs: 0, confidence: 1.7, steady: false } }), /not steadily enough to snap cuts to\.$/);
  assert.equal(beatLine({ ...track, beats: { found: false, reason: 'No beat was found in this track.' } }), 'No beat was found in this track.');
});

test('snapping moves each cut\'s end to the nearest beat, keeps every cut usable and inside its source, and changes nothing it cannot place', () => {
  const limits = { cutMinSeconds: 0.3, cutMaxSeconds: 30 }, beat = { bpm: 120, offsetMs: 100 }, max = () => 4000;
  // Beats fall at 100, 600, 1100, 1600 ms. Three cuts of 0.9, 1.3 and 0.7 s end at 900, 2200 and 2900: they move to 1100, 2100 and 3100 on the edit's own clock.
  const snapped = snapToBeat([cut(1, { outMs: 900 }), cut(2, { outMs: 1300 }), cut(3, { outMs: 700 })], beat, 0, max, limits);
  assert.deepEqual(snapped.cuts.map(c => c.outMs), [1100, 1500, 500]); assert.equal(snapped.moved, 3);
  const ends = snapped.cuts.reduce((all, c) => [...all, (all.at(-1) ?? 0) + cutMs(c)], []); assert.deepEqual(ends, [1100, 2600, 3100]);
  for (const end of ends) assert.equal((end - 100) % 500, 0);
  // A cut played at double speed uses twice the source for the same time on screen, and the sound's own start shifts the grid.
  assert.deepEqual(snapToBeat([cut(1, { outMs: 2000, speed: 2 })], beat, 0, max, limits).cuts[0].outMs, 2200);
  assert.deepEqual(snapToBeat([cut(1, { outMs: 900 })], beat, 250, max, limits).cuts[0].outMs, 850);
  // A cut already at the end of its source takes the beat before; a cut no beat suits is left alone.
  assert.deepEqual(snapToBeat([cut(1, { outMs: 1000 })], beat, 0, () => 1000, limits).cuts[0].outMs, 600);
  const stuck = snapToBeat([cut(1, { outMs: 350 })], { bpm: 60, offsetMs: 0 }, 0, () => 400, limits);
  assert.deepEqual([stuck.cuts[0].outMs, stuck.moved], [350, 0]);
  // A dissolve shares its time with the cut before, and the end still lands on a beat.
  const mixed = snapToBeat([cut(1, { outMs: 1100 }), cut(2, { outMs: 1300, join: 'dissolve', joinMs: 400 })], beat, 0, max, limits);
  assert.equal((1100 - 400 + cutMs(mixed.cuts[1]) - 100) % 500, 0);
});
