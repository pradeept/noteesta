import { expect, test, type Page } from '@playwright/test';

const repository = 'https://github.com/pradeept/noteesta';

function tokenColor(page: Page, token: string) {
  return page.evaluate((name) => {
    const swatch = document.createElement('span');
    swatch.style.backgroundColor = `var(${name})`;
    document.body.append(swatch);
    const color = getComputedStyle(swatch).backgroundColor;
    swatch.remove();
    return color;
  }, token);
}

test('Grove follows system dark mode when storage is blocked', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Blocked');
      },
    }),
  );
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-palette', 'grove');
  const accent = await tokenColor(page, '--accent');
  await expect(page.locator('header .primary')).toHaveCSS('background-color', accent);
  await page.locator('header .primary').click();
  await expect(page.locator('.sample-upload-footer .sample-primary')).toHaveCSS(
    'background-color',
    accent,
  );
});

test('saved palette and reader paper survive direct demo navigation and reload', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'grove');
  await page.evaluate(() => {
    localStorage.setItem('noteesta-theme', 'dark');
    localStorage.setItem('noteesta-palette', 'mocha');
    localStorage.setItem('noteesta-reader-background', 'paper');
  });
  await page.reload();
  await expect(page.locator('header .primary')).toHaveCSS('background-color', 'rgb(237, 190, 158)');
  await page.goto('/app#demo-notes');
  await expect(page.locator('html')).toHaveAttribute('data-reader-background', 'paper');
  await expect(page.locator('.sample-activity-area')).toHaveCSS(
    'background-color',
    await tokenColor(page, '--reader-bg'),
  );
  await expect(page.locator('.sample-activity-nav [aria-pressed=true]')).toHaveCSS(
    'background-color',
    'rgb(237, 190, 158)',
  );
});

test('GitHub and setup lead to the repository while the sample remains reachable', async ({
  page,
}) => {
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Footer links' });
  await expect(navigation.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
    'href',
    repository,
  );
  await expect(navigation.getByRole('link', { name: 'Setup guide' })).toHaveAttribute(
    'href',
    `${repository}#local-setup`,
  );
  await expect(page.getByRole('link', { name: 'Docker setup', exact: true })).toHaveAttribute(
    'href',
    `${repository}#docker`,
  );
  await page
    .getByRole('navigation', { name: 'Footer links' })
    .getByRole('link', { name: 'Changelog', exact: true })
    .focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/changelog$/);
  await expect(page.getByRole('heading', { name: 'Unreleased' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('a[href="/app"]')).toHaveCount(4);
  await page.getByRole('link', { name: /Explore the notebook/ }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await expect(page.getByRole('button', { name: 'Jump to the sample' })).toBeVisible();
});

test('concepts update the caption and open the corresponding evidence by keyboard', async ({
  page,
}) => {
  await page.goto('/');
  const sample = page.getByRole('region', { name: 'Photosynthesis sample' });
  for (const [topic, caption, locator, excerpt] of [
    ['Light', 'Chlorophyll catches light', '08:42', 'thylakoid membrane'],
    ['Water', 'oxygen comes from water', 'What to remember', 'water, not carbon dioxide'],
    ['Carbon', 'Carbon goes into sugar', 'page 6', 'carbon dioxide into G3P'],
  ]) {
    const button = sample.getByRole('button', { name: topic, exact: true });
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(sample.getByRole('button', { pressed: true })).toHaveCount(1);
    await expect(sample).toContainText(caption);
    const cite = sample.getByRole('button', { name: /View evidence/ });
    await cite.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(locator);
    await expect(dialog).toContainText(excerpt);
    await page.keyboard.press('Escape');
    await expect(cite).toBeFocused();
  }
});

test('keyboard reveals the recall answer and FAQ responses', async ({ page }) => {
  await page.goto('/');
  const answer = page.getByText(/G3P, a building block/);
  await expect(answer).toBeHidden();
  await page.getByText('Reveal answer').press('Enter');
  await expect(answer).toBeVisible();
  const questions = page.locator('#faq details');
  await expect(questions).toHaveCount(4);
  for (const question of await questions.all()) {
    await question.locator('summary').press('Space');
    await expect(question.locator('p')).toBeVisible();
  }
});

test('About welcomes contributors and links to the creator', async ({ page }) => {
  await page.goto('/app');
  await page.getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole('main')).toContainText('help my sisters study');
  await expect(page.getByText('pradeept.dev')).toHaveAttribute('href', 'https://pradeept.dev');
  await expect(page.getByText('See all contributors on GitHub')).toHaveAttribute(
    'href',
    `${repository}/graphs/contributors`,
  );
});

test('Markdown release notes open on their own page with a keyboard without JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/#changelog');
  await expect(page.getByRole('heading', { name: 'Unreleased' })).toHaveCount(0);
  await page.locator('#changelog').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/changelog$/);
  const changelog = page.getByRole('main');
  await expect(changelog.getByRole('heading', { name: 'Unreleased' })).toBeVisible();
  await expect(changelog.getByRole('heading', { name: '2026-11-12' })).toBeVisible();
  await expect(changelog.getByRole('list').first()).toHaveCSS('list-style-type', 'disc');
  await expect(changelog.getByRole('listitem').filter({ hasText: 'BYOK' })).toBeVisible();
  await expect(
    changelog.getByRole('listitem').filter({ hasText: 'In-place rich-text' }),
  ).toBeVisible();
  await expect(
    changelog.getByRole('listitem').filter({ hasText: 'Email and password authentication' }),
  ).toBeVisible();
  await expect(changelog.getByRole('link', { name: 'setup guide', exact: true })).toHaveAttribute(
    'href',
    `${repository}#local-setup`,
  );
  await context.close();
});

test('the approved film loads on demand and plays with native controls', async ({ page }) => {
  const mediaRequests: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('noteesta-intro.mp4')) mediaRequests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const video = page.locator('video');
  await expect(video).toHaveAttribute('preload', 'none');
  await expect(video).toHaveAttribute('controls', '');
  await page.getByText('Read the video description').click();
  expect(mediaRequests).toHaveLength(0);
  await page.getByRole('button', { name: 'Play the 43-second Noteesta film' }).click();
  await expect
    .poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime))
    .toBeGreaterThan(0);
  await expect(video).toBeFocused();
  await expect(page.getByRole('button', { name: 'Play the 43-second Noteesta film' })).toHaveCount(
    0,
  );
  expect(mediaRequests.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

for (const width of [320, 390, 760, 761, 768, 1024, 1440]) {
  test(`landing navigation and project pages fit at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await expect(page.locator('header nav')).toBeVisible({ visible: width > 760 });
    await expect(page.getByRole('link', { name: /Try sample/ })).toBeVisible();
    await page.getByRole('button', { name: 'Water', exact: true }).click();
    await expect(page.getByText(/oxygen comes from water!/i)).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`landing-${width}.png`),
      fullPage: true,
    });
    await page
      .getByRole('contentinfo')
      .screenshot({ path: testInfo.outputPath(`footer-${width}.png`) });
    await page.locator('#changelog').click();
    for (const route of ['changelog', 'about']) {
      if (route === 'about') await page.getByRole('link', { name: 'About', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/${route}$`));
      await page
        .locator('main img')
        .evaluateAll((images) =>
          Promise.allSettled(images.map((image) => (image as HTMLImageElement).decode())),
        );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`${route}-${width}.png`), fullPage: true });
    }
  });
}

test('the page reflows at 200% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  for (const route of ['/', '/changelog', '/about']) {
    await page.goto(route);
    await page.addStyleTag({ content: 'html { zoom: 2; }' });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});
