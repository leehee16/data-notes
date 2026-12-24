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
