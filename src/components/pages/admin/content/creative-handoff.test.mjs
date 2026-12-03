import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as React from 'react';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';

const source=ts.transpileModule(readFileSync(new URL('./CreativeHandoff.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const loaded={exports:{}};
new Function('module','exports','require',source)(loaded,loaded.exports,name=>name==='react'?React:name==='react/jsx-runtime'?jsx:{});
const CreativeHandoff=loaded.exports.default;
const props={projectId:'project',itemId:'item',revision:1,channel:'instagram',resetKey:0};

test('unrelated saved revisions retain the same React draft identity for a typed design link',()=>{
  const before=CreativeHandoff(props),after=CreativeHandoff({...props,revision:2});
  assert.equal(before.type,after.type);assert.equal(before.key,after.key);
  assert.equal(after.props.revision,2);
});

test('explicit discard reload and a different item or platform reset the design-link draft',()=>{
  const before=CreativeHandoff(props);
  for(const change of [{resetKey:1},{channel:'linkedin'},{itemId:'different'},{projectId:'different'}]){
    assert.notEqual(CreativeHandoff({...props,...change}).key,before.key);
  }
});
