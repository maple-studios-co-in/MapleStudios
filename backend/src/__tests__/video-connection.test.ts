import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import request from 'supertest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {signAccessToken} from '../middleware/auth.js';
import {db} from '../modules/content/storage.js';
import {decrypt} from '../lib/crypto.js';
import {videoConnectionStatus,saveVideoConnection,testVideoConnection,removeVideoConnection,videoKeyOf,videoConnectionOf} from '../modules/content/video-connection.js';
import type {PolicyRequest} from '../modules/access/policy.js';

/**
 * A person's own video connection. Every provider call here is a stand-in for the free models read; nothing spends.
 * The key below is made up for the test and is not a real key's shape.
 */
const owner='100000000000000000000001',maker='100000000000000000000002',secret='unit-test-video-key-0000000000',other='unit-test-video-key-1111111111';
const ownerReq:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const makerReq:PolicyRequest={admin:{id:maker,email:'maker@test.com',role:'member',tokenVersion:0}};
const fetchMock=vi.fn();
const models=(listed=true)=>Response.json({models:[{name:'models/gemini-flash-lite-latest'},...(listed?[{name:'models/gemini-omni-1.2-flash'}]:[])]});
const row=(person:string)=>db().collection<{_id:string;keyEnc:string;provider:string;test:{ok:boolean}}>('content_studio_settings').findOne({_id:'video-user:'+person});
const save=(as:PolicyRequest,apiKey=secret)=>saveVideoConnection(as,{provider:'gemini-omni-flash',apiKey});
beforeEach(async()=>{
 for(const c of await db().collections())await c.deleteMany({});
 vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:maker,name:'Maker',email:'maker@test.com',role:'member',passwordHash:'unused'}]);
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

describe('adding a key',()=>{
 it('tests the key with the free models read, stores it encrypted under its person, and never sends any of it back',async()=>{
  fetchMock.mockResolvedValueOnce(models());
  const saved=await save(makerReq);
  // One call, a read of the models list on Google's own host, with the key in a header and nowhere in the address.
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url,init]=fetchMock.mock.calls[0]!;
  expect(String(url)).toBe('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000');expect(init.method).toBeUndefined();expect(init.redirect).toBe('error');expect(init.headers).toEqual({'x-goog-api-key':secret});
  expect(saved.connection).toMatchObject({provider:'gemini-omni-flash',providerName:'Gemini Omni Flash',account:'your own Google account',test:{ok:true,modelListed:true}});
  expect(saved.connection!.test.note).toMatch(/cannot show whether the project is on the paid tier or has credit/);
  const stored=await row(maker);
  expect(stored!.keyEnc).not.toContain(secret);expect(JSON.parse(decrypt(stored!.keyEnc))).toEqual({person:maker,key:secret});
  for(const answer of [saved,await videoConnectionStatus(makerReq)])expect(JSON.stringify(answer)).not.toMatch(/unit-test-video-key|keyEnc|0000000000/);
 });
 it('does not save a key Google refuses, or one it could not test',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({error:{code:400,status:'INVALID_ARGUMENT',message:'API key not valid. Please pass a valid API key.'}},{status:400}));
  await expect(save(makerReq)).rejects.toMatchObject({statusCode:400,message:expect.stringMatching(/did not accept this key \(HTTP 400\).*API key not valid.*was not saved/)});
  fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
  await expect(save(makerReq)).rejects.toMatchObject({statusCode:503,message:expect.stringMatching(/could not be reached.*was not saved/)});
  fetchMock.mockResolvedValueOnce(new Response('busy',{status:503}));
  await expect(save(makerReq)).rejects.toMatchObject({statusCode:503});
  expect(await row(maker)).toBeNull();expect((await videoConnectionStatus(makerReq)).connection).toBeNull();
 });
 it('refuses a key with spaces or line breaks, a short one and an unknown provider before anything is sent',async()=>{
  for(const apiKey of ['short','has a space in the middle of it','line\nbreak-in-the-middle-of-the-key'])await expect(save(makerReq,apiKey)).rejects.toThrow();
  await expect(saveVideoConnection(makerReq,{provider:'someone-else',apiKey:secret})).rejects.toThrow(/provider Maple supports/);
  await expect(saveVideoConnection(makerReq,{provider:'gemini-omni-flash',apiKey:secret,person:owner})).rejects.toThrow();
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it('says when the key is accepted and the video model is not listed for it',async()=>{
  fetchMock.mockResolvedValueOnce(models(false));
  const saved=await save(makerReq);
  expect(saved.connection!.test).toMatchObject({ok:true,modelListed:false});expect(saved.connection!.test.note).toMatch(/gemini-omni-1\.2-flash is not listed.*paid tier/);
 });
});

