import fs from 'node:fs/promises';
import path from 'node:path';
import { cache } from 'react';
import { parse } from 'yaml';
import { publicationSettings } from './settings';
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
      category: info.category || '', html: markdown.render(parts[2])});
  }
  return posts.sort((a,b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
});
export async function getCuratedPost(slug) {
  return (await localPosts()).find(post => post.slug === slug) ?? null;
}

async function publishedRows(settings, params, offset = 0) {
  const endpoint = new URL('/rest/v1/blog_publications', settings.url);
  endpoint.search = new URLSearchParams({...params, offset:String(offset)});
  const response = await fetch(endpoint, {
    headers: {apikey:settings.publishable_key}, cache:'no-store'
  });
  if (!response.ok) throw new Error('Could not load published posts.');
  return response.json();
}

export const getPosts = cache(async function getPosts() {
  const local = await localPosts();
  const settings = await publicationSettings();
  if (!settings) return local;
  const posts = [...local];
  let offset = 0;
  for (;;) {
    const rows = await publishedRows(settings, {
      select:'draft_id,title,category,description,published_at', order:'published_at.desc,draft_id.asc', limit:'100'
    }, offset);
    if (!rows.length) break;
    for (const row of rows) posts.push({
      slug:'published-'+row.draft_id, title:row.title, category:row.category,
      date:row.published_at.slice(0,10), description:row.description
    });
    offset += rows.length;
  }
  return posts.sort((a,b)=>b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
});
export async function articleHtml(post) {
  if (typeof post.html === 'string') return post.html;
  const settings = await publicationSettings();
  const [row] = await publishedRows(settings, {select:'body', draft_id:'eq.'+post.slug.slice('published-'.length),limit:'1'});
  return row ? markdown.render(row.body) : '';
}
export const topicsOf = posts => [...new Set(posts.map(p => p.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'ko'));
