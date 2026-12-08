import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('./reel-stills.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = { exports: {} };
new Function('module', 'exports', 'require', code)(loaded, loaded.exports, () => { throw Error('Unexpected runtime import'); });
const { stillsSummary, stillMarks, activeRun, runLine, uncertainStills, estimateLines, confirmLabel, reviewReadiness, estimateQuery, runBody, money } = loaded.exports;

const still = (over = {}) => ({ assetId: 'a'.repeat(24), mime: 'image/png', size: 1000, createdAt: '2026-12-08T00:00:00.000Z', storyboardRevision: 1, outdated: false, ...over });
const view = (scenes, over = {}) => ({ storyboardRevision: 1, frame: '864x1536', scenes: scenes.map((s, i) => ({ sceneId: 'scene-' + (i + 1), position: i + 1, ...(s ? { still: s } : {}) })), runs: [], review: { status: 'none', stripFromStills: false }, capabilities: { generate: true, reconcile: true, compose: true }, ...over });
const estimate = (over = {}) => ({ stills: [{ sceneId: 'scene-1', position: 1, replaces: false }, { sceneId: 'scene-2', position: 2, replaces: false }, { sceneId: 'scene-3', position: 3, replaces: false }], image: { size: 'portrait', quality: 'low', pixels: '1024x1536', frame: '864x1536', count: 3, references: 0, earlierStill: true, holdMicros: 490000, totalHoldMicros: 1390000 }, reservationMicros: 1390000, style: { id: 'maple-editorial', name: 'Maple Editorial', revision: 1 }, model: 'm', storyboardRevision: 4, contextToken: 'f'.repeat(64), ...over });

test('says where the stills stand against the saved storyboard', () => {
  assert.equal(stillsSummary(view([])).line, 'Save the storyboard to generate its stills.');
  assert.deepEqual(stillsSummary(view([undefined, undefined, undefined])), { missing: [1, 2, 3], outdated: [], current: 0, total: 3, line: 'No stills yet. One is generated for each of the 3 scenes.', todo: [1, 2, 3] });
  assert.equal(stillsSummary(view([still(), still()])).line, 'Every scene has a still for the storyboard as it is saved now (2 scenes).');
  const mixed = stillsSummary(view([still(), undefined, still({ outdated: true }), still({ outdated: true }), undefined]));
  assert.equal(mixed.line, '1 of 5 scenes has a current still. Scenes 2 and 5 have none. Scenes 3 and 4 changed after their still was made.');
  assert.deepEqual(mixed.todo, [2, 3, 4, 5]);
  assert.equal(stillsSummary(view([still({ outdated: true })])).line, 'No scene has a current still (1 scene). Scene 1 changed after its still was made.');
});

test('marks a still as outdated, approved, waiting or not reviewed, and only when that means something', () => {
  const none = { status: 'none', stripFromStills: false };
  assert.deepEqual(stillMarks(undefined, none), ['No still yet']);
  assert.deepEqual(stillMarks(still(), none), []);
  assert.deepEqual(stillMarks(still({ outdated: true }), { status: 'approved', stripFromStills: true }), ['Outdated: this scene changed after its still was made']);
  assert.deepEqual(stillMarks(still({ reviewed: true, inStrip: true }), { status: 'approved', stripFromStills: true }), ['Approved']);
  assert.deepEqual(stillMarks(still({ reviewed: false, inStrip: false }), { status: 'approved', stripFromStills: true }), ['Not reviewed: made after the strip was approved']);
  assert.deepEqual(stillMarks(still({ inStrip: true }), { status: 'requested', stripFromStills: true }), ['In the strip waiting for review']);
  assert.deepEqual(stillMarks(still({ inStrip: false }), { status: 'requested', stripFromStills: true }), ['Not in the strip waiting for review']);
  // A still Maple could not cut to the frame is kept, and says so.
  assert.deepEqual(stillMarks(still({ uncropped: true }), none), ['Not cut to 9:16: kept as the image provider sent it. Generate it again before sending the stills for review']);
  // A strip someone uploaded by hand says nothing about which generated stills it shows.
  assert.deepEqual(stillMarks(still(), { status: 'approved', stripFromStills: false }), []);
});

test('describes a run while it works and when it ends, naming the scene it stopped at', () => {
  const position = id => Number(id.split('-')[1]);
  const run = (state, states, over = {}) => ({ id: 'r', state, storyboardRevision: 1, imageQuality: 'low', createdAt: '', stills: states.map((s, i) => ({ sceneId: 'scene-' + (i + 1), state: s.state ?? s, ...(s.error ? { error: s.error } : {}) })), ...over });
  assert.equal(runLine(run('queued', ['pending', 'pending']), position), 'Waiting to start: 2 stills.');
  assert.equal(runLine(run('running', ['stored', 'sent', 'pending']), position), 'Generating still 2 of 3 (scene 2). This can take a few minutes; you can leave this page.');
  assert.equal(runLine(run('generated', ['stored', 'stored', 'stored']), position), 'All 3 stills made.');
  assert.equal(runLine(run('generated', ['stored', { state: 'unsent', error: 'Daily generation budget reached.' }, 'pending']), position), '1 of 3 stills made. It stopped at scene 2: Daily generation budget reached. Nothing was sent for the scenes after it.');
  assert.match(runLine(run('uncertain', ['stored', { state: 'uncertain', error: 'The outcome of this request is not known.' }]), position), /^1 of 2 stills made\. It stopped at scene 2: The outcome of this request is not known\. What was set aside for it is kept until an owner records what the provider charged\.$/);
  assert.equal(runLine(run('failed', [{ state: 'failed', error: 'The image provider rejected the request.' }]), position), 'No still was made. It stopped at scene 1: The image provider rejected the request.');
  assert.equal(runLine(run('failed', ['pending'], { error: 'The storyboard changed.' }), position), 'No still was made. The storyboard changed.');
  const working = view([undefined], { runs: [run('generated', ['stored']), run('running', ['sent'])] });
  assert.equal(activeRun(working).state, 'running'); assert.equal(activeRun(view([undefined])), undefined);
  assert.deepEqual(uncertainStills(view([undefined], { runs: [{ ...run('uncertain', ['stored', 'uncertain']), id: 'run-9', stills: [{ sceneId: 'scene-1', state: 'stored' }, { sceneId: 'scene-2', state: 'uncertain', holdMicros: 490000 }] }, run('generated', ['stored'])] })), [{ runId: 'run-9', sceneId: 'scene-2', holdMicros: 490000 }]);
});

test('shows what a cost check found before the confirmation, with money only where the server sent it', () => {
  assert.deepEqual(estimateLines(estimate()), [
    '3 stills, one for scenes 1, 2 and 3.',
    "Each is made at 1024×1536 and cut to the reel's frame, 864×1536 (9:16). Quality: low. Style: Maple Editorial.",
    'Sent with each request so the scenes look like one set: the first still, for the ones after it.',
    'Sets aside $1.39 (up to $0.49 a still). You are charged what the provider reports, which is usually less; the rest is released.',
  ]);
  assert.equal(confirmLabel(estimate()), 'Generate 3 stills · sets aside $1.39');
  // One scene, replacing its still, with a character and two style references, one more left out.
  const one = estimate({ stills: [{ sceneId: 'scene-2', position: 2, replaces: true }], image: { size: 'portrait', quality: 'high', pixels: '1024x1536', frame: '864x1536', count: 1, references: 3, earlierStill: false, characterReferences: 1, referencesSkipped: 1, holdMicros: 980000, totalHoldMicros: 980000 }, character: { id: 'c', name: 'Mira', revision: 2, references: 1 } });
  assert.deepEqual(estimateLines(one), [
    '1 still, one for scene 2. It replaces the current still; the earlier image stays stored.',
    "Each is made at 1024×1536 and cut to the reel's frame, 864×1536 (9:16). Quality: high. Style: Maple Editorial.",
    'Sent with each request so the scenes look like one set: 1 image of Mira; 2 style reference images.',
    '1 style reference image is left out because it is not available to you in this project.',
    'Sets aside $0.98 (up to $0.98 a still). You are charged what the provider reports, which is usually less; the rest is released.',
  ]);
  assert.equal(confirmLabel(one), 'Generate 1 still · sets aside $0.98');
  // Someone who may not see costs gets no figure, in the lines or on the button.
  const { holdMicros, totalHoldMicros, ...image } = estimate().image; void holdMicros; void totalHoldMicros;
  const blind = estimate({ image, reservationMicros: undefined });
  assert.ok(estimateLines(blind).every(line => !line.includes('$'))); assert.equal(confirmLabel(blind), 'Generate 3 stills');
  assert.equal(money(410000), '$0.41'); assert.equal(money(0), '$0.00');
  assert.match(estimateLines(estimate({ stills: [{ sceneId: 'a', position: 1, replaces: true }, { sceneId: 'b', position: 2, replaces: false }], image: { ...estimate().image, count: 2 } }))[0], /^2 stills, one for scenes 1 and 2\. 1 replaces the current still/);
});

test('sends stills for review only when every scene has a current one and no round is open', () => {
  assert.deepEqual(reviewReadiness(view([still(), still()])), { ready: true, reason: 'Maple puts the stills on one strip, numbered by scene, and sends it for review. Each round is kept.' });
  assert.equal(reviewReadiness(view([still(), undefined, still({ outdated: true })])).reason, 'Scenes 2 and 3 need a current still before the stills can be sent for review.');
  assert.equal(reviewReadiness(view([undefined])).reason, 'Scene 1 needs a current still before the stills can be sent for review.');
  assert.equal(reviewReadiness(view([still()], { review: { status: 'requested', stripFromStills: true } })).reason, 'A stills strip is waiting for review.');
  assert.match(reviewReadiness(view([still()], { review: { status: 'approved', stripFromStills: true } })).reason, /approved\. A new round starts when the storyboard changes/);
  assert.equal(reviewReadiness(view([still()], { runs: [{ id: 'r', state: 'running', stills: [] }] })).ready, false);
  assert.deepEqual(reviewReadiness(view([still()], { capabilities: { generate: false, reconcile: false, compose: false } })), { ready: false, reason: '' });
  assert.deepEqual(reviewReadiness(view([])), { ready: false, reason: '' });
  // A still kept as the provider sent it cannot go on a strip.
  assert.deepEqual(reviewReadiness(view([still(), still({ uncropped: true })])), { ready: false, reason: 'The still for scene 2 was kept as the image provider sent it and cannot go on a strip. Generate it again first.' });
  assert.match(reviewReadiness(view([still({ uncropped: true }), still(), still({ uncropped: true })])).reason, /^The stills for scenes 1 and 3 were kept as the image provider sent them .* Generate them again first\.$/);
  // A returned or outdated round does not stop a new one.
  for (const status of ['returned', 'outdated', 'none']) assert.equal(reviewReadiness(view([still()], { review: { status, stripFromStills: true } })).ready, true, status);
});

test('asks the server for exactly what was chosen, and queues exactly what the cost check described', () => {
  assert.equal(estimateQuery({ imageQuality: 'low', anchor: true }), 'imageQuality=low&anchor=true');
  assert.equal(estimateQuery({ sceneIds: ['scene-2', 'scene-5'], imageQuality: 'high', characterId: 'c'.repeat(24), anchor: false, acknowledgeStrip: true }), `imageQuality=high&anchor=false&sceneIds=scene-2%2Cscene-5&characterId=${'c'.repeat(24)}&acknowledgeStrip=true`);
  // Product images are named in the cost check and repeated, exactly as costed, in the run.
  assert.equal(estimateQuery({ imageQuality: 'low', productAssetIds: ['a'.repeat(24), 'b'.repeat(24)], anchor: true }), `imageQuality=low&anchor=true&productAssetIds=${'a'.repeat(24)}%2C${'b'.repeat(24)}`);
  assert.equal(estimateQuery({ imageQuality: 'low', productAssetIds: [], anchor: true }), 'imageQuality=low&anchor=true');
  assert.deepEqual(runBody(estimate({ productAssetIds: ['a'.repeat(24)] }), 'event-3', false).productAssetIds, ['a'.repeat(24)]);
  const withProduct = estimateLines(estimate({ productAssetIds: ['a'.repeat(24)], image: { ...estimate().image, references: 2, productReferences: 1 } }));
  assert.ok(withProduct.includes('1 product image travels with every request. The product is drawn to match it: same shape, colours and details, with no logo or printed text.'));
  assert.ok(withProduct.some(line => line.includes('1 style reference image')), 'the product image is not counted as a style reference');
  assert.ok(estimateLines(estimate({ image: { ...estimate().image, references: 2, productReferences: 2 } })).some(line => line.startsWith('2 product images travel with every request. The product is drawn to match them')));
  assert.deepEqual(runBody(estimate(), 'event-1', false), { eventId: 'event-1', storyboardRevision: 4, sceneIds: ['scene-1', 'scene-2', 'scene-3'], imageQuality: 'low', anchor: true, contextToken: 'f'.repeat(64), confirmed: true });
  assert.deepEqual(runBody(estimate({ character: { id: 'char', name: 'Mira', revision: 1, references: 2 } }), 'event-2', true), { eventId: 'event-2', storyboardRevision: 4, sceneIds: ['scene-1', 'scene-2', 'scene-3'], imageQuality: 'low', anchor: true, characterId: 'char', acknowledgeStrip: true, contextToken: 'f'.repeat(64), confirmed: true });
});

test('a card Maple draws itself needs no still and is not counted', () => {
  const card = (scenes) => { const made = view(scenes); made.scenes[made.scenes.length - 1].drawn = true; return made; };
  // Two scenes with stills and an end card: nothing is missing, and the strip can go to review.
  assert.deepEqual(stillsSummary(card([still(), still(), undefined])), { missing: [], outdated: [], current: 2, total: 2, line: 'Every scene has a still for the storyboard as it is saved now (2 scenes). One scene is a card that Maple draws, with no still.', todo: [] });
  assert.equal(reviewReadiness(card([still(), still(), undefined])).ready, true);
  // A scene before the card still needs its own.
  assert.deepEqual(stillsSummary(card([still(), undefined, undefined])).todo, [2]);
  assert.equal(reviewReadiness(card([still(), undefined, undefined])).reason, 'Scene 2 needs a current still before the stills can be sent for review.');
  assert.equal(stillsSummary(card([undefined])).line, 'Every scene of this storyboard is a card that Maple draws, so there are no stills to generate.');
  assert.equal(reviewReadiness(card([undefined])).ready, false);
});
