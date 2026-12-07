import {describe,it,expect,afterEach,vi} from 'vitest';
import {logger} from '../lib/logger.js';
import {readPptx,PPTX_LIMITS} from '../modules/content/pptx-read.js';
import {mapCanvaReturn,placedAsSent} from '../modules/content/canva-return.js';
import {carouselDeckPdf,type DeckText} from '../modules/content/carousel-deck-pdf.js';
import type {Slide} from '../modules/content/studio.js';
import {zip,pptxParts,pptxFile,slideXml,shape,boxesFrom,canvaTextBox,canvaGroup,canvaPptx,type FixtureBox} from './pptx-fixture.js';

// Text edited in a design tool, read out of a PowerPoint file and matched back to slide fields.
// Every file here is built by the test; the copy is invented.
const base={type:'image' as const,visualPrompt:'',background:'#FFFAF0',textColor:'#28211C',accent:'#741A14',font:'sans' as const,locked:false,sourceIds:[] as string[]};
const deck=():Slide[]=>[
 {...base,id:'s1',layout:'cover',heading:'Where automation saves a small team time',body:'Five places to look before you buy another tool.',footer:'maplestudios.ai',headingCase:'upper'},
 {...base,id:'s2',layout:'list',heading:'Three checks first',body:'1. Write the steps down\n2. Remove what nobody needs\n- Give it one owner'},
 {...base,id:'s3',layout:'compare',heading:'Before and after',body:'Before\nThree people chase one update\n\nAfter\nOne person owns the hand-off'},
 {...base,id:'s4',layout:'panel-left',heading:'Aurora desk lamp',body:'Warm light that follows your day.',spec:'2700–5000 K · USB-C',button:'See the range'},
 {...base,id:'s5',layout:'editorial',heading:'What changes on Monday',body:'The first paragraph says what changes and why it is worth a careful look this week.\nThe second paragraph says who owns the change.'},
 {...base,id:'s6',layout:'cta',heading:'Start with one hand-off',body:'Write its steps down today.',button:'Send this to your team',footer:'maplestudios.ai'},
];
async function sent(slides=deck()){return {slides,texts:(await carouselDeckPdf({title:'Deck',slides,images:new Map()})).texts};}
const pages=(texts:DeckText[][],mode:'lines'|'flow'='lines')=>texts.map(page=>boxesFrom(page,mode));
const find=(boxes:FixtureBox[],text:string|RegExp)=>{const box=boxes.find(candidate=>candidate.lines.join(' ').match(text));if(!box)throw new Error(`no box with ${text}`);return box;};
const returned=(slides:Slide[],texts:DeckText[][],boxes:FixtureBox[][])=>mapCanvaReturn(slides,texts,readPptx(pptxFile(boxes)));

