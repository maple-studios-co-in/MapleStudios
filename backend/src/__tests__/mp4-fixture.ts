/** Builds a small MP4 box by box for tests: header boxes only, with a stand-in for the media. Not a playable video. */
const box=(type:string,...parts:Buffer[])=>{const body=Buffer.concat(parts),head=Buffer.alloc(8);head.writeUInt32BE(body.length+8,0);head.write(type,4,'latin1');return Buffer.concat([head,body]);};
const u32=(...values:number[])=>{const out=Buffer.alloc(values.length*4);values.forEach((value,index)=>out.writeUInt32BE(value>>>0,index*4));return out;};
export type Mp4Options={seconds:number;brand?:string;width?:number;height?:number;video?:boolean;audio?:boolean;version?:0|1;timescale?:number;moovLast?:boolean;largeMdat?:boolean;noMoov?:boolean;fill?:number};
export function mp4(options:Mp4Options):Buffer{
 const {seconds,width=720,height=1280,video=true,audio=true,version=0,timescale=1000,moovLast=false,largeMdat=false,noMoov=false,fill=64,brand='mp42'}=options;
 const duration=Math.round(seconds*(timescale||1000));
 const mvhd=version===1?box('mvhd',Buffer.from([1,0,0,0]),Buffer.alloc(16),u32(timescale,0,duration),Buffer.alloc(80))
  :box('mvhd',u32(0,0,0,timescale,duration),Buffer.alloc(80));
 const trak=(kind:'vide'|'soun',w:number,h:number)=>box('trak',box('tkhd',u32(7,0,0,1,0,duration),Buffer.alloc(52),u32(w<<16,h<<16)),box('mdia',box('mdhd',u32(0,0,0,timescale||1000,duration,0)),box('hdlr',u32(0,0),Buffer.from(kind,'latin1'),Buffer.alloc(13))));
 const moov=box('moov',mvhd,...(video?[trak('vide',width,height)]:[]),...(audio?[trak('soun',0,0)]:[]));
 const media=Buffer.alloc(fill,7);
 const mdat=largeMdat?(()=>{const head=Buffer.alloc(16);head.writeUInt32BE(1,0);head.write('mdat',4,'latin1');head.writeBigUInt64BE(BigInt(media.length+16),8);return Buffer.concat([head,media]);})():box('mdat',media);
 const ftyp=box('ftyp',Buffer.from(brand,'latin1'),u32(0),Buffer.from('isommp42','latin1'));
 return Buffer.concat(noMoov?[ftyp,mdat]:moovLast?[ftyp,mdat,moov]:[ftyp,moov,mdat]);
}
