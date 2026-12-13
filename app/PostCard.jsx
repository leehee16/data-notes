import Link from 'next/link';

export function PostCard({post}) {
  return <article className="surface post"><Link href={'/notes/'+post.slug+'/'}>{post.title}</Link>
    <p>{post.description}</p><small>{post.category} · <time dateTime={post.date}>{post.date}</time></small></article>;
}
