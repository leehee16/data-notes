// 표 사이의 연결이 늘어도 화면의 요청이 계속 통하는지 확인한다.
// PostgREST는 두 표를 잇는 길이 둘 이상이면 어느 것인지 몰라 300을 돌려주고, 화면에는 아무것도 안 나온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const inside = (text, from) => { // from 자리의 여는 괄호부터 짝이 되는 닫는 괄호까지
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && !--depth) return text.slice(from + 1, i);
  }
  throw new Error('닫는 괄호가 없어요: ' + text.slice(from, from + 60));
};
const split = text => { // 괄호 밖의 쉼표로 나눈다
  const parts = [''];
  let depth = 0;
  for (const c of text) {
    depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    if (c === ',' && !depth) parts.push(''); else parts[parts.length - 1] += c;
  }
  return parts.map(part => part.trim()).filter(Boolean);
};

// 마이그레이션에 적힌 외래 키와 기본 키
function readLinks(sql) {
  const links = [], keys = new Map();
  const add = (table, column, line) => {
    const to = /\breferences\s+(?:(?:public|blog)\.)?(\w+)\s*(?:\(|\s|$|,)/i.exec(line);
    if (to && !/\breferences\s+auth\./i.test(line)) links.push({table, column, to:to[1], name:`${table}_${column}_fkey`});
    if (/\bprimary key\b/i.test(line)) keys.set(table, [column]);
  };
  const plain = sql.replace(/--.*$/gm, '');
  for (const made of plain.matchAll(/create table (?:if not exists )?(?:(?:public|blog)\.)?(\w+)\s*(?=\()/gi)) {
    for (const line of split(inside(plain, made.index + made[0].length))) {
      const whole = /^primary key\s*\(([^)]*)\)/i.exec(line);
      if (whole) keys.set(made[1], whole[1].split(',').map(name => name.trim()));
      else add(made[1], line.split(/\s/)[0], line);
    }
  }
  for (const changed of plain.matchAll(/alter table (?:(?:public|blog)\.)?(\w+)\s([^;]*)/gi))
    for (const line of split(changed[2])) {
      const column = /^add column (?:if not exists )?(\w+)/i.exec(line);
      if (column) add(changed[1], column[1], line);
      // 외래 키를 다른 표로 다시 건 것은 옛 길을 대신한다
      const again = /^add constraint (\w+) foreign key \((\w+)\)/i.exec(line);
      if (again) {
        const old = links.findIndex(link => link.name === again[1]);
        if (old >= 0) links.splice(old, 1);
        add(changed[1], again[2], line);
      }
    }
  // blog 스키마로 옮기며 바뀐 이름. 외래 키 이름은 그대로다
  const now = new Map([...[...plain.matchAll(/alter (?:table|view) blog\.(\w+) rename to (\w+)/gi)].map(([, old, name]) => [old, name]),
    ...[...plain.matchAll(/create view blog\.(\w+) [^;]*? from public\.(\w+)/gi)].map(([, name, old]) => [old, name])]);
  // 표의 이름이 바뀌어도 뷰는 그 표를 가리킨다(blog_writers → account, 화면은 blog.writers)
  for (const [, old, name] of plain.matchAll(/alter table public\.(\w+) rename to (\w+)/gi)) if (now.has(old)) now.set(name, now.get(old));
  const named = table => now.get(table) ?? table;
  return {links:links.map(link => ({...link, table:named(link.table), to:named(link.to)})), keys:new Map([...keys].map(([table, key]) => [named(table), key]))};
}
// from에서 to로 가는 길: 바로 잇는 외래 키, 그리고 기본 키 안에 두 표의 외래 키가 다 든 연결 표
function ways({links, keys}, from, to) {
  const direct = links.filter(link => link.table === from && link.to === to || link.table === to && link.to === from).map(link => link.name);
  const through = [];
  for (const [table, key] of keys) {
    const mine = links.filter(link => link.table === table && key.includes(link.column));
    for (const a of mine.filter(link => link.to === from)) for (const b of mine.filter(link => link.to === to)) if (a !== b) through.push(table);
  }
  return [...direct, ...through];
}
function check(schema, table, select, where) {
  const wrong = [];
  for (const part of split(select)) {
    const open = part.indexOf('(');
    if (open < 0) continue;
    const [to, ...hints] = part.slice(0, open).split(':').at(-1).split('!');
    const hint = hints.find(name => name !== 'inner' && name !== 'left');
    const found = ways(schema, table, to).filter(name => !hint || name === hint);
    if (found.length !== 1) wrong.push(`${where}: ${table} → ${to} 길 ${found.length}개 ${found.join(', ')}`);
    wrong.push(...check(schema, to, inside(part, open), where));
  }
  return wrong;
}

const folder = 'admin/features/editor/';
// 파일 안의 상수(const columns = '…')와 from('표') … select(…)를 짝지어 읽는다
function requests(path) {
  const code = read(path), values = {}, found = [];
  const value = text => new Function(...Object.keys(values), 'return ' + text)(...Object.values(values));
  for (const [, name, text] of code.matchAll(/^const (columns|fields) = ((?:'[^']*'(?:\s*\+\s*)?)+);/gm)) values[name] = value(text);
  // 구매, 작업일지 스키마의 요청은 여기서 읽는 표(public, blog)가 아니다
  const starts = [...code.matchAll(/(?<!schema\('purchase'\)|schema\('work'\)|work\(\))\.from\('(\w+)'\)/g)];
  starts.forEach((start, i) => {
    const part = code.slice(start.index, starts[i + 1]?.index), select = /\.select\((columns|'[^']*'|`[^`]*`)/.exec(part);
    if (select) found.push({table:start[1], select:value(select[1]), where:path});
  });
  return found;
}

const migrations = readdirSync(new URL('_supabase/migrations/', root)).sort().map(name => read('_supabase/migrations/' + name)).join('\n');
const schema = readLinks(migrations);

test('글 관리의 요청마다 표를 잇는 길이 하나씩이다', () => {
  const all = [folder, 'admin/shared/post/', 'admin/shared/taxonomy/']
    .flatMap(dir => readdirSync(new URL(dir, root)).filter(name => name.endsWith('.js')).flatMap(name => requests(dir + name)));
  for (const table of ['drafts', 'draft_paragraphs', 'comments', 'post_groups', 'categories', 'tags'])
    assert.ok(all.some(one => one.table === table && one.select.includes('(')), table + ' 요청을 읽지 못했어요');
  assert.deepEqual(all.flatMap(({table, select, where}) => check(schema, table, select, where)), []);
});

test('공개한 글의 요청도 표를 잇는 길이 하나씩이다', () => {
  const all = [...read('lib/posts.js').matchAll(/select:'([^']*writers\([^']*)'/g)].map(([, select]) => select);
  assert.equal(all.length, 2);
  for (const select of all) assert.deepEqual(check(schema, 'publications', select, 'lib/posts.js'), []);
});

test('연결 표가 생기면 이름을 안 적은 요청을 잡아낸다', () => {
  const found = check(schema, 'drafts', 'id,writers(name)', '예');
  assert.equal(found.length, 1);
  assert.match(found[0], /blog_drafts_writer_fkey, post_group_decisions/);
  assert.ok(schema.links.some(link => link.table === 'post_group_categories' && link.to === 'post_groups'), 'blog 스키마에 바로 만든 표도 읽는다');
});
