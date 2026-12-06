import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  enforceProductionReadiness,
  evaluateProductionReadiness,
  loadRepositoryReadinessInput,
  PRODUCTION_INQUIRY_ENTRY,
  PRODUCTION_SITE_ORIGIN,
} from './check-production-readiness.mjs';
import { allVerificationItems, verificationPlan } from './verification-plan.mjs';

const approval = (evidenceRef) => ({ approved: true, evidenceRef });
const approvedDataPolicy = () => ({
  schemaVersion: 1,
  status: 'approved',
  retentionDays: 30,
  deletionMode: 'approved-enforcement-mode',
  policyEvidenceRef: 'review:data-policy:example',
  enforcementEvidenceRef: 'verification:data-lifecycle:example',
});
const readyFixture = () => ({
  launchStatus: 'production',
  approvals: {
    schemaVersion: 1,
    legal: approval('review:legal:example'),
    publicMedia: approval('review:media:example'),
    productContent: approval('review:content:example'),
  },
  inquiryDataPolicy: approvedDataPolicy(),
  legalSources: {
    'impressum': '<main><h1>Impressum</h1><p>Finale Anbieterangaben.</p></main>',
    'datenschutz': '<main><h1>Datenschutz</h1><p>Finale Datenschutzinformationen.</p></main>',
  },
  redirects: '# Stage 2: canonical root is active\n',
  publicSiteUrl: PRODUCTION_SITE_ORIGIN,
  inquiryApiUrl: 'https://inquiry.memoraevents.de/api/inquiries',
  turnstileSiteKey: '0x4AAAAA-production-site-key',
  productionWorkerConfigExists: true,
  productionWorkerConfig: JSON.stringify({
    main: PRODUCTION_INQUIRY_ENTRY,
    vars: { SPIKE_MODE: 'production', NOTIFY_TO: 'owner@example.net', NOTIFY_FROM: 'anfragen@memoraevents.de' },
    send_email: [
      { name: 'NOTIFY_OWNER', allowed_destination_addresses: ['owner@example.net'], allowed_sender_addresses: ['anfragen@memoraevents.de'] },
      { name: 'NOTIFY_CUSTOMER', allowed_sender_addresses: ['anfragen@memoraevents.de'] },
    ],
    triggers: { crons: ['*/5 * * * *'] },
  }),
});

const draftBuildGate = enforceProductionReadiness({ launchStatus: 'draft' }, { ifProduction: true });
assert.deepEqual(
  draftBuildGate,
  { ready: true, skipped: true, blockers: [] },
  'normal Stage-1 builds must remain available while the production-only prebuild gate is armed',
);

