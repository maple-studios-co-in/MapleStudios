import {describe,it,expect} from 'vitest';
import {readMp4,Mp4Error} from '../modules/content/mp4-lite.js';
import {validSignature} from '../modules/content/assets.js';
import {mp4} from './mp4-fixture.js';

/** The MP4 header reader, against files built here box by box. Real provider clips are checked outside the repository. */
describe('reading an MP4 header',()=>{
 it('reads the length, the picture size and the tracks of a clip shaped like the provider\'s',()=>{
  const bytes=mp4({seconds:6});
  expect(readMp4(bytes)).toEqual({durationMs:6000,width:720,height:1280,video:true,audio:true,brand:'mp42'});
  // The same file passes the check an upload makes of its first bytes.
  expect(validSignature('video/mp4',bytes.subarray(0,16))).toBe(true);
 });
 it('reads a header that comes after the media, a 64-bit box size and a version 1 movie header',()=>{
  expect(readMp4(mp4({seconds:4,moovLast:true}))).toMatchObject({durationMs:4000,width:720,height:1280});
  expect(readMp4(mp4({seconds:4,largeMdat:true}))).toMatchObject({durationMs:4000});
  expect(readMp4(mp4({seconds:15,version:1,width:1080,height:1920,audio:false}))).toEqual({durationMs:15000,width:1080,height:1920,video:true,audio:false,brand:'mp42'});
 });
 it('refuses by name what it does not read, and never with anything but its own error',()=>{
  const good=mp4({seconds:4});
  const cases:[Buffer,RegExp][]=[[Buffer.from('not a video at all, just some text'),/not an MP4/],[Buffer.alloc(8),/not an MP4/],[good.subarray(0,good.length-40),/runs past the end/],
   [mp4({seconds:4,video:false}),/no video track/],[mp4({seconds:4,noMoov:true}),/no movie header/],[mp4({seconds:4,timescale:0}),/no usable length/]];
  for(const [bytes,words] of cases)expect(()=>readMp4(bytes)).toThrow(words);
  for(const [bytes] of cases)expect(()=>readMp4(bytes)).toThrow(Mp4Error);
  // A box that claims to be shorter than its own header.
  const broken=Buffer.from(good);broken.writeUInt32BE(4,24);
  expect(()=>readMp4(broken)).toThrow(Mp4Error);
  // Random bytes after a valid start.
  for(let seed=1;seed<=20;seed++){const noise=Buffer.from(good);for(let i=24;i<noise.length;i+=7)noise[i]=(noise[i]!*seed+i)&255;try{readMp4(noise);}catch(error){expect(error).toBeInstanceOf(Mp4Error);}}
 });
});
