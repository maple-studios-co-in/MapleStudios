import {PNG} from 'pngjs';
import {crc32} from 'node:zlib';
import {AppError} from '../../lib/AppError.js';
import {assetBytes,maxBytes,validSignature} from './assets.js';
import type {ImageOptions} from './studio-settings.js';

export type MaskInput={sourceId:string;maskId:string};
type Bitmap=Pick<PNG,'width'|'height'|'data'>;
const invalid=(what:string)=>AppError.badRequest(what);

// Check allocation bounds before decoding. pngjs bounds inflation on non-interlaced
// files. Never accept an animation, a second header or an implicit 16-to-8 bit conversion.
export function decode(bytes:Buffer,colourChunks?:Buffer[]){
 const bad=()=>invalid('Use a static, non-interlaced 8-bit PNG up to 4096 pixels per side and 6 megapixels.');
 if(!validSignature('image/png',bytes)||bytes.length<33||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')throw bad();
 const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
 if(!w||!h||w>4096||h>4096||w*h>6000000||bytes[24]!==8||bytes[28]!==0)throw bad();
 for(let pos=33;pos<bytes.length;){
  if(pos+12>bytes.length)throw bad();
  const start=pos;
  const kind=bytes.toString('ascii',pos+4,pos+8);
  pos+=12+bytes.readUInt32BE(pos);
  if(pos>bytes.length||kind==='IHDR'||kind==='acTL'||kind==='eXIf')throw bad();
  // Re-encoding raw RGB without its original colour space can change the
  // appearance of protected pixels even though the channel values match.
  if(colourChunks&&['gAMA','cHRM','iCCP','sRGB','cICP'].includes(kind)){
   if(colourChunks.length>=5||crc32(bytes.subarray(start+4,pos-4))!==bytes.readUInt32BE(pos-4))throw bad();
   colourChunks.push(bytes.subarray(start,pos));
  }
 }
 try{return PNG.sync.read(bytes,{checkCRC:true});}catch{throw bad();}
}

// Provider coordinates are a padded fit of the source, never a crop. Both
// input files take the same transform. Transparent mask pixels mean editable.
function readPair(sourceBytes:Buffer,maskBytes:Buffer){
 const colourChunks:Buffer[]=[];
 const source=decode(sourceBytes,colourChunks),mask=decode(maskBytes);
 if(source.width!==mask.width||source.height!==mask.height)throw invalid('The selection must match the original picture dimensions.');
 let count=0;
 for(let i=3;i<mask.data.length;i+=4){
  if(mask.data[i]===0)count++;
  else if(mask.data[i]!==255)throw invalid('The selection must use only transparent and opaque pixels.');
 }
 if(!count||count===source.width*source.height)throw invalid('Select part of the picture and leave some of it unchanged.');
 return {source,mask,count,colourChunks};
}

export function prepareMask(sourceBytes:Buffer,maskBytes:Buffer,size:ImageOptions['size']){
 const {source,mask,count,colourChunks}=readPair(sourceBytes,maskBytes);
 const width=1024,height=size==='portrait'?1536:1024;
 const scale=Math.min(width/source.width,height/source.height);
 const w=Math.max(1,Math.round(source.width*scale)),h=Math.max(1,Math.round(source.height*scale));
 const left=Math.floor((width-w)/2),top=Math.floor((height-h)/2);
 const input=new PNG({width,height}),cutout=new PNG({width,height});
 cutout.data.fill(255);
 const xs=Array.from({length:w},(_,x)=>Math.floor((x+.5)*source.width/w));
 for(let y=0;y<h;y++){
  const row=Math.floor((y+.5)*source.height/h)*source.width;
  for(let x=0;x<w;x++){
   const a=(row+xs[x]!)*4,b=((top+y)*width+left+x)*4;
   input.data.writeUInt32BE(source.data.readUInt32BE(a),b);
  }
 }
 // Project each selected source pixel so even a one-pixel stroke survives downsampling.
 const offset=(x:number,y:number)=>((top+Math.floor((y+.5)*h/source.height))*width+left+Math.floor((x+.5)*w/source.width))*4;
 for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++){
  const i=(y*source.width+x)*4;
  if(mask.data[i+3]!==0)continue;
  const start=Math.floor(x*w/source.width),end=Math.ceil((x+1)*w/source.width);
  for(let v=Math.floor(y*h/source.height);v<Math.ceil((y+1)*h/source.height);v++)
   for(let u=start;u<end;u++)cutout.data[((top+v)*width+left+u)*4+3]=0;
 }
 const encode=(picture:Bitmap)=>PNG.sync.write(picture as PNG,{deflateLevel:4});
 const image=encode(input),alpha=encode(cutout);
 if(image.length>8*1024*1024||alpha.length>=4*1024*1024)throw invalid('The selection is too complex. Simplify it and try again.');
 return {image,alpha,count,finish:(output:Buffer)=>{
  const generated=decode(output);
  if(generated.width!==width||generated.height!==height)throw invalid('The edited picture has the wrong dimensions. Your original is unchanged.');
  // The model can go beyond its mask. Copy only selected pixels back into
  // an original-resolution buffer. Never resample the protected area.
  const result=Buffer.from(source.data);
  for(let y=0;y<source.height;y++)for(let x=0;x<source.width;x++){
   const i=(y*source.width+x)*4;
   if(mask.data[i+3]===0)result.writeUInt32BE(generated.data.readUInt32BE(offset(x,y)),i);
  }
  const rendered=encode({width:source.width,height:source.height,data:result});
  const bytes=colourChunks.length?Buffer.concat([rendered.subarray(0,33),...colourChunks,rendered.subarray(33)]):rendered;
  if(bytes.length>maxBytes)throw invalid('The edited file exceeds the upload limit.');
  return bytes;
 }};
}

/** Only after read and download permission on this exact item. */
async function inputs(projectId:string,itemId:string,pair:MaskInput){
 const original=await assetBytes(projectId,itemId,pair.sourceId,maxBytes,['image/png']);
 const mask=await assetBytes(projectId,itemId,pair.maskId,4*1024*1024,['image/png']);
 if(!original||!mask)throw invalid('The original or its selection is unavailable on this item. Select the area again.');
 return {original:original.bytes,mask:mask.bytes};
}

export async function validateMask(projectId:string,itemId:string,pair:MaskInput){
 const files=await inputs(projectId,itemId,pair);
 readPair(files.original,files.mask);
}

export async function loadMask(projectId:string,itemId:string,pair:MaskInput,size:ImageOptions['size']){
 const files=await inputs(projectId,itemId,pair);
 return prepareMask(files.original,files.mask,size);
}