const incompleteProductionGate = enforceProductionReadiness(
  { ...readyFixture(), approvals: { ...readyFixture().approvals, publicMedia: { approved: false, evidenceRef: '' } } },
  { ifProduction: true },
);
assert.equal(incompleteProductionGate.skipped, false, 'production builds must never skip readiness');
assert.equal(incompleteProductionGate.ready, false, 'incomplete production builds must fail closed');

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const pinnedNode = readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim();
assert.match(pinnedNode, /^22\.\d+\.\d+$/, '.nvmrc must select an exact supported Node 22 runtime');
assert.equal(packageJson.engines?.node, `>=${pinnedNode} <23.0.0`, 'Node engine lower bound must match the Cloudflare .nvmrc pin');
const workflow = readFileSync(new URL('../.github/workflows/verify.yml', import.meta.url), 'utf8');
assert.equal(
  (workflow.match(/^\s*node-version-file:\s*['"]?\.nvmrc['"]?\s*$/gm) ?? []).length,
  2,
  'both GitHub Verify jobs must use the exact .nvmrc version instead of floating Node 22',
);
assert.doesNotMatch(workflow, /^\s*node-version:\s*['"]?22['"]?\s*$/m, 'floating Node 22 selection risks failing the Astro engine floor');
const lockfile = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const actualNodeParts = pinnedNode.split('.').map(Number);
for (const packageName of ['astro', '@astrojs/prism', '@astrojs/telemetry']) {
  const requiredEngine = lockfile.packages?.[`node_modules/${packageName}`]?.engines?.node;
  const minimum = /^>=([0-9]+\.[0-9]+\.[0-9]+)$/.exec(requiredEngine ?? '');
  assert.ok(minimum, `${packageName} must declare an explicit Node minimum in the locked tree`);
  const requiredParts = minimum[1].split('.').map(Number);
  const compatible = actualNodeParts.findIndex((value, index) => value !== requiredParts[index]);
  assert.ok(compatible === -1 || actualNodeParts[compatible] > requiredParts[compatible],
    `pinned Node ${pinnedNode} is older than ${packageName} minimum ${minimum[1]}`);
}
const buildScript = packageJson.scripts?.build ?? '';
const verificationBuildScript = packageJson.scripts?.['build:verification'] ?? '';
const pagesBuildScript = packageJson.scripts?.['build:pages'] ?? '';
const verifyScript = packageJson.scripts?.verify ?? '';
const deployScript = packageJson.scripts?.deploy ?? '';
assert.match(
  buildScript,
  /^node scripts\/check-production-readiness\.mjs --if-production && astro build$/,
  'npm run build must execute the production-readiness prebuild gate before Astro',
);
assert.equal(verificationBuildScript, 'astro build', 'source verification must compile without production-only runtime inputs');
assert.match(
  pagesBuildScript,
  /^astro build --base \/memoraevents/,
  'GitHub Pages preview must use its own non-production build surface',
);
assert.equal(verifyScript, 'node scripts/run-verification.mjs', 'canonical source verification must route through the T052 verification runner');
const verificationScripts = allVerificationItems(verificationPlan).map(({ script }) => script);
assert.ok(verificationScripts.includes('build:verification'), 'canonical source verification must use the non-production verification build');
assert.equal(verificationScripts.includes('build'), false, 'canonical PR verification must not require production runtime inputs');
assert.match(
  deployScript,
  /^npm run check:production-readiness && npm run build && wrangler deploy$/,
  'npm run deploy must require strict readiness and a fresh gated build before Wrangler deploy',
);

const siteWorker = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
assert.equal(siteWorker.name, 'hall-of-memory', 'Worker Builds must target the configured static-site Worker');
assert.equal(siteWorker.assets?.directory, './dist', 'Worker Preview must serve the same verified static asset directory');
assert.deepEqual(siteWorker.previews, {}, 'Workers Builds preview command requires an explicit previews block');

const injectedWorkerConfig = `{"main":"${PRODUCTION_INQUIRY_ENTRY}","vars":{"SPIKE_MODE":"production"}}`;
const injectedWorkerState = loadRepositoryReadinessInput({ env: { PRODUCTION_WORKER_CONFIG_JSON: injectedWorkerConfig } });
assert.equal(injectedWorkerState.productionWorkerConfigExists, true, 'trusted CI must be able to inject the production Worker binding contract');
assert.equal(injectedWorkerState.productionWorkerConfig, injectedWorkerConfig);

const verifyWorkflow = readFileSync(new URL('../.github/workflows/verify.yml', import.meta.url), 'utf8');
const releaseGateStart = verifyWorkflow.indexOf('- name: Enforce production release build');
const pagesPreviewStart = verifyWorkflow.indexOf('- name: Build verified GitHub Pages artifact');
assert.ok(releaseGateStart >= 0 && pagesPreviewStart > releaseGateStart, 'main production gate must run before the Pages preview artifact build');
const releaseGateBlock = verifyWorkflow.slice(releaseGateStart, pagesPreviewStart);
assert.match(releaseGateBlock, /if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
assert.match(releaseGateBlock, /PUBLIC_SITE_URL: https:\/\/memoraevents\.de\//);
assert.ok(releaseGateBlock.includes('PUBLIC_INQUIRY_API_URL: ${{ vars.PRODUCTION_INQUIRY_API_URL }}'));
assert.ok(releaseGateBlock.includes('PUBLIC_TURNSTILE_SITE_KEY: ${{ vars.PRODUCTION_TURNSTILE_SITE_KEY }}'));
assert.ok(releaseGateBlock.includes('PRODUCTION_WORKER_CONFIG_JSON: ${{ secrets.PRODUCTION_WORKER_CONFIG_JSON }}'));
assert.match(releaseGateBlock, /run: npm run build/);

const ready = evaluateProductionReadiness(readyFixture());
assert.equal(ready.ready, true, JSON.stringify(ready.blockers));

for (const mutate of [
  config => { config.send_email.pop(); },
  config => { config.send_email[0].allowed_destination_addresses = ['wrong@example.net']; },
  config => { delete config.send_email[1].allowed_sender_addresses; },
  config => { config.send_email[1].allowed_destination_addresses = ['owner@example.net']; },
  config => { delete config.triggers; },
  config => { config.vars.NOTIFY_FROM = 'wrong@example.net'; },
]) {
  const fixture = readyFixture();
  const config = JSON.parse(fixture.productionWorkerConfig);
  mutate(config);
  fixture.productionWorkerConfig = JSON.stringify(config);
  assert.ok(evaluateProductionReadiness(fixture).blockers.some(({ code }) => code === 'inquiry.worker_config'));
}


// Relative URL syntax must match the browser's actual origin resolution.
for (const inquiryApiUrl of [
  '//elsewhere.example/api/inquiries',
  '/\\elsewhere.example/api/inquiries',
  '/\t/elsewhere.example/api/inquiries',
  '/api/inquiries#fragment',
  'https://user:pass@inquiry.memoraevents.de/api/inquiries',
  'https://inquiry.memoraevents.de/api/inquiries#fragment',
  'https:inquiry.memoraevents.de/api/inquiries',
  'http://inquiry.memoraevents.de/api/inquiries',
  'https://inquiry.example.invalid/api/inquiries',
]) {
  const result = evaluateProductionReadiness({ ...readyFixture(), inquiryApiUrl });
  assert.equal(result.ready, false, 'unsafe endpoint must fail production readiness: ' + JSON.stringify(inquiryApiUrl));
  assert.ok(result.blockers.some(({ code }) => code === 'inquiry.api'));
}
for (const inquiryApiUrl of ['/api/inquiries', '/api/inquiries?source=web', 'https://inquiry.memoraevents.de/api/inquiries']) {
  assert.equal(evaluateProductionReadiness({ ...readyFixture(), inquiryApiUrl }).ready, true);
}

// Negative release contracts must remain valid after the real approvals change.
const blockedDraft = {
  ...readyFixture(), launchStatus: 'draft',
  approvals: { schemaVersion: 1, legal: { approved: false }, publicMedia: { approved: false }, productContent: { approved: false } },
  inquiryDataPolicy: { status: 'blocked_external' },
  legalSources: { impressum: '<p>Entwurfsstand</p>', datenschutz: '<p>Freigabe ausstehend</p>' },
  publicSiteUrl: undefined, inquiryApiUrl: undefined, turnstileSiteKey: undefined,
  productionWorkerConfigExists: false, productionWorkerConfig: '',
};
const syntheticDraft = evaluateProductionReadiness(blockedDraft);
assert.equal(syntheticDraft.ready, false);
for (const expectedCode of [
  'site.launch_status', 'approvals.legal', 'approvals.publicMedia', 'approvals.productContent',
  'inquiry.data_policy', 'origin.public_site', 'inquiry.api', 'inquiry.turnstile', 'inquiry.worker_config',
  'legal.draft:impressum', 'legal.draft:datenschutz',
]) assert.ok(syntheticDraft.blockers.some(item => item.code === expectedCode), expectedCode);

// The actual checkout may already contain approved legal/content/policy files.
// Runtime inputs are deliberately absent here; the main-only build checks the real ones.
const repositoryState = loadRepositoryReadinessInput({ env: {} });
const currentStageOne = evaluateProductionReadiness(repositoryState);
assert.ok(['draft', 'production'].includes(repositoryState.launchStatus));
assert.equal(currentStageOne.ready, false, 'build without production environment must remain blocked');
for (const code of ['origin.public_site', 'inquiry.api', 'inquiry.turnstile']) {
  assert.ok(currentStageOne.blockers.some(item => item.code === code));
}

const incompleteProduction = readyFixture();
incompleteProduction.approvals.publicMedia = { approved: false, evidenceRef: '' };
const incompleteResult = evaluateProductionReadiness(incompleteProduction);
assert.equal(incompleteResult.ready, false, 'partial production approval must fail closed');
assert.ok(incompleteResult.blockers.some((item) => item.code === 'approvals.publicMedia'));

assert.ok(!currentStageOne.blockers.some(item => item.code === 'routing.stage_one_redirect'), 'canonical root already prepared independently of launch approvals');
const stageOneRedirect = readyFixture();
stageOneRedirect.redirects = '/ /demo/ 302\n';
assert.equal(evaluateProductionReadiness(stageOneRedirect).ready, false, 'Stage-1 redirect must block production');

const testTurnstile = readyFixture();
testTurnstile.turnstileSiteKey = '1x00000000000000000000AA';
assert.equal(evaluateProductionReadiness(testTurnstile).ready, false, 'Turnstile test key must block production');

const draftLegal = readyFixture();
draftLegal.legalSources.impressum = '<p>Entwurfsstand: Kundendaten folgen.</p>';
assert.equal(evaluateProductionReadiness(draftLegal).ready, false, 'draft legal marker must block production');

const legacyWorkerEntry = readyFixture();
legacyWorkerEntry.productionWorkerConfig = '{"main":"src/index.ts","vars":{"SPIKE_MODE":"production"}}';
const legacyWorkerResult = evaluateProductionReadiness(legacyWorkerEntry);
assert.equal(legacyWorkerResult.ready, false, 'legacy production Worker entry must block production');
assert.ok(legacyWorkerResult.blockers.some((item) => item.code === 'inquiry.worker_config'));

const blockedPolicy = readyFixture();
blockedPolicy.inquiryDataPolicy = {
  schemaVersion: 1,
  status: 'blocked_external',
  retentionDays: null,
  deletionMode: null,
  policyEvidenceRef: '',
  enforcementEvidenceRef: '',
};
const blockedPolicyResult = evaluateProductionReadiness(blockedPolicy);
assert.equal(blockedPolicyResult.ready, false, 'externally blocked data policy must block production');
assert.ok(blockedPolicyResult.blockers.some((item) => item.code === 'inquiry.data_policy'));

const missingEnforcement = readyFixture();
missingEnforcement.inquiryDataPolicy.enforcementEvidenceRef = '';
assert.equal(
  evaluateProductionReadiness(missingEnforcement).ready,
  false,
  'policy approval without enforcement evidence must block production',
);

const invalidRetention = readyFixture();
invalidRetention.inquiryDataPolicy.retentionDays = 0;
assert.equal(evaluateProductionReadiness(invalidRetention).ready, false, 'non-positive retention must block production');

console.log(`production-readiness-gate-ok current_blockers=${currentStageOne.blockers.length} synthetic_ready=true privacy_entry_required=true data_policy_required=true build_path_bound=true verification_build_separate=true pages_preview_separate=true trusted_main_gate_bound=true deploy_path_bound=true`);
