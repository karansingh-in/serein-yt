import { mkdirSync } from 'node:fs';
import { BASE, withBrowser } from './harness.mjs';

const OUT = 'docs/screens';

const sizes = [
  ['ipad-landscape', 1180, 820],
  ['ipad-portrait', 820, 1180],
  ['phone', 390, 844],
];

const screens = [
  ['home', '/'],
  ['watch', '/watch/fixture-01'],
  ['watch-pins', '/watch/fixture-01'],
  ['channel', '/channel/fixture-example-academy'],
  ['search', '/search?q=photosynthesis'],
  ['community', '/community'],
  ['resources', '/resources'],
  ['history', '/history'],
  ['settings', '/settings'],
  ['saved', '/saved'],
  ['install-guide', '/'],
  ['cozy', '/'],
];

mkdirSync(OUT, { recursive: true });

await withBrowser(async (browser) => {
  for (const [sizeName, width, height] of sizes) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        deviceScaleFactor: 2,
      });
      await context.addInitScript(() => {
        try {
          localStorage.setItem('serein:theme', 'auto');
        } catch {
          // ignore
        }
      });

      const page = await context.newPage();
      for (const [screenName, path] of screens) {
        await page.goto(BASE + path, { waitUntil: 'networkidle' });
        if (screenName === 'watch-pins') {
          await page.evaluate(() => {
            localStorage.setItem(
              'serein:v1:moments:fixture-01',
              JSON.stringify([{ videoId: 'fixture-01', seconds: 1200, at: Date.now() }]),
            );
          });
          await page.reload({ waitUntil: 'networkidle' });
        }
        if (screenName === 'install-guide') await page.locator('#install').click();
        // Let the celebration finish so the saved cozy shot shows the settled feed.
        if (screenName === 'cozy') {
          await page.locator('#free').click();
          await page.waitForTimeout(1500);
        }
        // walk the page so lazy thumbnails load before the full-page capture
        await page.evaluate(async () => {
          const step = window.innerHeight;
          for (let y = 0; y < document.body.scrollHeight; y += step) {
            window.scrollTo(0, y);
            await new Promise((resolve) => setTimeout(resolve, 60));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(300);
        const file = `${OUT}/${screenName}-${sizeName}-${theme}.png`;
        await page.screenshot({ path: file, fullPage: true });
        console.log(file);

        if (screenName === 'watch') {
          await page.getByRole('button', { name: 'bda kro video' }).click();
          await page.waitForTimeout(250);
          const maxFile = `${OUT}/watch-max-${sizeName}-${theme}.png`;
          await page.screenshot({ path: maxFile });
          console.log(maxFile);
          await page.keyboard.press('Escape');
        }
      }
      await context.close();
    }
  }

  // the two custom error states, at the size the owner will actually see them
  const errorContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
    deviceScaleFactor: 2,
  });
  const errorPage = await errorContext.newPage();
  const quotaRoute = (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: '{"error":"quota_exceeded"}',
    });
  await errorPage.route('**/api/videos**', quotaRoute);
  await errorPage.goto(BASE + '/search?q=quotaprobe&web=1', { waitUntil: 'networkidle' });
  const quotaFile = `${OUT}/search-quota-phone-dark.png`;
  await errorPage.screenshot({ path: quotaFile, fullPage: true });
  console.log(quotaFile);
  await errorPage.unroute('**/api/videos**', quotaRoute);

  await errorPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await errorPage.evaluate(() => {
    localStorage.setItem(
      'serein:v1:saved:search:v2:relevance\nnonstudyprobe\nsafe',
      JSON.stringify({ items: [], fetchedAt: Date.now(), source: 'api', reason: 'not_study' }),
    );
  });
  await errorPage.goto(BASE + '/search?q=nonstudyprobe', { waitUntil: 'networkidle' });
  const studyFile = `${OUT}/search-not-study-phone-dark.png`;
  await errorPage.screenshot({ path: studyFile, fullPage: true });
  console.log(studyFile);
  await errorContext.close();

  // the first second of the window, when the rose celebration is still on screen
  const celebrationContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
    deviceScaleFactor: 2,
  });
  const celebrationPage = await celebrationContext.newPage();
  await celebrationPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await celebrationPage.locator('#free').click();
  await celebrationPage.waitForTimeout(250);
  const celebrationFile = `${OUT}/cozy-celebration-phone-dark.png`;
  await celebrationPage.screenshot({ path: celebrationFile });
  console.log(celebrationFile);
  await celebrationContext.close();
});
