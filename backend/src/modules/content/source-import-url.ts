import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { AppError } from '../../lib/AppError.js';

export function publicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a=0,b=0,c=0] = address.split('.').map(Number);
    return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||b===2||(b===88&&c===99)))||(a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));
  }
  // Only global unicast; deny IPv4 translation/tunnels and documentation ranges.
  if (isIP(address) !== 6) return false;
  const normalized=new URL(`https://[${address}]/`).hostname.slice(1,-1).toLowerCase();
  const parts=normalized.split(':');
  return /^[23][0-9a-f]{3}:/.test(normalized) && !(parts[0]==='2001'&&(parseInt(parts[1]||'0',16)<0x200||parts[1]==='db8')) && !/^(2002:|3fff:)/.test(normalized);
}
export function validateSourceUrl(raw: string): URL {
  let url: URL;
  try { url=new URL(raw); } catch { throw AppError.badRequest('Enter a public HTTPS URL.'); }
  const host=url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  if (raw.length>2000||url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443')||!host.includes('.')||host.endsWith('.')||host==='localhost'||/\.(localhost|local|internal|test|invalid)$/.test(host)||(isIP(host)&&!publicAddress(host))) throw AppError.badRequest('Only public HTTPS URLs on port 443 can be imported.');
  if (['docs.google.com','drive.google.com'].includes(host)) throw AppError.badRequest('Export this document as PDF or DOCX and upload it. Private Google documents require an authorized Drive connection.');
  url.hash='';return url;
}
type Address={address:string;family:number};
export async function fetchPublicSource(raw:string,deps:{lookup?:(host:string)=>Promise<Address[]>}={}) {
  let url=validateSourceUrl(raw);
  const deadline=Date.now()+15000;
  for(let redirects=0;redirects<=3;redirects++) {
    const remaining=()=>Math.max(1,deadline-Date.now());
    if(Date.now()>=deadline)throw AppError.badRequest('Source download timed out.');
    const addresses=await Promise.race([(deps.lookup??(host=>lookup(host,{all:true})))(url.hostname),new Promise<never>((_,reject)=>{const timer=setTimeout(()=>reject(AppError.badRequest('Source lookup timed out.')),remaining());timer.unref();})]);
    if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw AppError.badRequest('The source must resolve only to public network addresses.');
    const pinned=addresses[0]!;
    const result=await new Promise<{redirect?:string;body:Buffer;mime:string}>((resolve,reject)=>{
      const req=request(url,{agent:false,timeout:remaining(),headers:{'User-Agent':'MapleSourceImport/1.0','Accept':'text/html,text/plain,application/pdf','Accept-Encoding':'identity'},lookup:(_hostname,options,callback)=>{
        // Never resolve DNS again between validation and connection (including all:true).
        if(typeof options==='object'&&options.all)callback(null,[pinned] as never);
        else callback(null,pinned.address,pinned.family);
      }},res=>{
        if([301,302,303,307,308].includes(res.statusCode??0)){res.destroy();resolve({redirect:res.headers.location,body:Buffer.alloc(0),mime:''});return;}
        if(res.statusCode!==200){res.destroy();reject(AppError.badRequest('The URL could not be downloaded. Use an accessible public page.'));return;}
        if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();reject(AppError.badRequest('Compressed HTTP sources are not supported. Upload the document instead.'));return;}
        const mime=(res.headers['content-type']??'').split(';')[0]!.toLowerCase();
        if(!['text/html','text/plain','text/markdown','application/pdf'].includes(mime)){res.destroy();reject(AppError.badRequest('This URL does not return a supported document or web page.'));return;}
        const chunks:Buffer[]=[];let size=0;
        res.on('data',(part:Buffer)=>{size+=part.length;if(size>5*1024*1024){res.destroy(AppError.badRequest('The source exceeds the 5 MiB URL limit.'));return;}chunks.push(part);});
        res.on('error',reject);res.on('end',()=>resolve({body:Buffer.concat(chunks),mime}));
      });
      const timer=setTimeout(()=>req.destroy(AppError.badRequest('Source download timed out.')),remaining());timer.unref();
      req.on('close',()=>clearTimeout(timer));req.on('timeout',()=>req.destroy(AppError.badRequest('Source download timed out.')));req.on('error',reject);req.end();
    });
    if(result.redirect){if(redirects===3)throw AppError.badRequest('Too many URL redirects.');url=validateSourceUrl(new URL(result.redirect,url).href);continue;}
    if(!result.body.length)throw AppError.badRequest('The source is empty.');
    return {...result,url:url.href};
  }
  throw AppError.badRequest('Unable to import this source.');
}
