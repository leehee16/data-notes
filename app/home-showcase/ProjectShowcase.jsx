import styles from './ProjectShowcase.module.css';

const projects = [
  {
    name: '탭윈도우',
    latinName: 'TabWindow',
    summary: '앱 창과 웹 탭을 한 액자에 모아, 아이콘과 단축키로 오가는 Windows 프로그램.',
    href: 'https://github.com/leehee16/input-hack',
    releasesHref: 'https://github.com/leehee16/input-hack/releases',
    technologies: ['WPF', '.NET 11', 'WebView2'],
  },
];

function WindowDiagram() {
  return (
    <div className={styles.diagram} aria-label="앱과 웹 목적지를 한 창에 배치하는 구성 개념도">
      <div className={styles.window}>
        <div className={styles.windowBar} aria-hidden="true">
          <span /> <span /> <span />
          <i />
        </div>
        <div className={styles.windowBody}>
          <div className={styles.rail} aria-hidden="true">
            <span className={styles.activeIcon}>A</span>
            <span>W</span>
            <span>＋</span>
          </div>
          <div className={styles.frame}>
            <div className={styles.frameLabel}>목적지 액자</div>
            <div className={styles.destination}>
              <span className={styles.destinationGlyph} aria-hidden="true">A</span>
              <span>앱 목적지</span>
            </div>
            <div className={`${styles.destination} ${styles.webDestination}`}>
              <span className={styles.destinationGlyph} aria-hidden="true">W</span>
              <span>웹 목적지 · WebView2</span>
            </div>
          </div>
        </div>
        <div className={styles.shortcutLine}>
          <span>다음 목적지</span><kbd>Ctrl</kbd><kbd>.</kbd>
          <span className={styles.shortcutSpacer}>이전</span><kbd>Ctrl</kbd><kbd>,</kbd>
        </div>
      </div>
      <p className={styles.diagramCaption}>구성 개념도 · 실제 앱 화면이 아닙니다</p>
    </div>
  );
}

function ProjectCard({ project }) {
  return (
    <article className={styles.project}>
      <div className={styles.visual}>
        <WindowDiagram />
      </div>
      <div className={styles.details}>
        <p className={styles.eyebrow}>Windows · 앱 전환 도구</p>
        <h3 className={styles.title}>{project.name}</h3>
        <p className={styles.latinName}>{project.latinName}</p>
        <p className={styles.summary}>{project.summary}</p>
        <ul className={styles.technologyList} aria-label="사용 기술">
          {project.technologies.map((technology) => <li key={technology}>{technology}</li>)}
        </ul>
        <ul className={styles.features}>
          <li>앱 창은 액자 크기에 맞춰 배치하고, 웹은 내장 브라우저 탭으로 표시합니다.</li>
          <li>주소나 앱 파일을 등록하고, 목적지 아이콘 또는 전환 단축키로 이동합니다.</li>
        </ul>
        <div className={styles.actions}>
          <a className={styles.primaryLink} href={project.href} target="_blank" rel="noreferrer">
            GitHub에서 보기 <span aria-hidden="true">↗</span>
          </a>
          <a className={styles.secondaryLink} href={project.releasesHref} target="_blank" rel="noreferrer">
            릴리스 보기 <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </article>
  );
}

export default function ProjectShowcase() {
  return (
    <section className={styles.section} aria-labelledby="project-showcase-title">
      <div className={styles.heading}>
        <p className={styles.eyebrow}>만든 것</p>
        <h2 className={styles.headingTitle} id="project-showcase-title">흩어진 작업을,<br />한눈에 이어서</h2>
      </div>
      <div className={styles.projects}>
        {projects.map((project) => <ProjectCard key={project.href} project={project} />)}
      </div>
    </section>
  );
}
