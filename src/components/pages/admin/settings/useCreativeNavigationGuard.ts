"use client";
import {useEffect} from 'react';

/** A same-URL history entry catches Back before Next can leave a dirty form. */
export function useCreativeNavigationGuard(pending:boolean){
 useEffect(()=>{
  if(!pending)return;
  const key=crypto.randomUUID();
  const originalUrl=window.location.href;
  let allowLeave=false;
  const prompt='Leave Creative settings and discard unsaved changes?';
  window.history.pushState({...window.history.state,mapleCreativeGuard:key},'',originalUrl);
  const unload=(event:BeforeUnloadEvent)=>{if(!allowLeave)event.preventDefault();};
  const pop=()=>{
   if(allowLeave||window.history.state?.mapleCreativeGuard===key)return;
   if(window.confirm(prompt)){allowLeave=true;window.history.back();}
   else window.history.forward();
  };
  const click=(event:MouseEvent)=>{
   const anchor=event.target instanceof Element?event.target.closest<HTMLAnchorElement>('a[href]'):null;
   if(!anchor||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||anchor.target==='_blank'||anchor.hasAttribute('download'))return;
   const destination=new URL(anchor.href,originalUrl),current=new URL(window.location.href);
   if(destination.origin===current.origin&&destination.pathname===current.pathname&&destination.search===current.search)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(window.confirm(prompt)){
    allowLeave=true;
    // Replace our sentinel, preserving the original settings history entry.
    window.location.replace(destination.href);
   }
  };
  window.addEventListener('beforeunload',unload);
  window.addEventListener('popstate',pop,true);
  document.addEventListener('click',click,true);
  return()=>{
   window.removeEventListener('beforeunload',unload);
   window.removeEventListener('popstate',pop,true);
   document.removeEventListener('click',click,true);
   if(!allowLeave&&window.history.state?.mapleCreativeGuard===key)window.history.back();
  };
 },[pending]);
}
