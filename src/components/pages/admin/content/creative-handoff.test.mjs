import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as React from 'react';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import {renderToStaticMarkup} from 'react-dom/server';

const source=ts.transpileModule(readFileSync(new URL('./CreativeHandoff.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const loaded={exports:{}};
new Function('module','exports','require',source)(loaded,loaded.exports,name=>name==='react'?React:name==='react/jsx-runtime'?jsx:name==='@/components/ui/button'?{Button:'button'}:{});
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

// Bringing text back from Canva is switched off unless the server says otherwise.
const {offersCanvaTextReturn,CanvaTextReturn}=loaded.exports;
const connected={revision:1,manage:false,canva:{configured:true,connected:true,redirectUri:''},adobe:{clientId:'',appName:'',enabled:false},figma:{mode:'',download:''}};
const link={provider:'canva',url:'https://www.canva.com/design/DAdeck/edit',sourceRevision:1,stale:false,updatedAt:'',version:1};
const links={revision:1,links:[link],canEdit:true,canDownload:true};

test('the Canva text return is offered only when the deployment switched it on, to an editor with a connection and a linked design',()=>{
  assert.equal(offersCanvaTextReturn(connected,link,links),false);
  const on={...connected,canva:{...connected.canva,editableReturn:true}};
  assert.equal(offersCanvaTextReturn(on,link,links),true);
  assert.equal(offersCanvaTextReturn(on,undefined,links),false);
  assert.equal(offersCanvaTextReturn(on,link,{...links,canEdit:false}),false);
  assert.equal(offersCanvaTextReturn({...on,canva:{...on.canva,connected:false}},link,links),false);
  assert.equal(offersCanvaTextReturn(undefined,link,links),false);
});

test('the Canva text return says what does not come back and shows each change before anything is applied',()=>{
  const noop=()=>{};
  const idle=renderToStaticMarkup(jsx.jsx(CanvaTextReturn,{disabled:false,onRead:noop,onCheck:noop,onApply:noop}));
  assert.match(idle,/Read text from Canva/);assert.match(idle,/Nothing is saved until you apply it/);
  for(const kept of ['Images','colours','fonts','moved or resized boxes','new text boxes'])assert.match(idle,new RegExp(kept));
  assert.match(idle,/added, removed or reordered/);assert.doesNotMatch(idle,/Apply/);assert.doesNotMatch(idle,/Check Canva text/);
  assert.match(renderToStaticMarkup(jsx.jsx(CanvaTextReturn,{textReturn:{jobId:'RET1'},disabled:false,onRead:noop,onCheck:noop,onApply:noop})),/Check Canva text/);
  const ready=renderToStaticMarkup(jsx.jsx(CanvaTextReturn,{disabled:false,onRead:noop,onCheck:noop,onApply:noop,textReturn:{jobId:'RET1',digest:'d',notes:['Slide 2: changes to the brand row, numerals or page numbers stay in Canva.'],changes:[
    {slide:1,slideId:'s1',field:'heading',from:'Old heading',to:'New heading'},{slide:2,slideId:'s2',field:'body',from:'Old body',to:'New body'}]}}));
  assert.match(ready,/2 text changes from Canva/);assert.match(ready,/Slide 1 · Heading/);assert.match(ready,/Old heading/);assert.match(ready,/New heading/);assert.match(ready,/Slide 2 · Body/);
  assert.match(ready,/page numbers stay in Canva/);assert.match(ready,/Apply these 2 changes to the saved slides/);assert.doesNotMatch(ready,/Check Canva text/);
  // Nothing to apply when the text matches.
  assert.doesNotMatch(renderToStaticMarkup(jsx.jsx(CanvaTextReturn,{disabled:false,onRead:noop,onCheck:noop,onApply:noop,textReturn:{jobId:'RET1',digest:'d',notes:[],changes:[]}})),/Apply/);
});
