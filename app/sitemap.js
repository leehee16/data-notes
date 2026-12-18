import { getPosts } from '../lib/posts';
import { isPreviewDeployment, publishedSitemap } from '../lib/public-metadata';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  if (isPreviewDeployment()) return [];
  return publishedSitemap(await getPosts());
}
