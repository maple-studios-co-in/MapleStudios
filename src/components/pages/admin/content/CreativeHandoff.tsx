"use client";
import {fileStem} from "./studio/file-names";
import {useEffect,useState,useRef} from 'react';
import { linkText } from "./studio/editor-theme";
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {contentApi,type Channel} from './api';
import {selectClass} from './studio/types';
import type {ConnectorStatus} from '../settings/CreativeConnectors';
type Link={provider:'canva'|'figma'|'adobe';url:string;sourceRevision:number;stale:boolean;updatedAt:string;version:number};
type Links={revision:number;links:Link[];canEdit:boolean;canDownload:boolean};
// `reconnect`: Figma rejected the stored token. `frameRender` is present only when the deployment has switched frame rendering on.
type FigmaStatus={configured:boolean;connected:boolean;reconnect?:boolean;frameRender?:{enabled:boolean;granted:boolean}};
type AdobeEditor={editor:{create:(doc:unknown,app:unknown,exports:unknown)=>void}};
let adobePromise:Promise<AdobeEditor>|undefined;let adobeIdentity='';
async function adobe(clientId:string,appName:string){
 const identity=clientId+':'+appName;if(adobePromise&&adobeIdentity!==identity)throw Error('Adobe settings changed. Reload this page before opening the editor.');
 if(!adobePromise){adobeIdentity=identity;adobePromise=new Promise<void>((resolve,reject)=>{const script=document.createElement('script');script.src='https://cc-embed.adobe.com/sdk/v4/CCEverywhere.js';script.onload=()=>resolve();script.onerror=()=>{script.remove();reject(Error('Adobe could not load. Check your connection.'));};document.head.append(script);}).then(async()=>{const sdk=(window as unknown as {CCEverywhere?:{initialize:(host:unknown,config:unknown)=>Promise<AdobeEditor>}}).CCEverywhere;if(!sdk)throw Error('Adobe editor is unavailable.');return sdk.initialize({clientId,appName},{loginMode:'delayed'});}).catch(e=>{adobePromise=undefined;throw e;});}return adobePromise;
}
type Props={projectId:string;itemId:string;revision:number;channel:Channel;resetKey?:number;onSaved?:(notice?:string)=>void|Promise<void>;disabled?:boolean;reportDirty?:(section:string,dirty:boolean)=>void;onBusy?:(busy:boolean)=>void};
type PrivateDesign={name?:string;title?:string;lastModified?:string;updatedAt?:number;editorType?:string;pageCount?:number};
type ExportJob={jobId:string;format?:string;createdAt?:string};
type ImportStatus={status:'in_progress'}|{status:'failed';message:string}|({status:'success';notes:string[];designs?:number}&Links);
const attachableFormats=['png','jpg','pdf'];
// Text edited in Canva, read back for the saved slides. `changes` is present once Canva's file has been read.
type ReturnChange={slide:number;slideId:string;field:'heading'|'body'|'footer'|'spec'|'button';from:string;to:string};
type ReturnStatus={status:'in_progress'}|{status:'failed';message:string}|{status:'ready';changes:ReturnChange[];notes:string[];digest:string};
type TextReturn={jobId:string;changes?:ReturnChange[];notes?:string[];digest?:string};
const returnFields={heading:'Heading',body:'Body',footer:'Footer',spec:'Spec line',button:'Button'};
const providerNames={canva:'Canva',figma:'Figma',adobe:'Adobe'};
/**
 * The action exists only where the deployment has switched it on, for a person who may edit the draft,
 * has their own Canva connection and is looking at a draft with a linked Canva design.
 */
export function offersCanvaTextReturn(config:ConnectorStatus|undefined,canvaLink:Link|undefined,data:Links|undefined){return !!(config?.canva.editableReturn&&config.canva.connected&&canvaLink&&data?.canEdit);}
/** The same person without a Canva connection is told what is missing. There is no action to press until they connect. */
export function needsCanvaForTextReturn(config:ConnectorStatus|undefined,canvaLink:Link|undefined,data:Links|undefined){return !!(config?.canva.editableReturn&&!config.canva.connected&&canvaLink&&data?.canEdit);}
type ReturnProps={textReturn?:TextReturn;disabled:boolean;onRead:()=>void;onCheck:()=>void;onApply:()=>void;
 /** What the last request in this section said, shown here rather than at the top of the panel. */
 error?:string;notice?:string;
 /** The result of the last apply. It outlives the reload that follows a save. */
 outcome?:string;
 /** Which request of this section is running, if any. */
 running?:'read'|'check'|'apply'};
