"use client";

import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {Check,ExternalLink,Link2,LoaderCircle,LockKeyhole,Unplug} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Input} from '@/components/ui/input';
import {contentApi} from '../content/api';
import type {ConnectorStatus} from './CreativeConnectors';
import {useCreativeDirty} from './creative-edit-context';
import {VideoConnectionCard} from './VideoConnection';
import {ClaudeConnectionCard} from './ClaudeConnection';

export type FigmaConnectionStatus={revision:number;manage:boolean;configured:boolean;connected:boolean;reconnect?:boolean;redirectUri:string;scopes:string[];accountId?:string;clientId?:string};
type PersonalStatus={configured:boolean;connected:boolean;manage:boolean;reconnect?:boolean};
const providers={
 canva:{name:'Canva',mark:'C',description:'Create designs in your Canva account and export finished artwork from a content item.',detail:'Your Canva file access and subscription still apply.',status:'/studio/connectors',base:'/studio/connectors/canva',host:'www.canva.com'},
 figma:{name:'Figma',mark:'F',description:'Check linked file details using your Figma account. Edit designs in Figma with the Maple plugin.',detail:'The connection reads file details. Editing happens in Figma; this is not automatic two-way sync.',status:'/studio/connectors/figma',base:'/studio/connectors/figma',host:'www.figma.com'},
} as const;
type Provider=keyof typeof providers;
function message(error:unknown){return error instanceof Error?error.message:'The connection could not be updated. Please try again.';}

