import {describe,it,expect} from 'vitest';
import {z} from 'zod';
import {jsonShape,localAiEnabled} from '../modules/content/reel-brain.js';
import {brokenLock,blankDetail,clipPlanOf,continuityText,covered,emptyContinuity,factsFrom,misplacedFigure,neededMs,pictureOf,quantities,shareTime,shotProblem,similarity,unsupportedQuantity,withContinuity,wordProblem,type Treatment} from '../modules/content/reel-direction.js';
import {designContinuity,direct,forbidden,revise,storyboard,write,type Role,type TeamInput} from '../modules/content/reel-team.js';
import type {ReelScene} from '../modules/content/reel-schema.js';
/** The reel team's rules, with every model answer a stand-in written here. Nothing is sent anywhere. */
const url='https://bluetokaicoffee.com/pages/how-to-make-coffee-from-frenchpress';
const facts=factsFrom([{url,excerpt:'After steeping, the recipe calls for a slow plunge over one minute. The guide gives 45 seconds to one minute as the range for the plunge. Rushing the plunge can leave grit in the cup. Serve immediately after plunging to avoid over-extraction.'}]);
const input=(over:Partial<TeamInput>={}):TeamInput=>({brand:{name:'Blue Tokai',voice:'Like a patient barista.',avoid:'No promises of perfect coffee or health claims.',sells:'Single-origin coffee and home brewing guides'},title:'Timing is Everything',goal:'Help first-time brewers get the last minute of a French press right',audience:'First-time French press owners',channel:'instagram',script:'The plunge',facts,seconds:18,preferences:[],treatment:'photographic',...over});
const treatment:Treatment={id:'field-guide',concept:'Hands press, then pour.',hook:'How slowly do you press?',emotion:'Doubt to calm',pacing:'Even',beats:[{name:'Question',purpose:'Open'},{name:'Press',purpose:'Show the press'},{name:'Grit',purpose:'Show what rushing does'},{name:'Pour',purpose:'Close'}],closing:'Set a timer before you press.',seconds:18};
/** Answers in turn for each role, and what was asked. */
const desk=(answers:Partial<Record<Role,unknown[]>>)=>{const asked:{role:Role;prompt:string}[]=[],left=Object.fromEntries(Object.entries(answers).map(([k,v])=>[k,[...v!]])) as Record<string,unknown[]>;
 return {asked,send:async(role:Role,q:{prompt:string})=>{asked.push({role,prompt:q.prompt});const next=left[role]?.shift();if(next===undefined)throw Error('Not expected: '+role);return next;}};};
const row=(n:number,narration:string,f:string[]=[],screen='')=>({n,narration,screen,facts:f});
const passing=(count:number)=>({checks:Array.from({length:count},(_,i)=>({n:i+1,status:'supported',reason:'In the facts'}))});

