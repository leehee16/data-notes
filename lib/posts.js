import fs from 'node:fs/promises';
import path from 'node:path';
import { cache } from 'react';
import { parse } from 'yaml';
import { publicSettings } from './settings';
import { prefix, prepareFlow, prepareMath, publishedBody, publishedPost } from './published.js';
import { collectPublishedNames, mergePostNames } from './post-names.js';
import { summaryOf } from '../admin/shared/post/post-summary.js';
import { roadFor } from '../admin/shared/post/road-logic.js';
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
    posts.push({slug: match[2], date: match[1], at: Date.parse(match[1] + 'T00:00:00+09:00'), title: info.title, description: info.description || '',
      category: info.category || '', cover: info.cover || '', coverType: info.cover ? 'image/svg+xml' : '', html: markdown.render(parts[2]), road: roadFor(parts[2].split(/\n\s*\n/), 0)});
  }
  return posts;
});
// signal은 이름 조회처럼 보조 정보일 때만 넘긴다. 공개 글 목록·본문은 늦어도 끝까지 기다려, 있는 글이 404가 되지 않게 한다.
async function publishedRows(params, from = 'publications', signal) {
  const settings = await publicSettings();
  const endpoint = new URL('/rest/v1/' + from, settings.url);
  endpoint.search = new URLSearchParams(params);
  const response = await fetch(endpoint, {
    headers: {apikey:settings.publishable_key, 'Accept-Profile':'blog'}, cache:'no-store',
    ...(signal && {signal})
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
        select:'draft_id,title,categories(name),description,published_at,cover_image_id,writers(name,badge),cover:images!blog_publications_cover_image_id_fkey(file_type)', order:'published_at.desc,draft_id.asc', limit:'100', offset:String(posts.length)
      });
      posts.push(...rows.map(publishedPost));
      if (rows.length < 100) return posts;
    }
  } catch (error) {
    console.error(error);
    return posts;
  }
}

// 이름만 필요한 화면(홈 관리 글 목록, 통계 글 이름)용. 본문을 그리지 않고 제목만 읽는다.
export async function getPostNames() {
  const dir = path.join(process.cwd(), '_posts');
  const local = [];
  for (const name of await fs.readdir(dir)) {
    const match = /^(\d{4}-\d{2}-\d{2})-(.+)\.md$/.exec(name);
    if (!match) continue;
    const parts = /^---\r?\n([\s\S]*?)\r?\n---/.exec(await fs.readFile(path.join(dir, name), 'utf8'));
    if (!parts) throw new Error('Missing front matter in ' + name);
    const info = parse(parts[1]);
    if (info.published === false) continue;
    local.push({slug:match[2], title:info.title, at:Date.parse(match[1] + 'T00:00:00+09:00')});
  }
  // 페이지마다가 아니라 전체 조회에 공통 제한 시간을 건다. 중간에 끊기면 complete:false로 알린다.
  const signal = AbortSignal.timeout(5000);
  const {published, complete} = await collectPublishedNames(async offset => {
    const rows = await publishedRows({
      select:'draft_id,title,published_at', order:'published_at.desc,draft_id.asc', limit:'100', offset:String(offset)
    }, 'publications', signal);
    return rows.map(row => ({slug:prefix + row.draft_id, title:row.title, at:Date.parse(row.published_at)}));
  });
  return {posts:mergePostNames(local, published), complete};
}

// 최신순. 같은 날 공개한 글은 나중에 공개한 것이 먼저다.
export const getPosts = cache(async function getPosts() {
  const [local, published] = await Promise.all([localPosts(), publishedPosts()]);
  return [...local, ...published].sort((a,b)=>b.at - a.at || a.slug.localeCompare(b.slug));
});
// 홈에 보일 글묶음: [{id, name, slugs}]. slugs는 묶음에 정한 차례대로다. 못 읽으면 묶음 없이 그린다.
export async function publicGroups() {
  try {
    return (await publishedRows({select:'id,name,posts'}, 'rpc/public_groups')).map(({posts, ...group}) => ({...group, slugs:posts.map(id => prefix + id)}));
  } catch (error) {
    console.error(error);
    return [];
  }
}
// 카드에 보일 짧은 요약을 붙인다. 돌려주는 함수에 글을 넣으면 {…글, summary}가 나온다. 못 읽은 글은 요약 없이 보인다.
export async function withSummaries(posts) {
  const summaries = new Map(posts.filter(post => post.html !== undefined).map(post => [post.slug, post.description]));
  const published = posts.filter(post => post.html === undefined).map(post => post.slug.slice(prefix.length));
  try {
    if (published.length) for (const row of await publishedRows({select:'draft_id,paragraphs', draft_id:`in.(${published.join(',')})`})) summaries.set(prefix + row.draft_id, summaryOf(row.paragraphs));
  } catch (error) {
    console.error(error);
  }
  return post => ({...post, summary:summaries.get(post.slug) ?? ''});
}

// 글 하나의 본문. 저장소에 있는 글은 {html, road}, 글 관리에서 공개한 글은 publishedBody. 그 사이에 내렸으면 null.
export async function articleBody(post) {
  if (typeof post.html === 'string') return {html:post.html, road:post.road};
  const [row] = await publishedRows({
    select:'paragraphs,comments_public,writers(name,badge),publication_images(images(id,file_path,width,height)),publication_query_results(n,columns,rows),publication_comments(comment_id,n,quote,before_text,after_text,content,created_at,reply_to,writer,writers(name,badge))',
    draft_id:'eq.' + post.slug.slice(prefix.length), limit:'1'
  });
  if (!row) return null;
  await prepareMath(row);
  await prepareFlow(row);
  return publishedBody(row);
}
export const topicsOf = posts => [...new Set(posts.map(p => p.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ko'));
