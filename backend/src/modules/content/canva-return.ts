import {AppError} from '../../lib/AppError.js';
import {checkCarouselFit,listItems,compareColumns,slideFooter} from '../../../../shared/carousel-layout.mjs';
import {slideSchema,type Slide} from './studio.js';
import type {DeckText} from './carousel-deck-pdf.js';
import type {PptxDeck,PptxBox} from './pptx-read.js';

/**
 * Maps the text boxes of a design that Canva built from Maple's deck file back to slide fields.
 * Canva keeps no layer names, so a box is matched by the text Maple sent (first), then by where
 * that text was drawn, then by how much of it the box still carries. A box that cannot be matched
 * to exactly one field refuses the whole return, naming the slide: nothing is guessed.
 * Only text comes back. Images, colours, fonts, moved or resized boxes and anything added in
 * Canva stay there.
 */
export type ReturnField='heading'|'body'|'footer'|'spec'|'button';
export type ReturnChange={slide:number;slideId:string;field:ReturnField;from:string;to:string};
export type CanvaReturn={slides:Slide[];changes:ReturnChange[];notes:string[]};
const WIDTH=1080,HEIGHT=1350,MARGIN=24;
const refuse=(message:string)=>AppError.conflict(message+' Nothing was changed.');
// Comparison ignores what a design tool changes on its own: invisible characters, composed or decomposed accents, non-breaking
// spaces and where lines wrap. The text that is saved is not normalised that way: apart from runs of spaces becoming one space
// and the three characters named below, it keeps every character Canva returned, because a joiner that is invisible in one script is part of the spelling in another.
// Three characters are never spelling and are what a design tool leaves behind: zero-width space, word joiner and byte-order mark. They are not saved.
// Joiners and direction marks are kept.
const spaces=(value:string)=>value.replace(/[\u200b\u2060\ufeff]/g,'').replace(/[^\S\n]+/gu,' ');
const plain=(value:string)=>value.normalize('NFC').replace(/\p{Cf}/gu,'');
const key=(value:string)=>plain(value).replace(/\s+/g,'');
const words=(value:string)=>plain(value).split(/\s+/).filter(Boolean);
const excerpt=(value:string)=>{const flat=words(value).join(' ');return flat.length>48?flat.slice(0,45)+'…':flat;};
const fieldName=(unit:Pick<DeckText,'role'>)=>({heading:'heading',body:'body text',spec:'spec line',button:'button label',footer:'footer',chrome:'brand row'})[unit.role];

type Box={lines:string[];key:string;placed:boolean;x:number;y:number;width:number;height:number};
type Unit=DeckText&{key:string;exact:boolean;boxes:Box[]};
const centre=(r:{x:number;y:number;width:number;height:number})=>[r.x+r.width/2,r.y+r.height/2] as const;
const overlap=(box:Box,unit:Unit)=>{
 const w=Math.min(box.x+box.width,unit.x+unit.width+MARGIN)-Math.max(box.x,unit.x-MARGIN),h=Math.min(box.y+box.height,unit.y+unit.height+MARGIN)-Math.max(box.y,unit.y-MARGIN);
 return w>0&&h>0?w*h:0;
};
/** Longest common run of words, as pairs of positions. Sizes are bounded by the slide limits. */
function align(a:string[],b:string[]){
 const rows=a.length+1,cols=b.length+1,table=new Uint16Array(rows*cols);
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)table[i*cols+j]=a[i]===b[j]?table[(i+1)*cols+j+1]!+1:Math.max(table[(i+1)*cols+j]!,table[i*cols+j+1]!);
 const pairs:[number,number][]=[];
 for(let i=0,j=0;i<a.length&&j<b.length;){if(a[i]===b[j]){pairs.push([i,j]);i++;j++;}else if(table[(i+1)*cols+j]!>=table[i*cols+j+1]!)i++;else j++;}
 return pairs;
}
/** How much of a box's text is text of the unit, in order: 1 when every word of the box is there. One word alone identifies nothing unless `single` allows it. */
function carried(box:Box,unit:Unit,single=false){
 const mine=words(box.lines.join(' ')),theirs=words(unit.lines.join(' '));
 if(mine.length<(single?1:2)||mine.length>theirs.length*4+40)return 0;
 return align(mine,theirs).length/mine.length;
}

