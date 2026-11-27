import {test,expect} from '@playwright/test';
import path from 'node:path';
import {readFile} from 'node:fs/promises';

test('自动预览合并连续调整、串行追踪最新设置，取消及失败不循环重试',async({page})=>{
 const image=await readFile(path.resolve('src-tauri/icons/32x32.png'));
 let task:any={status:'idle'},posts:any[]=[],hold=false,fail=false;
 await page.route('**/api/film/catalog',r=>r.fulfill({json:{available:true,films:[{id:'kodak_portra_400',name:'Portra'},{id:'kodak_gold_200',name:'Gold'}],papers:[{id:'kodak_portra_endura',name:'Endura'}]}}));
 await page.route(/\/api\/jobs\/[a-f0-9]+\/film(?:\/.*)?$/,async r=>{
  const url=r.request().url();
  if(url.endsWith('/render')){
   const options=r.request().postDataJSON();posts.push(options);
   if(fail)return r.fulfill({status:409,json:{detail:'test busy'}});
   task={status:'running',stage:'测试渲染中',operation:posts.length.toString(16).padStart(32,'0'),options,local_snapshot:[],previous:task.status==='complete'?task:task.previous};
   return r.fulfill({status:202,json:task});
  }
  if(url.endsWith('/cancel')){task={...task,status:'cancelled',stage:'已取消'};return r.fulfill({json:task});}
  if(url.endsWith('/preview')||url.endsWith('/before'))return r.fulfill({body:image,contentType:'image/png'});
  if(task.status==='running'&&!hold)task={...task,status:'complete',result:{filename:'preview.jpg',width:32,height:32,bit_depth:8},elapsed_seconds:1};
  return r.fulfill({json:task});
 });
 await page.goto('/');await page.getByRole('button',{name:'导入 NEF 照片'}).click();
 await page.getByLabel('NEF 文件').setInputFiles(path.resolve('DSC_0002.NEF'));
 await page.getByRole('button',{name:'导入并分析原片'}).click();
 await expect(page.getByRole('button',{name:'关闭导入'})).toHaveCount(0,{timeout:40000});
 await page.getByRole('button',{name:'胶片模拟'}).click();
 const panel=page.getByRole('region',{name:'胶片模拟'});
 await expect(panel.getByLabel('胶片效果预览区')).toBeVisible({timeout:40000});
 await expect(panel.getByAltText('胶片模拟结果')).toBeVisible();expect(posts).toHaveLength(1);
 hold=true;
 await panel.getByLabel('胶片曝光',{exact:true}).fill('0.2');
 await panel.getByLabel('胶片曝光',{exact:true}).fill('0.4');
 await panel.getByLabel('胶片曝光',{exact:true}).fill('0.6');
 await expect.poll(()=>posts.length).toBe(2);expect(posts[1].exposure).toBe(.6);
 await expect(panel.getByLabel('胶片曝光',{exact:true})).toBeEnabled();
 await panel.getByLabel('胶片曝光',{exact:true}).fill('0.9');
 await page.waitForTimeout(1000);expect(posts).toHaveLength(2);
 hold=false;
 await expect.poll(()=>posts.length,{timeout:7000}).toBe(3);expect(posts[2].exposure).toBe(.9);
 await expect(panel.getByRole('button',{name:'生成胶片预览'})).toBeEnabled();
 hold=true;await panel.getByLabel('胶片型号').selectOption('kodak_gold_200');
 await expect.poll(()=>posts.length).toBe(4);
 await panel.getByRole('button',{name:'取消渲染'}).click();
 await expect(panel.getByLabel('自动更新胶片预览')).not.toBeChecked();
 await page.waitForTimeout(1200);expect(posts).toHaveLength(4);
 fail=true;await panel.getByLabel('自动更新胶片预览').check();
 await expect(panel.getByRole('alert')).toContainText('test busy');
 await page.waitForTimeout(1800);expect(posts).toHaveLength(5);
 await page.screenshot({path:'work/ui-film-auto-preview.png',fullPage:true});
});
