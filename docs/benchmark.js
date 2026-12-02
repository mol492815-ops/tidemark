(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const base = window.WIND_COMPARE_BASE || {daily:[], weekly:[], pool:[]};
  const specs = {
    size:{field:'size',unit:'亿元',digits:2,note:'按研报注明的观测日对齐，比较两组股票的总市值中位数。'},
    pb:{field:'medianPb',unit:'倍',digits:2,note:'微盘 100 取有效正 PB 中位数。万得侧取研报披露的成分股 PB 中位数，研报未说明非正值处理方式。'},
    turnover:{field:'amountYi',unit:'%',digits:3,note:'按同一交易日比较。两组各自的成交额都除以当天沪深北 A 股成交额，分母一致。'}
  };
  const quoteUrl='https://zoz.cool/quant/micro/';
  const portal='https://index_api.wind.com.cn/indexofficialwebsite/view/index.html?lan=cn&indexid=tShUKnLO4cLQ8v%2BTnUd2uQ%3D%3D#/indexF9';
  const fmt = (n,d=0) => n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
  let live = {daily:[],weekly:[],pool:[]}, micro, cloudRows=[], key='size', points=[], chosen=-1, pinnedDate='';
  let pending=false, lastFetch=0, geometry;
  const dayMs=86400000;
  let shared=[], full=[], gaps=[], compact=false;
  let customLive=[];
  const ownSource='#methods';
  let timeline=[], rangeStart='', rangeEnd='', leftIndex=0, rightIndex=0, drag=null;

  function mergeRows(first, second) {
    const map = new Map();
    for (const row of [...first,...second]) {
      if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
      const prior=map.get(row.date) || {date:row.date};
      for(const [k,v] of Object.entries(row)) if(v!=null) prior[k]=v;
      map.set(row.date,prior);
    }
    return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }
  async function refresh() {
    if (pending || location.protocol==='file:' || Date.now()-lastFetch<300000) return;
    pending=true;lastFetch=Date.now();
    try {
      const [own,wind]=await Promise.allSettled(['micro400-live.json','wind400-live.json'].map(async url=>{
        const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
        if(!response.ok) throw Error('Data temporarily unavailable');
        return response.json();
      }));
      if(own.status==='fulfilled' && Array.isArray(own.value.rows)) customLive=own.value.rows;
      if(wind.status==='fulfilled' && Array.isArray(wind.value.daily) &&
          Array.isArray(wind.value.weekly) && Array.isArray(wind.value.pool)) live=wind.value;
      if(micro && !$('wind400').hidden) draw();
    } catch { /* The verified built-in observations remain available offline. */ }
    finally { pending=false; }
  }

  function poolTable(rows, id) {
    const el=$(id);el.replaceChildren();
    for(const r of rows) {
      const tr=el.insertRow();
      for(const value of [r.date,fmt(r.eligibleCount)+' 只',fmt(10000/r.eligibleCount,2)+'%'])
        tr.insertCell().textContent=value;
    }
  }
  function coverage() {
    const pool=mergeRows(base.pool.map(([date,eligibleCount])=>({date,eligibleCount})),live.pool)
      .filter(r=>Number.isInteger(r.eligibleCount)&&r.eligibleCount>=100 && r.date>='2016-11-18');
    if(!pool.length) return;
    const first=pool[0], last=pool.at(-1), annual=new Map();
    for(const r of pool) annual.set(r.date.slice(0,4),r);
    poolTable([first,last],'pool-timeline');
    poolTable([...annual.values()].reverse(),'pool-years');
    $('pool-meaning').textContent='若保持 '+first.date+' 的覆盖比例，在 '+last.date+
      ' 的股票池中约需选 '+fmt(Math.round(100*last.eligibleCount/first.eligibleCount))+' 只。这里的分母是当日符合微盘 100 规则的股票数。';
  }
  function quotes(daily) {
    const price=daily.findLast(r=>r.close>0), weighted=daily.findLast(r=>r.officialPbValue>0);
    $('bench-quote').textContent=price?'指数收盘 '+fmt(price.close,2)+' 点（'+price.date+'）':'暂无已核验的收盘点位';
    $('bench-weighted').textContent=weighted?'万得官网公布的指数 PB 为 '+fmt(weighted.officialPbValue,4)+' 倍（'+weighted.date+'）。上图的市净率对照采用成分股中位数。':'';
    const anchors=base.annual||[], years=new Map();
    if(anchors.length) {
      for(const r of mergeRows(anchors.slice(1),daily).filter(r=>r.close>0 && r.date>anchors[0].date))
        years.set(r.date.slice(0,4),r);
      const body=$('wind-annual');body.replaceChildren();
      for(const r of [anchors[0],...years.values()].reverse()){
        const tr=body.insertRow();tr.insertCell().textContent=r.date;tr.insertCell().textContent=fmt(r.close,2);
      }
    }
  }
  function setMetricValue(id, value) {
    const el=$(id), s=specs[key];
    el.classList.toggle('missing', !Number.isFinite(value));
    el.textContent=Number.isFinite(value)?fmt(value,s.digits):'暂无观测';
    if(Number.isFinite(value)){const small=document.createElement('small');small.textContent=s.unit;el.append(small);}
  }
  function focusPoint(index, pin=false) {
    if(!points.length) return;
    chosen=Math.max(0,Math.min(points.length-1,index));
    const r=points[chosen];
    if(pin) pinnedDate=r.date;
    $('bench-date').value=r.date;
    setMetricValue('bench-micro',r.a);setMetricValue('bench-wind',r.b);
    $('bench-pb-coverage').hidden=key!=='pb' || r.pbCount==null;
    if(!$('bench-pb-coverage').hidden) $('bench-pb-coverage').textContent='自编400当日有 '+r.pbAvailable+' 只估值记录，其中 '+r.pbCount+' 只正 PB 参与中位数计算。';
    $('bench-ref').hidden=!r.source || !(r.source.startsWith('https://') || r.source===ownSource);
    if(!$('bench-ref').hidden) $('bench-ref').href=r.source;
    paint();
  }
  function indexForSelection() {
    const target=pinnedDate || shared.at(-1)?.date;
    return Math.max(0,points.findLastIndex(r=>r.date<=target));
  }
  function findGaps(rows, daily) {
    // Week numbers start on Monday. A holiday week without any trading
    // sessions does not imply a missing observation.
    const period=r=>daily?r.time:Math.floor((r.time+3*dayMs)/(7*dayMs));
    const periods=new Set(shared.map(period)), result=[];
    let gap=null;
    for(const r of rows) {
      if(periods.has(period(r))) { gap=null;continue; }
      if(!gap) {gap={from:r.time,to:r.time};result.push(gap);}
      gap.to=r.time;
    }
    return result;
  }
  function draw() {
    const custom=$('bench-universe').value==='custom';
    const daily=mergeRows(base.daily,live.daily), weekly=mergeRows(base.weekly,live.weekly);
    const cloudByDate=new Map(cloudRows.map(r=>[r.date,r]));
    const members=new Map(micro[key].map(r=>[r.date,r]));
    const s=specs[key], turnover=key==='turnover';
    const wind=new Map();
    const own=mergeRows(window.MICRO400?.rows||[],customLive);
    const observations=custom?own:(turnover?daily:weekly);
    for(const r of observations){
      const m=members.get(r.date);
      if(!m || !Number.isFinite(r[custom?key:s.field])) continue;
      const denominator=cloudByDate.get(r.date)?.marketAmountYi ?? m.marketAmountYi ?? r.marketAmountYi;
      if(!custom && turnover && !(denominator>0)) continue;
      const value=custom?r[key]:turnover?100*r.amountYi/denominator:r[s.field];
      if(!Number.isFinite(value) || value<0) continue;
      wind.set(r.date,{b:value,source:custom?ownSource:turnover?(r.amountOfficial?portal:quoteUrl):r.sourceUrl,
        ...(custom?{pbCount:r.pbCount,pbAvailable:r.pbAvailable??400}:{})});
    }
    const dates=[...wind.keys()];
    // Keep each real Micro100 close in the window even when only Wind's
    // value is missing. Both views use the same verified data.
    full=micro[key].filter(r=>dates.length && r.date>=dates[0] && Number.isFinite(r.value))
      .map(r=>({date:r.date,time:Date.parse(r.date),a:r.value,...wind.get(r.date)}));
    shared=full.filter(r=>Number.isFinite(r.b));
    gaps=findGaps(full,custom||turnover);
    compact=$('bench-mode').value==='observed';
    timeline=compact?shared:full;
    for(const b of document.querySelectorAll('[data-bench]')) b.setAttribute('aria-pressed',String(b.dataset.bench===key));
    $('bench-name').textContent=custom?'自编微盘 400':'万得微盘 400';
    $('bench-ref').textContent=custom?'查看自编组合的数据来源与计算口径':'核对万得侧数据来源';
    $('bench-ref').target=custom?'_self':'_blank';
    $('bench-description').textContent=custom?'两组每日按相同规则剔除科创板、北交所、ST、*ST及退市整理股，按总市值分别选最小100只和400只。':'万得400采用其自身成分规则，按已核验的公开观测比较。';
    $('bench-note').textContent=custom?(key==='pb'?'两组均取当日有效正 PB 的中位数，非正值及缺失值不参与中位数计算。':key==='size'?'两组均按当日成分股总市值计算中位数，单位为亿元。':specs.turnover.note):s.note;
    $('bench-span').textContent=shared.length
      ?'全量 '+fmt(shared.length)+' 个共同观测日 · '+shared[0].date+' 至 '+shared.at(-1).date+(custom||turnover?' · 交易日':' · 研报观测')
      :'暂无两侧均有数据的共同观测日';
    const frequency=turnover?'当日成交额':'研报披露值';
    $('bench-coverage').textContent=custom
      ?'两条线均为逐日实际计算结果。'+(compact?'横轴按交易日等距排列。':'横轴按实际日期排列。')+'普通停牌沿用最近可核实市值，当日成交额为零。'
      :compact
      ?'按双方已有观测连续连线，日期等距排列。相邻观测的实际时间间隔不同，连线之间的日期可能缺少数据。'
      :'紫线按交易日绘制，绿点代表万得'+frequency+'。'+(gaps.length?(turnover?'灰色区间缺少万得日成交记录。':'灰色区间内暂未收录对应周的万得研报数据。'):'');
    applyRange();
    coverage();quotes(daily);
  }
  function applyRange() {
    const last=timeline.length-1;
    leftIndex=rangeStart?timeline.findIndex(r=>r.date>=rangeStart):0;
    if(leftIndex<0) leftIndex=last;
    rightIndex=rangeEnd?timeline.findLastIndex(r=>r.date<=rangeEnd):last;
    if(rightIndex<leftIndex) rightIndex=leftIndex;
    if(last>0 && rightIndex===leftIndex) {
      leftIndex=Math.max(0,leftIndex-1);
      rightIndex=Math.min(last,leftIndex+1);
    }
    points=timeline.slice(leftIndex,rightIndex+1);
    const select=$('bench-date');select.replaceChildren();
    for(const r of [...points].reverse()) select.add(new Option(r.date,r.date));
    select.disabled=!points.length;
    if(points.length) focusPoint(indexForSelection());
    else {chosen=-1;setMetricValue('bench-micro',null);setMetricValue('bench-wind',null);$('bench-ref').hidden=true;paint();}
    paintNavigator();
  }
  function paintNavigator() {
    const host=$('bench-navigator'), canvas=$('bench-mini');
    host.hidden=!timeline.length;
    if(!timeline.length){$('bench-range-label').textContent='暂无可选日期';$('bench-range-reset').disabled=true;return;}
    const w=host.clientWidth,h=host.clientHeight;
    if(!w || !h)return;
    const ratio=window.devicePixelRatio||1;
    canvas.width=w*ratio;canvas.height=h*ratio;
    const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
    $('bench-range-reset').disabled=!timeline.length;
    const maxIndex=Math.max(1,timeline.length-1);
    const a=leftIndex/maxIndex,b=rightIndex/maxIndex;
    const selection=$('bench-window');
    selection.style.left=100*a+'%';selection.style.width=100*(b-a)+'%';
    const vals=timeline.flatMap(r=>[r.a,r.b]).filter(Number.isFinite);
    const low=Math.min(...vals),high=Math.max(...vals);
    const x=i=>i/maxIndex*w, y=v=>h-6-(v-low)/Math.max(high-low,.000001)*(h-12);
    for(const [field,color] of [['a','#7450c9'],['b','#087d83']]){
      ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();let previous;
      timeline.forEach((r,i)=>{
        if(!Number.isFinite(r[field]))return;
        const gap=!compact && field==='b' && previous && gaps.some(g=>g.from>previous.time&&g.from<r.time);
        if(!previous||gap)ctx.moveTo(x(i),y(r[field]));else ctx.lineTo(x(i),y(r[field]));
        previous=r;
      });ctx.stroke();
    }
    ctx.fillStyle='rgba(241,239,245,.65)';
    ctx.fillRect(0,0,a*w,h);ctx.fillRect(b*w,0,w-b*w,h);
    for(const [id,index,min,max] of [['bench-start',leftIndex,0,Math.max(0,rightIndex-1)],['bench-end',rightIndex,Math.min(maxIndex,leftIndex+1),timeline.length-1]]){
      const button=$(id);
      button.setAttribute('aria-valuemin',min);button.setAttribute('aria-valuemax',max);
      button.setAttribute('aria-valuenow',index);button.setAttribute('aria-valuetext',timeline[index].date);
      button.disabled=timeline.length<2;
    }
    $('bench-range-label').textContent=timeline[leftIndex].date+' — '+timeline[rightIndex].date+' · '+points.length+' 个观测日';
  }
  function setRange(left,right) {
    const last=timeline.length-1;
    left=Math.max(0,Math.min(last-1,left));right=Math.max(left+1,Math.min(last,right));
    rangeStart=left===0?'':timeline[left].date;
    rangeEnd=right===last?'':timeline[right].date;
    applyRange();
  }
  function paint() {
    const canvas=$('bench-chart'), w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w||!h) return;
    const ratio=window.devicePixelRatio || 1;
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
    if(!points.length){geometry=null;return;}
    const left=49,right=w-8,top=12,bottom=h-27;
    const start=points[0].time, end=points.at(-1).time;
    const values=points.flatMap(r=>Number.isFinite(r.b)?[r.a,r.b]:[r.a]),min=Math.min(...values),max=Math.max(...values);
    const pad=Math.max((max-min)*.10,max*.025,.001);
    const lo=Math.max(0,min-pad),hi=max+pad;
    const xTime=t=>start===end?(left+right)/2:left+(right-left)*(t-start)/(end-start);
    const x=(r,i)=>compact && points.length>1?left+(right-left)*i/(points.length-1):xTime(r.time);
    const y=v=>bottom-(bottom-top)*(v-lo)/(hi-lo);
    geometry={left,right,start,end};
    if(!compact) {
      ctx.fillStyle='#efedf2';
      for(const gap of gaps){
        const x1=Math.max(left,xTime(gap.from-dayMs/2)), x2=Math.min(right,xTime(gap.to+dayMs/2));
        if(x2>x1)ctx.fillRect(x1,top,x2-x1,bottom-top);
      }
    }
    ctx.font='12px "DM Sans",Arial,sans-serif';ctx.textBaseline='middle';ctx.textAlign='right';
    for(let i=0;i<=4;i++) {
      const v=lo+(hi-lo)*i/4, ypos=y(v);
      ctx.strokeStyle='#e4e2eb';ctx.setLineDash([3,4]);ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(left,ypos);ctx.lineTo(right,ypos);ctx.stroke();
      ctx.fillStyle='#706f7d';ctx.fillText(v.toFixed(key==='turnover'?2:key==='pb'?1:0),left-6,ypos);
    }
    ctx.setLineDash([]);ctx.textBaseline='top';
    const tickCount=Math.min(points.length,w<470?3:5);
    for(let i=0;i<tickCount;i++) {
      const idx=Math.round(i*(points.length-1)/Math.max(1,tickCount-1)), r=points[idx];
      ctx.textAlign=i===0?'left':i===tickCount-1?'right':'center';
      ctx.fillText((end-start)>31536000000?r.date.slice(0,7):r.date.slice(5),x(r,idx),bottom+8);
    }
    const focus=points[chosen];
    if(focus) {ctx.strokeStyle='#9790a7';ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(x(focus,chosen),top);ctx.lineTo(x(focus,chosen),bottom);ctx.stroke();}
    for(const [field,color] of [['a','#7450c9'],['b','#087d83']]) {
      const line=points.map((r,i)=>({r,i})).filter(({r})=>Number.isFinite(r[field]));
      ctx.strokeStyle=color;ctx.fillStyle=color;ctx.setLineDash([]);ctx.lineWidth=2;ctx.beginPath();
      let previous;
      for(const {r,i} of line) {
        const interrupted=!compact && field==='b' && previous && gaps.some(g=>g.from>previous.time && g.from<r.time);
        if(!previous || interrupted) ctx.moveTo(x(r,i),y(r[field]));
        else ctx.lineTo(x(r,i),y(r[field]));
        previous=r;
      }
      ctx.stroke();
      if(field==='b' && line.length<200 || line.length===1) for(const {r,i} of line) {
        ctx.beginPath();ctx.arc(x(r,i),y(r[field]),key==='turnover' && line.length>100?1.4:2.4,0,Math.PI*2);ctx.fill();
      }
      if(focus && Number.isFinite(focus[field])){
        ctx.beginPath();ctx.arc(x(focus,chosen),y(focus[field]),4.1,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
      }
    }
  }
  for(const b of document.querySelectorAll('[data-bench]')) b.onclick=()=>{key=b.dataset.bench;draw();};
  $('bench-mode').onchange=draw;
  $('bench-universe').onchange=()=>{pinnedDate='';draw();};
  $('bench-range-reset').onclick=()=>{rangeStart='';rangeEnd='';applyRange();};
  $('bench-navigator').onpointerdown=e=>{
    if(timeline.length<2 || e.button!==0)return;
    const box=e.currentTarget.getBoundingClientRect();
    const index=Math.round(Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))*(timeline.length-1));
    const edge=e.target.dataset.edge;
    const mode=edge || (index>=leftIndex && index<=rightIndex?'pan':Math.abs(index-leftIndex)<Math.abs(index-rightIndex)?'start':'end');
    drag={mode,x:e.clientX,left:leftIndex,right:rightIndex,width:box.width};
    e.currentTarget.setPointerCapture(e.pointerId);
    if(edge)e.target.focus();
    if(!edge && mode!=='pan'){
      setRange(mode==='start'?Math.min(index,rightIndex-1):leftIndex,mode==='end'?Math.max(index,leftIndex+1):rightIndex);
      drag.left=leftIndex;drag.right=rightIndex;
    }
    e.preventDefault();
  };
  $('bench-navigator').onpointermove=e=>{
    if(!drag)return;
    const delta=Math.round((e.clientX-drag.x)/drag.width*(timeline.length-1));
    if(drag.mode==='start')setRange(Math.min(drag.left+delta,drag.right-1),drag.right);
    else if(drag.mode==='end')setRange(drag.left,Math.max(drag.left+1,drag.right+delta));
    else {
      const shift=Math.max(-drag.left,Math.min(timeline.length-1-drag.right,delta));
      setRange(drag.left+shift,drag.right+shift);
    }
  };
  $('bench-navigator').onpointerup=$('bench-navigator').onpointercancel=$('bench-navigator').onlostpointercapture=()=>{drag=null;};
  $('bench-window').onkeydown=e=>{
    if(timeline.length<2 || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const edge=e.target.dataset.edge,step=e.shiftKey?20:1;
    const delta=e.key==='ArrowLeft'?-step:step,last=timeline.length-1;
    if(edge==='start')setRange(e.key==='Home'?0:e.key==='End'?rightIndex-1:Math.min(rightIndex-1,leftIndex+delta),rightIndex);
    else if(edge==='end')setRange(leftIndex,e.key==='End'?last:e.key==='Home'?leftIndex+1:Math.max(leftIndex+1,rightIndex+delta));
    else {
      const shift=e.key==='Home'?-leftIndex:e.key==='End'?last-rightIndex:Math.max(-leftIndex,Math.min(last-rightIndex,delta));
      setRange(leftIndex+shift,rightIndex+shift);
    }
  };
  $('bench-date').onchange=e=>focusPoint(points.findIndex(r=>r.date===e.target.value),true);
  $('bench-chart').addEventListener('pointermove',e=>{
    if(!geometry || e.pointerType==='touch') return;
    const {left,right,start,end}=geometry, offset=e.clientX-e.currentTarget.getBoundingClientRect().left;
    const fraction=Math.max(0,Math.min(1,(offset-left)/Math.max(1,right-left)));
    const target=start+fraction*(end-start);
    let best=Math.round(fraction*(points.length-1));
    if(!compact) for(let i=0;i<points.length;i++) if(Math.abs(points[i].time-target)<Math.abs(points[best].time-target))best=i;
    if(best!==chosen)focusPoint(best);
  });
  $('bench-chart').onpointerleave=()=>{if(points.length) focusPoint(indexForSelection());};
  $('bench-chart').onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();focusPoint(chosen+(e.key==='ArrowLeft'?-1:1),true);}};
  $('bench-method-ref').href=portal;
  new ResizeObserver(()=>{paint();paintNavigator();}).observe($('bench-chart').parentElement);
  window.WindComparison={render(series,cloud){micro=series;cloudRows=cloud;draw();void refresh();}};
  window.setInterval(()=>{if(micro && !$('wind400').hidden && !document.hidden) void refresh();},300000);
})();
