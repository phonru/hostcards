(function(){
  'use strict';
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const time=t=>t.slice(11,16);
  const date=t=>t.start.slice(0,10);
  const duration=t=>(Date.parse(t.end)-Date.parse(t.start))/60000;
  const cache=new WeakMap();
  function clockCheck(snapshot){
    if(!snapshot)return '';
    if(cache.has(snapshot))return cache.get(snapshot);
    let warning='';
    try{
      const clock=new Intl.DateTimeFormat('en-GB',{timeZone:snapshot.zone,
        year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
      const differs=value=>{
        const data=Object.fromEntries(clock.formatToParts(new Date(value)).map(p=>[p.type,p.value]));
        return value.slice(0,16)!==data.year+'-'+data.month+'-'+data.day+'T'+data.hour+':'+data.minute;
      };
      const mismatched=snapshot.talks.filter(t=>differs(t.start)||differs(t.end));
      if(mismatched.length)warning='有 '+mismatched.length+' 场的日期或偏移与活动时区不符，首个场次 '+mismatched[0].code+'。';
    }catch{warning='当前浏览器不能核实活动时区。';}
    cache.set(snapshot,warning);return warning;
  }
  const times=t=>time(t.start)+' – '+(t.start.slice(0,10)!==t.end.slice(0,10)?t.end.slice(0,10)+' ':'')+time(t.end);
  const offsets=t=>'UTC'+t.start.slice(19)+(t.start.slice(19)===t.end.slice(19)?'':' → UTC'+t.end.slice(19));
  const descriptors={name:'会议名',room:'会场',title:'讲题',start:'开始',end:'结束',speakers:'讲者',language:'语言',abstract:'摘要'};
  function reason(change){
    return !change.old?'新增':!change.new?'新版未列出':change.fields.map(f=>descriptors[f]).join('、')+'变化';
  }
  function card(name,t){
    const e=escape;
    return `<section class="ticket">
      <div class="inside">
        <div class="cardTop"><span>${e(name)}</span><b>${e(t.code)}</b></div>
        <div class="cardRoom"><strong>${e(t.room)}</strong><span>${date(t)}　${offsets(t)}</span></div>
        <div class="cardTime"><b>${times(t)}</b><span>${duration(t)} 分钟　·　${e(t.language||'语言未列出')}</span></div>
        <div class="talkTitle">${e(t.title)}</div>
        <div class="speakers">${e(t.speakers||'未列讲者')}</div>
        <div class="abstract">${e(t.abstract||'未提供摘要')}</div>
      </div>
    </section>`;
  }
  function fits(ticket){
    const box=ticket.firstElementChild;
    // Slight slack makes the same card usable with Edge's print rounding.
    return box.scrollHeight<=box.clientHeight+1&&box.scrollWidth<=box.clientWidth+1;
  }
  function pages(name,talks,host){
    host.innerHTML=talks.map((t,i)=>(i%2?'':'<div class="sheet">')+card(name,t)+
      (i%2||i===talks.length-1?'</div>':'')).join('');
    const cards=[...host.querySelectorAll('.ticket')];
    let overflow=cards.filter(c=>!fits(c));
    for(const c of overflow)c.classList.add('compact');
    overflow=overflow.filter(c=>!fits(c));
    for(const c of overflow)c.classList.add('small');
    overflow=overflow.filter(c=>!fits(c));
    return overflow.map(c=>talks[cards.indexOf(c)].code);
  }
  function label(t){return date(t)+' '+times(t)+'　'+t.room;}
  function csv(before,after,changes,pull,print){
    const map=new Map(changes.map(c=>[c.code,c]));
    const rows=[['操作','场次号','日期','会场','起止','UTC 偏移','讲题','讲者','原因','对应新版或旧版','日程版本','活动名','语言','摘要','完成']];
    for(const [action,items,other,snapshot] of [['撤回',pull,'new',before],[before?'补印':'印制',print,'old',after]]){
      for(const t of items){
        const c=map.get(t.code);
        rows.push([action,t.code,date(t),t.room,times(t),offsets(t),t.title,t.speakers,
          before&&c?reason(c):'整套印制',c?.[other]?label(c[other]):'',snapshot.version,snapshot.name,t.language,t.abstract,'']);
      }
    }
    const quote=v=>{
      const guard=/^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋＠－]/u.test(v)||/^['\t\r\n]/.test(v);
      return '"'+(guard?"'":"")+String(v).replaceAll('"','""')+'"';
    };
    return '\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
  }
  const api={escape,descriptors,date,duration,times,offsets,label,card,pages,csv,reason,clockCheck};
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.HostPaper=api;
})();
