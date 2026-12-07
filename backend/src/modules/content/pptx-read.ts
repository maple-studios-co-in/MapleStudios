import {inflateRawSync,crc32} from 'node:zlib';
import {AppError} from '../../lib/AppError.js';
import {logger} from '../../lib/logger.js';

/**
 * Reads the text boxes of a PowerPoint file: slide order, each box's text and where it sits.
 * The file comes from outside Maple and is treated as hostile: every size, count and depth is
 * capped, nothing is written to disk, entity definitions are refused, only the parts named by the
 * package's own relationships are opened, and a relationship may not point outside the archive.
 * A PPTX is a zip of XML, so this uses Node's zlib and a small parser of its own; no dependency.
 */
// `bytes`: the deck file Maple sends is at most 15 MB; the fonts Canva embeds add under 1 MB. 24 MB leaves room without letting one request hold much memory.
export const PPTX_LIMITS={bytes:24*1024*1024,entries:4000,name:512,partBytes:4*1024*1024,totalBytes:24*1024*1024,slides:40,nodes:200_000,depth:64,attributes:64,value:8192,slideChars:20_000,paragraphs:2000,boxes:400,groups:16};
/** A text box: its lines in order (a paragraph or a line break starts a new line) and, when the file gives one, its place as fractions of the slide. */
export type PptxBox={lines:string[];x?:number;y?:number;width?:number;height?:number};
export type PptxDeck={slides:{boxes:PptxBox[]}[]};
const refuse=(why:string)=>AppError.conflict(`The PowerPoint file from Canva could not be read (${why}). Nothing was changed.`);

// --- Zip ---------------------------------------------------------------------------------------
type Entry={method:number;flags:number;crc:number;compressed:number;size:number;offset:number};
const unsafeName=(name:string)=>!name||name.includes('\0')||name.includes('\\')||name.startsWith('/')||/^[A-Za-z]:/.test(name)||name.split('/').includes('..');
function directory(file:Buffer){
 if(file.length>PPTX_LIMITS.bytes)throw refuse('it is larger than Maple reads');
 if(file.length<22||file.readUInt32LE(0)!==0x04034b50)throw refuse('it is not a PowerPoint file');
 let end=-1;
 for(let at=file.length-22,floor=Math.max(0,file.length-22-65535);at>=floor;at--)if(file.readUInt32LE(at)===0x06054b50){end=at;break;}
 if(end<0)throw refuse('its file list is missing');
 const count=file.readUInt16LE(end+10),size=file.readUInt32LE(end+12),start=file.readUInt32LE(end+16);
 // Multi-part and 64-bit archives are not what a ten-slide deck needs; they are refused rather than half-read.
 if(file.readUInt16LE(end+4)||file.readUInt16LE(end+6)||file.readUInt16LE(end+8)!==count||count===0xffff||size===0xffffffff||start===0xffffffff)throw refuse('it uses an archive format Maple does not read');
 if(count>PPTX_LIMITS.entries)throw refuse('it holds too many files');
 if(start+size>end)throw refuse('its file list is damaged');
 const entries=new Map<string,Entry>();let at=start;
 for(let n=0;n<count;n++){
  if(at+46>end||file.readUInt32LE(at)!==0x02014b50)throw refuse('its file list is damaged');
  const nameLength=file.readUInt16LE(at+28),next=at+46+nameLength+file.readUInt16LE(at+30)+file.readUInt16LE(at+32);
  if(nameLength>PPTX_LIMITS.name||next>end)throw refuse('its file list is damaged');
  const name=file.toString('utf8',at+46,at+46+nameLength),entry={flags:file.readUInt16LE(at+8),method:file.readUInt16LE(at+10),crc:file.readUInt32LE(at+16),compressed:file.readUInt32LE(at+20),size:file.readUInt32LE(at+24),offset:file.readUInt32LE(at+42)};
  if(unsafeName(name))throw refuse('it names a file outside the archive');
  if(entries.has(name))throw refuse('it lists the same file twice');
  if(entry.compressed===0xffffffff||entry.size===0xffffffff||entry.offset===0xffffffff)throw refuse('it uses an archive format Maple does not read');
  entries.set(name,entry);at=next;
 }
 return entries;
}
function opener(file:Buffer){
 const entries=directory(file);let used=0;
 return (name:string)=>{
  const entry=entries.get(name);
  if(!entry)throw refuse('a part it refers to is missing');
  if(entry.flags&1)throw refuse('it is encrypted');
  if(entry.method!==0&&entry.method!==8)throw refuse('it uses a compression Maple does not read');
  if(entry.size>PPTX_LIMITS.partBytes||(used+=entry.size)>PPTX_LIMITS.totalBytes)throw refuse('its slides are too large');
  const head=entry.offset;
  if(head+30>file.length||file.readUInt32LE(head)!==0x04034b50)throw refuse('it is damaged');
  const start=head+30+file.readUInt16LE(head+26)+file.readUInt16LE(head+28),raw=file.subarray(start,start+entry.compressed);
  if(start+entry.compressed>file.length)throw refuse('it is damaged');
  let data:Buffer;
  // The output cap is the size the file itself declares, so a part that expands past it is refused, not expanded.
  try{data=entry.method===0?raw:inflateRawSync(raw,{maxOutputLength:Math.max(entry.size,1)});}catch{throw refuse('a part expands beyond its stated size or is damaged');}
  if(data.length!==entry.size||crc32(data)!==entry.crc)throw refuse('a part does not match its checksum');
  return data;
 };
}

