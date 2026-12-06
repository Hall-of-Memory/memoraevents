import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse } from 'parse5';
import {
  LOCAL_INQUIRY_API_URL,
  LOCAL_TURNSTILE_SITE_KEY,
  resolveInquiryPublicConfig,
} from '../src/lib/inquiry-config.ts';
import {
  buildInquirySubmission,
  createInquiryController,
  requestInquiry,
} from '../src/lib/inquiry-form.ts';

const repo = resolve(import.meta.dirname, '..');
const inquiryClientSource = readFileSync(join(repo, 'src/scripts/inquiry-form.ts'), 'utf8');
const bootstrapGuard = inquiryClientSource.indexOf('if (button) button.disabled = true;');
const configGuard = inquiryClientSource.indexOf('!siteKey');
const submitBinding = inquiryClientSource.indexOf("form.addEventListener('submit', handleSubmit);");
const submitEnable = inquiryClientSource.indexOf('button.disabled = false;');
assert.ok(bootstrapGuard >= 0, 'client bootstrap must clamp submit disabled before validation');
assert.ok(configGuard > bootstrapGuard, 'required config validation must happen after the fail-closed clamp');
assert.ok(submitBinding > configGuard, 'submit handler must bind only after required config validation');
assert.ok(submitEnable > submitBinding, 'submit may enable only after the submit handler is bound');
const duplicateFence = inquiryClientSource.indexOf("if (form.dataset.received === 'true') return;");
const handlerGuard = inquiryClientSource.indexOf("const handleSubmit = (event: SubmitEvent)");
const feedbackClear = inquiryClientSource.indexOf('clearFeedback();', handlerGuard);
assert.ok(duplicateFence > handlerGuard && duplicateFence < feedbackClear, 'a received wizard must not clear success or submit again');

const wizardSource = readFileSync(join(repo, 'src/scripts/configurator-preview.ts'), 'utf8');
const receivedEvent = "memora:inquiry-received";
assert.ok(
  inquiryClientSource.includes("form.dispatchEvent(new Event('" + receivedEvent + "', { bubbles: true }));"),
  'confirmed 201 must notify the wizard that its accepted selection is immutable',
);
assert.ok(
  wizardSource.includes("inquiryForm?.addEventListener('" + receivedEvent + "'") &&
    wizardSource.includes("root.dataset.received = 'true';"),
  'wizard must receive the accepted inquiry event and latch the submitted state',
);
assert.ok(
  wizardSource.includes('back.disabled = true;') &&
    wizardSource.includes('next.disabled = true;') &&
    wizardSource.includes('input.disabled = true;'),
  'an accepted inquiry must lock both navigation and all product/event controls',
);
assert.ok(
  wizardSource.includes("if (root.dataset.received === 'true' || root.dataset.submitting === 'true') return;"),
  'wizard handlers must reject navigation both during a pending POST and after receipt',
);
assert.ok(
  inquiryClientSource.includes("new CustomEvent('memora:inquiry-submitting'") &&
  wizardSource.includes("inquiryForm?.addEventListener('memora:inquiry-submitting'") &&
  wizardSource.includes("const locked = submitting || root.dataset.received === 'true';"),
  'pending inquiry must lock the wizard, then re-enable it on a failed request but never after 201',
);

const turnstileReady = inquiryClientSource.indexOf("turnstileStatus.textContent = 'Sicherheitsprüfung bereit.';");
const turnstileRender = inquiryClientSource.indexOf('widgetId = api.render(turnstileContainer');
assert.ok(turnstileReady >= 0 && turnstileReady < turnstileRender, 'a synchronous Turnstile callback must not be overwritten by a stale ready status');

