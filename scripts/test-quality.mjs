import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { parse } from 'parse5';
import {
  buildStructuredData,
  renderRobotsTxt,
  renderSitemapXml,
  resolvePublicSiteUrl,
  resolveSeoState,
} from '../src/lib/seo.ts';
import {
  actorRateLimitKey,
  ownerNotificationText,
  customerConfirmationText,
} from '../spikes/inquiry-worker/src/privacy.ts';

const repo = resolve(import.meta.dirname, '..');
const outDir = join(repo, '.quality-test-dist');

function descendants(node, predicate, found = []) {
  if (predicate(node)) found.push(node);
  for (const child of node.childNodes ?? []) descendants(child, predicate, found);
  return found;
}

const attr = (node, name) => node.attrs?.find((item) => item.name === name)?.value;
const hasAttr = (node, name) => node.attrs?.some((item) => item.name === name) ?? false;
const hasClass = (node, name) => (attr(node, 'class') ?? '').split(/\s+/).includes(name);
const elements = (document, tagName) => descendants(document, (node) => node.nodeName === tagName);
const textContent = (node) =>
  (node.childNodes ?? []).map((child) => child.value ?? textContent(child)).join('').trim();
const ancestor = (node, tagName) => {
  for (let current = node.parentNode; current; current = current.parentNode) {
    if (current.nodeName === tagName) return current;
  }
  return undefined;
};

function localAssetPath(reference) {
  const pathname = new URL(reference, 'https://build.invalid').pathname.replace(/^\/+/, '');
  return join(outDir, pathname);
}

