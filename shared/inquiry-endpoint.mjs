// Shared by the Node release gate and Astro's public form configuration.
// Validate according to the same URL semantics as browser fetch, not prefixes alone.
const relativeBase = new URL('https://inquiry-endpoint.invalid/');

/**
 * @param {string} value
 * @param {boolean} development
 * @returns {string} A safe root-relative path, canonical absolute URL, or empty string.
 */
export function normalizeInquiryEndpoint(value, development = false) {
  const candidate = value.trim();
  if (!candidate || /[\\\u0000-\u0020\u007f#]/.test(candidate)) return '';

  try {
    if (candidate.startsWith('/')) {
      if (candidate.startsWith('//')) return '';
      const url = new URL(candidate, relativeBase);
      // Preserve the original root-relative path: URL.pathname can itself begin
      // with // after dot-segment normalization and would then change meaning.
      return url.origin === relativeBase.origin ? candidate : '';
    }

    if (!/^https?:\/\/[^/]/i.test(candidate)) return '';
    const url = new URL(candidate);
    if (url.username || url.password) return '';
    if (url.protocol === 'https:') return url.href;
    if (development && url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost')) {
      return url.href;
    }
  } catch {
    // Invalid configuration must keep the inquiry form disabled.
  }
  return '';
}
