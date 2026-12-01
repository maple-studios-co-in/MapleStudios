import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import type {Server} from 'node:http';
import {createHash} from 'node:crypto';
import request from 'supertest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {signAccessToken} from '../middleware/auth.js';
import {GET as proxyGet,POST as proxyPost} from '../../../src/app/api/v2/[...path]/route';
const app=createApp(), origin='http://localhost:3107', owner='200000000000000000000001';
let server:Server, projectId:string, itemId:string;
const token=()=>signAccessToken({sub:owner,email:'owner@example.test',role:'owner',ver:1});
const uploadPath=()=>['content','projects',projectId,'items',itemId,'assets'];
const ctx=(path:string[])=>({params:Promise.resolve({path})});
function upload(body:Uint8Array<ArrayBuffer>, extra:Record<string,string>={}) {
 return new Request(`${origin}/api/v2/${uploadPath().join('/')}`,{method:'POST',headers:{origin,cookie:`maple-session=${token()}`,'content-type':'image/png',...extra},body});
}
beforeAll(async()=>{
 server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 vi.stubEnv('GROWTH_API_ORIGIN',`http://127.0.0.1:${(server.address() as {port:number}).port}`);vi.stubEnv('MAPLE_PUBLIC_ORIGIN',origin);
});
afterAll(async()=>{vi.unstubAllEnvs();await new Promise<void>(r=>server.close(()=>r()));});
beforeEach(async()=>{
 await AdminUser.create({_id:owner,name:'Preview Owner',email:'owner@example.test',role:'owner',passwordHash:'unused',tokenVersion:1,active:true});
 const project=await Project.create({kind:'internal',title:'Synthetic content',clientId:'',startDate:'',dueDate:'',memberships:[],assigneeIds:[]});projectId=String(project._id);
 const result=await request(app).post(`/api/v1/content/projects/${projectId}/items`).set('authorization',`Bearer ${token()}`).send({title:'Asset review',channels:['instagram']});
 expect(result.status).toBe(201);itemId=result.body.item.id;
});
describe('private content streaming gateway',()=>{
 it('rejects foreign cookie origins before consuming the upload',async()=>{
 const req=upload(new Uint8Array(12),{origin:'https://unrelated.example'});
 expect((await proxyPost(req,ctx(uploadPath()))).status).toBe(403);expect(req.bodyUsed).toBe(false);
 });
 it('rejects declared over-limit assets without buffering them',async()=>{
 const req=upload(new Uint8Array(1),{'content-length':String(25*1024*1024+1)});
 expect((await proxyPost(req,ctx(uploadPath()))).status).toBe(413);expect(req.bodyUsed).toBe(false);
 const mixed=uploadPath().map((part,index)=>[0,1,3,5].includes(index)?part.toUpperCase():part);
 expect((await proxyPost(upload(new Uint8Array(1),{'content-length':String(25*1024*1024+1)}),ctx(mixed))).status).toBe(413);
 });
 it.each([false,true])('streams authorized assets and preserves private headers (mixed case: %s)',async(mixed)=>{
 const data=new Uint8Array(Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001','hex'));
 const parts=uploadPath().map((part,index)=>mixed && [0,1,3,5].includes(index)?part.toUpperCase():part);
 const result=await proxyPost(upload(data,{'content-length':String(data.length)}),ctx(parts));expect(result.status).toBe(201);
 const {asset}=await result.json();expect(asset.size).toBe(data.byteLength);
 expect(asset.sha256).toBe(createHash('sha256').update(data).digest('hex'));
 const path=[mixed?'CONTENT':'content',mixed?'PROJECTS':'projects',projectId,mixed?'ASSETS':'assets',asset.id];
 const saved=await proxyGet(new Request(`${origin}/api/v2/${path.join('/')}`,{headers:{cookie:`maple-session=${token()}`}}),ctx(path));
 expect(saved.status).toBe(200);expect(saved.headers.get('cache-control')).toBe('private, no-store');
 expect(saved.headers.get('content-type')).toBe('image/png');expect(saved.headers.get('x-content-type-options')).toBe('nosniff');
 expect(saved.headers.get('content-length')).toBe(String(data.byteLength));expect(new Uint8Array(await saved.arrayBuffer())).toEqual(data);
 const anonymous=await proxyGet(new Request(`${origin}/api/v2/${path.join('/')}`),ctx(path));expect(anonymous.status).toBe(401);
 });
});
