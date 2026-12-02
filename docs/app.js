(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const config = {
    pb: {key:'pb',label:'市净率中位数',short:'估值水位',unit:'倍',freq:'收盘',icon:'layers',color:'#7856d3',pale:'#eee9fa',description:'成分股中正市净率的中位数。先按总市值选满 100 只，再剔除缺失、零值及负值 PB 计算中位数。'},
    size: {key:'size',label:'总市值中位数',short:'规模水位',unit:'亿元',freq:'收盘',icon:'bars',color:'#288c8c',pale:'#e6f4f1',description:'取 100 只成分股总市值的中位数，即按总市值排序后第 50 与第 51 只的平均值，单位为亿元。'},
    turnover: {key:'turnover',label:'成交额占比',short:'交易热度',unit:'%',freq:'收盘',icon:'activity',color:'#b67c37',pale:'#fbf1e1',description:'成分股当日成交额合计除以同日沪深北全体 A 股成交额，再乘以 100%。分母包含科创板、北交所及 ST 股票。'}
  };
  const paths = {
    waves:'M2 7q3-3 6 0t6 0t6 0M2 12q3-3 6 0t6 0t6 0M2 17q3-3 6 0t6 0t6 0',
    database:'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0m0 0v6c0 4 16 4 16 0V6M4 12v6c0 4 16 4 16 0v-6',
    layers:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
    bars:'M4 20h16M6 16v-4h2v4zm5 0V8h2v8zm5 0V4h2v12z',
    activity:'M2 13h5l3-8 4 14 3-8 2 2h3',info:'M12 21a9 9 0 1 0 0-18a9 9 0 1 0 0 18M12 11v6m0-10v.5',
    list:'M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5',x:'M6 6l12 12M18 6L6 18'
  };
  function icon(name) {
    return '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
  }
  document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML=icon(el.dataset.icon));
  const series = {}, live = {};
  const archive = window.MICRO100_DECADE || {rows: [], supplement: []};
  if (!archive.rows.length) $('comparison').textContent='已载入样本分位';
  const baked = new Map(window.MICRO100.rows.map(row => [row.date, row]));
  for (const [date, size, pb, pbCount, turnover] of archive.rows) {
    baked.set(date, {date, size, pb, pbCount, turnover, count: 100});
  }
  for (const row of archive.supplement) baked.set(row.date, row);
  const observations = Array.from(baked.values()).sort((a,b) => a.date.localeCompare(b.date));
  for (const c of Object.values(config)) {
    c.source = {...window.MICRO100, rows: observations
      .filter(row => Number.isFinite(row[c.key]))
      .map(row => ({...row, value: row[c.key]}))};
  }
  let selected = 'pb', periodMonths = 120, average = true, view = '', releaseChart, sharedRoster;
  const fmt = (num,n=1) => num.toFixed(n);
  const signed = (num,n=1) => (num>0?'+':'')+fmt(num,n);
  const zone = n => ['低水位','偏低水位','中性水位','偏高水位','高水位'][Math.min(4,Math.floor(n/20))];
  const valueText = (key,value) => fmt(value,key==='pb'?4:2);
  function monthsBefore(iso, months) {
    const date = new Date(iso + 'T00:00:00Z');
    const originalDay = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - months + 1);
    date.setUTCDate(0);
    date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
    return date.toISOString().slice(0, 10);
  }
  function recalculate(key) {
    const ordered = live[key] || config[key].source.rows;
    const values = [], rows = [], windowSize = 20;
    let firstInWindow = 0;
    for (const item of Array.from(ordered).sort((a,b)=>a.date.localeCompare(b.date))) {
      const value = item.value;
      if (!Number.isFinite(value)) continue;
      const windowStart = monthsBefore(item.date, 120);
      while (firstInWindow < rows.length && rows[firstInWindow].date < windowStart) {
        const expired = rows[firstInWindow++].value;
        values.splice(values.indexOf(expired), 1);
      }
      let lo=0,hi=values.length;
      while(lo<hi){const mid=(lo+hi)>>>1;if(values[mid]<=value)lo=mid+1;else hi=mid;}
      values.splice(lo,0,value);
      const level=100*(lo+1)/values.length;
      rows.push({...item,value,level,sampleCount:values.length});
      if(rows.length>=windowSize) rows.at(-1).ma=rows.slice(-windowSize).reduce((total,r)=>total+r.level,0)/windowSize;
    }
    series[key]=rows;
  }
  Object.keys(config).forEach(recalculate);
  function waves() {
    const canvas=$('waves'),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=devicePixelRatio||1;
    canvas.width=w*ratio;canvas.height=h*ratio;
    const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
    // Project parallel wave fronts and their cross-sections onto the card.
    function point(x,z){
      const wave=Math.sin(x*7+z*1.8-1.65)*(.53+.47*x)+.32*Math.sin(x*12-z*1.2);
      return [w*(x+z*.09-.09),h*(.68+z*.35+.195*wave-.14*x)];
    }
    for(let k=0;k<=42;k++){
      const z=k/42;
      ctx.beginPath();
      for(let j=0;j<=180;j++){const [x,y]=point(-.1+j/145,z);if(j)ctx.lineTo(x,y);else ctx.moveTo(x,y);}
      const glow=.35+.32*Math.sin(z*Math.PI);
      ctx.strokeStyle='rgba('+Math.round(152+51*z)+','+Math.round(117+35*z)+',251,'+glow+')';
      ctx.lineWidth=k%7===0?1.15:.72;ctx.stroke();
    }
    for(let j=0;j<=75;j++){
      ctx.beginPath();for(let k=0;k<=42;k++){const [x,y]=point(j/65,k/42);if(k)ctx.lineTo(x,y);else ctx.moveTo(x,y);}
      ctx.strokeStyle='#c2a4ff30';ctx.lineWidth=.65;ctx.stroke();
    }
  }
  new ResizeObserver(waves).observe($('waves'));
  function spark(values,color) {
    const min=Math.min(...values),span=Math.max(...values)-min||1;
    const pts=values.map((v,i)=>(i*140/Math.max(1,values.length-1)).toFixed(2)+','+(36-(v-min)/span*29).toFixed(2)).join(' ');
    return '<svg class="spark" aria-hidden="true" viewBox="0 0 140 42" preserveAspectRatio="none"><polygon points="0,42 '+pts+' 140,42" fill="'+color+'" opacity=".07"/><polyline points="'+pts+'" fill="none" stroke="'+color+'" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }
  function drawMetrics(){
    const box=$('metrics');box.replaceChildren();
    for(const c of Object.values(config)){
      const rows=series[c.key],latest=rows.at(-1);
      const b=document.createElement('button');
      b.className='metric';b.style.setProperty('--accent',c.color);b.style.setProperty('--pale',c.pale);
      b.setAttribute('aria-pressed',String(c.key===selected));
      b.innerHTML='<div class="metric-top"><span class="metric-identity"><span class="metric-icon">'+icon(c.icon)+'</span>'+c.label+'</span><span class="freq">'+c.freq+'</span></div>'+
        '<div class="metric-main"><span class="metric-val"><strong>'+(latest?fmt(latest.value,2):'—')+'</strong><small>'+c.unit+'</small></span>'+spark(rows.slice(-36).map(r=>r.value),c.color)+'</div>'+
        '<div class="metric-bottom"><span>样本分位 <b>'+(latest?fmt(latest.level):'—')+'%</b></span><span>'+(latest?.date||'暂无记录')+'</span></div>';
      b.addEventListener('click',()=>{selected=c.key;render();});box.append(b);
    }
  }
  function drawTrend(){
    if(releaseChart)releaseChart();
    const c=config[selected],rows=series[selected],latest=rows.at(-1);
    const cutoff=latest && periodMonths ? monthsBefore(latest.date,periodMonths) : '';
    const visible=rows.filter(row=>row.date>=cutoff);
    $('coverage').textContent=visible.length?'显示 '+visible[0].date+' 至 '+latest.date+' · '+visible.length.toLocaleString('zh-CN')+' 个收盘日':'暂无已核验的观测日';
    $('chart-name').textContent=c.short;
    $('ma-name').textContent='20 期均线';
    $('avg').disabled=!visible.some(row=>Number.isFinite(row.ma));
    $('avg').setAttribute('aria-pressed',String(average&&!$('avg').disabled));
    document.querySelectorAll('.periods button').forEach(b=>b.setAttribute('aria-pressed',String(+b.value===periodMonths)));
    releaseChart=window.drawChart($('chart'),visible,{color:'#7956df',average,tooltip:$('tooltip'),label:c.label,unit:c.unit,showPbCount:selected==='pb'});
  }
  function drawRecent(){
    const c=config[selected],rows=series[selected];
    const labels=['观测日期',c.label+'（'+c.unit+'）','样本分位','较上期变化','水位区间'];
    $('recent-head').innerHTML='<tr>'+labels.map(n=>'<th scope="col">'+n+'</th>').join('')+'</tr>';
    $('recent-body').innerHTML=rows.slice(-5).reverse().map((r,i)=>{
      const prev=rows[rows.length-2-i],diff=prev?r.level-prev.level:0;
      return '<tr><td>'+r.date+'</td><td>'+valueText(selected,r.value)+'</td><td>'+fmt(r.level)+'%</td><td class="delta '+(diff>0?'up':'down')+'">'+(prev?signed(diff)+' 个百分点':'—')+'</td><td><span class="tiny-pill">'+zone(r.level)+'</span></td></tr>';
    }).join('');
  }
  function drawOverview(){
    const rows=series[selected],r=rows.at(-1),prev=rows.at(-2),c=config[selected];
    $('hero-title').textContent='当前'+c.short;$('hero-value').textContent=r?fmt(r.level):'—';
    $('zone').textContent=r?zone(r.level):'暂无记录';$('hero-date').textContent=r?'观测日  '+r.date:'';
    $('hero-diff').textContent=prev?'较上期 '+signed(r.level-prev.level)+' 个百分点':'';
    drawMetrics();drawTrend();drawRecent();waves();
  }
  function drawHistory(){
    const tabs=$('history-tabs');tabs.replaceChildren();
    for(const c of Object.values(config)){
      const b=document.createElement('button');b.textContent=c.label;b.setAttribute('aria-pressed',String(c.key===selected));
      b.onclick=()=>{selected=c.key;drawHistory();};tabs.append(b);
    }
    window.HistoryView.render($('history-body'),series[selected],config[selected]);
  }
  function methods(){
    const el=$('sources');el.replaceChildren();
    $('history-coverage').textContent=archive.rows.length?'逐股历史行情覆盖 '+archive.rows[0][0]+' 至 '+archive.rows.at(-1)[0]+'，共 '+archive.rows.length.toLocaleString('zh-CN')+' 个交易日。股本变动影响市值排名时，使用同期收盘价、总股本和相邻交易日记录核对。此后衔接同日市值排名、收盘估值和沪深北成交记录。':'十年行情档案未能加载。刷新页面可重试。';
    for(const c of Object.values(config)){
      const rows=series[c.key],last=rows.at(-1);
      const article=document.createElement('article');article.className='method card';
      const title=document.createElement('h3');title.textContent=c.label+' · '+c.freq;
      const desc=document.createElement('p');desc.textContent=c.description;
      const sample=document.createElement('p');
      sample.textContent=rows.length?'样本区间 '+rows[0].date+' 至 '+last.date+'，共 '+rows.length+' 期。':'暂无已核验的记录。';
      if(c.key==='pb' && Number.isInteger(last?.pbCount))sample.textContent+=' 最近一期有 '+last.pbCount+' 只成分股的 PB 有效。';
      const provenance=document.createElement('p');
      provenance.textContent=last?.local?'最近一期使用当前浏览器导入值。':(last?.source || window.MICRO100.source);
      article.append(title,desc,sample,provenance);
      const sourceField={pb:'pbSourceUrl',size:'sourceUrl',turnover:'amountSourceUrl'}[c.key];
      const link=last?.local ? null : (last?.[sourceField] || last?.sourceUrl || window.MICRO100.sourceUrl);
      if(link && /^https?:\/\//i.test(link)){
        const a=document.createElement('a');a.href=link;a.target='_blank';a.rel='noopener';a.textContent='查看数据来源';article.append(a);
      }
      el.append(article);
    }
    const bakedRoster=archive.latestMemberDate > window.MICRO100.latestMemberDate ? archive : window.MICRO100;
    const dataset=sharedRoster?.latestMemberDate >= bakedRoster.latestMemberDate ? sharedRoster : bakedRoster;
    const members=dataset.latestMembers || [];
    $('members').hidden=members.length!==100;
    if(members.length===100){
      $('member-summary').textContent=dataset.latestMemberDate+' 入选名单 · 100 只';
      const body=$('member-body');body.replaceChildren();
      members.forEach((stock,index)=>{
        const tr=body.insertRow();
        for(const value of [index+1,stock.code,stock.name,Number.isFinite(stock.size)?fmt(stock.size,2):'—']){
          tr.insertCell().textContent=value;
        }
      });
    }
  }
  function render(){
    const wanted=location.hash.slice(1);
    view=['overview','wind400','convertible','history','methods'].includes(wanted)?wanted:'overview';
    for(const id of ['overview','wind400','convertible','history','methods'])$(id).hidden=id!==view;
    document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    if(view==='overview')drawOverview();else{
      if(releaseChart){releaseChart();releaseChart=null;}
      if(view==='history')drawHistory();
      else if(view==='convertible')window.ConvertibleWater.render();
      else if(view==='wind400')window.WindComparison.render(series,sharedRoster?.rows || []);
      else methods();
    }
  }
  for(const [label,months] of [['近3月',3],['近6月',6],['近1年',12],['近3年',36],['近10年',120],['全部',0]]){
    const b=document.createElement('button');b.value=months;b.textContent=label;b.onclick=()=>{periodMonths=months;drawTrend();};document.querySelector('.periods').append(b);
  }
  $('avg').onclick=()=>{average=!average;drawTrend();};
  $('method-link').onclick=()=>{location.hash='methods';};
  window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);});
  render();
  window.startDataManager({config,selected:()=>selected,onChange(groups,snapshot){
    sharedRoster=snapshot;
    for(const [key,rows] of Object.entries(groups)){
      live[key]=rows;
      recalculate(key);
    }
    render();
  }});
})();
