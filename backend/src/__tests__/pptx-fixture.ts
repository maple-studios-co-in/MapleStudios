import {deflateRawSync,crc32} from 'node:zlib';
import type {DeckText} from '../modules/content/carousel-deck-pdf.js';

// Builds PowerPoint files for tests, by hand: a zip of the few XML parts a presentation needs.
// Nothing here comes from a real design; the text is whatever the test passes in.
export type FixtureBox={lines:string[];x?:number;y?:number;width?:number;height?:number;breaks?:'paragraphs'|'br'};
type Header={crc:number;size:number;compressed:number;flags:number;method:number;name:string;/** Keep the entry uncompressed. */stored?:boolean;/** Write sizes and checksum after the data instead of in the entry's own header, as streaming writers do. */descriptor?:boolean};
const EMU=9525,WIDTH=1080,HEIGHT=1350;
const xml=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const names='xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

/** A zip archive. `tweak` may falsify one entry's recorded header, and `total` the entry count, to build damaged files. */
export function zip(files:Record<string,string|Buffer>,tweak?:(header:Header)=>void,total?:number){
 const locals:Buffer[]=[],central:Buffer[]=[];let offset=0;
 for(const [name,content] of Object.entries(files)){
  const data=Buffer.from(content),packed=deflateRawSync(data),header:Header={crc:crc32(data),size:data.length,compressed:packed.length,flags:0,method:8,name};
  tweak?.(header);
  const body=header.stored?data:packed,trailer=Buffer.alloc(header.descriptor?16:0);
  if(header.stored){header.method=0;header.compressed=data.length;}
  if(header.descriptor){header.flags|=8;trailer.writeUInt32LE(0x08074b50,0);trailer.writeUInt32LE(header.crc,4);trailer.writeUInt32LE(header.compressed,8);trailer.writeUInt32LE(header.size,12);}
  const label=Buffer.from(header.name),local=Buffer.alloc(30),entry=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(header.flags,6);local.writeUInt16LE(header.method,8);local.writeUInt16LE(label.length,26);
  if(!header.descriptor){local.writeUInt32LE(header.crc,14);local.writeUInt32LE(header.compressed,18);local.writeUInt32LE(header.size,22);}
  entry.writeUInt32LE(0x02014b50,0);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(header.flags,8);entry.writeUInt16LE(header.method,10);entry.writeUInt32LE(header.crc,16);entry.writeUInt32LE(header.compressed,20);entry.writeUInt32LE(header.size,24);entry.writeUInt16LE(label.length,28);entry.writeUInt32LE(offset,42);
  locals.push(local,label,body,trailer);central.push(entry,label);offset+=30+label.length+body.length+trailer.length;
 }
 const directory=Buffer.concat(central),count=total??Object.keys(files).length,end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,directory,end]);
}
const paragraph=(line:string)=>`<a:p><a:r><a:rPr lang="en-GB"/><a:t>${xml(line)}</a:t></a:r></a:p>`;
export function shape(box:FixtureBox,id:number){
 const place=box.x===undefined?'':`<a:xfrm><a:off x="${Math.round(box.x*EMU)}" y="${Math.round((box.y??0)*EMU)}"/><a:ext cx="${Math.round((box.width??0)*EMU)}" cy="${Math.round((box.height??0)*EMU)}"/></a:xfrm>`;
 const body=box.breaks==='br'?`<a:p>${box.lines.map(line=>`<a:r><a:t>${xml(line)}</a:t></a:r>`).join('<a:br/>')}</a:p>`:box.lines.map(paragraph).join('');
 return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${place}</p:spPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`;
}
export const slideXml=(shapes:string)=>`${head}<p:sld ${names}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}<p:pic><p:nvPicPr><p:cNvPr id="900" name="Picture"/></p:nvPicPr></p:pic></p:spTree></p:cSld></p:sld>`;
/** The parts of a presentation with one slide per entry of `slides` (each either boxes or ready slide XML), in that order. */
export function pptxParts(slides:(FixtureBox[]|string)[]){
 const files:Record<string,string>={
  '[Content_Types].xml':`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
  '_rels/.rels':`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
  // Slide files are numbered in reverse so that reading them in file order would give the wrong slide order.
  'ppt/presentation.xml':`${head}<p:presentation ${names}><p:sldMasterIdLst/><p:sldIdLst>${slides.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${WIDTH*EMU}" cy="${HEIGHT*EMU}"/></p:presentation>`,
  'ppt/_rels/presentation.xml.rels':`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides.map((_,i)=>`<Relationship Id="rId${i+2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${slides.length-i}.xml"/>`).join('')}</Relationships>`,
 };
 slides.forEach((slide,i)=>{files[`ppt/slides/slide${slides.length-i}.xml`]=typeof slide==='string'?slide:slideXml(slide.map((box,n)=>shape(box,n+2)).join(''));});
 return files;
}
export const pptxFile=(slides:(FixtureBox[]|string)[])=>zip(pptxParts(slides));
/**
 * The boxes a design tool would hold for an untouched slide: one per piece of text, where Maple drew it.
 * "lines" keeps Maple's own line breaks as separate paragraphs; "flow" is one paragraph the tool wraps itself.
 */
