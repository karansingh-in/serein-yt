import { BASE, withBrowser } from './harness.mjs';

const problems = [];
const check = (ok, message) => {
  if (!ok) problems.push(message);
};

await withBrowser(async (browser) => {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const page = await context.newPage();
  // Offline fetches fail on purpose; their console noise is not a regression.
  let offline = false;
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    if (!offline && message.type() === 'error' && !message.text().includes('youtube')) {
      problems.push(`console: ${message.text()}`);
    }
  });

  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const total = await page.locator('.card').count();
  check(total > 0, `home rendered no cards (${total})`);

  // every tap acknowledges the press, including cards
  const firstCard = page.locator('.card').first();
  const cardBox = await firstCard.boundingBox();
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  const pressed = await firstCard.evaluate((element) => getComputedStyle(element).transform);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  check(pressed !== 'none', 'tapping a card has no press feedback');

  await page.getByRole('link', { name: 'Zoology' }).click();
  await page.waitForURL(/topic=zoology/);
  const filtered = await page.locator('.card').count();
  check(filtered === 3, `topic tab showed ${filtered} cards, expected 3`);

  const title = await page.locator('.card__title').first().innerText();
  await page.locator('.card').first().click();
  await page.waitForURL(/\/watch\//);
  const frame = await page.locator('.stage iframe').getAttribute('src');
  check(
    Boolean(frame?.includes('youtube-nocookie.com/embed/')),
    `watch iframe src looks wrong: ${frame}`,
  );
  const heading = await page.locator('.watch__title').innerText();
  check(heading === title, 'watch heading does not match the card title');

  // opening a known lecture must mount the player once, not paint and throw it away
  const mountContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  await mountContext.addInitScript(() => {
    window.__mounts = 0;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'IFRAME') window.__mounts += 1;
          if (node.querySelectorAll) window.__mounts += node.querySelectorAll('iframe').length;
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const mountPage = await mountContext.newPage();
  await mountPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await mountPage.locator('.card').first().click();
  await mountPage.waitForURL(/\/watch\//);
  await mountPage.locator('.stage iframe').waitFor();
  // The player domain is blocked here, so networkidle is not a reliable signal.
  await mountPage.waitForTimeout(300);
  const mounts = await mountPage.evaluate(() => window.__mounts);
  check(mounts === 1, `opening a lecture mounted the player ${mounts} times`);
  check(
    (await mountPage.locator('[data-action="skip"]').count()) === 2,
    'the ten-second skip controls are missing',
  );
  await mountPage.locator('[data-action="skip"][data-seconds="-10"]').click();
  await mountPage.locator('[data-action="skip"][data-seconds="10"]').click();
  await mountPage.keyboard.press('ArrowLeft');
  await mountPage.keyboard.press('ArrowRight');
  check(
    (await mountPage.evaluate(() => window.__mounts)) === 1,
    'a skip control remounted the player',
  );
  await mountContext.close();

  // the embed is told to report progress, and a saved position is passed back to it
  const embedSrc = await page.locator('.stage iframe').getAttribute('src');
  check(
    Boolean(embedSrc?.includes('enablejsapi=1') && embedSrc.includes('origin=')),
    `embed is not asked to report progress: ${embedSrc}`,
  );
  const watchedId = page.url().split('/watch/')[1];
  await page.evaluate((id) => {
    const entries = JSON.parse(localStorage.getItem('serein:history') ?? '[]');
    const entry = entries.find((item) => item.video.id === id);
    entry.position = 600;
    entry.duration = 3600;
    localStorage.setItem('serein:history', JSON.stringify(entries));
  }, watchedId);
  await page.reload({ waitUntil: 'networkidle' });
  const resumeSrc = await page.locator('.stage iframe').getAttribute('src');
  check(resumeSrc?.includes('start=600'), `saved position not passed to the embed: ${resumeSrc}`);
  check(
    (await page.locator('.watch__resume').innerText()).includes('10:00'),
    'resume note is missing or wrong',
  );
  // the real player is unreachable here, so hand the page a progress report by hand
  await page.evaluate(() => {
    const frame = document.querySelector('.stage iframe');
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({
          event: 'infoDelivery',
          info: { currentTime: 720.5, duration: 3600 },
        }),
        origin: 'https://www.youtube-nocookie.com',
        source: frame.contentWindow,
      }),
    );
  });
  const savedPosition = await page.evaluate(() => {
    const entries = JSON.parse(localStorage.getItem('serein:history') ?? '[]');
    return entries[0]?.position;
  });
  check(savedPosition === 720, `the player's position was not saved (${savedPosition})`);

  // chapter buttons come from the description and move the marker when tapped
  await page.goto(BASE + '/watch/fixture-01', { waitUntil: 'networkidle' });
  const chapterCount = await page.locator('.chapter').count();
  check(chapterCount === 4, `watch screen showed ${chapterCount} chapters, expected 4`);
  const boxes = await page.locator('.chapter').evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().y),
  );
  check(
    boxes.every((y, index) => index === 0 || y > boxes[index - 1]),
    `chapters are not stacked vertically (${boxes.join(', ')})`,
  );
  await page.locator('.chapter').nth(2).click();
  const activeChapter = await page.locator('.chapter.is-active .chapter__label').innerText();
  check(
    activeChapter === 'Hanging mass and pulley',
    `tapping a chapter did not move the marker (${activeChapter})`,
  );

  // playback speed is remembered and offered on every watch screen
  await page.locator('.speed__btn[data-rate="1.25"]').click();
  check(
    (await page.evaluate(() => localStorage.getItem('serein:rate'))) === '1.25',
    'playback speed was not saved',
  );
  await page.reload({ waitUntil: 'networkidle' });
  check(
    (await page.locator('.speed__btn[data-rate="1.25"]').getAttribute('aria-pressed')) === 'true',
    'playback speed did not survive a reload',
  );

  // pins remember a moment and seek back to it without repainting the player
  const report = (seconds) =>
    page.evaluate((at) => {
      const frame = document.querySelector('.stage iframe');
      window.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({
            event: 'infoDelivery',
            info: { currentTime: at, duration: 3600 },
          }),
          origin: 'https://www.youtube-nocookie.com',
          source: frame.contentWindow,
        }),
      );
    }, seconds);
  await report(1200);
  await page.locator('.watch__pin').click();
  check((await page.locator('.moment').count()) === 1, 'pinning a moment did not add a row');
  check(
    (await page.locator('.moment').innerText()).includes('20:00'),
    'the pinned moment shows the wrong time',
  );
  await report(0);
  await page.locator('.moment__seek').click();
  check(
    (await page.locator('.chapter.is-active .chapter__label').innerText()) ===
      'Hanging mass and pulley',
    'seeking to a pin did not move the chapter marker',
  );
  await page.locator('.moment__remove').click();
  check((await page.locator('.moment').count()) === 0, 'remove did not clear the pin');
  await page.evaluate((id) => {
    const pins = Array.from({ length: 21 }, (_, index) => ({
      videoId: id,
      seconds: index * 10,
      at: Date.now() - index * 1000,
    }));
    localStorage.setItem(`serein:v1:moments:${id}`, JSON.stringify(pins));
  }, page.url().split('/watch/')[1]);
  await page.reload({ waitUntil: 'networkidle' });
  check((await page.locator('.moment').count()) === 20, 'the pin cap did not hold');

  // maximize fills the window without covering the player, Escape restores the page
  const before = await page.locator('.stage').boundingBox();
  await page.getByRole('button', { name: 'bda kro video' }).click();
  check(
    (await page.locator('.watch.is-max').count()) === 1,
    'maximize did not expand the player',
  );
  check(
    (await page.locator('.watch__title').isVisible()) === false,
    'maximize left the page text visible',
  );
  const after = await page.locator('.stage').boundingBox();
  check(
    Boolean(before && after && after.width > before.width),
    `maximized stage did not grow (${before?.width} -> ${after?.width})`,
  );
  await page.keyboard.press('Escape');
  check(
    (await page.locator('.watch.is-max').count()) === 0,
    'Escape did not leave the maximized player',
  );
  check(
    (await page.getByRole('button', { name: 'bda kro video' }).count()) === 1,
    'leaving maximize lost the button label',
  );

  await page.goto(BASE + '/?topic=zoology', { waitUntil: 'networkidle' });
  await page.waitForURL(/topic=zoology/);
  const seen = await page.locator('.card.is-seen').count();
  check(seen > 0, 'opened video was not dimmed in the feed');

  // the feed refresh button re-reads the topics and keeps the grid
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.waitForTimeout(500);
  check(
    (await page.locator('.card').count()) > 0,
    'refresh emptied the feed',
  );

  // a channel name opens that channel, unfiltered
  await page.locator('.card').first().click();
  await page.waitForURL(/\/watch\//);
  const channelHref = await page.locator('.watch__channel').getAttribute('href');
  check(Boolean(channelHref), 'watch screen has no channel link');
  await page.goto(BASE + channelHref);
  check(
    (await page.locator('.card').count()) > 0,
    'channel page showed no videos',
  );

  // community is one tab away and lists the subreddits
  await page.goto(BASE + '/community', { waitUntil: 'networkidle' });
  check(
    (await page.locator('.community__link').count()) === 8,
    'community page is missing subreddit links',
  );

  await page.goto(BASE + '/resources', { waitUntil: 'networkidle' });
  check(
    (await page.locator('.community__link').count()) === 4,
    'resources page is missing links',
  );

  await page.goto(BASE + '/history', { waitUntil: 'networkidle' });
  check(
    (await page.locator('.row').count()) > 0,
    'history did not remember the watched video',
  );

  check(
    /\d/.test(await page.locator('#countdown').innerText()),
    'exam countdown is missing',
  );

  // the bar toggle switches theme and the bar no longer links to settings
  const themeBefore = await page.locator('html').getAttribute('data-theme');
  await page.locator('#theme-toggle').click();
  check(
    (await page.locator('html').getAttribute('data-theme')) !== themeBefore,
    'bar theme toggle did not switch the theme',
  );

  await page.goto(BASE + '/settings', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Dark' }).click();
  check(
    (await page.locator('html').getAttribute('data-theme')) === 'dark',
    'theme button did not switch to dark',
  );
  await page.reload({ waitUntil: 'networkidle' });
  check(
    (await page.locator('html').getAttribute('data-theme')) === 'dark',
    'theme did not survive a reload',
  );

  await page.goto(BASE + '/search?q=photosynthesis', { waitUntil: 'networkidle' });
  check(
    (await page.locator('.row').count()) > 0,
    'search found no results for "photosynthesis"',
  );

  // a deep link to a video that is not in the topic cache still plays
  const deepWatch = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const deepPage = await deepWatch.newPage();
  await deepPage.goto(BASE + '/watch/fixture-02', { waitUntil: 'networkidle' });
  await deepPage
    .waitForFunction(() => Boolean(document.querySelector('.watch__title')), null, { timeout: 5000 })
    .catch(() => {});
  check(
    (await deepPage.locator('.watch__title').count()) > 0,
    'a deep-linked video that is not in the topic cache did not load',
  );
  await deepWatch.close();

  // sorting by newest is one control away and keeps results
  await page.getByRole('link', { name: 'Newest' }).click();
  await page.waitForURL(/sort=newest/);
  check(
    (await page.locator('.row').count()) > 0,
    'newest sort emptied the results',
  );

  // home remembers what was watched and shows a daily line
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  check(
    (await page.locator('.continue .card').count()) > 0,
    'continue watching is missing after a video was opened',
  );
  check(
    (await page.locator('.feed-line').innerText()) ===
      '13 ghante pdh kr dikhaungi, aaj tum dekh lena',
    'daily line is missing or wrong',
  );

  // a cold visit straight to /search must query the API itself, not rely on the home feed
  const coldSearch = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const deep = await coldSearch.newPage();
  await deep.goto(BASE + '/search?q=photosynthesis', { waitUntil: 'networkidle' });
  await deep
    .waitForFunction(() => document.querySelectorAll('.row').length > 0, null, { timeout: 5000 })
    .catch(() => {});
  check(
    (await deep.locator('.row').count()) > 0,
    'cold /search found no results for "photosynthesis"',
  );
  await coldSearch.close();

  await page.goto(BASE + '/search?q=zzzz', { waitUntil: 'networkidle' });
  const empty = await page.locator('.empty').innerText();
  check(empty.includes('No study results'), `empty search state missing: ${empty}`);

  // the API failing on a cold start must produce the error state, not a blank page
  const cold = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const failing = await cold.newPage();
  await failing.route('**/api/videos**', (route) => route.fulfill({ status: 502, body: '{}' }));
  await failing.goto(BASE + '/', { waitUntil: 'networkidle' });
  const failure = await failing.locator('.empty').innerText();
  check(
    failure.includes("Couldn't load your topics"),
    `error state missing when the API fails: ${failure}`,
  );
  await cold.close();

  // a repeated search comes from storage instead of spending 100 quota units again
  await page.goto(BASE + '/search?q=newton', { waitUntil: 'networkidle' });
  const firstRows = await page.locator('.row').count();
  check(firstRows > 0, 'search before the reload found nothing');
  const savedKeys = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith('serein:v1:saved:search:')),
  );
  check(savedKeys.length > 0, 'the search answer was never written to storage');
  offline = true;
  await context.setOffline(true);
  await page.goto(BASE + '/search?q=newton', { waitUntil: 'load' });
  await page.waitForSelector('.row', { timeout: 5000 }).catch(() => {});
  const repeatRows = await page.locator('.row').count();
  const reachFailed = await page.getByText(/Couldn't reach search/).count();
  check(
    repeatRows === firstRows && reachFailed === 0,
    `a repeated search went back to the API (${repeatRows} rows, failure note ${reachFailed})`,
  );
  await context.setOffline(false);
  offline = false;

  // a search answer younger than a day still loads without spending another search
  const cacheContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const cachePage = await cacheContext.newPage();
  await cachePage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await cachePage.evaluate(() => {
    const video = {
      id: 'cache-01',
      title: 'Cached gravity lecture',
      channel: 'Physics Wallah',
      channelId: 'pw',
      description: 'A saved NEET lecture.',
      thumbnail: '',
      durationSec: 3600,
      publishedAt: new Date().toISOString(),
    };
    localStorage.setItem(
      'serein:v1:saved:search:v2:relevance\ncacheprobe\nsafe',
      JSON.stringify({
        items: [video],
        fetchedAt: Date.now() - 12 * 3600_000,
        source: 'api',
      }),
    );
  });
  const cacheUrls = [];
  cachePage.on('request', (request) => cacheUrls.push(request.url()));
  await cachePage.goto(BASE + '/search?q=cacheprobe', { waitUntil: 'networkidle' });
  check(
    (await cachePage.locator('.row', { hasText: 'Cached gravity lecture' }).count()) === 1,
    'a 12-hour-old saved search did not load',
  );
  check(
    !cacheUrls.some((url) => url.includes('/api/videos') && url.includes('q=cacheprobe')),
    'a saved search younger than a day spent another search',
  );
  await cacheContext.close();

  // the two custom messages, in the owner's exact words
  const quotaText =
    'raat 12 bje ke baad se aur search kr skti ho, sorry agar tum yeh message dekh rhi pr free plan me limited searches rehte h, raat tk wait karlo, please. agar nhi ho payega toh mujhe msg kro mai youtube allow kr dunga, cutu';
  const shramText = 'Shram aati h? yeh pdhai ka time h na. enjoyment ke liye 40:00 ko on krlo';

  const quotaContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const quotaPage = await quotaContext.newPage();
  await quotaPage.route('**/api/videos**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"quota_exceeded"}' }),
  );
  await quotaPage.goto(BASE + '/search?q=quotaprobe&web=1', { waitUntil: 'networkidle' });
  check((await quotaPage.innerText('body')).includes(quotaText), 'the custom quota message was missing');
  await quotaContext.close();

  const shramContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const shramPage = await shramContext.newPage();
  await shramPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await shramPage.evaluate(() => {
    localStorage.setItem(
      'serein:v1:saved:search:v2:relevance\nnonstudyprobe\nsafe',
      JSON.stringify({
        items: [],
        fetchedAt: Date.now(),
        source: 'api',
        reason: 'not_study',
      }),
    );
  });
  await shramPage.goto(BASE + '/search?q=nonstudyprobe', { waitUntil: 'networkidle' });
  check((await shramPage.innerText('body')).includes(shramText), 'the custom non-study message was missing');
  await shramContext.close();

  // a local topic match answers the query before a search is spent
  const localContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const localPage = await localContext.newPage();
  await localPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await localPage.evaluate(() => {
    localStorage.setItem(
      'serein:v1:physics',
      JSON.stringify({
        items: [
          {
            id: 'local-01',
            title: 'Localprobe lecture',
            channel: 'Physics Wallah',
            channelId: 'pw',
            description: 'A saved NEET lecture.',
            thumbnail: '',
            durationSec: 3600,
            publishedAt: new Date().toISOString(),
          },
        ],
        fetchedAt: Date.now(),
        source: 'api',
      }),
    );
  });
  await localPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  const localUrls = [];
  localPage.on('request', (request) => localUrls.push(request.url()));
  await localPage.goto(BASE + '/search?q=localprobe', { waitUntil: 'networkidle' });
  check(
    (await localPage.locator('.row', { hasText: 'Localprobe lecture' }).count()) === 1,
    'a local topic match did not answer the search',
  );
  check(
    (await localPage.getByText('Search online').count()) === 1,
    'the Search online control was missing for a local answer',
  );
  check(
    !localUrls.some((url) => url.includes('/api/videos') && url.includes('q=localprobe')),
    'a local answer spent a search',
  );
  if ((await localPage.getByText('Search online').count()) === 1) {
    await localPage.getByText('Search online').click();
    await localPage.waitForLoadState('networkidle');
  }
  check(
    localUrls.some((url) => url.includes('/api/videos') && url.includes('q=localprobe')),
    'Search online did not send a request',
  );
  await localContext.close();

  // Search online must force the network even when both a local and a saved answer exist
  const bothContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const bothPage = await bothContext.newPage();
  await bothPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await bothPage.evaluate(() => {
    const video = (id, title) => ({
      id,
      title,
      channel: 'Physics Wallah',
      channelId: 'pw',
      description: 'A saved NEET lecture.',
      thumbnail: '',
      durationSec: 3600,
      publishedAt: new Date().toISOString(),
    });
    localStorage.setItem(
      'serein:v1:physics',
      JSON.stringify({
        items: [video('both-local', 'Combinedprobe local lecture')],
        fetchedAt: Date.now(),
        source: 'api',
      }),
    );
    localStorage.setItem(
      'serein:v1:saved:search:v2:relevance\ncombinedprobe\nsafe',
      JSON.stringify({
        items: [video('both-saved', 'Combinedprobe saved lecture')],
        fetchedAt: Date.now(),
        source: 'api',
      }),
    );
  });
  await bothPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  const bothUrls = [];
  bothPage.on('request', (request) => bothUrls.push(request.url()));
  await bothPage.goto(BASE + '/search?q=combinedprobe', { waitUntil: 'networkidle' });
  check(
    (await bothPage.locator('.row', { hasText: 'Combinedprobe local lecture' }).count()) === 1,
    'the local answer did not win over the saved answer',
  );
  await bothPage.getByText('Search online').click();
  await bothPage.waitForLoadState('networkidle');
  check(
    bothUrls.some((url) => url.includes('/api/videos') && url.includes('q=combinedprobe')),
    'Search online reused a saved answer instead of forcing a call',
  );
  await bothContext.close();

  // Search Refresh is explicit and bypasses the saved answer
  const refreshSearchContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const refreshSearchPage = await refreshSearchContext.newPage();
  await refreshSearchPage.goto(BASE + '/search?q=refreshprobe&web=1', { waitUntil: 'networkidle' });
  const refreshSearchUrls = [];
  refreshSearchPage.on('request', (request) => refreshSearchUrls.push(request.url()));
  await refreshSearchPage.locator('[data-action="search-refresh"]').click();
  await refreshSearchPage.waitForLoadState('networkidle');
  check(
    refreshSearchUrls.some(
      (url) =>
        url.includes('/api/videos') && url.includes('q=refreshprobe') && url.includes('refresh=1'),
    ),
    'Search Refresh did not ask for a fresh answer',
  );
  await refreshSearchContext.close();

  // Refresh all on All is a two-step action; Escape and Cancel spend nothing
  const refreshAllContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const refreshAllPage = await refreshAllContext.newPage();
  await refreshAllPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  const refreshAllUrls = [];
  refreshAllPage.on('request', (request) => refreshAllUrls.push(request.url()));
  const freshCount = () =>
    refreshAllUrls.filter((url) => url.includes('/api/videos') && url.includes('refresh=1')).length;
  await refreshAllPage.locator('[data-action="refresh-all"]').first().click();
  check(
    (await refreshAllPage.locator('#refresh-confirm').isVisible()) === true,
    'Refresh all did not ask for confirmation',
  );
  check(freshCount() === 0, 'the first Refresh all tap spent a search');
  await refreshAllPage.keyboard.press('Escape');
  check(
    (await refreshAllPage.locator('#refresh-confirm').isVisible()) === false,
    'Escape did not close the Refresh all confirmation',
  );
  check(freshCount() === 0, 'Escape still spent a search');
  await refreshAllPage.locator('[data-action="refresh-all"]').first().click();
  await refreshAllPage.locator('[data-action="refresh-all-cancel"]').click();
  check(freshCount() === 0, 'Cancel still spent a search');
  await refreshAllPage.locator('[data-action="refresh-all"]').first().click();
  await refreshAllPage.locator('[data-action="refresh-all-confirm"]').click();
  await refreshAllPage.waitForLoadState('networkidle');
  check(freshCount() === 6, `confirming Refresh all sent ${freshCount()} refreshes, not 6`);
  await refreshAllContext.close();

  // a subject tab keeps its one-step Refresh
  const subjectContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const subjectPage = await subjectContext.newPage();
  await subjectPage.goto(BASE + '/?topic=physics', { waitUntil: 'networkidle' });
  const subjectUrls = [];
  subjectPage.on('request', (request) => subjectUrls.push(request.url()));
  await subjectPage.locator('[data-action="refresh"]').first().click();
  await subjectPage.waitForLoadState('networkidle');
  const subjectRefreshes = subjectUrls.filter(
    (url) => url.includes('/api/videos') && url.includes('refresh=1'),
  );
  check(subjectRefreshes.length === 1, 'a subject tab did not refresh only its topic');
  check(subjectRefreshes[0]?.includes('topic=physics') === true, 'the wrong topic was refreshed');
  check(
    (await subjectPage.locator('#refresh-confirm').isVisible()) === false,
    'a subject tab showed the Refresh all confirmation',
  );
  await subjectContext.close();

  // daily unrestricted window: counts only while running, survives a new tab and a reload
  check(
    (await page.locator('#free-time').innerText()) === '40:00',
    'free window did not start at 40:00',
  );
  await page.locator('#free').click();
  check(
    (await page.locator('#free').getAttribute('aria-pressed')) === 'true',
    'free window did not start',
  );

  const apiUrls = [];
  const capture = (request) => apiUrls.push(request.url());
  page.on('request', capture);
  await page.goto(BASE + '/search?q=freewindowprobe', { waitUntil: 'networkidle' });
  check(
    apiUrls.some((url) => url.includes('q=freewindowprobe') && url.includes('free=1')),
    'an unrestricted search did not ask the API to lift the blocklist',
  );

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('serein:free') ?? '{}');
    saved.since = Date.now() - 10 * 60_000;
    localStorage.setItem('serein:free', JSON.stringify(saved));
  });
  const newTab = await context.newPage();
  await newTab.goto(BASE + '/', { waitUntil: 'networkidle' });
  await newTab
    .waitForFunction(() => document.querySelector('#free-time')?.textContent === '30:00', null, {
      timeout: 5000,
    })
    .catch(() => {});
  const newTabTime = await newTab.locator('#free-time').innerText();
  check(
    newTabTime === '30:00' || /^29:5\d$/.test(newTabTime),
    'a new tab did not show the ten minutes already spent',
  );
  await newTab.close();

  await page.locator('#free').click();
  check(
    (await page.locator('#free').getAttribute('aria-pressed')) === 'false',
    'free window did not pause',
  );
  await page.goto(BASE + '/search?q=blockedagainprobe', { waitUntil: 'networkidle' });
  check(
    apiUrls.some((url) => url.includes('q=blockedagainprobe') && !url.includes('free=1')),
    'a paused window still asked the API to lift the blocklist',
  );
  page.off('request', capture);
  await page.reload({ waitUntil: 'networkidle' });
  await page
    .waitForFunction(() => document.querySelector('#free-time')?.textContent === '30:00', null, {
      timeout: 5000,
    })
    .catch(() => {});
  const afterReload = await page.locator('#free-time').innerText();
  // A second can pass between planting the anchor and clicking pause; what matters is
  // that the remaining time survived the reload rather than resetting to 40:00.
  check(
    afterReload === '30:00' || /^29:5\d$/.test(afterReload),
    `paused time did not survive a reload (showed ${afterReload})`,
  );

  // a Home Screen shortcut is offered until the app is already installed
  check(await page.locator('#install').isVisible(), 'Home Screen shortcut button is missing');
  const installedContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  await installedContext.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
  });
  const installedPage = await installedContext.newPage();
  await installedPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  check(
    !(await installedPage.locator('#install').isVisible()),
    'Home Screen shortcut is still shown when already installed',
  );
  await installedContext.close();

  // the guide explains the two steps and hands the URL to the native share sheet
  await page.evaluate(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data) => {
        window.__shared = data;
      },
    });
  });
  await page.locator('#install').click();
  check(await page.locator('#install-guide').isVisible(), 'install guide did not open');
  check(
    (await page.locator('#install-guide').innerText()).includes('Add to Home Screen'),
    'install guide has no Add to Home Screen instruction',
  );
  check(
    await page.evaluate(() => document.activeElement?.id === 'install-share'),
    'install guide did not focus the Share button',
  );
  await page.locator('#install-share').click();
  const shared = await page.evaluate(() => window.__shared);
  check(
    shared?.url === new URL(BASE).origin + '/' && shared?.title === 'Serein',
    `share sheet got the wrong payload: ${JSON.stringify(shared)}`,
  );
  // cancelling the sheet is not a failure: no fallback message, panel stays open
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: () => Promise.reject(new DOMException('cancelled', 'AbortError')),
    });
    const status = document.getElementById('install-status');
    status.textContent = '';
    status.hidden = true;
  });
  await page.locator('#install-share').click();
  check(
    await page.locator('#install-status').isHidden(),
    'cancelling the share sheet showed a fallback message',
  );
  check(
    await page.locator('#install-guide').isVisible(),
    'cancelling the share sheet closed the guide',
  );
  await page.keyboard.press('Escape');
  check(
    !(await page.locator('#install-guide').isVisible()),
    'Escape did not close the install guide',
  );
  check(
    await page.evaluate(() => document.activeElement?.id === 'install'),
    'closing the install guide did not return focus to the shortcut',
  );
  await page.locator('#install').click();
  await page.locator('#install').click();
  check(
    !(await page.locator('#install-guide').isVisible()),
    'a second tap on the shortcut did not close the guide',
  );

  // with no share sheet, the link is copied and the manual path is spelled out
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        },
      },
    });
  });
  await page.locator('#install').click();
  await page.locator('#install-share').click();
  check(
    (await page.evaluate(() => window.__copied)) === new URL(BASE).origin + '/',
    'the no-share fallback did not copy the link',
  );
  check(
    (await page.locator('#install-status').innerText()).includes('Add to Home Screen'),
    'the no-share fallback did not explain the manual path',
  );
  await page.locator('#install-close').click();
  check(
    !(await page.locator('#install-guide').isVisible()),
    'Close did not dismiss the install guide',
  );
  await page.locator('#install').click();
  check(
    await page.locator('#install-status').isHidden(),
    'reopening the guide still showed the previous fallback message',
  );
  await page.locator('#install-close').click();

  // on a phone the panel sits below the wrapped bar, not over the search field
  const narrowContext = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const narrow = await narrowContext.newPage();
  await narrow.goto(BASE + '/', { waitUntil: 'networkidle' });
  await narrow.locator('#install').click();
  const searchBox = await narrow.locator('.search').boundingBox();
  const guideBox = await narrow.locator('#install-guide').boundingBox();
  check(
    Boolean(searchBox && guideBox && guideBox.y >= searchBox.y + searchBox.height - 1),
    `the install guide covers the search field on a phone (${guideBox?.y} vs ${searchBox?.y})`,
  );
  await narrowContext.close();

  // Save is a normal feature: exact button, Saved tab, blocked note, offline survival
  await page.goto(BASE + '/watch/fixture-01', { waitUntil: 'networkidle' });
  const watchTitle = await page.locator('.watch__title').innerText();
  await page.getByRole('button', { name: 'areh kya mst video h, save kro isko' }).click();
  check(
    (await page.locator('.watch__save').getAttribute('aria-pressed')) === 'true',
    'save button did not enter the saved state',
  );
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: 'Saved', exact: true }).click();
  await page.waitForURL(/\/saved/);
  check(
    (await page.locator('.row').first().innerText()).includes(watchTitle),
    'Saved tab did not list the saved video',
  );
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem('serein:v1:watchlater') ?? '[]');
    items.unshift({
      id: 'blocked-fixture',
      title: 'Bigg Boss latest episode',
      channel: 'Fixture Channel',
      channelId: 'fixture-channel',
      description: 'A blocked sample.',
      thumbnail: '',
      durationSec: 3600,
      publishedAt: new Date().toISOString(),
    });
    localStorage.setItem('serein:v1:watchlater', JSON.stringify(items));
  });
  await page.reload({ waitUntil: 'networkidle' });
  check(
    (await page.getByText('Start the window to play it.').count()) === 1,
    'a blocked saved video did not explain how to play it',
  );
  const blockedRow = page.locator('.row', { hasText: 'Bigg Boss latest episode' });
  check(
    !(await blockedRow.getAttribute('href'))?.includes('/watch/blocked-fixture'),
    'a blocked saved video still linked to a playable watch page',
  );
  offline = true;
  await context.setOffline(true);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.row', { timeout: 5000 }).catch(() => {});
  check(
    (await page.locator('.row').count()) === 2,
    'Saved rows did not survive an offline reload',
  );
  await context.setOffline(false);
  offline = false;
  await page.goto(BASE + '/watch/fixture-01', { waitUntil: 'networkidle' });
  await page.locator('.watch__save').click();
  check(
    (await page.locator('.watch__save').getAttribute('aria-pressed')) === 'false',
    'save button did not unsave the video',
  );

  // the study gate hides non-study answers everywhere until the window is on
  const gateContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const gatePage = await gateContext.newPage();
  await gatePage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await gatePage.evaluate(() => {
    const video = {
      id: 'nonstudy',
      title: 'Cricket highlights',
      channel: 'Sports TV',
      channelId: 'sports-tv',
      description: 'A match recap.',
      thumbnail: '',
      durationSec: 3600,
      publishedAt: new Date().toISOString(),
    };
    localStorage.setItem(
      'serein:v1:saved:v:nonstudy',
      JSON.stringify({ items: [video], fetchedAt: Date.now(), source: 'api' }),
    );
    localStorage.setItem(
      'serein:v1:saved:search:v2:relevance\ncricketprobe\nsafe',
      JSON.stringify({ items: [video], fetchedAt: Date.now(), source: 'api' }),
    );
    localStorage.setItem(
      'serein:v1:saved:search:v2:relevance\none shot probe\nsafe',
      JSON.stringify({ items: [video], fetchedAt: Date.now(), source: 'api' }),
    );
  });
  await gatePage.goto(BASE + '/watch/nonstudy', { waitUntil: 'networkidle' });
  check(
    (await gatePage.locator('.empty').innerText()).includes("can't play here"),
    'a non-study deep link played with the window off',
  );
  await gatePage.locator('#free').click();
  await gatePage.goto(BASE + '/watch/nonstudy', { waitUntil: 'networkidle' });
  check(
    (await gatePage.locator('.watch__title').count()) === 1,
    'the unrestricted window did not unlock the non-study deep link',
  );
  await gatePage.locator('#free').click();
  await gatePage.goto(BASE + '/search?q=cricketprobe', { waitUntil: 'networkidle' });
  check(
    (await gatePage.locator('.row', { hasText: 'Cricket highlights' }).count()) === 0,
    'a cached non-study search row leaked into normal browsing',
  );
  await gatePage.goto(BASE + '/search?q=one%20shot%20probe', { waitUntil: 'networkidle' });
  check(
    (await gatePage.locator('.row', { hasText: 'Cricket highlights' }).count()) === 1,
    'a one-shot query did not unlock the study gate',
  );
  await gateContext.close();

  // starting the window turns on the cozy mood and a local-only sparkle burst
  check(
    (await page.evaluate(() => document.documentElement.dataset.mood)) === undefined,
    'cozy mood was on before the window started',
  );
  await page.locator('#free').click();
  check(
    (await page.evaluate(() => document.documentElement.dataset.mood)) === 'cozy',
    'starting the window did not turn on the cozy mood',
  );
  check(
    (await page.locator('.sparkles i').count()) >= 8,
    'starting the window did not sparkle',
  );
  check(
    (await page.locator('.sparkles__label').count()) === 1 &&
      (await page.locator('.sparkles__label').innerText()) === 'enjoyment time',
    'the celebration did not show "enjoyment time"',
  );
  check(
    (await page.locator('.sparkles i.is-heart').count()) >= 1,
    'the celebration had no heart pieces',
  );
  const cozyTab = await context.newPage();
  await cozyTab.goto(BASE + '/', { waitUntil: 'networkidle' });
  check(
    (await cozyTab.evaluate(() => document.documentElement.dataset.mood)) === 'cozy',
    'a second tab did not show the cozy mood',
  );
  check(
    (await cozyTab.locator('.sparkles').count()) === 0,
    'a second tab sparked too',
  );
  await cozyTab.close();
  await page.locator('#free').click();
  check(
    (await page.evaluate(() => document.documentElement.dataset.mood)) === undefined,
    'pausing did not restore the normal theme',
  );
  const reduceContext = await browser.newContext({
    viewport: { width: 1180, height: 820 },
    reducedMotion: 'reduce',
  });
  const reducePage = await reduceContext.newPage();
  await reducePage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await reducePage.locator('#free').click();
  check(
    (await reducePage.locator('.sparkles').count()) === 0,
    'reduced motion still showed sparkles',
  );
  check(
    (await reducePage.locator('.sparkles__label').count()) === 0,
    'reduced motion still showed the celebration label',
  );
  await reduceContext.close();

  // a cold cozy feed must ask for leisure-all with the window flag, and must not keep
  // the empty answer the old study gate returned for it
  const coldCozyContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const coldCozyPage = await coldCozyContext.newPage();
  await coldCozyPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await coldCozyPage.evaluate(() => {
    localStorage.setItem(
      'serein:v1:leisure-all',
      JSON.stringify({ items: [], fetchedAt: Date.now(), source: 'api' }),
    );
    localStorage.setItem(
      'serein:history',
      JSON.stringify([
        {
          watchedAt: Date.now(),
          video: {
            id: 'old-1',
            title: 'Bigg Boss old episode',
            channel: 'Sample TV',
            channelId: 'sample-tv',
            description: '',
            thumbnail: '',
            durationSec: 3600,
            publishedAt: new Date().toISOString(),
          },
        },
      ]),
    );
  });
  await coldCozyPage.reload({ waitUntil: 'networkidle' });
  const coldCozyUrls = [];
  coldCozyPage.on('request', (request) => coldCozyUrls.push(request.url()));
  await coldCozyPage.locator('#free').click();
  await coldCozyPage.waitForFunction(
    () => document.querySelectorAll('.tabs .tab').length >= 5,
    null,
    { timeout: 5000 },
  );
  await coldCozyPage.waitForTimeout(500);
  check(
    coldCozyUrls.some(
      (url) =>
        url.includes('/api/videos') &&
        url.includes('topic=leisure-all') &&
        url.includes('free=1') &&
        url.includes('gate=2'),
    ),
    'a cold cozy feed did not ask for leisure-all with free=1 and gate=2',
  );
  check(
    (await coldCozyPage.getByText('Back to studies after this.').count()) === 1,
    'a cached empty window answer kept the feed empty',
  );
  check(
    (await coldCozyPage.locator('.continue').count()) === 0,
    'Continue watching was still shown inside the window',
  );
  await coldCozyContext.close();

  // the window replaces study tabs with five leisure tabs from one 18-video answer
  const cozyFeedContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const cozyFeedPage = await cozyFeedContext.newPage();
  await cozyFeedPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await cozyFeedPage.evaluate(() => {
    const titles = [
      'Bigg Boss latest episode',
      'Bhabi Ji Ghar Par Hai! | Full Ep. 2498',
      'Taarak Mehta Ka Ooltah Chashmah',
      'Indian politics today',
    ];
    const items = Array.from({ length: 18 }, (_, index) => ({
      id: `leisure-${index}`,
      title: `${titles[index % titles.length]} ${index + 1}`,
      channel: 'Sample TV',
      channelId: 'sample-tv',
      description: 'Sample leisure video.',
      thumbnail: '',
      durationSec: 3600,
      publishedAt: new Date().toISOString(),
    }));
    localStorage.setItem(
      'serein:v1:leisure-all',
      JSON.stringify({ items, fetchedAt: Date.now(), source: 'api' }),
    );
  });
  await cozyFeedPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  const cozyUrls = [];
  cozyFeedPage.on('request', (request) => cozyUrls.push(request.url()));
  await cozyFeedPage.locator('#free').click();
  await cozyFeedPage.waitForFunction(
    () => [...document.querySelectorAll('.tabs .tab')].some((tab) => tab.textContent === 'Big Boss'),
    null,
    { timeout: 5000 },
  );
  const cozyTabs = await cozyFeedPage.locator('.tabs .tab').allInnerTexts();
  check(
    ['All', 'Big Boss', 'Bhabhi ji ghar par hai', 'TMKOC', 'Indian Politics'].every((label) =>
      cozyTabs.includes(label),
    ),
    `cosy tabs missing: ${cozyTabs.join(', ')}`,
  );
  check(!cozyTabs.includes('Physics'), 'study tabs were still visible in the window');
  check(
    (await cozyFeedPage.locator('.feed-line').innerText()) === 'enjoyment time',
    'the daily line did not change to "enjoyment time"',
  );
  check(
    (await cozyFeedPage.locator('#countdown').isVisible()) === false,
    'the NEET counter was still visible in the window',
  );
  check(
    (await cozyFeedPage.locator('#install').isVisible()) === false,
    'the Home Screen plus was still visible in the window',
  );
  const cozyRows = await cozyFeedPage.locator('.card').count();
  check(cozyRows > 0 && cozyRows <= 18, `the cosy feed showed ${cozyRows} rows`);
  check(
    (await cozyFeedPage.getByText('Back to studies after this.').count()) === 1,
    'the cosy ending was missing',
  );
  check(
    !cozyUrls.some((url) => url.includes('/api/videos') && url.includes('q=')),
    'a planted leisure answer still spent a search',
  );
  await cozyFeedPage.getByRole('link', { name: 'Big Boss' }).click();
  await cozyFeedPage.waitForLoadState('networkidle');
  const filteredRows = await cozyFeedPage.locator('.card').count();
  check(
    filteredRows > 0 && filteredRows < cozyRows,
    `the Big Boss tab did not filter locally (${filteredRows} of ${cozyRows})`,
  );
  check(
    !cozyUrls.some((url) => url.includes('/api/videos') && url.includes('q=')),
    'switching leisure tabs spent a search',
  );
  await cozyFeedPage.getByRole('link', { name: 'Bhabhi ji ghar par hai' }).click();
  await cozyFeedPage.waitForLoadState('networkidle');
  check(
    (await cozyFeedPage.locator('.card').count()) > 0,
    'the Bhabhi tab hid And TV "Bhabi Ji" episodes',
  );
  await cozyFeedPage.goto(BASE + '/?topic=physics', { waitUntil: 'networkidle' });
  check(
    (await cozyFeedPage.getByRole('link', { name: 'Physics', exact: true }).count()) === 0,
    'a study deep link showed study tabs inside the window',
  );
  await cozyFeedPage.locator('#free').click();
  await cozyFeedPage.waitForFunction(
    () => [...document.querySelectorAll('.tabs .tab')].some((tab) => tab.textContent === 'Physics'),
    null,
    { timeout: 5000 },
  );
  check(
    (await cozyFeedPage.getByText('13 ghante pdh kr dikhaungi, aaj tum dekh lena').count()) === 1,
    'pausing did not restore the study daily line',
  );
  await cozyFeedContext.close();

  // pausing on a leisure tab must return to the study feed, not a dead topic URL
  const strandContext = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const strandPage = await strandContext.newPage();
  await strandPage.goto(BASE + '/', { waitUntil: 'networkidle' });
  await strandPage.locator('#free').click();
  await strandPage.getByRole('link', { name: 'Big Boss' }).click();
  await strandPage.waitForURL(/topic=big-boss/);
  await strandPage.locator('#free').click();
  await strandPage.waitForFunction(
    () => [...document.querySelectorAll('.tabs .tab')].some((tab) => tab.textContent === 'Physics'),
    null,
    { timeout: 5000 },
  );
  check(
    new URL(strandPage.url()).pathname === '/' && !strandPage.url().includes('topic='),
    'a paused leisure tab left a dead topic URL behind',
  );
  check(
    (await strandPage.locator('.card').count()) > 0,
    'pausing on a leisure tab showed an empty study feed',
  );
  await strandContext.close();

  // offline: the service worker must serve the shell and the saved feed, not an error page
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const controlled = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    await navigator.serviceWorker.ready;
    await new Promise((resolve) => setTimeout(resolve, 500));
    return Boolean(navigator.serviceWorker.controller);
  });
  check(controlled, 'service worker did not take control of the page');
  offline = true;
  await context.setOffline(true);
  const shell = await page
    .goto(BASE + '/', { waitUntil: 'load' })
    .then(() => true)
    .catch(() => false);
  check(shell, 'offline navigation did not load the shell');
  await page.waitForSelector('.card', { timeout: 5000 }).catch(() => {});
  check(
    (await page.locator('.card').count()) > 0,
    'offline home lost the saved feed',
  );
  const offlineNote = await page.getByText(/You.re offline/).count();
  check(offlineNote > 0, 'offline note missing from the saved feed');
  await context.setOffline(false);
  offline = false;

  await context.close();
});

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

console.log('smoke ok');
