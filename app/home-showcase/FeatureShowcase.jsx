import styles from './FeatureShowcase.module.css';

export default function FeatureShowcase() {
  return (
    <div className={styles.showcase}>
      <p className={styles.caption}>아래 화면은 이해를 돕기 위한 가상의 데이터입니다.</p>
      <section className={styles.section}>
        <div className={styles.copy}>
          <span className={styles.eyebrow}>01 / 수집과 정리</span>
          <h2>흩어진 순간을<br />다시 쓸 수 있는 기록으로.</h2>
          <p>복사한 텍스트와 파일은 클립보드에, 주문과 배송은 구매 기록에 담습니다. 분류하고 검색하며 필요한 맥락을 다시 찾습니다.</p>
        </div>
        <div className={styles.collect} aria-label="클립보드와 구매 기록 예시">
          <div className={styles.card}><span className={styles.label}>클립보드 · 메모</span><strong>주말에 읽을 글</strong><span>데이터 시각화 참고 자료</span></div>
          <div className={styles.card}><span className={styles.label}>구매 · 도착</span><strong>머그컵</strong><span>주문 → 배송 → 도착</span></div>
        </div>
      </section>
      <section className={`${styles.section} ${styles.modelSection}`}>
        <div className={styles.copy}>
          <span className={styles.eyebrow}>02 / 데이터 모델링</span>
          <h2>같은 제품과<br />각각의 물건을 구분합니다.</h2>
          <p>제품의 공통 속성은 프로덕트에, 개별 물건의 소유 상태는 물건에, 결제와 배송은 구매에 남깁니다. 같은 제품을 다시 사도 각각의 이력을 살펴볼 수 있습니다.</p>
        </div>
        <div className={styles.model} aria-label="프로덕트, 물건, 구매 관계 예시">
          <div className={styles.entity}><span>프로덕트</span><strong>머그컵</strong><small>공통 속성 · 도자기</small></div>
          <div className={styles.relation} aria-hidden="true">연결</div>
          <div className={styles.entityPair}>
            <div className={styles.entity}><span>물건</span><strong>책상 위 컵</strong><small>소유 중</small></div>
            <div className={styles.entity}><span>구매</span><strong>머그컵 주문</strong><small>결제 · 배송</small></div>
          </div>
        </div>
      </section>
      <section className={styles.section}>
        <div className={styles.copy}>
          <span className={styles.eyebrow}>03 / 시간으로 보기</span>
          <h2>기록을 시간에 놓으면<br />흐름이 보입니다.</h2>
          <p>타임라인에서 주문과 배송, 생활 기록과 클립보드를 날짜별로 함께 살펴봅니다. 따로 남긴 기록의 앞뒤 맥락을 한눈에 이어 봅니다.</p>
        </div>
        <div className={styles.timeline} aria-label="타임라인 예시">
          <div className={styles.timelineHead}>타임라인 <span>5월</span></div>
          <div className={styles.event}><time>05.12</time><span><b>클립보드</b> 도자기 관리 메모</span></div>
          <div className={styles.event}><time>05.09</time><span><b>배송</b> 머그컵 도착</span></div>
          <div className={styles.event}><time>05.06</time><span><b>주문</b> 머그컵 주문</span></div>
        </div>
      </section>
    </div>
  );
}
