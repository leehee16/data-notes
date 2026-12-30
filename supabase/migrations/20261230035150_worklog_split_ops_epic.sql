-- 작업일지의 ops 에픽을 setup(설치·연결), automation(예약·자동 실행), check(점검·검증)로 나눈다. (#270)
-- 테스크가 한 일을 보고 번호로 나눴다. ops였던 것 = 아래 세 목록을 합친 것(되돌릴 때 쓴다).
set local lock_timeout = '5s';

insert into work.epic (name) values ('setup'), ('automation'), ('check') on conflict do nothing;
update work.epic e set position = o.n
  from (values ('research', 1), ('build', 2), ('setup', 3), ('automation', 4), ('check', 5),
               ('schedule', 6), ('errand', 7), ('writing', 8), ('study', 9)) as o(name, n)
 where e.name = o.name;

update work.task t set epic_id = e.id
  from work.epic ops, work.epic e
 where ops.name = 'ops' and t.epic_id = ops.id
   and e.name = case
     when t.number = any('{9,10,11,12,13,16,17,18,19,49,51,85,125,160,177,181,207,211,214,215,253,260,276}'::integer[]) then 'setup'
     when t.number = any('{20,26,38,52,71,74,97,101,102,104,139,159,189,195,198,202,224,225,228,270,279}'::integer[]) then 'automation'
     when t.number = any('{15,29,43,64,78,89,90,110,118,123,143,144,155,157,161,164,168,172,182,183,194,254,258,261,268,273,274,281,282}'::integer[]) then 'check'
   end;

-- 목록에 없는 일이 ops에 남아 있으면 지우지 않는다
delete from work.epic ops where ops.name = 'ops' and not exists (select 1 from work.task t where t.epic_id = ops.id);
