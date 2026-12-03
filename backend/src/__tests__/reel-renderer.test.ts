import {describe,it,expect} from 'vitest';
import {reelFrameAt,mp4Mime,validateRenderScenes,fitReelText,drawReelPreview} from '../../../src/components/pages/admin/content/reel-renderer';
const scenes=[{id:'a',durationMs:1250,onScreenText:'Hello',narration:'',visualDirection:''},{id:'b',durationMs:2750,onScreenText:'World',narration:'',visualDirection:''}];
describe('deterministic reel renderer',()=>{
 it('selects exact scene boundaries and clamps the last frame',()=>{expect(reelFrameAt(scenes,0)).toBe(0);expect(reelFrameAt(scenes,1249)).toBe(0);expect(reelFrameAt(scenes,1250)).toBe(1);expect(reelFrameAt(scenes,4000)).toBe(1);});
 it('does not label WebM support as an MP4 renderer',()=>{expect(mp4Mime(type=>type.includes('webm'))).toBeNull();expect(mp4Mime(type=>type==='video/mp4')).toBe('video/mp4');});
 it('rejects excessive runtime, empty captions and nonfinite duration before recording',()=>{expect(()=>validateRenderScenes(scenes)).not.toThrow();for(const bad of [[{...scenes[0],durationMs:Infinity}],[{...scenes[0],onScreenText:''}],Array.from({length:20},()=>({...scenes[0],durationMs:30000}))])expect(()=>validateRenderScenes(bad)).toThrow();});
 it('returns a preview warning for valid but overflowing copy instead of throwing',()=>{
  const ctx={fillRect(){},beginPath(){},arc(){},fill(){},fillText(){},measureText(text:string){return {width:text.length*20};}} as unknown as CanvasRenderingContext2D;
  expect(drawReelPreview(ctx,{...scenes[0],onScreenText:'hi\n'.repeat(40)},0,2)).toMatch(/does not fit/);
 });
 it('fits long words without dropping text or overflowing the card area',()=>{const text='A'.repeat(120);const fit=fitReelText(text,(s,size)=>s.length*size,500,800);expect(fit.lines.join('')).toBe(text);expect(fit.lines.every(s=>s.length*fit.fontSize<=500)).toBe(true);expect(fit.lines.length*fit.fontSize*1.2).toBeLessThanOrEqual(800);});
});
