import type { APIRoute } from 'astro';
import siteContent from '../content/site.json';
import { demoOffers } from '../data/demo';
import { renderSitemapXml, resolveSeoState } from '../lib/seo';
import { resolveInquiryRelease } from '../lib/inquiry-release';

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const launchStatus = siteContent[0]?.launchStatus === 'production' ? 'production' : 'draft';
  const state = resolveSeoState(site?.href, launchStatus);
  const inquiry = resolveInquiryRelease({
    productionMode: true,
    apiUrl: import.meta.env.PUBLIC_INQUIRY_API_URL,
    siteKey: import.meta.env.PUBLIC_TURNSTILE_SITE_KEY,
    development: import.meta.env.DEV,
    publicSiteUrl: site?.href,
  });
  const paths = [...demoOffers.map((offer) => '/produkte/' + offer.slug + '/')];
  if (inquiry.seo.indexable) paths.unshift('/anfrage/');
  return new Response(renderSitemapXml(state, paths), {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
