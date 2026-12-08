"use client";

import {useCallback,useEffect,useId,useRef,useState} from 'react';
import Image from 'next/image';
import {Film,ImagePlus,LayoutTemplate,Package,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {contentApi,uploadAsset} from './api';
import {message} from '../business/api';
import {sessionFetch} from '@/lib/admin/session-client';
import {requireTeamSuccess} from '../team/api';
import type {ReelWire} from './reel-plan';
import {appliedLine,applyBody,blankProblems,productLine,slotHint,templateLines,type AppliedTemplate,type Blanks,type Product,type ProductFile,type ProductsView,type Template,type TemplateResult} from './reel-template';

/**
 * Starting a reel from a template: a person picks one, the product, a presenter where the template has one, and fills a
 * few blanks. That fills the storyboard, the clip plan and the cut list. Nothing is generated and nothing is paid for
 * here; the clips are priced and confirmed under Clips as any clips are.
 *
 * The product library is kept here too: a product's photos and logo, and the clips kept from earlier videos, which the
 * same template reuses for that product instead of generating them again.
 */
type Props={projectId:string;itemId:string;path:string;revision:number;hasStoryboard:boolean;applied?:AppliedTemplate;canApply:boolean;locked:boolean;run:(work:()=>Promise<ReelWire>)=>Promise<string|null>};
type CharacterOption={id:string;name:string};
const block='space-y-3 rounded-lg border p-3',imageBytes=4*1024*1024,imageTypes=['image/png','image/jpeg','image/webp'];

/** One image of a product, fetched with the session from the library's own route and shown from memory. */
function ProductPicture({projectId,productId,file,alt}:{projectId:string;productId:string;file:ProductFile;alt:string}){
 const [src,setSrc]=useState('');
 useEffect(()=>{
  const controller=new AbortController();let url='';setSrc('');
  void (async()=>{
   const response=await sessionFetch(`/api/v2/content/projects/${projectId}/products/${productId}/files/${file.assetId}`,{signal:controller.signal});await requireTeamSuccess(response);
   const type=response.headers.get('content-type')?.split(';')[0]?.trim()??'',blob=await response.blob();
   // Only what the library said it holds is shown: an image of the type and size it named.
   if(!imageTypes.includes(type)||type!==file.mime||blob.size!==file.size||blob.size>imageBytes)return;
   url=URL.createObjectURL(blob);if(controller.signal.aborted)URL.revokeObjectURL(url);else setSrc(url);
  })().catch(()=>{});
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[projectId,productId,file.assetId,file.mime,file.size]);
 if(!src)return <div role="img" aria-label={`Loading: ${alt}`} className="size-16 animate-pulse rounded-md border bg-muted"/>;
 return <Image src={src} alt={alt} width={64} height={64} unoptimized className="size-16 rounded-md border object-cover"/>;
}

export function ReelTemplate({projectId,itemId,path,revision,hasStoryboard,applied,canApply,locked,run}:Props){
 const field=useId(),library=`/projects/${projectId}/products`,itemPath=`/projects/${projectId}/items/${itemId}`;
 const [open,setOpen]=useState(false),[templates,setTemplates]=useState<Template[]|null>(null),[products,setProducts]=useState<ProductsView|null>(null),[characters,setCharacters]=useState<CharacterOption[]|null>(null);
 const [uploadsEnabled,setUploadsEnabled]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [templateId,setTemplateId]=useState(applied?.id??''),[blanks,setBlanks]=useState<Blanks>({productId:applied?.productId??'',characterId:applied?.characterId??'',setting:applied?.setting??'',wording:applied?.wording??{}});
 const [newName,setNewName]=useState(''),[rename,setRename]=useState<{id:string;name:string}|null>(null);
 const photoFile=useRef<HTMLInputElement>(null),logoFile=useRef<HTMLInputElement>(null);
 const loadProducts=useCallback(async()=>{setProducts(await contentApi<ProductsView>(library));},[library]);
 useEffect(()=>{
  if(!open)return;let cancelled=false;
  void Promise.all([contentApi<{templates:Template[]}>(`/projects/${projectId}/reel-templates`),contentApi<ProductsView>(library)]).then(([found,held])=>{if(cancelled)return;setTemplates(found.templates);setProducts(held);setError('');}).catch(e=>{if(!cancelled)setError(message(e));});
  // A presenter is an approved character and nothing else. Someone who cannot read the characters simply has none to choose.
  void contentApi<{characters:{id:string;name:string;status?:string}[]}>(`/projects/${projectId}/studio/characters`).then(found=>{if(!cancelled)setCharacters(found.characters.filter(c=>!c.status||c.status==='approved').map(c=>({id:c.id,name:c.name})));}).catch(()=>{if(!cancelled)setCharacters([]);});
  void contentApi<{uploadsEnabled:boolean}>('/config').then(config=>{if(!cancelled)setUploadsEnabled(config.uploadsEnabled);}).catch(()=>{});
  return()=>{cancelled=true;};
 },[open,projectId,library]);
 async function act(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(message(e));}finally{setBusy(false);}}
 const template=templates?.find(one=>one.id===templateId),product=products?.products.find(one=>one.id===blanks.productId),manage=!!products?.capabilities.manage&&!locked;
 const problems=template?blankProblems(template,blanks,product):[],may=canApply&&!locked&&uploadsEnabled;
 const fill=(patch:Partial<Blanks>)=>{setBlanks(current=>({...current,...patch}));setNotice('');};
 const keep=(next:{product:Product})=>setProducts(current=>current?{...current,products:[...current.products.filter(one=>one.id!==next.product.id),next.product].sort((a,b)=>a.name.localeCompare(b.name))}:current);
 const addProduct=()=>act(async()=>{const made=await contentApi<{product:Product}>(library,'POST',{name:newName.trim()});keep(made);fill({productId:made.product.id});setNewName('');setNotice(`“${made.product.name}” was added to the library. Add a photo of it next.`);});
 const saveName=()=>act(async()=>{if(!rename||!product)return;keep(await contentApi<{product:Product}>(`${library}/${product.id}`,'PATCH',{revision:product.revision,name:rename.name.trim()}));setRename(null);});
 /** A photo or a logo is uploaded to this item as any image is, then kept in the library by a copy on the server. */
 const addImage=(file:File,as:'photo'|'logo')=>act(async()=>{
  if(!product)return;
  if(!imageTypes.includes(file.type)||file.size<1||file.size>imageBytes)throw Error('Choose a PNG, JPEG or WebP image of 4 MiB or less.');
  const asset=await uploadAsset(itemPath,file,()=>{});
  keep(await contentApi<{product:Product}>(`${library}/${product.id}/images`,'POST',{revision:product.revision,itemId,assetId:asset.id,as}));
  setNotice(as==='logo'?'The logo was kept in the library.':'The photo was kept in the library.');
 });
 const remove=(assetId:string,what:string)=>act(async()=>{if(!product||!window.confirm(`Take this ${what} out of the library of “${product.name}”?`))return;keep(await contentApi<{product:Product}>(`${library}/${product.id}/remove`,'POST',{revision:product.revision,assetId}));});
 async function apply(){
  if(!template||problems.length)return;
  if(hasStoryboard&&!window.confirm('Replace this reel’s storyboard and clip plan with the template? The saved versions stay available to restore, and takes already made stay stored.'))return;
  setBusy(true);setError('');setNotice('');let result:TemplateResult|undefined;
  const failure=await run(async()=>{const done=await contentApi<ReelWire&{applied:TemplateResult}>(path+'/template','POST',applyBody(template,blanks,revision));result=done.applied;return done;});
  setBusy(false);
  // The reel is filled: the form is put away, and what was done is said in its place.
  if(failure)setError(failure);else if(result){setNotice(appliedLine(result));setOpen(false);void loadProducts().catch(()=>{});}
 }
 return <div className={block}>
  <h4 className="flex items-center gap-2 text-sm font-semibold"><LayoutTemplate className="size-4"/>Start from a template</h4>
  <p className="text-xs text-muted-foreground">A template is a shot list for one product: it fills this reel&apos;s storyboard, its clip plan and its cuts from a few blanks. Starting from one generates nothing and costs nothing.</p>
  {applied&&<p className="text-sm text-muted-foreground">This reel was started from “{applied.name}” for {applied.productName} on {new Date(applied.appliedAt).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {!open&&<Button type="button" size="sm" variant="outline" onClick={()=>setOpen(true)}><Film className="size-4"/>{applied?'Start again from a template':'Choose a template'}</Button>}
  {open&&!templates&&!error&&<p role="status" className="text-sm text-muted-foreground">Loading the templates…</p>}
  {open&&templates&&products&&<div className="space-y-4">
   <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-1 text-sm font-medium">Template</legend>
    {templates.map(one=><label key={one.id} className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm ${one.id===templateId?'border-foreground':''}`}><input type="radio" name={`${field}-template`} className="mt-1" checked={one.id===templateId} onChange={()=>{setTemplateId(one.id);setNotice('');}}/><span><span className="font-medium">{one.name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{one.description}</span></span></label>)}
   </fieldset>
   <div className="grid gap-3 sm:grid-cols-2">
    <label htmlFor={`${field}-product`} className="grid content-start gap-1 text-sm">Product<select id={`${field}-product`} className="rounded-md border bg-background p-2" value={blanks.productId} onChange={e=>{fill({productId:e.target.value});setRename(null);}}><option value="">Choose a product</option>{products.products.map(one=><option key={one.id} value={one.id}>{one.name}</option>)}</select></label>
    {template&&<label htmlFor={`${field}-presenter`} className="grid content-start gap-1 text-sm">Presenter{template.presenter==='optional'?' (optional)':''}<select id={`${field}-presenter`} className="rounded-md border bg-background p-2" value={blanks.characterId} onChange={e=>fill({characterId:e.target.value})}><option value="">{template.presenter==='optional'?'No presenter: hands only':'Choose an approved character'}</option>{(characters??[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
     <span className="text-xs text-muted-foreground">A presenter is an approved character made in Maple, never a photo of a person.{characters&&!characters.length?' No approved character can be chosen here yet.':''}</span></label>}
   </div>
   {manage&&<div className="flex flex-wrap items-end gap-2">
    <label htmlFor={`${field}-new-product`} className="grid flex-1 gap-1 text-xs sm:max-w-xs">A new product for this project&apos;s library<Input id={`${field}-new-product`} className="h-8" maxLength={products.limits.name} value={newName} placeholder="Its name" onChange={e=>setNewName(e.target.value)}/></label>
    <Button type="button" size="sm" variant="outline" className="h-8" disabled={busy||!newName.trim()} onClick={()=>void addProduct()}><Package className="size-3.5"/>Add the product</Button>
   </div>}
   {product&&<div className="space-y-2 rounded-md border border-dashed p-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{product.name} <span className="font-normal text-muted-foreground">· {productLine(product)}</span></p>
     {manage&&!rename&&<Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" disabled={busy} onClick={()=>setRename({id:product.id,name:product.name})}>Rename</Button>}</div>
    {rename&&rename.id===product.id&&<div className="flex flex-wrap items-end gap-2"><label htmlFor={`${field}-rename`} className="grid flex-1 gap-1 text-xs sm:max-w-xs">Name<Input id={`${field}-rename`} className="h-8" maxLength={products.limits.name} value={rename.name} onChange={e=>setRename({id:product.id,name:e.target.value})}/></label><Button type="button" size="sm" variant="outline" className="h-8" disabled={busy||!rename.name.trim()||rename.name.trim()===product.name} onClick={()=>void saveName()}>Save the name</Button><Button type="button" size="sm" variant="ghost" className="h-8" onClick={()=>setRename(null)}>Not now</Button></div>}
    <p className="text-xs text-muted-foreground">The clips are made to match these photos; up to three travel with each clip that shows the product. The name is only ever drawn by Maple as text and is never part of what a video model is asked for. Small print on a label is not reproduced exactly.</p>
    {products.capabilities.download===false&&<p className="text-xs text-muted-foreground">The pictures are not shown because your account may not download this project&apos;s files.</p>}
    {products.capabilities.download!==false&&<ul className="flex flex-wrap gap-3">
     {product.photos.map((photo,n)=><li key={photo.assetId} className="space-y-1 text-center"><ProductPicture projectId={projectId} productId={product.id} file={photo} alt={`Photo ${n+1} of ${product.name}`}/>{manage&&<Button type="button" size="sm" variant="ghost" className="h-7 px-1 text-xs" disabled={busy} aria-label={`Remove photo ${n+1} of ${product.name}`} onClick={()=>void remove(photo.assetId,'photo')}><Trash2 className="size-3"/>Remove</Button>}</li>)}
     {product.logo&&<li className="space-y-1 text-center"><ProductPicture projectId={projectId} productId={product.id} file={product.logo} alt={`Logo of ${product.name}`}/><p className="text-xs text-muted-foreground">Logo</p>{manage&&<Button type="button" size="sm" variant="ghost" className="h-7 px-1 text-xs" disabled={busy} aria-label={`Remove the logo of ${product.name}`} onClick={()=>void remove(product.logo!.assetId,'logo')}><Trash2 className="size-3"/>Remove</Button>}</li>}
    </ul>}
    {manage&&<div className="flex flex-wrap gap-2">
     <input ref={photoFile} type="file" accept={imageTypes.join(',')} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event=>{const file=event.target.files?.[0];if(photoFile.current)photoFile.current.value='';if(file)void addImage(file,'photo');}}/>
     <input ref={logoFile} type="file" accept={imageTypes.join(',')} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event=>{const file=event.target.files?.[0];if(logoFile.current)logoFile.current.value='';if(file)void addImage(file,'logo');}}/>
     <Button type="button" size="sm" variant="outline" disabled={busy||!uploadsEnabled||!canApply||products.capabilities.add===false||product.photos.length>=products.limits.photos} onClick={()=>photoFile.current?.click()}><ImagePlus className="size-4"/>Add a photo</Button>
     <Button type="button" size="sm" variant="outline" disabled={busy||!uploadsEnabled||!canApply||products.capabilities.add===false} onClick={()=>logoFile.current?.click()}><ImagePlus className="size-4"/>{product.logo?'Replace the logo':'Add the logo'}</Button>
    </div>}
    {product.clips.length>0&&<div><p className="text-xs font-medium">Clips kept from earlier videos</p><ul className="mt-1 space-y-1">{product.clips.map(clip=><li key={clip.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{clip.label} · {clip.shot==='scenery'?'scenery':clip.shot==='product'?'product only':'other'} · {clip.seconds} s · kept {new Date(clip.addedAt).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}</span>{manage&&<Button type="button" size="sm" variant="ghost" className="h-7 px-1 text-xs" disabled={busy} aria-label={`Remove the clip ${clip.label}`} onClick={()=>void remove(clip.assetId,'clip')}><Trash2 className="size-3"/>Remove</Button>}</li>)}</ul></div>}
    {!product.clips.length&&<p className="text-xs text-muted-foreground">No clips are kept yet. After a video is made, keep its product-only and scenery takes here from Clips, and the next video for this product reuses them instead of paying for them again.</p>}
   </div>}
   {template&&<>
    <label htmlFor={`${field}-setting`} className="grid gap-1 text-sm">Where it is set<Input id={`${field}-setting`} maxLength={200} value={blanks.setting} placeholder="A bright terrace with green plants in late-morning sun" onChange={e=>fill({setting:e.target.value})}/><span className="text-xs text-muted-foreground">Part of what the clips are asked to show. Describe a place, not a person.</span></label>
    <div className="grid gap-3 sm:grid-cols-2">{template.slots.map(slot=>{const value=blanks.wording[slot.key]??'';return <label key={slot.key} htmlFor={`${field}-slot-${slot.key}`} className="grid gap-1 text-sm">{slot.label}{slot.required?'':' (optional)'}
     <Input id={`${field}-slot-${slot.key}`} maxLength={slot.max} value={value} placeholder={slot.example} onChange={e=>fill({wording:{...blanks.wording,[slot.key]:e.target.value}})}/>
     <span className="text-xs text-muted-foreground">{slotHint(slot)} · {value.length}/{slot.max}</span></label>;})}</div>
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{templateLines(template,product).map(line=><li key={line}>{line}</li>)}</ul>
    {problems.map(problem=><p key={problem} className="text-sm text-amber-700 dark:text-amber-300">{problem}</p>)}
    {canApply&&!uploadsEnabled&&<p className="text-xs text-muted-foreground">Private uploads are switched off in this environment, so the product&apos;s photos cannot be added to this reel.</p>}
   </>}
   <div className="flex flex-wrap gap-2">
    {canApply&&<Button type="button" size="sm" className="h-auto min-h-9 max-w-full whitespace-normal text-left" disabled={busy||!may||!template||problems.length>0} onClick={()=>void apply()}><LayoutTemplate className="size-4"/>Fill this reel from the template</Button>}
    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>setOpen(false)}>Close</Button>
   </div>
   {locked&&<p className="text-xs text-muted-foreground">Save or discard the open changes to this reel first.</p>}
  </div>}
 </div>;
}
