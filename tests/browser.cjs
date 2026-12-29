'use strict';
const {browserTest}=require('../tools/browser.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {schedule}=require('../demo.js');
const tmp=path.resolve(__dirname,'../.studio/hostcards-qa');
fs.mkdirSync(tmp,{recursive:true});
const file=s=>path.join(tmp,s);
browserTest(process.argv[2]||path.resolve(__dirname,'../index.html'),async page=>{
  const q=s=>page.locator(s),click=s=>q(s).click(),text=s=>q(s).innerText();
  const shot=name=>page.screenshot({path:file(name+'.png'),fullPage:true});
  const counts=()=>q('.total b').allTextContents();
  async function pdf(stem){
    const name=file(stem+'.pdf');
    await page.pdf({path:name,preferCSSPageSize:true,printBackground:true});
    const info=execFileSync('pdfinfo',[name],{encoding:'utf8'});
    assert.match(info,/Page size:.*A4/);
    const total=+info.match(/Pages:\s*(\d+)/)[1];
    const source=execFileSync('pdftotext',['-layout','-enc','UTF-8',name,'-'],{encoding:'utf8'});
    const pages=source.split('\f').filter(v=>v.trim()).map(s=>s.replace(/\s/g,''));
    assert.equal(pages.length,total);return pages;
  }
  const importOne=async(id,data)=>{
    await q('#'+id).setInputFiles({name:'schedule.json',mimeType:'application/json',
      buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
    await page.waitForFunction(k=>{const t=document.getElementById(k+'Info').textContent;return t&&t!=='读取中…';},id);
  };
  const fresh=()=>JSON.parse(schedule(true));
  const rooms=v=>v.schedule.conference.days[0].rooms;
  const intro=await counts();
  assert.deepEqual(intro,['4','1','3','3']);
  await shot('desktop');
  const sample=await pdf('sample');
  assert.equal(sample.length,2);
  const all=sample.join('');
  for(const code of ['C16','B07','E25'])assert.equal(all.split(code).length,2);
  assert.doesNotMatch(all,/A14|D21|撤回|换场签/);
  assert.match(all,/乔菁（读作jīng）/);
  for(const w of [390,320,805,960,1440]){
    await page.setViewportSize({width:w,height:885});
    const fail=await page.evaluate(()=>['html','.workspace','.actions','.filter'].filter(s=>{
      const el=document.querySelector(s);return el.scrollWidth>el.clientWidth+2;
    }));
    assert.deepEqual(fail,[],'overflow '+w+' '+fail);
    if(w===390)await shot('mobile');
  }
  await q('#room').selectOption('南窗厅');
  assert.equal(await q('#pull .item').count(),2);assert.equal(await q('#give .item').count(),1);
  assert.match(await text('#pull'),/B07/);assert.doesNotMatch(await text('#give'),/B07/);
  const [download]=await Promise.all([page.waitForEvent('download'),click('#csv')]);
  await download.saveAs(file('dispatch.csv'));
  const exported=fs.readFileSync(file('dispatch.csv'),'utf8');
  assert.match(exported,/"撤回","B07"/);assert.doesNotMatch(exported,/"补印","B07"/);
  assert.match(exported,/"补印","E25"/);
  await q('#room').selectOption('北庭厅');
  assert.equal(await q('#pull .item').count(),1);assert.equal(await q('#give .item').count(),2);
  await q('#give .item').first().click();assert.match(await text('#body'),/南窗厅/);assert.match(await text('#body'),/北庭厅/);
  await page.keyboard.press('Escape');
  await click('#import');await importOne('base',schedule(false));await importOne('head',fresh());
  assert.ok(await q('#accept').isDisabled());await click('#confirm');assert.ok(await q('#accept').isEnabled());
  const oneHall=fresh();delete rooms(oneHall)['南窗厅'];
  await importOne('head',oneHall);
  assert.ok(await q('#accept').isDisabled());assert.match(await text('#risks'),/整厅/);
  await click('#confirm');assert.ok(await q('#accept').isDisabled());await click('#ack');
  assert.ok(await q('#accept').isEnabled());
  const mismatch=fresh();mismatch.schedule.url='https://example.org/different/';
  await importOne('head',mismatch);assert.match(await text('#error'),/不同/);
  const dup=fresh();rooms(dup)['北庭厅'][0].code='E25';
  await importOne('head',dup);assert.match(await text('#headInfo'),/重复/);assert.ok(await q('#accept').isDisabled());
  const noCommon=fresh();
  for(const list of Object.values(rooms(noCommon)))for(const t of list)t.code+='x';
  await importOne('head',noCommon);assert.match(await text('#error'),/共同/);
  await importOne('head',schedule(false));await click('#confirm');await click('#accept');
  assert.deepEqual(await counts(),['4','4','0','0']);assert.ok(await q('#print').isDisabled());
  async function full(v){
    await click('#import');await q('[name="mode"][value="full"]').check();await importOne('head',v);await click('#accept');
  }
  const night=fresh();const late=rooms(night)['南窗厅'][0];
  late.date='2026-09-12T23:40:00+08:00';late.end='2026-09-13T00:20:00+08:00';
  late.title='<a href="https://invalid.test">自写稿</a>';late.abstract='=SUM(1,2)';
  await full(night);
  assert.deepEqual(await counts(),['4','0','0','4']);assert.equal(await q('#give a').count(),0);
  const report=await pdf('whole');
  assert.equal(report.length,2);assert.match(report.join(''),/23:40–2026-09-1300:20/);
  const oversized=fresh();rooms(oversized)['南窗厅'][0].abstract='不可静默裁掉的讲稿'.repeat(250);
  await full(oversized);assert.ok(await q('#print').isDisabled());assert.match(await text('#foot'),/E25/);
  assert.equal(await q('#plates .ticket').count(),0);
  await q('#give .item').filter({hasText:'E25'}).click();assert.ok(await q('#one').isDisabled());await click('#cancel');
  const mismatchZone=fresh();mismatchZone.schedule.conference.time_zone_name='UTC';
  await click('#import');await q('[name="mode"][value="full"]').check();await importOne('head',mismatchZone);
  assert.ok(await q('#accept').isDisabled());assert.match(await text('#risks'),/偏移/);
  await click('#checkedTime');await click('#accept');assert.match(await text('#warning'),/偏移/);
  await page.evaluate(()=>{window.prior=HostPaper.pages;HostPaper.pages=()=>{throw RangeError('qa');};});
  await full(fresh());assert.ok(await q('#print').isDisabled());assert.equal(await q('#plates .ticket').count(),0);
  await page.evaluate(()=>{HostPaper.pages=window.prior;});
  await click('#demo');await click('#print');assert.ok(await q('#doPrint').isVisible());
  await page.keyboard.press('Escape');
  console.log('Host card issue, withdrawal, CSV, filters, gating, oversize card and two real A4 layouts verified.');
}).catch(err=>{console.error(err.message.slice(0,750),err.stack.split('\n').slice(-4).join('\n'));process.exitCode=1;});
