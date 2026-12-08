/**
 * Reads what an MP4 file says about itself: how long it is, its picture size, and whether it holds video and sound.
 *
 * Only the container's own header boxes are read (`ftyp`, `moov`, `mvhd`, `trak`, `tkhd`, `mdia`, `hdlr`). No frame is
 * decoded, so this says what the file claims, not that every frame plays. It is used to check that a clip a provider
 * returned is a video of the asked shape and about the asked length before it is stored as one.
 *
 * Anything this does not read is refused by name and never throws anything else: a file that is not an MP4, a box whose
 * size runs past the file, more boxes than a clip has, or a header with no video track.
 */
export type Mp4Info={durationMs:number;width:number;height:number;video:boolean;audio:boolean;brand:string};
export class Mp4Error extends Error{constructor(message:string){super(message);this.name='Mp4Error';}}
type Box={type:string;start:number;end:number};
const MOST_BOXES=4000;
function boxes(bytes:Buffer,from:number,to:number,count:{n:number}):Box[]{
 const found:Box[]=[];let at=from;
 while(at+8<=to){
  if(++count.n>MOST_BOXES)throw new Mp4Error('The file has more boxes than a clip has.');
  let size=bytes.readUInt32BE(at),header=8;const type=bytes.toString('latin1',at+4,at+8);
  if(size===1){
   if(at+16>to)throw new Mp4Error('A box header runs past the end of the file.');
   const large=bytes.readBigUInt64BE(at+8);if(large>BigInt(Number.MAX_SAFE_INTEGER))throw new Mp4Error('A box is larger than a file can be.');
   size=Number(large);header=16;
  }else if(size===0)size=to-at;
  if(size<header||at+size>to)throw new Mp4Error('A box runs past the end of the file.');
  found.push({type,start:at+header,end:at+size});at+=size;
 }
 return found;
}
/** What an MP4 holds, whether or not it has a picture: used for a sound-only file such as an M4A track. */
export function readMp4Tracks(bytes:Buffer):Mp4Info{
 if(bytes.length<24||bytes.toString('latin1',4,8)!=='ftyp')throw new Mp4Error('The file is not an MP4.');
 const count={n:0},top=boxes(bytes,0,bytes.length,count),moov=top.find(box=>box.type==='moov');
 if(!moov)throw new Mp4Error('The file has no movie header.');
 const inside=boxes(bytes,moov.start,moov.end,count),mvhd=inside.find(box=>box.type==='mvhd');
 if(!mvhd||mvhd.end-mvhd.start<20)throw new Mp4Error('The movie header is incomplete.');
 const version=bytes[mvhd.start]!;
 let timescale:number,duration:number;
 if(version===1){if(mvhd.end-mvhd.start<32)throw new Mp4Error('The movie header is incomplete.');timescale=bytes.readUInt32BE(mvhd.start+20);const long=bytes.readBigUInt64BE(mvhd.start+24);if(long>BigInt(Number.MAX_SAFE_INTEGER))throw new Mp4Error('The movie header gives no usable length.');duration=Number(long);}
 else{timescale=bytes.readUInt32BE(mvhd.start+12);duration=bytes.readUInt32BE(mvhd.start+16);}
 if(!timescale||duration===0xffffffff)throw new Mp4Error('The movie header gives no usable length.');
 let width=0,height=0,video=false,audio=false;
 for(const trak of inside.filter(box=>box.type==='trak')){
  const parts=boxes(bytes,trak.start,trak.end,count),mdia=parts.find(box=>box.type==='mdia'),hdlr=mdia?boxes(bytes,mdia.start,mdia.end,count).find(box=>box.type==='hdlr'):undefined;
  const kind=hdlr&&hdlr.end-hdlr.start>=12?bytes.toString('latin1',hdlr.start+8,hdlr.start+12):'';
  if(kind==='soun')audio=true;
  if(kind!=='vide')continue;
  video=true;
  const tkhd=parts.find(box=>box.type==='tkhd');if(!tkhd)continue;
  // The picture size is the last eight bytes of the track header, as two 16.16 fixed-point numbers.
  const size=tkhd.end-8;if(size<tkhd.start)continue;
  const w=bytes.readUInt32BE(size)>>>16,h=bytes.readUInt32BE(size+4)>>>16;
  if(w*h>width*height){width=w;height=h;}
 }
 return {durationMs:Math.round(duration/timescale*1000),width,height,video:video&&width>0&&height>0,audio,brand:bytes.toString('latin1',8,12)};
}
export function readMp4(bytes:Buffer):Mp4Info{
 const info=readMp4Tracks(bytes);
 if(!info.video)throw new Mp4Error('The file has no video track.');
 return info;
}
