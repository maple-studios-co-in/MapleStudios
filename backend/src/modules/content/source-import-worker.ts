// Runs in a disposable child with a bounded heap, output, input, and wall time.
// DOCX is read in memory: no archive entry is written to disk or executed.
export const sourceWorker = String.raw`
const {inflateRawSync}=require('node:zlib');
let chunks=[],bytes=0;
process.stdin.on('data',c=>{bytes+=c.length;if(bytes>11*1024*1024)process.exit(2);chunks.push(c)});
process.stdin.on('end',async()=>{try{
 const b=Buffer.concat(chunks);let text='';
 if(process.env.SOURCE_KIND==='pdf'){
  console.log=(...args)=>console.error(...args);
  const {getDocument}=await import(process.env.SOURCE_PDFJS);
  const task=getDocument({data:new Uint8Array(b),isEvalSupported:false,useWorkerFetch:false,disableFontFace:true,useSystemFonts:false,useWasm:false,enableXfa:false,stopAtErrors:true,disableAutoFetch:true,disableStream:true,maxImageSize:1,verbosity:0});
  const document=await task.promise;
  try{
   if(document.numPages>50)throw Error('PDF exceeds the 50 page limit.');
   const pages=[];let total=0;
   for(let i=1;i<=document.numPages;i++){
    const page=await document.getPage(i),content=await page.getTextContent();
    const pageText=content.items.map(item=>typeof item.str==='string'?item.str+(item.hasEOL?'\n':' '):'').join('').trim();
    total+=pageText.length;if(total>200000)throw Error('Extracted text exceeds 200,000 characters.');
    pages.push(pageText);page.cleanup();
   }
   text=pages.join('\f');
   if(!text.trim())throw Error('This PDF has no extractable text. OCR is not available; upload a text-based document.');
  }finally{await task.destroy();}
 }else{
  let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50){end=i;break;}
  if(end<0)throw Error('Invalid DOCX archive.');
  const count=b.readUInt16LE(end+10),cdSize=b.readUInt32LE(end+12),start=b.readUInt32LE(end+16);
  if(b.readUInt16LE(end+4)||b.readUInt16LE(end+6)||count>500||start+cdSize>end)throw Error('Unsupported or oversized DOCX archive.');
  let p=start,total=0,document,types;const names=new Set();
  for(let i=0;i<count;i++){
   if(p+46>b.length||b.readUInt32LE(p)!==0x02014b50)throw Error('Invalid DOCX directory.');
   const flags=b.readUInt16LE(p+8),method=b.readUInt16LE(p+10),compressed=b.readUInt32LE(p+20),size=b.readUInt32LE(p+24),n=b.readUInt16LE(p+28),extra=b.readUInt16LE(p+30),comment=b.readUInt16LE(p+32),offset=b.readUInt32LE(p+42);
   const name=b.toString('utf8',p+46,p+46+n);p+=46+n+extra+comment;total+=size;
   if(names.has(name)||name.includes('..')||name.startsWith('/')||name.includes('\\')||flags&1||![0,8].includes(method)||total>20*1024*1024||size>4*1024*1024||/vbaProject|\.bin$|activeX|embeddings/i.test(name))throw Error('DOCX contains unsupported active content or exceeds extraction limits.');
   names.add(name);
   if(offset+30>b.length||b.readUInt32LE(offset)!==0x04034b50)throw Error('Invalid DOCX entry.');
   const data=offset+30+b.readUInt16LE(offset+26)+b.readUInt16LE(offset+28);
   if(data+compressed>start)throw Error('Invalid DOCX entry size.');
   if(name==='word/document.xml'||name==='[Content_Types].xml'){
    const raw=method===8?inflateRawSync(b.subarray(data,data+compressed),{maxOutputLength:4*1024*1024}):b.subarray(data,data+compressed);
    if(raw.length!==size)throw Error('DOCX size mismatch.');
    const xml=raw.toString('utf8');if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML entities are not supported.');
    if(name==='word/document.xml')document=xml;else types=xml;
   }
  }
  if(!document||!types||!/wordprocessingml.document.main\+xml/.test(types)||/macroEnabled/i.test(types))throw Error('Expected a macro-free DOCX document.');
  const decode=s=>s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'");
  text=[...document.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(m=>[...m[1].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(t=>decode(t[1])).join('')).join('\n\n');
 }
 if(text.length>200000)throw Error('Extracted text exceeds 200,000 characters.');
 process.stdout.write(JSON.stringify({text}));
}catch(e){process.stdout.write(JSON.stringify({error:e.message}));process.exitCode=1;}});
`;
