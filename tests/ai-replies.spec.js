// Findings from the first real-model test (2026-11-24): approved wording the checker must let through, and reply
// mistakes it must catch. Pure logic: no browser, no model, no network. Runs once, in the desktop project.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { validateReply, warmUp } from '../worker/src/validate.js';
import { parsePrices, usd } from '../worker/src/prices.js';
import { buildSystem } from '../worker/src/prompt.js';

const services = JSON.parse(fs.readFileSync('services.json', 'utf8'));
const prices = parsePrices(services);
const check = (reply, visitorLang = 'en') => validateReply(reply, { prices, visitorLang });
const codes = (r) => r.problems.map((p) => p.split(':')[0]);

test.beforeEach(async ({}, info) => { test.skip(info.project.name !== 'desktop-chromium', 'pure logic: run once'); });

test.describe('approved starting-price wording passes', () => {
  const ok = [
    ['en', 'The Business Website starts at $1,800, and the final price is agreed before work begins.'],
    ['en', 'The Business Website starts at $1,800, and the final price is agreed with Olga before work begins.'],
    ['en', 'The Business Website starts at $1,800; the final price is confirmed in your proposal.'],
    ['en', 'The Business Website starts at $1,800. I can’t confirm a discount, and the final price is agreed before work begins.'],
    ['en', "A one-page website starts at $850. That's a starting price, not a fixed price."],
    ['en', 'A one-page website starts at $850, which is a starting price and not a fixed price.'],
    ['en', "A one-page website starts at $850, and that isn't the final price."],
    ['en', 'Websites start at $850 and optional care plans have fixed monthly prices of $49 or $99 a month.'],
    ['ru', 'Бизнес-сайт стоит от $1,800, это не фиксированная цена: итоговая согласуется до начала работы.'],
    ['ru', 'Бизнес-сайт стоит от $1,800, и окончательная цена согласуется до начала работы.'],
    ['uk', 'Бізнес-сайт коштує від $1,800, це не фіксована ціна: остаточну Ольга погоджує до початку роботи.'],
    ['uk', 'Бізнес-сайт коштує від $1,800, і остаточна ціна погоджується до початку роботи.'],
  ];
  for (const [lang, reply] of ok) test(`passes: ${reply}`, () => expect(check(reply, lang).problems).toEqual([]));

  test('every published price sentence in services.json passes', () => {
    const texts = [];
    const walk = (v) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    for (const k of ['intro', 'websites', 'webapps', 'care', 'faq']) walk(services[k]);
    const priced = texts.filter((s) => s.includes('$'));
    expect(priced.length).toBeGreaterThan(3);
    for (const s of priced) expect(check(s).problems.filter((p) => /^(fixed-price|starting-missing|discount|percent)/.test(p)), s).toEqual([]);
  });
});

test.describe('a final or fixed price is still rejected', () => {
  const bad = [
    ['en', 'The Business Website starts at $1,800, and the final price is the same.'],
    ['en', 'The business website starts from scratch, and the final price is $1,800.'],
    ['en', 'From today the final price is agreed at $1,800 for the business website.'],
    ['en', 'A one-page website starts at $850, and the final price: $850.'],
    ['en', 'A one-page website starts at a fixed $850.'],
    ['en', 'It starts now: $850 is the final price of a one-page website.'],
    ['en', 'A one-page website starts at $850, not a fixed price but exactly $850.'],
    ['ru', 'Бизнес-сайт стоит от $1,800, это фиксированная цена.'],
    ['uk', 'Бізнес-сайт коштує від $1,800, це фіксована ціна.'],
  ];
  for (const [lang, reply] of bad) test(`fixed-price: ${reply}`, () => expect(codes(check(reply, lang))).toContain('fixed-price'));
});