describe('a key belongs to one person',()=>{
 it('is seen, replaced, tested and removed only by its own person',async()=>{
  fetchMock.mockResolvedValueOnce(models());await save(makerReq);
  // The owner has no connection of their own and no view of the maker's.
  expect((await videoConnectionStatus(ownerReq)).connection).toBeNull();
  await expect(testVideoConnection(ownerReq)).rejects.toThrow(/Add your video connection first/);
  expect(await removeVideoConnection(ownerReq)).toMatchObject({removed:true,connection:null});
  expect(await videoKeyOf(maker,'gemini-omni-flash')).toBe(secret);
  // The owner adding one of their own leaves the maker's as it was.
  fetchMock.mockResolvedValueOnce(models());await save(ownerReq,other);
  expect(await videoKeyOf(maker,'gemini-omni-flash')).toBe(secret);expect(await videoKeyOf(owner,'gemini-omni-flash')).toBe(other);
  // Replacing is the person's own act and takes the new key through the same test.
  fetchMock.mockResolvedValueOnce(models());await save(makerReq,other+'-replaced');
  expect(await videoKeyOf(maker,'gemini-omni-flash')).toBe(other+'-replaced');
  expect(await removeVideoConnection(makerReq)).toMatchObject({removed:true});
  expect(await row(maker)).toBeNull();expect(await videoKeyOf(maker,'gemini-omni-flash')).toBeNull();expect(await videoKeyOf(owner,'gemini-omni-flash')).toBe(other);
 });
 it('gives a key only for the person and provider asked for',async()=>{
  fetchMock.mockResolvedValueOnce(models());await save(makerReq);
  expect(await videoKeyOf(maker,'another-provider')).toBeNull();expect(await videoKeyOf('not-a-person','gemini-omni-flash')).toBeNull();expect(await videoKeyOf(owner,'gemini-omni-flash')).toBeNull();
  expect(await videoConnectionOf(maker)).toEqual({provider:'gemini-omni-flash',tested:true,addedAt:expect.any(String)});expect(await videoConnectionOf(owner)).toBeNull();
 });
 it('needs a current individual account',async()=>{
  await expect(videoConnectionStatus({admin:{id:'legacy',email:'x@test.com',role:'owner',legacy:true}} as PolicyRequest)).rejects.toThrow(/individual account/);
  await AdminUser.updateOne({_id:maker},{active:false});
  await expect(save(makerReq)).rejects.toThrow(/no longer active/);
  expect(fetchMock).not.toHaveBeenCalled();
 });
});

describe('testing a saved key again',()=>{
 it('records a refusal and keeps the key for its person to replace or remove',async()=>{
  fetchMock.mockResolvedValueOnce(models());await save(makerReq);
  fetchMock.mockResolvedValueOnce(Response.json({error:{code:403,status:'PERMISSION_DENIED',message:'The key was revoked.'}},{status:403}));
  const tested=await testVideoConnection(makerReq);
  expect(tested.connection!.test).toMatchObject({ok:false,note:expect.stringMatching(/did not accept this key \(HTTP 403\)/)});
  expect(await videoKeyOf(maker,'gemini-omni-flash')).toBe(secret);expect(await videoConnectionOf(maker)).toMatchObject({provider:'gemini-omni-flash',tested:false});
  // Google being unreachable changes nothing that is stored.
  fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
  await expect(testVideoConnection(makerReq)).rejects.toMatchObject({statusCode:503});
  expect((await videoConnectionStatus(makerReq)).connection!.test.ok).toBe(false);
  fetchMock.mockResolvedValueOnce(models());
  expect((await testVideoConnection(makerReq)).connection!.test).toMatchObject({ok:true,modelListed:true});
 });
});

describe('over HTTP',()=>{
 it('serves each person their own connection and nobody else\'s, and never caches it',async()=>{
  const app=createApp(),token=(id:string,role:'owner'|'member',email:string)=>signAccessToken({sub:id,email,role,ver:0});
  vi.stubEnv('CONTENT_WORKSPACE_ENABLED','true');
  fetchMock.mockResolvedValueOnce(models());
  const put=await request(app).put('/api/v1/content/studio/connectors/video').auth(token(maker,'member','maker@test.com'),{type:'bearer'}).send({provider:'gemini-omni-flash',apiKey:secret});
  expect(put.status).toBe(200);expect(put.headers['cache-control']).toBe('private, no-store');expect(JSON.stringify(put.body)).not.toContain(secret);
  const mine=await request(app).get('/api/v1/content/studio/connectors/video').auth(token(maker,'member','maker@test.com'),{type:'bearer'});
  expect(mine.status).toBe(200);expect(mine.body.connection.provider).toBe('gemini-omni-flash');
  const theirs=await request(app).get('/api/v1/content/studio/connectors/video').auth(token(owner,'owner','owner@test.com'),{type:'bearer'});
  expect(theirs.status).toBe(200);expect(theirs.body.connection).toBeNull();
  expect((await request(app).get('/api/v1/content/studio/connectors/video')).status).toBe(401);
  const removed=await request(app).delete('/api/v1/content/studio/connectors/video').auth(token(maker,'member','maker@test.com'),{type:'bearer'});
  expect(removed.status).toBe(200);expect(await row(maker)).toBeNull();
 });
 it('takes and tests no key where generating video is not switched on, and still lets a saved key be removed',async()=>{
  fetchMock.mockResolvedValueOnce(models());await save(makerReq);const calls=fetchMock.mock.calls.length;
  vi.stubEnv('CONTENT_VIDEO_CLIPS_ENABLED','');
  const off=/not switched on for this workspace yet/;
  expect(await videoConnectionStatus(makerReq)).toMatchObject({enabled:false,connection:{provider:'gemini-omni-flash'}});
  await expect(save(ownerReq)).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(off)});
  await expect(testVideoConnection(makerReq)).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(off)});
  // Nothing was sent to the provider by either, and nothing was stored for the owner.
  expect(fetchMock.mock.calls.length).toBe(calls);expect(await row(owner)).toBeNull();
  expect((await removeVideoConnection(makerReq)).connection).toBeNull();expect(await row(maker)).toBeNull();
  vi.stubEnv('CONTENT_VIDEO_CLIPS_ENABLED','true');expect((await videoConnectionStatus(makerReq)).enabled).toBe(true);
 });
});
