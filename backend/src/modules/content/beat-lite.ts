/**
 * Estimates the beat of a piece of music from its samples: the tempo, where the first beat falls, and whether the
 * estimate is steady enough to cut to.
 *
 * It looks only at how loud the music is over time. Sudden rises in loudness are taken as onsets; the tempo is the
 * spacing at which those onsets repeat most strongly; and a single evenly spaced grid is then fitted to the whole piece.
 * That suits produced music with a constant tempo, which is what a short ad is cut to. Music whose tempo drifts or
 * changes, music without clear onsets, and speech do not give a steady estimate, and the answer says so: the caller
 * must not snap anything to an estimate that is not steady.
 */
export type BeatEstimate={bpm:number;offsetMs:number;confidence:number;steady:boolean};
const FPS=100;
/** How much better a grid must do on the beat than on average for the estimate to be called steady. */
const CONTRAST=5;
/** How strongly the music rises at each hundredth of a second, with slow swells taken out. */
function onsets(samples:Int16Array,rate:number){
 const hop=rate/FPS,frames=Math.floor(samples.length/hop)-2,energy=new Float32Array(Math.max(0,frames));
 for(let frame=0;frame<frames;frame++){
  let sum=0;const from=Math.floor(frame*hop),to=Math.floor((frame+2)*hop);
  for(let i=from;i<to;i++){const value=samples[i]!/32768;sum+=value*value;}
  energy[frame]=Math.log1p(sum*50);
 }
 const rise=new Float32Array(energy.length);
 for(let frame=1;frame<energy.length;frame++)rise[frame]=Math.max(0,energy[frame]!-energy[frame-1]!);
 // What is left after the local average is taken away: the sharp rises.
 const out=new Float32Array(rise.length),half=FPS/4;let window=0;
 for(let frame=0;frame<rise.length;frame++){
  window+=rise[frame]!;if(frame>=half*2)window-=rise[frame-half*2]!;
  out[frame]=Math.max(0,rise[frame]!-window/Math.min(frame+1,half*2));
 }
 return out;
}
/** The value of an onset curve at a place between two frames. */
const at=(curve:Float32Array,place:number)=>{const low=Math.floor(place),part=place-low;return low<0||low+1>=curve.length?0:curve[low]!*(1-part)+curve[low+1]!*part;};
/** How much of the onset curve an evenly spaced grid collects, per beat. */
function gridScore(curve:Float32Array,period:number,phase:number){
 let sum=0,beats=0;
 for(let place=phase;place<curve.length-1;place+=period){sum+=Math.max(at(curve,place),at(curve,place-1),at(curve,place+1));beats++;}
 return beats?sum/beats:0;
}
/** The spacing, in frames, at which the onsets of a stretch of music repeat most strongly, from 60 to 180 beats a minute. */
function spacing(curve:Float32Array){
 if(curve.length<FPS*6)return null;
 const shortest=Math.round(FPS*60/180),longest=Math.round(FPS*60/60);
 let best=0,lag=0,total=0;
 for(let candidate=shortest;candidate<=longest;candidate++){
  let sum=0;for(let frame=0;frame+candidate<curve.length;frame++)sum+=curve[frame]!*curve[frame+candidate]!;
  const bpm=FPS*60/candidate,score=sum/(curve.length-candidate)*Math.exp(-0.5*(Math.log2(bpm/120)/0.9)**2);
  total+=score;if(score>best){best=score;lag=candidate;}
 }
 return lag&&best?{lag,sharpness:best/(total/(longest-shortest+1))}:null;
}
/**
 * The evenly spaced grid, with a period between `from` and `to` frames, that collects the most onsets over a stretch of
 * music, and how much better it does where it sits than anywhere else it could sit. A grid laid over noise or speech does
 * about as well at every phase; a grid laid over a beat does far better on it than off it.
 */
function grid(curve:Float32Array,from:number,to:number){
 let period=from,phase=0,score=0;
 for(let candidate=from;candidate<=to;candidate+=0.005){
  for(let start=0;start<candidate;start+=1){const value=gridScore(curve,candidate,start);if(value>score){score=value;period=candidate;phase=start;}}
 }
 for(let start=phase-1;start<=phase+1;start+=0.1){const value=gridScore(curve,period,start);if(value>score){score=value;phase=start;}}
 let elsewhere=0,places=0;
 for(let start=0;start<period;start+=1){elsewhere+=gridScore(curve,period,start);places++;}
 const mean=places?elsewhere/places:0;
 // The onset is seen one frame before the sound rises, because each frame looks a little ahead.
 const placed=phase+1;
 return {period,phase:((placed%period)+period)%period,contrast:mean?score/mean:0};
}
/**
 * The beat of a piece of music given as mono 16-bit samples. Returns null for less than twelve seconds of sound or for
 * silence. `steady` is true only when one grid fits the whole piece: it stands out clearly, and each half of the piece,
 * fitted on its own near the same tempo, lands on the same tempo and the same beats.
 */
export function estimateBeats(samples:Int16Array,rate:number):BeatEstimate|null{
 if(!Number.isFinite(rate)||rate<8000||samples.length<rate*12)return null;
 const curve=onsets(samples,rate),tempo=spacing(curve);
 if(!tempo)return null;
 const whole=grid(curve,tempo.lag-0.75,tempo.lag+0.75),middle=Math.floor(curve.length/2);
 // Each half of the piece is held to the whole piece's own grid: the same period, give or take a little, and the same
 // beats, give or take three hundredths of a second. A tempo that changes or drifts fits one half and not the other.
 const halves=[{part:curve.subarray(0,middle),starts:0},{part:curve.subarray(middle),starts:middle}].map(({part,starts})=>{
  const expected=(((whole.phase-1-starts)%whole.period)+whole.period)%whole.period;
  let best=0,period=whole.period;
  for(let candidate=whole.period*0.996;candidate<=whole.period*1.004;candidate+=0.005)for(let start=expected-3;start<=expected+3;start+=0.5){const value=gridScore(part,candidate,((start%candidate)+candidate)%candidate);if(value>best){best=value;period=candidate;}}
  let elsewhere=0,places=0;
  for(let start=0;start<period;start+=1){elsewhere+=gridScore(part,period,start);places++;}
  return places&&elsewhere>0&&best/(elsewhere/places)>=CONTRAST*0.6;
 });
 const confidence=Math.round(Math.min(whole.contrast,99)*100)/100;
 return {bpm:Math.round(FPS*60/whole.period*100)/100,offsetMs:Math.round(whole.phase*1000/FPS),confidence,steady:halves.every(Boolean)&&whole.contrast>=CONTRAST&&tempo.sharpness>=1.5};
}
