import {describe,it,expect,vi,afterEach} from 'vitest';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {r2Config,mediaObjectKey,verifiedStream,contentR2Store} from '../lib/r2.js';
const config={CONTENT_R2_ENDPOINT:'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com',CONTENT_R2_BUCKET:'maple-private',CONTENT_R2_ACCESS_KEY_ID:'test-access',CONTENT_R2_SECRET_ACCESS_KEY:'test-secret'};
afterEach(()=>vi.unstubAllEnvs());
describe('private R2 storage configuration',()=>{
 it('requires a completed R2 verification before activating remote storage',()=>{vi.stubEnv('CONTENT_MEDIA_STORAGE','r2');vi.stubEnv('CONTENT_R2_STORAGE_VERIFIED','false');expect(()=>contentR2Store()).toThrow('verification');});
 it('requires complete credentials and a fixed Cloudflare endpoint',()=>{
  expect(r2Config({})).toBeNull();
  expect(()=>r2Config({...config,CONTENT_R2_SECRET_ACCESS_KEY:''})).toThrow('configuration');
  for(const endpoint of ['http://127.0.0.1','https://evil.test','https://user:pass@0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com','https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/path'])expect(()=>r2Config({...config,CONTENT_R2_ENDPOINT:endpoint})).toThrow('endpoint');
  expect(r2Config(config)?.bucket).toBe('maple-private');
 });
 it('binds object paths to the project, item and immutable asset identity',()=>{
  const a='a'.repeat(24),b='b'.repeat(24),c='c'.repeat(24);
  expect(mediaObjectKey(a,b,c)).toBe(`assets/${a}/${b}/${c}`);
  expect(()=>mediaObjectKey('../other',b,c)).toThrow('identity');
 });
});
describe('R2 verified private reads',()=>{
 const data=Buffer.from('private creative content'),sha=createHash('sha256').update(data).digest('hex');
 async function collect(source:Readable){const chunks=[];for await(const chunk of source)chunks.push(chunk);return Buffer.concat(chunks);}
 it('passes exactly the stored bytes',async()=>expect(await collect(verifiedStream(Readable.from([data]),data.length,sha))).toEqual(data));
 it('rejects changed, missing and excessive remote bytes',async()=>{
  await expect(collect(verifiedStream(Readable.from([Buffer.from('different')]),9,sha))).rejects.toThrow('digest');
  await expect(collect(verifiedStream(Readable.from([data.subarray(1)]),data.length,sha))).rejects.toThrow('size');
  await expect(collect(verifiedStream(Readable.from([data]),1,sha))).rejects.toThrow('size');
 });
});
