/* Fictional examples, with user-approved publicly distributable timetable mappings. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/lib/subject-filter.js');require('../src/lib/calendar-ui.js');const C=globalThis.BetterSMSCalendarUI;
const p={mathGroup:'Gp1',x1:'PHY',x2:'CHEM',x3:'ICT'};
test('CSD is common even when its teacher teaches an unrelated elective',()=>{
 for(const label of ['CSD','csd','ＣＳＤ','CSD - 1'])for(const teacher of ['LWY','FHM','SYT','DEMO','']){
  assert.deepEqual(S.evaluate({subject:label,teacher,content:'X2 M2 fictional'},p),{visible:true,warning:''});
  assert.deepEqual(C.quizDecision({subject:label,title:'X2 M2 fictional',category:'Quiz · X3',author:teacher},p),{visible:true,warning:''});
  const api=C.quizDecision({subject:label,title:'fictional',apiSource:true,apiTeacherCode:teacher},p);assert.equal(api.visible,true);assert.match(api.warning,/尚未核實/);
 }
 assert.equal(S.isCommonSubject('CSD2'),false);assert.equal(S.isCommonSubject('XCSDF'),false);
});
test('approved X teachers distinguish X1 and X3, and conflicts warn',()=>{
 assert.equal(S.evaluate({subject:'Physics',teacher:'LWY',content:'fictional'},p).visible,true);
 assert.equal(S.evaluate({subject:'Physics',teacher:'FHM',content:'fictional'},p).visible,false);
 const conflict=S.evaluate({subject:'Physics',teacher:'LWY',content:'X3 fictional'},p);assert.equal(conflict.visible,true);assert.match(conflict.warning,/不一致/);
 const unknown=S.evaluate({subject:'Physics',teacher:'DEMO',content:'fictional'},p);assert.equal(unknown.visible,true);assert.match(unknown.warning,/未能確認/);
 assert.equal(C.quizDecision({subject:'BAFS',title:'fictional',apiSource:true},p).visible,false);
});
test('Others remains common while singular Other M1/M2 follows Math Group',()=>{
 for(const group of ['ALL','Gp1','Gp2','Gp3','Gp4','Gp5','Gp6']){
  const profile={...p,mathGroup:group};
  assert.deepEqual(S.evaluate({subject:'Others',content:'M2 X3 fictional',teacher:'FHM'},profile),{visible:true,warning:''});
  assert.equal(S.evaluate({subject:'Other',content:'M1 fictional',teacher:'CPC'},profile).visible,['ALL','Gp1'].includes(group));
  assert.equal(S.evaluate({subject:'其他',content:'M2 fictional',teacher:'SYT'},profile).visible,['ALL','Gp2'].includes(group));
 }
});