/** The boxes of one field in reading order: rows from the top, and within a row from the left. */
function readingRows(boxes:Box[]){
 const sorted=[...boxes].sort((a,b)=>Number(b.placed)-Number(a.placed)||centre(a)[1]-centre(b)[1]),rows:Box[][]=[];
 for(const box of sorted){
  const row=rows.at(-1),first=row?.[0];
  if(row&&first&&box.placed&&first.placed&&Math.abs(centre(box)[1]-centre(first)[1])<Math.min(box.height,first.height)/2)row.push(box);else rows.push([box]);
 }
 return rows.map(row=>row.sort((a,b)=>a.x-b.x));
}
/** The same boxes as lines: boxes side by side on one row are one line. */
const readingLines=(boxes:Box[])=>readingRows(boxes).flatMap(row=>row.length===1?row[0]!.lines:[row.map(box=>box.lines.join(' ')).join(' ')]);
/**
 * The text of an edited field. Words that were not touched keep their original spelling, case and
 * line breaks; a design tool's own wrapping is never stored as a line break; a break the person
 * typed between untouched words, or inside the words they rewrote, is kept.
 */
function rebuilt(unit:Unit,original:string,lines:string[]){
 // Words exactly as written, and the same words as they are compared. A token of invisible characters only is not a word.
 const split=(value:string)=>{const out:string[]=[],gaps:number[]=[];for(const part of spaces(value).split(/(\s+)/)){if(!part)continue;if(/^\s+$/.test(part)){if(out.length)gaps[out.length-1]=Math.min(2,part.split('\n').length-1);}else if(plain(part)){out.push(part);gaps.push(0);}}return {words:out,gaps,compared:out.map(plain)};};
 const sent=split(unit.source),typed=split(original),back=split(lines.join('\n'));
 // Where Maple's own drawing wrapped the text: a break there, when it comes back, is a wrap and not a paragraph.
 const wraps=new Set<number>();let drawn=0;
 for(const line of unit.lines){drawn+=words(line).length;wraps.add(drawn-1);}
 if(drawn!==sent.words.length)wraps.clear();
 const match=new Array<number>(back.words.length).fill(-1);
 for(const [i,j] of align(back.compared,sent.compared))match[i]=j;
 const adjacent=(i:number)=>match[i]!>=0&&match[i+1]===match[i]!+1;
 const flattened=!back.gaps.some(gap=>gap>0);
 // If every place Maple wrapped the text came back as a break, the design tool kept Maple's lines as fixed lines; a break is then no evidence of a new paragraph.
 const wrapped=back.gaps.map((gap,i)=>adjacent(i)&&!sent.gaps[match[i]!]&&wraps.has(match[i]!)?gap>0:undefined).filter(value=>value!==undefined),hardLines=wrapped.length>0&&wrapped.every(Boolean);
 const keptBreak=back.gaps.some((gap,i)=>gap>0&&adjacent(i)&&sent.gaps[match[i]!]!>0);
 let out='';
 back.words.forEach((word,i)=>{
  const at=match[i]!;
  out+=at>=0&&typed.words.length===sent.words.length?typed.words[at]!:word;
  if(i===back.words.length-1)return;
  const gap=back.gaps[i]!;
  if(adjacent(i)){const was=sent.gaps[at]!;out+=was>0?(gap>0||flattened||!keptBreak?'\n'.repeat(was):' '):gap>0&&!(hardLines&&wraps.has(at))?'\n':' ';}
  else out+=gap>0&&!hardLines?'\n'.repeat(gap):' ';
 });
 return out;
}

