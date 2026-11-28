import { expect, test } from '@playwright/test';

const MB = 1024 * 1024;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

test('存储管理：查看占用、清除缓存和按时间清理', async ({ page }) => {
  const jobs = [
    { id: 'a'.repeat(32), filename: 'old.NEF', created_at: daysAgo(100), status: 'complete', busy: false, in_library: false, total: 150 * MB, cache: 120 * MB, results: 2 * MB },
    { id: 'b'.repeat(32), filename: 'busy.NEF', created_at: daysAgo(90), status: 'analyzing', busy: true, in_library: true, total: 30 * MB, cache: 0, results: 0 },
    { id: 'c'.repeat(32), filename: 'recent.NEF', created_at: daysAgo(2), status: 'ready', busy: false, in_library: true, total: 146 * MB, cache: 120 * MB, results: 0 },
  ];
  const report = { data_dir: 'C:/Users/me/AppData/Local/AI RAW Studio', library_limit: 30, jobs,
    totals: { jobs: 326 * MB, cache: 240 * MB, results: 2 * MB, orphans: 25 * MB, orphan_count: 1, engine_cache: 10 * MB } };
  const cleanups: unknown[] = [];
  await page.route('**/api/jobs', route => route.fulfill({ json: [] }));
  await page.route('**/api/storage', route => route.fulfill({ json: report }));
  await page.route('**/api/storage/cache/clear', route => route.fulfill({ json: { freed: 240 * MB, skipped: 0 } }));
  await page.route('**/api/storage/cleanup', route => {
    cleanups.push(route.request().postDataJSON());
    return route.fulfill({ json: { deleted: ['a'.repeat(32)], skipped: [], failed: [], orphans_removed: 0, freed: 150 * MB } });
  });
  await page.goto('/');
  const open = page.getByRole('button', { name: '存储管理' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '存储管理' });
  await expect(dialog.getByText('361 MB')).toBeVisible();
  await expect(dialog.getByText('未在照片库列表中')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '删除 busy.NEF' })).toBeDisabled();
  await page.screenshot({ path: 'work/storage-dialog.png' });

  await dialog.getByRole('button', { name: /清除 240 MB/ }).click();
  await expect(dialog.getByRole('status')).toHaveText('已释放 240 MB。');

  // 30 days: only old.NEF qualifies; busy.NEF is skipped on the client too.
  await dialog.getByRole('button', { name: '删除 1 张（150 MB）' }).click();
  await dialog.getByRole('button', { name: '确认删除 1 张' }).click();
  await expect(dialog.getByRole('status')).toHaveText('已删除 1 张照片，释放 150 MB。');
  expect(cleanups).toEqual([{ older_than_days: 30 }]);
  await dialog.getByLabel('删除多少天前导入的照片').selectOption('180');
  await expect(dialog.getByRole('button', { name: /删除 0 张/ })).toBeDisabled();

  await dialog.getByRole('button', { name: '清理 25.0 MB' }).click();
  await expect.poll(() => cleanups.length).toBe(2);
  expect(cleanups[1]).toEqual({ orphans: true });

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await page.setViewportSize({ width: 800, height: 800 });
  await expect(open).toBeInViewport();
  await page.screenshot({ path: 'work/storage-sidebar-800.png' });
  await page.setViewportSize({ width: 640, height: 800 });
  await expect(open).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
  await open.click();
  await expect(dialog.getByText('总占用')).toBeVisible();
  await page.screenshot({ path: 'work/storage-dialog-narrow.png' });
});
