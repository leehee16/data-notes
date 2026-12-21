import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sevenDays, historyIndex, gravityLayout, matchingRecordIds} from '../admin/activity-tracker.js';

test('today stays in the fourth cell across month and year boundaries',()=>{
 const dates=sevenDays('2026-12-31');
 assert.deepEqual(dates,['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
 assert.equal(sevenDays('2024-03-01')[2],'2024-02-29');
});

test('one persisted day and category becomes one point; parent-only records remain',()=>{
 const row={record_date:'2026-12-21',tracker_id:'exercise',category_id:'run'};
 const rows=[row,{...row}, {...row,category_id:'strength'}, {...row,category_id:null}, {...row,record_date:'2026-12-20'}];
 const index=historyIndex(rows);
 assert.deepEqual([...index.get('2026-12-21')],['exercise:run','exercise:strength','exercise:']);
 assert.deepEqual([...index.get('2026-12-20')],['exercise:run']);
});

test('stable points keep their positions when a new check is appended',()=>{
 const prior=['exercise:run','exercise:strength','reading:novel'];
 const first=gravityLayout(prior);
 const next=gravityLayout([...prior,'exercise:walk']);
 assert.deepEqual(next.slice(0,first.length),first);
 assert.equal(first[0].ax,first[1].ax);
 assert.equal(first[0].ay,first[1].ay);
 for(const [i,p] of next.entries()){
   assert.ok(p.x>=13&&p.x<=347&&p.y>=12&&p.y<=132);
   for(const q of next.slice(0,i))assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=15);
 }
 assert.deepEqual(gravityLayout([],true),[]);
});

test('remove targets all duplicates for one date and leaves other dates and categories alone',()=>{
 const date='2026-12-21',row={record_date:date,tracker_id:'exercise',category_id:'run'};
 const rows=[{...row,id:1},{...row,id:2},{...row,id:3,record_date:'2026-12-20'},
   {...row,id:4,tracker_id:'another'},{...row,id:5,category_id:'lift'},{...row,id:6,category_id:null}];
 assert.deepEqual(matchingRecordIds(rows,date,'exercise','run'),[1,2]);
 assert.deepEqual(matchingRecordIds(rows,date,'exercise',null),[6]);
});