export function CanvaTextReturn({textReturn,disabled,onRead,onCheck,onApply,error,notice,outcome,running}:ReturnProps){
 const count=textReturn?.changes?.length??0;
 return <div className="space-y-2 border-t pt-3">
    <p className="text-sm font-medium">Bring text edits back from Canva</p>
    <p className="text-xs text-muted-foreground">For a design made with “Send saved deck to Canva”. Maple asks Canva for a PowerPoint copy of the linked design, using your own Canva connection, reads the text out of it and shows you what would change in the saved slides. Nothing is saved until you apply it.</p>
    <p className="text-xs text-muted-foreground">Only text comes back: headings, body text, list items, comparison columns, footers, spec lines and button labels. Images, colours, fonts, moved or resized boxes, new text boxes and anything else made in Canva stay in Canva. Pages added, removed or reordered in Canva, text deleted in Canva, and a deck edited here since it was sent are refused, and nothing changes.</p>
    <div className="flex flex-wrap gap-2">
     <Button type="button" size="sm" variant={count?'outline':'default'} disabled={disabled} onClick={onRead}>{running==='read'?'Reading text from Canva…':count?'Read text from Canva again':'Read text from Canva'}</Button>
     {textReturn&&!textReturn.changes&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onCheck}>{running==='check'?'Checking…':'Check Canva text'}</Button>}
    </div>
    {error&&<div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
     <p className="text-sm font-medium text-destructive">Nothing was brought back, and the saved slides are unchanged.</p>
     <p className="max-w-prose text-sm leading-6">{error}</p>
    </div>}
    {notice&&<p role="status" className="max-w-prose text-sm leading-6">{notice}</p>}
    {outcome&&!error&&<div role="status" className="space-y-1 rounded-lg bg-accent p-3 text-accent-foreground">
     <p className="text-sm font-medium">Saved to the slides</p>
     <p className="max-w-prose text-sm leading-6">{outcome}</p>
     <p className="text-xs">The carousel designer now shows the new text. To bring back later edits, read the text from Canva again.</p>
    </div>}
    {textReturn?.changes&&textReturn.changes.length>0&&<div className="space-y-3 rounded-lg bg-muted/40 p-3 text-sm">
     <p className="font-medium">{textReturn.changes.length} text {textReturn.changes.length===1?'change':'changes'} from Canva</p>
     <ul className="space-y-2">{textReturn.changes.map(change=><li key={`${change.slideId}:${change.field}`}>
      <span className="text-xs font-medium">Slide {change.slide} · {returnFields[change.field]}</span>
      <span className="block whitespace-pre-wrap text-xs text-muted-foreground line-through">{change.from}</span>
      <span className="block whitespace-pre-wrap text-xs">{change.to}</span>
     </li>)}</ul>
     {textReturn.notes?.map(note=><p key={note} className="text-xs text-muted-foreground">{note}</p>)}
     <div><Button type="button" size="sm" disabled={disabled} onClick={onApply}>{running==='apply'?'Applying…':`Apply ${textReturn.changes.length===1?'this change':`these ${textReturn.changes.length} changes`} to the saved slides`}</Button></div>
    </div>}
 </div>;
}
// Typed links survive unrelated saves. Private provider results still reset on every revision.
export default function CreativeHandoff(props:Props){return <HandoffDraft key={`${props.projectId}:${props.itemId}:${props.channel}:${props.resetKey??0}`} {...props}/>;}
function HandoffDraft(props:Props){
 const [provider,setProvider]=useState<Link['provider']>('canva'),[url,setUrl]=useState('');
 // A save gives the draft a new revision and the panel below starts again. Whether it is open, and what
 // the last text return did, are kept here so the person is left where they were, looking at the result.
 const [open,setOpen]=useState(false),[returned,setReturned]=useState('');
 const {reportDirty}=props;
 useEffect(()=>{reportDirty?.('handoff',!!url);},[url,reportDirty]);
 useEffect(()=>()=>reportDirty?.('handoff',false),[reportDirty]);
 return <Handoff key={props.revision} {...props} provider={provider} setProvider={setProvider} url={url} setUrl={setUrl} open={open} setOpen={setOpen} returned={returned} setReturned={setReturned}/>;
}
function Handoff({projectId,itemId,revision,channel,disabled=false,onBusy,onSaved,provider,setProvider,url,setUrl,open,setOpen,returned,setReturned}:Props&{provider:Link['provider'];setProvider:(value:Link['provider'])=>void;url:string;setUrl:(value:string)=>void;open:boolean;setOpen:(value:boolean)=>void;returned:string;setReturned:(value:string)=>void}){
 const base=`/projects/${projectId}/items/${itemId}`;
 const createRequest=useRef<string|null>(null),epoch=useRef({active:true});
 const [data,setData]=useState<Links>(),[config,setConfig]=useState<ConnectorStatus>(),[figma,setFigma]=useState<FigmaStatus|null>();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 // Messages about bringing text back are shown beside that action, which sits far below the top of the panel.
 const [said,setSaid]=useState<'panel'|'return'>('panel'),[running,setRunning]=useState<'read'|'check'|'apply'>();
 const [privateDesign,setPrivateDesign]=useState<{provider:'canva'|'figma';value:PrivateDesign}>();
 const [job,setJob]=useState<ExportJob>(),[jobStatus,setJobStatus]=useState(''),[downloads,setDownloads]=useState<string[]>([]),[format,setFormat]=useState(channel==='instagram'?'jpg':'png');
 const [importJob,setImportJob]=useState<string>();
 const [textReturn,setTextReturn]=useState<TextReturn>();
 const canvaLink=data?.links.find(link=>link.provider==='canva'),figmaLink=data?.links.find(link=>link.provider==='figma');
 useEffect(()=>{const active={active:true};epoch.current=active;
  void contentApi<Links>(base+'/handoffs').then(links=>{if(active.active)setData(links);}).catch(e=>{if(active.active)setError(e.message);});
  void contentApi<ConnectorStatus>('/studio/connectors').then(settings=>{if(active.active)setConfig(settings);}).catch(e=>{if(active.active)setError(e.message);});
  // The Figma status is advisory here: if it cannot be read, leave the check enabled and let the request explain.
  void contentApi<FigmaStatus>('/studio/connectors/figma').then(status=>{if(active.active)setFigma(status);}).catch(()=>{if(active.active)setFigma(null);});
  return()=>{active.active=false;};
 },[base]);
 useEffect(()=>{let live=true;setJob(undefined);setDownloads([]);setJobStatus('');
  if(canvaLink?.url&&data?.canDownload)void contentApi<{job:ExportJob|null}>(base+'/canva/exports').then(result=>{if(live&&result.job){setJob(result.job);setJobStatus('saved');}}).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[base,canvaLink?.version,canvaLink?.url,data?.canDownload]);
 // A deck import that was still running when this panel last closed can be picked up again.
 useEffect(()=>{let live=true;
  if(data?.canEdit&&config?.canva.connected)void contentApi<{job:{jobId:string}|null}>(base+'/canva/imports').then(result=>{if(live&&result.job)setImportJob(current=>current??result.job!.jobId);}).catch(()=>{});
  return()=>{live=false;};
 },[base,data?.canEdit,config?.canva.connected]);
 async function action(work:(current:()=>boolean)=>Promise<void>,step?:'read'|'check'|'apply'){if(busy||disabled)return;const active=epoch.current;setBusy(true);onBusy?.(true);setError('');setNotice('');setSaid(step?'return':'panel');setRunning(step);try{await work(()=>active.active);}catch(e){if(active.active){setError(e instanceof Error?e.message:'Could not complete this action.');setNotice('');}}finally{if(active.active){setBusy(false);setRunning(undefined);onBusy?.(false);}}}
 async function refresh(){await action(async current=>{const [links,settings,figmaStatus]=await Promise.all([contentApi<Links>(base+'/handoffs'),contentApi<ConnectorStatus>('/studio/connectors'),contentApi<FigmaStatus>('/studio/connectors/figma').catch(()=>null)]);if(current()){setData(links);setConfig(settings);setFigma(figmaStatus);setPrivateDesign(undefined);setNotice('Connections and saved design links refreshed.');}});}
 async function inspect(tool:'canva'|'figma'){await action(async current=>{setPrivateDesign(undefined);const result=await contentApi<PrivateDesign>(base+(tool==='canva'?'/canva/design':'/figma/file'));if(current())setPrivateDesign({provider:tool,value:result});});}
 async function checkExport(){if(!job)return;await action(async current=>{setDownloads([]);const result=await contentApi<{status:string;urls:string[];message?:string}>(base+'/canva/exports/'+encodeURIComponent(job.jobId));if(current()){setDownloads(result.urls);setJobStatus(result.status);setNotice(result.status==='success'?(job.format&&attachableFormats.includes(job.format)?'Export ready. Attach it to this draft, or download it.':'Export ready. Download it, then upload it to this draft.'):result.status==='failed'?result.message??'Canva could not export this design. Open it in Canva, then request a new export.':'Canva is still exporting. Check again shortly.');}});}
 async function followImport(jobId:string,current:()=>boolean){
  for(let attempt=0;attempt<8;attempt++){
   await new Promise(resolve=>setTimeout(resolve,3000));if(!current())return;
   const result=await contentApi<ImportStatus>(base+'/canva/imports/'+encodeURIComponent(jobId),'POST',{});if(!current())return;
   if(result.status==='failed'){setImportJob(undefined);throw Error(result.message);}
   if(result.status==='success'){const {status:_status,notes,designs,...links}=result;void _status;setData(links);setImportJob(undefined);setPrivateDesign(undefined);setNotice(['Deck sent to Canva as an editable design and linked here. Open it to refine the layout; Canva may substitute fonts and shift spacing slightly.',...(designs?[`Canva split the deck into ${designs} designs; the first one is linked.`]:[]),...notes].join(' '));return;}
  }
  setNotice('Canva is still building the design. Check the import again in a moment.');
 }
 async function sendDeck(){
  if(canvaLink&&!window.confirm('Send the saved deck to Canva as a new design?\n\nIt replaces the Canva link on this draft. The design linked now stays in your Canva account.'))return;
  await action(async current=>{const started=await contentApi<{jobId:string}>(base+'/canva/imports','POST',{revision,requestId:crypto.randomUUID()});if(!current())return;setImportJob(started.jobId);setNotice('Deck sent. Canva is building the editable design.');await followImport(started.jobId,current);});
 }
 async function attachExport(){if(!job)return;await action(async current=>{const result=await contentApi<{attached:number}>(base+'/canva-export-attachments','POST',{revision,channel,jobId:job.jobId});if(!current())return;const message=`${result.attached} ${result.attached===1?'file':'files'} from Canva attached to the ${channel} draft. Review them under Review assets.`;setNotice(message);await onSaved?.(message);});}
 async function followReturn(jobId:string,current:()=>boolean){
  try{
   for(let attempt=0;attempt<8;attempt++){
    await new Promise(resolve=>setTimeout(resolve,3000));if(!current())return;
    const result=await contentApi<ReturnStatus>(base+'/canva/returns/'+encodeURIComponent(jobId));if(!current())return;
    if(result.status==='failed')throw Error(result.message);
    if(result.status==='ready'){setTextReturn({jobId,changes:result.changes,notes:result.notes,digest:result.digest});setNotice(result.changes.length?'Canva’s text was read. Check the changes below; nothing is saved until you apply them.':'The text in Canva matches the saved slides. There is nothing to bring back.');return;}
   }
   setNotice('Canva is still preparing the file. Check again in a moment.');
  }catch(e){if(current())setTextReturn(undefined);throw e;}
 }
 async function readCanvaText(){if(!canvaLink)return;await action(async current=>{setTextReturn(undefined);setReturned('');const started=await contentApi<{jobId:string}>(base+'/canva/returns','POST',{revision,linkVersion:canvaLink.version});if(!current())return;setTextReturn({jobId:started.jobId});setNotice('Asked Canva for the design’s text.');await followReturn(started.jobId,current);},'read');}
 async function applyCanvaText(){if(!textReturn?.digest)return;await action(async current=>{const result=await contentApi<{applied:number;notes:string[]}>(base+'/canva/returns/'+encodeURIComponent(textReturn.jobId),'POST',{revision,digest:textReturn.digest});if(!current())return;const message=[`${result.applied} text ${result.applied===1?'change':'changes'} from Canva applied to the saved slides. The edited slides are protected from AI edits. Images, colours and layout were not changed.`,...result.notes].join(' ');setTextReturn(undefined);setReturned(message);await onSaved?.(message);},'apply');}
 async function downloadFigma(){await action(async current=>{const value=await contentApi<{revision:number;title?:string;slides:unknown[]}>(base+'/studio/export');if(!current())return;if(value.revision!==revision)throw Error('This creative changed. Reload before exporting.');if(value.slides.length<2)throw Error('Create and save at least two carousel slides before exporting an editable Figma deck.');const objectUrl=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download=`${fileStem(value.title??'')}-figma.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);setNotice('Editable deck downloaded. Import it with the Maple Content plugin in Figma.');});}
 async function attachFigmaFrames(){await action(async current=>{const result=await contentApi<{attached:number;skippedVideo:number}>(base+'/figma-frame-attachments','POST',{revision,channel,format:channel==='instagram'?'jpg':'png'});if(!current())return;const message=`${result.attached} ${result.attached===1?'frame':'frames'} from Figma attached to the ${channel} draft. Review them under Review assets.${result.skippedVideo?` ${result.skippedVideo} video ${result.skippedVideo===1?'slide was':'slides were'} left out; attach the original video from Carousel Studio.`:''}`;setNotice(message);await onSaved?.(message);});}
 return <details className="rounded-xl border bg-card p-4" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer text-sm font-semibold">Edit with Canva, Figma or Adobe</summary>
  <div className="mt-4 space-y-4 [&_button]:h-auto [&_button]:min-h-8 [&_button]:max-w-full [&_button]:py-1.5 [&_button]:text-left [&_button]:whitespace-normal">
   <label className="grid gap-2 text-sm font-medium sm:max-w-xs">Design tool
     <select className={selectClass} disabled={disabled||busy} value={provider}
       onChange={e=>{if(url.trim()&&!window.confirm("Discard this unsaved design link and switch tools?"))return;setUrl("");setProvider(e.target.value as Link['provider']);setPrivateDesign(undefined);setError("");setNotice("");}}>
       <option value="canva">Canva</option><option value="figma">Figma</option><option value="adobe">Adobe Express</option>
     </select>
   </label>
   <p className="text-xs leading-5 text-muted-foreground">Link a design to this {channel} draft or start one below. Collaborators can see saved links. Access to the file still depends on its sharing settings.</p>
   {error&&said==='panel'&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   {notice&&said==='panel'&&<p role="status" className="text-sm">{notice}</p>}
   <div className="flex flex-wrap items-center gap-2">
    <a className={`text-xs underline ${linkText}`} href="/admin/connections" target="_blank" rel="noopener noreferrer">My connections (new tab)</a>
    <Button type="button" size="sm" variant="ghost" disabled={disabled||busy} onClick={()=>void refresh()}>Refresh connections and links</Button>
    {provider==='canva'&&<><span className="text-xs text-muted-foreground">Canva: {config?config.canva.connected?'connected':config.canva.configured?'connect your account':'app setup required':'checking connection'}</span></>}
    {provider==='figma'&&<><span className="text-xs text-muted-foreground">Figma: {figma?figma.connected?'connected':figma.reconnect?'reconnect your account':figma.configured?'connect your account':'app setup required':figma===null?'status unavailable':'checking connection'}</span></>}
   </div>
   <fieldset disabled={disabled||busy||!data?.canEdit} className="grid gap-2 sm:grid-cols-[1fr_auto]">

    <Input aria-label="Design URL" type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="Paste an existing design link"/>
    <Button type="button" variant="outline" disabled={!url} onClick={()=>void action(async current=>{const links=await contentApi<Links>(base+'/handoffs','PUT',{revision,provider,url,linkVersion:data?.links.find(l=>l.provider===provider)?.version??0});if(current()){setData(links);setUrl('');setPrivateDesign(undefined);setNotice('Design link saved.');}})}>Save link</Button>
   </fieldset>
   {data?.links.filter(link=>link.provider===provider).map(link=><div key={link.provider} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
    <Badge variant="secondary">{providerNames[link.provider]}</Badge><a href={link.url} target="_blank" rel="noopener noreferrer" className={`text-sm underline ${linkText}`}>Open design</a>
    {link.provider!=='adobe'&&<Button type="button" size="sm" variant="outline" disabled={disabled||busy||(link.provider==='canva'&&!config?.canva.connected)||(link.provider==='figma'&&!!figma&&!figma.connected)} onClick={()=>void inspect(link.provider as 'canva'|'figma')}>Check with my {link.provider==='canva'?'Canva':'Figma'} account</Button>}
    {link.stale&&<span className="text-xs text-muted-foreground">Content has changed since this design was linked. Review the design against the latest draft.</span>}
   </div>)}
   {privateDesign&&<div className="rounded-lg bg-muted/40 p-3 text-sm" role="status">
    <p className="font-medium">{privateDesign.value.title??privateDesign.value.name??'Untitled design'}</p>
    <p className="mt-1 text-xs text-muted-foreground">{privateDesign.value.editorType??privateDesign.provider}{privateDesign.value.pageCount!==undefined?` · ${privateDesign.value.pageCount} pages`:''}{privateDesign.value.updatedAt?` · Updated ${new Date(privateDesign.value.updatedAt*1000).toLocaleString()}`:privateDesign.value.lastModified?` · Updated ${new Date(privateDesign.value.lastModified).toLocaleString()}`:''}</p>
    <p className="mt-1 text-xs text-muted-foreground">Read using your account. These details are not saved or shared with other members.</p>
   </div>}
   <div className="space-y-2 border-t pt-3">
    <p className="text-sm font-medium">Start an editable design</p>
    <div className="flex flex-wrap gap-2">
     {provider==='canva'&&<><Button type="button" size="sm" disabled={disabled||busy||!data?.canEdit||!config?.canva.connected} onClick={()=>void sendDeck()}>Send saved deck to Canva</Button>
     <Button type="button" size="sm" variant="outline" disabled={disabled||busy||!data?.canEdit||!config?.canva.connected} onClick={()=>void action(async current=>{const links=await contentApi<Links>(base+'/canva/designs','POST',{revision,requestId:createRequest.current??(createRequest.current=crypto.randomUUID())});if(current()){setData(links);setPrivateDesign(undefined);createRequest.current=null;setNotice('Blank Canva design created. Open it to add your content; Canva removes unedited blank designs after seven days.');}})}>Create blank Canva design</Button>
     {importJob&&<Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={()=>void action(current=>followImport(importJob,current))}>Check Canva import</Button>}</>}
     {provider==='figma'&&<><Button type="button" size="sm" variant="outline" disabled={disabled||busy||!data?.canDownload} onClick={()=>void downloadFigma()}>Download editable Figma deck</Button>
     <a href="/downloads/maple-content-figma.zip" download className={`inline-flex items-center px-2 text-xs underline ${linkText}`}>Figma plugin</a></>}
     {provider==='adobe'&&<Button type="button" size="sm" variant="outline" disabled={disabled||busy||!data?.canEdit||!config?.adobe.enabled} onClick={()=>void action(async current=>{if(!config)return;const sdk=await adobe(config.adobe.clientId,config.adobe.appName);if(current())sdk.editor.create({canvasSize:{width:1080,height:format==='mp4'?1920:1350}},{callbacks:{onError:()=>setError('Adobe could not open this editor. Check app approval and allowed domains.'),onCancel:()=>setNotice('Adobe editor closed.')}},[{id:'download',label:'Download',action:{target:'download'},style:{uiType:'button'}}]);})}>Open Adobe Express</Button>}
    </div>
    {provider==='canva'&&<>{config&&!config.canva.connected&&data?.canEdit&&<p className="text-xs text-muted-foreground">The Canva actions need your own Canva account. Connect it in My connections, then refresh here.</p>}</>}
    {provider==="adobe"&&config&&!config.adobe.enabled&&<p className="text-xs text-muted-foreground">Adobe Express is not set up for this workspace yet.</p>}
    {provider==='canva'&&<><p className="text-xs text-muted-foreground">Sending the deck copies this draft’s saved carousel text, colours and still images to your own Canva account as a new editable design, and links it here. Nothing is sent until you choose it. Canva may substitute fonts; video slides are left for you to place.</p></>}
    {provider==='figma'&&<><p className="text-xs text-muted-foreground">The Figma deck contains saved carousel text, colours and supported layouts as editable layers. Install the plugin from its included README and import the JSON. Return supported edits through Carousel Studio’s Figma import; upload finished frame exports separately. Images and video need manual placement. Connecting Figma enables file checks; it does not write designs.</p></>}
   </div>
   {provider==='figma'&&figma?.frameRender?.enabled&&figmaLink&&data?.canEdit&&<div className="space-y-2 border-t pt-3">
    <p className="text-sm font-medium">Attach finished frames from Figma</p>
    <p className="text-xs text-muted-foreground">Maple asks Figma to render the slide frames you returned with the Maple Content plugin, using your own Figma connection, and adds them to this draft’s review assets. Frames are requested only when you choose this. Video slides are left out.</p>
    {figma.frameRender.granted?<div><Button type="button" size="sm" disabled={disabled||busy} onClick={()=>void attachFigmaFrames()}>Attach Figma frames to the {channel} draft</Button></div>:<p className="text-xs text-muted-foreground">Reconnect Figma in My connections to allow this. Your existing connection only reads file names and update times.</p>}
   </div>}
   {provider==='canva'&&offersCanvaTextReturn(config,canvaLink,data)&&<CanvaTextReturn textReturn={textReturn} disabled={disabled||busy} running={running} error={said==='return'?error:''} notice={said==='return'?notice:''} outcome={returned} onRead={()=>void readCanvaText()} onCheck={()=>{if(textReturn)void action(current=>followReturn(textReturn.jobId,current),'check');}} onApply={()=>void applyCanvaText()}/>}
   {provider==='canva'&&needsCanvaForTextReturn(config,canvaLink,data)&&<div className="space-y-2 border-t pt-3">
    <p className="text-sm font-medium">Bring text edits back from Canva</p>
    <p className="text-xs text-muted-foreground">Connect your own Canva account in My connections to read this design’s text back into the saved slides. The link on this draft stays as it is.</p>
   </div>}
   {provider==='canva'&&config?.canva.connected&&canvaLink&&data?.canDownload&&<div className="space-y-2 border-t pt-3">
    <p className="text-sm font-medium">Export from Canva</p>
    <p className="text-xs text-muted-foreground">Regular quality, all pages. Canva plan limits and element licenses still apply. Download links expire within 24 hours. Attach a finished PNG, JPG or PDF export to this draft here, or download it and upload it yourself.{channel==='instagram'?' Instagram carousels need JPG.':''}</p>
    <div className="flex flex-wrap gap-2">
     <select aria-label="Canva export format" disabled={disabled||busy} className={selectClass+" max-w-28"} value={format} onChange={e=>setFormat(e.target.value)}><option value="png">PNG</option><option value="jpg">JPG</option><option value="mp4">MP4</option><option value="pdf">PDF</option></select>
     <Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void action(async current=>{const result=await contentApi<ExportJob>(base+'/canva/exports','POST',{format,revision,linkVersion:canvaLink.version});if(current()){setJob({...result,format});setJobStatus('in_progress');setDownloads([]);setNotice('Export requested. Check its status in a moment.');}})}>Request {job?'new ':''}Canva export</Button>
     {job&&<Button type="button" variant="outline" disabled={disabled||busy} onClick={()=>void checkExport()}>Check {job.format?.toUpperCase()} export</Button>}
    </div>
    {jobStatus==='saved'&&<p className="text-xs text-muted-foreground">Your most recent export for this saved draft is available to check.</p>}
    {jobStatus==='success'&&downloads.length>0&&data?.canEdit&&job?.format&&attachableFormats.includes(job.format)&&<div><Button type="button" size="sm" disabled={disabled||busy} onClick={()=>void attachExport()}>Attach {downloads.length===1?'this file':`these ${downloads.length} files`} to the {channel} draft</Button></div>}
    {downloads.map((link,i)=><a key={link} href={link} target="_blank" rel="noopener noreferrer" className={`mr-3 text-sm underline ${linkText}`}>Download {i+1}</a>)}
   </div>}
  </div>
 </details>;
}
