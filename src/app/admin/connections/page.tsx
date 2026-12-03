import type {Metadata} from 'next';
import PersonalConnections from '@/components/pages/admin/settings/PersonalConnections';
export const metadata:Metadata={title:'My connections — Maple Studios'};
export default function Page(){return <PersonalConnections/>;}
