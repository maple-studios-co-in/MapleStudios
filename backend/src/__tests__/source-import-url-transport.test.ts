import { beforeEach, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
const fixtures=vi.hoisted(()=>({status:200,headers:{'content-type':'text/plain'} as Record<string,string>,body:Buffer.from('Public facts'),pinned:''}));
vi.mock('node:https',()=>({request:(_url:URL,options:{lookup:(host:string,options:unknown,cb:(err:unknown,address:unknown)=>void)=>void},callback:(res:Readable&{statusCode:number;headers:Record<string,string>})=>void)=>{
 const req=new EventEmitter() as EventEmitter&{end:()=>void;destroy:(error:Error)=>void};
 req.end=()=>{options.lookup('changed.example',{},(err,address)=>{if(err){req.emit('error',err);return;}fixtures.pinned=String(address);const res=Readable.from([fixtures.body]) as Readable&{statusCode:number;headers:Record<string,string>};res.statusCode=fixtures.status;res.headers=fixtures.headers;callback(res);res.on('close',()=>req.emit('close'));});};req.destroy=error=>{req.emit('error',error);req.emit('close');};return req;
}}));
import { fetchPublicSource } from '../modules/content/source-import-url.js';
beforeEach(()=>{fixtures.status=200;fixtures.headers={'content-type':'text/plain'};fixtures.body=Buffer.from('Public facts');fixtures.pinned='';});
it('pins the validated DNS address for the connection instead of a second lookup',async()=>{
 let calls=0;const result=await fetchPublicSource('https://example.com',{lookup:async()=>++calls===1?[{address:'93.184.216.34',family:4}]:[{address:'127.0.0.1',family:4}]});
 expect(result.body.toString()).toBe('Public facts');expect(fixtures.pinned).toBe('93.184.216.34');expect(calls).toBe(1);
});
it('rejects a redirect into a private network before contacting the destination',async()=>{
 fixtures.status=302;fixtures.headers={location:'https://127.0.0.1/secret'};
 await expect(fetchPublicSource('https://example.com',{lookup:async()=>[{address:'93.184.216.34',family:4}]})).rejects.toThrow(/public/);
});
it('bounds response bytes even without Content-Length',async()=>{
 fixtures.body=Buffer.alloc(5*1024*1024+1);
 await expect(fetchPublicSource('https://example.com',{lookup:async()=>[{address:'93.184.216.34',family:4}]})).rejects.toThrow(/limit/);
});
it('rejects compressed server content instead of expanding it without a budget',async()=>{
 fixtures.headers={'content-type':'text/plain','content-encoding':'gzip'};
 await expect(fetchPublicSource('https://example.com',{lookup:async()=>[{address:'93.184.216.34',family:4}]})).rejects.toThrow(/Compressed/);
});
