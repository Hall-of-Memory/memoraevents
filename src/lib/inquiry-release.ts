import siteContent from '../content/site.json';
import productionApprovals from '../release/production-approvals.json';
import inquiryDataPolicy from '../release/inquiry-data-policy.json';
import { resolveInquiryPublicConfig } from './inquiry-config';
import { resolveSeoState } from './seo';

// One release predicate for the rendered inquiry route and its sitemap entry.
export function resolveInquiryRelease(input: {
  productionMode: boolean;
  apiUrl?: string;
  siteKey?: string;
  development: boolean;
  publicSiteUrl?: string;
}) {
  const config = resolveInquiryPublicConfig({
    apiUrl: input.productionMode ? input.apiUrl : undefined,
    siteKey: input.productionMode ? input.siteKey : undefined,
    development: input.productionMode && input.development,
  });
  const releaseSeo = resolveSeoState(input.publicSiteUrl, siteContent[0]?.launchStatus === 'production' ? 'production' : 'draft', '/anfrage/');
  const active = input.productionMode && releaseSeo.indexable
    && productionApprovals.legal.approved && !!productionApprovals.legal.evidenceRef
    && productionApprovals.productContent.approved && !!productionApprovals.productContent.evidenceRef
    && productionApprovals.publicMedia.approved && !!productionApprovals.publicMedia.evidenceRef
    && inquiryDataPolicy.status === 'approved'
    && Number.isInteger(inquiryDataPolicy.retentionDays) && (inquiryDataPolicy.retentionDays ?? 0) > 0
    && !!inquiryDataPolicy.deletionMode && !!inquiryDataPolicy.policyEvidenceRef
    && !!inquiryDataPolicy.enforcementEvidenceRef && config.configured;
  return { config, active, seo: active ? releaseSeo : resolveSeoState(input.publicSiteUrl, 'draft', '/anfrage/') };
}
