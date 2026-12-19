export default {
  basePath: '/data-notes',
  trailingSlash: true,
  async redirects() {
    return [
      // The site lives under /data-notes; the bare domain opens its home.
      { source: '/', destination: '/data-notes/', basePath:false, permanent:false },
      { source: '/clipboard', destination: '/data-notes/clipboard/', basePath:false, permanent:false },
    ];
  },
  outputFileTracingIncludes: { '/*': ['./_posts/*.md', './_config.yml', './admin/index.html'] }
};
