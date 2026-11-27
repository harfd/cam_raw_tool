import {Film, ImagePlus, LoaderCircle} from 'lucide-react';
import {FilmEditor} from './FilmEditor';
import './film-page.css';

type FilmJob = {
  id: string;
  filename: string;
  status: string;
  error?: string;
  metrics?: unknown;
  regions?: any[];
};

export function FilmWorkspace({job,busy,onImport}:{job:FilmJob|null;busy:boolean;onImport:()=>void}){
  if(!job){
    return <section className="film-page">
      <div className="film-empty">
        <div className="film-empty-icon"><Film size={26}/></div>
        <h2>选择一张原片开始胶片模拟</h2>
        <p>从 NEF 原片独立渲染，保留拍摄白平衡；胶片成片不会写入 XMP。</p>
        <button className="primary film-cta" onClick={onImport}><ImagePlus size={17}/>导入 NEF 照片</button>
        <small>也可以从左侧工作区选择一张已解码的照片</small>
      </div>
    </section>;
  }
  if(!job.metrics){
    const failed=job.status==='failed';
    return <section className="film-page">
      <div className="film-empty film-empty--status" role="status" aria-live="polite">
        <div className="film-empty-icon">
          {failed?<ImagePlus size={26}/>:<LoaderCircle className="spin" size={26}/>}
        </div>
        <h2>{failed?'照片未能解码':`正在解码 ${job.filename}`}</h2>
        <p>{failed?(job.error||'请重新导入原片后再试。'):'解码完成后即可配置胶片、相纸并渲染成片。'}</p>
      </div>
    </section>;
  }
  return <section className="film-page">
    <FilmEditor key={'film-'+job.id} jobId={job.id} regions={job.regions||[]} disabled={busy} standalone/>
  </section>;
}