// --- XML ---------------------------------------------------------------------------------------
/** An element with its prefix removed from the name. Attribute names are kept as written. */
export type XmlNode={name:string;attrs:Record<string,string>;children:XmlNode[];text:string};
const entities:Record<string,string>={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};
function decode(value:string){
 if(!value.includes('&'))return value;
 return value.replace(/&([^;&<]{0,12});?/g,(whole,body:string)=>{
  if(!whole.endsWith(';'))throw refuse('its markup is not valid');
  if(Object.hasOwn(entities,body))return entities[body]!;
  const match=/^#(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}))$/.exec(body);
  // Only the five built-in entities and character numbers exist: definitions are refused with the DOCTYPE.
  if(!match)throw refuse('it uses an entity Maple does not accept');
  const code=match[1]?parseInt(match[1],16):Number(match[2]);
  if(code>0x10ffff||(code>=0xd800&&code<=0xdfff))throw refuse('its markup is not valid');
  return String.fromCodePoint(code);
 });
}
export function parseXml(bytes:Buffer):XmlNode{
 if(bytes.length>=2&&((bytes[0]===0xff&&bytes[1]===0xfe)||(bytes[0]===0xfe&&bytes[1]===0xff)))throw refuse('its text encoding is not UTF-8');
 const text=bytes.toString('utf8'),root:XmlNode={name:'',attrs:{},children:[],text:''},stack=[root];let at=0,nodes=0;
 const bad=()=>refuse('its markup is not valid');
 while(at<text.length){
  const open=text.indexOf('<',at),top=stack.at(-1)!;
  if(open<0){if(text.slice(at).trim())throw bad();break;}
  if(open>at)top.text+=decode(text.slice(at,open));
  if(text.startsWith('<!--',open)){const close=text.indexOf('-->',open+4);if(close<0)throw bad();at=close+3;continue;}
  if(text.startsWith('<![CDATA[',open)){const close=text.indexOf(']]>',open+9);if(close<0)throw bad();top.text+=text.slice(open+9,close);at=close+3;continue;}
  if(text.startsWith('<?',open)){const close=text.indexOf('?>',open+2);if(close<0)throw bad();at=close+2;continue;}
  if(text.startsWith('<!',open))throw refuse('it declares a document type, which Maple does not accept');
  if(text[open+1]==='/'){
   const close=text.indexOf('>',open);if(close<0||stack.length<2)throw bad();
   const name=text.slice(open+2,close).trim();if(name.slice(name.indexOf(':')+1)!==top.name)throw bad();
   stack.pop();at=close+1;continue;
  }
  let cursor=open+1;
  const space=()=>{while(cursor<text.length&&/\s/.test(text[cursor]!))cursor++;};
  const word=()=>{const from=cursor;while(cursor<text.length&&!/[\s=/>]/.test(text[cursor]!))cursor++;if(cursor===from||cursor-from>256)throw bad();return text.slice(from,cursor);};
  const qualified=word(),node:XmlNode={name:qualified.slice(qualified.indexOf(':')+1),attrs:{},children:[],text:''};let closed=false,count=0;
  for(;;){
   space();
   if(cursor>=text.length)throw bad();
   if(text[cursor]==='>'){cursor++;break;}
   if(text[cursor]==='/'){if(text[cursor+1]!=='>')throw bad();cursor+=2;closed=true;break;}
   const key=word();space();
   if(text[cursor]!=='=')throw bad();
   cursor++;space();
   const quote=text[cursor];if(quote!=='"'&&quote!=="'")throw bad();
   const finish=text.indexOf(quote,cursor+1);
   if(finish<0||finish-cursor>PPTX_LIMITS.value||++count>PPTX_LIMITS.attributes)throw bad();
   node.attrs[key]=decode(text.slice(cursor+1,finish));cursor=finish+1;
  }
  if(++nodes>PPTX_LIMITS.nodes||stack.length>PPTX_LIMITS.depth)throw refuse('its markup is too large or too deeply nested');
  top.children.push(node);if(!closed)stack.push(node);at=cursor;
 }
 if(stack.length!==1||root.children.length!==1)throw bad();
 return root.children[0]!;
}
const child=(node:XmlNode|undefined,name:string)=>node?.children.find(c=>c.name===name);
const all=(node:XmlNode|undefined,name:string)=>node?.children.filter(c=>c.name===name)??[];

