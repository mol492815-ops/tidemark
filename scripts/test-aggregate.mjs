import {readFile} from 'node:fs/promises';
import {calculate} from './aggregate.mjs';
import assert from 'node:assert/strict';
const files=['cb_price_cache.csv','cb_amount_cache.csv','cb_balance_cache.csv','cb_basic_info.csv'];
const directory=process.argv[2];
if(directory){const texts={};for(const f of files)texts[f]=await readFile(directory+'/nov30-'+f,'utf8');const rows=calculate(texts,'2026-11-13','2026-11-27');const history=JSON.parse(await readFile(new URL('../docs/convertible-history.json',import.meta.url),'utf8'));assert.equal(rows.length,11);for(const row of rows){const old=history.rows.find(r=>r.date===row.date);for(const key of ['count','mean','median','volume','amount','turnover'])assert(Math.abs(old[key]-row[key])<.000002);}console.log('11 cached public daily rows exactly reproduce archived history.');}
const matrix='date,A,B,C\n2026-11-13,100,110,120\n';
const synthetic={'cb_price_cache.csv':matrix,'cb_amount_cache.csv':matrix,'cb_balance_cache.csv':'date,A,B,C\n2026-11-13,1000,1000,1000\n','cb_basic_info.csv':'ts_code,list_date,delist_date\nA,2020-01-01,\nB,2020-01-01,\nC,2020-01-01,\n'};
assert.equal(calculate(synthetic,'2026-11-13','2026-11-13')[0].median,110);
synthetic['cb_balance_cache.csv']='date,A,B,C\n2026-11-13,1000,,1000\n';
assert.throws(()=>calculate(synthetic,'2026-11-13','2026-11-13'),/Missing published balance/);
console.log('Standard median and missing-balance rejection passed.');
