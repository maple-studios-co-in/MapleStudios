import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {deflateSync,inflateSync,crc32} from 'node:zlib';
import {decodePng,encodePng,cropCentre,resize,composeSheet,sheetLayout,pngSize,SHEET,PNG_LIMITS,type Picture} from '../modules/content/png-lite.js';

// Reading, cropping, scaling and laying out PNGs with nothing but zlib. Every image here is made by the test.
const picture=(width:number,height:number,colour:(x:number,y:number)=>[number,number,number]):Picture=>{const data=new Uint8Array(width*height*3);for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(colour(x,y),(y*width+x)*3);return {width,height,data};};
const pixel=(p:Picture,x:number,y:number)=>[...p.data.subarray((y*p.width+x)*3,(y*p.width+x)*3+3)];
const chunk=(name:string,body:Buffer)=>{const head=Buffer.alloc(8);head.writeUInt32BE(body.length,0);head.write(name,4,'latin1');const tail=Buffer.alloc(4);tail.writeUInt32BE(crc32(body,crc32(head.subarray(4))),0);return Buffer.concat([head,body,tail]);};
/** A PNG of any supported kind, with every row filtered by the filter the test names, to exercise the reader. */
function raw(width:number,height:number,kind:number,rows:number[][],extra:Buffer[]=[],options:{depth?:number;interlace?:number;filter?:number}={}){
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=options.depth??8;header[9]=kind;header[12]=options.interlace??0;
 const body=Buffer.concat(rows.map(row=>Buffer.from([options.filter??0,...row])));
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...extra,chunk('IDAT',deflateSync(body)),chunk('IEND',Buffer.alloc(0))]);
}

