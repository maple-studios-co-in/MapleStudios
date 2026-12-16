import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import ts from 'typescript';
const compiled=ts.transpileModule(readFileSync(new URL('./creative-flow.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const m={exports:{}};new Function('module','exports',compiled)(m,m.exports);
const {creativeStageFacts,productionStageCounts,matchesProductionStage,initialCreativeStage,losesCreativeDraft,allowCreativeTransition,reviewGaps,openChangeRequest,slidesNewerThanPost}=m.exports;
test('unsaved brief cannot imply downstream completion',()=>{const facts=creativeStageFacts(null,undefined);assert.equal(facts.brief,'Save your brief');assert.equal(facts.review,'Not submitted');});
test('stage facts follow the selected channel, not another approved channel',()=>{const i={brief:'Brief',format:'carousel'};assert.equal(creativeStageFacts(i,{script:'',caption:'',assets:[],status:'idea',publications:[]}).script,'Add caption');assert.equal(creativeStageFacts(i,{script:'Copy',assets:[],status:'approved',publications:[]}).review,'Approved');});
test('assets do not imply approval; published history does not imply current publication',()=>{const f=creativeStageFacts({brief:'Brief',format:'reel'},{script:'',caption:'caption',assets:[{id:'x'}],status:'changes_requested',publications:[{}]});assert.equal(f.design,'1 file attached');assert.equal(f.review,'Changes requested');assert.equal(f.publish,'1 past publication');});
test('production map counts saved statuses and excludes archived items',()=>{const items=[{archived:false,variants:[]},{archived:false,variants:[{status:'in_production'},{status:'in_review'},{status:'approved'},{status:'published'}]},{archived:true,variants:[{status:'in_review'}]}];assert.deepEqual(productionStageCounts(items),{brief:1,production:1,review:1,approved:1,published:1});});

test('Production stage filters do not hide Review or Calendar rows',()=>{const item={variants:[{status:'in_review'}]};assert.equal(matchesProductionStage('production','brief',item,item.variants[0]),false);assert.equal(matchesProductionStage('review','brief',item,item.variants[0]),true);assert.equal(matchesProductionStage('calendar','script',item,item.variants[0]),true);assert.equal(matchesProductionStage('production','publish',item,{status:'approved'}),true);assert.equal(matchesProductionStage('production','publish',item,{status:'published'}),false);});

test('opening a saved channel routes review and delivery work to their actual stage',()=>{
  assert.equal(initialCreativeStage(), 'brief');
  for (const status of ['idea','ready','in_production']) assert.equal(initialCreativeStage(status), 'script');
  for (const status of ['in_review','changes_requested']) assert.equal(initialCreativeStage(status), 'review');
  for (const status of ['approved','published']) assert.equal(initialCreativeStage(status), 'publish');
});

test('a caption alone does not finish a reel or a text post, which need their script',()=>{
  const draft={script:'  ',caption:'Saved caption',assets:[{id:'asset'}],status:'ready',publications:[]};
  for(const format of ['reel','text']){
    assert.equal(initialCreativeStage(draft.status,draft,format),'script');
    assert.equal(creativeStageFacts({brief:'Direction',format},draft).script,'Add script');
  }
  assert.equal(creativeStageFacts({brief:'Direction',format:'text'},{...draft,script:'Production script'}).script,'Script saved');
});

test('platform switch cannot discard a typed link or storyboard without confirmation',()=>{
  for(const dirty of [{handoff:true},{reel:true},{handoff:true,reel:true}]){
    const change={kind:'platform',from:'instagram',to:'linkedin'};
    let confirmations=0;
    const cancelled=allowCreativeTransition(false,losesCreativeDraft(change,dirty),()=>{confirmations++;return false;});
    assert.equal(cancelled,false);
    assert.equal(confirmations,1);
    assert.equal(allowCreativeTransition(false,losesCreativeDraft(change,dirty),()=>true),true);
  }
  // These forms stay mounted, and moving between stages of one platform loses nothing.
  assert.equal(losesCreativeDraft({kind:'platform',from:'instagram',to:'linkedin'},{brief:true,instagram:true,studio:true}),false);
  assert.equal(losesCreativeDraft({kind:'platform',from:'instagram',to:'instagram'},{handoff:true,reel:true}),false);
});

test('format-changing save requires consent only when it removes unsaved reel edits',()=>{
  const dirty={brief:true,reel:true};
  for(const to of ['carousel','text','']){
    const loses=losesCreativeDraft({kind:'format',from:'reel',to},dirty);
    assert.equal(loses,true);
    assert.equal(allowCreativeTransition(false,loses,()=>false),false);
    assert.equal(allowCreativeTransition(false,loses,()=>true),true);
  }
  for(const to of [undefined,'reel'])assert.equal(losesCreativeDraft({kind:'format',from:'reel',to},dirty),false);
  assert.equal(losesCreativeDraft({kind:'format',from:'reel',to:'carousel'},{brief:true,reel:false}),false);
});

test('busy requests never offer discard or permit a destructive transition',()=>{
  for(const dirty of [true,false])assert.equal(allowCreativeTransition(true,dirty,()=>{assert.fail('Busy work must not be discarded');}),false);
});

test('saved copy opens design, while attached assets or a text creative open review without granting approval',()=>{
  const draft={script:'Saved story',caption:'',assets:[]};
  assert.equal(initialCreativeStage('in_production',draft,'carousel'),'design');
  assert.equal(initialCreativeStage('in_production',{...draft,assets:[{id:'asset'}]},'carousel'),'review');
  assert.equal(initialCreativeStage('ready',draft,'text'),'review');
  assert.equal(initialCreativeStage('ready',{...draft,script:'  '},'carousel'),'script');
  assert.equal(initialCreativeStage('changes_requested',draft,'carousel'),'review');
});

test('says what a reviewer would ask for, and nothing when it is there',()=>{
  const draft={caption:'',script:'',sourceUrl:''};
  assert.deepEqual(reviewGaps({brief:'Refusals fell to 0% on four models.'},draft).map(gap=>gap.id),['caption','source']);
  assert.deepEqual(reviewGaps({brief:'Three questions to ask in 2026.'},{...draft,caption:'Ask these first.'}),[]);
  assert.deepEqual(reviewGaps({brief:'Costs fell 30%.'},{caption:'What changed.',script:'',sourceUrl:'https://example.com/study'}),[]);
  assert.deepEqual(reviewGaps({brief:''},{caption:'We saved \u20b920 lakh.',script:'',sourceUrl:''}).map(gap=>gap.id),['source']);
});

test('a carousel is measured by its caption, not by a script it does not need',()=>{
  const draft={script:'',caption:'',assets:[],status:'idea',publications:[]};
  assert.equal(creativeStageFacts({brief:'x',format:'carousel'},draft).script,'Add caption');
  assert.equal(creativeStageFacts({brief:'x',format:'carousel'},{...draft,caption:'Hello'}).script,'Caption saved');
  assert.equal(creativeStageFacts({brief:'x',format:'reel'},{...draft,caption:'Hello'}).script,'Add script');
  assert.equal(initialCreativeStage('idea',{...draft,assets:[{}]},'carousel'),'review');
  assert.equal(initialCreativeStage('idea',draft,'carousel'),'script');
  assert.equal(initialCreativeStage('idea',{...draft,assets:[{}]},'reel'),'script');
});

test('a requested change stays in view until the post is sent again, and only on its own platform',()=>{
  const ask={action:'changes',actor:'r',channel:'instagram',reason:' Shorten slide 2. ',at:'1'};
  assert.deepEqual(openChangeRequest([ask],'instagram'),{reason:'Shorten slide 2.',actor:'r'});
  assert.deepEqual(openChangeRequest([ask,{action:'studio_edit',actor:'d',at:'2'},{action:'edit_variant',actor:'d',channel:'instagram',at:'3'}],'instagram'),{reason:'Shorten slide 2.',actor:'r'});
  assert.equal(openChangeRequest([ask,{action:'submit',actor:'d',channel:'instagram',at:'4'}],'instagram'),undefined);
  assert.equal(openChangeRequest([ask],'linkedin'),undefined);
  assert.equal(openChangeRequest([],'instagram'),undefined);
});

test('says when the images on a post are older than its slides',()=>{
  const at='1',saved={action:'edit_variant',actor:'d',channel:'instagram',at},slides={action:'studio_edit',actor:'d',at};
  assert.equal(slidesNewerThanPost([slides,saved],'instagram'),false);
  assert.equal(slidesNewerThanPost([slides,saved,{action:'changes',actor:'r',channel:'instagram',at},slides],'instagram'),true);
  assert.equal(slidesNewerThanPost([slides,saved,{action:'studio_apply_carousel',actor:'d',at}],'instagram'),true);
  assert.equal(slidesNewerThanPost([slides,saved,{action:'studio_brief_saved',actor:'d',at}],'instagram'),false);
  assert.equal(slidesNewerThanPost([saved,slides,{...saved,reason:'Same files'}],'instagram'),true,'a caption saved later does not make old images new');
  assert.equal(slidesNewerThanPost([],'instagram'),false);
  assert.deepEqual(reviewGaps({brief:''},{caption:'Hello',script:'',sourceUrl:''},true).map(gap=>gap.id),['slides']);
});
