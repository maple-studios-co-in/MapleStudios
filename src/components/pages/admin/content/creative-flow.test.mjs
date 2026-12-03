import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import ts from 'typescript';
const compiled=ts.transpileModule(readFileSync(new URL('./creative-flow.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const m={exports:{}};new Function('module','exports',compiled)(m,m.exports);
const {creativeStageFacts,productionStageCounts,matchesProductionStage}=m.exports;
test('unsaved brief cannot imply downstream completion',()=>{const facts=creativeStageFacts(null,undefined);assert.equal(facts.brief,'Save your brief');assert.equal(facts.review,'Not submitted');});
test('stage facts follow the selected channel, not another approved channel',()=>{const i={brief:'Brief',format:'carousel'};assert.equal(creativeStageFacts(i,{script:'',assets:[],status:'idea',publications:[]}).script,'Add copy');assert.equal(creativeStageFacts(i,{script:'Copy',assets:[],status:'approved',publications:[]}).review,'Approved');});
test('assets do not imply approval; published history does not imply current publication',()=>{const f=creativeStageFacts({brief:'Brief',format:'reel'},{script:'',caption:'caption',assets:[{id:'x'}],status:'changes_requested',publications:[{}]});assert.equal(f.design,'1 attached asset');assert.equal(f.review,'Changes requested');assert.equal(f.publish,'1 past publication');});
test('production map counts saved statuses and excludes archived items',()=>{const items=[{archived:false,variants:[]},{archived:false,variants:[{status:'in_production'},{status:'in_review'},{status:'approved'},{status:'published'}]},{archived:true,variants:[{status:'in_review'}]}];assert.deepEqual(productionStageCounts(items),{brief:1,production:1,review:1,approved:1,published:1});});

test('Production stage filters do not hide Review or Calendar rows',()=>{const item={variants:[{status:'in_review'}]};assert.equal(matchesProductionStage('production','brief',item,item.variants[0]),false);assert.equal(matchesProductionStage('review','brief',item,item.variants[0]),true);assert.equal(matchesProductionStage('calendar','script',item,item.variants[0]),true);assert.equal(matchesProductionStage('production','publish',item,{status:'approved'}),true);assert.equal(matchesProductionStage('production','publish',item,{status:'published'}),false);});
