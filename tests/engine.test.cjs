const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const {makeSample} = require('../dist/sample.js');
const month = '2027-01', day = '2027-01-11';

test('fixture staffing distribution and multi-resource overlap',()=>{
  const db=makeSample();
  assert.equal(db.people.length,33);
  assert.equal(db.brands.length,25);
  const primaryCounts=db.brands.map(brand=>new Set(db.allocations.filter(a=>a.role==='Primary'&&
    db.streams.some(s=>s.id===a.stream&&s.brand===brand.id)).map(a=>a.employee)).size);
  assert.equal(primaryCounts.filter(n=>n===1).length,20);
  assert.equal(primaryCounts.filter(n=>n>1).length,5);
  assert.ok(db.streams.some(s=>Object.values(s.byDay).includes(2)));
});

test('brand calendars, per-process override and daytime demand',()=>{
  const db=makeSample();
  function count(id,date) {return E.minimum(db,db.streams.find(s=>s.id===id),date);}
  assert.equal(count('B01-CS','2027-01-03'),0);
  assert.equal(count('B06-CS','2027-01-03'),1);
  assert.equal(count('B06-CS','2027-01-26'),0);
  assert.equal(count('B21-CS','2027-01-26'),1);
  assert.equal(count('B21-NDR','2027-01-26'),0);
  assert.equal(count('B23-CS','2027-01-02'),2);
  assert.equal(E.monthDays('2028-02').length,29);
});

test('monthly generation is deterministic and all counted shifts are valid',()=>{
  const db=makeSample();
  const make=()=>E.generate(db,E.emptyPlan(),E.monthDays(month));
  const plan=make();
  assert.deepEqual(plan,make());
  const result=E.validate(db,plan,month);
  assert.equal(result.hard.length,0);
  assert.equal(result.required,1355);
  assert.equal(result.filled,1330);
  assert.equal(result.gaps.length,25);
  assert.ok(result.gaps.some(g=>g.reason.includes('Weekly off')));
});

test('approved leave invalidates old shifts and repair is restricted to the selected date',()=>{
  const db=makeSample();
  const old=E.generate(db,E.emptyPlan(),E.monthDays(month));
  db.timeOff.push({employee:'E01',date:day,kind:'Leave',slot:'',note:'Approved'});
  const stale=E.validate(db,old,month);
  assert.equal(stale.hard.filter(row=>row.date===day&&row.employee==='E01').length,2);
  assert.equal(stale.gaps.filter(row=>row.date===day&&row.stream.startsWith('B01-')).length,2);
  const next=E.generate(db,old,[day]);
  assert.deepEqual(next.rows.filter(row=>row.date!==day),old.rows.filter(row=>row.date!==day));
  assert.deepEqual(next.rows.filter(row=>row.date===day&&row.stream.startsWith('B01-')).map(row=>row.employee),['E21','E22']);
  assert.equal(E.validate(db,next,month).gaps.filter(row=>row.date===day).length,0);
});

test('fixed manual overlaps and capacity violations are flagged and do not count',()=>{
  const db=makeSample();
  db.allocations.push({stream:'B02-CS',employee:'E01',role:'Backup'},{stream:'B23-RET',employee:'E01',role:'Backup'});
  const pin = stream => ({date:day,employee:'E01',stream,source:'Manual'});
  const p={...E.emptyPlan(),rows:['B01-CS','B02-CS','B01-NDR','B23-RET'].map(pin)};
  const found=E.validate(db,p,month);
  assert.deepEqual(found.hard.map(row=>row.reason),['Overlapping shift','Daily shift limit exceeded']);
  assert.equal(found.counts.get(E.key(day,'B02-CS')),undefined);
});

test('residual matching avoids a false gap and prioritizes mandatory coverage over preference',()=>{
  const db={people:[
    {id:'A',name:'Flexible',off:[],slots:['AM'],preferredOff:[],preferredSlots:[],maxSlots:1},
    {id:'B',name:'Specialist',off:[],slots:['AM'],preferredOff:[1],preferredSlots:[],maxSlots:1}
  ],brands:[{id:'b',calendar:'always'}],streams:[
    {id:'X',brand:'b',slot:'AM',minimum:1},
    {id:'Y',brand:'b',slot:'AM',minimum:1}
  ],allocations:[
    {employee:'A',stream:'X',role:'Primary'},{employee:'B',stream:'X',role:'Primary'},
    {employee:'A',stream:'Y',role:'Primary'}
  ],holidays:[],timeOff:[]};
  const plan=E.generate(db,E.emptyPlan(),[day]);
  assert.equal(plan.rows.length,2);
  assert.equal(plan.rows.find(row=>row.stream==='X')?.employee,'B');
  assert.equal(E.validate(db,plan,month).soft[0].reason,'Preferred day off');
});

test('manual removals persist, while an invalid pin remains visible for repair',()=>{
  const db=makeSample();
  const plan=E.emptyPlan();
  plan.pins.push({date:day,stream:'B01-NDR',employee:'E01'});
  plan.exclusions.push(day+'/B01-CS/E01');
  db.timeOff.push({employee:'E01',date:day,slot:'PM',kind:'Comp-off'});
  const rebuilt=E.generate(db,plan,[day]);
  const found=E.validate(db,rebuilt,month);
  assert.equal(rebuilt.rows.some(row=>row.source==='Manual'&&row.employee==='E01'),true);
  assert.equal(rebuilt.rows.some(row=>row.employee==='E01'&&row.stream==='B01-CS'),false);
  assert.equal(found.hard.find(row=>row.employee==='E01')?.reason,'Comp-off');
});
