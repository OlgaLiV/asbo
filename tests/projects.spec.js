// Portfolio projects: Nataliya Fillers is a completed client website (Olga, 2026-12-17), linked to the live site,
// and nothing on the site or in ASBO's fixed answers calls it in progress.
import { test, expect } from '@playwright/test';
import { gotoReady, navClick, panel, ask, trackErrors } from './helpers.js';

const LIVE_SITE = 'https://nataliyafillers.com';
const UNFINISHED = /in progress|now building|в работе|у роботі|сейчас делает|зараз створює/i;

test('@smoke the Nataliya Fillers card links to the live site, with no "in progress" status', async ({ page }) => {
  const errors = trackErrors(page);
  await gotoReady(page);
  await expect(page.locator('.now .latest')).toHaveText(/latest client site\s+nataliya fillers →/);
  await navClick(page, 'work');
  const card = panel(page, 'work').locator('article', { has: page.locator('h3', { hasText: 'Nataliya Fillers' }) });
  await expect(card).toBeVisible();
  const link = card.getByRole('link', { name: 'live site ↗' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', LIVE_SITE);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  // the same style as Enrolla's "live demo" link in the line above the title
  const style = (l) => l.evaluate((a) => { const s = getComputedStyle(a); return [s.color, s.fontFamily, s.fontSize]; });
  expect(await style(link)).toEqual(await style(panel(page, 'work').getByRole('link', { name: 'live demo ↗' })));
  await expect(card).toContainText('client website');
  expect(await page.locator('body').textContent()).not.toMatch(UNFINISHED);
  // the other projects stay Olga's own work: still exactly one client website
  await expect(panel(page, 'work').locator('.meta', { hasText: 'client website' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('the classic page links to the live site and drops the draft status', async ({ page }) => {
  await page.goto('classic/');
  const project = page.locator('article.project', { has: page.locator('h3', { hasText: 'Nataliya Fillers' }) });
  const link = project.locator('.project-meta a');
  await expect(link).toHaveText('Live site');
  await expect(link).toHaveAttribute('href', LIVE_SITE);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(project).not.toContainText(/in progress|awaiting/i);
});

test.describe('ASBO fixed answers (AI off) call the site finished and offer the link', () => {
  for (const [lang, q, done] of [
    ['en', 'tell me about nataliya', /finished and live/],
    ['ru', 'расскажи про наталью', /готов и уже работает/],
    ['uk', 'розкажи про наталію', /готовий і вже працює/],
  ]) {
    test(lang, async ({ page }) => {
      await gotoReady(page);
      await page.locator('.pillnav [data-open="terminal"]').click();
      const a = await ask(page, q);
      expect(a).toMatch(done);
      expect(a).not.toMatch(UNFINISHED);
      const live = page.locator('.term-log a.go').last();
      await expect(live).toHaveAttribute('href', LIVE_SITE);
      await expect(live).toHaveText('open_live_site ↗');
      await expect(page.locator('.term-log button.go').last()).toHaveText(/navigate_to_\[work\]/);
    });
  }

  test('"what has she built" no longer says she is still building it', async ({ page }) => {
    await gotoReady(page);
    await page.locator('.pillnav [data-open="terminal"]').click();
    const a = await ask(page, 'what has she built?');
    expect(a).toContain('Nataliya Fillers');
    expect(a).toMatch(/finished and live/);
    expect(a).not.toMatch(UNFINISHED);
  });
});