describe('reading the PowerPoint file',()=>{
 const limits={...PPTX_LIMITS};
 afterEach(()=>{Object.assign(PPTX_LIMITS,limits);});
 it('reads slides in presentation order, with paragraphs, line breaks, groups and tables',()=>{
  const first=slideXml([
   shape({lines:['One line','and another'],x:108,y:135,width:540,height:270,breaks:'br'},2),
   // A group that shows its children at half size, 100 px right and 200 px down.
   `<p:grpSp><p:nvGrpSpPr/><p:grpSpPr><a:xfrm><a:off x="${100*9525}" y="${200*9525}"/><a:ext cx="${200*9525}" cy="${100*9525}"/><a:chOff x="0" y="0"/><a:chExt cx="${400*9525}" cy="${200*9525}"/></a:xfrm></p:grpSpPr>${shape({lines:['Grouped & ₹ kept'],x:40,y:20,width:200,height:100},3)}</p:grpSp>`,
   `<p:graphicFrame><p:xfrm><a:off x="0" y="${675*9525}"/><a:ext cx="${1080*9525}" cy="${135*9525}"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Cell one</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Cell&#x20;two</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
   `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x">${shape({lines:['Chosen once']},5)}</mc:Choice><mc:Fallback>${shape({lines:['Chosen once']},6)}</mc:Fallback></mc:AlternateContent>`,
   shape({lines:['Soft_x000B_return'],x:0,y:0,width:10,height:10},7),shape({lines:['','  ']},8),
  ].join(''));
  const read=readPptx(pptxFile([first,[{lines:['Second slide']}]]));
  expect(read.slides).toHaveLength(2);expect(read.slides[1]!.boxes).toEqual([{lines:['Second slide']}]);
  const [plain,grouped,table,chosen,soft,...rest]=read.slides[0]!.boxes;
  expect(plain).toEqual({lines:['One line','and another'],x:0.1,y:0.1,width:0.5,height:0.2});
  expect(grouped!.lines).toEqual(['Grouped & ₹ kept']);
  expect([grouped!.x!*1080,grouped!.y!*1350,grouped!.width!*1080,grouped!.height!*1350].map(Math.round)).toEqual([120,210,100,50]);
  expect(table!.lines).toEqual(['Cell one','Cell two']);expect(Math.round(table!.y!*1350)).toBe(675);
  expect(chosen).toEqual({lines:['Chosen once']});expect(soft!.lines).toEqual(['Soft','return']);
  // A shape with no text is not a text box, and the picture is ignored.
  expect(rest).toEqual([]);
 });
 it('refuses damaged, oversized and hostile archives without reading further',()=>{
  const good=()=>pptxParts([[{lines:['A']}],[{lines:['B']}]]);
  const slide='ppt/slides/slide1.xml',big='<a:t>'+'x'.repeat(5000)+'</a:t>';
  const cases:[string,()=>Buffer,RegExp][]=[
   ['not an archive',()=>Buffer.from('this is not a zip file, only some text'),/not a PowerPoint file/],
   ['cut short',()=>pptxFile([[{lines:['A']}],[{lines:['B']}]]).subarray(0,400),/file list is missing/],
   ['a part that expands past its stated size',()=>zip({...good(),[slide]:slideXml(big)},header=>{if(header.name===slide)header.size=64;}),/expands beyond its stated size/],
   ['a part stated as larger than Maple reads',()=>zip(good(),header=>{if(header.name===slide)header.size=PPTX_LIMITS.partBytes+1;}),/too large/],
   ['a part that does not match its checksum',()=>zip(good(),header=>{if(header.name===slide)header.crc^=1;}),/checksum/],
   ['an encrypted part',()=>zip(good(),header=>{if(header.name===slide)header.flags=1;}),/encrypted/],
   ['an unknown compression',()=>zip(good(),header=>{if(header.name===slide)header.method=99;}),/compression/],
   ['a file named outside the archive',()=>zip({...good(),'../outside.xml':'<a/>'}),/outside the archive/],
   ['an absolute file name',()=>zip({...good(),'/etc/hosts':'<a/>'}),/outside the archive/],
   ['the same file listed twice',()=>zip({...good(),'copy.xml':'<a/>'},header=>{if(header.name==='copy.xml')header.name=slide;}),/same file twice/],
   ['a 64-bit archive',()=>zip(good(),undefined,0xffff),/archive format/],
   ['a document type with entity definitions',()=>zip({...good(),[slide]:'<?xml version="1.0"?><!DOCTYPE lol [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><p:sld><p:cSld><p:spTree><a:t>&b;</a:t></p:spTree></p:cSld></p:sld>'}),/document type/],
   ['an undefined entity',()=>zip({...good(),[slide]:slideXml('<p:sp><p:txBody><a:p><a:r><a:t>&xxe;</a:t></a:r></a:p></p:txBody></p:sp>')}),/entity/],
   ['a slide outside the package',()=>zip({...good(),'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="rId2" Type="x/slide" Target="https://files.example.test/slide.xml" TargetMode="External"/><Relationship Id="rId3" Type="x/slide" Target="slides/slide1.xml"/></Relationships>'}),/outside the archive/],
   ['a slide path that climbs out of the archive',()=>zip({...good(),'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="rId2" Type="x/slide" Target="../../../etc/passwd"/><Relationship Id="rId3" Type="x/slide" Target="slides/slide1.xml"/></Relationships>'}),/outside the archive/],
   ['a slide that is not in the archive',()=>zip({...good(),'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="rId2" Type="x/slide" Target="slides/slide9.xml"/><Relationship Id="rId3" Type="x/slide" Target="slides/slide1.xml"/></Relationships>'}),/missing/],
   ['more slides than a deck can hold',()=>pptxFile(Array.from({length:PPTX_LIMITS.slides+1},(_,i)=>[{lines:[`Slide ${i}`]}])),/too many slides/],
   ['markup nested too deeply',()=>zip({...good(),[slide]:slideXml('<a:x>'.repeat(80)+'</a:x>'.repeat(80))}),/deeply nested/],
   ['markup that does not close',()=>zip({...good(),[slide]:'<p:sld><p:cSld><p:spTree></p:cSld></p:sld>'}),/not valid/],
   ['more text on a slide than Maple reads',()=>pptxFile([[{lines:['word '.repeat(5000)]}],[{lines:['B']}]]),/more text than Maple reads/],
  ];
  for(const [label,build,message] of cases)expect(()=>readPptx(build()),label).toThrow(message);
  for(const [label,build] of cases)expect(()=>readPptx(build()),label).toThrow(/Nothing was changed\.$/);
  PPTX_LIMITS.entries=3;expect(()=>readPptx(zip(good()))).toThrow(/too many files/);Object.assign(PPTX_LIMITS,limits);
  PPTX_LIMITS.bytes=1000;expect(()=>readPptx(zip({...good(),'ppt/media/image1.png':Buffer.from(Array.from({length:4000},(_,i)=>i*7%251))}))).toThrow(/larger than Maple reads/);
 });
});

