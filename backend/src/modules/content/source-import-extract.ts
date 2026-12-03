import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { AppError } from '../../lib/AppError.js';
import { sourceWorker } from './source-import-worker.js';
export const documentLimit=10*1024*1024;
export const docxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export type SourceSection={id:string;locator:string;text:string};
export function validateDocument(bytes:Buffer,mime:string,name:string) {
  if(!bytes.length||bytes.length>documentLimit)throw new AppError(413,'SIZE','Documents must be between one byte and 10 MiB.');
  const ext=name.toLowerCase().split('.').pop();
  if(mime==='application/pdf'&&ext==='pdf'&&bytes.toString('ascii',0,5)==='%PDF-')return;
  if(mime===docxMime&&ext==='docx'&&bytes.subarray(0,4).equals(Buffer.from([80,75,3,4])))return;
  if((mime==='text/plain'&&ext==='txt')||(mime==='text/markdown'&&['md','markdown'].includes(ext??''))){
    try { const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);for(const char of text){const code=char.charCodeAt(0);if(code<32&&![9,10,12,13].includes(code))throw Error();}return;}catch{throw AppError.badRequest('Text documents must contain valid UTF-8 text.');}
  }
  throw new AppError(415,'FORMAT','Use a PDF, macro-free DOCX, TXT or Markdown file with a matching file type.');
}
let activeParsers=0;
async function isolated(bytes:Buffer,kind:'pdf'|'docx'):Promise<string>{
  const pdfjs=kind==='pdf'?pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.mjs')).href:'';
  if(activeParsers>=2)throw AppError.unavailable('Document extraction is busy. Retry shortly.');
  activeParsers++;
  try{return await new Promise<string>((resolve,reject)=>{
    const child=spawn(process.execPath,['--max-old-space-size=128','-e',sourceWorker],{env:{PATH:process.env.PATH,SOURCE_KIND:kind,SOURCE_PDFJS:pdfjs},stdio:['pipe','pipe','pipe']});
    let out=Buffer.alloc(0);const timer=setTimeout(()=>child.kill('SIGKILL'),10000);
    child.stdout.on('data',(data:Buffer)=>{out=Buffer.concat([out,data]);if(out.length>1024*1024)child.kill('SIGKILL');});
    child.stderr.resume();child.stdin.on('error',()=>{});child.on('error',()=>reject(AppError.unavailable('Document extraction is unavailable.')));
    child.on('close',()=>{clearTimeout(timer);try{const result=JSON.parse(out.toString());if(typeof result.text==='string')resolve(result.text);else reject(AppError.badRequest(result.error??'Document extraction failed.'));}catch{reject(AppError.badRequest('Document extraction exceeded its resource limits.'));}});
    child.stdin.end(bytes);
  });}finally{activeParsers--;}
}
export async function extractDocument(bytes:Buffer,mime:string,name:string){
  validateDocument(bytes,mime,name);
  const text=mime==='application/pdf'||mime===docxMime?await isolated(bytes,mime==='application/pdf'?'pdf':'docx'):new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(text.length>200000)throw AppError.badRequest('Extracted text exceeds 200,000 characters.');
  const sections:SourceSection[]=[];
  const groups=mime==='application/pdf'?text.split('\f'):text.split(/\n\s*\n/);
  groups.forEach((part,index)=>{const clean=part.trim();if(clean)sections.push({id:`section-${index+1}`,locator:`${mime==='application/pdf'?'Page':'Paragraph'} ${index+1}`,text:clean});});
  if(!sections.length)throw AppError.badRequest('No extractable text was found. OCR is not available for scanned documents.');
  if(sections.length>500)throw AppError.badRequest('Document exceeds 500 text sections.');
  return {sections,sha256:createHash('sha256').update(bytes).digest('hex'),parserVersion:'source-v1',textLength:text.length};
}
export function htmlToText(html:string){return html.replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<\/(p|div|article|section|h[1-6]|li)>/gi,'\n\n').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/[ \t]+/g,' ').trim();}
