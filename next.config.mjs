export default {
  trailingSlash: true,
  async redirects() {
    return [
      // Existing bookmarks continue to work without the retired prefix.
      { source: '/data-notes', destination: '/', permanent: true },
      { source: '/data-notes/:path*', destination: '/:path*', permanent: true },
    ];
  },
  outputFileTracingIncludes: { '/*': ['./_posts/*.md', './_config.yml', './admin/index.html'] }
};