describe('matching returned text to slide fields',()=>{
 it('changes nothing for a deck that comes back untouched, however the design tool holds it',async()=>{
  const {slides,texts}=await sent();
  for(const mode of ['lines','flow'] as const){const result=returned(slides,texts,pages(texts,mode));expect(result.changes,mode).toEqual([]);expect(result.notes).toEqual([]);expect(result.slides).toEqual(slides);}
  // Line breaks inside one paragraph, boxes moved, boxes with no stated place: the text still says what it said.
  expect(returned(slides,texts,pages(texts).map(page=>page.map(box=>({...box,breaks:'br' as const})))).changes).toEqual([]);
  expect(returned(slides,texts,pages(texts).map(page=>page.map(box=>({...box,x:box.x!+300,y:box.y!-250})))).changes).toEqual([]);
  expect(returned(slides,texts,pages(texts).map(page=>page.map(box=>({lines:box.lines})))).changes).toEqual([]);
  // Non-breaking spaces and invisible characters a design tool may add are not edits.
  expect(returned(slides,texts,pages(texts).map(page=>page.map(box=>({...box,lines:box.lines.map(line=>line.replace(/ /g,'\u00a0')+'\u200b')})))).changes).toEqual([]);
  // Every drawn line in a box of its own, and a heading merged with its body into one box.
  const split=pages(texts).map((page,i)=>page.flatMap((box,n)=>{const unit=texts[i]![n]!,height=unit.height/unit.lines.length;return box.lines.map((line,row)=>({lines:[line],x:unit.x,y:unit.y+row*height,width:unit.width,height}));}));
  expect(returned(slides,texts,split).changes).toEqual([]);
  const merged=pages(texts),fifth=merged[4]!,heading=find(fifth,'What changes'),body=find(fifth,'first paragraph');
  merged[4]=[...fifth.filter(box=>box!==heading&&box!==body),{lines:[...heading.lines,...body.lines],x:heading.x,y:heading.y,width:body.width,height:body.y!+body.height!-heading.y!}];
  expect(returned(slides,texts,merged).changes).toEqual([]);
 });
 it('brings back an edited heading and body, keeps untouched words as written, and leaves other slides alone',async()=>{
  const {slides,texts}=await sent();
  for(const mode of ['lines','flow'] as const){
   const boxes=pages(texts,mode),heading=find(boxes[0]!,'WHERE AUTOMATION'),body=find(boxes[4]!,'first paragraph');
   // The capital-letter style shows the heading in capitals; the words that were not touched keep the case they were typed in.
   heading.lines=[...heading.lines.slice(0,-1),heading.lines.at(-1)!.replace(/TIME$/,'an hour a day')];
   body.lines=body.lines.map(line=>line.replace('careful look','second look').replace('who owns','who now owns'));
   const result=returned(slides,texts,boxes);
   expect(result.changes,mode).toEqual([
    {slide:1,slideId:'s1',field:'heading',from:'Where automation saves a small team time',to:'Where automation saves a small team an hour a day'},
    {slide:5,slideId:'s5',field:'body',from:slides[4]!.body,to:'The first paragraph says what changes and why it is worth a second look this week.\nThe second paragraph says who now owns the change.'},
   ]);
   expect(result.slides[0]).toEqual({...slides[0]!,heading:'Where automation saves a small team an hour a day',locked:true});
   expect(result.slides[4]!.locked).toBe(true);
   // Slides whose text did not change are the same objects: not re-locked, not rewritten.
   for(const i of [1,2,3,5])expect(result.slides[i]).toBe(slides[i]);
  }
 });
 it('keeps a line break the person typed and never stores the design tool\'s own wrapping',async()=>{
  const {slides,texts}=await sent();
  // Flowing text: a new paragraph typed in Canva comes back as a line break.
  const flowing=pages(texts,'flow'),body=find(flowing[4]!,'first paragraph');
  body.lines=[...body.lines,'A third paragraph was added in Canva.'];
  expect(returned(slides,texts,flowing).changes).toEqual([expect.objectContaining({slide:5,field:'body',to:slides[4]!.body+'\nA third paragraph was added in Canva.'})]);
  // Fixed lines: an edit inside a wrapped paragraph does not turn Maple's own wrap points into line breaks.
  const fixed=pages(texts,'lines'),lines=find(fixed[4]!,'first paragraph');
  expect(lines.lines.length).toBeGreaterThan(2);
  lines.lines=lines.lines.map(line=>line.replace('careful','very careful'));
  expect(returned(slides,texts,fixed).changes).toEqual([expect.objectContaining({slide:5,field:'body',to:slides[4]!.body.replace('careful','very careful')})]);
 });
 it('writes list items, comparison columns, the spec line, the button and the footer back the way each is stored',async()=>{
  const {slides,texts}=await sent(),boxes=pages(texts);
  find(boxes[1]!,'Remove what nobody needs').lines=['Remove what nobody reads'];
  find(boxes[1]!,/^01$/).lines=['1.'];
  find(boxes[2]!,'One person owns').lines=['One person owns every hand-off'];
  find(boxes[2]!,/^Before$/).lines=['Last year'];
  find(boxes[3]!,'2700').lines=['2700–6500 K · USB-C'];find(boxes[3]!,'See the range').lines=['See the full range'];
  find(boxes[5]!,'maplestudios.ai').lines=['maplestudios.ai/start'];
  const result=returned(slides,texts,boxes);
  expect(result.changes).toEqual([
   // The typed marker stays on the line; Maple's own numeral is not text of the slide.
   {slide:2,slideId:'s2',field:'body',from:slides[1]!.body,to:'1. Write the steps down\n2. Remove what nobody reads\n- Give it one owner'},
   {slide:3,slideId:'s3',field:'body',from:slides[2]!.body,to:'Last year\nThree people chase one update\n\nAfter\nOne person owns every hand-off'},
   {slide:4,slideId:'s4',field:'spec',from:'2700–5000 K · USB-C',to:'2700–6500 K · USB-C'},
   {slide:4,slideId:'s4',field:'button',from:'See the range',to:'See the full range'},
   {slide:6,slideId:'s6',field:'footer',from:'maplestudios.ai',to:'maplestudios.ai/start'},
  ]);
  expect(result.notes).toEqual(['Slide 2: changes to the brand row, numerals or page numbers stay in Canva.']);
  expect(result.slides[3]).toEqual({...slides[3]!,spec:'2700–6500 K · USB-C',button:'See the full range',locked:true});
 });
 it('follows an edited box that was moved by the words it still carries, and refuses one that was moved and rewritten',async()=>{
  const {slides,texts}=await sent(),boxes=pages(texts),body=find(boxes[4]!,'first paragraph');
  Object.assign(body,{x:40,y:20,lines:body.lines.map(line=>line.replace('careful','close'))});
  expect(returned(slides,texts,boxes).changes).toEqual([expect.objectContaining({slide:5,field:'body',to:slides[4]!.body.replace('careful','close')})]);
  body.lines=['Entirely different words, nowhere near where the body was.'];
  expect(()=>returned(slides,texts,boxes)).toThrow(/Slide 5: the text box “Entirely different words.*not where any of this slide's text was sent.*Nothing was changed\.$/);
 });
 it('refuses reordered, added and removed pages, naming them',async()=>{
  const {slides,texts}=await sent(),boxes=pages(texts);
  expect(()=>returned(slides,texts,[boxes[1]!,boxes[0]!,...boxes.slice(2)])).toThrow(/slide order changed in Canva: page 1 carries the text of slide 2\..*Nothing was changed\.$/);
  expect(()=>returned(slides,texts,[...boxes.slice(0,2),[{lines:['A page made in Canva'],x:100,y:100,width:500,height:80}],...boxes.slice(2)])).toThrow(/has 7 pages but the deck that was sent has 6 slides: page 3 looks new\. Pages added in Canva cannot be brought back.*Nothing was changed\.$/);
  expect(()=>returned(slides,texts,[boxes[0]!,...boxes.slice(2)])).toThrow(/has 5 pages but the deck that was sent has 6 slides: slide 2 looks removed\..*Nothing was changed\.$/);
  expect(()=>returned(slides,texts,boxes.slice(0,5))).toThrow(/has 5 pages .*slide 6 looks removed/);
 });
 it('refuses a box it cannot match to exactly one field, naming the slide',async()=>{
  const {slides,texts}=await sent();
  const added=pages(texts);added[3]!.push({lines:['Limited offer'],x:700,y:1200,width:300,height:60});
  expect(()=>returned(slides,texts,added)).toThrow(/Slide 4: the text box “Limited offer” in Canva is not where any of this slide's text was sent/);
  // A copy of text that is already there is a new box too.
  const copied=pages(texts);copied[3]!.push({...find(copied[3]!,'Aurora'),y:1100});
  expect(()=>returned(slides,texts,copied)).toThrow(/Slide 4: the text box “Aurora/);
  const removed=pages(texts);removed[2]=removed[2]!.filter(box=>!box.lines.join(' ').includes('Before and after'));
  expect(()=>returned(slides,texts,removed)).toThrow(/Slide 3: the heading that was sent to Canva \(“Before and after”\) is not in the design any more\. Text removed in Canva cannot be brought back/);
  const emptied=pages(texts);find(emptied[5]!,'Send this to your team').lines=[''];
  expect(()=>returned(slides,texts,emptied)).toThrow(/Slide 6: the button label that was sent to Canva/);
  const merged=pages(texts),fifth=merged[4]!,heading=find(fifth,'What changes'),body=find(fifth,'first paragraph');
  merged[4]=[...fifth.filter(box=>box!==heading&&box!==body),{lines:['Monday brings changes',...body.lines.map(line=>line.replace('paragraph','part'))],x:heading.x,y:heading.y,width:body.width,height:body.y!+body.height!-heading.y!}];
  expect(()=>returned(slides,texts,merged)).toThrow(/Slide 5: the text box “Monday brings changes.*sits over more than one piece of this slide's text/);
 });
 it('refuses text that Maple cannot hold or that no longer fits its slide',async()=>{
  const {slides,texts}=await sent();
  const long=pages(texts);find(long[0]!,'WHERE AUTOMATION').lines=['A heading that goes on and on '.repeat(7)];
  expect(()=>returned(slides,texts,long)).toThrow(/Slide 1: the heading from Canva has \d+ characters; Maple holds 160\./);
  // A slide with a button has no roomier layout to fall back to, so copy that outgrows it is refused.
  const tight=pages(texts);find(tight[3]!,'Warm light').lines=['Warm light that follows your day from the first coffee to the last page of the evening, in every room of the house and the garden too.'];
  expect(()=>returned(slides,texts,tight)).toThrow(/Slide 4: with the text from Canva, the slide no longer fits\. Body exceeds readable space\..*Nothing was changed\.$/);
  // A list item that would read as a marker and then different text is not stored as something else.
  const plain=await sent([slides[0]!,{...slides[1]!,body:'Write the steps down\nRemove what nobody needs'}]),marker=pages(plain.texts);
  find(marker[1]!,'Remove what nobody needs').lines=['- Remove it'];
  expect(()=>returned(plain.slides,plain.texts,marker)).toThrow(/Slide 2: a list item from Canva cannot be stored as one line of the list/);
 });
});

describe('a file shaped like Canva\'s own export',()=>{
 // Structure, order and positions are those of a real export of a synthetic two-slide deck (cover, then closing) that Canva
 // imported from Maple's deck file, read on 7 December 2026. The file itself is not kept; this mirrors it.
 const slides:Slide[]=[
  {...base,id:'a',layout:'cover',heading:'Maple deck send check',body:'Synthetic content for an integration review. Nothing here is published.',footer:'Maple Studios'},
  {...base,id:'b',layout:'closing',heading:'What to check in Canva',body:'The heading and body should arrive as editable text. Colours and layout should carry over.',footer:'Maple Studios'},
 ];
 const decorations=canvaGroup(2,[685800,1619250,1714500,76200])+canvaGroup(4,[685800,533400,609600,609600])+canvaGroup(6,[762000,689610,457200,297180])+canvaGroup(8,[685800,11887200,8915400,19050]);
 // File order is footer, brand, counter, number, heading, body: not the order the slide reads in.
 const page=(n:number,heading:[string,[number,number,number,number],number],body:[string,[number,number,number,number]])=>decorations
  +canvaTextBox(10,'Maple Studios',[685800,12124963,1550594,312153],1800)+canvaTextBox(11,'MAPLE STUDIOS',[1466850,717899,1861175,312153],1800,true)
  +canvaTextBox(12,`${n} / 2`,[9135770,12267838,474736,312153],1800)+canvaTextBox(13,`0${n}`,[9361475,715175,244516,298047],1650)
  +canvaTextBox(14,heading[0],heading[1],heading[2],true)+canvaTextBox(15,body[0],body[1],3000);
 const file=(first=slides[0]!.heading,second=slides[1]!.body,counter=2)=>canvaPptx([
  page(1,[first,[685800,2990612,8097869,2410301],7500],[slides[0]!.body,[685800,8287036,6497336,958405]]),
  page(counter,['What to check in Canva',[952500,3640236,7289835,2163556],6750],[second,[952500,8191786,8279940,1434655]]),
 ]);
 it('reads one box per piece of text, placed within a few pixels of where Maple drew it',async()=>{
  const read=readPptx(file()),{texts}=await sent(slides);
  expect(read.slides.map(slide=>slide.boxes.map(box=>box.lines))).toEqual([
   [['Maple Studios'],['MAPLE STUDIOS'],['1 / 2'],['01'],['Maple deck send check'],[slides[0]!.body]],
   [['Maple Studios'],['MAPLE STUDIOS'],['2 / 2'],['02'],['What to check in Canva'],[slides[1]!.body]],
  ]);
  // Canva's box for every piece of text starts within 25 px of the place the deck file drew it.
  for(const [i,slide] of read.slides.entries())for(const box of slide.boxes){
   const unit=texts[i]!.find(text=>text.lines.join(' ').replace(/\s+/g,'')===box.lines.join('').replace(/\s+/g,''))!;
   expect(Math.abs(box.x!*1080-unit.x),box.lines[0]).toBeLessThan(25);expect(Math.abs(box.y!*1350-unit.y),box.lines[0]).toBeLessThan(25);
  }
 });
 it('changes nothing for the untouched design and maps edited text to its field, leaving Maple\'s own text out',async()=>{
  const {texts}=await sent(slides);
  expect(mapCanvaReturn(slides,texts,readPptx(file()))).toEqual({slides,changes:[],notes:[]});
  const result=mapCanvaReturn(slides,texts,readPptx(file('Maple deck return check','Everything in this box was rewritten in Canva, from start to finish.',3)));
  expect(result.changes).toEqual([
   {slide:1,slideId:'a',field:'heading',from:'Maple deck send check',to:'Maple deck return check'},
   {slide:2,slideId:'b',field:'body',from:slides[1]!.body,to:'Everything in this box was rewritten in Canva, from start to finish.'},
  ]);
  expect(result.notes).toEqual(['Slide 2: changes to the brand row, numerals or page numbers stay in Canva.']);
 });
});

describe('cases an independent review found',()=>{
 it('refuses a new text box beside an edited field instead of joining it to the field',async()=>{
  const {slides,texts}=await sent(),boxes=pages(texts,'flow'),body=find(boxes[4]!,'first paragraph');
  body.lines=body.lines.map(line=>line.replace('careful look','close look'));
  boxes[4]!.push({lines:['Limited offer ends Friday'],x:body.x,y:body.y!+body.height!+4,width:420,height:50});
  expect(()=>returned(slides,texts,boxes)).toThrow(/Slide 5: the text box “Limited offer ends Friday” in Canva.*New text boxes.*Nothing was changed\.$/);
  // The same box inside the field's own area is refused too.
  boxes[4]!.at(-1)!.y=body.y!+10;
  expect(()=>returned(slides,texts,boxes)).toThrow(/Slide 5: the text box “Limited offer ends Friday”/);
  // A field that Canva holds as one box per line can still be edited: every piece still carries the field's own words.
  const split=pages(texts).map((page,i)=>page.flatMap((box,n)=>{const unit=texts[i]![n]!,height=unit.height/unit.lines.length;return box.lines.map((line,row)=>({lines:[line.replace('careful look','close look')],x:unit.x,y:unit.y+row*height,width:unit.width,height}));}));
  expect(returned(slides,texts,split).changes).toEqual([expect.objectContaining({slide:5,field:'body',to:slides[4]!.body.replace('careful look','close look')})]);
 });
 it('refuses swapped pages even when their copy is alike',async()=>{
  const alike:Slide[]=[
   {...base,id:'t1',layout:'editorial',heading:'Tip one: write the steps down first',body:'Start with the steps you repeat every week.'},
   {...base,id:'t2',layout:'editorial',heading:'Tip two: write the owner beside each step',body:'Start with the steps you repeat every week.'},
   {...base,id:'t3',layout:'closing',heading:'Try both this week',body:'Then tell us how it went.'},
  ];
  const {slides,texts}=await sent(alike),boxes=pages(texts);
  expect(returned(slides,texts,boxes).changes).toEqual([]);
  expect(()=>returned(slides,texts,[boxes[1]!,boxes[0]!,boxes[2]!])).toThrow(/slide order changed in Canva: page 1 carries the text of slide 2\..*Nothing was changed\.$/);
  // An edit that leaves a page closer to its own slide than to any other is still an edit.
  const edited=pages(texts);find(edited[0]!,'Tip one').lines=['Tip one: write every step down first'];
  expect(returned(slides,texts,edited).changes).toEqual([expect.objectContaining({slide:1,field:'heading',to:'Tip one: write every step down first'})]);
 });
 it('saves the characters Canva returned, including joiners that only matter to the script they are in',async()=>{
  const {slides,texts}=await sent(),boxes=pages(texts),body=find(boxes[5]!,'Write its steps');
  body.lines=['Write its steps down today, \u0915\u094d\u200d\u0937 included.'];
  const [change]=returned(slides,texts,boxes).changes;
  expect(change).toMatchObject({slide:6,field:'body'});expect(change!.to).toBe('Write its steps down today, \u0915\u094d\u200d\u0937 included.');
  // An invisible character added to a word that was not otherwise touched is not an edit, and the word is kept as it was typed in Maple.
  const padded=pages(texts);find(padded[5]!,'Write its steps').lines=['Write\u200b its steps down this week.'];
  expect(returned(slides,texts,padded).changes).toEqual([expect.objectContaining({slide:6,field:'body',to:'Write its steps down this week.'})]);
 });
 it('refuses when the same words stand in two places and the file does not say where its boxes are',async()=>{
  const twin:Slide[]=[{...base,id:'c1',layout:'cta',heading:'Get started',body:'Write its steps down today.',button:'Get started',footer:'maplestudios.ai'},{...base,id:'c2',layout:'closing',heading:'Try it this week',body:'Then tell us how it went.'}];
  const {slides,texts}=await sent(twin),placed=pages(texts);
  expect(placed[0]!.filter(box=>box.lines[0]==='Get started')).toHaveLength(2);
  // With places, the edited box is the heading because that is where it sits.
  const heading=placed[0]!.filter(box=>box.lines[0]==='Get started').sort((a,b)=>a.y!-b.y!)[0]!;heading.lines=['Get going today'];
  expect(returned(slides,texts,placed).changes).toEqual([expect.objectContaining({slide:1,field:'heading',to:'Get going today'})]);
  for(const edit of [0,1]){
   const unplaced=pages(texts).map(page=>page.map(box=>({lines:[...box.lines]})));
   unplaced[0]!.filter(box=>box.lines[0]==='Get started')[edit]!.lines=['Get going today'];
   expect(()=>returned(slides,texts,unplaced),String(edit)).toThrow(/Slide 1: “Get started” stands in more than one place on this slide.*Nothing was changed\.$/);
  }
  // Untouched, there is nothing to tell apart.
  expect(returned(slides,texts,pages(texts).map(page=>page.map(box=>({lines:[...box.lines]})))).changes).toEqual([]);
 });
});

describe('reader limits an independent review found',()=>{
 it('refuses a table cell with a very large number of empty paragraphs as a bounded refusal, not a crash',()=>{
  const cell=`<p:graphicFrame><p:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></p:xfrm><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody>${'<a:p/>'.repeat(190_000)}<a:p><a:r><a:t>x</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  let thrown:unknown;try{readPptx(pptxFile([slideXml(cell),[{lines:['B']}]]));}catch(error){thrown=error;}
  expect(thrown).toMatchObject({statusCode:409});expect(String((thrown as Error).message)).toMatch(/could not be read.*Nothing was changed\.$/);
  // The same many paragraphs in an ordinary text box.
  expect(()=>readPptx(pptxFile([slideXml(`<p:sp><p:txBody>${'<a:p/>'.repeat(190_000)}<a:p><a:r><a:t>x</a:t></a:r></a:p></p:txBody></p:sp>`),[{lines:['B']}]]))).toThrow(/could not be read/);
 });
 it('decodes only the five built-in entities, not names that happen to exist on every object',()=>{
  for(const name of ['constructor','__proto__','toString','valueOf','hasOwnProperty'])
   expect(()=>readPptx(pptxFile([slideXml(`<p:sp><p:txBody><a:p><a:r><a:t>&${name};</a:t></a:r></a:p></p:txBody></p:sp>`),[{lines:['B']}]])),name).toThrow(/could not be read \((it uses an entity Maple does not accept|its markup is not valid)\)/);
  expect(readPptx(pptxFile([slideXml('<p:sp><p:txBody><a:p><a:r><a:t>&lt;&amp;&gt;&quot;&apos;</a:t></a:r></a:p></p:txBody></p:sp>'),[{lines:['B']}]])).slides[0]!.boxes[0]!.lines).toEqual(['<&>"\'']);
 });
});

describe('later returns, fonts and the remaining reader limits',()=>{
 it('matches a second return against where the first deck file put the text',async()=>{
  const first:Slide[]=[
   {...base,id:'q1',layout:'testimonial',heading:'We got our Fridays back.',body:'Operations lead, 12-person studio'},
   {...base,id:'q2',layout:'cta',heading:'Start with one hand-off',body:'Write its steps down today.',button:'Send this to your team',footer:'maplestudios.ai'},
  ];
  const longer=['We got our Fridays back, then our Thursday afternoons, and nobody on the team misses the weekly chase for updates.','Start with one hand-off, the one that slips most often in your own team'];
  // After the first return the deck holds the longer headings, and would now draw each body further down.
  const now=first.map((slide,i)=>({...slide,heading:longer[i]!})),was=await sent(first),held=await sent(now);
  expect(held.texts[0]!.find(text=>text.role==='body')!.y).toBeGreaterThan(was.texts[0]!.find(text=>text.role==='body')!.y+60);
  // Canva's boxes have not moved: they are where the first file drew them, saying what the deck says now, with both bodies edited.
  const design=()=>{const boxes=pages(was.texts,'flow');find(boxes[0]!,'We got our').lines=[longer[0]!];find(boxes[1]!,'Start with one').lines=[longer[1]!];find(boxes[0]!,'Operations lead').lines=['Head of operations, 12-person studio'];find(boxes[1]!,'Write its steps').lines=['Write its steps down this week.'];return boxes;};
  const expected=[expect.objectContaining({slide:1,field:'body',to:'Head of operations, 12-person studio'}),expect.objectContaining({slide:2,field:'body',to:'Write its steps down this week.'})];
  expect(returned(now,placedAsSent(held.texts,was.texts),design()).changes).toEqual(expected);
  // Matched against the deck's present layout instead, the same file is refused: this is what the places are for.
  expect(()=>returned(now,held.texts,design())).toThrow(/Slide 1: /);
  // Heading and body both edited again.
  const both=design();find(both[0]!,'We got our').lines=[longer[0]!.replace('nobody','no one')];
  expect(returned(now,placedAsSent(held.texts,was.texts),both).changes).toEqual([expect.objectContaining({slide:1,field:'heading',to:longer[0]!.replace('nobody','no one')}),...expected]);
  // With no record of the sent deck the present places are used.
  expect(placedAsSent(held.texts,null)).toBe(held.texts);
 });
 it('draws the deck file the same whatever font a slide names, so a font change does not move the text',async()=>{
  const serif=deck().map(slide=>({...slide,font:'serif' as const}));
  expect((await sent(serif)).texts).toEqual((await sent()).texts);
 });
 it('holds the remaining limits: total size, element count, attributes, grouped shapes, boxes and paragraphs',()=>{
  const limits={...PPTX_LIMITS},good=()=>pptxParts([[{lines:['A']}],[{lines:['B']}]]),slide='ppt/slides/slide1.xml';
  const nested=(depth:number,inner:string)=>'<p:grpSp><p:grpSpPr/>'.repeat(depth)+inner+'</p:grpSp>'.repeat(depth);
  try{
   expect(()=>readPptx(zip({...good(),[slide]:slideXml(nested(PPTX_LIMITS.groups+1,shape({lines:['deep']},2)))}))).toThrow(/nested too deeply/);
   expect(readPptx(zip({...good(),[slide]:slideXml(nested(PPTX_LIMITS.groups,shape({lines:['deep']},2)))})).slides[1]!.boxes).toEqual([{lines:['deep']}]);
   expect(()=>readPptx(pptxFile([Array.from({length:PPTX_LIMITS.boxes+1},(_,i)=>({lines:[`Box ${i}`]})),[{lines:['B']}]]))).toThrow(/more text than Maple reads/);
   expect(()=>readPptx(pptxFile([[{lines:Array.from({length:PPTX_LIMITS.paragraphs+1},(_,i)=>`Line ${i}`)}],[{lines:['B']}]]))).toThrow(/more text than Maple reads/);
   expect(()=>readPptx(zip({...good(),[slide]:slideXml(`<p:sp ${Array.from({length:PPTX_LIMITS.attributes+1},(_,i)=>`a${i}="1"`).join(' ')}/>`)}))).toThrow(/not valid/);
   expect(()=>readPptx(zip({...good(),[slide]:slideXml(`<p:sp name="${'x'.repeat(PPTX_LIMITS.value+1)}"/>`)}))).toThrow(/not valid/);
   PPTX_LIMITS.nodes=10;expect(()=>readPptx(zip(good()))).toThrow(/too large or too deeply nested/);Object.assign(PPTX_LIMITS,limits);
   PPTX_LIMITS.totalBytes=600;expect(()=>readPptx(zip(good()))).toThrow(/too large/);Object.assign(PPTX_LIMITS,limits);
  }finally{Object.assign(PPTX_LIMITS,limits);}
 });
 it('reads entries that are stored uncompressed or carry their sizes after the data',()=>{
  const parts=pptxParts([[{lines:['Stored slide']}],[{lines:['Streamed slide']}]]);
  const read=readPptx(zip(parts,header=>{if(header.name==='ppt/slides/slide2.xml')header.stored=true;if(header.name==='ppt/slides/slide1.xml')header.descriptor=true;if(header.name==='ppt/presentation.xml'){header.stored=true;header.descriptor=true;}}));
  expect(read.slides.map(slide=>slide.boxes[0]!.lines[0])).toEqual(['Stored slide','Streamed slide']);
  // A stored entry whose stated sizes disagree is refused.
  expect(()=>readPptx(zip(parts,header=>{if(header.name==='ppt/slides/slide2.xml'){header.stored=true;header.size+=1;}}))).toThrow(/could not be read/);
 });
});

describe('cases a second review found',()=>{
 const cover=(id:string,heading:string,body:string):Slide=>({...base,id,layout:'editorial',heading,body});
 it('does not take an ordinary edit for a reorder when another slide has no text of its own',async()=>{
  // The middle slide draws nothing but the default footer, which every page carries.
  const {slides,texts}=await sent([cover('e1','Write the steps down first','Start with the work you repeat every week.'),{...base,id:'e2',layout:'editorial',heading:'',body:''},cover('e3','Give every step one owner','Then check it on Friday.')]);
  for(const [page,from,to] of [[0,'Write the steps','Write all the steps'],[2,'Give every step','Give each step']] as const){
   const boxes=pages(texts),heading=find(boxes[page]!,from);heading.lines=heading.lines.map(line=>line.replace(from,to));
   expect(returned(slides,texts,boxes).changes,String(page)).toEqual([expect.objectContaining({slide:page+1,field:'heading'})]);
  }
  // A slide with no drawn text at all (a headline with nothing in it) never wins either.
  const bare=await sent([cover('b1','Write the steps down first','Start with the work you repeat every week.'),{...base,id:'b2',layout:'headline',heading:'',body:''},cover('b3','Give every step one owner','Then check it on Friday.')]);
  expect(bare.texts[1]).toEqual([]);
  const edited=pages(bare.texts);find(edited[0]!,'Write the steps').lines=['Write all the steps down first'];
  expect(returned(bare.slides,bare.texts,edited).changes).toEqual([expect.objectContaining({slide:1,field:'heading',to:'Write all the steps down first'})]);
 });
 it('does not take an edit for a reorder when a short slide\'s words also stand on the edited page',async()=>{
  const {slides,texts}=await sent([cover('w1','Start small this week','Write the steps down, then follow them for more than one week.'),cover('w2','Write the steps',''),{...base,id:'w3',layout:'closing',heading:'Follow for more',body:''}]);
  const boxes=pages(texts);find(boxes[0]!,'Start small').lines=['Begin small this week'];
  expect(returned(slides,texts,boxes).changes).toEqual([expect.objectContaining({slide:1,field:'heading',to:'Begin small this week'})]);
  // The closing slide can be edited too, though its few words are all on page 1.
  const closing=pages(texts);find(closing[2]!,'Follow for more').lines=['Follow us for more'];
  expect(returned(slides,texts,closing).changes).toEqual([expect.objectContaining({slide:3,field:'heading',to:'Follow us for more'})]);
 });
 it('still refuses a real swap, of two short slides and of two slides with similar copy',async()=>{
  const short=await sent([cover('s1','Start small this week','Write the steps down, then follow them for more than one week.'),{...base,id:'s2',layout:'closing',heading:'Thanks for reading',body:''},{...base,id:'s3',layout:'closing',heading:'Follow for more',body:''}]),boxes=pages(short.texts);
  expect(returned(short.slides,short.texts,boxes).changes).toEqual([]);
  expect(()=>returned(short.slides,short.texts,[boxes[0]!,boxes[2]!,boxes[1]!])).toThrow(/slide order changed in Canva: page 2 carries the text of slide 3\..*Nothing was changed\.$/);
  // A rotation of all three is a reorder as well.
  expect(()=>returned(short.slides,short.texts,[boxes[1]!,boxes[2]!,boxes[0]!])).toThrow(/slide order changed in Canva: page 1 carries the text of slide 2\./);
  const alike=await sent([cover('t1','Tip one: write the steps down first','Start with the steps you repeat every week.'),cover('t2','Tip two: write the owner beside each step','Start with the steps you repeat every week.'),{...base,id:'t3',layout:'closing',heading:'Try both this week',body:'Then tell us how it went.'}]),tips=pages(alike.texts);
  expect(()=>returned(alike.slides,alike.texts,[tips[1]!,tips[0]!,tips[2]!])).toThrow(/slide order changed in Canva: page 1 carries the text of slide 2\./);
  // Two pages rewritten from start to finish are edits, not a swap, though each now shares a word or two with the other slide.
  const rewritten=pages(short.texts);find(rewritten[1]!,'Thanks for reading').lines=['See you next week'];find(rewritten[2]!,'Follow for more').lines=['Reading list below'];
  expect(returned(short.slides,short.texts,rewritten).changes.map(change=>change.to)).toEqual(['See you next week','Reading list below']);
 });
 it('refuses a stray box that only repeats words of the field it sits beside',async()=>{
  const {slides,texts}=await sent(),stray=(dy:number,dx=0)=>{const boxes=pages(texts,'flow'),body=find(boxes[4]!,'first paragraph');body.lines=body.lines.map(line=>line.replace('careful look','close look'));boxes[4]!.push({lines:['worth a look this week'],x:body.x!+dx,y:body.y!+dy,width:380,height:48});return boxes;};
  const below=stray(texts[4]!.find(text=>text.role==='body')!.height+4);
  expect(()=>returned(slides,texts,below)).toThrow(/Slide 5: the text box “worth a look this week” in Canva was added beside this slide's body text/);
  // Above the field, inside it, and on the same row.
  for(const [dy,dx] of [[-40,0],[30,0],[0,500]] as const)expect(()=>returned(slides,texts,stray(dy,dx)),`${dy},${dx}`).toThrow(/Slide 5: the text box “worth a look this week”/);
  // A field Canva holds as one box per line, with a word changed in one line, is still one field.
  const split=pages(texts).map((page,i)=>page.flatMap((box,n)=>{const unit=texts[i]![n]!,height=unit.height/unit.lines.length;return box.lines.map((line,row)=>({lines:[line.replace('careful look','close look')],x:unit.x,y:unit.y+row*height,width:unit.width,height}));}));
  expect(returned(slides,texts,split).changes).toEqual([expect.objectContaining({slide:5,field:'body',to:slides[4]!.body.replace('careful look','close look')})]);
 });
 it('does not save the invisible characters a design tool adds, and keeps the joiners that are spelling',async()=>{
  const {slides,texts}=await sent(),boxes=pages(texts);
  find(boxes[5]!,'Write its steps').lines=['Write its steps down\u200b this\u2060 week\ufeff, \u0915\u094d\u200d\u0937 and \u200call.'];
  expect(returned(slides,texts,boxes).changes).toEqual([expect.objectContaining({slide:6,field:'body',to:'Write its steps down this week, \u0915\u094d\u200d\u0937 and \u200call.'})]);
 });
});

describe('a fault in the reader itself',()=>{
 afterEach(()=>vi.restoreAllMocks());
 it('is a refusal of the file and is logged by kind and message only',()=>{
  const warn=vi.spyOn(logger,'warn').mockImplementation(()=>{});
  // Not a buffer at all: the reader's own code fails, which no check foresees.
  expect(()=>readPptx({length:64} as unknown as Buffer)).toThrow(/could not be read \(it is damaged\)\. Nothing was changed\.$/);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]![0]).toMatchObject({reader:'pptx',error:{name:'TypeError'}});
  // A refusal the reader makes on purpose is not a fault and is not logged.
  expect(()=>readPptx(Buffer.from('this is not a zip file, only some text'))).toThrow(/not a PowerPoint file/);
  expect(warn).toHaveBeenCalledTimes(1);
 });
});