// --- Package -----------------------------------------------------------------------------------
/** A relationship target as a path inside the archive. A target outside the package, or one that climbs out of it, is refused. */
function resolve(from:string,target:string,mode?:string){
 if(mode==='External'||/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)||target.includes('\\')||target.includes('\0'))throw refuse('it refers to a file outside the archive');
 const parts=target.startsWith('/')?[]:from.split('/').slice(0,-1);
 for(const part of target.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)throw refuse('it refers to a file outside the archive');parts.pop();}else parts.push(part);}
 return parts.join('/');
}
const relsOf=(part:string)=>{const cut=part.lastIndexOf('/');return `${part.slice(0,cut+1)}_rels/${part.slice(cut+1)}.rels`;};
function relationships(open:(name:string)=>Buffer,part:string){
 const out=new Map<string,{type:string;path:()=>string}>();
 for(const rel of all(parseXml(open(relsOf(part))),'Relationship')){const id=rel.attrs.Id,target=rel.attrs.Target;if(id&&target!==undefined)out.set(id,{type:rel.attrs.Type??'',path:()=>resolve(part,target,rel.attrs.TargetMode)});}
 return out;
}

// --- Slides ------------------------------------------------------------------------------------
type Frame={x:number;y:number;sx:number;sy:number};
const number=(value:string|undefined)=>{const n=Number(value);return value!==undefined&&/^-?\d{1,15}$/.test(value)&&Number.isFinite(n)?n:undefined;};
function extent(xfrm:XmlNode|undefined,frame:Frame){
 const off=child(xfrm,'off'),ext=child(xfrm,'ext'),x=number(off?.attrs.x),y=number(off?.attrs.y),cx=number(ext?.attrs.cx),cy=number(ext?.attrs.cy);
 if(x===undefined||y===undefined||cx===undefined||cy===undefined||cx<0||cy<0)return undefined;
 return {x:frame.x+x*frame.sx,y:frame.y+y*frame.sy,width:cx*frame.sx,height:cy*frame.sy};
}
// PowerPoint writes a few control characters as _xHHHH_; a vertical tab is a line break inside a paragraph.
const escaped=(value:string)=>value.replace(/_x([0-9A-Fa-f]{4})_/g,(_,hex:string)=>{const code=parseInt(hex,16);return code===0x0b||code===0x0a||code===0x0d?'\n':code<32?'':String.fromCharCode(code);});
function paragraphLines(paragraph:XmlNode){
 let line='';const lines:string[]=[];
 const add=(value:string)=>{const parts=escaped(value).replace(/\r\n?|[\v\u2028\u2029]/g,'\n').split('\n');line+=parts[0];for(const part of parts.slice(1)){lines.push(line);line=part;}};
 for(const run of paragraph.children){
  if(run.name==='r'||run.name==='fld')add(all(run,'t').map(t=>t.text).join(''));
  else if(run.name==='br'){lines.push(line);line='';}
  else if(run.name==='tab')line+=' ';
 }
 lines.push(line);return lines;
}
function textLines(body:XmlNode|undefined){
 const paragraphs=all(body,'p');
 if(paragraphs.length>PPTX_LIMITS.paragraphs)throw refuse('a slide holds more text than Maple reads');
 const lines=paragraphs.flatMap(paragraphLines).map(line=>line.replace(/\p{Cc}/gu,char=>char==='\t'?' ':''));
 let from=0,to=lines.length;
 while(from<to&&!lines[from]!.trim())from++;
 while(to>from&&!lines[to-1]!.trim())to--;
 return lines.slice(from,to);
}
function slideBoxes(root:XmlNode,width:number,height:number){
 const boxes:PptxBox[]=[];let chars=0;
 const push=(lines:string[],place:ReturnType<typeof extent>)=>{
  if(!lines.length)return;
  chars+=lines.reduce((sum,line)=>sum+line.length,0);
  if(chars>PPTX_LIMITS.slideChars||boxes.length>=PPTX_LIMITS.boxes)throw refuse('a slide holds more text than Maple reads');
  boxes.push({lines,...(place?{x:place.x/width,y:place.y/height,width:place.width/width,height:place.height/height}:{})});
 };
 const walk=(tree:XmlNode,frame:Frame,depth:number)=>{
  for(const node of tree.children){
   if(node.name==='sp')push(textLines(child(node,'txBody')),extent(child(child(node,'spPr'),'xfrm'),frame));
   else if(node.name==='graphicFrame'){
    // A table: every cell's text, as one box at the table's place.
    const cells:string[]=[],collect=(at:XmlNode,level:number)=>{if(level>24)return;for(const inner of at.children){if(inner.name==='txBody'){for(const line of textLines(inner))cells.push(line);if(cells.length>PPTX_LIMITS.paragraphs)throw refuse('a slide holds more text than Maple reads');}else collect(inner,level+1);}};
    collect(node,0);push(cells,extent(child(node,'xfrm'),frame));
   }else if(node.name==='grpSp'){
    if(depth>=PPTX_LIMITS.groups)throw refuse('its shapes are nested too deeply');
    // A group maps its children's own coordinate space onto the place the group occupies.
    const xfrm=child(child(node,'grpSpPr'),'xfrm'),outer=extent(xfrm,frame),inner=child(xfrm,'chOff'),size=child(xfrm,'chExt'),cx=number(inner?.attrs.x),cy=number(inner?.attrs.y),cw=number(size?.attrs.cx),ch=number(size?.attrs.cy);
    const scaleX=outer&&cw?outer.width/cw:frame.sx,scaleY=outer&&ch?outer.height/ch:frame.sy;
    walk(node,outer&&cx!==undefined&&cy!==undefined?{x:outer.x-cx*scaleX,y:outer.y-cy*scaleY,sx:scaleX,sy:scaleY}:frame,depth+1);
   }else if(node.name==='AlternateContent'){const pick=child(node,'Choice')??child(node,'Fallback');if(pick)walk(pick,frame,depth);}
  }
 };
 const tree=child(child(root,'cSld'),'spTree');
 if(!tree)throw refuse('a slide has no content');
 walk(tree,{x:0,y:0,sx:1,sy:1},0);
 return boxes;
}

