"use client";
import {createContext,useContext,useEffect} from 'react';
export const CreativeEditContext=createContext<(key:string,dirty:boolean)=>void>(()=>{});
export function useCreativeDirty(key:string,dirty:boolean){const report=useContext(CreativeEditContext);useEffect(()=>{report(key,dirty);return()=>report(key,false);},[report,key,dirty]);}