describe('reading and writing',()=>{
 it('writes a picture and reads back exactly the same pixels, whatever filter each row took',()=>{
  // Gradients, flat areas and noise make different rows prefer different filters.
  const source=picture(37,23,(x,y)=>y<6?[x*6,y*10,128]:y<12?[200,40,90]:y<18?[(x*x*7+y*13)%256,(x*31+y*y)%256,(x^y)*9%256]:[x*3+y*2,x*3+y*2+1,x*3+y*2+2]);
  const bytes=encodePng(source),back=decodePng(bytes);
  expect(pngSize(bytes)).toEqual({width:37,height:23});expect([back.width,back.height]).toEqual([37,23]);expect(Buffer.from(back.data).equals(Buffer.from(source.data))).toBe(true);
  // The filters do their job: a smooth picture is far smaller than its raw pixels.
  const smooth=encodePng(picture(256,256,(x,y)=>[x,y,(x+y)>>1]));expect(smooth.length).toBeLessThan(256*256*3/20);
  expect(new Set(Array.from({length:23},(_,y)=>{const stride=37*3+1;return decodePngFilters(bytes,stride)[y];})).size).toBeGreaterThan(1);
 });
 it('reads the image the app ships and every 8-bit kind a tool may write: colour, alpha, grey, grey with alpha, palette',()=>{
  const mark=decodePng(readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url)));expect(mark.width).toBeGreaterThan(0);expect(mark.data.length).toBe(mark.width*mark.height*3);
  expect(pixel(decodePng(raw(2,1,2,[[10,20,30,40,50,60]])),1,0)).toEqual([40,50,60]);
  // Transparency is laid over white: a half-transparent black is mid grey, a fully transparent pixel is white.
  expect(pixel(decodePng(raw(2,1,6,[[0,0,0,128,9,9,9,0]])),0,0)).toEqual([127,127,127]);expect(pixel(decodePng(raw(2,1,6,[[0,0,0,128,9,9,9,0]])),1,0)).toEqual([255,255,255]);
  expect(pixel(decodePng(raw(2,1,0,[[7,200]])),1,0)).toEqual([200,200,200]);expect(pixel(decodePng(raw(1,1,4,[[0,0]])),0,0)).toEqual([255,255,255]);
  const palette=chunk('PLTE',Buffer.from([255,0,0,0,255,0,0,0,255])),clear=chunk('tRNS',Buffer.from([255,0]));
  expect(pixel(decodePng(raw(3,1,3,[[2,0,1]],[palette])),0,0)).toEqual([0,0,255]);expect(pixel(decodePng(raw(3,1,3,[[2,0,1]],[palette,clear])),2,0)).toEqual([255,255,255]);
  // Each row filter is undone: the same pixels come back from rows stored as differences.
  const flat=[[10,20,30,10,20,30],[10,20,30,10,20,30]];
  expect(pixel(decodePng(raw(2,2,2,[[10,20,30,0,0,0],[0,0,0,0,0,0]],[],{filter:1})),1,0)).toEqual([10,20,30]);
  expect(pixel(decodePng(raw(2,2,2,[flat[0]!,[0,0,0,0,0,0]].map((row,y)=>y?row:row),[],{filter:2})),1,1)).toEqual([10,20,30]);
 });
 it('refuses, by name, what it does not read, and anything out of bounds, before reading pixels',()=>{
  expect(()=>decodePng(Buffer.from('not a png at all, just some text that is long enough'))).toThrow(/it is not a PNG/);
  expect(()=>decodePng(raw(1,1,2,[[0,0,0,0,0,0]],[],{depth:16}))).toThrow(/only 8-bit/);
  expect(()=>decodePng(raw(1,1,2,[[0,0,0]],[],{interlace:1}))).toThrow(/interlaced/);
  expect(()=>decodePng(raw(PNG_LIMITS.side+1,1,2,[[0,0,0]]))).toThrow(/pixel size is out of range/);
  expect(()=>decodePng(raw(2,2,2,[[0,0,0,0,0,0]]))).toThrow();
  expect(()=>decodePng(raw(1,1,3,[[0]]))).toThrow(/palette is missing/);
  expect(()=>decodePng(raw(1,1,3,[[5]],[chunk('PLTE',Buffer.from([1,2,3]))]))).toThrow(/palette does not have/);
  expect(()=>decodePng(raw(1,1,2,[[0,0,0]],[],{filter:7}))).toThrow(/unknown row filter/);
  expect(()=>decodePng(encodePng(picture(4,4,()=>[1,2,3])).subarray(0,60))).toThrow();
  expect(pngSize(Buffer.from('short'))).toBeNull();
  expect(()=>encodePng({width:2,height:2,data:new Uint8Array(5)})).toThrow(/not a whole image/);
 });
});
/** The filter byte of each row of an encoded PNG, read back from its pixel stream. */
function decodePngFilters(bytes:Buffer,stride:number){
 const parts:Buffer[]=[];for(let at=8;at+12<=bytes.length;){const length=bytes.readUInt32BE(at),name=bytes.toString('latin1',at+4,at+8);if(name==='IDAT')parts.push(bytes.subarray(at+8,at+8+length));at+=12+length;}
 const data=inflateSync(Buffer.concat(parts));
 return Array.from({length:data.length/stride},(_,y)=>data[y*stride]);
}

