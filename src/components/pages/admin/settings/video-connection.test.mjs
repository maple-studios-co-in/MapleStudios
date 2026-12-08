import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('./video-connection.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = { exports: {} };
new Function('module', 'exports', 'require', code)(loaded, loaded.exports, () => { throw Error('Unexpected runtime import'); });
const { connectionBadge, connectionLines, connectionTerms, keyProblem } = loaded.exports;

const provider = { id: 'gemini-omni-flash', name: 'Gemini Omni Flash', model: 'gemini-omni-1.2-flash', account: 'your own Google account', rate: { perSecondUsd: 0.07, readOn: '2026-12-08', source: 'https://aistudio.google.com/docs/pricing' } };
const connection = (test = { ok: true, modelListed: true, note: 'Google accepted this key.' }) => ({ provider: provider.id, providerName: provider.name, account: provider.account, addedAt: '2026-12-08T09:30:00.000Z', testedAt: '2026-12-09T10:00:00.000Z', test });

test('the badge says where the connection stands', () => {
  assert.equal(connectionBadge(undefined, true), 'Loading');
  assert.equal(connectionBadge(undefined, false), 'Unavailable');
  assert.equal(connectionBadge({ providers: [provider], connection: null }, false), 'Not connected');
  assert.equal(connectionBadge({ providers: [provider], connection: connection() }, false), 'Connected');
  assert.equal(connectionBadge({ providers: [provider], connection: connection({ ok: true, modelListed: false, note: '' }) }, false), 'Connected, model not listed');
  assert.equal(connectionBadge({ providers: [provider], connection: connection({ ok: false, note: 'Refused.' }) }, false), 'Key refused');
});

test('the card says when the key was added and tested, and that it is never shown again', () => {
  const lines = connectionLines(connection());
  assert.equal(lines[0], 'Your Gemini Omni Flash key was added on 8 December 2026. It is stored encrypted and is never shown again; to change it, paste a new one.');
  assert.equal(lines[1], 'Google accepted this key. Last tested on 9 December 2026.');
});

test('before a key is pasted the person is told whose money it is, what Google receives and who can use the key', () => {
  const terms = connectionTerms(provider);
  assert.match(terms[0], /charged by Google to your own Google account, at about \$0\.07 a second of video \(Google's published rate, read on 8 December 2026\)\. Maple cannot see, hold or refund that money\./);
  assert.match(terms[1], /Google receives what you send for a clip: the wording, the still, and the character and product images/);
  assert.match(terms[2], /Only you can use, replace or remove your key\. Other people in Maple, owners included, cannot use it or see it\./);
});

test('an obvious slip in a pasted key is caught before it is sent', () => {
  assert.equal(keyProblem('   '), 'Paste your API key.');
  assert.equal(keyProblem('abc def ghi jkl mno pqr stu'), 'An API key has no spaces or line breaks.');
  assert.equal(keyProblem('short'), 'That is too short to be an API key. Paste the whole key.');
  assert.equal(keyProblem('x'.repeat(301)), 'That is too long to be an API key.');
  assert.equal(keyProblem('  unit-test-video-key-0000000000  '), '');
});
