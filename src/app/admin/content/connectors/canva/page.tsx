"use client";
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {contentApi} from '@/components/pages/admin/content/api';
export default function CanvaCallback(){
 const started=useRef(false);const [message,setMessage]=useState('Finishing your Canva connection…');
 useEffect(()=>{if(started.current)return;started.current=true;const query=new URLSearchParams(window.location.search);const code=query.get('code'),state=query.get('state');window.history.replaceState(null,'',window.location.pathname);if(query.has('error')||!code||!state){setMessage('Canva access was not granted. Return to My connections to try again.');return;}void contentApi('/studio/connectors/canva/complete','POST',{code,state}).then(()=>setMessage('Canva is connected to your Maple account. You can now create and export designs from a content item.')).catch(e=>setMessage(e instanceof Error?e.message:'Could not finish the connection. Start again from My connections.'));},[]);
 return <main className="mx-auto max-w-xl space-y-5 p-8"><h1 className="text-2xl font-semibold">Canva connection</h1><p role="status">{message}</p><Link className="text-primary underline" href="/admin/connections">Return to My connections</Link></main>;
}
