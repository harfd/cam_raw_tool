import { expect, test } from '@playwright/test';
import path from 'node:path';

test('工作台导入、键盘放大对比和最小桌面布局', async ({ page }) => {
  // Present this test's photo only, independently of prior local test runs.
  let imported = false;
  await page.route('**/api/jobs', async route => {
    if (route.request().method() === 'POST') {
      imported = true;
      return route.continue();
    }
    const jobs = imported ? await (await route.fetch()).json() : [];
    await route.fulfill({ json: jobs.slice(0, 1) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '选择 NEF 原片' })).toBeVisible();
  await page.screenshot({ path: 'work/studio-welcome.png' });
  const importButton = page.getByRole('button', { name: '导入 NEF 照片', exact: true });
  await importButton.click();
  await page.keyboard.press('Escape');
  await expect(importButton).toBeFocused();
  await importButton.press('Enter');
  await page.getByLabel('NEF 文件').setInputFiles(path.resolve('DSC_0002.NEF'));
  await page.getByRole('button', { name: '导入并分析原片' }).click();
  await expect(page.getByAltText('原始解码预览')).toBeVisible({ timeout: 40000 });
  await expect.poll(async () => (await page.getByAltText('调整后近似预览').getAttribute('src')) !==
    (await page.getByAltText('原始解码预览').getAttribute('src'))).toBe(true);
  const expand = page.getByRole('button', { name: '放大预览', exact: true });
  await expand.click();
  const dialog = page.getByRole('dialog', { name: '放大预览' });
  const handle = dialog.getByRole('slider');
  await dialog.getByRole('button', { name: '原片', exact: true }).click();
  await expect(handle).toHaveAttribute('aria-valuenow', '100');
  await dialog.getByRole('button', { name: '分屏对比' }).click();
  await handle.press('ArrowLeft');
  await expect(handle).toHaveAttribute('aria-valuenow', '48');
  await page.keyboard.press('Escape');
  await expect(expand).toBeFocused();
  await expect(page.getByRole('slider', { name: '前后对比分割线' })).toHaveAttribute('aria-valuenow', '48');
  await page.screenshot({ path: 'work/studio-develop.png' });
  const tools = page.getByRole('navigation', { name: '调色工作区导航' });
  await tools.getByRole('button', { name: '导出' }).click();
  await expect(page.getByRole('button', { name: '导出 PNG 成片' })).toBeInViewport();
  await expect(page.getByRole('heading', { name: '导出', exact: true })).toBeFocused();
  await expect(page.locator('.viewer-frame .preview-canvas')).toBeInViewport({ ratio: .95 });
  await tools.getByRole('button', { name: 'AI 解读' }).click();
  await expect(page.getByRole('heading', { name: '画面解读' })).toBeInViewport();
  await tools.getByRole('button', { name: '预览' }).click();

  await page.setViewportSize({ width: 1000, height: 740 });
  await expect(page.getByRole('button', { name: '胶片模拟' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1000);
  await page.getByRole('button', { name: '胶片模拟' }).click();
  const stage = page.getByLabel('胶片效果预览区');
  const stock = page.getByLabel('胶片型号');
  await expect(stock).toBeVisible();
  const stageBox = (await stage.boundingBox())!;
  const stockBox = (await stock.boundingBox())!;
  expect(stockBox.x).toBeGreaterThanOrEqual(stageBox.x + stageBox.width - 1);
  await expect(stock).toBeInViewport();
  await expect(page.getByAltText('胶片模拟结果')).toBeVisible({ timeout: 100000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'work/studio-film.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await stock.scrollIntoViewIfNeeded();
  await expect(stock).toBeInViewport();
});