function ConnectionCard({provider}:{provider:Provider}){
 const tool=providers[provider];
 const [status,setStatus]=useState<PersonalStatus>(),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const read=useCallback(async()=>{if(provider==='canva'){const data=await contentApi<ConnectorStatus>(tool.status);return {...data.canva,manage:data.manage};}return contentApi<FigmaConnectionStatus>(tool.status);},[provider,tool.status]);
 useEffect(()=>{let live=true;void read().then(data=>{if(live)setStatus(data);}).catch(e=>{if(live)setError(message(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[read]);
 async function action(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function connect(){await action(async()=>{const result=await contentApi<{url:string}>(tool.base+'/authorize','POST');const url=new URL(result.url);if(url.protocol!=='https:'||url.hostname!==tool.host||url.username||url.password||url.port)throw Error('The sign-in address was not recognised. Please try again.');window.location.assign(url.href);});}
 return <article className="flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6" aria-label={`${tool.name} connection`}>
  <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span aria-hidden="true" className="flex size-11 items-center justify-center rounded-xl border bg-muted/50 font-serif text-2xl font-semibold">{tool.mark}</span><div><h2 className="font-semibold">{tool.name}</h2><p className="text-xs text-muted-foreground">Your account</p></div></div><Badge variant="secondary">{loading?'Loading':status?.connected?'Connected':status?.reconnect?'Reconnect needed':status?.configured?'Not connected':status?'Setup needed':'Unavailable'}</Badge></div>
  <div className="flex-1 space-y-2"><p className="text-sm leading-relaxed">{tool.description}</p><p className="text-xs leading-relaxed text-muted-foreground">{tool.detail}</p>{provider==='figma'&&(status as FigmaConnectionStatus|undefined)?.scopes?.includes('file_content:read')&&<p className="text-xs leading-relaxed text-muted-foreground">When you choose to attach finished frames to a draft, Maple also asks Figma for images of the slide frames you returned with the Maple plugin. If you connected before this was offered, reconnect to allow it.</p>}{status&&!status.configured&&<p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">A Maple owner needs to finish the company integration setup. After that, every team member can connect their own account here.</p>}{status?.reconnect&&<p role="status" className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">{tool.name} no longer accepts this connection. This happens when the same {tool.name} account is connected from another Maple account. Reconnect to use it here again.</p>}</div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  <div className="flex flex-wrap items-center gap-2">{status?<><Button disabled={busy||!status.configured} onClick={()=>void connect()}>{busy?<LoaderCircle className="size-4 animate-spin"/>:<ExternalLink className="size-4"/>}{status.connected||status.reconnect?`Reconnect ${tool.name}`:`Connect ${tool.name}`}</Button>{(status.connected||status.reconnect)&&<Button disabled={busy} variant="outline" onClick={()=>void action(async()=>{await contentApi(tool.base,'DELETE');setStatus(current=>current?{...current,connected:false,reconnect:false}:current);setNotice(`Your ${tool.name} connection was removed from Maple. You can also revoke Maple in ${tool.name} account settings. Linked files and uploaded assets are unchanged.`);})}><Unplug className="size-4"/>Disconnect</Button>}</>:!loading&&<Button variant="outline" disabled={busy} onClick={()=>void action(async()=>setStatus(await read()))}>Retry</Button>}
  {provider==='figma'&&<a className="text-sm font-medium underline underline-offset-4" href="/downloads/maple-content-figma.zip" download>Get Maple plugin</a>}</div>
 </article>;
}

export default function PersonalConnections(){return <div className="mx-auto max-w-5xl space-y-7">
 <header className="space-y-2"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Link2 className="size-4"/>Your creative toolkit</div><h1 className="text-3xl font-semibold tracking-tight">My connections</h1><p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">Bring the tools you already use into your Maple workflow. Connect your own account, then use it on work you have access to.</p></header>
 <div className="grid gap-5 md:grid-cols-2"><ConnectionCard provider="canva"/><ConnectionCard provider="figma"/><VideoConnectionCard/><ClaudeConnectionCard/></div>
 <div className="grid gap-4 rounded-xl border bg-muted/30 p-5 text-sm sm:grid-cols-2"><div className="flex gap-3"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-muted-foreground"/><div><p className="font-medium">Personal connection, project permissions</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Other team members cannot use your connection. Connecting a tool does not add access to Maple projects or automatically share your private files.</p></div></div><div className="flex gap-3"><Check className="mt-0.5 size-4 shrink-0 text-muted-foreground"/><div><p className="font-medium">Choose what you share</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Design links and exports you attach to a content item are visible according to that project’s permissions. Finished work follows the existing review process.</p></div></div></div>
 <p className="text-sm text-muted-foreground">Ready to create? <Link href="/admin/content" className="font-medium text-foreground underline underline-offset-4">Open Content</Link></p>
 </div>;}

/** Company credentials stay in Creative Settings, separate from personal connections. */
export function FigmaAppSettings(){
 const [data,setData]=useState<FigmaConnectionStatus>(),[clientId,setClientId]=useState(''),[secret,setSecret]=useState(''),[clearSecret,setClearSecret]=useState(false),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useCreativeDirty('figma-app-settings',dirty||busy);
 const load=useCallback(async()=>{const result=await contentApi<FigmaConnectionStatus>('/studio/connectors/figma');setData(result);setClientId(result.clientId??'');setSecret('');setClearSecret(false);setDirty(false);},[]);
 useEffect(()=>{let live=true;void contentApi<FigmaConnectionStatus>('/studio/connectors/figma').then(result=>{if(live){setData(result);setClientId(result.clientId??'');}}).catch(e=>{if(live)setError(message(e));});return()=>{live=false;};},[]);
 if(data&&!data.manage)return null;
 async function action(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(message(e));}finally{setBusy(false);}}
 return <details className="rounded-lg border p-4"><summary className="cursor-pointer text-sm font-medium">Figma developer app settings</summary><div className="mt-4 space-y-4">{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}{!data?<Button variant="outline" disabled={busy} onClick={()=>void action(load)}>Load app settings</Button>:<><p className="text-xs leading-relaxed text-muted-foreground">Configure one company OAuth app. Every person then authorizes their own account in My connections. A public Figma app needs Figma’s approval to serve users outside its associated team or organization. Changing these settings requires members to reconnect.</p><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Figma client ID<Input value={clientId} disabled={busy} onChange={e=>{setClientId(e.target.value);setDirty(true);}}/></label><label className="grid gap-1 text-sm">Figma client secret<Input type="password" autoComplete="new-password" value={secret} disabled={busy||clearSecret} placeholder="Leave blank to keep existing" onChange={e=>{setSecret(e.target.value);setDirty(true);}}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={clearSecret} disabled={busy} onChange={e=>{setClearSecret(e.target.checked);if(e.target.checked)setSecret('');setDirty(true);}}/>Clear stored secret</label><p className="break-all text-xs text-muted-foreground">Redirect: {data.redirectUri}<br/>Scopes: {data.scopes.join(', ')}</p></div><div className="flex gap-2"><Button disabled={busy||!dirty} onClick={()=>void action(async()=>{await contentApi('/studio/connectors/figma','PUT',{revision:data.revision,clientId,clientSecret:secret||undefined,clearSecret});await load();setNotice('Figma app settings saved. Members can connect their own accounts from My connections.');})}>Save Figma settings</Button><Button variant="outline" disabled={busy||!dirty} onClick={()=>void action(load)}>Discard</Button></div></>}</div></details>;
}
