import {allowCreativeTransition} from './creative-flow';

type NavigationState = {dirty:boolean;busy:boolean};

/** Keep a same-URL entry while the editor is open so Back is caught before Next unmounts it. */
export function protectContentNavigation(win:Window, doc:Document) {
  const key=crypto.randomUUID();
  let state:NavigationState={dirty:false,busy:false};
  let originalUrl='',armed=false,allowLeave=false,restoring=false,hasPrevious=false;
  const isGuard=()=>win.history.state?.mapleContentGuard===key;
  const canLeave=()=>allowCreativeTransition(state.busy,state.dirty,message=>win.confirm(message));
  const sameRoute=()=>{const from=new URL(originalUrl),to=new URL(win.location.href);return from.origin===to.origin&&from.pathname===to.pathname;};
  function arm(){
    originalUrl=win.location.href;armed=true;allowLeave=false;
    win.history.pushState({...win.history.state,mapleContentGuard:key},'',originalUrl);
    // pushState drops future entries, so this captures the base entry's position.
    hasPrevious=win.history.length>2;
  }
  const unload=(event:BeforeUnloadEvent)=>{
    if(!allowLeave&&(state.dirty||state.busy)){event.preventDefault();event.returnValue='';}
  };
  const pop=(event:PopStateEvent)=>{
    if(!armed)return;
    if(allowLeave){
      // Next may keep this editor mounted across same-path query/hash history.
      if(sameRoute())arm();
      return;
    }
    if(isGuard()){
      if(restoring){event.stopImmediatePropagation();restoring=false;}
      return;
    }
    // A cancelled multi-entry traversal may need more than one Forward to return.
    if(restoring){event.stopImmediatePropagation();win.history.forward();return;}
    // A directly opened tab has no destination behind the base entry. Do not
    // grant a permanent leave bypass for a history.back() that cannot navigate.
    if(win.location.href===originalUrl&&!hasPrevious){
      event.stopImmediatePropagation();restoring=true;win.history.forward();return;
    }
    if(!canLeave()){
      event.stopImmediatePropagation();restoring=true;win.history.forward();return;
    }
    allowLeave=true;
    if(win.location.href===originalUrl){event.stopImmediatePropagation();win.history.back();}
    else if(sameRoute())arm();
  };
  const click=(event:MouseEvent)=>{
    if(!armed||allowLeave||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const anchor=event.target instanceof Element?event.target.closest<HTMLAnchorElement>('a[href]'):null;
    if(!anchor||(anchor.target&&anchor.target!=='_self')||anchor.hasAttribute('download'))return;
    const destination=new URL(anchor.href,win.location.href),current=new URL(win.location.href);
    if(!['http:','https:'].includes(destination.protocol))return;
    if(destination.origin===current.origin&&destination.pathname===current.pathname&&destination.search===current.search)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(canLeave()){
      allowLeave=true;
      // Replace our extra entry only after consent, without racing Next's client navigation.
      win.location.replace(destination.href);
    }
  };
  win.addEventListener('beforeunload',unload);
  win.addEventListener('popstate',pop,true);
  doc.addEventListener('click',click,true);
  return {
    update(next:NavigationState){
      state=next;
      if(!armed&&(state.dirty||state.busy))arm();
    },
    dispose(){
      win.removeEventListener('beforeunload',unload);
      win.removeEventListener('popstate',pop,true);
      doc.removeEventListener('click',click,true);
      if(armed&&!allowLeave&&isGuard()&&win.location.href===originalUrl)win.history.back();
    },
  };
}
