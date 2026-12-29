export default {
  trailingSlash: true,
  async redirects() {
    return [
      // Existing bookmarks continue to work without the retired prefix.
      { source: '/data-notes', destination: '/', permanent: true },
      { source: '/data-notes/:path*', destination: '/:path*', permanent: true },
      // 내린 화면의 옛 주소는 대시보드로 보낸다. 같은 주소를 다시 쓸 수 있게 임시 이동으로 둔다.
      ...['items', 'parcels', 'collection'].map(name => ({ source: '/' + name, destination: '/workspace/', permanent: false })),
    ];
  },
  // 크롬에게 기기 모델과 운영체제 판을 요청마다 알려 달라고 한다. app/visit/route.js가 적는다.
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'Accept-CH', value: ['Model', 'Platform-Version', 'Full-Version-List', 'Arch', 'Bitness', 'Form-Factors'].map(name => 'Sec-CH-UA-' + name).join(', ') }] }];
  },
  outputFileTracingIncludes: { '/*': ['./_posts/*.md', './_config.yml', './admin/index.html'] }
};