const developmentConfig = resolveInquiryPublicConfig({ development: true });
assert.equal(developmentConfig.apiUrl, LOCAL_INQUIRY_API_URL);
assert.equal(developmentConfig.siteKey, LOCAL_TURNSTILE_SITE_KEY);
assert.equal(developmentConfig.configured, true);
assert.equal(resolveInquiryPublicConfig({ development: false }).configured, false);
assert.equal(
  resolveInquiryPublicConfig({
    development: true,
    siteKey: 'not-an-official-development-test-key',
  }).configured,
  false,
);
assert.equal(
  resolveInquiryPublicConfig({
    development: false,
    apiUrl: 'http://insecure.example/api/inquiries',
    siteKey: 'public-key',
  }).configured,
  false,
);
assert.equal(
  resolveInquiryPublicConfig({
    development: false,
    apiUrl: '/api/inquiries',
    siteKey: 'public-key',
  }).apiConnectSource,
  "'self'",
);

// Form configuration and release gate must agree on URL syntax.
for (const apiUrl of [
  '//elsewhere.example/api/inquiries',
  '/\\elsewhere.example/api/inquiries',
  '/\t/elsewhere.example/api/inquiries',
  '/api/inquiries#fragment',
  'https://user:pass@inquiry.memoraevents.de/api/inquiries',
  'https://inquiry.memoraevents.de/api/inquiries#fragment',
  'https:inquiry.memoraevents.de/api/inquiries',
]) {
  const config = resolveInquiryPublicConfig({ development: false, apiUrl, siteKey: 'public-key' });
  assert.equal(config.configured, false, 'unsafe endpoint must disable form: ' + JSON.stringify(apiUrl));
  assert.equal(config.apiUrl, '');
  assert.equal(config.apiConnectSource, "'self'");
}
for (const [apiUrl, expectedSource] of [
  ['/api/inquiries?source=web', "'self'"],
  ['/folder/..//other.example/api/inquiries', "'self'"],
  ['https://inquiry.memoraevents.de/api/inquiries', 'https://inquiry.memoraevents.de'],
]) {
  const config = resolveInquiryPublicConfig({ development: false, apiUrl, siteKey: 'public-key' });
  assert.equal(config.configured, true);
  assert.equal(config.apiUrl, apiUrl);
  assert.equal(config.apiConnectSource, expectedSource);
  const target = new URL(config.apiUrl, 'https://memoraevents.de/');
  assert.equal(target.origin, expectedSource === "'self'" ? 'https://memoraevents.de' : expectedSource);
}
assert.equal(resolveInquiryPublicConfig({
  development: true, apiUrl: 'http://localhost:8791/api/inquiries',
}).configured, true);
assert.equal(resolveInquiryPublicConfig({
  development: true, apiUrl: 'http://elsewhere.example/api/inquiries',
}).configured, false);

const formData = new FormData();
for (const [name, value] of Object.entries({
  offerId: 'fotobox',
  packageId: '',
  date: '2026-09-18',
  eventType: 'Hochzeit',
  location: '  Berlin  ',
  name: '  Ada Beispiel  ',
  email: '  ada@example.invalid  ',
  phone: '   ',
  message: '',
  privacyConsent: 'true',
})) {
  formData.set(name, value);
}
const normalized = buildInquirySubmission(formData, 'test-token');
assert.deepEqual(normalized, {
  offerId: 'fotobox',
  packageId: undefined,
  date: '2026-09-18',
  eventType: 'Hochzeit',
  location: 'Berlin',
  name: 'Ada Beispiel',
  email: 'ada@example.invalid',
  phone: undefined,
  message: undefined,
  privacyConsent: true,
  turnstileToken: 'test-token',
});
assert.deepEqual(JSON.parse(JSON.stringify(normalized)), {
  offerId: 'fotobox',
  date: '2026-09-18',
  eventType: 'Hochzeit',
  location: 'Berlin',
  name: 'Ada Beispiel',
  email: 'ada@example.invalid',
  privacyConsent: true,
  turnstileToken: 'test-token',
});

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const outcomeFor = (status, body) =>
  requestInquiry('https://inquiry.example.invalid/api/inquiries', normalized, async () =>
    jsonResponse(status, body),
  );

