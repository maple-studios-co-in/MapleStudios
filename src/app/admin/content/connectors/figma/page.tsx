"use client";
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {contentApi} from '@/components/pages/admin/content/api';
export default function FigmaCallback(){
 const started=useRef(false);const [message,setMessage]=useState('Finishing your Figma connection…');
 useEffect(()=>{if(started.current)return;started.current=true;const query=new URLSearchParams(window.location.search);const code=query.get('code'),state=query.get('state');window.history.replaceState(null,'',window.location.pathname);if(query.has('error')||!code||!state){setMessage('Figma access was not granted. Return to My connections to try again.');return;}void contentApi('/studio/connectors/figma/complete','POST',{code,state}).then(()=>setMessage('Figma is connected to your Maple account. You can now check linked file details using your own Figma access.')).catch(e=>setMessage(e instanceof Error?e.message:'Could not finish the connection. Start again from My connections.'));},[]);
 return <main className="mx-auto max-w-xl space-y-5 p-8"><h1 className="text-2xl font-semibold">Figma connection</h1><p role="status">{message}</p><Link className="text-primary underline" href="/admin/connections">Return to My connections</Link></main>;
}
