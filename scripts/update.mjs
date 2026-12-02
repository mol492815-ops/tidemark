import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {calculate} from './aggregate.mjs';
import {normalizeConvertible} from './normalize.mjs';
const root=new URL('../',import.meta.url), docs=new URL('docs/',root);
const read=async name=>JSON.parse(await readFile(new URL(name,docs),'utf8'));
async function save(name,value){const url=new URL(name,docs),tmp=new URL(name+'.tmp',docs);await writeFile(tmp,JSON.stringify(value));await rename(tmp,url);}
const now=new Date(),checkedAt=now.toISOString(),cutoff=new Date(now.getTime()-9.5*3600000).toISOString().slice(0,10);
const report={checkedAt,cutoff,errors:[],sources:{}};
async function get(url,json=true){let error;for(let i=0;i<3;i++)try{const r=await fetch(url,{headers:{'User-Agent':'Tidemark-public-data','Accept':'application/json'},signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error('HTTP '+r.status);return json?await r.json():await r.text();}catch(e){error=e;}throw error;}
const history=await read('convertible-history.json'),recent=await read('convertible-data.json');
let fresh=false;
try{
  const rawPath=new URL('../jsl-raw.json',import.meta.url);
  execFileSync(process.env.PYTHON||'python',[fileURLToPath(new URL('fetch-jsl.py',import.meta.url)),fileURLToPath(rawPath)],{timeout:180000,stdio:'pipe'});
  const normalized=normalizeConvertible(JSON.parse(await readFile(rawPath,'utf8')),now);
  const map=new Map(recent.rows.map(r=>[r.date,r]));
  for(const row of normalized.rows){const old=map.get(row.date);if(old&&['mean','median','volume','amount','turnover','count'].some(k=>Math.abs(old[k]-row[k])>0.000001))throw Error('JSL historical revision on '+row.date+'; review required');map.set(row.date,row);}
  recent.rows=[...map.values()].sort((a,b)=>a.date.localeCompare(b.date));recent.fetchedAt=checkedAt;recent.status='live';
  await save('convertible-data.json',recent);fresh=true;report.sources.jsl={status:'checked',through:recent.rows.at(-1).date};
}catch(e){const message=e.stderr?String(e.stderr).trim().split(/\r?\n/).at(-1):e.message;report.errors.push('JSL: '+message);report.sources.jsl={status:'source_error',through:recent.rows.at(-1).date};}
const anchor=history.rows.at(-1),expected=recent.rows.filter(r=>r.date>anchor.date&&r.date<=cutoff);
let accepted=[],revision=history.revision,hashes={};
try{
  if(!fresh)throw Error('Fresh independent JSL check unavailable');
  const repo='ericxuzhesheng/Convertible-Bond-Pricing-Research';
  const head=await get('https://api.github.com/repos/'+repo+'/commits/main');
  if(!/^[a-f0-9]{40}$/.test(head.sha))throw Error('Invalid source revision');
  if(expected.length){
    const texts={};
    for(const file of ['cb_price_cache.csv','cb_amount_cache.csv','cb_balance_cache.csv','cb_basic_info.csv']){texts[file]=await get('https://raw.githubusercontent.com/'+repo+'/'+head.sha+'/backtest/'+file,false);hashes[file]=createHash('sha256').update(texts[file]).digest('hex');}
    const computed=calculate(texts,anchor.date,cutoff),overlap=computed.find(r=>r.date===anchor.date);
    if(!overlap||['mean','median','volume','amount','turnover','count'].some(k=>Math.abs(overlap[k]-anchor[k])>.000002))throw Error('Historical anchor changed; review required');
    const map=new Map(computed.map(r=>[r.date,r])),candidate=[];
    for(const control of expected){const row=map.get(control.date);if(!row)break;if(row.count!==control.count||Math.abs(row.mean-control.mean)>.0011||Math.abs(row.volume-control.volume)>.011)throw Error('Independent check failed: '+row.date);candidate.push(row);}
    accepted=candidate;revision=head.sha;
  }
  history.rows.push(...accepted);
  if(accepted.length){history.revision=revision;history.sourceUrl='https://github.com/'+repo+'/tree/'+revision+'/backtest';history.audit.extensions??=[];history.audit.extensions.push({revision,sha256:hashes,from:accepted[0].date,through:accepted.at(-1).date,days:accepted.length});}
  report.sources.history={status:expected.length>accepted.length?'waiting_source':'checked',through:history.rows.at(-1).date,added:accepted.length};
}catch(e){report.errors.push('History: '+e.message);report.sources.history={status:'source_error',through:anchor.date,added:0};}
history.update={checkedAt,...report.sources.history,pending:expected.filter(r=>r.date>history.rows.at(-1).date).map(r=>r.date),revision,hashes};
history.audit.last_date=history.rows.at(-1).date;history.audit.observations=history.rows.length;history.audit.since_2021=history.rows.filter(r=>r.date>='2021-01-01').length;
await save('convertible-history.json',history);await save('convertible-history-audit.json',history.audit);
// Preserve the original microcap calculation; mirror only its public saved records.
for(const [endpoint,file] of [['history','micro100-live.json'],['custom400','micro400-live.json'],['wind400','wind400-live.json']]){
  const key=endpoint==='history'?'micro100':endpoint;
  try{const data=await get('https://microcap-tidemark-cn.givingmill3.chatgpt.site/api/'+endpoint);if(endpoint==='wind400'){if(!['daily','weekly','pool'].every(k=>Array.isArray(data[k])))throw Error('Invalid Wind snapshot');}else if(!Array.isArray(data.rows)||!data.rows.length||data.rows.some(r=>!/^\d{4}-\d{2}-\d{2}$/.test(r.date)))throw Error('Invalid microcap snapshot');data.note='同步原站公开记录；此任务不重新计算微盘成分。';await save(file,data);report.sources[key]={status:'mirrored'};}catch(e){report.sources[key]={status:'source_error'};report.errors.push(endpoint+': '+e.message);}
}
await save('update-status.json',report);
console.log(JSON.stringify(report,null,2));
if(report.errors.length)process.exitCode=1;
