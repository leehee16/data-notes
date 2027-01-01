import styles from './ShowcaseShell.module.css';

export default function ShowcaseShell({features, projects}) {
  return (
    <div className={styles.showcase}>
      <section className={styles.hero} aria-labelledby="showcase-title">
        <h1 id="showcase-title">기록에 구조를,<br />데이터에 맥락을.</h1>
        <p className={styles.lead}>
          글과 작업일지에 흩어진 기록의 단위를 정하고, 관계를 연결해 시간에 따른 변화를 읽습니다.
        </p>
        {(features || projects) && <nav className={styles.nav} aria-label="홈 섹션">
          {features && <a className="button button-primary" href="#features">데이터 기능 보기 <span aria-hidden="true">↓</span></a>}
          {projects && <a className="button" href="#projects">프로젝트 보기 <span aria-hidden="true">↓</span></a>}
        </nav>}

        <figure className={styles.figure}>
          <svg className={styles.diagram} viewBox="0 0 600 174" aria-hidden="true" focusable="false">
            <g className={styles.marks}>
              <rect x="82" y="34" width="63" height="28" rx="7" transform="rotate(-12 82 34)" />
              <rect x="19" y="83" width="66" height="28" rx="7" transform="rotate(-10 19 83)" />
              <rect x="89" y="105" width="62" height="28" rx="7" transform="rotate(11 89 105)" />
              <rect x="30" y="130" width="46" height="24" rx="7" />
              <rect x="238" y="39" width="52" height="36" rx="7" />
              <rect x="304" y="108" width="52" height="36" rx="7" />
              <rect x="315" y="29" width="43" height="30" rx="7" />
              <path d="M290 67h15v-23h10M264 75v51h40M336 59v49" />
              <path d="M435 34v109h146M445 107h136M445 72h136M445 37h136" />
            </g>
            <g className={styles.highlight}>
              <path d="M44 43h21M35 93l32-6M100 121l33 6M251 52h25m-25 10h13m62-22h19m-19 80h18m-28 11h28" />
              <path d="m449 118 31-23 29 6 31-39 33-14" />
              <circle cx="449" cy="118" r="3" />
              <circle cx="480" cy="95" r="3" />
              <circle cx="509" cy="101" r="3" />
              <circle cx="540" cy="62" r="3" />
              <circle cx="573" cy="48" r="3" />
            </g>
            <path className={styles.arrows} d="M178 87h33m-7-7 7 7-7 7m185-7h33m-7-7 7 7-7 7" />
          </svg>
          <figcaption>
            <ol className={styles.steps}>
              <li>기록 수집</li>
              <li>관계 모델링</li>
              <li>변화 분석</li>
            </ol>
            <p className={styles.caption}>가상 기록을 연결해 주별 활동 추이를 보는 예시</p>
          </figcaption>
        </figure>
      </section>

      {features && <section className={styles.section} id="features" aria-label="데이터 기능" tabIndex={-1}>{features}</section>}
      {projects && <section className={styles.section} id="projects" aria-label="프로젝트" tabIndex={-1}>{projects}</section>}
    </div>
  );
}
