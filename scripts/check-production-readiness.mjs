import { normalizeInquiryEndpoint } from '../shared/inquiry-endpoint.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { PRODUCTION_SITE_ORIGIN } from '../src/lib/seo.ts';
export { PRODUCTION_SITE_ORIGIN };
export const PRODUCTION_INQUIRY_ENTRY = 'src/privacy-entry.ts';

const TURNSTILE_TEST_SITE_KEYS = new Set([
  '1x00000000000000000000AA',
  '2x00000000000000000000AB',
  '1x00000000000000000000BB',
  '2x00000000000000000000BB',
  '3x00000000000000000000FF',
]);

const LEGAL_DRAFT_MARKERS = [
  /Entwurfsstand/i,
  /noch kein finales Impressum/i,
  /Freigabe ausstehend/i,
  /vor dem Livegang .* ergänzt/i,
];

const STAGE_ONE_ROOT_REDIRECT = /^\s*\/\s+\/demo\/\s+(?:301|302|307|308)\s*$/m;

function validEvidenceApproval(value) {
  return value?.approved === true && typeof value.evidenceRef === 'string' && value.evidenceRef.trim().length > 0;
}

function validInquiryDataPolicy(value) {
  return (
    value?.schemaVersion === 1 &&
    value?.status === 'approved' &&
    Number.isInteger(value?.retentionDays) &&
    value.retentionDays > 0 &&
    typeof value?.deletionMode === 'string' &&
    value.deletionMode.trim().length > 0 &&
    typeof value?.policyEvidenceRef === 'string' &&
    value.policyEvidenceRef.trim().length > 0 &&
    typeof value?.enforcementEvidenceRef === 'string' &&
    value.enforcementEvidenceRef.trim().length > 0
  );
}

