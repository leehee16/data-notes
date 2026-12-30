-- 작업일지 에픽 automation의 이름을 auto로 바꾼다. 든 일은 그대로다. (#277)
update work.epic set name = 'auto' where name = 'automation';
