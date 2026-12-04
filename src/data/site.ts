import { demoOffers, demoSite } from './demo';

// Compatibility only; public content and active offer scope come from the canonical projection.
export const brand = {
  name: demoSite.name,
  eyebrow: demoSite.eyebrow,
  description: demoSite.description,
};

export const offers = demoOffers.map(({ title, kicker, description }) => ({ title, kicker, text: description }));
