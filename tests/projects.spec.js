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

// Enrolla isn't Olga's work and was removed (Olga, 2026-12-29): no mention, link or image of it may come back.
test('@smoke the site shows three projects, numbered 01-03, and never mentions Enrolla', async ({ page }) => {
  await gotoReady(page);
  expect(await page.content()).not.toMatch(/enroll?a\b/i);
  await navClick(page, 'work');
  const work = panel(page, 'work');
  await expect(work.locator('article h3')).toHaveText(['AI Studio by Olga', 'Nataliya Fillers', 'Real estate lead assistant', 'Enquiry reply assistant']);
  const nums = (await work.locator('article .meta').allTextContents()).map((t) => t.slice(0, 2)).filter((t) => /\d/.test(t));
  expect(nums).toEqual(['01', '02', '03']);
  // the last card fills the row, so there is no empty grid cell
  const [grid, last] = await Promise.all([work.locator('.projects').boundingBox(), work.locator('.projects > article').last().boundingBox()]);
  expect(Math.abs(grid.width - last.width)).toBeLessThan(2);
});

test('the classic page has three projects, numbered 01-03, and never mentions Enrolla', async ({ page }) => {
  await page.goto('classic/');
  expect(await page.content()).not.toMatch(/enroll?a\b/i);
  await expect(page.locator('.project-meta span:first-child')).toHaveText(['01', '02', '03']);
});

test('asked about Enrolla, ASBO\'s fixed answers don\'t mention it', async ({ page }) => {
  await gotoReady(page);
  await page.locator('.pillnav [data-open="terminal"]').click();
  for (const q of ['did olga build enrolla?', 'enrolla', 'расскажи про enrolla']) {
    expect(await ask(page, q)).not.toMatch(/enroll?a\b/i);
  }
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
