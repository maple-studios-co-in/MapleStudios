import {inflateSync,deflateSync,crc32} from 'node:zlib';
/**
 * Just enough PNG to crop a generated image to a frame and to lay several out on one sheet, with Node's own zlib and
 * nothing else. It reads exactly two kinds of PNG, which is what the image provider returns and what this code writes:
 * 8 bits a channel, colour (type 2) or colour with alpha (type 6), not interlaced. Greyscale, palette, 16-bit and interlaced
 * images are refused by name, as is anything too large, so a caller can keep the original instead. The file size, the pixel
 * size and the unpacked size are all checked against fixed limits before any pixel data is unpacked.
 */
export type Picture={width:number;height:number;/** Red, green, blue for each pixel, row by row. */data:Uint8Array};
/** `unpacked` is the most pixel data, in bytes, that is ever inflated: enough for 4096 by 4096 in colour, or 3072 by 4096 with alpha. */
export const PNG_LIMITS={side:4096,pixels:4096*4096,bytes:32*1024*1024,unpacked:52*1024*1024};
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const refuse=(why:string)=>new Error(`This PNG cannot be read (${why}).`);
/** Pixel size from the header alone, or null when the bytes are not a PNG. */
export function pngSize(bytes:Buffer){
 if(bytes.length<33||!bytes.subarray(0,8).equals(signature)||bytes.toString('latin1',12,16)!=='IHDR')return null;
 return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
}
export function decodePng(bytes:Buffer):Picture{
 if(bytes.length>PNG_LIMITS.bytes)throw refuse('it is too large');
 const size=pngSize(bytes);if(!size)throw refuse('it is not a PNG');
 const {width,height}=size,depth=bytes[24]!,kind=bytes[25]!,interlace=bytes[28]!;
 if(!width||!height||width>PNG_LIMITS.side||height>PNG_LIMITS.side||width*height>PNG_LIMITS.pixels)throw refuse('its pixel size is out of range');
 if(depth!==8)throw refuse('only 8-bit images are read');
 const channels=kind===2?3:kind===6?4:0;
 if(!channels)throw refuse(kind===3?'palette images are not read':kind===0||kind===4?'greyscale images are not read':'its colour type is not known');
 if(interlace)throw refuse('interlaced images are not read');
 const stride=width*channels,unpacked=(stride+1)*height;
 if(unpacked>PNG_LIMITS.unpacked)throw refuse('it is too large once unpacked');
 const parts:Buffer[]=[];
 for(let at=8;at+12<=bytes.length;){
  const length=bytes.readUInt32BE(at),name=bytes.toString('latin1',at+4,at+8),end=at+8+length;
  if(end+4>bytes.length)throw refuse('it is cut short');
  const body=bytes.subarray(at+8,end);
  if(name==='IDAT')parts.push(body);else if(name==='IEND')break;
  at=end+4;
 }
 if(!parts.length)throw refuse('it has no pixel data');
 // Never inflates past the size the header promises, so a small file cannot unpack into a large one.
 let raw:Buffer;try{raw=inflateSync(Buffer.concat(parts),{maxOutputLength:unpacked});}catch{throw refuse('its pixel data is damaged or longer than its size allows');}
 if(raw.length!==unpacked)throw refuse('its pixel data is the wrong length');
 // Undo the row filters in place. `previous` is the row above, already restored.
 const rows=Buffer.alloc(stride*height);
 for(let y=0;y<height;y++){
  const filter=raw[y*(stride+1)]!,from=y*(stride+1)+1,to=y*stride;
  for(let x=0;x<stride;x++){
   const left=x>=channels?rows[to+x-channels]!:0,up=y?rows[to+x-stride]!:0,corner=y&&x>=channels?rows[to+x-stride-channels]!:0,value=raw[from+x]!;
   let add=0;
   if(filter===1)add=left;else if(filter===2)add=up;else if(filter===3)add=(left+up)>>1;
   else if(filter===4){const p=left+up-corner,a=Math.abs(p-left),b=Math.abs(p-up),c=Math.abs(p-corner);add=a<=b&&a<=c?left:b<=c?up:corner;}
   else if(filter!==0)throw refuse('it uses an unknown row filter');
   rows[to+x]=(value+add)&255;
  }
 }
 // To plain colour. Transparency is laid over white, which is what a page shows behind it.
 const data=new Uint8Array(width*height*3),over=(value:number,opacity:number)=>Math.round(value*opacity/255+255-opacity);
 for(let i=0,p=0,o=0;i<width*height;i++,p+=channels,o+=3){
  if(kind===2){data[o]=rows[p]!;data[o+1]=rows[p+1]!;data[o+2]=rows[p+2]!;}
  else{const a=rows[p+3]!;data[o]=over(rows[p]!,a);data[o+1]=over(rows[p+1]!,a);data[o+2]=over(rows[p+2]!,a);}
 }
 return {width,height,data};
}
const chunk=(name:string,body:Buffer)=>{const head=Buffer.alloc(8);head.writeUInt32BE(body.length,0);head.write(name,4,'latin1');const tail=Buffer.alloc(4);tail.writeUInt32BE(crc32(body,crc32(head.subarray(4))),0);return Buffer.concat([head,body,tail]);};
/** An 8-bit colour PNG. Each row takes whichever standard filter leaves the smallest values, which is what keeps the file small. */
export function encodePng(picture:Picture):Buffer{
 const {width,height,data}=picture,stride=width*3;
 if(!width||!height||width>PNG_LIMITS.side||height>PNG_LIMITS.side||data.length!==stride*height)throw new Error('The picture to write is not a whole image.');
 const raw=Buffer.alloc((stride+1)*height),t0=new Uint8Array(stride),t1=new Uint8Array(stride),t2=new Uint8Array(stride),t3=new Uint8Array(stride),t4=new Uint8Array(stride),trial=[t0,t1,t2,t3,t4];
 for(let y=0;y<height;y++){
  const row=y*stride;let s0=0,s1=0,s2=0,s3=0,s4=0;
  for(let x=0;x<stride;x++){
   const value=data[row+x]!,left=x>=3?data[row+x-3]!:0,up=y?data[row+x-stride]!:0,corner=y&&x>=3?data[row+x-stride-3]!:0;
   const p=left+up-corner,a=Math.abs(p-left),b=Math.abs(p-up),c=Math.abs(p-corner),paeth=a<=b&&a<=c?left:b<=c?up:corner;
   // The five filters of this byte, written straight into their rows: no array is made per byte.
   const sub=(value-left)&255,above=(value-up)&255,average=(value-((left+up)>>1))&255,predicted=(value-paeth)&255;
   t0[x]=value;t1[x]=sub;t2[x]=above;t3[x]=average;t4[x]=predicted;
   s0+=value<128?value:256-value;s1+=sub<128?sub:256-sub;s2+=above<128?above:256-above;s3+=average<128?average:256-average;s4+=predicted<128?predicted:256-predicted;
  }
  const sums=[s0,s1,s2,s3,s4];let best=0;for(let f=1;f<5;f++)if(sums[f]!<sums[best]!)best=f;
  raw[y*(stride+1)]=best;raw.set(trial[best]!,y*(stride+1)+1);
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
 return Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]);
}
/** The largest area of the given shape, taken from the centre. Nothing is scaled. */
export function cropCentre(picture:Picture,ratioWidth:number,ratioHeight:number):Picture{
 const {width,height,data}=picture,wide=width*ratioHeight>height*ratioWidth;
 const w=wide?Math.floor(height*ratioWidth/ratioHeight):width,h=wide?height:Math.floor(width*ratioHeight/ratioWidth),left=(width-w)>>1,top=(height-h)>>1;
 if(w===width&&h===height)return picture;
 const out=new Uint8Array(w*h*3);
 for(let y=0;y<h;y++)out.set(data.subarray(((top+y)*width+left)*3,((top+y)*width+left+w)*3),y*w*3);
 return {width:w,height:h,data:out};
}
/** Scales to an exact size by averaging the source pixels each new pixel covers, so a reduced image is smooth, not jagged. */
export function resize(picture:Picture,width:number,height:number):Picture{
 const {width:w,height:h,data}=picture,out=new Uint8Array(width*height*3);
 for(let y=0;y<height;y++){
  const y0=Math.floor(y*h/height),y1=Math.max(y0+1,Math.min(h,Math.ceil((y+1)*h/height)));
  for(let x=0;x<width;x++){
   const x0=Math.floor(x*w/width),x1=Math.max(x0+1,Math.min(w,Math.ceil((x+1)*w/width)));
   let r=0,g=0,b=0;
   for(let sy=y0;sy<y1;sy++)for(let sx=x0,p=(sy*w+x0)*3;sx<x1;sx++,p+=3){r+=data[p]!;g+=data[p+1]!;b+=data[p+2]!;}
   const count=(y1-y0)*(x1-x0),o=(y*width+x)*3;
   out[o]=Math.round(r/count);out[o+1]=Math.round(g/count);out[o+2]=Math.round(b/count);
  }
 }
 return {width,height,data:out};
}
// Digits five dots wide and seven tall, one row per string, for numbering frames without a font file.
const digits=['01110 10001 10011 10101 11001 10001 01110','00100 01100 00100 00100 00100 00100 01110','01110 10001 00001 00010 00100 01000 11111','11110 00001 00001 01110 00001 00001 11110','00010 00110 01010 10010 11111 00010 00010','11111 10000 11110 00001 00001 10001 01110','00110 01000 10000 11110 10001 10001 01110','11111 00001 00010 00100 01000 01000 01000','01110 10001 10001 01110 10001 10001 01110','01110 10001 10001 01111 00001 00010 01100'].map(rows=>rows.split(' '));
/** Layout of a sheet of frames: each `tile` wide and tall, `columns` to a row, `gap` apart inside a `margin`. */
export const SHEET={tile:{width:270,height:480},columns:5,gap:16,margin:24,background:[17,17,17] as const,label:{scale:3,pad:6,ink:[255,255,255] as const,plate:[17,17,17] as const}};
/** Where frame `index` of `count` sits on its sheet, and the sheet's size. */
export function sheetLayout(count:number){
 const columns=Math.min(SHEET.columns,Math.max(1,count)),rows=Math.ceil(count/columns),{tile,gap,margin}=SHEET;
 return {width:margin*2+columns*tile.width+(columns-1)*gap,height:margin*2+rows*tile.height+(rows-1)*gap,
  at:(index:number)=>({x:margin+(index%columns)*(tile.width+gap),y:margin+Math.floor(index/columns)*(tile.height+gap)})};
}
/**
 * One sheet of frames in order, each scaled to a tile and numbered in its top left corner. A frame that is not the tile's
 * shape is cropped from its centre first, so nothing is stretched.
 */
