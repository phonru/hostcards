(()=>{
  'use strict';
  const $=id=>document.getElementById(id),P=HostPaper,e=P.escape;
  let old,current,delta,changes,example=false,visible,bad,revision=0;
  const close=()=>$('dialog').close();
  $('close').onclick=close;
  function dialog(title,body,buttons=''){
    revision++;
    $('dt').textContent=title;
    $('body').innerHTML=body;$('body').scrollTop=0;
    $('buttons').innerHTML=buttons;$('buttons').hidden=!buttons;$('error').textContent='';
    if(!$('dialog').open)$('dialog').showModal();
  }
  function options(id,text,values){
    const unique=[...new Set(values)].sort();
    $(id).replaceChildren(new Option(text,''),...unique.map(v=>new Option(v,v)));
  }
  function totals(){
    const n=delta.print.length;
    const values=[
      [old?'旧版场次':'本次场次',old?old.talks.length:current.talks.length,old?'对应已发放的纸卡':'按完整日程印制'],
      ['无需换卡',delta.unchanged,old?'这些卡原样保留':'本次为整套印制'],
      ['撤回旧卡',delta.pull.length,'按原日期和会场撤回'],
      [old?'补印新卡':'印制新卡',n,'按新版日期和会场发放']
    ];
    $('totals').innerHTML=values.map(([label,value,hint],i)=>`<div class="total ${i===3?'ready':''}"><div class="bar">${label}<b>${value}</b></div><small>${hint}</small></div>`).join('');
  }
  function use(previous,after,demo=false){
    const plan=HostDiff.compare(previous,after);
    delta=plan;old=previous;current=after;example=demo;
    changes=new Map(delta.changes.map(c=>[c.code,c]));
    const all=[...(old?.talks||[]),...current.talks];
    $('subtitle').textContent=(example?'模拟日程　·　':'本地文件　·　')+(old?'版本 '+old.version+'　→　'+current.version:'整套印制　·　版本 '+current.version);
    $('title').textContent=current.name;
    $('zone').textContent=current.zone+'　·　新版共 '+current.talks.length+' 场　·　'+new Set(current.talks.map(t=>t.room)).size+' 个会场';
    options('day','全部日期',all.map(P.date));options('room','全部会场',all.map(t=>t.room));
    const notices=[...delta.warnings,P.clockCheck(old),P.clockCheck(current)].filter(Boolean);
    $('warning').hidden=!notices.length;
    $('warning').textContent=notices.length?'已人工核对。'+notices.join(' '):'';
    $('newTitle').textContent=old?'补印新卡':'印制新卡';
    totals();refresh();close();
  }
  function rows(list,items,removal){
    if(!items.length){
      $(list).innerHTML=`<div class="empty">${!old&&removal?'整套印制没有撤卡任务。':removal?'此范围没有需要撤回的旧卡。':'此范围没有需要印制的新卡。'}</div>`;return;
    }
    $(list).innerHTML=items.map((t,i)=>{
      const c=changes.get(t.code),label=old?P.reason(c):'整套印制';
      return `<button class="item" data-task="${list}" data-row="${i}">
        <span class="stamp"><small>${P.date(t)}</small><strong>${t.start.slice(11,16)}</strong><span>${e(t.room)}</span></span>
        <span class="copy"><span class="tags"><b>${e(t.code)}</b><i class="${removal?'pull':'fresh'}">${e(label)}</i></span>
        <strong>${e(t.title)}</strong><span>${e(t.speakers||'未列讲者')}</span></span>
        <span class="arrow">›</span></button>`;
    }).join('');
  }
  function prepare(items){
    $('plates').replaceChildren();
    if(!items.length)return [];
    try{
      const blocked=P.pages(current.name,items,$('plates'));
      if(blocked.length||$('plates').querySelectorAll('.ticket').length!==items.length){
        $('plates').replaceChildren();
        return blocked.length?blocked:items.map(t=>t.code);
      }
      return [];
    }catch{
      $('plates').replaceChildren();
      return items.map(t=>t.code);
    }
  }
  function refresh(){
    $('plates').replaceChildren();$('print').disabled=$('csv').disabled=true;
    const day=$('day').value,room=$('room').value;
    const keep=t=>(!day||day===P.date(t))&&(!room||room===t.room);
    visible={pull:delta.pull.filter(keep),give:delta.print.filter(keep)};
    const p=visible.pull,g=visible.give;
    $('coverage').textContent='当前范围　撤 '+p.length+' 张，印 '+g.length+' 张。点击场次核对内容。';
    $('pullN').textContent=p.length;$('printN').textContent=g.length;
    rows('pull',p,true);rows('give',g,false);
    bad=prepare(g);
    $('print').disabled=!g.length||bad.length>0;
    $('print').textContent='打印 '+g.length+' 张新卡';
    $('csv').disabled=!p.length&&!g.length;
    $('foot').textContent=bad.length?'以下场次文字过长或排版失败，已阻止批量打印。请调整原稿或单独处理，点击其余场次可以分开打印。场次号 '+bad.join('、'):
      '撤回与印制按各自的日期和厅筛选。'+(g.length?'本批共 '+Math.ceil(g.length/2)+' 页 A4，单面纵向，每页最多两张横卡。':'当前没有印制任务。');
    $('foot').className=bad.length?'alert':'';
    if(bad.length)$('plates').replaceChildren();
  }
  $('day').onchange=$('room').onchange=refresh;
  $('all').onclick=()=>{$('day').value=$('room').value='';refresh();};
  function download(name,content){
    const blob=new Blob([content],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.download=name;a.href=url;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  $('csv').onclick=()=>download('换场签-交接清单.csv',P.csv(old,current,delta.changes,visible.pull,visible.give));
  $('print').onclick=()=>{
    if(!visible.give.length||bad.length)return;
    dialog('印制当前范围',`<p>将印制 <b>${visible.give.length}</b> 张，按新版日期、会场和时刻排列。需要撤回的旧卡请按交接清单到原场地收回。</p>
      <p>请选择 A4 纵向、实际大小、单面，使用默认页面设置并关闭额外页眉页脚。两张卡之间印裁线。请先预览，长文和设备边距可能影响纸面。</p>`,
      '<button id="cancel">取消</button><button id="doPrint" class="primary">继续打印或保存 PDF</button>');
    $('doPrint').onclick=()=>{
      if(prepare(visible.give).length){$('error').textContent='排版复检失败，请核对范围和卡面。';$('print').disabled=true;return;}
      close();window.print();
    };$('cancel').onclick=close;
  };
  function detail(talk,prior){
    const c=changes.get(talk.code);
    const text=(t,s,side)=>`<div class="notes"><h3>${side}　·　${e(s.name)}</h3><p>${e(P.label(t))}　${P.offsets(t)}　${P.duration(t)} 分钟</p>
        <strong>${e(t.title)}</strong><p>${e(t.speakers||'未列讲者')}　·　${e(t.language||'语言未列出')}</p>
        <div class="desc">${e(t.abstract||'未提供摘要')}</div></div>`;
    const overflow=bad.includes(talk.code);
    dialog(talk.code+'　·　'+(old?P.reason(c):'整套印制'),(c.old?text(c.old,old,'撤回旧卡'):'')+
      (c.new?text(c.new,current,old?'补印新卡':'印制新卡'):'')+
      (prior?'<p>此处核对撤回任务。单张打印请从新版场地的印制列进入。</p>':''),
      '<button id="cancel">关闭</button>'+(!prior?'<button id="one" class="primary">只打印这张</button>':''));
    $('cancel').onclick=close;
    if(!prior){
      if(overflow){$('one').disabled=true;$('error').textContent='文字过长，无法在一张卡内印全。请先调整日程文案。';}
      $('one').onclick=()=>{
        if(prepare([talk]).length){$('plates').replaceChildren();$('error').textContent='排版超出纸面。';return;}
        close();window.print();
      };
    }
  }
  window.addEventListener('afterprint',()=>{
    if(visible&&!bad.length)prepare(visible.give);
    else $('plates').replaceChildren();
  });
  for(const name of ['pull','give'])$(name).onclick=ev=>{
    const item=ev.target.closest('.item');if(item)detail(visible[name][Number(item.dataset.row)],name==='pull');
  };
  function demo(){use(HostFrab.parse(HostDemo.schedule(false)),HostFrab.parse(HostDemo.schedule(true)),true);}
  $('demo').onclick=demo;
  $('import').onclick=()=>{
    dialog('载入 pretalx 日程',`<p>使用活动完整的 Frab schedule.json。只处理带唯一投稿号的公开演讲，不包括休息、未排期和内部安排。</p>
      <div class="mode"><label><input type="radio" name="mode" value="compare" checked>改版撤补</label>
      <label><input type="radio" name="mode" value="full">整套印制</label></div>
      <fieldset id="baseBox"><legend>旧版 · 现场纸卡对应的原件</legend><input aria-label="旧版日程" type="file" id="base" accept=".json">
        <div id="baseInfo" class="fileInfo"></div></fieldset>
      <fieldset><legend>新版 · 要执行的完整日程</legend><input aria-label="新版日程" type="file" id="head" accept=".json"><div id="headInfo" class="fileInfo"></div></fieldset>
      <div id="risks"></div>
      <label class="check" id="basis"><input type="checkbox" id="confirm">
        <span>我已核对两份清单是同一活动、同一语言的完整版本。旧版与已发全部纸卡一致，投稿号跨版不变且每稿只出场一次。</span></label>
      <label class="check" id="recheck" hidden><input type="checkbox" id="ack"><span>我已另行确认缺失的日期、会场或场次并非漏导，可以按此范围撤回。</span></label>
      <label class="check" id="clock" hidden><input type="checkbox" id="checkedTime"><span>我已向会务方核实，按文件所写时刻及 UTC 偏移印制，无需换算到活动时区。</span></label>`,
      '<button id="cancel">取消</button><button id="accept" class="primary" disabled>生成交接清单</button>');
    const seq=revision,cache={base:null,head:null};
    const full=()=>document.querySelector('input[name="mode"]:checked').value==='full';
    function check(reset){
      if(reset){$('confirm').checked=$('ack').checked=$('checkedTime').checked=false;}
      const complete=full();$('baseBox').hidden=$('basis').hidden=complete;
      $('accept').disabled=true;$('risks').textContent='';$('error').textContent='';$('recheck').hidden=$('clock').hidden=true;
      if(!cache.head||(!complete&&!cache.base))return;
      const a=complete?null:cache.base,b=cache.head;
      try{
        const result=HostDiff.compare(a,b);
        if(a&&result.changes.every(c=>!c.old||!c.new)&&!result.unchanged)
          throw Error('两份文件没有共同场次号。无法核对稳定编号，请改用整套印制。');
        const risks=[...result.warnings];
        if(a&&a.version===b.version)risks.push('版本标签相同。请核对内容和文件顺序。');
        const clocks=[P.clockCheck(a),P.clockCheck(b)].filter(Boolean);
        $('clock').hidden=!clocks.length;
        $('risks').textContent=[...risks,...clocks].join(' ');
        $('recheck').hidden=!result.warnings.length;
        $('accept').disabled=(!complete&&(!$('confirm').checked||(result.warnings.length&&!$('ack').checked)))||
          (clocks.length&&!$('checkedTime').checked);
      }catch(err){$('error').textContent=err.message;}
    }
    for(const name of ['base','head']){
      let turn=0;
      $(name).onchange=async ev=>{
        const f=ev.target.files[0],token=++turn,info=$(name+'Info');
        cache[name]=null;info.className='fileInfo';info.textContent=f?'读取中…':'';check(true);
        if(!f)return;
        const fresh=()=>seq===revision&&token===turn&&$('dialog').open;
        try{
          if(f.size>8*1024*1024)throw Error('每份最多 8 MiB。');
          const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
          if(!fresh())return;
          const data=HostFrab.parse(text);
          cache[name]=data;
          info.textContent=data.name+' · '+data.version+' · '+data.talks.length+' 场 · '+data.zone+' · '+data.event;
        }catch(err){if(!fresh())return;info.textContent=err instanceof TypeError?'请提供有效的 UTF-8 JSON。':err.message;info.className='fileInfo bad';}
        check(true);
      };
    }
    for(const radio of document.querySelectorAll('input[name="mode"]'))radio.onchange=()=>check(true);
    $('confirm').onchange=$('ack').onchange=$('checkedTime').onchange=()=>check(false);
    $('cancel').onclick=close;$('accept').onclick=()=>{if(!$('accept').disabled)use(full()?null:cache.base,cache.head);};
  };
  $('guide').onclick=()=>dialog('文件要求与现场交接',`<h3>首次印卡</h3>
    <p>下载并保存完整的 pretalx 公开日程 schedule.json。选择「整套印制」。打印完成后保留这份原始文件，下次变动时用作旧版。版本号本身不印在卡上。</p>
    <h3>改版撤补</h3><p>按每场投稿 code 对照全部印刷内容，再按当天和会场分发。移厅要去原厅收回，去新厅补印。新版缺少某场并不说明它已被取消。重取历史版本可能混入后来改过的讲者或文案。若没有当时原件，或上次仅完成部分交接，先人工盘点或整套重印。</p>
    <h3>不接收的情况</h3><p>同一投稿重复出场、无稳定编号、缺少日期偏移、没有结束时刻或只有局部厅表都不适用。两份文件须同一活动地址和时区。每份最多 1,000 场、8 MiB，只读纯文本。没有单独的讲者读音字段。</p>
    <p>打印时若文字超过卡面会拦截本批打印，可从右侧逐张印其余卡。更正内容后重新导入。时间以每场 ISO 记录的日期与偏移为准。</p>`);
  demo();
})();
