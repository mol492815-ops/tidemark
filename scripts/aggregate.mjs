const files=['cb_price_cache.csv','cb_amount_cache.csv','cb_balance_cache.csv','cb_basic_info.csv'];
const method='active_quotes_published_balance_v1';
export function csv(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(c===','&&!quoted){row.push(cell);cell='';}else if(c==='\n'&&!quoted){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=c;}
  if(quoted)throw Error('Incomplete CSV');if(row.length||cell){row.push(cell);rows.push(row);}return rows;
}
export function calculate(texts,baseDate,cutoff){
  const [p,a,b,info]=files.map(f=>csv(texts[f]));
  if(p.length!==a.length||p.length!==b.length||JSON.stringify(p[0])!==JSON.stringify(a[0])||JSON.stringify(p[0])!==JSON.stringify(b[0]))throw Error('Source axes differ');
  if(new Set(p[0]).size!==p[0].length)throw Error('Duplicate bonds');
  const ih=info.shift(),code=ih.indexOf('ts_code'),list=ih.indexOf('list_date'),delist=ih.indexOf('delist_date');
  if([code,list,delist].some(x=>x<0))throw Error('Metadata fields missing');
  const basic=new Map(info.map(r=>[r[code],r]));let previous='';const rows=[];
  for(let i=1;i<p.length;i++){
    const date=p[i][0];if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<=previous||a[i][0]!==date||b[i][0]!==date)throw Error('Source dates differ');previous=date;
    if(date<baseDate||date>cutoff)continue;
    if([p[i],a[i],b[i]].some(r=>r.length!==p[0].length))throw Error('Incomplete matrix row');
    const prices=[];let volume=0,amount=0;
    for(let j=1;j<p[0].length;j++){
      const metadata=basic.get(p[0][j]);if(!metadata)throw Error('Missing bond metadata');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(metadata[list]))throw Error('Missing listing date');
      const price=Number(p[i][j]),traded=Number(a[i][j]);
      if(!(price>0&&traded>0&&date>metadata[list]&&(!metadata[delist]||date<metadata[delist])))continue;
      const balance=Number(b[i][j]);if(!(balance>0&&Number.isFinite(balance)))throw Error('Missing published balance');
      prices.push(price);volume+=traded/10000;amount+=balance/10000;
    }
    if(!prices.length)throw Error('Empty day');prices.sort((x,y)=>x-y);const n=prices.length,m=Math.floor(n/2),round=x=>Math.round(x*1e8)/1e8;
    rows.push({date,count:n,mean:round(prices.reduce((x,y)=>x+y,0)/n),median:round(n%2?prices[m]:(prices[m-1]+prices[m])/2),volume:round(volume),amount:round(amount),turnover:round(volume/amount*100)});
  }
  return rows;
}