function mapSlide(n:number,slide:Slide,texts:DeckText[],raw:PptxBox[]){
 const boxes:Box[]=raw.map(box=>{const placed=box.x!==undefined&&box.y!==undefined&&box.width!==undefined&&box.height!==undefined;return {lines:box.lines.map(spaces),key:key(box.lines.join('')),placed,x:(box.x??0)*WIDTH,y:(box.y??0)*HEIGHT,width:(box.width??0)*WIDTH,height:(box.height??0)*HEIGHT};}).filter(box=>box.key);
 const units:Unit[]=texts.map(text=>({...text,key:key(text.lines.join('')),exact:false,boxes:[]})).filter(unit=>unit.key);
 const left=new Set(boxes);
 // 1. A box that still says exactly what one field said is that field, wherever it was moved to.
 for(const box of boxes){
  const same=units.filter(unit=>!unit.exact&&unit.key===box.key);if(!same.length)continue;
  // The same words in two places, fewer boxes still saying them, and no places to go by: which one was edited cannot be known.
  if(!box.placed&&units.filter(unit=>unit.key===box.key).length>boxes.filter(other=>other.key===box.key).length)throw refuse(`Slide ${n}: “${excerpt(box.lines.join(' '))}” stands in more than one place on this slide and the file does not say where its text boxes are, so Maple cannot tell which one was edited. Edit this slide's text in Maple instead.`);
  const [bx,by]=centre(box),near=box.placed?same.reduce((best,unit)=>{const [ux,uy]=centre(unit),[cx,cy]=centre(best);return Math.hypot(ux-bx,uy-by)<Math.hypot(cx-bx,cy-by)?unit:best;}):same[0]!;
  near.exact=true;left.delete(box);
 }
 // 2. A box that says exactly what several neighbouring fields said, joined: Canva merged them and none was edited.
 for(const box of [...left]){
  const open=units.filter(unit=>!unit.exact);
  search:for(const order of [open,[...open].sort((a,b)=>a.y-b.y||a.x-b.x)])for(let from=0;from<order.length;from++){
   let joined='';
   for(let to=from;to<order.length;to++){joined+=order[to]!.key;if(!box.key.startsWith(joined))break;if(joined===box.key&&to>from){for(const unit of order.slice(from,to+1))unit.exact=true;left.delete(box);break search;}}
  }
 }
 // 3. An edited box belongs to the one field whose place it sits on, or failing that the one field whose words it still carries.
 for(const box of left){
  const open=units.filter(unit=>!unit.exact),placed=box.placed?open.map(unit=>({unit,area:overlap(box,unit)})).filter(hit=>hit.area>0).sort((a,b)=>b.area-a.area):[],alike=open.filter(unit=>carried(box,unit)>=0.6);
  let unit:Unit|undefined;
  if(placed.length===1)unit=placed[0]!.unit;
  else if(placed.length>1){
   const both=placed.filter(hit=>alike.includes(hit.unit));
   unit=both.length===1?both[0]!.unit:!both.length&&placed[0]!.area>=0.8*placed.reduce((sum,hit)=>sum+hit.area,0)?placed[0]!.unit:undefined;
   if(!unit)throw refuse(`Slide ${n}: the text box “${excerpt(box.lines.join(' '))}” in Canva sits over more than one piece of this slide's text, so Maple cannot tell which one it replaces. Keep each piece of text in its own box and in its original place.`);
  }else if(alike.length===1)unit=alike[0];
  if(!unit)throw refuse(`Slide ${n}: the text box “${excerpt(box.lines.join(' '))}” in Canva is not where any of this slide's text was sent and does not match any of it. New text boxes, and boxes that were both moved and rewritten, cannot be brought back.`);
  unit.boxes.push(box);
 }
 // A field may be several boxes only where Canva split it. Read in order, the pieces then say the field's text once, so each
 // word of the field can be claimed by one box only: every box must find 60 per cent of its own words that way. A box that
 // carries none of the field's words, or only repeats words another box already holds, is a new text box.
 for(const unit of units){
  if(unit.boxes.length<2)continue;
  const ordered=readingRows(unit.boxes).flat(),said:string[]=[],owner:number[]=[],held=ordered.map(()=>0);
  ordered.forEach((box,i)=>{for(const word of words(box.lines.join(' '))){said.push(word);owner.push(i);}});
  for(const [at] of align(said,words(unit.lines.join(' '))))held[owner[at]!]!++;
  const stray=ordered.find((_,i)=>held[i]!<0.6*owner.filter(of=>of===i).length);
  if(stray)throw refuse(`Slide ${n}: the text box “${excerpt(stray.lines.join(' '))}” in Canva was added beside this slide's ${fieldName(unit)} and does not match any of this slide's text. New text boxes, and boxes that were both moved and rewritten, cannot be brought back.`);
 }
 // 4. What each field now says.
 const edits:{unit:Unit;lines:string[]}[]=[];let chrome=false;
 for(const unit of units){
  if(unit.exact)continue;
  if(!unit.boxes.length){
   if(unit.role==='chrome')continue;
   // An edited box lying across this field's place too: two pieces of text were merged into it.
   const across=[...left].find(box=>box.placed&&overlap(box,unit)>0);
   if(across)throw refuse(`Slide ${n}: the text box “${excerpt(across.lines.join(' '))}” in Canva sits over more than one piece of this slide's text, so Maple cannot tell which one it replaces. Keep each piece of text in its own box and in its original place.`);
   throw refuse(`Slide ${n}: the ${fieldName(unit)} that was sent to Canva (“${excerpt(unit.source)}”) is not in the design any more. Text removed in Canva cannot be brought back; remove it in Maple instead.`);
  }
  const lines=readingLines(unit.boxes);
  if(key(lines.join(''))===unit.key)continue;
  if(unit.role==='chrome')chrome=true;else edits.push({unit,lines});
 }
 return {edits,chrome};
}