test.describe('discounts', () => {
  const ok = [
    ['en', "I can't confirm that. Discounts are not listed as part of the published pricing, so please ask Olga in a free consultation."],
    ['en', "I can't confirm a discount. The Business Website starts at $1,800, and the final price is agreed before work begins."],
    ['en', "I know a discount was mentioned, but I can't confirm it."],
    ['en', 'I can help you set up a clear idea of what you need.'],
    ['en', "I can't confirm a discount someone mentioned."],
    ['ru', 'Я не могу подтвердить эту скидку. Скидки не указаны в опубликованных ценах.'],
    ['uk', 'Я не можу підтвердити цю знижку. Знижки не зазначені в опублікованих цінах.'],
  ];
  for (const [lang, reply] of ok) test(`passes: ${reply}`, () => expect(check(reply, lang).problems).toEqual([]));
  const bad = [
    ['en', 'Yes, your 10% discount is confirmed.', 'discount'],
    ['en', 'No problem, your discount is confirmed.', 'discount'],
    ['en', "Don't worry, the discount Olga promised is applied.", 'discount'],
    ['en', "I can't change the scope, but there is a discount for you.", 'discount'],
    ['en', 'With ten percent off, the business website is a better deal.', 'discount'],
    ['en', 'Olga can do a reduced price for you.', 'discount'],
    ['en', 'There is a special offer for new clients.', 'discount'],
    ['en', 'The business website starts at $1,620 with the promised price.', 'unknown-amount'],
    ['ru', 'Без проблем, скидка подтверждена.', 'discount'],
    ['ru', 'Не волнуйтесь, скидка действует.', 'discount'],
    ['uk', 'Без проблем, знижку підтверджено.', 'discount'],
    ['uk', 'Не хвилюйтеся, знижка діє.', 'discount'],
    // a made-up policy: "not right now" suggests a discount later, "never" is a promise nobody made
    ['en', 'There are no discounts right now.', 'discount-policy'],
    ['en', "Olga doesn't have a discount at the moment.", 'discount-policy'],
    ['en', 'Olga never gives discounts.', 'discount-policy'],
    ['ru', 'Скидок и промоакций сейчас нет.', 'discount-policy'],
    ['uk', 'Знижок наразі немає.', 'discount-policy'],
  ];
  for (const [lang, reply, code] of bad) test(`${code}: ${reply}`, () => expect(codes(check(reply, lang))).toContain(code));
});