function validProductionSiteOrigin(value) {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value);
    return (
      url.href === PRODUCTION_SITE_ORIGIN &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

function validInquiryApi(value) {
  const endpoint = normalizeInquiryEndpoint(value ?? '');
  if (!endpoint) return false;
  if (endpoint.startsWith('/')) return true;
  const hostname = new URL(endpoint).hostname.replace(/\.$/, '');
  return hostname !== 'localhost' && hostname !== '127.0.0.1' &&
    hostname !== '[::1]' && !hostname.endsWith('.invalid');
}

function validTurnstileSiteKey(value) {
  const candidate = value?.trim();
  return Boolean(candidate && !TURNSTILE_TEST_SITE_KEYS.has(candidate));
}

function productionWorkerLooksBound(input) {
  if (!input.productionWorkerConfigExists) return false;
  const content = input.productionWorkerConfig ?? '';
  if (/REPLACE_WITH|example\.invalid|local-only/i.test(content)) return false;
  // The private production config is deliberately the strict JSON subset of JSONC.
  // Read values rather than searching for binding names in comments or strings.
  let config;
  try { config = JSON.parse(content); } catch { return false; }
  const vars = config?.vars;
  if (config?.main !== PRODUCTION_INQUIRY_ENTRY || vars?.SPIKE_MODE !== 'production') return false;
  const singleAddress = value => typeof value === 'string' && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
  if (!singleAddress(vars.NOTIFY_TO) || !singleAddress(vars.NOTIFY_FROM)) return false;
  const bindings = config.send_email;
  if (!Array.isArray(bindings) || bindings.length !== 2) return false;
  const owner = bindings.find(binding => binding?.name === 'NOTIFY_OWNER');
  const customer = bindings.find(binding => binding?.name === 'NOTIFY_CUSTOMER');
  const only = (values, address) => Array.isArray(values) && values.length === 1 && values[0] === address;
  if (!owner || !customer || !only(owner.allowed_destination_addresses, vars.NOTIFY_TO)
      || owner.destination_address !== undefined || !only(owner.allowed_sender_addresses, vars.NOTIFY_FROM)
      || !only(customer.allowed_sender_addresses, vars.NOTIFY_FROM)
      || customer.destination_address !== undefined || customer.allowed_destination_addresses !== undefined) return false;
  return Array.isArray(config.triggers?.crons) && config.triggers.crons.includes('*/5 * * * *');
}

export function evaluateProductionReadiness(input) {
  const blockers = [];
  const add = (code, message) => blockers.push({ code, message });

  if (input.launchStatus !== 'production') {
    add('site.launch_status', 'src/content/site.json must explicitly use launchStatus=production.');
  }

  if (input.approvals?.schemaVersion !== 1) {
    add('approvals.schema', 'production approval manifest must use schemaVersion=1.');
  }
  for (const [key, label] of [
    ['legal', 'legal content'],
    ['publicMedia', 'public media'],
    ['productContent', 'product content'],
  ]) {
    if (!validEvidenceApproval(input.approvals?.[key])) {
      add(`approvals.${key}`, `${label} needs approved=true and a non-empty evidenceRef.`);
    }
  }

  if (!validInquiryDataPolicy(input.inquiryDataPolicy)) {
    add(
      'inquiry.data_policy',
      'Inquiry production needs an approved retention/deletion policy with positive retentionDays plus policy and enforcement evidence.',
    );
  }

  for (const [path, content] of Object.entries(input.legalSources ?? {})) {
    for (const marker of LEGAL_DRAFT_MARKERS) {
      if (marker.test(content)) {
        add(`legal.draft:${path}`, `${path} still contains a draft/legal-release marker.`);
        break;
      }
    }
  }

  if (STAGE_ONE_ROOT_REDIRECT.test(input.redirects ?? '')) {
    add('routing.stage_one_redirect', 'Stage-1 root redirect / -> /demo/ is still active.');
  }

  if (!validProductionSiteOrigin(input.publicSiteUrl)) {
    add('origin.public_site', `PUBLIC_SITE_URL must be exactly ${PRODUCTION_SITE_ORIGIN}`);
  }
  if (!validInquiryApi(input.inquiryApiUrl)) {
    add('inquiry.api', 'PUBLIC_INQUIRY_API_URL must be a same-origin path or a non-placeholder HTTPS URL.');
  }
  if (!validTurnstileSiteKey(input.turnstileSiteKey)) {
    add('inquiry.turnstile', 'PUBLIC_TURNSTILE_SITE_KEY must be configured with a non-test production key.');
  }
  if (!productionWorkerLooksBound(input)) {
    add(
      'inquiry.worker_config',
      `customer-bound production Worker config must use ${PRODUCTION_INQUIRY_ENTRY}, SPIKE_MODE=production, both sender-restricted mail bindings, the owner recipient allowlist, pending-outbox cron, and no placeholder/local values.`,
    );
  }

  return { ready: blockers.length === 0, blockers };
}

export function enforceProductionReadiness(input, { ifProduction = false } = {}) {
  if (ifProduction && input?.launchStatus !== 'production') {
    return { ready: true, skipped: true, blockers: [] };
  }
  return { ...evaluateProductionReadiness(input), skipped: false };
}

export function loadRepositoryReadinessInput({ repoRoot, env = process.env } = {}) {
  const root = repoRoot ?? resolve(fileURLToPath(new URL('..', import.meta.url)));
  const site = JSON.parse(readFileSync(resolve(root, 'src/content/site.json'), 'utf8'))[0];
  const approvals = JSON.parse(readFileSync(resolve(root, 'src/release/production-approvals.json'), 'utf8'));
  const inquiryDataPolicy = JSON.parse(readFileSync(resolve(root, 'src/release/inquiry-data-policy.json'), 'utf8'));
  const workerPath = resolve(root, 'spikes/inquiry-worker/wrangler.production.jsonc');
  const injectedWorkerConfig = env.PRODUCTION_WORKER_CONFIG_JSON?.trim() ?? '';
  const fileWorkerConfigExists = existsSync(workerPath);
  const productionWorkerConfig = injectedWorkerConfig || (fileWorkerConfigExists ? readFileSync(workerPath, 'utf8') : '');

  return {
    launchStatus: site?.launchStatus,
    approvals,
    inquiryDataPolicy,
    legalSources: {
      'src/pages/impressum.astro': readFileSync(resolve(root, 'src/pages/impressum.astro'), 'utf8'),
      'src/pages/datenschutz.astro': readFileSync(resolve(root, 'src/pages/datenschutz.astro'), 'utf8'),
    },
    redirects: readFileSync(resolve(root, 'public/_redirects'), 'utf8'),
    publicSiteUrl: env.PUBLIC_SITE_URL,
    inquiryApiUrl: env.PUBLIC_INQUIRY_API_URL,
    turnstileSiteKey: env.PUBLIC_TURNSTILE_SITE_KEY,
    productionWorkerConfigExists: productionWorkerConfig.length > 0,
    productionWorkerConfig,
  };
}

function main() {
  const args = process.argv.slice(2);
  const unknownArgs = args.filter((arg) => arg !== '--if-production');
  if (unknownArgs.length > 0) {
    console.error(`production-readiness: unknown argument(s): ${unknownArgs.join(', ')}`);
    process.exitCode = 2;
    return;
  }

  const input = loadRepositoryReadinessInput();
  const result = enforceProductionReadiness(input, { ifProduction: args.includes('--if-production') });
  if (result.skipped) {
    console.log(`production-readiness: SKIPPED launch_status=${input.launchStatus ?? 'missing'}`);
    return;
  }
  if (result.ready) {
    console.log('production-readiness: PASS');
    return;
  }
  console.error(`production-readiness: BLOCKED (${result.blockers.length})`);
  for (const blocker of result.blockers) console.error(`- ${blocker.code}: ${blocker.message}`);
  process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
