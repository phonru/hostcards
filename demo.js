(function(){
  'use strict';
  function schedule(current){
    const agenda=[
      ['A14','10:00','10:30','南窗厅','清晨的社区厨房','金禾','如何让一间只在周末开放的小厨房，成为街坊日常见面的地方。分享采购、备菜和交接班的实际安排。'],
      ['B07','11:00','11:40','南窗厅','让城市听见一条街','吕叶 / 郑乐','在早市、学校和十字路口收集声音，和居民一起把录音变成一场街角演出。放映片段后请留五分钟给观众提问。'],
      ['C16','13:30','14:00','北庭厅','开一座可以借工具的图书馆','乔青','从第一批捐赠工具到每周借还，谈社区共享工具的验收、维修和预约。'],
      ['D21','15:00','15:25','北庭厅','修补是一件小事吗','许柚','留下修补的痕迹。从一张旧桌说起，分享三次看似失败的修复。']
    ];
    if(current){
      agenda.shift();agenda[0][3]='北庭厅';agenda[1][5]='乔菁（读作 jīng）';
      agenda.push(['E25','16:00','16:35','南窗厅','从口述史到一张手绘地图','林冬','从一段记忆里找回一家老店。请观众在结束前领取空白地图，画上自己熟悉的街区。']);
      agenda.reverse();
    }
    const rooms={};
    for(const [code,start,end,room,title,names,abstract] of agenda){
      (rooms[room]??=[]).push({code,room,title,abstract,language:'zh-Hans',
        date:'2026-09-12T'+start+':00+08:00',end:'2026-09-12T'+end+':00+08:00',
        persons:names.split(' / ').map(name=>({name}))});
    }
    return JSON.stringify({schedule:{url:'https://example.org/fictional-forum/',version:current?'2.0':'1.0',
      conference:{title:'街巷共创日 · 模拟活动',time_zone_name:'Asia/Shanghai',days:[{date:'2026-09-12',rooms}]}}},null,2);
  }
  const api={schedule};
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.HostDemo=api;
})();
