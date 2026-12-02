// Public aggregate series; never replace missing history with interpolation.
const CB_URL='https://www.jisilu.cn/webapi/cb/index_history/';
let cbCache=null;
export function normalizeConvertible(raw, now=new Date()) {
  if(raw.code!==200 || !Array.isArray(raw.data?.price_dt)) throw Error('Invalid convertible response');
  const d=raw.data, china=new Date(now.getTime()+8*3600000), today=china.toISOString().slice(0,10);
  const closed=china.getUTCHours()*60+china.getUTCMinutes()>=1050;
  const fields={mean:'avg_price',median:'mid_price',volume:'volume',turnover:'turnover_rt',count:'count',amount:'amount'};
  for(const f of Object.values(fields))if(!Array.isArray(d[f])||d[f].length!==d.price_dt.length)throw Error('Incomplete convertible series');
  const rows=d.price_dt.map((date,i)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid date');
    const row={date};
    for(const [k,f]of Object.entries(fields)){
      if(typeof d[f][i]!=='number'||!Number.isFinite(d[f][i]))throw Error('Missing convertible metric');
      row[k]=d[f][i];
    }
    if(row.mean<=0||row.median<=0||row.count<1||row.amount<=0||row.volume<0||row.turnover<0||
      Math.abs(row.volume/row.amount*100-row.turnover)>.06)throw Error('Inconsistent convertible units');
    return row;
  }).filter(r=>r.date<today||(r.date===today&&closed)).sort((a,b)=>a.date.localeCompare(b.date));
  if(!rows.length||new Set(rows.map(r=>r.date)).size!==rows.length)throw Error('Empty or duplicate dates');
  return {rows,fetchedAt:now.toISOString()};
}
