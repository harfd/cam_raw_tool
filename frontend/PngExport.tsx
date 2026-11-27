import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {json,post,request,native} from './api';

export function PngExport({job,state,disabled}:{job:any;state:any;disabled:boolean}){
 const [snapshot,setSnapshot]=useState<any>(null),[pending,setPending]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[connection,setConnection]=useState<any>(null);
 const autoSave=useRef('');
 const running=snapshot?.photoshop?.status==='running';
 useEffect(()=>{const c=new AbortController();json('/photoshop',{signal:c.signal}).then(setConnection).catch(e=>{if(e.name!=='AbortError')setError(e.message);});json(`/jobs/${job.id}/png`,{signal:c.signal}).then(setSnapshot).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>c.abort();},[job.id]);
 useEffect(()=>{
  if(!running)return;const c=new AbortController();let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{try{const next=await json(`/jobs/${job.id}/validation/${snapshot.id}`,{signal:c.signal});if(c.signal.aborted)return;setSnapshot(next);setError('');if(next.photoshop?.status==='running')timer=setTimeout(poll,1000);}catch(e:any){if(!c.signal.aborted){setError(e.message);timer=setTimeout(poll,2000);}}};
  timer=setTimeout(poll,500);return()=>{c.abort();clearTimeout(timer);};
 },[job.id,snapshot?.id,running]);
 async function save(record=snapshot){
  if(!record)return;setPending(true);setError('');
  try{
   let saved=true;
   if(native)saved=await invoke<boolean>('save_validation',{jobId:job.id,operation:record.id,kind:'png'});
   else{const blob=await(await request(`/jobs/${job.id}/validation/${record.id}/png`)).blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=job.filename.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*]/g,'_')+'-后期.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
   setNotice(saved?'PNG 成片已保存。':'已取消保存，成片仍保留在本机，可再次保存。');
  }catch(e:any){setError(e.message);}finally{setPending(false);}
 }
 useEffect(()=>{if(snapshot?.photoshop?.status==='complete'&&autoSave.current===snapshot.id){autoSave.current='';void save(snapshot);}},[snapshot?.id,snapshot?.photoshop?.status]);
 async function generate(){setPending(true);setError('');setNotice('');try{const next=await json(`/jobs/${job.id}/png`,post(state));autoSave.current=next.id;setSnapshot(next);}catch(e:any){setError(e.message);}finally{setPending(false);}}
 return <section aria-label="PNG 成片导出" className="png-export">
  <button className="secondary export" disabled={disabled||pending||running||connection?.available===false} onClick={generate}>{running?'正在生成 PNG…':'导出 PNG 成片'}</button>
  <p className="export-note">自动调用本机 Photoshop／Camera Raw，将当前已应用的调色生成原尺寸16位 sRGB PNG。请先应用曲线和局部调整草稿。</p>
  {connection?.available===false&&<p className="form-error">{connection.message} XMP 仍可正常导出。</p>}
  {running&&<p role="status">{snapshot.photoshop.stage}</p>}
  {snapshot?.photoshop?.status==='failed'&&<p role="alert" className="form-error">{snapshot.photoshop.error}</p>}
  {snapshot?.photoshop?.status==='complete'&&<><p className="export-note">{snapshot.photoshop.result.width} × {snapshot.photoshop.result.height} · 16 位 · sRGB。成片固定为生成时的方案；继续调色后请重新导出。</p><button className="secondary" disabled={pending} onClick={()=>save()}>保存已生成的 PNG</button></>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="form-error">{error}</p>}
 </section>;
}
