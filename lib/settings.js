import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

export async function publicSettings() {
  const config=parse(await readFile(process.cwd()+'/_config.yml','utf8'));
  const url=process.env.BLOG_SUPABASE_URL;
  const key=process.env.BLOG_SUPABASE_PUBLISHABLE_KEY;
  if (url || key) {
    if (!url || !key?.startsWith('sb_publishable_') || new URL(url).protocol!=='https:') {
      throw new Error('Set both public Supabase settings.');
    }
    return {url:new URL(url).origin,publishable_key:key};
  }
  return config.blog_admin;
}
export function previewPublishing(){
  return process.env.BLOG_PREVIEW_PUBLISH==='1' && process.env.VERCEL_ENV!=='production';
}
export async function publicationSettings(){
  if(!previewPublishing()) return null;
  const settings=await publicSettings();
  const original=parse(await readFile(process.cwd()+'/_config.yml','utf8')).blog_admin;
  if(!process.env.BLOG_SUPABASE_URL || new URL(settings.url).origin===new URL(original.url).origin)
    throw new Error('Preview publishing needs a separate Supabase project.');
  return settings;
}
