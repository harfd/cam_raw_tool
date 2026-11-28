import { useEffect, useMemo, useState } from 'react';
import { HardDrive, LoaderCircle, Trash2, X } from 'lucide-react';
import { json, post } from './api';
import { StudioDialog } from './StudioDialog';

type StorageJob = { id: string; filename: string; created_at: string; status: string; busy: boolean; in_library: boolean; total: number; cache: number; results: number };
type StorageReport = { data_dir: string; library_limit: number; jobs: StorageJob[];
  totals: { jobs: number; cache: number; results: number; orphans: number; orphan_count: number; engine_cache: number } };
type CleanupResult = { deleted: string[]; skipped: string[]; failed: string[]; orphans_removed: number; freed: number };

const DAY = 86_400_000;
const AGE_OPTIONS = [7, 30, 90, 180];

export function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024, unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return `${size >= 100 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`;
}

function cleanupMessage(result: CleanupResult) {
  const parts = [];
  if (result.deleted.length) parts.push(`已删除 ${result.deleted.length} 张照片`);
  if (result.orphans_removed) parts.push(`已清理 ${result.orphans_removed} 个孤立目录`);
  parts.push(`释放 ${formatBytes(result.freed)}`);
  if (result.skipped.length) parts.push(`${result.skipped.length} 张处理中的照片已跳过`);
  if (result.failed.length) parts.push(`${result.failed.length} 项文件被占用未能删除，可稍后重试`);
  return parts.join('，') + '。';
}

export function StorageDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => Promise<unknown> }) {
  const [report, setReport] = useState<StorageReport | null>(null);
  const [pending, setPending] = useState(''), [message, setMessage] = useState(''), [error, setError] = useState('');
  const [days, setDays] = useState(30), [confirm, setConfirm] = useState('');
  async function load() {
    try { setReport(await json<StorageReport>('/storage')); }
    catch (e: any) { setError(e.message); }
  }
  useEffect(() => { load(); }, []);
  const candidates = useMemo(() => (report?.jobs || []).filter(item => !item.busy && Date.now() - Date.parse(item.created_at) > days * DAY), [report, days]);
  const jobs = useMemo(() => [...(report?.jobs || [])].sort((a, b) => b.total - a.total), [report]);
  async function run(action: string, task: () => Promise<string>) {
    setPending(action); setError(''); setMessage(''); setConfirm('');
    try { setMessage(await task()); }
    catch (e: any) { setError(e.message); }
    // Refresh both views even after a partial failure.
    finally { await Promise.all([load(), onChanged().catch((e: any) => setError(e.message))]); setPending(''); }
  }
  const clearCache = () => run('cache', async () => {
    const result = await json<{ freed: number; skipped: number }>('/storage/cache/clear', post({}));
    return `已释放 ${formatBytes(result.freed)}` + (result.skipped ? `，${result.skipped} 张处理中或正在查看的照片已跳过` : '') + '。';
  });
  const cleanup = (body: { older_than_days?: number; orphans?: boolean }) =>
    run(body.orphans ? 'orphans' : 'cleanup', async () => cleanupMessage(await json<CleanupResult>('/storage/cleanup', post(body))));
  const remove = (item: StorageJob) => run('job-' + item.id, async () => {
    await json(`/jobs/${item.id}`, { method: 'DELETE' });
    return `已删除 ${item.filename}，释放 ${formatBytes(item.total)}。`;
  });
  const totals = report?.totals;
  const spinner = (action: string) => pending === action && <LoaderCircle className="spin" size={14}/>;
  return <StudioDialog title="存储管理" onDismiss={onClose}><section className="modal storage-modal">
    <button className="close icon-button" aria-label="关闭存储管理" onClick={onClose}><X size={20}/></button>
    <HardDrive className="accent" size={28}/>
    <h2>存储管理</h2>
    <p className="muted">照片副本、预览缓存和成片都保存在本机。这里的删除不会影响你电脑上的原始 NEF 和 XMP。</p>
    {!report || !totals ? !error && <p className="muted storage-loading"><LoaderCircle className="spin" size={15}/>正在统计占用…</p> : <>
      <dl className="storage-summary">
        <div><dt>总占用</dt><dd>{formatBytes(totals.jobs + totals.orphans + totals.engine_cache)}</dd></div>
        <div><dt>照片</dt><dd>{report.jobs.length} 张</dd></div>
        <div><dt>可重建缓存</dt><dd>{formatBytes(totals.cache)}</dd></div>
        <div><dt>对照与胶片成片</dt><dd>{formatBytes(totals.results)}</dd></div>
      </dl>
      <p className="tiny muted storage-path" title={report.data_dir}>位置：{report.data_dir}</p>
      <div className="storage-action">
        <div><b>清除全尺寸缓存</b><small>再次“查看原尺寸局部”时会自动重建；参数、蒙版和成片不受影响。</small></div>
        <button className="secondary" disabled={!!pending || !totals.cache} onClick={clearCache}>{spinner('cache')}清除 {formatBytes(totals.cache)}</button>
      </div>
      <div className="storage-action">
        <div><b>删除早期照片</b><small>删除所选天数之前导入的照片副本、分析历史和成片；处理中的照片会跳过。</small></div>
        <div className="storage-age">
          <select aria-label="删除多少天前导入的照片" value={days} disabled={!!pending} onChange={e => { setDays(+e.target.value); setConfirm(''); }}>
            {AGE_OPTIONS.map(value => <option key={value} value={value}>{value} 天前</option>)}
          </select>
          {confirm === 'cleanup'
            ? <button className="danger" disabled={!!pending} onClick={() => cleanup({ older_than_days: days })}>确认删除 {candidates.length} 张</button>
            : <button className="secondary" disabled={!!pending || !candidates.length} onClick={() => setConfirm('cleanup')}>{spinner('cleanup')}删除 {candidates.length} 张（{formatBytes(candidates.reduce((sum, item) => sum + item.total, 0))}）</button>}
        </div>
      </div>
      {totals.orphan_count > 0 && <div className="storage-action">
        <div><b>清理孤立数据</b><small>{totals.orphan_count} 个目录没有对应的照片记录，通常来自中断的导入。</small></div>
        <button className="secondary" disabled={!!pending} onClick={() => cleanup({ orphans: true })}>{spinner('orphans')}清理 {formatBytes(totals.orphans)}</button>
      </div>}
      <h3 className="storage-heading">全部照片<span>按占用从大到小</span></h3>
      <ul className="storage-list" aria-label="全部照片占用">
        {jobs.map(item => <li key={item.id}>
          <span className="storage-name"><b title={item.filename}>{item.filename}</b>
            <small>{new Date(item.created_at).toLocaleDateString()} 导入 · {formatBytes(item.total)}{item.cache ? ` · 缓存 ${formatBytes(item.cache)}` : ''}{item.busy ? ' · 处理中' : ''}{item.in_library ? '' : ' · 未在照片库列表中'}</small></span>
          {confirm === item.id
            ? <button className="danger" disabled={!!pending} onClick={() => remove(item)}>确认删除</button>
            : <button className="icon-button delete" aria-label={'删除 ' + item.filename} title={item.busy ? '处理中，暂不能删除' : '删除'} disabled={item.busy || !!pending} onClick={() => setConfirm(item.id)}>{spinner('job-' + item.id) || <Trash2 size={13}/>}</button>}
        </li>)}
        {!jobs.length && <li className="muted">还没有导入照片。</li>}
      </ul>
    </>}
    {message && <p className="storage-message" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section></StudioDialog>;
}