export function composeSheet(frames:{picture:Picture;label:string}[]):Picture{
 if(!frames.length||frames.length>40)throw new Error('A sheet holds one to forty frames.');
 const layout=sheetLayout(frames.length),{tile,background,label}=SHEET,data=new Uint8Array(layout.width*layout.height*3);
 for(let i=0;i<data.length;i+=3){data[i]=background[0];data[i+1]=background[1];data[i+2]=background[2];}
 const dot=(x:number,y:number,colour:readonly [number,number,number])=>{if(x<0||y<0||x>=layout.width||y>=layout.height)return;const o=(y*layout.width+x)*3;data[o]=colour[0];data[o+1]=colour[1];data[o+2]=colour[2];};
 frames.forEach((frame,index)=>{
  const at=layout.at(index),small=resize(cropCentre(frame.picture,tile.width,tile.height),tile.width,tile.height);
  for(let y=0;y<tile.height;y++)data.set(small.data.subarray(y*tile.width*3,(y+1)*tile.width*3),((at.y+y)*layout.width+at.x)*3);
  // The number, on a small dark plate so it reads on any picture.
  const text=frame.label.replace(/\D/g,'').slice(0,3),step=label.scale,wide=text.length*6*step-step+label.pad*2,tall=7*step+label.pad*2;
  if(!text)return;
  for(let y=0;y<tall;y++)for(let x=0;x<wide;x++)dot(at.x+x,at.y+y,label.plate);
  [...text].forEach((character,n)=>digits[Number(character)]!.forEach((row,ry)=>[...row].forEach((on,rx)=>{if(on==='1')for(let dy=0;dy<step;dy++)for(let dx=0;dx<step;dx++)dot(at.x+label.pad+(n*6+rx)*step+dx,at.y+label.pad+ry*step+dy,label.ink);})));
 });
 return {width:layout.width,height:layout.height,data};
}