export function boxesFrom(texts:DeckText[],mode:'lines'|'flow'='lines'):FixtureBox[]{
 return texts.map(text=>({lines:mode==='lines'?[...text.lines]:text.source.split('\n').length>1&&text.role!=='chrome'?flow(text):[text.lines.join(' ')],x:text.x,y:text.y,width:text.width,height:text.height}));
}
// Wrapped lines joined back into the paragraphs the writer typed.
function flow(text:DeckText){
 const paragraphs=text.source.split('\n').map(part=>part.trim()).filter(Boolean),joined=text.lines.join(' ').replace(/\s+/g,' ');
 return paragraphs.map(part=>part.replace(/\s+/g,' ')).join('').replace(/\s/g,'')===joined.replace(/\s/g,'')?paragraphs:[joined];
}

// --- Shaped like Canva's own export ------------------------------------------------------------
// The markup below copies the structure of a real PowerPoint export of a synthetic two-slide deck that
// Canva had imported from Maple's deck file (read on 7 December 2026): one text box per piece of text,
// a wrapped paragraph as a single run, decorations as freeforms inside groups, relationship ids that
// start after the master and theme, and a slide a fraction under 1350 px tall. Positions are EMU.
type Place=[x:number,y:number,cx:number,cy:number];
export const canvaTextBox=(id:number,text:string,[x,y,cx,cy]:Place,size:number,bold=false)=>`<p:sp><p:nvSpPr><p:cNvPr name="TextBox ${id}" id="${id}"/><p:cNvSpPr txBox="true"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="0"><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr anchor="t" rtlCol="false" tIns="0" lIns="0" bIns="0" rIns="0"><a:spAutoFit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="l"><a:lnSpc><a:spcPts val="${Math.round(size*1.25)}"/></a:lnSpc></a:pPr><a:r><a:rPr lang="en-US"${bold?' b="true"':''} sz="${size}"><a:solidFill><a:srgbClr val="48232E"/></a:solidFill><a:latin typeface="Noto Sans${bold?' Bold':''}"/><a:ea typeface="Noto Sans${bold?' Bold':''}"/></a:rPr><a:t>${xml(text)}</a:t></a:r></a:p></p:txBody></p:sp>`;
export const canvaGroup=(id:number,[x,y,cx,cy]:Place)=>`<p:grpSp><p:nvGrpSpPr><p:cNvPr name="Group ${id}" id="${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm rot="0"><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/><a:chOff x="0" y="0"/><a:chExt cx="${cx}" cy="${cy}"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr name="Freeform ${id+1}" id="${id+1}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm flipH="false" flipV="false" rot="0"><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:custGeom><a:avLst/><a:pathLst><a:path h="${cy}" w="${cx}"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="${cx}" y="0"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom><a:solidFill><a:srgbClr val="B75B77"/></a:solidFill></p:spPr></p:sp></p:grpSp>`;
/** A presentation with Canva's slide size and part layout; each entry of `slides` is the shapes of one slide. */
export function canvaPptx(slides:string[]){
 const relationships='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const files:Record<string,string>={
  '_rels/.rels':`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="ppt/presentation.xml" Type="${relationships}/officeDocument"/><Relationship Id="rId2" Target="docProps/thumbnail.jpeg" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/></Relationships>`,
  'ppt/presentation.xml':`<?xml version="1.0" encoding="UTF-8"?>\n<p:presentation saveSubsetFonts="1" embedTrueTypeFonts="true" ${names}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+6}"/>`).join('')}</p:sldIdLst><p:sldSz cx="10287000" cy="12852400"/><p:notesSz cx="6858000" cy="9144000"/><p:embeddedFontLst><p:embeddedFont><p:font typeface="Noto Sans" charset="1"/><p:regular r:id="rId${slides.length+6}"/></p:embeddedFont></p:embeddedFontLst></p:presentation>`,
  'ppt/_rels/presentation.xml.rels':`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="slideMasters/slideMaster1.xml" Type="${relationships}/slideMaster"/><Relationship Id="rId4" Target="theme/theme1.xml" Type="${relationships}/theme"/>${slides.map((_,i)=>`<Relationship Id="rId${i+6}" Target="slides/slide${i+1}.xml" Type="${relationships}/slide"/>`).join('')}<Relationship Id="rId${slides.length+6}" Target="fonts/font8.fntdata" Type="${relationships}/font"/></Relationships>`,
  // The font part is listed and never opened; a few bytes stand in for it.
  'ppt/fonts/font8.fntdata':'not a font',
 };
 slides.forEach((shapes,i)=>{files[`ppt/slides/slide${i+1}.xml`]=`<?xml version="1.0" encoding="UTF-8"?>\n<p:sld ${names}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FBF0F3"/></a:solidFill></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;});
 return zip(files);
}
