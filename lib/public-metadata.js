import { articlePublicUrl, publicSiteOrigin } from './public-url';

export function publicSiteUrl(path = '/') {
  return publicSiteOrigin() + '/data-notes' + path;
}

export function isPreviewDeployment() {
  return process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development';
}

export function publicArticleMetadata(post) {
  const url = articlePublicUrl(post.slug);
  const image = publicSiteUrl('/share-card/');
  const description = post.description || undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'article', url, title: post.title, description, siteName: 'Data Notes',
      images: [{ url: image, width: 1200, height: 630, alt: 'Data Notes' }],
    },
    twitter: {
      card: 'summary_large_image', title: post.title, description,
      images: [{ url: image, alt: 'Data Notes' }],
    },
  };
}

export function publishedSitemap(posts) {
  const urls = [publicSiteUrl(), publicSiteUrl('/notes/')];
  for (const post of posts) if (post.slug) urls.push(articlePublicUrl(post.slug));
  return [...new Set(urls)].map(url => ({ url }));
}
