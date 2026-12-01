import {it,expect} from 'vitest';
import type {ReadStream} from 'node:fs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {S3Client} from '@aws-sdk/client-s3';
import {R2Store} from '../lib/r2.js';
it('uses private S3 requests with immutable writes and verified streamed reads',async()=>{
 const bytes=Buffer.from('private object'),sha=createHash('sha256').update(bytes).digest('hex');
 let put=false;
 const server=createServer(async(req,res)=>{
  expect(req.url?.split('?')[0]).toBe('/test-bucket/maple-studios/assets/a/b/c');
  if(req.method==='PUT'){
   expect(req.headers['if-none-match']).toBe('*');expect(req.headers['x-amz-acl']).toBeUndefined();expect(req.headers['x-amz-checksum-sha256']).toBe(Buffer.from(sha,'hex').toString('base64'));
   const chunks=[];for await(const part of req)chunks.push(part);expect(Buffer.concat(chunks)).toEqual(bytes);put=true;res.end();return;
  }
  res.setHeader('content-length',String(bytes.length));res.setHeader('x-amz-meta-sha256',sha);res.end(req.method==='GET'?bytes:undefined);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();if(!address||typeof address==='string')throw Error('Missing test listener');
 const client=new S3Client({endpoint:`http://127.0.0.1:${address.port}`,region:'auto',forcePathStyle:true,maxAttempts:1,credentials:{accessKeyId:'test-key',secretAccessKey:'test-secret'},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 const store=new R2Store({endpoint:'https://account.r2.cloudflarestorage.com',bucket:'test-bucket',prefix:'maple-studios',accessKeyId:'unused',secretAccessKey:'unused'},client);
 try{
  const {Readable}=await import('node:stream');
  await store.put('assets/a/b/c',Readable.from([bytes]),bytes.length,sha);expect(put).toBe(true);
  const source=await store.get('assets/a/b/c',bytes.length,sha);
  const {access}=await import('node:fs/promises');
  await expect(access((source as ReadStream).path)).rejects.toThrow();
  const chunks=[];for await(const part of source)chunks.push(part);expect(Buffer.concat(chunks)).toEqual(bytes);
 }finally{store.close();server.close();await once(server,'close');}
});
it('closes the local source when remote storage rejects an upload',async()=>{
 const {Readable}=await import('node:stream');const {vi}=await import('vitest');
 const client=new S3Client({region:'auto'}),source=Readable.from([Buffer.from('test')]);
 vi.spyOn(client,'send').mockRejectedValueOnce(Error('Remote unavailable'));
 const store=new R2Store({endpoint:'https://account.r2.cloudflarestorage.com',bucket:'test-bucket',prefix:'maple-studios',accessKeyId:'unused',secretAccessKey:'unused'},client);
 try{await expect(store.put('assets/a/b/c',source,4,createHash('sha256').update('test').digest('hex'))).rejects.toThrow('Remote unavailable');expect(source.destroyed).toBe(true);}finally{store.close();}
});