describe('the rules a draft is held to',()=>{
 it('cuts evidence into whole sentences and reads a quantity the same way however it is written',()=>{
  expect(facts.map(f=>f.id)).toEqual(['F1','F2','F3','F4']);expect(facts.every(f=>f.url===url)).toBe(true);
  expect(quantities('45 seconds to one minute')).toEqual(['45s','60s']);expect(quantities('45-60 seconds')).toEqual(['45s','60s']);expect(quantities('1 min')).toEqual(['60s']);
  const proof=facts.map(f=>f.text).join(' ');
  expect(unsupportedQuantity('Plunge for 45 to 60 seconds',proof)).toBeUndefined();expect(unsupportedQuantity('Wait four minutes',proof)).toBe('240s');expect(unsupportedQuantity('9 out of 10 people',proof)).toBeDefined();
 });
 it('keeps a figure with the step its source gives it to',()=>{
  // Found on a real run: the source gives the minute to the plunge, and the writer gave it to the steeping.
  expect(misplacedFigure('Steep for one minute.',facts)).toBe(true);
  for(const fine of ['Plunge for 45 seconds.','The guide gives 45 seconds to one minute as the range for the plunge.','Try plunging for 45-60 seconds next time','A slow plunge takes one minute','Serve immediately'])expect(misplacedFigure(fine,facts),fine).toBe(false);
 });
 it('refuses scaffolding, promises and links, and pictures that hold text, people by name or nothing that happens',()=>{
  for(const bad of ['Scene 2: press','Guaranteed every time','Link in bio','Watch to the end','[insert text]'])expect(wordProblem(bad),bad).not.toBe('');
  for(const good of ['Press slowly.','Serve it at once.','How long do you plunge?'])expect(wordProblem(good),good).toBe('');
  expect(shotProblem('A cup with a logo on it')).not.toBe('');expect(shotProblem('The cup is visible on screen')).not.toBe('');expect(shotProblem('One hand lowers the plunger')).toBe('');
 });
 it('reads the words to avoid from the brand\'s own note, and never forbids what the brand sells',()=>{
  expect(forbidden(input())).toEqual(['perfect','health']);
  // Found on a real run: a goal that did not say "coffee" once made the rule forbid it.
  expect(forbidden(input({goal:'Press slowly'}))).not.toContain('coffee');
 });
 it('gives every scene the time its words need, shares what is left evenly and never cuts below the words',()=>{
  const scenes=[{narration:'Press slowly.',onScreenText:'Slowly'},{narration:'The guide gives 45 seconds to one minute as the range for the plunge.',onScreenText:''},{narration:'',onScreenText:'Serve now'}];
  const long=shareTime(scenes,18000);expect(long.reduce((a,b)=>a+b,0)).toBe(18000);long.forEach((ms,i)=>expect(ms).toBeGreaterThanOrEqual(neededMs(scenes[i]!)));
  expect(Math.max(...long.map((ms,i)=>ms-neededMs(scenes[i]!)))-Math.min(...long.map((ms,i)=>ms-neededMs(scenes[i]!)))).toBeLessThanOrEqual(300);
  const tight=shareTime(scenes,2000);expect(tight.reduce((a,b)=>a+b,0)).toBeGreaterThan(2000);
 });
 it('finds a locked scene that a new storyboard changes or drops, and lets it move',()=>{
  const s=(id:string,narration='x'):ReelScene=>({id,durationMs:2000,narration,onScreenText:'',visualDirection:''});
  expect(brokenLock([s('a'),s('b')],[s('b'),s('a')],['b'])).toBeNull();expect(brokenLock([s('a'),s('b')],[s('a'),s('b','y')],['b'])).toBe(2);expect(brokenLock([s('a'),s('b')],[s('a')],['b'])).toBe(2);expect(brokenLock([s('a')],[s('a','z')],[])).toBeNull();
 });
 it('writes one picture and one movement from a shot, and keeps a person\'s own notes beside the continuity sheet',()=>{
  const d=blankDetail({subject:'A glass French press',action:'One hand presses the plunger down',environment:'A pale kitchen counter',lighting:'Soft window light',angle:'close-up',movement:'push-in'});
  expect(pictureOf(d)).toBe('Close-up view of a glass French press, one hand presses the plunger down. Setting: A pale kitchen counter. Light: Soft window light.');
  const c={...emptyContinuity,product:'A glass French press with a black frame',exclude:'Faces'};
  expect(continuityText(c)).toBe('Product, the same in every shot: A glass French press with a black frame. Never show: Faces.');
  const notes=withContinuity('Use our own mugs.',c);expect(notes.startsWith('Use our own mugs.')).toBe(true);expect(withContinuity(notes,{...c,product:'A steel press'})).not.toContain('glass');expect(withContinuity(notes,emptyContinuity)).toBe('Use our own mugs.');
  const scene:ReelScene={id:'a',durationMs:2400,narration:'',onScreenText:'',visualDirection:''},plan=clipPlanOf([scene,{...scene,id:'b'}],{a:d},c,{scenes:[{sceneId:'b',kind:'none'}]});
  expect(plan.scenes).toEqual([{sceneId:'a',kind:'silent',seconds:3,motion:'One hand presses the plunger down. The camera moves slowly towards the subject.'},{sceneId:'b',kind:'none'}]);
 });
 it('describes an answer\'s shape for a model, and keeps the local model out of production',()=>{
  expect(jsonShape(z.object({a:z.string().max(5),b:z.array(z.enum(['x','y'])).min(1).max(2),n:z.number().int()}).strict())).toEqual({type:'object',properties:{a:{type:'string',maxLength:5},b:{type:'array',items:{type:'string',enum:['x','y']},minItems:1,maxItems:2},n:{type:'integer'}},required:['a','b','n'],additionalProperties:false});
  const before={...process.env};process.env.CONTENT_REEL_LOCAL_AI='true';process.env.NODE_ENV='production';expect(localAiEnabled()).toBe(false);process.env.NODE_ENV='test';expect(localAiEnabled()).toBe(true);process.env=before;
 });
 it('measures how much of a line its source says',()=>{expect(covered('Rushing the plunge leaves grit',facts[2]!.text)).toBeGreaterThan(0.7);expect(similarity('press the plunger','pour the coffee')).toBe(0);});
});