const success = await outcomeFor(201, {
  inquiryId: 'inquiry-1',
  status: 'received',
  bookingCreated: false,
});
assert.equal(success.code, 'received');
assert.match(success.message, /Anfrage wurde empfangen/);
assert.match(success.message, /keine verbindliche Buchung/);
assert.doesNotMatch(success.message, /verfügbar|gebucht|bestätigt/i);
const uncertainReceipt = await outcomeFor(201, { inquiryId: 'inquiry-1', status: 'received', bookingCreated: true });
assert.equal(uncertainReceipt.ok, false);
assert.equal(uncertainReceipt.code, 'receipt-uncertain');
assert.match(uncertainReceipt.message, /könnte bereits gespeichert/);
assert.match(uncertainReceipt.message, /nicht sofort erneut/);
assert.equal((await outcomeFor(202, { status: 'accepted' })).code, 'receipt-uncertain');
assert.equal((await requestInquiry('https://inquiry.example.invalid/api/inquiries', normalized, async () => new Response(null, { status: 204 }))).code, 'receipt-uncertain');
assert.equal((await outcomeFor(409, { error: 'submission-id-conflict' })).code, 'submission-id-conflict');
assert.equal((await outcomeFor(422, { error: 'validation-failed' })).code, 'validation-failed');
assert.equal(
  (await outcomeFor(403, { error: 'human-verification-failed' })).code,
  'human-verification-failed',
);
assert.equal(
  (await outcomeFor(503, { error: 'human-verification-unavailable' })).code,
  'human-verification-unavailable',
);
assert.equal((await outcomeFor(429, { error: 'rate-limited' })).code, 'rate-limited');
assert.equal((await outcomeFor(500, { error: 'storage-failed' })).code, 'storage-failed');
assert.equal((await outcomeFor(502, { error: 'upstream-failed' })).code, 'receipt-uncertain');
assert.equal((await outcomeFor(500, { error: 'storage-failed' })).ok, false);
assert.equal(
  (
    await requestInquiry('https://inquiry.example.invalid/api/inquiries', normalized, async () => {
      throw new TypeError('offline');
    })
  ).code,
  'network-failed',
);

function recordedView() {
  const calls = { submitting: [], outcomes: [], renewed: 0, reset: 0 };
  return {
    calls,
    view: {
      setSubmitting(value) {
        calls.submitting.push(value);
      },
      publish(outcome) {
        calls.outcomes.push(outcome);
      },
      renewVerification() {
        calls.renewed += 1;
      },
      resetAfterSuccess() {
        calls.reset += 1;
      },
    },
  };
}

for (const scenario of [
  { expected: 'human-verification-failed', fetcher: async () => jsonResponse(403, { error: 'human-verification-failed' }) },
  { expected: 'human-verification-unavailable', fetcher: async () => jsonResponse(503, { error: 'human-verification-unavailable' }) },
  { expected: 'rate-limited', fetcher: async () => jsonResponse(429, { error: 'rate-limited' }) },
  { expected: 'storage-failed', fetcher: async () => jsonResponse(500, { error: 'storage-failed' }) },
  { expected: 'submission-id-conflict', fetcher: async () => jsonResponse(409, { error: 'submission-id-conflict' }) },
  { expected: 'receipt-uncertain', fetcher: async () => jsonResponse(502, { error: 'upstream-failed' }) },
  { expected: 'network-failed', fetcher: async () => { throw new TypeError('offline'); } },
]) {
  const errorView = recordedView();
  const controller = createInquiryController(
    'https://inquiry.example.invalid/api/inquiries',
    errorView.view,
    scenario.fetcher,
  );
  const outcome = await controller.submit(normalized);
  assert.equal(outcome.code, scenario.expected);
  assert.equal(outcome.ok, false);
  assert.equal(errorView.calls.outcomes.at(-1)?.code, scenario.expected);
  assert.equal(errorView.calls.outcomes.at(-1)?.ok, false);
  assert.equal(errorView.calls.reset, 0, `${scenario.expected} must not clear the form`);
}

