(() => {
  const $=id=>document.getElementById(id), metrics=[['mean','平均价格','元',3],['median','中位数价格','元',3],['volume','成交额','亿元',2],['turnover','换手率','%',2]];
  let all=[],rows=[],charts=[],loaded=false,loading=false,asOf='',zoomStart=0,zoomEnd=100,refreshing=false;
  const datasets={}; let sourceKey='history',statStart='2017-01-01';
  const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
  function rank(values,v){const finite=values.filter(Number.isFinite);return finite.length&&Number.isFinite(v)?finite.filter(x=>x<=v).length/finite.length*100:null;}
  function quantile(values,p){const s=[...values].sort((a,b)=>a-b),i=(s.length-1)*p,k=Math.floor(i);return s[k]+(s[Math.ceil(i)]-s[k])*(i-k);}
  function historicalRanks(key){const seen=[];return rows.map(r=>{if(!Number.isFinite(r[key]))return null;seen.push(r[key]);return rank(seen,r[key]);});}
  function statusText(status){
    if(sourceKey==='history'){
      const end=all.at(-1).date, pending=(datasets.jsl?.rows||[]).filter(r=>r.date>end),full=all.filter(r=>Number.isFinite(r.turnover)).at(-1)?.date;
      const update=datasets.extension?.checkedAt?datasets.extension:datasets.history.update;
      $('cb-status').textContent=`均价、中位价及成交额截至 ${end}；长期换手率截至 ${full||'暂无'}。`+(full!==end?' 后续日期的已披露余额尚未独立核实，换手率留空；不会阻止价格更新。':'')+(pending.length?` 另有 ${pending.length} 个交易日的价格待核验。`:'')+(update?` 最近检查：${new Date(update.checkedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}（北京时间）。${update.status==='source_error'?'本次续算未通过核验，保留已核验记录。':''}`:'');
    }else $('cb-status').textContent=(status==='live'?'已核验公开源。':'显示已保存的集思录记录。')+' 当前记录截至 '+all.at(-1).date+'；仅纳入北京时间17:30后取得的当日记录。';
    const latest=datasets.jsl?.rows?.at(-1);if(latest&&$('cb-latest'))$('cb-latest').textContent=`最新收盘 · ${latest.date} · 集思录原始口径：均价 ${fmt(latest.mean,3)} 元，中位价 ${fmt(latest.median,3)} 元，成交额 ${fmt(latest.volume)} 亿元，换手率 ${fmt(latest.turnover)}%。此处换手率不用于补算长期百分位。`;
  }
  function summary(){
    rows=all.filter(r=>r.date<=asOf&&r.date>=statStart);if(!rows.length)return;
    const last=rows.at(-1);
    $('cb-table-date').textContent=last.date+' · 全市场可转债指标一览';
    $('cb-scope').textContent=`实际统计区间 ${rows[0].date} 至 ${last.date}，共 ${rows.length.toLocaleString('en-US')} 个交易日。`+(sourceKey==='history'?'公开逐券复算，与集思录原始序列分开展示。可用历史最早为2017-01-03，尚不足完整十年。':'集思录原始序列只覆盖近期；长期数据请切换“公开逐券复算”。');
    $('cb-sample').textContent=`当日样本 ${last.count} 只 · `+(Number.isFinite(last.amount)?`剩余规模 ${fmt(last.amount)} 亿元`:'已披露余额待核验，长期换手率及其当日分位暂缺')+(last.priceSource?'。价格由新浪逐券日线续算；成交额采用集思录公开汇总（保留0.01亿元精度），样本数和均价逐日核验。':'。')+' 综合百分位暂不计算。';
    $('cb-table-body').innerHTML=metrics.map(([k,name,unit,digits],i)=>{
      const observed=rows.filter(r=>Number.isFinite(r[k])),values=observed.map(r=>r[k]),lo=observed.reduce((a,b)=>a[k]<=b[k]?a:b,observed[0]),hi=observed.reduce((a,b)=>a[k]>=b[k]?a:b,observed[0]);
      return `<tr class="${i<2?'price-row':'heat-row'}"><th scope="row">${name}（${unit}）<small>有效 ${observed.length} 日</small></th><td><strong>${fmt(last[k],digits)}</strong>${Number.isFinite(last[k])?'':'<small>余额待核验</small>'}</td><td class="cb-percent">${Number.isFinite(last[k])?fmt(rank(values,last[k]),1)+'%':'—'}</td><td>${fmt(lo?.[k],digits)}<small>${lo?.date||'—'}</small></td><td>${fmt(hi?.[k],digits)}<small>${hi?.date||'—'}</small></td></tr>`;
    }).join('');
    for(const id of ['cb-from','cb-to']){$(id).min=rows[0].date;$(id).max=last.date;}
    updateRangeLabels();
  }
  function updateRangeLabels(){if(!rows.length)return;const lo=Math.round(zoomStart/100*(rows.length-1)),hi=Math.round(zoomEnd/100*(rows.length-1));$('cb-from').value=rows[lo].date;$('cb-to').value=rows[hi].date;$('cb-range-text').textContent=`图表显示 ${hi-lo+1} 个观测日；拖动任一图下方时间轴，四图同步。`;}
  function line(name,key,color,axis=0,data){return {name,type:'line',yAxisIndex:axis,data:data||rows.map(r=>r[key]),showSymbol:false,connectNulls:false,lineStyle:{width:1.7,color},itemStyle:{color},emphasis:{focus:'series'}};}
  function base(series,axisNames,percentRight=false){return {
    animation:false,aria:{enabled:true},textStyle:{fontFamily:'Microsoft YaHei, sans-serif',fontSize:14},
    grid:{top:window.innerWidth<600?105:78,left:window.innerWidth<600?42:60,right:window.innerWidth<600?42:62,bottom:96},legend:{top:10,textStyle:{fontSize:14},itemWidth:18},
    tooltip:{trigger:'axis',confine:true,valueFormatter:v=>fmt(v,3)},
    xAxis:{type:'category',boundaryGap:false,data:rows.map(r=>r.date),axisLabel:{fontSize:12,hideOverlap:true,formatter:v=>v.slice(0,7)}},
    yAxis:axisNames.map((name,i)=>({type:'value',name:window.innerWidth<600?name.replace('平均价格','均价').replace('历史百分位','百分位').replace('成交额（亿元）','亿元'):name,nameTextStyle:{fontSize:12},scale:true,min:percentRight&&i===1?0:undefined,max:percentRight&&i===1?100:undefined,axisLabel:{fontSize:12,formatter:v=>percentRight&&i===1?v+'%':v},splitLine:{show:i===0,lineStyle:{color:'#ece8f0'}}})),
    dataZoom:[{type:'slider',start:zoomStart,end:zoomEnd,bottom:12,height:30,minValueSpan:1,brushSelect:false,filterMode:'none',borderColor:'#c9bedb',fillerColor:'rgba(121,87,183,.14)',textStyle:{fontSize:12}},{type:'inside',start:zoomStart,end:zoomEnd,minValueSpan:1,zoomOnMouseWheel:'ctrl',moveOnMouseWheel:false,filterMode:'none'}],series
  };}
  function priceRank(key,label,id){
    const values=rows.map(r=>r[key]),qs=[.95,.8,.2,.05].map(p=>({p,v:quantile(values,p)}));
    $(id).innerHTML=qs.map(({p,v})=>`<span>${Math.round(p*100)}%分位 ${fmt(v,1)}元</span>`).join('');
    const price=line(label,key,'#00a6d6');
    price.markLine={silent:true,symbol:'none',label:{show:false},data:qs.map(({p,v},i)=>({yAxis:v,lineStyle:{color:i<2?'#e34a59':'#16a171',type:i===0||i===3?'solid':'dashed',width:1.2}}))};
    return base([price,line('截至当日的历史百分位',key,'#7b42b6',1,historicalRanks(key))],['价格（元）','历史百分位'],true);
  }
  function draw(){
    if(!rows.length||$('convertible').hidden)return;
    if(!window.echarts){$('cb-status').textContent='图表组件加载失败，请刷新；上方表格仍可查看。';return;}
    if(!charts.length){
      charts=['cb-prices','cb-trading','cb-median','cb-mean'].map(id=>echarts.init($(id)));
      for(const chart of charts){chart.group='convertible';chart.on('datazoom',e=>{const v=e.batch?.[0]||e;if(Number.isFinite(v.start)&&Number.isFinite(v.end)){zoomStart=v.start;zoomEnd=v.end;updateRangeLabels();}});}
      echarts.connect('convertible');
    }
    const options=[base([line('平均价格（左轴）','mean','#00a6d6'),line('中位数价格（右轴）','median','#e44b57',1)],['平均价格（元）','中位数（元）']),
      base([line('成交额（左轴）','volume','#00a6d6'),line('换手率（右轴）','turnover','#e44b57',1)],['成交额（亿元）','换手率（%）']),
      priceRank('median','中位数价格','cb-median-levels'),priceRank('mean','平均价格','cb-mean-levels')];
    charts.forEach((chart,i)=>{chart.resize();chart.setOption(options[i],true);});
  }
  function adopt(data){
    const keepLatest=!asOf||asOf===all.at(-1)?.date;
    let candidates=data.rows||[];
    if(sourceKey==='history'){const last=candidates.at(-1)?.date||'';candidates=[...candidates,...(datasets.extension?.rows||[]).filter(r=>r.date>last)];}
    const valid=candidates.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&['mean','median','volume'].every(k=>Number.isFinite(r[k]))&&(Number.isFinite(r.turnover)||r.turnover===null));
    if(!valid?.length)throw Error('No convertible data');
    all=valid.sort((a,b)=>a.date.localeCompare(b.date));
    if(keepLatest)asOf=all.at(-1).date;
    const eligible=all.filter(r=>r.date>=statStart);
    if(!eligible.some(r=>r.date===asOf))asOf=eligible.at(-1).date;
    $('cb-date').innerHTML=[...eligible].reverse().map(r=>`<option value="${r.date}">${r.date}</option>`).join('');$('cb-date').value=asOf;
    summary();draw();statusText(data.status);
  }
  async function refresh(){
    if(refreshing)return;refreshing=true;$('cb-refresh').disabled=true;
    try{const results=await Promise.allSettled(['convertible-history.json','convertible-data.json','convertible-price-extension.json'].map(async url=>{const response=await fetch(url+'?checked='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(18000)});if(!response.ok)throw Error();return response.json();}));
      for(const [i,result] of results.entries())if(result.status==='fulfilled')datasets[['history','jsl','extension'][i]]=result.value;
      adopt(datasets[sourceKey]);
    }
    catch{if(all.length)statusText('cached');else $('cb-status').textContent='数据暂时无法加载，请点击检查更新重试。';}
    finally{refreshing=false;$('cb-refresh').disabled=false;}
  }
  function bind(){
    $('cb-series').onchange=()=>{sourceKey=$('cb-series').value;asOf='';zoomStart=0;zoomEnd=100;adopt(datasets[sourceKey]);};
    $('cb-stat-window').onchange=()=>{statStart=$('cb-stat-window').value;zoomStart=0;zoomEnd=100;adopt(datasets[sourceKey]);};
    $('cb-date').onchange=()=>{asOf=$('cb-date').value;zoomStart=0;zoomEnd=100;summary();draw();};
    $('cb-reset').onclick=()=>{zoomStart=0;zoomEnd=100;charts[0]?.dispatchAction({type:'dataZoom',start:0,end:100});updateRangeLabels();};
    $('cb-refresh').onclick=refresh;
    $('cb-range-apply').onclick=()=>{
      const from=$('cb-from').value,to=$('cb-to').value;
      if(!from||!to||from>to||from<rows[0].date||to>rows.at(-1).date){$('cb-range-text').textContent='请在已有数据区间内选择起止日期，起始日不能晚于结束日。';return;}
      const l=rows.findIndex(r=>r.date>=from);let h=rows.findLastIndex(r=>r.date<=to);
      if(l<0||h<=l){$('cb-range-text').textContent='请选择至少两个交易日。';return;}
      zoomStart=l/(rows.length-1)*100;zoomEnd=h/(rows.length-1)*100;charts[0]?.dispatchAction({type:'dataZoom',start:zoomStart,end:zoomEnd});updateRangeLabels();
    };
    new ResizeObserver(()=>{if(!$('convertible').hidden)charts.forEach(c=>c.resize());}).observe($('convertible'));
    setInterval(()=>{if(!document.hidden&&!$('convertible').hidden)refresh();},300000);
  }
  window.ConvertibleWater={async render(){
    if(loaded){draw();return;}if(loading)return;loading=true;
    try{bind();const responses=await Promise.all([fetch('convertible-history.json'),fetch('convertible-data.json')]);if(responses.some(r=>!r.ok))throw Error();[datasets.history,datasets.jsl]=await Promise.all(responses.map(r=>r.json()));adopt(datasets[sourceKey]);loaded=true;await refresh();}
    catch{$('cb-status').textContent='数据加载失败，请刷新页面重试。';}finally{loading=false;}
  }};
})();