const oneLine=(value:string)=>value.replace(/\s*\n\s*/g,' ').replace(/ {2,}/g,' ').trim();
const marker=/^\s*(?:\d{1,2}[.)]|[-–•*])\s+/;
/** The slide with its edited fields written back. A body is rebuilt the way its layout reads it: plain text, one list item per line, or two labelled columns. */
function applyEdits(n:number,slide:Slide,edits:{unit:Unit;lines:string[]}[]){
 const next:Slide={...slide};
 const body=edits.filter(edit=>edit.unit.role==='body');
 for(const {unit,lines} of edits){
  if(unit.role==='heading'){const text=rebuilt(unit,slide.heading,lines);next.heading=slide.heading.includes('\n')?text.trim():oneLine(text);}
  else if(unit.role==='footer')next.footer=oneLine(rebuilt(unit,slideFooter(slide),lines));
  else if(unit.role==='spec')next.spec=oneLine(rebuilt(unit,slide.spec??'',lines));
  else if(unit.role==='button')next.button=oneLine(rebuilt(unit,slide.button??'',lines));
 }
 if(body.length){
  // A list or comparison is drawn in parts; every other body, and one the deck file had to draw as plain text, is one piece.
  const plain=(slide.layout!=='list'&&slide.layout!=='compare')||(body.length===1&&body[0]!.unit.part===0&&key(body[0]!.unit.source)===key(slide.body));
  if(plain)next.body=rebuilt(body[0]!.unit,slide.body,body[0]!.lines).trim();
  else if(slide.layout==='list'){
   // One item per line: the edited item replaces its own line and keeps the marker the writer typed.
   const rows=slide.body.split('\n'),at=rows.flatMap((row,i)=>row.trim().replace(/^(?:\d{1,2}[.)]|[-–•*])\s+/,'')?[i]:[]),items=listItems(slide.body);
   for(const {unit,lines} of body){const row=at[unit.part],text=oneLine(rebuilt(unit,unit.source,lines));if(row===undefined)throw refuse(`Slide ${n}: a list item from Canva does not match the list that was sent.`);rows[row]=(marker.exec(rows[row]!)?.[0]??'')+text;items[unit.part]=text;}
   next.body=rows.join('\n');
   if(JSON.stringify(listItems(next.body))!==JSON.stringify(items))throw refuse(`Slide ${n}: a list item from Canva cannot be stored as one line of the list (“${excerpt(body[0]!.lines.join(' '))}”). Edit this slide's list in Maple instead.`);
  }else if(slide.layout==='compare'){
   const columns=compareColumns(slide.body);
   for(const {unit,lines} of body){const column=columns[unit.part>>1];if(!column)throw refuse(`Slide ${n}: a comparison column from Canva does not match the two that were sent.`);const text=rebuilt(unit,unit.source,lines);if(unit.part%2)column.text=text.split('\n').map(row=>row.trim()).filter(Boolean).join('\n');else column.label=oneLine(text);}
   next.body=columns.map(column=>[column.label,column.text].filter(Boolean).join('\n')).join('\n\n');
   if(JSON.stringify(compareColumns(next.body))!==JSON.stringify(columns))throw refuse(`Slide ${n}: the comparison text from Canva cannot be stored as two labelled columns. Edit this slide's comparison in Maple instead.`);
  }else throw refuse(`Slide ${n}: its body text came back from Canva in pieces Maple cannot put together. Edit this slide's body in Maple instead.`);
 }
 return next;
}