// An uncertain retry of an unchanged draft must reuse the same random UUID;
// changing the actual draft or completing a submission must rotate the key.
const retryBodies = [];
const retryController = createInquiryController(
  'https://inquiry.example.invalid/api/inquiries',
  recordedView().view,
  async (_endpoint, init) => {
    const body = JSON.parse(init.body);
    retryBodies.push(body);
    return retryBodies.length === 4
      ? jsonResponse(201, { inquiryId: body.submissionId, status: 'received', bookingCreated: false })
      : jsonResponse(502, { error: 'upstream-failed' });
  },
);
assert.equal((await retryController.submit(normalized)).code, 'receipt-uncertain');
assert.equal((await retryController.submit({ ...normalized, turnstileToken: 'new-token' })).code, 'receipt-uncertain');
assert.match(retryBodies[0].submissionId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
assert.equal(retryBodies[0].submissionId, retryBodies[1].submissionId);
assert.equal((await retryController.submit({ ...normalized, location: 'Hamburg' })).code, 'receipt-uncertain');
assert.notEqual(retryBodies[2].submissionId, retryBodies[1].submissionId);
assert.equal((await retryController.submit({ ...normalized, location: 'Hamburg' })).code, 'received');
assert.equal(retryBodies[3].submissionId, retryBodies[2].submissionId);
assert.equal((await retryController.submit({ ...normalized, location: 'Hamburg' })).code, 'receipt-uncertain');
assert.notEqual(retryBodies[4].submissionId, retryBodies[3].submissionId);

const missingTokenView = recordedView();
const missingTokenController = createInquiryController(
  'https://inquiry.example.invalid/api/inquiries',
  missingTokenView.view,
  async () => {
    throw new Error('fetch must not run without a token');
  },
);
assert.equal(
  (await missingTokenController.submit({ ...normalized, turnstileToken: '' })).code,
  'turnstile-required',
);
assert.equal(missingTokenView.calls.outcomes[0].focus, 'turnstile');

let releaseRequest;
let fetchCalls = 0;
const deferred = new Promise((resolve) => {
  releaseRequest = resolve;
});
const busyView = recordedView();
const busyController = createInquiryController(
  'https://inquiry.example.invalid/api/inquiries',
  busyView.view,
  async () => {
    fetchCalls += 1;
    await deferred;
    return jsonResponse(201, {
      inquiryId: 'inquiry-busy',
      status: 'received',
      bookingCreated: false,
    });
  },
);
const firstSubmit = busyController.submit(normalized);
const secondSubmit = await busyController.submit(normalized);
assert.equal(secondSubmit.code, 'duplicate-ignored');
assert.equal(fetchCalls, 1);
assert.equal(busyController.isSubmitting(), true);
releaseRequest();
assert.equal((await firstSubmit).code, 'received');
assert.deepEqual(busyView.calls.submitting, [true, false]);
assert.equal(busyView.calls.reset, 1);
assert.equal(busyView.calls.renewed, 1);
assert.equal(busyView.calls.outcomes.length, 1);

function descendants(node, predicate, found = []) {
  if (predicate(node)) found.push(node);
  for (const child of node.childNodes ?? []) descendants(child, predicate, found);
  return found;
}
const elements = (document, tagName) =>
  descendants(document, (node) => node.nodeName === tagName);
const attr = (node, name) => node.attrs?.find((item) => item.name === name)?.value;
const hasAttr = (node, name) => node.attrs?.some((item) => item.name === name) ?? false;
const ancestor = (node, tagName) => {
  for (let current = node.parentNode; current; current = current.parentNode) {
    if (current.nodeName === tagName) return current;
  }
  return undefined;
};

const outDir = join(repo, '.form-test-dist');
try {
  const document = parse(readFileSync(join(outDir, 'index.html'), 'utf8'));
  const gatedWizard = parse(readFileSync(join(outDir, 'anfrage/index.html'), 'utf8'));
  assert.equal(
    descendants(gatedWizard, (node) => hasAttr(node, 'data-configurator-inquiry')).length,
    0,
    'a nonproduction origin must never expose an active wizard form even when public env vars are present',
  );
  assert.ok(elements(gatedWizard, 'meta').some((node) => attr(node, 'name') === 'robots' && attr(node, 'content') === 'noindex,nofollow'));
  for (const page of [document, gatedWizard]) {
    assert.equal(elements(page, 'form').length, 0, 'preview must not collect contact data even when public env vars are present');
    assert.equal(descendants(page, node => ['name', 'email', 'phone', 'message', 'packageId'].includes(attr(node, 'name'))).length, 0);
    const csp = elements(page, 'meta').find(node => attr(node, 'http-equiv') === 'Content-Security-Policy');
    assert.match(attr(csp, 'content'), /form-action 'none'/);
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

// Synthetic build fixtures never modify product/legal/retention approvals in the real repo.
// The normal verification build above uses an explicitly nonproduction origin.
const fixtureRoot = mkdtempSync(join(tmpdir(), 'memora-inquiry-gate-test-'));
try {
  for (const directory of ['src', 'shared']) {
    cpSync(join(repo, directory), join(fixtureRoot, directory), { recursive: true });
  }
  for (const file of ['astro.config.mjs', 'tsconfig.json', 'package.json']) {
    cpSync(join(repo, file), join(fixtureRoot, file));
  }
  symlinkSync(join(repo, 'node_modules'), join(fixtureRoot, 'node_modules'), 'dir');
  symlinkSync(join(repo, 'public'), join(fixtureRoot, 'public'), 'dir');
  const fixtureSite = join(fixtureRoot, 'src/content/site.json');
  const site = JSON.parse(readFileSync(fixtureSite, 'utf8'));
  site[0].launchStatus = 'production';
  writeFileSync(fixtureSite, JSON.stringify(site));
  const approvalFile = join(fixtureRoot, 'src/release/production-approvals.json');
  const approvals = JSON.parse(readFileSync(approvalFile, 'utf8'));
  for (const key of ['legal', 'publicMedia', 'productContent']) {
    approvals[key] = { approved: true, evidenceRef: 'synthetic-only-not-a-real-approval' };
  }
  writeFileSync(approvalFile, JSON.stringify(approvals));
  const dataPolicyFile = join(fixtureRoot, 'src/release/inquiry-data-policy.json');
  const dataPolicy = JSON.parse(readFileSync(dataPolicyFile, 'utf8'));
  Object.assign(dataPolicy, {
    status: 'approved', retentionDays: 1, deletionMode: 'synthetic-test',
    policyEvidenceRef: 'synthetic-only', enforcementEvidenceRef: 'synthetic-only',
  });
  writeFileSync(dataPolicyFile, JSON.stringify(dataPolicy));
  // A fully approved site must remain send-free and unindexed on preview origins;
  // the same inputs must not activate a canonical build while launchStatus is draft.
  for (const [status, origin, folder] of [
    ['draft', 'https://memoraevents.de', 'draft-dist'],
    ['production', 'https://hall-of-memory.github.io', 'preview-dist'],
  ]) {
    site[0].launchStatus = status;
    writeFileSync(fixtureSite, JSON.stringify(site));
    const result = spawnSync(join(repo, 'node_modules/.bin/astro'), [
      'build', '--root', fixtureRoot, '--outDir', join(fixtureRoot, folder),
    ], {
      cwd: fixtureRoot, encoding: 'utf8', timeout: 90000,
      env: { ...process.env, PUBLIC_SITE_URL: origin,
        PUBLIC_INQUIRY_API_URL: 'https://inquiry.example.invalid/api/inquiries',
        PUBLIC_TURNSTILE_SITE_KEY: 'synthetic-only-test-site-key' },
    });
    assert.equal(result.status, 0, folder + ': ' + result.stderr);
    for (const path of ['index.html','anfrage/index.html','produkte/fotobox/index.html','produkte/fotospiegel/index.html']) {
      const page = parse(readFileSync(join(fixtureRoot, folder, path), 'utf8'));
      assert.equal(elements(page, 'form').length, 0, folder + ': ' + path + ' must not collect data');
      const head = elements(page, 'head')[0];
      assert.ok(elements(head, 'meta').some(node => attr(node, 'name') === 'robots' && attr(node, 'content') === 'noindex,nofollow'));
      assert.ok(!elements(head, 'link').some(node => attr(node, 'rel') === 'canonical'));
    }
    assert.doesNotMatch(readFileSync(join(fixtureRoot, folder, 'sitemap.xml'), 'utf8'), /<loc>/);
    assert.match(readFileSync(join(fixtureRoot, folder, 'robots.txt'), 'utf8'), /Disallow: \//);
  }
  site[0].launchStatus = 'production';
  writeFileSync(fixtureSite, JSON.stringify(site));
  const built = spawnSync(join(repo, 'node_modules/.bin/astro'), [
    'build', '--root', fixtureRoot, '--outDir', join(fixtureRoot, 'dist'),
  ], {
    cwd: fixtureRoot, encoding: 'utf8', timeout: 90000,
    env: {
      ...process.env,
      PUBLIC_SITE_URL: 'https://memoraevents.de',
      PUBLIC_INQUIRY_API_URL: 'https://inquiry.example.invalid/api/inquiries',
      PUBLIC_TURNSTILE_SITE_KEY: 'synthetic-only-test-site-key',
    },
  });
  assert.equal(built.status, 0, `synthetic Astro build failed: ${built.stdout?.slice(-3000)} ${built.stderr?.slice(-1000)}`);
  const publicWizard = parse(readFileSync(join(fixtureRoot, 'dist/anfrage/index.html'), 'utf8'));
  const previewWizard = parse(readFileSync(join(fixtureRoot, 'dist/demo/konfigurator/index.html'), 'utf8'));
  const productivePrices = parse(readFileSync(join(fixtureRoot, 'dist/preise/index.html'), 'utf8'));
  const productiveHome = parse(readFileSync(join(fixtureRoot, 'dist/index.html'), 'utf8'));
  const priceHead = elements(productivePrices, 'head')[0];
  assert.ok(elements(priceHead, 'meta').some((node) => attr(node, 'name') === 'robots' && attr(node, 'content') === 'noindex,nofollow'), 'retired price route stays noindex');
  assert.equal(elements(priceHead, 'link').some(node => attr(node, 'rel') === 'canonical'), false);
  assert.ok(elements(productivePrices, 'a').some((node) => attr(node, 'href') === '/'), 'production price logo must lead to canonical homepage');
  assert.ok(elements(productivePrices, 'a').some((node) => attr(node, 'href') === '/anfrage/'), 'production price nav must lead to working inquiry wizard');
  for (const offer of JSON.parse(readFileSync(join(repo, 'src/content/offers.json'), 'utf8')).filter(({ id }) => ['fotobox', 'fotospiegel'].includes(id))) {
    const product = parse(readFileSync(join(fixtureRoot, 'dist/produkte', offer.slug, 'index.html'), 'utf8'));
    const productHead = elements(product, 'head')[0];
    assert.equal(elements(productHead, 'meta').some((node) => attr(node, 'name') === 'robots'), false, 'approved product must become indexable: ' + offer.slug);
    assert.equal(attr(elements(productHead, 'link').find((node) => attr(node, 'rel') === 'canonical'), 'href'), 'https://memoraevents.de/produkte/' + offer.slug + '/');
    assert.ok(elements(product, 'a').some((node) => attr(node, 'href') === '/'), 'production product home link must not point to /demo/: ' + offer.slug);
    assert.ok(elements(product, 'a').some((node) => attr(node, 'href') === '/anfrage/?produkt=' + offer.id), 'production product CTA missing: ' + offer.id);
    const homeCard = descendants(productiveHome, (node) => attr(node, 'id') === 'angebot-' + offer.slug)[0];
    assert.ok(homeCard);
    assert.ok(elements(homeCard, 'a').some((node) => attr(node, 'href') === '/anfrage/?produkt=' + offer.id), 'production homepage card must preselect product: ' + offer.id);
  }
  const approvedSitemap = readFileSync(join(fixtureRoot, 'dist/sitemap.xml'), 'utf8');
  assert.equal((approvedSitemap.match(/<loc>/g) ?? []).length, 4, 'approved sitemap must list homepage, inquiry and products');
  assert.doesNotMatch(approvedSitemap, /\/demo\//);
  for (const route of ['/', '/anfrage/', '/produkte/fotobox/', '/produkte/fotospiegel/']) {
    assert.ok(approvedSitemap.includes('<loc>https://memoraevents.de' + route + '</loc>'), 'approved sitemap misses ' + route);
  }
  const publicPages = ['index.html', 'anfrage/index.html', 'preise/index.html', 'demo/index.html', 'demo/konfigurator/index.html', 'produkte/fotobox/index.html', 'produkte/fotospiegel/index.html'];
  for (const page of publicPages) {
    const html = readFileSync(join(fixtureRoot, 'dist', page), 'utf8');
    assert.doesNotMatch(html, /(?:249|299|349|399|449|499|549|599)\s*(?:€|&#8364;|Euro)|[?&](?:amp;)?paket=|name="(?:packageId|wizardPackage)"|data-package-price-label/, page + ': archived prices and packages must not be public');
  }
  assert.equal(elements(productiveHome, 'form').length, 0, 'single inquiry form belongs only to /anfrage/');
  const form = descendants(publicWizard, (node) => node.nodeName === 'form' && hasAttr(node, 'data-inquiry-form'))[0];
  assert.ok(form, 'a fully authorized synthetic production build must contain the V1 inquiry form');
  assert.ok(hasAttr(form, 'data-inquiry-form'), 'wizard must reuse the existing inquiry controller');
  assert.equal(attr(form, 'data-api-url'), 'https://inquiry.example.invalid/api/inquiries');
  for (const name of ['offerId', 'date', 'eventType', 'location', 'name', 'email', 'privacyConsent']) {
    assert.ok(descendants(form, (node) => attr(node, 'name') === name)[0], `missing V1 submission field ${name}`);
  }
  const controls = descendants(form, node => ['input','select','textarea'].includes(node.nodeName));
  for (const name of ['offerId', 'date', 'eventType', 'location', 'name', 'email', 'privacyConsent']) {
    const field = controls.find(node => attr(node, 'name') === name);
    assert.ok(field && hasAttr(field, 'required') && ancestor(field, 'label'), name + ' must be labeled and required');
    assert.notEqual(attr(field, 'type'), 'hidden', name + ' must be directly editable');
  }
  for (const name of ['phone', 'message']) {
    const field = controls.find(node => attr(node, 'name') === name);
    assert.ok(field && ancestor(field, 'label') && !hasAttr(field, 'required'));
  }
  assert.equal(attr(form, 'method'), 'post', 'native fallback must not put personal data in a GET URL');
  assert.equal(attr(form, 'action'), undefined);
  const csp = elements(publicWizard, 'meta').find(node => attr(node, 'http-equiv') === 'Content-Security-Policy');
  assert.match(attr(csp, 'content'), /connect-src[^;]*https:\/\/inquiry\.example\.invalid/);
  assert.match(attr(csp, 'content'), /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.match(attr(csp, 'content'), /frame-src https:\/\/challenges\.cloudflare\.com/);
  assert.ok(elements(publicWizard, 'script').some(node => attr(node, 'src')?.startsWith('/_astro/')), 'bundled form controller must be included');
  const turnstile = descendants(form, node => hasAttr(node, 'data-turnstile-container'))[0];
  const securityFieldset = ancestor(turnstile, 'fieldset');
  assert.ok(securityFieldset && elements(securityFieldset, 'legend').length === 1, 'Turnstile must have a labeled fieldset');
  const consent = controls.find(node => attr(node, 'name') === 'privacyConsent');
  const labelText = descendants(ancestor(consent, 'label'), node => node.nodeName === '#text').map(node => node.value).join(' ').replace(/\s+/g,' ').trim();
  assert.equal(labelText, 'Ich habe die Datenschutzinformationen zur Anfrage gelesen und stimme der Verarbeitung zu.');
  assert.equal(attr(elements(publicWizard, 'link').find(node => attr(node, 'rel') === 'canonical'), 'href'), 'https://memoraevents.de/anfrage/');
  const error = descendants(form, node => hasAttr(node, 'data-form-error'))[0];
  const status = descendants(form, node => hasAttr(node, 'data-form-success'))[0];
  assert.equal(attr(error, 'role'), 'alert');
  assert.equal(attr(error, 'tabindex'), '-1');
  assert.equal(attr(status, 'role'), 'status');
  assert.equal(attr(status, 'aria-live'), 'polite');
  assert.equal(attr(status, 'tabindex'), '-1');
  const offerSelect = controls.find(node => attr(node, 'name') === 'offerId');
  assert.deepEqual(elements(offerSelect, 'option').map(node => attr(node, 'value')).filter(Boolean), ['fotobox','fotospiegel']);
  assert.equal(
    descendants(form, (node) => ['price', 'subtotalCents', 'extraIds', 'wizardPackage', 'packageId'].includes(attr(node, 'name'))).length,
    0,
    'browser prices or unapproved extras must never enter the production V1 payload',
  );
  const submit = descendants(form, (node) => node.nodeName === 'button' && attr(node, 'type') === 'submit')[0];
  assert.ok(submit && hasAttr(submit, 'disabled'), 'SSR must keep submit disabled until the actual client controller is bound');
  assert.ok(descendants(form, (node) => hasAttr(node, 'data-turnstile-container'))[0]);
  assert.ok(descendants(form, (node) => attr(node, 'name') === 'privacyConsent' && hasAttr(node, 'required'))[0]);
  assert.equal(
    elements(publicWizard, 'meta').some((node) => attr(node, 'name') === 'robots' && attr(node, 'content') === 'noindex,nofollow'),
    false,
    'synthetic approved production route may be indexable only after actual launch gating',
  );
  assert.equal(descendants(previewWizard, (node) => hasAttr(node, 'data-inquiry-form')).length, 0);
  assert.ok(elements(previewWizard, 'meta').some((node) => attr(node, 'name') === 'robots' && attr(node, 'content') === 'noindex,nofollow'));
  // An otherwise production-root build with no inquiry API must not advertise
  // a noindex form route in the sitemap, even with synthetic approvals.
  const unconfigured = spawnSync(join(repo, 'node_modules/.bin/astro'), [
    'build', '--root', fixtureRoot, '--outDir', join(fixtureRoot, 'blocked-dist'),
  ], {
    cwd: fixtureRoot, encoding: 'utf8', timeout: 90000,
    env: { ...process.env, PUBLIC_SITE_URL: 'https://memoraevents.de', PUBLIC_INQUIRY_API_URL: '', PUBLIC_TURNSTILE_SITE_KEY: '' },
  });
  assert.equal(unconfigured.status, 0, 'unconfigured synthetic build failed: ' + unconfigured.stderr);
  const blockedRequest = parse(readFileSync(join(fixtureRoot, 'blocked-dist/anfrage/index.html'), 'utf8'));
  assert.equal(elements(blockedRequest,'form').length, 0);
  assert.ok(elements(blockedRequest,'meta').some(node => attr(node,'name') === 'robots' && attr(node,'content') === 'noindex,nofollow'));
  assert.equal(elements(blockedRequest,'link').some(node => attr(node,'rel') === 'canonical'), false);
  assert.ok(!readFileSync(join(fixtureRoot,'blocked-dist/sitemap.xml'),'utf8').includes('/anfrage/'));

} finally {
  rmSync(fixtureRoot, { recursive: true, force: true });
}

console.log('inquiry-form-ui-ok');
