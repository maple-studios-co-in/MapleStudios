import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import ts from 'typescript';

function load(file,dependencies={}){
  const source=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const loaded={exports:{}};
  new Function('module','exports','require',source)(loaded,loaded.exports,name=>dependencies[name]);
  return loaded.exports;
}
const {protectContentNavigation}=load('./content-navigation.ts',{'./creative-flow':load('./creative-flow.ts')});

// History traversals are queued, as in a browser. The downstream listener represents Next.
function browser(previous=true){
  const entries=[{url:'https://maple.test/admin',state:{__NA:true}},{url:'https://maple.test/admin/content',state:{__NA:true,tree:'content'}}];
  if(!previous)entries.shift();
  else if(typeof previous==='string')entries[0].url=previous;
  let index=entries.length-1;
  const queue=[],listeners=new Map(),docListeners=new Map(),prompts=[],navigations=[],replacements=[];
  const win={
    location:{get href(){return entries[index].url;},replace(url){replacements.push(url);}},
    history:{
      get length(){return entries.length;},
      get state(){return entries[index].state;},
      pushState(state,unused,url){entries.splice(index+1);entries.push({state,url});index++;},
      back(){this.go(-1);},forward(){this.go(1);},
      go(delta){queue.push(()=>{const next=index+delta;if(next<0||next>=entries.length)return;index=next;const event={stopped:false,stopImmediatePropagation(){this.stopped=true;}};listeners.get('popstate')?.(event);if(!event.stopped)navigations.push(win.location.href);});},
    },
    confirm(message){prompts.push(message);return win.answer;},answer:false,
    addEventListener(name,handler){listeners.set(name,handler);},
    removeEventListener(name,handler){if(listeners.get(name)===handler)listeners.delete(name);},
  };
  const doc={addEventListener(name,handler){docListeners.set(name,handler);},removeEventListener(name,handler){if(docListeners.get(name)===handler)docListeners.delete(name);}};
  const guard=protectContentNavigation(win,doc);
  function flush(){let limit=20;while(queue.length){assert.ok(limit--,'History must settle');queue.shift()();}}
  function click(anchor,overrides={}){
    const event={target:anchor,button:0,defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;},...overrides};
    docListeners.get('click')?.(event);return event;
  }
  return {win,guard,flush,click,listeners,entries,prompts,navigations,replacements};
}

test('cancel Back retains the Content route and blocks Next before it can unmount drafts',()=>{
  const b=browser();b.guard.update({dirty:true,busy:false});
  assert.equal(b.win.history.state.tree,'content');
  b.win.history.back();b.flush();
  assert.equal(b.win.location.href,'https://maple.test/admin/content');
  assert.equal(b.prompts.length,1);
  assert.deepEqual(b.navigations,[]);
  assert.ok(b.win.history.state.mapleContentGuard);
  // Cancelling again must not accumulate entries or lose the guard.
  b.win.history.back();b.flush();assert.equal(b.prompts.length,2);assert.equal(b.entries.length,3);
});

test('confirm Back skips only the guard and navigates once to the previous page',()=>{
  const b=browser();b.guard.update({dirty:true,busy:false});b.win.answer=true;
  b.win.history.back();b.flush();
  assert.equal(b.prompts.length,1);
  assert.deepEqual(b.navigations,['https://maple.test/admin']);
});

test('Back in a directly opened Content tab cannot disable protection when no previous page exists',()=>{
  const b=browser(false);b.guard.update({dirty:true,busy:false});b.win.answer=true;
  b.win.history.back();b.flush();
  assert.equal(b.win.location.href,'https://maple.test/admin/content');
  assert.ok(b.win.history.state.mapleContentGuard);
  assert.deepEqual(b.navigations,[]);assert.equal(b.prompts.length,0);
  b.guard.update({dirty:false,busy:false});b.guard.update({dirty:true,busy:false});
  const event={prevented:false,preventDefault(){this.prevented=true;}};
  b.listeners.get('beforeunload')(event);assert.equal(event.prevented,true);
  b.win.history.back();b.flush();assert.ok(b.win.history.state.mapleContentGuard);
});

test('a future hash entry does not make a directly opened tab appear to have a predecessor',()=>{
  const b=browser(false);b.guard.update({dirty:true,busy:false});b.win.answer=true;
  b.win.history.pushState(b.win.history.state,'',`${b.win.location.href}#draft`);
  b.win.history.back();b.flush();b.win.history.back();b.flush();
  assert.ok(b.win.history.state.mapleContentGuard);assert.equal(b.prompts.length,0);
  const event={prevented:false,preventDefault(){this.prevented=true;}};
  b.listeners.get('beforeunload')(event);assert.equal(event.prevented,true);
});

