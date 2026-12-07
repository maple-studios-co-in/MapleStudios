import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

function compile(url) {
  const code = ts.transpileModule(readFileSync(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const compiled = { exports: {} };
  new Function('module', 'exports', 'require', code)(compiled, compiled.exports, () => { throw Error('Unexpected runtime import'); });
  return compiled.exports;
}
const { toggleReference, isChosen, mergeImages, imageLabel, referenceLimit } = compile(new URL('./style-references.ts', import.meta.url));
const project = 'a'.repeat(24), ref = n => ({ projectId: project, assetId: String(n).repeat(24) });

test('clicking a stored image chooses it, clicking it again removes it, and a style holds three at most', () => {
  assert.equal(referenceLimit, 3);
  let chosen = [];
  for (const n of [1, 2, 3]) chosen = toggleReference(chosen, ref(n));
  assert.deepEqual(chosen, [ref(1), ref(2), ref(3)]);
  // A fourth is not added, and the same list comes back so the caller can tell nothing changed.
  assert.equal(toggleReference(chosen, ref(4)), chosen);
  // Removing keeps the order of the rest, which is the order the images are sent in.
  assert.deepEqual(toggleReference(chosen, ref(2)), [ref(1), ref(3)]);
  assert.deepEqual(toggleReference(toggleReference(chosen, ref(2)), ref(4)), [ref(1), ref(3), ref(4)]);
  assert.equal(isChosen(chosen, ref(2)), true); assert.equal(isChosen(chosen, ref(4)), false);
  // The same asset ID in another project is another image.
  assert.equal(isChosen(chosen, { projectId: 'b'.repeat(24), assetId: ref(2).assetId }), false);
  // The input is never changed in place.
  const before = JSON.stringify(chosen); toggleReference(chosen, ref(1)); assert.equal(JSON.stringify(chosen), before);
});

test('pages of stored images join without repeats, and each image is named by its creative, type and size', () => {
  const image = (n, extra = {}) => ({ assetId: String(n).repeat(24), itemId: 'c'.repeat(24), title: 'Spring lookbook', mime: 'image/png', size: 2 * 1024 * 1024, ...extra });
  assert.deepEqual(mergeImages([image(1), image(2)], [image(2), image(3), image(3)]).map(entry => entry.assetId[0]), ['1', '2', '3']);
  assert.deepEqual(mergeImages([], []), []);
  assert.equal(imageLabel(image(1)), 'Spring lookbook · PNG, 2.0 MB');
  assert.equal(imageLabel(image(1, { title: '  ', mime: 'image/webp', size: 300 })), 'Untitled creative · WebP, 1 KB');
  assert.equal(imageLabel(image(1, { mime: 'image/jpeg', size: 512 * 1024 })), 'Spring lookbook · JPEG, 512 KB');
  // A reference that is not in the list (another project, or no longer stored) still gets a name.
  assert.equal(imageLabel(undefined), 'Stored image');
});
