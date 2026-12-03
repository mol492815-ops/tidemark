import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const docs=new URL('../docs/',import.meta.url);
for(const name of ['convertible-history.json','convertible-data.json']){
 const data=JSON.parse(await readFile(new URL(name,docs),'utf8'));let previous='';
 for(const r of data.rows){assert.match(r.date,/^\d{4}-\d{2}-\d{2}$/);assert(r.date>previous);previous=r.date;for(const k of ['mean','median','volume','amount','count','turnover'])assert(Number.isFinite(r[k])&&r[k]>0);assert(Math.abs(r.volume/r.amount*100-r.turnover)<.06);}
 assert(data.rows.length>200);console.log(name,data.rows.length,data.rows[0].date,data.rows.at(-1).date);
}
const html=await readFile(new URL('index.html',docs),'utf8');assert(html.includes('2022-08-01'));assert(html.includes('2021-01-01'));
const extension=JSON.parse(await readFile(new URL('convertible-price-extension.json',docs),'utf8'));let previous='';
for(const r of extension.rows){assert(r.date>previous);previous=r.date;for(const k of ['mean','median','volume','count'])assert(Number.isFinite(r[k])&&r[k]>0);assert.equal(r.turnover,null);assert.equal(r.amount,null);}
for(const file of ['convertible.js','benchmark.js','data-manager.js'])assert(!/['"]\/api\//.test(await readFile(new URL(file,docs),'utf8')));
console.log('Data, historical windows and project-relative paths validated.');