test('approved Back to another Content query re-arms protection if Next keeps the editor mounted',()=>{
  const b=browser('https://maple.test/admin/content?view=review');b.guard.update({dirty:true,busy:false});b.win.answer=true;
  b.win.history.back();b.flush();
  assert.equal(b.win.location.href,'https://maple.test/admin/content?view=review');
  assert.equal(b.prompts.length,1);assert.ok(b.win.history.state.mapleContentGuard);
  const event={prevented:false,preventDefault(){this.prevented=true;}};
  b.listeners.get('beforeunload')(event);assert.equal(event.prevented,true);
  b.win.history.back();b.flush();assert.ok(b.win.history.state.mapleContentGuard);
});

test('busy jobs block Back without offering to discard them, then allow navigation after completion',()=>{
  const b=browser();b.guard.update({dirty:false,busy:true});b.win.answer=true;
  b.win.history.back();b.flush();
  assert.equal(b.prompts.length,0);assert.deepEqual(b.navigations,[]);
  b.guard.update({dirty:false,busy:false});b.win.history.back();b.flush();
  assert.deepEqual(b.navigations,['https://maple.test/admin']);
  assert.equal(b.prompts.length,0);
});

test('a cancelled multi-entry Back restores the guarded entry without extra prompts',()=>{
  const b=browser();b.guard.update({dirty:true,busy:false});
  b.win.history.go(-2);b.flush();
  assert.equal(b.win.location.href,'https://maple.test/admin/content');
  assert.ok(b.win.history.state.mapleContentGuard);
  assert.deepEqual(b.navigations,[]);assert.equal(b.prompts.length,1);
});

test('confirmed multi-entry Back does not overshoot the requested destination',()=>{
  const b=browser();b.guard.update({dirty:true,busy:false});b.win.answer=true;
  b.win.history.go(-2);b.flush();
  assert.deepEqual(b.navigations,['https://maple.test/admin']);
});

test('saving while still open does not add another history entry or request discard',()=>{
  const b=browser();b.guard.update({dirty:true,busy:false});
  b.guard.update({dirty:true,busy:true});b.guard.update({dirty:false,busy:false});
  assert.equal(b.entries.length,3);
  b.win.history.back();b.flush();
  assert.equal(b.prompts.length,0);assert.deepEqual(b.navigations,['https://maple.test/admin']);
});

test('closing the editor removes only its same-URL guard and its listeners',()=>{
  const b=browser();b.guard.update({dirty:true,busy:false});b.guard.dispose();b.flush();
  assert.equal(b.win.location.href,'https://maple.test/admin/content');
  assert.equal(b.win.history.state.mapleContentGuard,undefined);
  assert.equal(b.listeners.size,0);assert.equal(b.prompts.length,0);
});

test('full document navigation warns for edits and busy work, and stops warning after save',()=>{
  const b=browser();
  for(const state of [{dirty:true,busy:false},{dirty:false,busy:true},{dirty:false,busy:false}]){
    b.guard.update(state);const event={prevented:false,preventDefault(){this.prevented=true;}};
    b.listeners.get('beforeunload')(event);assert.equal(event.prevented,state.dirty||state.busy);
  }
});

test('client links require discard confirmation; new tabs, downloads and same-page links preserve the editor',t=>{
  class Anchor{
    constructor(href,target='',download=false){Object.assign(this,{href,target,download});}
    closest(){return this;}
    hasAttribute(name){return name==='download'&&this.download;}
  }
  const originalElement=globalThis.Element;
  t.after(()=>{if(originalElement===undefined)delete globalThis.Element;else globalThis.Element=originalElement;});
  globalThis.Element=Anchor;
  const b=browser();b.guard.update({dirty:true,busy:false});
  const destination=new Anchor('https://maple.test/admin/projects');
  const cancelled=b.click(destination);
  assert.equal(cancelled.defaultPrevented,true);assert.equal(cancelled.stopped,true);assert.deepEqual(b.replacements,[]);
  for(const anchor of [new Anchor(destination.href,'_blank'),new Anchor(destination.href,'',true),new Anchor('https://maple.test/admin/content#draft')]){
    assert.equal(b.click(anchor).defaultPrevented,false);
  }
  assert.equal(b.click(destination,{ctrlKey:true}).defaultPrevented,false);
  assert.equal(b.prompts.length,1);
  b.win.answer=true;b.guard.update({dirty:true,busy:true});b.click(destination);
  assert.equal(b.prompts.length,1);assert.deepEqual(b.replacements,[]);
  b.guard.update({dirty:true,busy:false});b.click(destination);
  assert.deepEqual(b.replacements,[destination.href]);assert.equal(b.prompts.length,2);
});
