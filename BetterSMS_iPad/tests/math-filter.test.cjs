/* Fictional records exercising the extension 1.19.3 Math Group rules. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const subject = require('../src/lib/subject-filter.js');
const api = require('../src/lib/api-client.js');
require('../src/lib/calendar-ui.js');
const calendar = globalThis.BetterSMSCalendarUI;
const groups = ['Gp1', 'Gp2', 'Gp3', 'Gp4', 'Gp5', 'Gp6'];
const profile = group => ({ mathGroup: group, x1: 'ALL', x2: 'ALL', x3: 'ALL' });
const record = (teacher, content = '', subjectName = 'Mathematics') => ({ subject: subjectName, teacher, content });

test('the six Math teacher codes match the approved extension mapping', () => {
  assert.deepEqual(subject.MATH, { Gp1: 'CPC', Gp2: 'SYT', Gp3: 'AWY', Gp4: 'NOK', Gp5: 'TKP', Gp6: 'HWS' });
  assert.deepEqual(subject.ELECTIVES, { x1:{PHY:'LWY',CHEM:'LCO',HIST:'TKY',CHIS:'HKC',JAP:'ATH',ECON:'TYN'}, x2:{BAFS:'TPY',BIO:'YSL',CHEM:'PTW',CHIS:'WCL',TH:'CLY',VA:'LNF'}, x3:{BIO:'NWK',ECON:'LYK',GEOG:'LHH',HIST:'ATH',ICT:'YMT',PHY:'FHM'} });
  for (const group of groups) {
    const rec = record(subject.MATH[group], 'Fictional exercise');
    assert.equal(subject.evaluate(rec, profile(group)).visible, true);
    assert.equal(subject.mathBadge(rec), group.toUpperCase());
    for (const other of groups.filter(g => g !== group))
      assert.equal(subject.evaluate(rec, profile(other)).visible, false, `${group} should not be ${other}`);
  }
});

test('group text, teacher tokens in content, uncertainty and contradictions remain conservative', () => {
  assert.equal(subject.evaluate(record('', '第六組 虛構練習', '數學'), profile('Gp6')).visible, true);
  assert.equal(subject.evaluate(record('', '*GP03: fictional'), profile('Gp3')).visible, true);
  assert.equal(subject.evaluate(record('', `${subject.MATH.Gp4}: fictional`), profile('Gp4')).visible, true);
  const unknown = subject.evaluate(record('DEMO', 'fictional'), profile('Gp6'));
  assert.equal(unknown.visible, true); assert.match(unknown.warning, /未能確認/);
  const conflict = record(subject.MATH.Gp2, 'Gp6: fictional exercise');
  for (const group of ['Gp2', 'Gp6']) {
    const d = subject.evaluate(conflict, profile(group));
    assert.equal(d.visible, true); assert.match(d.warning, /不一致/);
  }
  assert.equal(subject.mathBadge(conflict), '', 'conflicting groups must not get a misleading badge');
  assert.equal(subject.mathBadge(record('DEMO', 'fictional')), '');
  assert.equal(subject.mathBadge(record(subject.MATH.Gp6, 'Gp6', 'English')), '');
});

test('M1/M2, extended-math teacher exceptions and conflicting labels match extension rules', () => {
  const m1 = record(subject.MATH.Gp1, 'M1: fictional');
  const m2 = record(subject.MATH.Gp2, 'M2: fictional');
  for (const g of [...groups, 'ALL']) {
    assert.equal(subject.evaluate(m1, profile(g)).visible, ['Gp1', 'ALL'].includes(g), `${g} M1`);
    assert.equal(subject.evaluate(m2, profile(g)).visible, ['Gp2', 'ALL'].includes(g), `${g} M2`);
  }
  assert.equal(subject.evaluate(record(subject.MATH.Gp1, 'fictional', 'Mathematics Extended'), profile('Gp1')).visible, true);
  assert.equal(subject.evaluate(record(subject.MATH.Gp1, 'fictional', 'Mathematics Extended'), profile('Gp6')).visible, false);
  assert.match(subject.evaluate(record('DEMO', 'fictional', 'Mathematics Extended'), profile('Gp2')).warning, /未能確認/);
  const wrong = record(subject.MATH.Gp2, 'M1: fictional');
  assert.equal(subject.evaluate(wrong, profile('Gp1')).visible, false);
  assert.match(subject.evaluate(wrong, profile('Gp2')).warning, /依老師歸入 M2/);
  assert.equal(subject.mathBadge(wrong), '', 'a contradiction must never get a certain badge');
  assert.equal(subject.evaluate(record(subject.MATH.Gp2, '*M2: fictional', 'Other'), profile('Gp2')).visible, true);
  assert.equal(subject.evaluate(record(subject.MATH.Gp1, 'Gp1 fictional'), profile('Gp6')).visible, false);
});

test('fictional API teacher_code reaches homework and reminders without proving first-day completeness', () => {
  const meta = { api_version:'1', scope:'class', mode:'read', class_name:'FICTIONAL', from:'2026-09-01', to:'2026-12-31' };
  const row = (id, teacher) => ({ id, handin_date:'2026-09-01', class_name:'FICTIONAL', subject:'Mathematics', details:'fictional', teacher_code:teacher, estimated_completion_minutes:15 });
  const data = api.homework({ ...meta, homework:[row(1, subject.MATH.Gp3)], reminders:[row(2, subject.MATH.Gp4)] }, '2026-09-01');
  assert.equal(data.unverifiedFirstDay, true);
  assert.equal(data.homeworkList[0].teacher, subject.MATH.Gp3);
  assert.equal(data.reminderList[0].teacher, subject.MATH.Gp4);
  assert.equal(subject.mathBadge(data.homeworkList[0]), 'GP3');
  assert.equal(subject.evaluate(data.reminderList[0], profile('Gp4')).visible, true);
  assert.equal(subject.evaluate(data.reminderList[0], profile('Gp3')).visible, false);
});

test('API quiz Math teacher and group fields remain unverified and are not used to hide quizzes', () => {
  const fake = { subject:'Mathematics', title:'Gp6 fictional', apiSource:true,
    apiGroup:'Gp6', apiTeacherCode:subject.MATH.Gp6 };
  for (const g of groups) {
    const result = calendar.quizDecision(fake, profile(g));
    assert.equal(result.visible, true); assert.match(result.warning, /尚未核實/);
  }
});

test('fictional Others homework/reminders and quiz remain visible without false timetable warning, while legacy module rules and API cautions remain', () => {
  for (const group of [...groups,'ALL']) {
    const p={mathGroup:group,x1:'HIST',x2:'CHEM',x3:'ICT'};
    for (const content of ['', 'X1: fictional', 'M1: fictional', '*M2: fictional']) {
      for (const teacher of ['', 'CPC', 'SYT', 'DEMO']) {
        const row=record(teacher,content,'Others');
        assert.deepEqual(subject.evaluate(row,p),{visible:true,warning:''});assert.equal(subject.mathBadge(row),'');
        const quiz={subject:'Others',title:content,notes:'X1',category:'Quiz · X3',author:'DEMO'};
        assert.deepEqual(calendar.quizDecision(quiz,p),{visible:true,warning:''});
        const apiDecision=calendar.quizDecision({...quiz,apiSource:true},p);
        assert.equal(apiDecision.visible,true);assert.match(apiDecision.warning,/尚未核實/);assert.doesNotMatch(apiDecision.warning,/未列於選科表/);
      }
    }
    assert.equal(subject.evaluate(record('CPC','M1: fictional','Other'),p).visible,['ALL','Gp1'].includes(group));
    assert.equal(subject.evaluate(record('SYT','M2: fictional','其他'),p).visible,['ALL','Gp2'].includes(group));
  }
});
