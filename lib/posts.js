import fs from 'node:fs/promises';
import path from 'node:path';
import { cache } from 'react';
import { parse } from 'yaml';
import { publicSettings } from './settings';
import { prefix, prepareMath, publishedBody, publishedPost } from './published.js';
import { roadFor } from '../admin/features/editor/road-logic.js';
import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({html: false});
const localPosts = cache(async function localPosts() {
  const dir = path.join(process.cwd(), '_posts');
  const posts = [];
  for (const name of await fs.readdir(dir)) {
    const match = /^(\d{4}-\d{2}-\d{2})-(.+)\.md$/.exec(name);
    if (!match) continue;
    const source = await fs.readFile(path.join(dir, name), 'utf8');
    const parts = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
    if (!parts) throw new Error('Missing front matter in ' + name);
    const info = parse(parts[1]);
    if (info.published === false) continue;
    posts.push({slug: match[2], date: match[1], title: info.title, description: info.description || '',
      category: info.category || '', html: markdown.render(parts[2]), road: roadFor(parts[2].split(/\n\s*\n/), 0)});
  }
  return posts.sort((a,b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
});
async function publishedRows(params) {
  const settings = await publicSettings();
  const endpoint = new URL('/rest/v1/blog_publications', settings.url);
  endpoint.search = new URLSearchParams(params);
  const response = await fetch(endpoint, {
    headers: {apikey:settings.publishable_key}, cache:'no-store'
  });
  if (!response.ok) throw new Error('Could not load published posts.');
  return response.json();
}

// 글 관리에서 공개한 글. 못 읽으면 저장소에 있는 글만이라도 보인다.
async function publishedPosts() {
  const posts = [];
  try {
    for (;;) {
      const rows = await publishedRows({
        select:'draft_id,title,category,description,published_at', order:'published_at.desc,draft_id.asc', limit:'100', offset:String(posts.length)
      });
      posts.push(...rows.map(publishedPost));
      if (rows.length < 100) return posts;
    }
  } catch (error) {
    console.error(error);
    return posts;
  }
}

export const getPosts = cache(async function getPosts() {
  const [local, published] = await Promise.all([localPosts(), publishedPosts()]);
  return [...local, ...published].sort((a,b)=>b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
});
// 글 하나의 본문. 저장소에 있는 글은 {html, road}, 글 관리에서 공개한 글은 publishedBody. 그 사이에 내렸으면 null.
export async function articleBody(post) {
  if (typeof post.html === 'string') return {html:post.html, road:post.road};
  const [row] = await publishedRows({
    select:'paragraphs,comments_public,blog_writers(name),blog_publication_comments(comment_id,n,quote,before_text,after_text,content,created_at,blog_writers(name))',
    draft_id:'eq.' + post.slug.slice(prefix.length), limit:'1'
  });
  if (!row) return null;
  await prepareMath(row);
  return publishedBody(row);
}
export const topicsOf = posts => [...new Set(posts.map(p => p.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ko'));
