import { getCollection } from 'astro:content';
import { isKnownProductionOffer } from '../../shared/inquiry-contract';

export async function loadSiteContent() {
  const [siteEntry] = await getCollection('site');
  if (!siteEntry) {
    throw new Error('MEMORA EVENT site settings are missing.');
  }

  const byOrder = <T extends { data: { sortOrder: number } }>(a: T, b: T) =>
    a.data.sortOrder - b.data.sortOrder;

  const [offers, packages, benefits, steps, faqs, gallery] = await Promise.all([
    getCollection('offers'),
    getCollection('packages'),
    getCollection('benefits'),
    getCollection('steps'),
    getCollection('faqs'),
    getCollection('gallery'),
  ]);

  return {
    site: siteEntry.data,
    offers: offers.filter((entry) => isKnownProductionOffer(entry.data.id)).sort(byOrder).map((entry) => entry.data),
    packages: packages.filter((entry) => isKnownProductionOffer(entry.data.offerId)).sort(byOrder).map((entry) => entry.data),
    benefits: benefits.sort(byOrder).map((entry) => entry.data),
    steps: steps.sort(byOrder).map((entry) => entry.data),
    faqs: faqs.sort(byOrder).map((entry) => entry.data),
    gallery: gallery.sort(byOrder).map((entry) => entry.data),
  };
}