const limits:Record<ReturnField,number>={heading:160,body:800,footer:60,spec:80,button:32};
const fields:ReturnField[]=['heading','body','footer','spec','button'];
/** How much of a sent slide's own text a page of the design carries: 1 when every word of it is on the page, 0 for a slide that draws no text of its own. */
function resemblance(page:PptxBox[],texts:DeckText[]){
 const have=new Map<string,number>();for(const word of page.flatMap(box=>words(box.lines.join(' '))))have.set(word,(have.get(word)??0)+1);
 const want=texts.filter(text=>text.role!=='chrome').flatMap(text=>words(text.lines.join(' ')));if(!want.length)return 0;
 let found=0;for(const word of want){const count=have.get(word)??0;if(count){found++;have.set(word,count-1);}}
 return found/want.length;
}

/**
 * Whether pages were moved, judged from the deck as a whole: each slide is given to one page, and the pages are in order
 * unless giving them out differently accounts for more of the text. A page can only stand for another slide if it carries
 * at least half of that slide's text, so a short slide whose few words also appear on an edited page, or a slide with no
 * text, never makes an edit look like a move: its own page still accounts for it. Returns the first moved page and the
 * slide it carries, or null. `scores[page][slide]` is how much of the slide's text the page carries.
 */
function movedPage(scores:number[][]):[page:number,slide:number]|null{
 const n=scores.length;
 if(n<2||n>16)return null;
 const best=new Float64Array(1<<n).fill(-1),chosen=new Int8Array(1<<n);best[0]=0;
 // Pages are placed in order, so the number of slides already given out says which page comes next.
 for(let given=0;given<(1<<n)-1;given++){
  if(best[given]!<0)continue;
  let page=0;for(let bits=given;bits;bits&=bits-1)page++;
  for(let slide=0;slide<n;slide++){
   if(given&(1<<slide)||(slide!==page&&scores[page]![slide]!<0.5))continue;
   const total=best[given]!+scores[page]![slide]!,next=given|(1<<slide);
   if(total>best[next]!){best[next]=total;chosen[next]=slide;}
  }
 }
 const inOrder=scores.reduce((sum,row,page)=>sum+row[page]!,0);
 if(best[(1<<n)-1]!<=inOrder+1e-9)return null;
 const slideOf=new Array<number>(n);
 for(let page=n-1,given=(1<<n)-1;page>=0;page--){slideOf[page]=chosen[given]!;given^=1<<slideOf[page]!;}
 const page=slideOf.findIndex((slide,at)=>slide!==at);
 return page<0?null:[page,slideOf[page]!];
}

/**
 * `slides` is the saved deck exactly as its text was sent, `texts` is where the deck file drew each piece of it,
 * and `deck` is what came back. Returns the slides with edited text applied, or throws a refusal that names the slide.
 */
