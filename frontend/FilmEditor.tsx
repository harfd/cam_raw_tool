import {useEffect,useState,useRef} from 'react';
import {Film,LoaderCircle} from 'lucide-react';
import {json,post,request,native,downloadFilm} from './api';
import {usePreviewUrl} from './usePreviewUrl';
import {CompareView} from './CompareView';

const initial={film:'kodak_portra_400',paper:'kodak_portra_endura',exposure:0,print_exposure:0,auto_exposure:true,grain:true,halation:1,include_local_exposure:false,format:'preview'};
export function FilmEditor({jobId,disabled,regions=[],standalone=false}:{jobId:string;disabled:boolean;regions?:any[];standalone?:boolean}){
 const [catalog,setCatalog]=useState<any>(null),[options,setOptions]=useState(initial),[task,setTask]=useState<any>({status:'loading'});
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[submitting,setSubmitting]=useState(false),[saving,setSaving]=useState(false);
 const [after,setAfter]=usePreviewUrl(),[before,setBefore]=usePreviewUrl();const [split,setSplit]=useState(50);const [previewError,setPreviewError]=useState(''),[previewRetry,setPreviewRetry]=useState(0);
 const [original,setOriginal]=usePreviewUrl(),[autoPreview,setAutoPreview]=useState(true);
 const attempted=useRef(''),inFlight=useRef(false);
 const loaded=useRef({operation:'',retry:0});
 const running=submitting||['queued','running'].includes(task.status);
 const shown=task.status==='complete'?task:task.previous;
 const positive=catalog?.films?.find((f:any)=>f.id===options.film)?.type==='positive';
 useEffect(()=>{const c=new AbortController();request(`/jobs/${jobId}/original`,{signal:c.signal}).then(r=>r.blob()).then(b=>{if(!c.signal.aborted)setOriginal(URL.createObjectURL(b));}).catch(e=>{if(e.name!=='AbortError')setPreviewError(e.message);});return()=>c.abort();},[jobId]);
 useEffect(()=>{const c=new AbortController();Promise.all([json('/film/catalog',{signal:c.signal}),json(`/jobs/${jobId}/film`,{signal:c.signal})]).then(([conf,t])=>{if(c.signal.aborted)return;setCatalog(conf);setTask(t);if(t.options){setOptions(t.options);attempted.current=JSON.stringify({options:{...t.options,format:'preview'},local:t.options.include_local_exposure?(t.local_snapshot||[]):[]});}}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>c.abort();},[jobId]);
 useEffect(()=>{if(!['queued','running'].includes(task.status))return;let active=true;const timer=setInterval(()=>{json(`/jobs/${jobId}/film`).then(t=>{if(active)setTask(t);}).catch(e=>{if(active)setError(e.message);});},1000);return()=>{active=false;clearInterval(timer);};},[jobId,task.status]);
 useEffect(()=>{if(!shown||(loaded.current.operation===shown.operation&&loaded.current.retry===previewRetry))return;const c=new AbortController();Promise.all(['preview','before'].map(async k=>await(await request(`/jobs/${jobId}/film/${shown.operation}/${k}`,{signal:c.signal})).blob())).then(([a,b])=>{if(!c.signal.aborted){setAfter(URL.createObjectURL(a));setBefore(URL.createObjectURL(b));setPreviewError('');loaded.current={operation:shown.operation,retry:previewRetry};}}).catch(e=>{if(e.name!=='AbortError')setPreviewError(e.message);});return()=>c.abort();},[jobId,shown?.operation,previewRetry]);
 const localSnapshot=regions.filter(r=>r.enabled&&r.adjustments?.exposure).map(r=>({id:r.id,revision:r.revision??0,feather:r.feather??0,exposure:r.adjustments.exposure}));
 const renderKey=JSON.stringify({options:{...options,format:'preview'},local:options.include_local_exposure?localSnapshot:[]});
 useEffect(()=>{
  if(!autoPreview||!catalog?.available||disabled||running||task.status==='loading'||inFlight.current||attempted.current===renderKey)return;
  const timer=setTimeout(()=>{void run('preview');},700);
  return()=>clearTimeout(timer);
 },[autoPreview,catalog?.available,disabled,running,task.status,renderKey]);
 const changed=shown?.options&&(Object.keys(initial).filter(k=>k!=='format').some(k=>(options as any)[k]!==shown.options[k])||(options.include_local_exposure&&JSON.stringify(localSnapshot)!==JSON.stringify(shown.local_snapshot||[])));
 function change(key:string,value:any){setOptions(o=>({...o,[key]:value,...(key==='film'&&catalog?.films.find((f:any)=>f.id===value)?.type==='positive'?{print_exposure:0}:{})}));setNotice('');}
 async function run(format:string){if(inFlight.current)return;inFlight.current=true;attempted.current=renderKey;setSubmitting(true);setError('');setNotice('');try{setTask(await json(`/jobs/${jobId}/film/render`,post({...options,format})));}catch(e:any){setError(e.message);}finally{inFlight.current=false;setSubmitting(false);}}
 async function cancel(){setAutoPreview(false);try{await json(`/jobs/${jobId}/film/cancel`,post({}));}catch(e:any){setError(e.message);}}
 async function save(){setSaving(true);setError('');try{const blob=native?undefined:await(await request(`/jobs/${jobId}/film/${shown.operation}/download`)).blob();if(await downloadFilm(jobId,shown.operation,shown.result.filename,blob))setNotice('胶片成片已保存。');}catch(e:any){setError(e.message);}finally{setSaving(false);}}
 const preview=<div className="film-viewer" role="group" aria-label="胶片效果预览区" aria-busy={running||undefined}>
  {after&&before?<CompareView before={before} after={after} beforeLabel="处理前" afterLabel="胶片结果" beforeAlt="胶片处理前" afterAlt="胶片模拟结果" value={split} onChange={setSplit}/>:original?<img className="film-original" src={original} alt="胶片原片预览"/>:<div className="film-viewer-placeholder"><LoaderCircle className="spin" size={22}/><span>正在加载原片…</span></div>}
  {!after&&<span className="film-viewer-caption">{running?'正在生成胶片效果':'原片预览 · 等待生成胶片效果'}</span>}
 </div>;
 return <section className={'film-editor'+(standalone?' standalone':'')} aria-label="胶片模拟">
  {!standalone&&<div className="panel-heading film-heading"><h2><Film size={16}/>胶片模拟</h2><span>spektrafilm</span></div>}
  <div className="film-layout">
   <div className="film-stage">
    <div className="film-stage-frame">
      <div className="film-stage-heading"><h2><Film size={16}/>胶片预览</h2>
        {catalog?.available && <label className="film-check film-auto" htmlFor="film-auto-preview">
          <input id="film-auto-preview" type="checkbox" aria-label="自动更新胶片预览" checked={autoPreview}
            onChange={e=>{setAutoPreview(e.target.checked);if(e.target.checked)attempted.current='';}}/>自动更新预览
        </label>}
      </div>
      {preview}
    <div className="film-stage-meta">
     {shown?<div className="film-result-line">
      <strong>{shown.result.width} × {shown.result.height}</strong>
      <span>{shown.result.bit_depth} 位</span>
      <span>{shown.elapsed_seconds} 秒</span>
      <span className="film-format-tag">{shown.options.format==='preview'?'缩图预览':shown.options.format==='tiff'?'16 位 TIFF':'JPEG'}</span>
     </div>:<span className="film-stage-note">{original?'调整参数后生成胶片效果':'正在读取原片'}</span>}
     {running&&<p role="status" className="film-progress"><LoaderCircle className="spin" size={14}/><span>{task.stage||'正在提交'}{task.options?.format==='preview'?' · 首次启动可能较慢':' · 全尺寸渲染可能需要数分钟'}</span><button type="button" className="film-cancel" onClick={cancel}>取消渲染</button></p>}
    </div>
    </div>
    <div className="film-stage-status">
     {(error||task.error)&&<p role="alert" className="form-error film-alert">{error||task.error}</p>}
     {notice&&<p role="status" className="film-notice">{notice}</p>}
     {previewError&&<p className="form-error film-alert">胶片预览加载失败：{previewError}<button type="button" className="film-inline-action" onClick={()=>setPreviewRetry(n=>n+1)}>重试胶片预览</button></p>}
     {['cancelled','interrupted','failed'].includes(task.status)&&<p className="film-warning">{task.stage}，可以调整参数后重试。</p>}
     {changed&&<p className="film-warning">{autoPreview?'参数已变化，将自动更新预览。当前显示上一次完成的结果。':'参数已变化，请重新生成。当前显示上一次完成的结果。'}</p>}
     {running&&after&&<p className="film-stage-note">渲染期间显示上一次完成的胶片结果。</p>}
     {shown&&after&&loaded.current.operation!==shown.operation&&<p className="film-stage-note">正在载入最新结果，当前保留上一张效果。</p>}
    </div>
   </div>
   <aside className="film-inspector" aria-label="胶片参数">
    {!catalog?<div className="film-engine-state"><LoaderCircle className="spin" size={18}/><p>正在检查胶片引擎…</p></div>:!catalog.available?<div className="film-engine-state film-engine-state--warning"><p>{catalog.message}</p><small>原片预览仍可查看；引擎可用后可继续生成胶片效果。</small></div>:<>
     <fieldset className="film-controls" disabled={disabled||(running&&task.options?.format!=='preview')||task.status==='loading'}>
      <div className="film-group">
       <h3>胶片与相纸</h3>
       <div className="film-field">
        <label htmlFor="film-stock">胶片型号</label>
        <select id="film-stock" className="acr-select" aria-label="胶片型号" value={options.film} onChange={e=>change('film',e.target.value)}>{catalog.films.map((f:any)=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
       </div>
       <div className="film-field">
        <label htmlFor="film-paper">相纸型号</label>
        <select id="film-paper" className="acr-select" aria-label="相纸型号" disabled={positive} value={options.paper} onChange={e=>change('paper',e.target.value)}>{catalog.papers.map((f:any)=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
        {positive&&<p className="film-field-note">反转片直接扫描，不使用相纸和冲印曝光。</p>}
       </div>
      </div>
      <div className="film-group">
       <h3>曝光与质感</h3>
       <div className="film-slider">
        <div className="film-slider-head"><label htmlFor="film-exposure">胶片曝光</label><output htmlFor="film-exposure">{options.exposure.toFixed(1)} EV</output></div>
        <input id="film-exposure" aria-label="胶片曝光" type="range" min={-4} max={4} step={.1} value={options.exposure} onChange={e=>change('exposure',+e.target.value)}/>
       </div>
       <div className="film-slider">
        <div className="film-slider-head"><label htmlFor="film-print-exposure">冲印曝光</label><output htmlFor="film-print-exposure">{options.print_exposure.toFixed(1)} EV</output></div>
        <input id="film-print-exposure" aria-label="冲印曝光" disabled={positive} type="range" min={-3} max={3} step={.1} value={options.print_exposure} onChange={e=>change('print_exposure',+e.target.value)}/>
       </div>
       <div className="film-slider">
        <div className="film-slider-head"><label htmlFor="film-halation">高光晕染</label><output htmlFor="film-halation">{options.halation.toFixed(1)}</output></div>
        <input id="film-halation" aria-label="高光晕染" type="range" min={0} max={2} step={.1} value={options.halation} onChange={e=>change('halation',+e.target.value)}/>
       </div>
       <div className="film-toggles">
        <label className="film-check" htmlFor="film-auto-exposure"><input id="film-auto-exposure" type="checkbox" aria-label="自动曝光" checked={options.auto_exposure} onChange={e=>change('auto_exposure',e.target.checked)}/><span>自动曝光</span></label>
        <label className="film-check" htmlFor="film-grain"><input id="film-grain" type="checkbox" aria-label="胶片颗粒" checked={options.grain} onChange={e=>change('grain',e.target.checked)}/><span>胶片颗粒</span></label>
        <label className="film-check" htmlFor="film-local-exposure"><input id="film-local-exposure" type="checkbox" aria-label="沿用已启用选区的局部曝光" checked={options.include_local_exposure} onChange={e=>change('include_local_exposure',e.target.checked)}/><span>沿用已启用选区的局部曝光</span></label>
       </div>
      </div>
     </fieldset>
     <div className="film-group film-output-group">
       <h3>渲染与输出</h3>
       <p className="film-field-note">TIFF 与 JPEG 使用原片分辨率。颗粒和光晕的细节以全尺寸成片为准。</p>
       <div className="film-actions">
        <button type="button" className="film-render-primary" disabled={disabled||running} onClick={()=>run('preview')}>生成胶片预览</button>
        <button type="button" className="film-render" disabled={disabled||running} onClick={()=>run('tiff')}>渲染 16 位 TIFF</button>
        <button type="button" className="film-render" disabled={disabled||running} onClick={()=>run('jpeg')}>渲染 JPEG</button>
       </div>
       {shown&&shown.options.format!=='preview'&&<button type="button" className="film-save" disabled={saving} onClick={save}>{saving?'正在保存…':changed||task.status!=='complete'?'保存上次结果':'保存成片'}</button>}
      </div>
    </>}
     <details className="film-credits"><summary>胶片引擎与授权</summary><p>Film modeling powered by spektrafilm, by Andrea Volpato. 模拟代码采用 GPLv3；胶片配置采用 CC BY-SA 4.0。照片成片归你所有。本软件按 GPLv3 提供，不作担保；允许按许可再分发。对应源码和许可证随软件提供。</p><p>https://github.com/andreavolpato/spektrafilm</p></details>
    </aside>
  </div>
 </section>;
}
