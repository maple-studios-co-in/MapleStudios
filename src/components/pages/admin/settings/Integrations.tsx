"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useAdmin} from '../AdminShell';
import {canAccess} from '@/lib/admin/permissions';
import {teamRequest} from '../team/api';
import {Card} from '../cms/ui';
export default function Integrations(){const {account}=useAdmin();const [items,setItems]=useState<{name:string;configured:boolean}[]>([]),[error,setError]=useState('');useEffect(()=>{void teamRequest<{items:typeof items}>('/access/integrations').then(r=>setItems(r.items)).catch(e=>setError(e.message));},[]);return <Card className="mt-5"><h2 className="text-xl">Integrations</h2>{error?<p role="alert">{error}</p>:null}<ul className="my-3 space-y-1">{items.map(i=><li key={i.name}>{i.name}: {i.configured?'Configured':'Not configured'}</li>)}</ul><p className="text-sm text-muted-foreground">Provider credentials are managed by the server operator.</p>{canAccess(account,'socialAccounts','read')?<Link href="/admin/content?view=channels" className="mt-3 inline-block underline">Manage content channels</Link>:null}</Card>;}