export function mapCanvaReturn(slides:Slide[],texts:DeckText[][],deck:PptxDeck):CanvaReturn{
 const sent=slides.length,got=deck.slides.length,score=(page:number,slide:number)=>resemblance(deck.slides[page]!.boxes,texts[slide]??[]);
 if(got>sent){
  const added=Array.from({length:sent},(_,i)=>i).find(i=>score(i,i)<0.5&&score(i+1,i)>=0.8);
  throw refuse(`The Canva design has ${got} pages but the deck that was sent has ${sent} slides${added===undefined?'':`: page ${added+1} looks new`}. Pages added in Canva cannot be brought back; add the slide in Maple and send the deck again.`);
 }
 if(got<sent){
  const gone=Array.from({length:sent},(_,i)=>i).find(i=>i>=got||(score(i,i)<0.5&&i+1<sent&&score(i,i+1)>=0.8));
  throw refuse(`The Canva design has ${got} ${got===1?'page':'pages'} but the deck that was sent has ${sent} slides${gone===undefined?'':`: slide ${gone+1} looks removed`}. Pages removed in Canva cannot be brought back; remove the slide in Maple and send the deck again.`);
 }
 const moved=movedPage(Array.from({length:got},(_,page)=>slides.map((_,slide)=>score(page,slide))));
 if(moved)throw refuse(`The slide order changed in Canva: page ${moved[0]+1} carries the text of slide ${moved[1]+1}. Reordered slides cannot be brought back; reorder them in Maple and send the deck again.`);
 const changes:ReturnChange[]=[],notes:string[]=[];
 const result=slides.map((slide,i)=>{
  const n=i+1,{edits,chrome}=mapSlide(n,slide,texts[i]??[],deck.slides[i]!.boxes);
  if(chrome)notes.push(`Slide ${n}: changes to the brand row, numerals or page numbers stay in Canva.`);
  if(!edits.length)return slide;
  const next=applyEdits(n,slide,edits),before=changes.length;
  const shown=(value:Slide,field:ReturnField)=>field==='footer'?slideFooter(value):value[field]??'';
  for(const field of fields){const from=shown(slide,field),to=shown(next,field);if(from!==to)changes.push({slide:n,slideId:slide.id,field,from,to});}
  if(changes.length===before)return slide;
  for(const change of changes.slice(before))if(change.to.length>limits[change.field])throw refuse(`Slide ${n}: the ${change.field==='body'?'body text':change.field} from Canva has ${change.to.length} characters; Maple holds ${limits[change.field]}. Shorten it in Canva, then read the text again.`);
  const checked=slideSchema.safeParse({...next,locked:true});
  if(!checked.success)throw refuse(`Slide ${n}: the text from Canva cannot be saved (${checked.error.issues[0]?.message??'it is not valid'}).`);
  const fit=checkCarouselFit(checked.data);
  if(!fit.valid)throw refuse(`Slide ${n}: with the text from Canva, the slide no longer fits. ${fit.issues.join(' ')} Shorten it in Canva, then read the text again.`);
  if(fit.layout!==checked.data.layout&&checkCarouselFit(slide).layout===slide.layout)notes.push(`Slide ${n}: the text from Canva is longer than its layout holds, so Maple will draw this slide in the editorial layout.`);
  return checked.data;
 });
 return {slides:result,changes,notes};
}

/**
 * Text as the deck holds it now, at the places the deck file that Canva imported drew it. After text has been brought
 * back once, the deck's own layout may have moved (a longer heading pushes the body down), but the boxes in Canva are
 * still where the first file put them. A piece that the sent file did not draw keeps its present place.
 */
export function placedAsSent(now:DeckText[][],sent:DeckText[][]|null):DeckText[][]{
 if(!sent)return now;
 return now.map((page,i)=>page.map(text=>{const was=sent[i]?.find(other=>other.role===text.role&&other.part===text.part);return was?{...text,x:was.x,y:was.y,width:was.width,height:was.height}:text;}));
}
