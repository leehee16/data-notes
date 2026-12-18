import Link from 'next/link';
import {Shell} from './Shell';
import {getPosts} from '../lib/posts';
import styles from './PortfolioHome.module.css';

// The front page is curated independently of the archive and private workspace.
const featuredPostSlug = 'duplicate-events';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: '이호진 · 포트폴리오',
  description: '이호진의 데이터 프로젝트와 공개 글.',
};

export default async function Home() {
  const featured = (await getPosts()).find(({slug}) => slug === featuredPostSlug);
  return <Shell active="홈">
    <section className={styles.hero} aria-labelledby="portfolio-title">
      <span className={styles.eyebrow}>포트폴리오</span>
      <h1 id="portfolio-title">이호진</h1>
      <p>데이터를 모으고 검증해서, 분석과 자동화에 씁니다.</p>
    </section>
    <section className={styles.selected} aria-labelledby="selected-work">
      <div className={styles.heading}>
        <h2 id="selected-work">선별한 작업</h2>
        <Link href="/notes/">블로그 전체 글 <span aria-hidden="true">↗</span></Link>
      </div>
      <div className={styles.grid}>
        <a className={`surface ${styles.card}`} href="https://github.com/leehee16/data-notes">
          <span className={styles.type}>프로젝트</span>
          <h3>Data Notes</h3>
          <p>데이터 글을 쓰고 발행하는 사이트와 개인 작업공간을 함께 만들고 있습니다.</p>
          <span className={styles.action}>GitHub에서 코드 보기 <span aria-hidden="true">↗</span></span>
        </a>
        {featured && <Link className={`surface ${styles.card}`} href={`/notes/${featuredPostSlug}/`}>
          <span className={styles.type}>블로그 · 데이터 분석</span>
          <h3>{featured.title}</h3>
          {featured.description && <p>{featured.description}</p>}
          <span className={styles.action}>글 읽기 <span aria-hidden="true">↗</span></span>
        </Link>}
      </div>
    </section>
  </Shell>;
}
