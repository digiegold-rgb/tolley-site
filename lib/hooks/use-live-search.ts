'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
/** One pending search; superseded responses may never update the screen. */
export function useLiveSearch<T>(key:string,fetcher:(signal:AbortSignal,cursor:string)=>Promise<T>,accept:(data:T)=>void,enabled=true){
 const current=useRef({fetcher,accept,enabled});current.current={fetcher,accept,enabled};
 const controller=useRef<AbortController|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [loading,setLoading]=useState(false),[error,setError]=useState('');
 const run=useCallback(async(cursor='')=>{
  if(timer.current)clearTimeout(timer.current);
  controller.current?.abort();if(!current.current.enabled){setLoading(false);return;}
  const ac=new AbortController();controller.current=ac;setLoading(true);setError('');
  try{const data=await current.current.fetcher(ac.signal,cursor);if(!ac.signal.aborted)current.current.accept(data);}
  catch(e){if(!ac.signal.aborted)setError(e instanceof Error?e.message:'Search unavailable. Please retry.');}
  finally{if(!ac.signal.aborted)setLoading(false);}
 },[]);
 useEffect(()=>{
  controller.current?.abort();setError('');setLoading(enabled);
  if(enabled)timer.current=setTimeout(()=>void run(),180);
  return()=>{if(timer.current)clearTimeout(timer.current);controller.current?.abort();};
 },[key,enabled,run]);
 return {run,loading,error};
}
