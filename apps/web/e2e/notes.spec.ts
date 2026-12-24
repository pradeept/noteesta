import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { NoteDocument, NoteVersion, Source, StudyPill } from '../src/lib/types';

test('website citations show saved dates and skipped pages do not disable regeneration', async ({
  page,
}) => {
  await noteWorkspace(page, [
    {
      id: 'web-1',
      name: 'Learning Python loops',
      kind: 'website',
      detail: 'example.com · saved page',
      status: 'ready',
      originalAvailable: false,
      websiteUrl: 'https://example.com/loops',
      fetchedAt: '2026-11-20T00:00:00Z',
      excerpt: 'A loop repeats instructions.',
    },
    {
      id: 'web-2',
      name: 'Restricted page',
      kind: 'website',
      detail: 'Website page',
      status: 'failed',
      originalAvailable: false,
      websiteUrl: 'https://example.com/blocked',
      error: 'This page could not be read (HTTP 403).',
    },
  ]);
  await expect(
    page.getByText('Skipped page: This page could not be read (HTTP 403).'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Regenerate Pill' })).toBeEnabled();
  await page.getByRole('button', { name: 'Learning Python loops', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Learning Python loops' });
  await expect(dialog.getByRole('link', { name: 'Open website page' })).toHaveAttribute(
    'href',
    'https://example.com/loops',
  );
  await expect(dialog.getByText('A loop repeats instructions.')).toBeVisible();
  await expect(dialog.getByText(/This excerpt uses the saved page text/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
});

for (const mixed of [false, true]) {
  test(`reviews and creates a ${mixed ? 'mixed-source Pill on mobile' : 'website-only Pill'}`, async ({
    page,
  }) => {
    if (mixed) await page.setViewportSize({ width: 390, height: 844 });
    await noteWorkspace(page);
    const website = { url: 'https://example.com/loops', title: 'Learning Python loops' };
    const linked = { url: 'https://example.com/lists', title: 'Python lists' };
    const headers = {
      'Access-Control-Allow-Origin': new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Noteesta-Client',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    };
    let submitted = '';
    let queuedListReads = 0;
    const created = {
      id: 'website-pill',
      title: 'Python sources',
      subject: 'Programming',
      status: 'queued',
      progress: 2,
      stage: 'Waiting for a worker',
      selectedMaterials: ['notes'],
      sources: [],
      generation: { provider: 'ollama', model: 'local' },
      updatedAt: new Date(Date.now() + 60_000).toISOString(),
      tags: [],
    };
    await page.route('**/api/v1/sources/web/discover', (route) =>
      route.fulfill({
        json: { ...website, links: [linked], capped: false },
        headers,
      }),
    );
    await page.route(/\/api\/v1\/pills(?:\/website-pill)?$/, async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (request.method() === 'POST') {
        submitted = request.postData() ?? '';
        return route.fulfill({ json: created, status: 202, headers });
      }
      if (request.url().endsWith('/website-pill')) return route.fulfill({ json: created, headers });
      if (submitted) {
        queuedListReads += 1;
        return route.fulfill({
          json: [
            {
              ...created,
              id: 'pill-1',
              title: 'Understanding cells',
              status: 'ready',
              updatedAt: '2025-01-01T00:00:00Z',
            },
            created,
          ],
          headers,
        });
      }
      return route.fallback();
    });
    if (mixed) await page.getByRole('button', { name: 'Open library', exact: true }).click();
    await page.getByRole('button', { name: 'New Study Pill', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'What are you learning?' });
    await dialog.getByLabel('Title', { exact: true }).fill('Python sources');
    await dialog.getByLabel('Subject', { exact: true }).fill('Programming');
    const websiteLinks = dialog.getByLabel('Website links', { exact: true });
    await expect(websiteLinks).toHaveAttribute('placeholder', 'https://example.com/lesson');
    await expect(websiteLinks).toHaveAccessibleDescription(/one public URL per line/i);
    for (const theme of ['light', 'dark']) {
      const appearance = await websiteLinks.evaluate((input, theme) => {
        const root = document.documentElement;
        const previous = root.dataset.theme;
        root.dataset.theme = theme;
        const canvas = document.createElement('canvas').getContext('2d')!;
        function luminance(color: string) {
          canvas.clearRect(0, 0, 1, 1);
          canvas.fillStyle = color;
          canvas.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }
        const placeholder = getComputedStyle(input, '::placeholder');
        const weight = placeholder.fontWeight;
        const text = luminance(placeholder.color);
        const background = luminance(getComputedStyle(input).backgroundColor);
        if (previous) root.dataset.theme = previous;
        else delete root.dataset.theme;
        return {
          weight,
          contrast: (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05),
        };
      }, theme);
      expect(appearance.weight).toBe('400');
      expect(appearance.contrast).toBeGreaterThanOrEqual(4.5);
    }
    if (mixed) {
      await dialog.locator('#source-files').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Practice Python loops.'),
      });
      const original = dialog.getByRole('list', { name: 'Selected files' });
      await expect(original).toContainText('notes.txt');
      const chooser = page.waitForEvent('filechooser');
      await dialog.locator('#source-files').click();
      await chooser;
      // Headless Chromium intercepts the OS picker. Send the cancel event the picker emits.
      await dialog
        .locator('#source-files')
        .dispatchEvent('cancel', { bubbles: true, cancelable: false });
      await expect(dialog).toBeVisible();
      await expect(original).toContainText('notes.txt');
      await expect(dialog.getByLabel('Title', { exact: true })).toHaveValue('Python sources');
      await dialog.getByLabel('YouTube link', { exact: true }).fill('https://youtu.be/83iyz_5rN8c');
    }
    await dialog.getByLabel('Website links', { exact: true }).fill(website.url);
    await expect(dialog.getByRole('button', { name: 'Create Study Pill' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Review website pages' }).click();
    await expect(dialog.getByRole('checkbox', { name: /Learning Python loops/ })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: /Python lists/ })).not.toBeChecked();
    await dialog.getByRole('checkbox', { name: /Python lists/ }).check();
    const checkboxSize = await dialog.getByRole('checkbox', { name: /Python lists/ }).boundingBox();
    expect(checkboxSize!.width).toBeLessThanOrEqual(20);
    expect(checkboxSize!.height).toBeLessThanOrEqual(20);
    await expect(dialog.getByText('Python lists', { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('website-page-picker.png') });
    await dialog.getByLabel('Search pages', { exact: true }).fill('lists');
    await expect(dialog.getByText('2 pages selected', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Add selected pages' }).click();
    await expect(
      dialog.getByRole('list', { name: 'Selected website pages' }).getByRole('listitem'),
    ).toHaveCount(2);
    const overflow = await dialog.evaluate((element) => element.scrollWidth > element.clientWidth);
    expect(overflow).toBe(false);
    await dialog.getByRole('button', { name: 'Create Study Pill' }).click();
    await expect.poll(() => submitted).toContain('name="website_urls"');
    expect(submitted).toContain(JSON.stringify([website.url, linked.url]));
    if (mixed) {
      expect(submitted).toContain('filename="notes.txt"');
      expect(submitted).toContain('https://youtu.be/83iyz_5rN8c');
    }
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(/\/pills\/website-pill$/);
    const rows = page.locator('#library-pill-list').getByRole('button');
    if (mixed) await page.getByRole('button', { name: 'Open library', exact: true }).click();
    await expect(rows.first()).toContainText('Python sources');
    await expect.poll(() => queuedListReads, { timeout: 10_000 }).toBeGreaterThan(1);
    await expect(rows.first()).toContainText('Python sources');
    await page.reload();
    if (mixed) await page.getByRole('button', { name: 'Open library', exact: true }).click();
    await expect(rows.first()).toContainText('Python sources');
    await expect(rows.first().getByRole('img', { name: 'Waiting for a worker' })).toBeVisible();
    await expect(rows.nth(1)).toContainText('Understanding cells');
    await page.getByRole('button', { name: 'New Study Pill', exact: true }).first().click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });
}

test('recovers a generation after its worker stops responding', async ({ page }) => {
  await noteWorkspace(page);
  let pill: StudyPill = {
    id: 'interrupted-pill',
    title: 'Interrupted Study Pill',
    subject: 'Biology',
    tags: [],
    status: 'processing',
    progress: 50,
    stage: 'Writing cited study notes',
    selectedMaterials: ['notes'],
    sources: [],
    generation: { provider: 'ollama', model: 'local' },
    updatedAt: new Date().toISOString(),
  };
  const calls: string[] = [];
  await page.route(
    /\/api\/v1\/pills(?:\/interrupted-pill(?:\/(?:stop|retry))?)?$/,
    async (route) => {
      const request = route.request();
      const headers = {
        'Access-Control-Allow-Origin': request.headers().origin ?? new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Noteesta-Client',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const path = new URL(request.url()).pathname;
      if (request.method() === 'POST') {
        calls.push(path.split('/').at(-1)!);
        pill = path.endsWith('/stop')
          ? {
              ...pill,
              status: 'failed',
              error: 'The worker lost its connection.',
              generationInterrupted: false,
            }
          : {
              ...pill,
              status: 'queued',
              progress: 2,
              stage: 'Waiting for a worker',
              generationInterrupted: false,
              error: undefined,
            };
      }
      return route.fulfill({ json: path.endsWith('/pills') ? [pill] : pill, headers });
    },
  );
  await page.goto('/pills/interrupted-pill');
  const stop = page.getByRole('button', { name: 'Stop generation', exact: true });
  const restart = page.getByRole('button', { name: 'Restart generation', exact: true });
  await expect(page.getByText('Writing cited study notes')).toBeVisible();
  const progress = page.getByRole('progressbar', { name: 'Study Pill generation' });
  await expect(progress).toHaveAttribute('aria-valuenow', '50');
  await expect(stop).toHaveCount(0);
  await expect(restart).toHaveCount(0);
  pill = { ...pill, generationInterrupted: true };
  await expect(stop).toBeVisible();
  await restart.click();
  await expect(page.getByText('Waiting for a worker', { exact: true })).toBeVisible();
  await expect(progress).toHaveAttribute('aria-valuenow', '2');
  await expect(stop).toHaveCount(0);
  pill = { ...pill, status: 'processing', generationInterrupted: true };
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(page.getByRole('heading', { name: 'Generation stopped' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry generation', exact: true }).click();
  await expect(page.getByText('Waiting for a worker', { exact: true })).toBeVisible();
  expect(calls).toEqual(['retry', 'stop', 'retry']);
});

test('dashboard and reader share the palette without resetting reading preferences', async ({
  page,
}) => {
  await noteWorkspace(page);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-palette', 'grove');
  const theme = page.getByRole('button', { name: 'Choose dashboard color theme' });
  const option = (name: string) => page.getByRole('menuitemradio', { name });
  await page.goto('/');
  await theme.click();
  await expect(option('Grove')).toBeChecked();
  await option('Ocean').click();
  await page.goto('/pills/pill-1');
  await expect(root).toHaveAttribute('data-palette', 'ocean');
  await page.getByRole('button', { name: 'Reading settings' }).click();
  await page.getByRole('radio', { name: 'Warm paper' }).click();
  await page.getByRole('button', { name: /Light appearance/ }).click();
  await page.keyboard.press('Escape');
  await theme.click();
  await expect(option('Ocean')).toBeChecked();
  await option('Grove').click();
  await page.reload();
  await expect(root).toHaveAttribute('data-palette', 'grove');
  await theme.click();
  await expect(option('Grove')).toBeChecked();
  await option('Mocha').click();
  await page.reload();
  await expect(root).toHaveAttribute('data-palette', 'mocha');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-reader-background', 'paper');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(33, 28, 25)');
});

async function noteWorkspace(page: Page, extraSources: Source[] = [], practice = false) {
  const citation = {
    sourceId: 'source-1',
    sourceName: 'Lecture.pdf',
    locator: 'page 1',
    excerpt: 'Cell biology',
  };
  const sections = [
    {
      id: 'cells',
      title: 'Cell structure',
      markdown: 'Cells contain a nucleus.\n\n**Organelles** have different roles.',
      citations: [citation],
    },
    {
      id: 'division',
      title: 'Cell division',
      markdown: 'Cells divide through mitosis.',
      citations: [citation],
    },
  ];
  const pill = {
    id: 'pill-1',
    title: 'Understanding cells',
    subject: 'Biology',
    tags: [],
    status: 'ready',
    progress: 100,
    selectedMaterials: practice
      ? ['notes', 'flashcards', 'trueFalse', 'roadmap', 'threeD']
      : ['notes', 'roadmap'],
    generation: { provider: 'ollama', model: 'local' },
    sources: [
      { id: 'source-1', name: 'Lecture.pdf', kind: 'pdf', detail: '2 pages', status: 'ready' },
      ...extraSources,
    ],
    artifact: {
      summary: 'Cells are the building blocks of life.',
      sections,
      visuals: [],
      flashcards: practice
        ? [
            {
              id: 'f1',
              front: 'What does the nucleus contain?',
              back: 'The genetic material of the cell.',
              citations: [citation],
            },
            { id: 'f2', front: 'How does a cell divide?', back: 'Through mitosis.', citations: [] },
          ]
        : [],
      mcqs: [],
      trueFalse: practice
        ? [
            {
              id: 't1',
              statement: 'All organelles have the same role.',
              answer: false,
              explanation: 'Organelles have different roles.',
              citations: [citation],
            },
            {
              id: 't2',
              statement: 'Mitosis divides the nucleus.',
              answer: true,
              explanation: 'Two nuclei form.',
              citations: [],
            },
          ]
        : [],
      threeD: practice
        ? { status: 'unavailable', reason: 'No spatial details in these notes.', citations: [] }
        : null,
      roadmap: [
        {
          id: 'roadmap-1',
          title: 'Explore cell structure',
          description: 'Start with the cell.',
          sectionId: 'cells',
        },
      ],
    },
    updatedAt: new Date().toISOString(),
  };
  let current: NoteVersion = {
    revisionId: 'generated-1',
    groupId: 'generated-group',
    kind: 'generated',
    createdAt: new Date().toISOString(),
    excerpt: pill.artifact.summary,
    document: null,
    generated: {
      summary: pill.artifact.summary,
      sections: sections.map((section) => ({ ...section, citationIds: ['ref-1'] })),
    },
    references: { 'ref-1': citation },
    visuals: [],
  };
  const versions = [current];
  let sequence = 0;
  let failSave = false;
  const saves: NoteDocument[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const headers = {
      'Access-Control-Allow-Origin': route.request().headers().origin ?? new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Noteesta-Client',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status, headers });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/config') return json({ authEnabled: true, localUser: null });
    if (path === '/auth/refresh')
      return json({
        accessToken: 'notes-token',
        expiresIn: 900,
        user: {
          id: 'alice',
          email: 'alice@example.com',
          displayName: 'Alice',
          emailVerified: true,
          loginMethods: ['password'],
        },
      });
    if (path === '/pills') return json([pill]);
    if (path === '/pills/pill-1') return json(pill);
    if (path === '/pills/pill-1/chat') {
      const { question } = request.postDataJSON();
      if (question === 'Retry me') return json({ detail: 'Please try again.' }, 503);
      return json({
        answer: 'Cells divide through mitosis.',
        grounded: true,
        citations: [citation],
      });
    }
    if (path === '/collections' || path === '/library') return json([]);
    if (path === '/pills/pill-1/notes') {
      if (request.method() === 'GET') return json(current);
      if (failSave)
        return json({ detail: 'Connection interrupted. Your draft is still here.' }, 503);
      const body = request.postDataJSON();
      if (body.baseRevisionId !== current.revisionId)
        return json(
          { detail: { code: 'notes_conflict', message: 'Notes changed elsewhere.' } },
          409,
        );
      saves.push(body.document);
      sequence += 1;
      current = {
        ...current,
        document: body.document,
        generated: null,
        revisionId: `edited-${sequence}`,
        groupId: 'editing-group',
        kind: 'edited',
        createdAt: new Date().toISOString(),
      };
      if (versions[0].kind === 'edited') versions[0] = current;
      else versions.unshift(current);
      return json(current);
    }
    if (path === '/pills/pill-1/notes/versions')
      return json({ items: versions, nextCursor: null, currentRevisionId: current.revisionId });
    const match = path.match(/^\/pills\/pill-1\/notes\/versions\/([^/]+)(\/restore)?$/);
    if (match) {
      const target = versions.find((version) => version.revisionId === match[1]);
      if (!target) return json({ detail: 'Not found' }, 404);
      if (match[2]) {
        sequence += 1;
        current = {
          ...target,
          revisionId: `restored-${sequence}`,
          groupId: `restore-${sequence}`,
          kind: 'restored',
        };
        versions.unshift(current);
      }
      return json(match[2] ? current : target);
    }
    return json({ detail: `Unexpected endpoint: ${path}` }, 404);
  });
  await page.goto('/pills/pill-1');
  await expect(page.getByRole('textbox', { name: 'Editable notes' })).toBeVisible();
  return {
    saves,
    fail: (value: boolean) => {
      failSave = value;
    },
  };
}

test('flashcards flip in place, expose sources and reset on keyboard navigation', async ({
  page,
}) => {
  await noteWorkspace(page, [], true);
  await page.getByRole('button', { name: /Flashcards/ }).click();
  const card = page.getByRole('button', { name: /Flip for/ });
  await expect(card).toHaveAccessibleName(/What does the nucleus contain/);
  await card.scrollIntoViewIfNeeded();
  const height = await card.evaluate((el) => el.clientHeight);
  await card.press('Space');
  await expect(card).toHaveAccessibleName(/genetic material/);
  expect(await card.evaluate((el) => el.clientHeight)).toBe(height);
  const source = page.getByRole('button', { name: /Open source 1/ });
  await source.click();
  await expect(page.getByRole('dialog')).toContainText('Cell biology');
  await page.keyboard.press('Escape');
  await expect(source).toBeFocused();
  await card.press('ArrowRight');
  await expect(card).toHaveAccessibleName(/How does a cell divide/);
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(source).toHaveCount(0);
  await page.getByRole('button', { name: 'Next flashcard' }).click();
  await expect(card).toHaveAccessibleName(/What does the nucleus contain/);
});

test('mobile practice keeps answers by question and opens roadmap sections', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await noteWorkspace(page, [], true);
  await page.getByRole('button', { name: /Flashcards/ }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  expect(await page.locator('.card-sheet').evaluate((el) => el.getAnimations().length)).toBe(0);
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320);
  await page.getByRole('button', { name: 'True or false' }).click();
  await page.getByRole('button', { name: 'True', exact: true }).click();
  await expect(page.getByText('Correct answer: False.')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mitosis divides the nucleus.' })).toBeVisible();
  await page.getByRole('button', { name: 'True', exact: true }).click();
  await expect(page.getByText('Correct.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByText('Correct answer: False.')).toBeVisible();
  await page.getByRole('button', { name: 'Interactive 3D' }).click();
  await expect(page.getByText('No spatial details in these notes.')).toBeVisible();
  await page.getByRole('button', { name: 'Roadmap' }).click();
  await expect(page.getByText('1 step', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open notes' }).click();
  await expect(page.locator('#cells h2')).toBeInViewport();
});

test('Ask preserves the question on failure, reopens saved answers and links back to evidence', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 850 });
  await noteWorkspace(page);
  const ask = page.getByRole('button', { name: 'Ask this Study Pill' });
  const input = page.getByRole('textbox', { name: 'Question about Understanding cells' });
  const history = page.getByRole('log', { name: 'Chat history' });
  await ask.click();
  await expect(input).toBeFocused();
  await input.fill('Retry me');
  await input.press('Enter');
  await expect(history.getByRole('alert')).toBeVisible();
  await expect(input).toHaveValue('Retry me');
  await page.getByRole('button', { name: 'What should I remember?' }).click();
  await expect(input).toHaveValue('What should I remember?');
  await input.press('Enter');
  await expect(history).toContainText('Cells divide through mitosis.');
  const evidence = history.getByRole('button', { name: 'Lecture.pdf, page 1' });
  await evidence.click();
  await expect(page.getByRole('dialog', { name: 'Lecture.pdf' })).toContainText('Cell biology');
  await page.keyboard.press('Escape');
  await expect(evidence).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(ask).toBeFocused();
  await ask.click();
  await expect(history).toContainText('Cells divide through mitosis.');
  await page.getByRole('button', { name: 'Clear chat history' }).click();
  await expect(history).not.toContainText('Cells divide through mitosis.');
  await expect(input).toBeFocused();
});

test('narrow reader supports section jumps, keyboard navigation and Ask without storage', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new Error('Storage blocked');
      },
    });
  });
  await noteWorkspace(page);
  const library = page.getByRole('button', { name: 'Open library' });
  await library.press('Enter');
  await expect(page.locator('.mobile-close')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(library).toBeFocused();
  await page.getByLabel('Jump to section').selectOption('division');
  await expect(page.locator('#division h2')).toBeInViewport();
  const position = await page.evaluate(() => scrollY);
  const ask = page.getByRole('button', { name: 'Ask this Study Pill' });
  await ask.press('Enter');
  await expect(page.locator('main')).toHaveJSProperty('inert', true);
  const input = page.getByRole('textbox', { name: 'Question about Understanding cells' });
  await expect(input).toBeFocused();
  await input.fill('How do cells divide?');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('Cells divide through mitosis.');
  await expect(page.getByText('Session only')).toBeVisible();
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320);
  await page.keyboard.press('Escape');
  await expect(ask).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(position);
});

test('warns once for the automatic caption source in a ready Study Pill', async ({ page }) => {
  const youtube = { kind: 'youtube', detail: 'YouTube captions', status: 'ready' } as const;
  await noteWorkspace(page, [
    { ...youtube, id: 'automatic', name: 'Automatic lecture', captionTrackKind: 'ASR' },
    { ...youtube, id: 'standard', name: 'Standard lecture', captionTrackKind: 'standard' },
    { ...youtube, id: 'legacy', name: 'Legacy lecture' },
  ]);

  const warning = page.getByText(
    'YouTube generated these captions automatically. Some words or details may be inaccurate.',
  );
  await expect(warning).toHaveCount(1);
  await expect(warning).toBeVisible();
  await expect(
    warning.locator('..').getByRole('button', { name: 'Automatic lecture' }),
  ).toBeVisible();
});

async function selectText(page: Page, selector: string) {
  await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      selection?.removeAllRanges();
      selection?.addRange(range);
      element.closest<HTMLElement>('[contenteditable="true"]')?.focus();
      document.dispatchEvent(new Event('selectionchange'));
    });
}

test('notes autosave, preserve formatting, and restore through version history', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const state = await noteWorkspace(page);
  const paragraph = page.locator('.note-section p').first();
  await paragraph.click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' Added detail.');
  await expect(page.getByText('All changes saved')).toBeVisible();
  expect(state.saves.length).toBeGreaterThan(0);
  await selectText(page, '.note-section p');
  const highlight = page
    .getByRole('button', { name: 'Highlight color', exact: true })
    .filter({ visible: true })
    .first();
  await highlight.click();
  await page.getByRole('menuitem', { name: 'Green highlight', exact: true }).click();
  await expect(paragraph.locator('mark')).toBeVisible();
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.getByRole('button', { name: 'Version history', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Version history', exact: true });
  await expect(modal).toBeVisible();
  await expect(modal.locator('.note-current-badge')).toHaveCount(1);
  await modal.locator('.note-version-item').filter({ hasText: 'Generated' }).click();
  await expect(modal.locator('.notes-preview')).not.toContainText('Added detail.');
  await modal.getByRole('button', { name: 'Restore this version', exact: true }).click();
  await expect(modal).not.toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Editable notes' })).not.toContainText(
    'Added detail.',
  );
  await page.getByRole('button', { name: 'Version history', exact: true }).click();
  await expect(page.locator('.note-version-item.current')).toContainText('Restored');
  await page.screenshot({ path: '/private/tmp/noteesta-notes-desktop-history.png' });
  await page.getByRole('button', { name: 'Close version history', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Version history', exact: true })).toBeFocused();
  await page.screenshot({ path: '/private/tmp/noteesta-notes-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('mobile selection formatting, new sections, and history preview fit the viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await noteWorkspace(page);
  await expect(page.locator('.notes-desktop-toolbar')).not.toBeVisible();
  await selectText(page, '.note-section p');
  await expect(page.locator('.notes-selection-toolbar')).toBeVisible();
  await page
    .locator('.notes-selection-toolbar')
    .getByRole('button', { name: 'Bold', exact: true })
    .click();
  await expect(page.locator('.note-section p').first().locator('strong')).toBeVisible();
  await page.getByRole('button', { name: 'Formatting', exact: true }).click();
  const panel = page.locator('.notes-toolbar-popover');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'More formatting', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Close formatting', exact: true }).click();
  await expect(page.locator('.note-section')).toHaveCount(3);
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.getByRole('button', { name: 'Version history', exact: true }).click();
  await page.locator('.note-version-item').filter({ hasText: 'Generated' }).click();
  await expect(page.locator('.note-history-preview')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Versions', exact: true })).toBeFocused();
  await expect(page.locator('.notes-preview')).toContainText('Cells contain a nucleus.');
  await expect(page.locator('.note-version-list')).not.toBeVisible();
  await page.screenshot({ path: '/private/tmp/noteesta-notes-mobile-history.png' });
  await page.getByRole('button', { name: 'Versions', exact: true }).click();
  await expect(page.locator('.note-version-list')).toBeVisible();
  await expect(page.locator('.note-version-item[aria-pressed="true"]')).toBeFocused();
  await page.screenshot({ path: '/private/tmp/noteesta-notes-mobile-list.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('section moves and deletion update the outline and roadmap without losing undo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await noteWorkspace(page);
  const trail = page.getByRole('navigation', { name: 'On this page' });
  const division = trail.getByRole('link', { name: 'Cell division' });
  await division.click();
  await expect(division).toHaveAttribute('aria-current', 'location');
  await page.locator('.note-section p').first().click();
  await page
    .getByRole('button', { name: 'More formatting', exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Move section down', exact: true }).click();
  await expect(page.locator('.note-section h2')).toHaveText(['Cell division', 'Cell structure']);
  await expect(
    page.getByRole('navigation', { name: 'On this page', exact: true }).getByRole('link'),
  ).toHaveText(['Cell division', 'Cell structure']);
  await page.locator('#cells p').first().click();
  await page
    .getByRole('button', { name: 'More formatting', exact: true })
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Delete section', exact: true }).click();
  await expect(page.locator('.note-section h2')).toHaveText(['Cell division']);
  await page.getByRole('button', { name: 'Roadmap', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Section removed from notes', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true }).click();
  await expect(page.locator('.note-section h2')).toHaveText(['Cell division', 'Cell structure']);
  await page.getByRole('button', { name: 'Roadmap', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open notes', exact: true })).toBeEnabled();
});

test('failed saves retain drafts and prevent navigation until retry', async ({ page }) => {
  const state = await noteWorkspace(page);
  state.fail(true);
  await page.locator('.note-section p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' Unsaved detail.');
  await expect(page.getByText('Not saved', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'My Study Pills', exact: true }).click();
  await expect(page.getByText(/Save your notes before leaving/)).toBeVisible();
  await expect(page).toHaveURL(/\/pills\/pill-1$/);
  await expect(page.getByRole('textbox', { name: 'Editable notes' })).toContainText(
    'Unsaved detail.',
  );
  state.fail(false);
  await page.getByRole('button', { name: 'Retry save', exact: true }).click();
  await expect(page.getByText('All changes saved')).toBeVisible();
  expect(state.saves.length).toBeGreaterThan(0);
});

test('creates a quiz on demand, resumes it, and retakes the same questions', async ({
  page,
}, testInfo) => {
  await noteWorkspace(page);
  let created = false;
  let answers: number[] = [];
  let attempt = 1;
  const title = 'Cell structure, the stages of cell division, and regulation of the cell cycle';
  const questions = [
    'Which process divides a cell’s nucleus into two nuclei with the same chromosomes?',
    'What do cells contain?',
  ];
  const summary = () => ({
    id: 'test-quiz',
    title,
    count: 2,
    difficulty: 'hard',
    status: 'ready',
    attempt,
    answered: answers.length,
    score: answers.filter((answer) => answer === 0).length,
  });
  const detail = () => ({
    ...summary(),
    revisionId: 'generated-1',
    questions: questions.map((question, i) => ({
      question,
      choices: ['Mitosis', 'Meiosis', 'Transport across the cell membrane'],
      ...(answers[i] !== undefined && {
        correctIndex: 0,
        selected: answers[i],
        explanation: 'Supported by the notes.',
        heading: 'Cell division',
        excerpt: 'Cells divide',
        citations: [],
      }),
    })),
  });
  await page.route('**/api/v1/pills/pill-1/quizzes**/*', handler);
  await page.route('**/api/v1/pills/pill-1/quizzes', handler);
  async function handler(route: import('@playwright/test').Route) {
    const path = new URL(route.request().url()).pathname.split('/quizzes')[1];
    const method = route.request().method();
    const headers = {
      'Access-Control-Allow-Origin': route.request().headers().origin ?? new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Noteesta-Client',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    };
    if (method === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (path === '/topics')
      return route.fulfill({
        headers,
        json: {
          revisionId: 'generated-1',
          topics: [
            { id: 's0', title: 'Cell structure', recommended: true, parents: [] },
            {
              id: 's0-h1',
              title: 'How membrane proteins regulate transport across the cell membrane',
              recommended: false,
              parents: ['s0'],
            },
            { id: 's1', title: 'Cell division', recommended: true, parents: [] },
            { id: 's2', title: 'Cell metabolism', recommended: false, parents: [] },
          ],
        },
      });
    if (!path && method === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({
        count: 2,
        difficulty: 'hard',
        topics: ['s1'],
        revisionId: 'generated-1',
      });
      created = true;
      return route.fulfill({ headers, json: summary(), status: 202 });
    }
    if (!path) return route.fulfill({ headers, json: created ? [summary()] : [] });
    if (path.endsWith('/answer')) answers.push(route.request().postDataJSON().choice);
    if (path.endsWith('/reset')) {
      answers = [];
      attempt++;
    }
    if (path.endsWith('/passage'))
      return route.fulfill({ headers, json: { text: 'Cells divide through mitosis.' } });
    return route.fulfill({ headers, json: detail() });
  }
  await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
  const quizBuilder = page.locator('.quiz-builder');
  const whole = quizBuilder.getByRole('checkbox', { name: 'Whole note' });
  const topic = quizBuilder.getByRole('checkbox', { name: 'Cell division' });
  await expect(whole).not.toBeChecked();
  await expect(topic).toBeChecked();
  for (const control of [whole, topic]) {
    const box = await control.boundingBox();
    const label = await control.locator('..').locator('span').boundingBox();
    expect(box!.width).toBeLessThanOrEqual(20);
    expect(box!.height).toBeLessThanOrEqual(20);
    expect(label!.x - (box!.x + box!.width)).toBeLessThanOrEqual(16);
  }
  await page
    .locator('.quiz-workspace')
    .screenshot({ path: testInfo.outputPath('quiz-desktop.png') });

  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await quizBuilder.getByText('All headings and sections').click();
  const child = quizBuilder.getByRole('checkbox', { name: /How membrane proteins/ });
  await expect(child).toBeDisabled();
  await expect(child).toBeChecked();
  expect(await quizBuilder.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
  await quizBuilder.screenshot({ path: testInfo.outputPath('quiz-mobile.png') });
  await quizBuilder.getByText('All headings and sections').click();
  await page.setViewportSize(desktop);
  await quizBuilder.getByRole('checkbox', { name: 'Cell structure' }).uncheck();
  await page.getByLabel('Questions', { exact: true }).fill('2');
  await page.getByLabel('Difficulty').selectOption('hard');
  await page.getByRole('button', { name: 'Generate quiz' }).click();
  await page.getByRole('button', { name: 'Start quiz' }).click();
  const attemptPanel = page.locator('.quiz-attempt');
  const prompt = attemptPanel.getByRole('heading', { level: 2, name: questions[0] });
  const topicTag = attemptPanel.getByText(title, { exact: true });
  await expect(prompt).toBeVisible();
  await expect(topicTag).toBeVisible();
  expect(await prompt.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(
    await topicTag.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  );
  await attemptPanel.screenshot({ path: testInfo.outputPath('quiz-question-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  const choiceWidths = await attemptPanel
    .locator('.quiz-options button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().width));
  expect(new Set(choiceWidths).size).toBe(1);
  expect(await attemptPanel.evaluate((el) => el.scrollWidth)).toBe(
    await attemptPanel.evaluate((el) => el.clientWidth),
  );
  await attemptPanel.screenshot({ path: testInfo.outputPath('quiz-question-mobile.png') });
  await page.setViewportSize(desktop);
  await page.getByRole('button', { name: 'A Mitosis' }).click();
  await expect(page.getByText('Supported by the notes.')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Questions answered' })).toHaveJSProperty(
    'value',
    1,
  );
  await expect(page.locator('.answer-feedback')).toBeFocused();
  await page.getByText('Saved passage · Cell division').click();
  await expect(page.locator('.quiz-workspace details')).toContainText(
    'Cells divide through mitosis.',
  );
  await page.reload();
  await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByText(questions[1])).toBeVisible();
  await page.getByRole('button', { name: 'B Meiosis' }).click();
  await page.getByRole('button', { name: 'View score' }).click();
  await expect(page.getByText('Score 1 / 2')).toBeVisible();
  await page.getByRole('button', { name: 'Reset progress' }).click();
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancel).toBeFocused();
  await cancel.press('Enter');
  await expect(page.getByRole('button', { name: 'Reset progress' })).toBeFocused();
  await page.getByRole('button', { name: 'Reset progress' }).click();
  await page.getByRole('button', { name: 'Confirm reset' }).click();
  await expect(page.getByText(questions[0])).toBeVisible();
  await expect(page.getByRole('button', { name: 'A Mitosis' })).toBeEnabled();
});
