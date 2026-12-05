import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { preparePagesArtifact } from './prepare-pages-artifact.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(repo, '.pages-artifact-source-test-dist');
const artifact = join(repo, '.pages-artifact-test-dist');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const pagesBase = '/memoraevents/';
const expectedFrameSources = [
  `${pagesBase}fundus/hall-of-memory-frame-01.png`,
  `${pagesBase}fundus/hall-of-memory-frame-02.png`,
  `${pagesBase}fundus/hall-of-memory-frame-03.png`,
  `${pagesBase}fundus/hall-of-memory-frame-04.png`,
  `${pagesBase}fundus/hall-of-memory-frame-05.png`,
  `${pagesBase}fundus/hall-of-memory-botanical-frame-06.png`,
  `${pagesBase}fundus/hall-of-memory-star-frame-07.png`,
  `${pagesBase}fundus/hall-of-memory-star-frame-08.png`,
  `${pagesBase}fundus/hall-of-memory-star-frame-09.png`,
  `${pagesBase}fundus/hall-of-memory-stellar-frame-primary/package/assets/hall-of-memory-stellar-frame-primary-raster.png`,
];

function collectImageSourcesByClass(html, className) {
  const document = parse(html);
  const sources = [];
  const visit = (node) => {
    if (node.tagName === 'img') {
      const attributes = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
      if ((attributes.class ?? '').split(/\s+/).includes(className)) {
        sources.push(attributes.src);
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(document);
  return sources;
}

function collectFrameImageSources(html) {
  return collectImageSourcesByClass(html, 'frame-comparison-image');
}

function assertFrameAssetFiles(root, sources) {
  for (const frameSource of sources) {
    assert.ok(frameSource.startsWith(pagesBase), `frame source must stay inside Pages base: ${frameSource}`);
    const relativePath = frameSource.slice(pagesBase.length);
    assert.ok(statSync(join(root, relativePath)).size > 0, `frame asset must exist and be non-empty: ${relativePath}`);
  }
}

const protectedSource = readFileSync(join(repo, 'src', 'pages', 'index.astro'));
const previewSource = readFileSync(join(repo, 'src', 'pages', 'demo.astro'), 'utf8');
const protectedSourceText = protectedSource.toString('utf8');
const protectedRedirects = readFileSync(join(repo, 'public', '_redirects'));

assert.match(protectedSourceText, /DemoExperience/);
assert.match(protectedSourceText, /mode="production"/);
assert.match(previewSource, /DemoExperience/);
assert.doesNotMatch(previewSource, /mode="production"/);
assert.deepEqual(protectedRedirects.toString('utf8').split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#')), [], 'canonical production root must not be redirected');

try {
  const productionIndexBefore = readFileSync(join(source, 'index.html'));
  const demoIndex = readFileSync(join(source, 'demo', 'index.html'));
  const frameComparisonHtml = readFileSync(join(source, 'demo', 'rahmen', 'index.html'), 'utf8');
  const frameImageSources = collectFrameImageSources(frameComparisonHtml);
  const goldletterHtml = readFileSync(join(source, 'demo', 'goldletters', 'index.html'), 'utf8');
  const goldletterImageSources = collectImageSourcesByClass(goldletterHtml, 'brand-source-image');
  const goldletterUniqueSources = [...new Set(goldletterImageSources)];

  assert.deepEqual(
    frameImageSources,
    expectedFrameSources,
    'Pages frame comparison must emit ten explicit BASE_URL-bound frame images in variant order',
  );
  assert.doesNotMatch(frameComparisonHtml, /--comparison-frame/);
  assertFrameAssetFiles(source, frameImageSources);

  assert.notDeepEqual(
    productionIndexBefore,
    demoIndex,
    'shared landing core must still emit distinct production and preview operating modes',
  );
  assert.deepEqual(readFileSync(join(source, '_redirects')), protectedRedirects);

  assert.match(goldletterHtml, /<meta name="robots" content="noindex,nofollow">/);
  assert.equal(goldletterImageSources.length, 1, 'former goldletter route must use the single supplied MEMORA EVENT logo');
  assert.equal(goldletterUniqueSources.length, 1, 'brand route must not render synthetic or alternate logos');
  for (const glyphSource of goldletterUniqueSources) {
    assert.ok(glyphSource.startsWith(`${pagesBase}brand/`), `goldletter source must stay inside Pages base: ${glyphSource}`);
    assert.match(glyphSource, /memora-event-logo\.svg$/);
    const relativePath = glyphSource.slice(pagesBase.length);
    assert.ok(statSync(join(source, relativePath)).size > 0, `goldletter asset must exist and be non-empty: ${relativePath}`);
  }

  preparePagesArtifact(source, artifact);

  assert.deepEqual(readFileSync(join(source, 'index.html')), productionIndexBefore, 'normal production index changed');
  assert.deepEqual(readFileSync(join(source, '_redirects')), protectedRedirects, 'normal routing changed');
  assert.deepEqual(readFileSync(join(artifact, 'index.html')), demoIndex, 'Pages root must render the built /demo/ page');
  assert.deepEqual(readFileSync(join(artifact, 'demo', 'rahmen', 'index.html'), 'utf8'), frameComparisonHtml);
  assert.deepEqual(readFileSync(join(artifact, 'demo', 'goldletters', 'index.html'), 'utf8'), goldletterHtml);
  assertFrameAssetFiles(artifact, frameImageSources);
  for (const glyphSource of goldletterUniqueSources) {
    const relativePath = glyphSource.slice(pagesBase.length);
    assert.ok(statSync(join(artifact, relativePath)).size > 0, `Pages artifact must preserve goldletter asset: ${relativePath}`);
  }
  assert.deepEqual(readFileSync(join(repo, 'src', 'pages', 'index.astro')), protectedSource);
  assert.deepEqual(readFileSync(join(repo, 'public', '_redirects')), protectedRedirects);
  console.log(`pages-artifact-ok root=demo/index.html frame_images=${frameImageSources.length} goldletter_images=${goldletterImageSources.length} goldletter_unique=${goldletterUniqueSources.length} production_index_sha256=${sha256(productionIndexBefore)} redirects_sha256=${sha256(protectedRedirects)}`);
} finally {
  rmSync(source, { recursive: true, force: true });
  rmSync(artifact, { recursive: true, force: true });
}