describe('the director',()=>{
 const answer=(over={})=>({concept:'Hands press a French press and pour.',hook:'How slowly do you press?',emotion:'Doubt to calm',beats:Array.from({length:5},(_,i)=>({name:['Question','Press','Grit','Serve','Close'][i],purpose:'Something for the viewer'})),closing:'Set a timer before you press.',...over});
 it('sends a treatment back for a figure, a promise or a result no fact supports, and says why',async()=>{
  const d=desk({'Reel director':[answer({hook:'Too long a plunge can ruin the brew'}),answer()]});
  const t=await direct(input(),'field-guide',[],d.send);expect(t).toMatchObject({id:'field-guide',hook:'How slowly do you press?',seconds:18});
  expect(d.asked[1]!.prompt).toMatch(/causes a result that the facts do not mention/);
  // The team is told what was wrong; the person is told what they can do about it.
  const twice=desk({'Reel director':[answer({closing:'Press for 10 minutes'}),answer({closing:'Press for 10 minutes'})]});
  await expect(direct(input(),'field-guide',[],twice.send)).rejects.toThrow(/could not be used this time. Nothing in the reel was changed/);expect(twice.asked[1]!.prompt).toMatch(/figure that is not in the facts/);
 });
 it('keeps the three directions apart',async()=>{const d=desk({'Reel director':[answer({beats:answer().beats.concat([{name:'More',purpose:'x'}])}),answer({beats:answer().beats.concat([{name:'More',purpose:'x'}])})]});await expect(direct(input(),'bold-type',[treatment],d.send)).rejects.toThrow(/could not be used this time/);expect(d.asked[1]!.prompt).toMatch(/too close to another direction/);});
});

