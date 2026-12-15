export default {
  basePath: '/data-notes',
  trailingSlash: true,
  async redirects() {
    return [
      { source: '/clipboard', destination: '/data-notes/clipboard/', basePath:false, permanent:false },
    ];
  },
  outputFileTracingIncludes: { '/*': ['./_posts/*.md', './_config.yml', './admin/index.html'] }
};