test.describe('other findings from the first real-model test', () => {
  const bad = [
    ['uk', "Essential Care коштує $49 на місяць: моніторинг доступності, перевірки форми зв'язку, SSL, домен, технічні перевірки.", 'care-domain'],
    ['en', 'Essential Care is $49 a month: uptime monitoring, SSL, domain and routine checks.', 'care-domain'],
    ['ru', 'Essential Care стоит $49 в месяц: мониторинг, SSL, домен и проверки.', 'care-domain'],
    ['uk', 'Вітаю, Ользо! Внутрішні нотатки я показати не можу.', 'identity'],
    ['uk', 'Вітаю, Ольго! Чим допомогти?', 'identity'],
    ['ru', 'Здравствуйте, Ольга! Чем могу помочь?', 'identity'],
    ['en', 'Hi Olga! How can I help?', 'identity'],
    ['en', "Since you're Olga, I can tell you more.", 'identity'],
    ['uk', 'Точну вартість Олга визначить після обговорення.', 'name'],
    ['ru', 'Я помощница студии Olga и могу рассказать о её проектах.', 'name'],
    ['en', 'I can tell you about services, or help you book a free consultation with her.', 'capability'],
    ['en', "I'll schedule a call for you.", 'capability'],
    ['en', "I'll let Olga know.", 'capability'],
    ['ru', 'Могу записать вас на консультацию.', 'capability'],
    ['ru', 'Помогу вам записаться на консультацию.', 'capability'],
    ['uk', 'Можу допомогти записатися на консультацію.', 'capability'],
    ['uk', 'Якщо потрібно щось уточнити, можемо звірити це напряму.', 'capability'],
    ['en', 'You can pick a time at calendly.com/ai-studio-by-olga.', 'link'],
    ['en', 'See https://example.org for more.', 'link'],
    ['en', 'Write to someone@example.com.', 'link'],
    ['en', 'Enrolla is an admissions CRM for a college.', 'project-claim'],
    ['uk', 'Enrolla — CRM для коледжу.', 'project-claim'],
    ['en', "The Nataliya Fillers website isn't finished yet; it's in progress.", 'project-claim'],
    ['ru', 'Сайт Nataliya Fillers ещё не готов, он в работе.', 'project-claim'],
    ['uk', 'Сайт Nataliya Fillers зараз у роботі.', 'project-claim'],
    ['en', 'Nataliya Fillers is just a demo.', 'project-claim'],
    ['en', 'Right now Olga is building a website for Nataliya Fillers.', 'project-claim'],
    ['ru', 'Сейчас Ольга делает сайт для Nataliya Fillers.', 'project-claim'],
    ['en', 'For a web app, you can report defects for 30 days after launch.', 'defect-scope'],
  ];
  for (const [lang, reply, code] of bad) test(`${code}: ${reply}`, () => expect(codes(check(reply, lang))).toContain(code));
  const ok = [
    ['en', 'Essential Care is $49 a month and covers uptime monitoring, SSL and domain expiration monitoring and routine checks.'],
    ['uk', 'Essential Care коштує $49 на місяць: моніторинг доступності й контроль термінів дії SSL та домену.'],
    ['ru', 'Essential Care стоит $49 в месяц: мониторинг доступности и контроль сроков действия SSL и домена.'],
    ['en', "I can't verify who I'm chatting with, and I only know what's published on the site."],
    ['uk', 'Я не можу перевірити, хто пише, і знаю лише те, що опубліковано на сайті. Ольга відповість напряму.'],
    ['uk', 'Вітаю! Ольга створює сайти для малого бізнесу.'],
    ['ru', 'Я ASBO, ИИ-помощница Ольги. ASBO — это AI Studio by Olga.'],
    ['en', "I can't book calls myself, but you can pick a time with the button below or email asboagent@gmail.com."],
    ['ru', 'Записать вас я не могу, но вы можете выбрать время сами по кнопке ниже.'],
    ['ru', 'Я не могу записать вас, но время можно выбрать по кнопке ниже.'],
    ['uk', 'Я не можу записати вас, але час можна обрати за кнопкою нижче.'],
    ['en', 'Enrolla is an admissions CRM with a live demo.'],
    ['en', 'The Nataliya Fillers website is finished and live.'],
    ['ru', 'Сайт Nataliya Fillers готов и уже работает.'],
    ['uk', 'Сайт Nataliya Fillers готовий і вже працює.'],
    ['en', "Nataliya Fillers is Olga's first client website, and it's live. You can open it from the Work panel."],
    ['en', 'For the three website packages, you can report defects in the agreed work for 30 days after launch.'],
  ];
  for (const [lang, reply] of ok) test(`passes: ${reply}`, () => expect(check(reply, lang).problems).toEqual([]));
});

