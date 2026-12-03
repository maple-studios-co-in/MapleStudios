import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import ts from 'typescript';
const compiled=ts.transpileModule(readFileSync(new URL('./copywriting.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const loaded={exports:{}};new Function('module','exports',compiled)(loaded,loaded.exports);
const {canApplyScript,scriptDiff,validateSkillFile}=loaded.exports;
const basis={revision:4,variantRevision:2,channel:'instagram',currentScript:'Keep my local edit'};
const proposal={id:'proposal',revision:4,variantRevision:2,channel:'instagram',script:'Proposed new text'};
test('proposal only applies to the exact draft and saved revisions that produced it',()=>{
 assert.equal(canApplyScript(proposal,basis,{...basis}),true);
 for(const patch of [{revision:5},{variantRevision:3},{channel:'linkedin'},{currentScript:'New typing while generation runs'}])assert.equal(canApplyScript(proposal,basis,{...basis,...patch}),false);
 assert.equal(canApplyScript({...proposal,revision:3},basis,basis),false);
 assert.equal(canApplyScript({...proposal,script:'x'.repeat(20001)},basis,basis),false);
});
test('diff preserves all original and proposed text including empty lines',()=>{
 for(const [before,after] of [['A\nOld\nZ','A\nNew\nZ'],['','First draft'],['Same','Same'],['a\n\n','a\nb\n']]){
  const diff=scriptDiff(before,after);
  assert.equal(diff.filter(x=>x.kind!=='added').map(x=>x.text).join('\n'),before);
  assert.equal(diff.filter(x=>x.kind!=='removed').map(x=>x.text).join('\n'),after);
 }
});
test('Markdown import rejects oversized, empty and non-Markdown files',()=>{
 assert.doesNotThrow(()=>validateSkillFile('Brand voice.md',16000));
 assert.doesNotThrow(()=>validateSkillFile('brand-voice_v2.1.MD',10));
 assert.doesNotThrow(()=>validateSkillFile('a'.repeat(96)+'.md',10));
 for(const [name,size] of [['voice.pdf',10],['voice.md',16001],['empty.md',0],['../voice.md',10],['voice (final).md',10],['लेखन.md',10],['voice..md',10],['a'.repeat(97)+'.md',10]])assert.throws(()=>validateSkillFile(name,size));
});
