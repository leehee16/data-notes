import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

// proxy.js는 실행할 때 _config.yml을 읽지 못하므로 만들 때 넣어 준다. 값을 고르는 것은 lib/settings.js와 같다.
const site = parse(readFileSync(new URL('./_config.yml', import.meta.url), 'utf8')).blog_admin;

export default {
  trailingSlash: true,
  env: {
    VISIT_DB_URL: process.env.BLOG_SUPABASE_URL || site.url,
    VISIT_DB_KEY: process.env.BLOG_SUPABASE_PUBLISHABLE_KEY || site.publishable_key,
  },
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
    return [{ source: '/:path*', headers: [{ key: 'Accept-CH', value: ['Model', 'Platform-Version', 'Full-Version-List', 'Arch', 'Bitness', 'Form-Factors'].map(name => 'Sec-CH-UA-' + name).join(', ') }] },
      // 글꼴은 주소에 버전이 있으니 다시 묻지 않고 저장해 둔 것을 쓴다.
      { source: '/admin-assets/vendor/:font(pretendard-[\\d.]+)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }];
  },
  outputFileTracingIncludes: { '/*': ['./_posts/*.md', './_config.yml', './admin/index.html'] }
};
