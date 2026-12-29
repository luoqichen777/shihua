// Synthetic fixtures go through the same file reader and parser as real imports.
function sampleFiles(){
  function file(path,lines){
    return {file:new File([lines.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')],path.split('/').pop()),path};
  }
  const items=[];
  function log(name,project,id,day,hr,body,claude=false,bad=false){
    const cwd='D:\\Studio\\'+project;
    const at=i=>new Date(Date.UTC(2026,10,day,hr,4+i*3)).toISOString();
    const lines=claude?[]:[{type:'session_meta',timestamp:at(0),payload:{cwd,id,timestamp:at(0)}}];
    body.forEach((text,i)=>{
      const role=i%2?'assistant':'user',timestamp=at(i);
      if(claude)lines.push({type:role,cwd,timestamp,sessionId:id,uuid:id+'-'+i,message:{role,content:[{type:'text',text}]}});
      else lines.push({type:'response_item',timestamp,payload:{type:'message',role,content:[{type:i%2?'output_text':'input_text',text}]}});
    });
    if(bad)lines.push('{"type":"response_item","payl');
    items.push(file(name+'.jsonl',lines));
  }
  const p=[
    '把旅行相册做成一本可以翻页的手帐',
    '先做一个双页跨页。左边放当天的路线和手写日期，右边留给一张主照片。用一张横构图的海边照片测试第一版，看看书脊会不会遮住人物。',
    '手机上也要能单手看，先别加复杂的翻页动画。',
    '小屏幕会切成单页，左右滑动换页。页码固定在右下角，点一下就能回到目录。\n\n第一版先保留三个操作\n- 左右滑动翻页\n- 轻点照片放大\n- 点击页码回目录',
    '再加一个按拍摄日期分组的目录，给我一段分组代码。',
    '照片已经按本地日期标记的话，可以按 day 分组。\n\n```js\nconst days = Object.groupBy(photos, photo => photo.day);\nconst dates = Object.keys(days).sort();\n```\n\n接下来要确认没有拍摄日期的照片放在哪一页。'
  ];
  log('旅行手帐/rollout-album','travel-book','album-01',21,7,p);
  log('旧电脑/rollout-album','travel-book','album-01',21,7,p.slice(0,4));
  log('手动备份/rollout-album','travel-book','album-01',21,7,[...p.slice(0,4),'先做离线打印版，每页只放一张照片。','建议按 A5 竖版排版，底部留出两行空白，方便旅行时补写感想。']);
  log('书屋/claude-notes','paper-room','notes-02',20,3,[
    '独立书店的周末活动怎么安排？',
    '周六下午做旧书交换，周日上午留给亲子共读。每场控制在 12 人，给读者留足交流时间。',
    '帮我写一句旧书交换的海报标题。',
    '带一本读完的书，换一个没去过的世界。'
  ],true);
  log('数据/rollout-import','ledger','import-03',19,9,[
    '修复订单导入时编号前面的零丢失的问题',
    '示例中的订单号是 000372。导入时把订单号设为文本列，金额仍然按数值处理。这样就能保留前导零，同时保留金额汇总功能。',
    '记得加一条超过 15 位的订单号测试。'
  ],false,true);
  log('旅行手帐/claude-map','travel-book','map-04',19,5,[
    '给海边旅行路线加上日落观景点',
    '可以把路线分成三段，在老街吃完午饭后走到灯塔，最后沿着木栈道去西侧海滩看日落。'
  ],true);
  log('书屋/rollout-weekly','paper-room','weekly-05',17,8,[
    '设计一张本周新书的推荐卡片',
    '每张卡片保留封面、书名和一句店员手记。把适合阅读的场景放在卡片背面。',
    '我想保留一个让读者写留言的空白区。',
    '可以把背面下半部留白，只在底部印两条浅灰色的引导线。'
  ]);
const t=Date.UTC(2026,10,16,6);
  items.push(file('像素画/session.v4.jsonl',[
    {type:'session',version:4,id:'dsh-demo',createdAt:t,cwd:'D:\\Studio\\pixel'},
    {type:'user/message',surfaceOp:'append',time:t,data:{source:{kind:'user'},content:[{type:'text',text:'给像素小屋选一组夜景配色'}]}},
    {type:'assistant/message',surfaceOp:'append',time:t+9000,data:{message:{content:[{type:'text',text:'墙面用深蓝，窗户留一盏琥珀色的小灯。屋顶点上灰蓝色的反光，画出月光照过的边缘。'}]}}}
  ]));
  items.push(file('Gemini Apps/MyActivity.json',[[{
    header:'Gemini Apps',title:'Prompted 为周末骑行规划一条湖边路线',time:new Date(t-86400000).toISOString(),
    safeHtmlItem:[{html:'<p>从西岸码头出发，经过芦苇滩，最后在东岸咖啡馆休息。</p><p>返程走湖边绿道，避开机动车道。</p>'}]
  }]]));
  items.push(file('Muse/Conversation with Muse AI_demo.txt',[
    'Conversation with Muse AI','','[2026-11-14 06:00:00] You: 写一段给未来自己的留言',
    '[2026-11-14 06:00:03] Muse AI: 如果你又遇到一个需要很久才能完成的计划，想想阳台上那棵柠檬树。第一颗果子熟的时候，你已经浇了两年水。'
  ]));
  return items;
}