export function readPptx(file:Buffer):PptxDeck{
 // Anything this reader did not foresee is still a refusal of the file, never an error of the server.
 // It is logged, by kind and message only (no file content, no address), so a fault in the reader itself is visible.
 try{return read(file);}catch(error){
  if(error instanceof AppError)throw error;
  logger.warn({reader:'pptx',error:error instanceof Error?{name:error.name,message:error.message.slice(0,200)}:{name:typeof error}},'The PowerPoint reader failed in a way it did not foresee; the file was refused.');
  throw refuse('it is damaged');
 }
}
function read(file:Buffer):PptxDeck{
 const open=opener(file);
 const main=[...relationships(open,'').values()].find(rel=>rel.type.endsWith('/officeDocument'));
 if(!main)throw refuse('it is not a presentation');
 const part=main.path(),presentation=parseXml(open(part)),size=child(presentation,'sldSz'),width=number(size?.attrs.cx),height=number(size?.attrs.cy);
 if(!width||!height||width<0||height<0)throw refuse('it does not state its slide size');
 const ids=all(child(presentation,'sldIdLst'),'sldId').map(node=>Object.entries(node.attrs).find(([key])=>key.endsWith(':id'))?.[1]);
 if(!ids.length)throw refuse('it has no slides');
 if(ids.length>PPTX_LIMITS.slides)throw refuse('it has too many slides');
 const rels=relationships(open,part);
 return {slides:ids.map(id=>{const rel=id?rels.get(id):undefined;if(!rel||!rel.type.endsWith('/slide'))throw refuse('its slide list is damaged');return {boxes:slideBoxes(parseXml(open(rel.path())),width,height)};})};
}
