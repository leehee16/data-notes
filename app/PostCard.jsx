import Link from 'next/link';
import styles from './PostCard.module.css';

export function PostCard({post}) {
  const titleId = 'post-' + post.slug;
  return (
    <article className={`post ${styles.card}`}>
      <Link className={`surface ${styles.link}`} href={'/notes/' + post.slug + '/'} aria-labelledby={titleId}>
        <h2 className={styles.title} id={titleId}>{post.title}</h2>
        <p>{post.description}</p>
        <small>{post.category && post.category + ' · '}<time dateTime={post.date}>{post.date}</time></small>
      </Link>
    </article>
  );
}
