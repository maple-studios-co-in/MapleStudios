import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('./reel-clips.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = { exports: {} };
new Function('module', 'exports', 'require', code)(loaded, loaded.exports, () => { throw Error('Unexpected runtime import'); });
const { clipMoney, clipsSummary, planLine, speechLine, takeMarks, takeLine, libraryLine, activeClipRun, clipRunLine, clipSpentLine, openRequests, clipEstimateLines, clipConfirmLabel, clipEstimateQuery, clipRunBody, planDraft, planProblem, planEntry, planBody, entryState } = loaded.exports;

const limits = { minSeconds: 3, maxSeconds: 15 };
const take = (over = {}) => ({ id: 't1', assetId: 'a'.repeat(24), mime: 'video/mp4', size: 2000000, kind: 'silent', seconds: 4, step: 0, durationMs: 4032, width: 720, height: 1280, audio: true, checks: { shape: true, length: true }, createdAt: '2026-12-08T00:00:00.000Z', storyboardRevision: 1, outdated: false, madeWith: { productAssetIds: [] }, provider: 'gemini-omni-flash', ...over });
const scene = (n, over = {}) => ({ sceneId: 'scene-' + n, position: n, plan: { sceneId: 'scene-' + n, kind: 'silent', seconds: 4 }, takes: [], ...over });
const entry = (index, over = {}) => ({ index, sceneId: 'scene-' + (index + 1), step: 0, steps: 1, kind: 'silent', seconds: 4, state: 'stored', estimateMicros: 278016, ...over });
const run = (over = {}) => ({ id: 'r1', state: 'generated', storyboardRevision: 1, provider: 'gemini-omni-flash', mine: true, entries: [entry(0), entry(1), entry(2)], estimateMicros: 834048, createdAt: '2026-12-08T00:00:00.000Z', ...over });
const rate = { perSecondUsd: 0.07, outputPerMillionUsd: 12, inputPerMillionUsd: 1.5, outputTokensPerSecond: 5792, readOn: '2026-12-08', source: 'https://aistudio.google.com/docs/pricing' };
const provider = { id: 'gemini-omni-flash', name: 'Gemini Omni Flash', model: 'gemini-omni-1.2-flash', account: 'your own Google account', limitsNote: 'Google limits this model for your whole Google project.' };
const estimate = (over = {}) => ({ provider, connection: { connected: true, tested: true }, clips: [1, 2, 3].map(n => ({ sceneId: 'scene-' + n, position: n, kind: 'silent', seconds: 4, requests: [{ step: 0, seconds: 4, images: 0, estimateMicros: 278016 }], takes: 0 })), images: { character: 0, product: 0, most: 6 }, video: { resolution: '720p', aspect: '9:16' },
  totals: { requests: 3, seconds: 12, clipsMicros: 834048, transcriptMicros: 0, estimateMicros: 834048 }, rate, caps: { requests: 12, seconds: 90 }, useStills: true, transcript: true, notices: { noStill: [1, 2, 3], exactFirstFrame: false }, storyboardRevision: 1, contextToken: 'a'.repeat(64), ...over });

test('money on a person\'s own account is never shown as nothing when it is something', () => {
  assert.equal(clipMoney(0), '$0.00'); assert.equal(clipMoney(3950), 'under $0.01'); assert.equal(clipMoney(278016), '$0.28'); assert.equal(clipMoney(1042560), '$1.04');
});

test('the summary says which scenes have a take, which need one chosen, and which have none by plan', () => {
  assert.equal(clipsSummary({ scenes: [] }).line, 'Save the storyboard to generate its clips.');
  assert.equal(clipsSummary({ scenes: [scene(1), scene(2)] }).line, 'No clips yet. 2 scenes get one.');
  const some = clipsSummary({ scenes: [scene(1, { takes: [take()] }), scene(2), scene(3, { plan: { sceneId: 'scene-3', kind: 'none' } })] });
  assert.equal(some.line, '1 of 2 scenes has a take. Scene 2 has none. Choose a take for scene 1. 1 scene has no clip by plan.');
  assert.deepEqual([some.missing, some.unchosen], [[2], [1]]);
  // An outdated take does not count, and neither does a choice of one.
  assert.deepEqual(clipsSummary({ scenes: [scene(1, { takes: [take({ outdated: true })], chosenTakeId: 't1' })] }).missing, [1]);
  assert.equal(clipsSummary({ scenes: [scene(1, { takes: [take()], chosenTakeId: 't1' })] }).line, 'Every scene that gets a clip has a take (1 scene).');
  assert.equal(clipsSummary({ scenes: [scene(1, { plan: { sceneId: 'scene-1', kind: 'none' } })] }).line, 'Every scene is planned to have no clip.');
});

test('a plan and a take are described in a few words', () => {
  assert.equal(planLine({ sceneId: 's', kind: 'silent', seconds: 6 }), 'Silent, 6 s');
  assert.equal(planLine({ sceneId: 's', kind: 'none' }), 'No clip: drawn by Maple in the edit');
  assert.equal(planLine({ sceneId: 's', kind: 'talking', steps: [{ seconds: 15, lines: ['a'] }, { seconds: 10, lines: ['b'] }] }), 'Talking, 25 s in 2 steps (15 + 10)');
  assert.deepEqual(takeMarks(take(), 't1'), ['Chosen']);
  // A take from the product's library says where it came from and that it cost nothing this time; any other says what it cost, when that is known.
  assert.equal(takeLine(take({ provider: 'library', costMicros: undefined }), 1), 'Take 1 · 4 s · from the product library, no cost this time');
  assert.equal(takeLine(take({ costMicros: 278766 }), 2), 'Take 2 · 4 s · about $0.28'); assert.equal(takeLine(take(), 3), 'Take 3 · 4 s');
  assert.match(libraryLine({ takes: [take({ provider: 'library' })] }, 'Hybrid sunscreen'), /^This shot was filled from the library of Hybrid sunscreen: nothing was generated or charged for it this time\. Generate a fresh take if you want a new one; its cost is shown first, like any clip\.$/);
  // Once the scene has a take of its own, or its library take is outdated, there is nothing to say.
  assert.equal(libraryLine({ takes: [take({ provider: 'library' }), take({ id: 't2' })] }, 'x'), ''); assert.equal(libraryLine({ takes: [take({ provider: 'library', outdated: true })] }, 'x'), ''); assert.equal(libraryLine({ takes: [] }, 'x'), '');
  assert.deepEqual(takeMarks(take({ outdated: true, checks: { shape: false, length: false }, width: 1280, height: 720, durationMs: 9000 })), ['Outdated: the scene, its plan or its still changed after this take was made', 'Not 9:16: this clip is 1280×720', 'Its length is 9.0 s, not the 4 s that were asked for']);
  assert.deepEqual(takeMarks(take({ kind: 'talking', step: 1, seconds: 25 })), ['Continues an earlier take to 25 s']);
});

test('the transcript check is put beside the script in words, and an unchecked take says why', () => {
  assert.equal(speechLine(take()), '');
  const speech = transcript => take({ kind: 'talking', speech: { lines: ['Try this one.'], transcript } });
  assert.equal(speechLine(speech({ text: 'Try this one.', match: true, missing: [], extra: [], repeated: [], at: '' })), 'The transcript matches the script, word for word.');
  assert.equal(speechLine(speech({ text: 'try this this one now', match: false, missing: ['today'], extra: ['now'], repeated: ['this'], at: '' })), 'The transcript differs from the script. Said twice: “this”. Not heard: “today”. Not in the script: “now”.');
  assert.equal(speechLine(speech({ text: '', match: false, missing: ['try'], extra: [], repeated: [], at: '' })), 'No speech was heard in this take.');
  assert.equal(speechLine(speech({ error: 'Google refused this request.', at: '' })), 'The words were not checked: Google refused this request.');
});

test('a run is described while it works and when it ends, with where it stopped and what was not sent', () => {
  const position = id => Number(id.slice(6));
  assert.equal(clipRunLine(run({ state: 'queued', entries: [entry(0, { state: 'pending' })] }), position), 'Waiting to start: 1 request.');
  assert.equal(clipRunLine(run({ state: 'running', entries: [entry(0), entry(1, { state: 'sent' }), entry(2, { state: 'pending' })] }), position), 'Generating clip 2 of 3 (scene 2). Each takes from twenty seconds to two minutes; you can leave this page.');
  assert.equal(clipRunLine(run(), position), 'All 3 clips made.');
  assert.equal(clipRunLine(run({ entries: [entry(0)] }), position), 'The clip was made.');
  assert.equal(clipSpentLine(0), 'Google reported no usage for this run.'); assert.equal(clipSpentLine(5400), 'Google reported usage worth under $0.01 for this run.'); assert.equal(clipSpentLine(278766), 'Google reported usage worth about $0.28 for this run.');
  assert.equal(clipRunLine(run({ entries: [entry(0), entry(1, { state: 'no_balance', error: 'Your balance cannot cover this request.' }), entry(2, { state: 'pending' })] }), position), '1 of 3 clips made. It stopped at scene 2: Your balance cannot cover this request. Nothing was sent for the 1 request after it.');
  assert.equal(clipRunLine(run({ state: 'failed', entries: [entry(0, { state: 'filtered' })] }), position), 'No clip was made. It stopped at scene 1: blocked by the provider\'s filter.');
  // A reader who is not sent the money or the provider's words still sees how the run ended.
  assert.equal(clipRunLine({ id: 'r9', state: 'generated', storyboardRevision: 1, provider: 'gemini-omni-flash', mine: false, entries: [{ index: 0, sceneId: 'scene-1', step: 0, steps: 1, kind: 'silent', seconds: 4, state: 'stored' }, { index: 1, sceneId: 'scene-2', step: 0, steps: 1, kind: 'silent', seconds: 4, state: 'refused' }], createdAt: '' }, position), '1 of 2 clips made. It stopped at scene 2: refused by the provider.');
  assert.equal(activeClipRun({ runs: [run(), run({ state: 'running' })] }).state, 'running'); assert.equal(activeClipRun({ runs: [run()] }), undefined);
  assert.equal(entryState('lost'), 'generated, not stored in Maple');
});

test('only a person\'s own unfinished requests are offered to look at again or close', () => {
  const runs = [run({ state: 'uncertain', entries: [entry(0, { state: 'uncertain', error: 'No answer.' }), entry(1, { state: 'lost', canLookAgain: true })] }), run({ id: 'r2', mine: false, state: 'uncertain', entries: [entry(0, { state: 'uncertain' })] }), run({ id: 'r3', state: 'running', entries: [entry(0, { state: 'sent' })] })];
  assert.deepEqual(openRequests({ runs }), [{ runId: 'r1', index: 0, sceneId: 'scene-1', state: 'uncertain', canLookAgain: false, error: 'No answer.' }, { runId: 'r1', index: 1, sceneId: 'scene-2', state: 'lost', canLookAgain: true, error: undefined }]);
});

test('the cost check says the seconds, the published rate, the total and whose money it is', () => {
  const lines = clipEstimateLines(estimate());
  assert.equal(lines[0], '3 requests for scenes 1, 2 and 3: 12 seconds of video at 720p, 9:16.');
  assert.equal(lines[1], 'Gemini Omni Flash charges $12 per million output tokens, and a second of video is 5,792 tokens: about $0.07 a second (Google\'s published rate, read on 8 December 2026). 12 seconds come to about $0.83, with the images and earlier video that travel with them.');
  assert.equal(lines[2], 'Scenes 1, 2 and 3 have no current still, so their clips are made from the wording alone.');
  assert.equal(lines.at(-2), 'Google limits this model for your whole Google project.');
  assert.equal(lines.at(-3), 'About $0.83 in all, charged by Google to your own Google account. This is Maple\'s estimate from the published rate. Maple does not hold this money and cannot see your bill or refund it.');
  assert.equal(lines.at(-1), 'Every clip that is generated is charged by Google, whether or not you choose it. A request that Google blocks, or that fails, is normally not charged, but Maple cannot confirm that.');
  assert.equal(clipConfirmLabel(estimate()), 'Generate 3 clips · about $0.83 on your Google account');
});

test('the cost check says what travels with a clip, what a talking take adds and what is left out', () => {
  const talking = estimate({ clips: [{ sceneId: 'scene-1', position: 1, kind: 'talking', seconds: 25, requests: [{ step: 0, seconds: 15, images: 4, estimateMicros: 1049280, transcriptMicros: 2600 }, { step: 1, seconds: 10, images: 0, estimateMicros: 825360, transcriptMicros: 3500 }], takes: 1, still: { assetId: 's'.repeat(24), approved: false } }],
    images: { character: 2, product: 1, most: 6 }, totals: { requests: 2, seconds: 25, clipsMicros: 1874640, transcriptMicros: 6100, estimateMicros: 1880740 }, character: { id: 'c'.repeat(24), name: 'Mira', revision: 2 }, productAssetIds: ['p'.repeat(24)], notices: { unreviewedStill: [1], stillLeftOut: [2], exactFirstFrame: false } });
  const lines = clipEstimateLines(talking);
  assert.match(lines[0], /^2 requests for scene 1: 25 seconds of video at 720p, 9:16\. Scene 1 gets another take; the earlier ones are kept\.$/);
  assert.equal(lines[2], 'Scene 1 is a talking take. A step after the first continues the take and is charged for its new seconds plus the video before it. Each stored step is also sent to a small model on your key for a transcript, under $0.01 in all.');
  assert.equal(lines[3], 'Sent with each clip: 2 pictures of Mira; 1 product picture; the scene\'s still, as the opening frame. The model decides how closely it starts from the still.');
  assert.equal(lines[4], 'By your choice, the still for scene 1 is sent to Gemini Omni Flash although it has not been approved in a stills review.');
  // A shot that shows the place and not the product travels without the product's pictures, and the cost check says so.
  const apart = clipEstimateLines(estimate({ images: { character: 0, product: 2, most: 6 }, productAssetIds: ['p'.repeat(24), 'q'.repeat(24)], notices: { productLeftOut: [2], exactFirstFrame: false } }));
  assert.equal(apart[2], 'Sent with each clip: 2 product pictures.');
  assert.equal(apart[3], 'Scene 2 shows the place without the product, so the product\'s pictures are not sent with it.');
  assert.equal(clipEstimateLines(estimate({ notices: { stillNotApproved: [1, 2], exactFirstFrame: false } }))[2], 'Scenes 1 and 2 have stills that have not been approved in a stills review, so they are not sent and the clips are made from the wording alone. Tick the option below to open those clips on them anyway.');
  assert.equal(lines[5], 'The still is left out for scene 2: a clip travels with at most 6 images, within a size limit.');
  assert.match(clipEstimateLines({ ...talking, transcript: false })[2], /The words will not be checked against the script\.$/);
  assert.equal(clipEstimateQuery({ useStills: true, unreviewedStills: true, transcript: false }), 'useStills=true&transcript=false&unreviewedStills=true');
  assert.equal(clipEstimateQuery({ useStills: false, unreviewedStills: true, transcript: false }), 'useStills=false&transcript=false');
  assert.deepEqual(clipRunBody({ ...talking, unreviewedStills: true }, 'e2').unreviewedStills, true);
  assert.equal(clipEstimateQuery({ sceneIds: ['scene-1'], characterId: 'c'.repeat(24), productAssetIds: ['p'.repeat(24)], useStills: false, transcript: true }), `useStills=false&transcript=true&sceneIds=scene-1&characterId=${'c'.repeat(24)}&productAssetIds=${'p'.repeat(24)}`);
  assert.deepEqual(clipRunBody(talking, 'e1'), { eventId: 'e1', storyboardRevision: 1, sceneIds: ['scene-1'], useStills: true, transcript: true, characterId: 'c'.repeat(24), productAssetIds: ['p'.repeat(24)], contextToken: 'a'.repeat(64), confirmed: true });
});

test('a plan is edited as a draft, checked in words and saved as the server expects it', () => {
  const draft = planDraft({ sceneId: 'scene-1', kind: 'talking', voice: 'Warm.', steps: [{ seconds: 15, lines: ['One.', 'Two.'] }] }, limits);
  assert.deepEqual(draft, { sceneId: 'scene-1', kind: 'talking', seconds: 3, motion: '', voice: 'Warm.', steps: [{ seconds: 15, text: 'One.\nTwo.' }] });
  assert.equal(planProblem(draft, limits), '');
  assert.deepEqual(planEntry({ ...draft, steps: [{ seconds: 15, text: ' One. \n\n Two. ' }] }), { sceneId: 'scene-1', kind: 'talking', voice: 'Warm.', steps: [{ seconds: 15, lines: ['One.', 'Two.'] }] });
  assert.equal(planProblem({ ...draft, steps: [{ seconds: 15, text: 'a' }, { seconds: 15, text: 'b' }, { seconds: 3, text: 'c' }] }, limits), 'A talking take is at most 30 seconds in all.');
  assert.equal(planProblem({ ...draft, steps: [{ seconds: 15, text: '  ' }] }, limits), 'Write the lines for every step, one to a line.');
  assert.equal(planProblem({ ...draft, steps: [{ seconds: 16, text: 'a' }] }, limits), 'Each step is 3 to 15 whole seconds.');
  assert.equal(planProblem({ ...draft, kind: 'silent', seconds: 2.5 }, limits), 'A clip is 3 to 15 whole seconds.');
  assert.deepEqual(planEntry({ ...draft, kind: 'silent', seconds: 6, motion: ' A slow push-in. ' }), { sceneId: 'scene-1', kind: 'silent', seconds: 6, motion: 'A slow push-in.' });
  assert.deepEqual(planEntry({ ...draft, kind: 'none' }), { sceneId: 'scene-1', kind: 'none' });
  // Saving one scene keeps the others, and drops entries for scenes that left the storyboard.
  const view = { plan: { look: 'Old look', saved: [{ sceneId: 'scene-1', kind: 'none' }, { sceneId: 'scene-2', kind: 'silent', seconds: 5 }, { sceneId: 'gone', kind: 'none' }] }, scenes: [scene(1), scene(2)] };
  assert.deepEqual(planBody(view, { sceneId: 'scene-1', kind: 'silent', seconds: 7 }, ' Photographic. '), { look: 'Photographic.', scenes: [{ sceneId: 'scene-2', kind: 'silent', seconds: 5 }, { sceneId: 'scene-1', kind: 'silent', seconds: 7 }] });
  assert.deepEqual(planBody(view, null, ''), { scenes: [{ sceneId: 'scene-1', kind: 'none' }, { sceneId: 'scene-2', kind: 'silent', seconds: 5 }] });
  // The resolution saved with the plan is kept when one scene or the look is saved.
  assert.deepEqual(planBody({ ...view, plan: { ...view.plan, resolution: '720p' } }, null, 'Photographic.'), { look: 'Photographic.', resolution: '720p', scenes: [{ sceneId: 'scene-1', kind: 'none' }, { sceneId: 'scene-2', kind: 'silent', seconds: 5 }] });
});
