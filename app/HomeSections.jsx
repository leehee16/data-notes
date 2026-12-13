import Link from 'next/link';

export function TopicFilter({topics, selected}) {
  return <nav className="chips" aria-label="주제 선택">
    {['', ...topics].map(topic => <Link className="chip" key={topic}
      href={topic ? '/?topic=' + encodeURIComponent(topic) : '/'}
      aria-current={topic === selected ? 'true' : undefined}>{topic || '전체'}</Link>)}
  </nav>;
}

export function FeaturedBanner({post}) {
  return <Link className="feature" href={'/notes/' + post.slug + '/'}>
    <div className="feature-copy">
      <small>{post.category} <span aria-hidden="true">/</span> <time dateTime={post.date}>{post.date.replaceAll('-', '.')}</time></small>
      <h2>{post.title}</h2><p>{post.description}</p><strong>글 읽기 <span aria-hidden="true">↗</span></strong>
    </div>
    <div className="print-art" aria-hidden="true"><i/><i/><i/></div>
  </Link>;
}

export function TopicCards({topics, posts}) {
  return <section><div className="section-title"><h2>주제별 보기</h2><Link href="/notes/">전체 글 ↗</Link></div>
    <div className="topics">{topics.map(topic => {
      const entries = posts.filter(post => post.category === topic);
      return <Link className="surface topic" key={topic} href={'/notes/?topic=' + encodeURIComponent(topic)}>
        <span className="topic-mark" aria-hidden="true"/><span><b>{topic}</b><small>글 {entries.length}개</small></span>
        <span className="arrow" aria-hidden="true">↗</span>
      </Link>;
    })}</div>
  </section>;
}