describe('the scriptwriter',()=>{
 const good=[row(1,'How slowly do you press?'),row(2,'Take 45 seconds to one minute.',['F2']),row(3,'Rushing can leave grit in the cup.',['F3']),row(4,'Set a timer before you press.')];
 it('asks again only about the scenes that failed and keeps the ones that passed, word for word',async()=>{
  const d=desk({Scriptwriter:[{hooks:['One','Two here'],scenes:[good[0],row(2,'Take four minutes.',['F2']),good[2],good[3]]},{hooks:['Three is here','Four is here'],scenes:[row(1,'Something else entirely'),good[1],row(3,'Changed too'),row(4,'And this')]}],'Evidence review':[passing(4)]});
  const s=await write(input(),treatment,d.send);
  expect(s.scenes.map(x=>x.narration)).toEqual(good.map(x=>x.narration));expect(s.scenes[1]!.facts).toEqual(['F2']);expect(d.asked.filter(a=>a.role==='Scriptwriter')).toHaveLength(2);
 });
 it('puts the source\'s own sentence where a line stays unsupported, says so, and never asks a third time',async()=>{
  const bad={hooks:['One','Two here'],scenes:[good[0],row(2,'It takes four minutes.'),good[2],good[3]]},d=desk({Scriptwriter:[bad,bad]});
  const s=await write(input(),treatment,d.send);expect(facts.map(f=>f.text)).toContain(s.scenes[1]!.narration);expect(s.scenes[1]!.facts).toHaveLength(1);expect(s.scenes[1]!.notes[0]).toMatch(/source's own sentence stands here/);expect(d.asked).toHaveLength(2);
 });
 it('sends back on-screen words that come from a different fact than the line they sit over',async()=>{
  const d=desk({Scriptwriter:[{hooks:['One','Two here'],scenes:[good[0],good[1],row(3,'Do not rush the plunge.',['F3'],'Over-extraction'),good[3]]},{hooks:['One','Two here'],scenes:good}],'Evidence review':[passing(4)]});
  await write(input(),treatment,d.send);expect(d.asked[1]!.prompt).toMatch(/Scene 3: The on-screen words belong to a different fact/);
 });
 it('keeps the hook a person chose, and ties a line with a figure to the sentence that holds it',async()=>{
  const d=desk({Scriptwriter:[{hooks:['One','Two here'],scenes:[row(1,'Coffee is nice.'),row(2,'Take 45 seconds.'),good[2],good[3]]}],'Evidence review':[passing(4)]});
  const s=await write(input(),treatment,d.send);expect(s.scenes[0]!.narration).toBe(treatment.hook);expect(s.scenes[1]!.facts).toEqual(['F2']);
 });
 it('does not drop a line because a reviewer misread an instruction as a claim',async()=>{
  const d=desk({Scriptwriter:[{hooks:['One','Two here'],scenes:good}],'Evidence review':[{checks:[{n:1,status:'no-claim',reason:''},{n:2,status:'unsupported',reason:'This is a call to act, not a factual claim'},{n:3,status:'supported',reason:''},{n:4,status:'no-claim',reason:''}]}]});
  const s=await write(input(),treatment,d.send);expect(s.scenes.map(x=>x.narration)).toEqual(good.map(x=>x.narration));expect(s.scenes.every(x=>!x.notes.length)).toBe(true);
 });
});

describe('pictures and changes',()=>{
 const sheet={product:'A glass French press with a black frame',people:'One pair of adult hands',wardrobe:'Navy sleeves',setting:'A pale kitchen counter',lighting:'Soft window light from the left',grade:'Warm and natural',props:'A speckled mug',camera:'50 mm at counter height',exclude:'Faces'};
 const script={hooks:['x'],scenes:['Ask','Press','Pour'].map((name,i)=>({name,purpose:'p',narration:['How slowly do you press?','Take your time.','Serve it at once.'][i]!,screen:'',facts:i===1?['F2']:[],notes:[]}))};
 const shot=(n:number,subject:string,action:string,angle='close-up')=>({n,subject,action,environment:'a pale kitchen counter',angle,movement:'push-in',transition:'cut'});
 it('fixes the product by the name the goal gives it',async()=>{
  const d=desk({'Art director':[{...sheet,product:'A cylindrical container'},sheet]});expect((await designContinuity(input(),treatment,script,d.send)).product).toBe(sheet.product);expect(d.asked[1]!.prompt).toMatch(/name the object the way the goal does/);
 });
 it('keeps the paid work when the second look sheet still has an odd phrase, and takes out what may never be drawn',async()=>{
  const odd={...sheet,setting:'A small desk, with a draft on screen'},d=desk({'Art director':[odd,{...odd,props:'A pen, a mug with a logo, a notebook'}]});
  const c=await designContinuity(input(),treatment,script,d.send);
  expect(d.asked).toHaveLength(2);expect(c.setting).toBe(odd.setting);expect(c.props).toBe('A pen, a notebook');
  // A part that is nothing but what may never be drawn leaves its place to the scenes.
  const e=desk({'Art director':[odd,{...odd,grade:'A caption in gold'}]});expect((await designContinuity(input(),treatment,script,e.send)).grade).toBe('as each scene describes it');
 });
 it('sends back a shot that repeats another, leans on another or has no action, and changes a framing used twice in a row itself',async()=>{
  const d=desk({'Storyboard artist':[{scenes:[shot(1,'a hand on the press','one hand presses the plunger slowly down'),shot(2,'the same press as before','one hand presses the plunger slowly down'),shot(3,'a mug','pour')]},{scenes:[shot(1,'changed','changed should not be used'),shot(2,'coffee grounds in a cup','dark grounds settle at the bottom of the cup'),shot(3,'a speckled mug','hot coffee pours from the press into the mug')]}]});
  const out=await storyboard(input(),treatment,script,sheet,d.send);
  expect(out[0]!.action).toBe('one hand presses the plunger slowly down');expect(out[1]!.subject).toBe('coffee grounds in a cup');expect(out[1]!.proof).toEqual([{url,text:facts[1]!.text}]);
  expect(out.some((s,i)=>i>0&&s.angle===out[i-1]!.angle)).toBe(false);expect(out[0]!.transition).toBe('cut');
 });
 it('changes only the field that was asked for, whatever else the answer holds',async()=>{
  const detail=blankDetail({subject:'a mug',action:'hot coffee pours into the mug',environment:'a counter',angle:'wide'}),scene={id:'s3',n:3,narration:'Serve it at once.',screen:'Serve',detail};
  const reply={scenes:[{n:3,narration:'Pour it now, then sip.',screen:'Changed',subject:'a lake',action:'a boat crosses the lake slowly',environment:'mountains',angle:'macro',movement:'hold',lighting:'dusk'}]};
  const [words]=await revise(input(),[scene],{instruction:'Warmer words',may:['narration']},sheet,[],desk({'Scene editor':[reply]}).send);
  expect(words).toEqual({id:'s3',narration:'Pour it now, then sip.',notes:[]});
  const [picture]=await revise(input(),[scene],{instruction:'Show a lake',may:['picture']},sheet,[],desk({'Scene editor':[reply]}).send);
  expect(picture!.narration).toBeUndefined();expect(picture!.screen).toBeUndefined();expect(picture!.detail).toMatchObject({subject:'a lake',angle:'macro'});
 });
});
