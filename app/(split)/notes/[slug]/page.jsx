import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getPosts,articleBody} from '../../../../lib/posts';
import Pane from '../../Pane';
import WriterName from '../../../WriterName';
import {articlePublicUrl} from '../../../../lib/public-url';
import ArticleNotes from './ArticleNotes';
import ArticleBlocks from './ArticleBlocks';
import CopyArticleLink from './CopyArticleLink';
import styles from './CopyArticleLink.module.css';
export const dynamic='force-dynamic';
export async function generateMetadata({params}) {
  const {slug}=await params, post=(await getPosts()).find(p=>p.slug===slug);
  if (!post) notFound();
  return {title:post.title,description:post.description,openGraph:{type:'article',title:post.title,description:post.description}};
}
export default async function Article({params}){
  const {slug}=await params, posts=await getPosts(), index=posts.findIndex(p=>p.slug===slug);
  if(index<0)notFound();
  const p=posts[index], body=await articleBody(p);
  if(!body)notFound();
  const adjacent = [[posts[index+1], '이전 글'], [posts[index-1], '다음 글']]
    .filter(([post]) => post);
  // 코멘트가 옆에 있는 글은 왼쪽에 길이 설 자리를 비운다. 제목 없는 길은 좁아서 비우지 않아도 된다.
  const shape = ['reading', body.withNotes && 'reading-wide', body.withNotes && body.road.kind === 'names' && 'reading-road'].filter(Boolean).join(' ');
  return (
    <Pane>
      <Link className="pane-back" href="/">← 목록</Link>
      {body.math && <link rel="stylesheet" href="/admin-assets/vendor/katex/katex.css" precedence="default"/>}
      <article className={shape} data-road={body.road?.kind || undefined}>
        {p.cover && <div className="cover-band" aria-hidden="true"><img src={p.cover} alt=""/></div>}
        <p className={styles.meta}>
          <small>{p.category && p.category + ' · '}<time dateTime={p.time ? new Date(p.at).toISOString() : p.date}>{p.date}{p.time && ' ' + p.time}</time>{body.writer && <> · <span className={styles.writer}><WriterName name={body.writer} badge={body.badge}/></span></>}</small>
          <CopyArticleLink url={articlePublicUrl(p.slug)}/>
        </p>
        <h1>{p.title}</h1>
        {body.html !== undefined && <p>{p.description}</p>}
        {body.withNotes
          ? <ArticleNotes paragraphs={body.paragraphs} road={body.road}/>
          : <ArticleBlocks html={body.html} parts={body.paragraphs?.map(part => part.html)} road={body.road}/>}
        {adjacent.length > 0 && (
          <nav aria-label="다른 글">
            {adjacent.map(([post, label]) => (
              <Link key={label} href={'/notes/' + post.slug + '/'}>{label} · {post.title}</Link>
            ))}
          </nav>
        )}
      </article>
    </Pane>
  );
}
