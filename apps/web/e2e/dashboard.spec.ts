import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const model = { provider: 'ollama', model: 'local' };
  const pill = {
    id: 'cells',
    title: 'Cell division',
    subject: 'Biology',
    tags: ['Midterm'],
    sources: [],
    status: 'ready',
    progress: 100,
    updatedAt: '2026-01-01T00:00:00Z',
    collectionId: null as string | null,
  };
  let collection: { id: string; name: string; color: string } | null = null;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const headers = {
      'Access-Control-Allow-Origin': request.headers().origin ?? new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Noteesta-Client',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    };
    const json = (body: unknown) => route.fulfill({ json: body, headers });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/config')
      return json({
        authEnabled: false,
        localUser: {
          id: 'local',
          displayName: 'Local workspace',
          email: '',
          emailVerified: true,
          loginMethods: [],
        },
      });
    if (path === '/models') return json([{ ...model, label: 'Local', available: true }]);
    if (path === '/settings/ai')
      return json({ defaultGeneration: model, providers: [], models: [], keysEnabled: false });
    if (path === '/pills') return json([pill]);
    if (path === '/library')
      return json([
        { sourceId: 'a', name: 'Lecture.pdf', kind: 'pdf', originalAvailable: true, pills: [pill] },
        {
          sourceId: 'b',
          name: 'Field notes.pdf',
          kind: 'pdf',
          originalAvailable: false,
          pills: [],
        },
      ]);
    if (path === '/collections' && request.method() === 'GET')
      return json(collection ? [collection] : []);
    if (path === '/collections/course' && request.method() === 'DELETE') {
      collection = null;
      pill.collectionId = null;
      return route.fulfill({ headers, status: 204 });
    }
    if (path === '/collections' || path === '/collections/course') {
      collection = { ...request.postDataJSON(), id: 'course' };
      return json(collection);
    }
    if (path === '/pills/bulk/collection') {
      expect(request.postDataJSON().pillIds).toEqual([pill.id]);
      pill.collectionId = request.postDataJSON().collectionId;
      return json([pill]);
    }
    return route.fulfill({ status: 404, headers });
  });
  await page.goto('/');
});

test('organizes Study Pills from the dashboard without deleting their notes', async ({ page }) => {
  const collections = page.getByRole('region', { name: 'Collections' });
  const dialog = page.getByRole('dialog');
  await collections.getByRole('button', { name: 'Create collection' }).click();
  await dialog.getByLabel('Collection name').fill('Life sciences');
  await dialog.getByRole('radio', { name: 'ocean color' }).click();
  await dialog.getByRole('button', { name: 'Create collection' }).click();
  await expect(collections.getByRole('button', { name: 'Create collection' })).toBeFocused();
  await page.getByRole('button', { name: 'Move Cell division to collection' }).click();
  await page.getByRole('menuitem', { name: 'Life sciences' }).click();
  await expect(collections.getByRole('link', { name: 'Cell division' })).toHaveAttribute(
    'href',
    '/pills/cells',
  );
  await collections.getByLabel('Options for Life sciences').click();
  await page.getByRole('menuitem', { name: 'Rename or recolor' }).click();
  await expect(dialog.getByRole('radio', { name: 'ocean color' })).toBeChecked();
  await dialog.getByLabel('Collection name').fill('Spring term');
  await dialog.getByRole('button', { name: 'Save collection' }).click();
  await expect(collections.getByLabel('Options for Spring term')).toBeFocused();
  await collections.getByLabel('Options for Spring term').click();
  await page.getByRole('menuitem', { name: 'Delete collection' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete collection' }).click();
  await expect(collections).not.toContainText('Spring term');
  await expect(collections.getByRole('button', { name: 'Create collection' })).toBeFocused();
  await expect(page.getByRole('link', { name: /Cell division/ })).toHaveAttribute(
    'href',
    '/pills/cells',
  );
});

test('mobile library search, source lookup and keyboard dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const search = page.getByRole('searchbox', { name: 'Search Study Pills' });
  await search.fill('history');
  await expect(page.getByText(/No matching Study Pills/)).toBeVisible();
  await search.fill('midTERM');
  await expect(page.getByRole('link', { name: /Cell division/ })).toBeVisible();
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 320);
  const create = page.getByRole('button', { name: 'New Study Pill' });
  await create.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(create).toBeFocused();
  const library = page.getByRole('banner').getByRole('button', { name: 'Open source library' });
  await library.press('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill('cell division');
  await expect(dialog.getByRole('article')).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: 'Download Lecture.pdf' })).toBeVisible();
  const remove = dialog.getByRole('button', { name: 'Delete Lecture.pdf' });
  await remove.press('Enter');
  await page.getByRole('button', { name: 'Keep file' }).press('Enter');
  await expect(remove).toBeFocused();
  await dialog.getByRole('button', { name: 'Close source library' }).press('Enter');
  await expect(library).toBeFocused();
});
