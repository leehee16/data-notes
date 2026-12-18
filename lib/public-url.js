const defaultOrigin = 'https://data-notes-peach.vercel.app';

export function publicSiteOrigin() {
  const configured = process.env.DATA_NOTES_SITE_ORIGIN;
  // An origin has no path, query, fragment, or user information.
  if (!configured || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(configured)) return defaultOrigin;
  try {
    return new URL(configured).origin;
  } catch {
    return defaultOrigin;
  }
}

export function articlePublicUrl(slug) {
  return publicSiteOrigin() + '/data-notes/notes/' + encodeURIComponent(slug) + '/';
}
