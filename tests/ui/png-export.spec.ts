import {test,expect} from '@playwright/test';
import path from 'node:path';
import {readFile} from 'node:fs/promises';

test('真实 Photoshop 生成原尺寸16位 PNG 并自动下载，重开恢复成片',async({page})=>{
 test.skip(process.env.RAW_STUDIO_TEST_PHOTOSHOP!=='1','Requires real Photoshop');
 test.setTimeout(180000);
 await page.goto('/');await page.getByRole('button',{name:'导入 NEF 照片'}).click();
 await page.getByLabel('NEF 文件').setInputFiles(path.resolve('DSC_0002.NEF'));
 await page.getByRole('button',{name:'导入并分析原片'}).click();
 await expect(page.getByRole('button',{name:'关闭导入'})).toHaveCount(0,{timeout:40000});
 const panel=page.getByRole('region',{name:'PNG 成片导出'});
 await expect(panel.getByRole('button',{name:'导出 PNG 成片'})).toBeEnabled({timeout:40000});
 await page.locator('#Exposure2012').fill('0.5');
 const rendering=page.waitForResponse(r=>r.url().endsWith('/png')&&r.request().method()==='POST');
 const download=page.waitForEvent('download',{timeout:120000});
 await panel.getByRole('button',{name:'导出 PNG 成片'}).click();
 const response=await rendering;expect(response.status()).toBe(202);
 expect(response.request().postDataJSON().overrides.Exposure2012).toBe(.5);
 const file=await download;expect(file.suggestedFilename()).toBe('DSC_0002-后期.png');
 await file.saveAs(path.resolve('work/ui-png-export.png'));
 const bytes=await readFile(path.resolve('work/ui-png-export.png'));
 expect(bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
 expect(bytes[24]).toBe(16);expect(bytes[25]).toBe(2);
 expect(bytes.readUInt32BE(16)).toBeGreaterThan(5000);
 await expect(panel.getByText('PNG 成片已保存。')).toBeVisible();
 await page.reload();await expect(panel.getByRole('button',{name:'保存已生成的 PNG'})).toBeVisible();
});

test('PNG失败可重试，XMP导出保留',async({page})=>{
 await page.route('**/api/photoshop',r=>r.fulfill({json:{available:true}}));
 await page.route(/\/api\/jobs\/[a-f0-9]+\/png$/,r=>r.request().method()==='GET'?r.fulfill({json:null}):r.fulfill({status:409,json:{detail:'Photoshop 正忙，请稍后重试'}}));
 await page.goto('/');await page.getByRole('button',{name:'导入 NEF 照片'}).click();
 await page.getByLabel('NEF 文件').setInputFiles(path.resolve('DSC_0002.NEF'));
 await page.getByRole('button',{name:'导入并分析原片'}).click();
 await expect(page.getByRole('button',{name:'关闭导入'})).toHaveCount(0,{timeout:40000});
 const panel=page.getByRole('region',{name:'PNG 成片导出'});
 await panel.getByRole('button',{name:'导出 PNG 成片'}).click();
 await expect(panel.getByRole('alert')).toContainText('Photoshop 正忙');
 await expect(panel.getByRole('button',{name:'导出 PNG 成片'})).toBeEnabled();
 await expect(page.getByRole('button',{name:'导出 XMP 预设'})).toBeEnabled();
});
