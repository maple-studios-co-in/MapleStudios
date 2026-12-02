import {afterEach,it,expect,vi} from 'vitest';
import {watchVisibleSession} from '../../../src/lib/admin/visible-session';
afterEach(()=>vi.useRealTimers());
it('refreshes a visible idle inbox, clears hidden data and cancels checks on unmount',()=>{
 vi.useFakeTimers();const doc=Object.assign(new EventTarget(),{visibilityState:'visible'}),win=new EventTarget();let allowed=true;let content=['private'];let checks=0;
 const stop=watchVisibleSession(()=>{checks++;if(!allowed)content=[];},()=>{content=[];},doc,win);
 allowed=false;vi.advanceTimersByTime(30000);expect(content).toEqual([]);expect(checks).toBe(1);
 content=['private'];doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));expect(content).toEqual([]);vi.advanceTimersByTime(30000);expect(checks).toBe(1);
 doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));expect(checks).toBe(2);win.dispatchEvent(new Event('focus'));expect(checks).toBe(3);
 stop();vi.advanceTimersByTime(30000);expect(checks).toBe(3);
});
