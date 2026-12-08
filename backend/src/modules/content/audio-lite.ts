import {readMp4Tracks,Mp4Error} from './mp4-lite.js';
/**
 * Reads what a sound file says about itself: that it is the kind of file it claims to be, and how long it lasts.
 *
 * Two kinds are read: MP3 and M4A (AAC in an MP4 container). Nothing is decoded. An MP3's length is exact when the file
 * carries a frame count (a Xing, Info or VBRI header) and is otherwise worked out from its size and first frame's bit
 * rate, which is exact for a constant bit rate and approximate for a variable one. Anything else is refused by name.
 */
export type AudioInfo={durationMs:number;approximate:boolean};
export class AudioError extends Error{constructor(message:string){super(message);this.name='AudioError';}}
export const audioMimes=['audio/mpeg','audio/mp4'] as const;
const bitrates:Record<string,number[]>={'1':[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],'2':[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]};
const rates:Record<number,number[]>={3:[44100,48000,32000],2:[22050,24000,16000],0:[11025,12000,8000]};
/** The first MPEG Layer III frame at or after `from`: where it is and what its header says. */
function firstFrame(bytes:Buffer,from:number){
 for(let at=from;at+4<=bytes.length&&at<from+256*1024;at++){
  if(bytes[at]!==0xff||(bytes[at+1]!&0xe0)!==0xe0)continue;
  const version=(bytes[at+1]!>>3)&3,layer=(bytes[at+1]!>>1)&3,bitrateIndex=bytes[at+2]!>>4,rateIndex=(bytes[at+2]!>>2)&3;
  if(version===1||layer!==1||bitrateIndex===0||bitrateIndex===15||rateIndex===3)continue;
  const kbps=bitrates[version===3?'1':'2']![bitrateIndex]!,rate=rates[version]![rateIndex]!,samples=version===3?1152:576,mono=(bytes[at+3]!>>6)===3;
  return {at,kbps,rate,samples,side:version===3?(mono?17:32):(mono?9:17)};
 }
 return null;
}
function readMp3(bytes:Buffer):AudioInfo{
 let start=0;
 if(bytes.length>=10&&bytes.toString('latin1',0,3)==='ID3'){
  // The tag's size is four seven-bit bytes.
  if(bytes.subarray(6,10).some(byte=>byte&0x80))throw new AudioError('The file\'s tag is damaged.');
  start=10+((bytes[6]!<<21)|(bytes[7]!<<14)|(bytes[8]!<<7)|bytes[9]!);
 }
 const frame=firstFrame(bytes,start);
 if(!frame)throw new AudioError('The file is not an MP3.');
 const tag=frame.at+4+frame.side;
 for(const [name,offset] of [['Xing',tag],['Info',tag],['VBRI',frame.at+36]] as const){
  if(offset+16>bytes.length||bytes.toString('latin1',offset,offset+4)!==name)continue;
  const frames=name==='VBRI'?bytes.readUInt32BE(offset+14):(bytes.readUInt32BE(offset+4)&1)?bytes.readUInt32BE(offset+8):0;
  if(frames>0)return {durationMs:Math.round(frames*frame.samples/frame.rate*1000),approximate:false};
 }
 const durationMs=Math.round((bytes.length-frame.at)*8/frame.kbps);
 if(durationMs<=0)throw new AudioError('The file has no sound in it.');
 return {durationMs,approximate:true};
}
/** Reads a sound file of one of the two kinds Maple takes. Throws an AudioError, and nothing else, for a file it does not read. */
export function readAudio(mime:string,bytes:Buffer):AudioInfo{
 if(mime==='audio/mpeg')return readMp3(bytes);
 if(mime==='audio/mp4'){
  let info:ReturnType<typeof readMp4Tracks>;
  try{info=readMp4Tracks(bytes);}catch(error){if(error instanceof Mp4Error)throw new AudioError('The file is not an M4A: '+error.message);throw error;}
  if(!info.audio)throw new AudioError('The file has no sound in it.');
  if(info.video)throw new AudioError('The file is a video, not a sound track.');
  if(info.durationMs<=0)throw new AudioError('The file has no sound in it.');
  return {durationMs:info.durationMs,approximate:false};
 }
 throw new AudioError('Sound tracks are MP3 or M4A files.');
}