describe('cropping to a frame, scaling and laying out a sheet',()=>{
 it('takes the largest 9:16 area from the centre of a 2:3 image and scales nothing',()=>{
  // The portrait size an image model returns is 1024×1536; its 9:16 centre is 864×1536.
  const source=picture(1024,1536,(x,y)=>[x%256,y%256,(x>>8)*40]),frame=cropCentre(source,9,16);
  expect([frame.width,frame.height]).toEqual([864,1536]);expect(frame.width*16).toBe(frame.height*9);
  // 80 columns go from each side; the pixel that was at x=80 is now at x=0, and rows are untouched.
  expect(pixel(frame,0,700)).toEqual(pixel(source,80,700));expect(pixel(frame,863,10)).toEqual(pixel(source,943,10));
  // A wide image loses its sides, a tall one its top and bottom, and one already the right shape is returned as it is.
  expect([cropCentre(picture(200,100,()=>[0,0,0]),9,16).width,cropCentre(picture(200,100,()=>[0,0,0]),9,16).height]).toEqual([56,100]);
  const tall=picture(90,400,(x,y)=>[y%256,0,0]),cut=cropCentre(tall,9,16);expect([cut.width,cut.height]).toEqual([90,160]);expect(pixel(cut,0,0)).toEqual([120,0,0]);
  const exact=picture(9,16,()=>[1,2,3]);expect(cropCentre(exact,9,16)).toBe(exact);
 });
 it('scales by averaging what each new pixel covers',()=>{
  // A checkerboard of black and white squares halves to an even grey; a flat colour stays that colour at any size.
  const board=picture(8,8,(x,y)=>(x+y)%2?[255,255,255]:[0,0,0]);
  expect(pixel(resize(board,4,4),2,1)).toEqual([128,128,128]);
  const flat=resize(picture(864,1536,()=>[12,200,77]),270,480);expect([flat.width,flat.height]).toEqual([270,480]);expect(new Set(Array.from({length:270*480},(_,i)=>flat.data.subarray(i*3,i*3+3).join())).size).toBe(1);
  // Enlarging repeats pixels; it never reads outside the picture.
  expect(pixel(resize(picture(2,1,x=>x?[9,9,9]:[1,1,1]),4,2),3,1)).toEqual([9,9,9]);
 });
 it('lays frames out five to a row, in order, numbered, on one sheet',()=>{
  const colours:[number,number,number][]=[[200,30,30],[30,200,30],[30,30,200],[200,200,30],[200,30,200],[30,200,200],[120,120,120]];
  const frames=colours.map((colour,i)=>({picture:picture(90,160,()=>colour),label:String(i+1).padStart(2,'0')})),sheet=composeSheet(frames),layout=sheetLayout(7);
  expect([sheet.width,sheet.height]).toEqual([layout.width,layout.height]);expect(layout.width).toBe(24*2+5*270+4*16);expect(layout.height).toBe(24*2+2*480+16);
  // Each frame fills its own tile, in reading order: the sixth starts the second row.
  colours.forEach((colour,i)=>{const at=layout.at(i);expect(pixel(sheet,at.x+200,at.y+400),'frame '+(i+1)).toEqual(colour);});
  expect(layout.at(5)).toEqual({x:24,y:24+480+16});expect(layout.at(4).x).toBe(24+4*(270+16));
  // Between and around the tiles the sheet is its dark background, and each tile carries its number in white on a dark plate.
  expect(pixel(sheet,10,10)).toEqual([...SHEET.background]);expect(pixel(sheet,layout.at(0).x+270+8,100)).toEqual([...SHEET.background]);
  const first=layout.at(0),plate=pixel(sheet,first.x+2,first.y+2),inked=Array.from({length:40*33},(_,i)=>pixel(sheet,first.x+i%40,first.y+Math.floor(i/40))).filter(p=>p.join()==='255,255,255').length;
  expect(plate).toEqual([17,17,17]);expect(inked).toBeGreaterThan(100);
  // The numbers differ from frame to frame.
  const ink=(index:number)=>{const at=layout.at(index);return Array.from({length:45*33},(_,i)=>pixel(sheet,at.x+i%45,at.y+Math.floor(i/45)).join()==='255,255,255'?'1':'0').join('');};
  expect(ink(0)).not.toBe(ink(1));expect(ink(1)).not.toBe(ink(6));
  // One frame is a sheet of one tile; a frame of another shape is cropped, not stretched; the sheet survives a round trip through the file format.
  expect([composeSheet([frames[0]!]).width,composeSheet([frames[0]!]).height]).toEqual([24*2+270,24*2+480]);
  const wide=composeSheet([{picture:picture(400,160,x=>x<155||x>=245?[255,0,0]:[0,0,255]),label:'01'}]);expect(pixel(wide,24+135,24+300)).toEqual([0,0,255]);expect(pixel(wide,24+5,24+300)).toEqual([0,0,255]);
  expect(Buffer.from(decodePng(encodePng(sheet)).data).equals(Buffer.from(sheet.data))).toBe(true);
  expect(()=>composeSheet([])).toThrow();
 });
});