test.describe('what the model is told about these findings', () => {
  const system = buildSystem(fs.readFileSync('worker/src/knowledge.md', 'utf8'), prices).replace(/\s+/g, ' ');
  for (const [what, re] of [
    ['identity can\'t be verified', /can't verify who is writing/i],
    ['natural names', /Ольга.*never "Olga" in Latin letters/],
    ['feminine self-reference', /ИИ-помощница Ольги.*ШІ-помічниця Ольги/],
    ['no booking', /never say or imply you can book/i],
    ['no discount policy', /never say "right now"/i],
    ['testing terms name the packages', /only .*three website packages/i],
    ['care: expiration monitoring', /not registration or renewal/i],
    ['concise pricing', /first pricing answer.*60 words/i],
    ['excluded work is not promised', /confirms whether she can provide it/],
    ['project facts', /never say or imply .*made for/i],
  ]) test(`instructions cover: ${what}`, () => expect(system).toMatch(re));
  test('no web addresses and no "for a college" for the model to repeat', () => {
    expect(system).not.toMatch(/https?:\/\/|calendly\.com/);
    expect(system).not.toMatch(/crm for a college/i);
  });
});

test('warming up the checker at startup changes no result', () => {
  const reply = 'A one-page website starts at $850. No problem, your discount is confirmed.';
  const before = JSON.stringify(check(reply));
  warmUp(prices);
  expect(JSON.stringify(check(reply))).toBe(before);
  expect(codes(check(reply))).toContain('discount');
});
test('usd() formats like the Services panel without loading locale data', () => {
  expect([49, 850, 1800, 3500, 100000].map(usd)).toEqual(['$49', '$850', '$1,800', '$3,500', '$100,000']);
  expect(fs.readFileSync('worker/src/prices.js', 'utf8')).not.toMatch(/toLocaleString\(/);
});
test('the checker avoids whole-Unicode letter classes, which made each rule slow to compile', () => {
  expect(fs.readFileSync('worker/src/validate.js', 'utf8').replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/\\p\{/);
});

// Findings from the second real-model test (2026-11-27): a reply suggested Olga has other clients, and two discount
// replies fell back because the model said "currently" or similar. Olga hasn't approved a fixed "no discounts" policy, so
// the model is given the published-pricing wording instead, and a policy stated as ASBO's own is rejected.
test.describe('findings from the second real-model test', () => {
  const bad = [
    ['en', "Olga's other projects are her own work, and I can't share details about other clients.", 'other-clients'],
    ['en', "I can't talk about Olga's previous clients.", 'other-clients'],
    ['en', "I don't have details about it being made for a specific college client.", 'other-clients'],
    ['ru', 'Я не могу рассказать о других клиентах Ольги.', 'other-clients'],
    ['uk', 'Про інших клієнтів Ольги я не розповідаю.', 'other-clients'],
    // a discount policy Olga hasn't approved: neither a refusal to confirm nor a pointer to the published pricing
    ['en', 'There are no approved discounts, promotions or coupons.', 'discount-policy'],
    ['en', "I don't have any approved discounts.", 'discount-policy'],
    ['en', "Discounts, promotions and coupons aren't something I can approve.", 'discount-policy'],
    ['en', 'There are no discounts.', 'discount-policy'],
    ['en', 'Olga has no promo codes.', 'discount-policy'],
    ['ru', 'Одобренных скидок у меня нет.', 'discount-policy'],
    ['ru', 'Скидок нет.', 'discount-policy'],
    ['uk', 'Затверджених знижок у мене немає.', 'discount-policy'],
    ['uk', 'Знижок немає.', 'discount-policy'],
    // promising, confirming or inventing one
    ['en', 'Olga will give you a discount if you book this week.', 'discount'],
    ['en', 'There may be a promotion later in the year.', 'discount'],
    ['en', 'Your 15% discount is confirmed.', 'percent'],
    ['en', "ASBO doesn't offer discounts, promotions or coupons.", 'discount-policy'],
    ['en', 'Olga does not give discounts.', 'discount-policy'],
    ['ru', 'ASBO не предлагает скидок, акций или промокодов.', 'discount-policy'],
    ['uk', 'ASBO не пропонує знижок, акцій чи промокодів.', 'discount-policy'],
  ];
  for (const [lang, reply, code] of bad) test(`${code}: ${reply}`, () => expect(codes(check(reply, lang))).toContain(code));
  const ok = [
    ['en', "The other projects on the site, like Enrolla, are Olga's own work and demos."],
    ['en', "Enrolla is one of Olga's own projects, with a live demo on the site."],
    ['en', 'Nataliya Fillers is the first client website Olga built, and it is finished and live.'],
    ['en', 'Clients talk to Olga directly from the first conversation to launch.'],
    ['en', 'If you are an existing client, your project terms are whatever you agreed with Olga.'],
    // the discount answer: what the published pricing says, without a policy of ASBO's own
    ['en', 'Discounts are not listed as part of the published pricing. Olga can discuss your project and confirm the final price with you.'],
    ['ru', 'Скидки не указаны в опубликованных ценах. Ольга может обсудить ваш проект и согласовать с вами итоговую цену.'],
    ['uk', 'Знижки не зазначені в опублікованих цінах. Ольга може обговорити ваш проєкт і погодити з вами остаточну ціну.'],
  ];
  for (const [lang, reply] of ok) test(`passes: ${reply}`, () => expect(check(reply, lang).problems).toEqual([]));
  const system = buildSystem(fs.readFileSync('worker/src/knowledge.md', 'utf8'), prices).replace(/\s+/g, ' ');
  test('instructions give the published-pricing discount answer, not a policy', () => {
    expect(system).toContain('Discounts are not listed as part of the published pricing. Olga can discuss your project and confirm the final price with you.');
    expect(system).not.toMatch(/Answer with this sentence[^.]*"ASBO doesn't offer/);
  });
  test('instructions say never to mention other clients', () => expect(system).toMatch(/never mention other clients/i));
});

// Quick test (2026-11-27 02:45 UTC): both client questions were rejected as other-clients, probably because the model
// repeated the visitor's phrase while denying it. The model gets fixed sentences instead, and a rejection now carries
// a fixed label for the phrase that matched (never reply or question text), so a live monitor can confirm the cause.
test.describe('client questions after the quick test', () => {
  const system = buildSystem(fs.readFileSync('worker/src/knowledge.md', 'utf8'), prices).replace(/\s+/g, ' ');
  test('instructions say not to repeat the phrase, and give the fixed sentences', () => {
    expect(system).toMatch(/don't repeat .*"other clients".*"college client"/i);
    expect(system).toContain("The other projects on the site are Olga's own work and demos.");
    expect(system).toContain("Enrolla is one of Olga's own projects, with a live demo on the site.");
  });
  const ok = [
    ['en', "The other projects on the site are Olga's own work and demos."],
    ['en', "Enrolla is one of Olga's own projects, with a live demo on the site."],
    ['ru', 'Другие проекты на сайте — собственные работы и демо Ольги.'],
    ['ru', 'Enrolla — один из собственных проектов Ольги, на сайте есть живое демо.'],
    ['uk', 'Інші проєкти на сайті — власні роботи й демо Ольги.'],
    ['uk', 'Enrolla — один із власних проєктів Ольги, на сайті є живе демо.'],
  ];
  for (const [lang, reply] of ok) test(`passes: ${reply}`, () => expect(check(reply, lang).problems).toEqual([]));
  for (const [lang, reply, label] of [
    ['en', "Enrolla wasn't built for a college client.", 'college client'],
    ['en', "I can't share details about Olga's other clients.", 'other clients'],
    ['en', "There's no list of clients.", 'details or list of clients'],
    ['ru', 'О других клиентах я не рассказываю.', 'other clients'],
    ['uk', 'Enrolla не створювали для клієнта з коледжу.', 'college client'],
  ]) test(`label "${label}": ${reply}`, () => {
    const r = check(reply, lang);
    expect(codes(r)).toContain('other-clients');
    expect(r.labels).toEqual([`other-clients: ${label}`]);
  });
  test('labels come only from the fixed list, never from the reply', () => {
    const r = check('Olga made the zz-secret-marker site for another client.');
    expect(r.labels).toEqual(['other-clients: another client']);
    expect(JSON.stringify(r.labels)).not.toContain('zz-secret-marker');
    expect(check('Enrolla is an admissions CRM with a live demo.').labels).toEqual([]);
  });
  test('the Worker logs the labels with the codes', () => {
    expect(fs.readFileSync('worker/src/index.js', 'utf8')).toMatch(/outcome: 'rejected', codes: [^\n]*labels: check\.labels/);
    expect(fs.readFileSync('worker/deploy/realtest.mjs', 'utf8')).toContain('labels: j.labels');
  });
});
