const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parse}=require('../frab.js'),{compare}=require('../diff.js'),{schedule}=require('../demo.js');
const P=require('../paper.js');
const old=()=>parse(schedule(false)),next=()=>parse(schedule(true));
test('过长会议字段和不可见编号拒绝输入',()=>{
  for(const code of ['C16\u200B','C16\u202e','\u00ad','X'.repeat(100)]){
    assert.throws(()=>parse(schedule(true).replace('C16',code)),/code/);
  }
  assert.throws(()=>parse(schedule(true).replace('街巷共创日','春'.repeat(250))),/过长/);
});
test('核对 UTC 偏移，真实绝对时刻先后决定回拨时印制顺序',()=>{
  assert.equal(P.clockCheck(old()),'');
  assert.match(P.clockCheck({...old(),zone:'UTC'}),/偏移/);
  const b=old();
  b.zone='Europe/Berlin';
  b.talks=[{...b.talks[0],code:'B',start:'2026-10-25T02:40:00+02:00',end:'2026-10-25T02:55:00+02:00'},
    {...b.talks[0],code:'A',start:'2026-10-25T02:05:00+01:00',end:'2026-10-25T02:55:00+01:00'}];
  assert.equal(P.clockCheck(b),'');
  assert.deepEqual(compare(null,b).print.map(t=>t.code),['B','A']);
});
test('联合覆盖范围，缺少一天的一间厅也须核实',()=>{
  const b=old(),a=old();
  for(const snap of [b,a])for(const t of snap.talks.filter((_,i)=>i%2)){
    t.start=t.start.replace('09-12','09-13');t.end=t.end.replace('09-12','09-13');
  }
  a.talks.shift();
  assert.match(compare(b,a).warnings.join(' '),/部分日期/);
  a.talks.splice(1);
  assert.match(compare(b,a).warnings.join(' '),/三分之一/);
});
test('摘要换行等价，真正摘要差异可在 CSV 中区分',()=>{
  const a=schedule(false).replace('如何','甲\\r\\n如何'),b=a.replace('\\r\\n','\\n');
  assert.equal(compare(parse(a),parse(b)).changes.length,0);
  const old= parse(a),fresh=parse(b.replace('甲','新'));
  const d=compare(old,fresh);
  assert.deepEqual(d.changes[0].fields,['abstract']);
  const out=P.csv(old,fresh,d.changes,d.pull,d.print);
  assert.ok(out.includes('甲\n如何')&&out.includes('新\n如何'));
});
test('危险文本作为普通文字处理，不生成额外 DOM 标签或公式前缀',()=>{
  const a=next();a.talks[0].title='<script>word</script>';a.talks[0].abstract='=SUM(3,2)';
  const delta=compare(null,a);
  assert.match(P.card(a.name,a.talks[0]),/&lt;script&gt;/);
  assert.match(P.csv(null,a,delta.changes,[],delta.print),/"'=SUM/);
});
