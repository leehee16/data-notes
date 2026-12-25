import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getPosts,articleBody} from '../../../lib/posts';
import {Shell} from '../../Shell';
import {articlePublicUrl} from '../../../lib/public-url';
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
  return (
    <Shell>
      {body.math && <link rel="stylesheet" href="/admin-assets/vendor/katex/katex.css" precedence="default"/>}
      <article className={body.withNotes ? 'reading reading-wide' : 'reading'}>
        <p className={styles.meta}>
          <small>{p.category && p.category + ' · '}<time dateTime={p.date}>{p.date}</time>{body.writer && ' · ' + body.writer}</small>
          <CopyArticleLink url={articlePublicUrl(p.slug)}/>
        </p>
        <h1>{p.title}</h1>
        {body.html !== undefined && <p>{p.description}</p>}
        {body.withNotes
          ? <ArticleNotes paragraphs={body.paragraphs}/>
          : body.html !== undefined
            ? <div dangerouslySetInnerHTML={{__html:body.html}}/>
            : <ArticleBlocks parts={body.paragraphs.map(part => part.html)}/>}
        {adjacent.length > 0 && (
          <nav aria-label="다른 글">
            {adjacent.map(([post, label]) => (
              <Link key={label} href={'/notes/' + post.slug + '/'}>{label} · {post.title}</Link>
            ))}
          </nav>
        )}
      </article>
    </Shell>
  );
}