try {
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  const document = parse(html);
  const head = elements(document, 'head')[0];
  const htmlElement = elements(document, 'html')[0];
  assert.equal(attr(htmlElement, 'lang'), 'de');
  const documentTitles = elements(head, 'title');
  assert.equal(documentTitles.length, 1, 'document head must contain exactly one page title');
  assert.ok(textContent(documentTitles[0]).includes('MEMORA EVENT'));

  const meta = elements(head, 'meta');
  const metaByName = (name) => meta.find((node) => attr(node, 'name') === name);
  const metaByProperty = (name) => meta.find((node) => attr(node, 'property') === name);
  assert.ok(attr(metaByName('description'), 'content')?.length > 40);
  assert.equal(attr(metaByName('robots'), 'content'), 'noindex,nofollow');
  assert.equal(attr(metaByProperty('og:type'), 'content'), 'website');
  assert.equal(attr(metaByProperty('og:locale'), 'content'), 'de_DE');
  assert.ok(attr(metaByProperty('og:title'), 'content'));
  assert.ok(attr(metaByProperty('og:description'), 'content'));
  assert.equal(elements(head, 'link').some((node) => attr(node, 'rel') === 'canonical'), false);
  assert.equal(metaByProperty('og:url'), undefined);

  const structuredScripts = elements(head, 'script').filter(
    (node) => attr(node, 'type') === 'application/ld+json',
  );
  assert.equal(structuredScripts.length, 1);
  const structured = JSON.parse(textContent(structuredScripts[0]));
  assert.equal(structured['@context'], 'https://schema.org');
  assert.equal(structured['@type'], 'WebPage');
  assert.equal(structured.url, undefined, 'draft structured data must not claim a public URL');
  assert.equal(structured.mainEntity['@type'], 'ItemList');
  assert.equal(structured.mainEntity.numberOfItems, 2);
  assert.deepEqual(
    structured.mainEntity.itemListElement.map((item) => item.position),
    [1, 2],
  );
  assert.ok(
    structured.mainEntity.itemListElement.every((item) => item.item['@type'] === 'Service'),
  );

  const siteHeaders = elements(document, 'header').filter((node) => hasClass(node, 'site-header'));
  assert.equal(siteHeaders.length, 1, 'page must expose exactly one site-level header');
  assert.equal(elements(document, 'nav').length, 1);
  assert.ok(attr(elements(document, 'nav')[0], 'aria-label'));
  assert.equal(elements(document, 'main').length, 1);
  assert.equal(attr(elements(document, 'main')[0], 'id'), 'main-content');
  assert.equal(attr(elements(document, 'main')[0], 'tabindex'), '-1');
  assert.equal(elements(document, 'footer').length, 1);
  assert.equal(elements(document, 'h1').length, 1);
  const footer = elements(document, 'footer')[0];
  const footerHrefs = elements(footer, 'a').map((node) => attr(node, 'href'));
  assert.ok(footerHrefs.includes('/impressum/'));
  assert.ok(footerHrefs.includes('/datenschutz/'));

  for (const [route, heading] of [['impressum', 'Impressum'], ['datenschutz', 'Datenschutz']]) {
    const legalHtml = readFileSync(join(outDir, route, 'index.html'), 'utf8');
    const legalDocument = parse(legalHtml);
    const legalHead = elements(legalDocument, 'head')[0];
    const legalMeta = elements(legalHead, 'meta');
    const legalRobots = legalMeta.find((node) => attr(node, 'name') === 'robots');
    assert.equal(attr(legalRobots, 'content'), 'noindex,nofollow');
    assert.equal(elements(legalDocument, 'h1').length, 1);
    assert.equal(textContent(elements(legalDocument, 'h1')[0]), heading);
    assert.match(legalHtml, /Zur Startseite/);
  }

  const skipLink = elements(document, 'a').find((node) => attr(node, 'class') === 'skip-link');
  assert.equal(attr(skipLink, 'href'), '#main-content');
  assert.ok(textContent(skipLink));

  for (const control of descendants(
    document,
    (node) => ['input', 'select', 'textarea'].includes(node.nodeName),
  )) {
    assert.ok(ancestor(control, 'label'), `${attr(control, 'name')} must have a real label`);
  }
  for (const button of elements(document, 'button')) {
    assert.ok(textContent(button), 'every button must have an accessible text label');
  }
  assert.equal(elements(document, 'form').length, 0, 'draft homepage must not collect contact data');
  const images = elements(document, 'img');
  const highPriorityImages = images.filter((image) => attr(image, 'fetchpriority') === 'high');
  assert.equal(highPriorityImages.length, 1, 'exactly one LCP image may be high priority');
  assert.ok(hasClass(highPriorityImages[0], 'demo-hero-event-photo'));
  for (const image of images) {
    assert.ok(hasAttr(image, 'alt'), 'every image must declare alt text');
    assert.ok(['lazy', 'eager'].includes(attr(image, 'loading')), 'every image must declare an explicit loading strategy');
    assert.equal(attr(image, 'decoding'), 'async');
  }

  // Only the two explicitly approved public product images are presented.
  const expectedPhotos = ['fotobox', 'magazinbox'];
  const productPhotos = images.filter((node) => hasAttr(node, 'data-product-photo'));
  assert.deepEqual(productPhotos.map((node) => attr(node, 'data-product-photo')), expectedPhotos);
  for (const product of expectedPhotos) {
    const image = productPhotos.find((node) => attr(node, 'data-product-photo') === product);
    assert.equal(attr(image, 'src'), '/products/' + product + '.webp');
    assert.equal(attr(image, 'loading'), 'lazy');
    assert.equal(attr(image, 'width'), '945');
    assert.equal(attr(image, 'height'), '1182');
    assert.ok(attr(image, 'alt')?.length > 15);
    assert.ok(statSync(localAssetPath(attr(image, 'src'))).size < 100 * 1024);
    const section = ancestor(image, product === 'fotobox' ? 'article' : 'section');
    assert.equal(attr(section, 'id'), product === 'fotobox' ? 'angebot-fotobox' : 'galerie');
    if (product === 'magazinbox') continue;
    const detail = parse(readFileSync(join(outDir, 'produkte', product, 'index.html'), 'utf8'));
    const photo = elements(detail, 'img').find((node) => hasAttr(node, 'data-product-photo'));
    assert.equal(attr(photo, 'src'), attr(image, 'src'));
    assert.equal(attr(photo, 'data-product-photo'), product);
    assert.equal(attr(photo, 'loading'), 'eager');
  }
  const mirrorCard = descendants(document, node => attr(node, 'id') === 'angebot-fotospiegel')[0];
  const mirrorDetail = parse(readFileSync(join(outDir, 'produkte', 'fotospiegel', 'index.html'), 'utf8'));
  for (const page of [mirrorCard, mirrorDetail]) {
    assert.equal(descendants(page, node => hasAttr(node, 'data-product-photo')).length, 0, 'mirror must not display another product photo');
    assert.equal(descendants(page, node => attr(node, 'data-illustration') === 'fotospiegel').length, 1);
    assert.match(textContent(page), /Illustration · Originalfoto folgt/);
  }
  assert.deepEqual(readdirSync(join(outDir, 'products')).sort(), ['fotobox.webp', 'magazinbox.webp']);

  const csp = meta.find((node) => attr(node, 'http-equiv') === 'Content-Security-Policy');
  assert.match(attr(csp, 'content'), /default-src 'self'/);
  assert.match(attr(csp, 'content'), /object-src 'none'/);
  assert.doesNotMatch(attr(csp, 'content'), /https:\/\/inquiry\.example\.invalid/);
  assert.match(attr(csp, 'content'), /form-action 'none'/);
  for (const script of elements(document, 'script').filter((node) => attr(node, 'src'))) {
    assert.ok((attr(script, 'src').startsWith('/_astro/') || attr(script, 'src') === '/memora-navigation.js'), 'shipped scripts must be first-party bundles');
    assert.ok(
      attr(script, 'type') === 'module' || hasAttr(script, 'defer') || hasAttr(script, 'async'),
      'scripts must not block HTML parsing',
    );
  }

  const robots = readFileSync(join(outDir, 'robots.txt'), 'utf8');
  const sitemap = readFileSync(join(outDir, 'sitemap.xml'), 'utf8');
  assert.equal(robots, 'User-agent: *\nDisallow: /\n');
  assert.doesNotMatch(robots, /Sitemap:/);
  assert.doesNotMatch(sitemap, /<loc>/);

  assert.equal(resolvePublicSiteUrl(undefined), undefined);
  assert.equal(resolvePublicSiteUrl('https://site.example.invalid')?.href, 'https://site.example.invalid/');
  for (const invalid of [
    'http://site.example.invalid',
    'https://site.example.invalid/path',
    'https://user:secret@site.example.invalid',
    'not-a-url',
  ]) {
    assert.throws(() => resolvePublicSiteUrl(invalid), /PUBLIC_SITE_URL/);
  }
  const productionSeo = resolveSeoState('https://memoraevents.de', 'production', '/');
  for (const origin of [undefined, 'https://site.example.invalid', 'https://hall-of-memory.github.io', 'https://www.memoraevents.de']) {
    const previewSeo = resolveSeoState(origin, 'production');
    assert.equal(previewSeo.indexable, false, 'approved content on preview origin must not be indexed');
    assert.equal(previewSeo.canonicalUrl, undefined);
    assert.doesNotMatch(renderSitemapXml(previewSeo), /<loc>/);
    assert.match(renderRobotsTxt(previewSeo), /Disallow: \//);
  }
  assert.deepEqual(productionSeo, {
    indexable: true,
    siteUrl: 'https://memoraevents.de/',
    canonicalUrl: 'https://memoraevents.de/',
  });
  assert.match(renderRobotsTxt(productionSeo), /Sitemap: https:\/\/memoraevents\.de\/sitemap\.xml/);
  assert.match(renderSitemapXml(productionSeo), /<loc>https:\/\/memoraevents\.de\/<\/loc>/);
  const publicSitemap = renderSitemapXml(productionSeo, ['/anfrage/', '/produkte/fotobox/', '/produkte/fotospiegel/']);
  assert.equal((publicSitemap.match(/<loc>/g) ?? []).length, 4, 'production sitemap must include homepage, inquiry and two products');
  for (const path of ['/', '/anfrage/', '/produkte/fotobox/', '/produkte/fotospiegel/']) {
    assert.ok(publicSitemap.includes('<loc>https://memoraevents.de' + path + '</loc>'), 'missing canonical sitemap path: ' + path);
  }
  assert.doesNotMatch(publicSitemap, /\/demo\//);
  assert.throws(() => renderSitemapXml(productionSeo, ['//not-ours.invalid/']), /Sitemap paths/);
  assert.doesNotMatch(renderSitemapXml(resolveSeoState('https://site.example.invalid', 'draft'), ['/preise/']), /<loc>/);
  const productionStructured = buildStructuredData({
    canonicalUrl: productionSeo.canonicalUrl,
    name: 'Site',
    description: 'Description',
    offers: [{ title: 'Service', slug: 'service', description: 'Description' }],
  });
  assert.equal(productionStructured.url, productionSeo.canonicalUrl);

  const actorKey = await actorRateLimitKey(' Person@Example.Invalid ');
  assert.match(actorKey, /^inquiry:[a-f0-9]{64}$/);
  assert.doesNotMatch(actorKey, /person|example|fotobox/i);
  assert.equal(actorKey, await actorRateLimitKey('person@example.invalid'));
  const notification = ownerNotificationText({
    id: 'inquiry-1',
    offer_id: 'fotobox',
    event_date: '2026-09-18',
    name: 'Person Name',
    email: 'person@example.invalid',
    phone: '+49 123',
    message: 'private message',
  });
  assert.match(notification, /inquiry-1/);
  assert.match(notification, /fotobox/);
  assert.match(notification, /MEMORA EVENT/, 'operator notification must use current brand');
  assert.doesNotMatch(notification, /Hall of Memory/i, 'legacy brand must not reach operator inbox');
  for (const privateValue of ['Person Name', 'person@example.invalid', '+49 123', 'private message']) {
    assert.doesNotMatch(notification, new RegExp(privateValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }

  const confirmation = customerConfirmationText();
  assert.match(confirmation, /unverbindliche Anfrage erhalten/);
  assert.match(confirmation, /keine Buchungs- oder Verfügbarkeitsbestätigung/);
  assert.doesNotMatch(confirmation, /https?:|@|Person Name|private message/);

  const stylesheetRefs = elements(head, 'link')
    .filter((node) => attr(node, 'rel') === 'stylesheet')
    .map((node) => attr(node, 'href'));
  const scriptRefs = elements(document, 'script')
    .map((node) => attr(node, 'src'))
    .filter(Boolean);
  const trackerScan = [
    html,
    readFileSync(join(outDir, 'impressum', 'index.html'), 'utf8'),
    readFileSync(join(outDir, 'datenschutz', 'index.html'), 'utf8'),
    ...scriptRefs.map((reference) => readFileSync(localAssetPath(reference), 'utf8')),
  ].join('\n').toLowerCase();
  for (const marker of [
    'googletagmanager',
    'google-analytics',
    'connect.facebook.net',
    'hotjar',
    'plausible.io',
    'matomo',
    'youtube.com/embed',
    'player.vimeo.com',
  ]) {
    assert.equal(trackerScan.includes(marker), false, `unexpected tracking/embed marker: ${marker}`);
  }
  const cssBytes = stylesheetRefs.reduce((total, reference) => total + statSync(localAssetPath(reference)).size, 0);
  const jsBytes = scriptRefs.reduce((total, reference) => total + statSync(localAssetPath(reference)).size, 0);
  const transferBytes = [html, ...stylesheetRefs.map((ref) => readFileSync(localAssetPath(ref))), ...scriptRefs.map((ref) => readFileSync(localAssetPath(ref)))]
    .reduce((total, value) => total + gzipSync(value).byteLength, 0);
  assert.ok(Buffer.byteLength(html) <= 32 * 1024, 'HTML budget exceeded (32 KiB raw)');
  assert.ok(cssBytes <= 28 * 1024, 'production CSS budget exceeded (28 KiB raw; demo remains separately capped at 26 KiB)');
  assert.ok(jsBytes <= 20 * 1024, 'JavaScript budget exceeded (20 KiB raw)');
  assert.ok(transferBytes <= 20 * 1024, 'initial HTML/CSS/JS transfer budget exceeded (20 KiB gzip)');

  const headers = readFileSync(join(repo, 'public', '_headers'), 'utf8');
  assert.match(headers, /\/_astro\/\*[\s\S]*max-age=31536000, immutable/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: DENY/);
  assert.match(headers, /Content-Security-Policy: frame-ancestors 'none'/);
  assert.doesNotMatch(headers, /Strict-Transport-Security/i);

  const publicEnvironment = readFileSync(join(repo, '.env.example'), 'utf8');
  assert.deepEqual(
    publicEnvironment.match(/^PUBLIC_[A-Z_]+=/gm),
    ['PUBLIC_SITE_URL=', 'PUBLIC_INQUIRY_API_URL=', 'PUBLIC_TURNSTILE_SITE_KEY=', 'PUBLIC_WHATSAPP_NUMBER='],
  );
  const workerExample = readFileSync(
    join(repo, 'spikes', 'inquiry-worker', 'wrangler.production.example.jsonc'),
    'utf8',
  );
  assert.match(workerExample, /REPLACE_WITH_REMOTE_D1_DATABASE_ID/);
  assert.match(workerExample, /"SPIKE_MODE": "production"/);
  assert.doesNotMatch(workerExample, /TURNSTILE_SECRET_KEY|ACCESS_JWKS_JSON|local-only/);
  const packageJson = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  assert.match(
    packageJson.scripts['dry-run:worker:production'],
    /wrangler deploy --dry-run --config spikes\/inquiry-worker\/wrangler\.production\.jsonc/,
    'production Worker dry-run must bind the exact customer production config',
  );
  const gitignore = readFileSync(join(repo, '.gitignore'), 'utf8');
  assert.match(
    gitignore,
    /^\/spikes\/inquiry-worker\/wrangler\.production\.jsonc$/m,
    'customer-bound production Worker config must remain outside Git',
  );
  const deploymentRunbook = readFileSync(join(repo, 'docs', 'deployment-handover.md'), 'utf8');
  const stageOneStart = deploymentRunbook.indexOf('## 3. Stufe 1 — Domain-Arbeitsstand');
  const stageTwoStart = deploymentRunbook.indexOf('## 4. Stufe 2 — Anfrage/Admin-Produktion');
  const stageOne = deploymentRunbook.slice(stageOneStart, stageTwoStart);
  const fullZoneSnapshotPosition = stageOne.indexOf('vollständigen autoritativen INWX-DNS-Zonenstand');
  const cloudflareZoneComparePosition = stageOne.indexOf('Cloudflare-Zonenbestand gegen den vollständigen INWX-Snapshot vergleichen');
  const nameserverSwitchPosition = stageOne.indexOf('erst bei bestandenem Vollzonen- und DNSSEC-Gate');
  assert.ok(stageOneStart >= 0 && stageTwoStart > stageOneStart, 'Stage 1 DNS cutover section must be explicit');
  assert.ok(fullZoneSnapshotPosition >= 0, 'Stage 1 must require a complete authoritative DNS-zone snapshot');
  assert.match(stageOne, /`A`, `AAAA`, `CNAME`, `MX`, `TXT`[\s\S]*`SRV` und `CAA`/);
  assert.match(stageOne, /SPF\/DKIM\/DMARC/);
  assert.match(stageOne, /DNSSEC\/DS-Status/);
  assert.match(stageOne, /Mail-\/Verifikationsrecords[\s\S]*DNS-only/);
  assert.ok(cloudflareZoneComparePosition > fullZoneSnapshotPosition, 'Cloudflare full-zone comparison must follow the source-zone snapshot');
  assert.ok(nameserverSwitchPosition > cloudflareZoneComparePosition, 'Nameservers must not switch before full-zone and DNSSEC gates pass');
  assert.match(stageOne, /bekannten Apex-`A`- und `www`-Records allein sind ausdrücklich \*\*kein\*\* vollständiger DNS-Sicherungsnachweis/);
  const stageTwo = deploymentRunbook.slice(deploymentRunbook.indexOf('Reihenfolge Stufe 2:'));
  const productionConfigPosition = stageTwo.indexOf('2. `spikes/inquiry-worker/wrangler.production.jsonc`');
  const d1ExportPosition = stageTwo.indexOf('wrangler d1 export DB --remote --config spikes/inquiry-worker/wrangler.production.jsonc');
  const d1ListPosition = stageTwo.indexOf('wrangler d1 migrations list DB --remote --config spikes/inquiry-worker/wrangler.production.jsonc');
  const d1ApplyPosition = stageTwo.indexOf('wrangler d1 migrations apply DB --remote --config spikes/inquiry-worker/wrangler.production.jsonc');
  const turnstileSecretPosition = stageTwo.indexOf('wrangler secret put TURNSTILE_SECRET_KEY --config spikes/inquiry-worker/wrangler.production.jsonc');
  const workerDeployPosition = stageTwo.indexOf('wrangler deploy --strict --config spikes/inquiry-worker/wrangler.production.jsonc');
  const routeActivationPosition = stageTwo.indexOf('Vor jedem Stage-2-Site-Build');
  const siteBuildPosition = stageTwo.indexOf('Site mit API-URL und Turnstile-Site-Key bauen');
  assert.ok(productionConfigPosition >= 0, 'Stage 2 must create the production Worker config explicitly');
  assert.ok(d1ExportPosition > productionConfigPosition, 'production config must exist before any remote D1 export');
  assert.ok(d1ListPosition > productionConfigPosition, 'production config must exist before reading remote D1 migrations');
  assert.ok(d1ApplyPosition > d1ListPosition, 'remote D1 migrations must be read before they are applied');
  assert.ok(turnstileSecretPosition > d1ApplyPosition, 'Turnstile secret must be set only after the production config and D1 target are bound');
  assert.ok(workerDeployPosition > turnstileSecretPosition, 'Inquiry Worker deploy must occur only after the config-bound Turnstile secret step');
  assert.doesNotMatch(stageTwo, /wrangler secret put TURNSTILE_SECRET_KEY(?! --config spikes\/inquiry-worker\/wrangler\.production\.jsonc)/);
  assert.ok(routeActivationPosition > workerDeployPosition, 'Stage 2 must define an explicit post-backend route activation gate');
  assert.ok(siteBuildPosition > routeActivationPosition, 'Stage 2 must switch away from the disabled Stage-1 route before the active site build');
  assert.match(stageTwo, /Ein bloßes Setzen von API-URL und Turnstile-Key reicht ausdrücklich nicht/);

  assert.equal(
    readdirSync(outDir).includes('_redirects'),
    true,
    'quality build must include the explicit domain-root routing contract',
  );
  const redirectRules = readFileSync(join(outDir, '_redirects'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(
    redirectRules,
    [],
    'canonical homepage must be delivered directly, without redirect rules',
  );
  console.log(`quality-baseline-ok html=${Buffer.byteLength(html)} css=${cssBytes} js=${jsBytes} gzip=${transferBytes}`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
