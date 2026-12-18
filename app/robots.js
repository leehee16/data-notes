import { isPreviewDeployment, publicSiteUrl } from '../lib/public-metadata';

export default function robots() {
  if (isPreviewDeployment()) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: publicSiteUrl('/sitemap.xml'),
  };
}
