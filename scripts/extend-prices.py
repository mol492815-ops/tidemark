"""Independently verified daily price continuation; never invent outstanding balances."""
import concurrent.futures,datetime,hashlib,json,math,pathlib,requests,statistics,sys,threading,time
from akshare.stock.cons import hk_js_decode
from py_mini_racer import MiniRacer
root=pathlib.Path(__file__).resolve().parents[1];docs=root/'docs'
def read(name):return json.loads((docs/name).read_text(encoding='utf-8'))
def save(name,data):
    p=docs/name;tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False),encoding='utf-8');tmp.replace(p)
def fetch(url,params=None):
    for attempt in range(3):
        try:
            r=requests.get(url,params=params,timeout=25);r.raise_for_status();return r
        except requests.RequestException:
            if attempt==2:raise
            time.sleep(1+attempt)
def build_rows(meta,quotes,controls,anchor):
    result=[]
    for control in controls:
        date=control['date'];members=[]
        for m in meta:
            code=m['SECUCODE'];listed=(m.get('LISTING_DATE') or '')[:10];delisted=(m.get('DELIST_DATE') or '')[:10]
            if not listed or listed>=date or (delisted and delisted<=date) or not code.endswith(('.SH','.SZ')):continue
            if code not in quotes:raise ValueError('Missing bond response: '+code)
            bars=[b for b in quotes[code] if str(b['date'])[:10]==date]
            if len(bars)>1:raise ValueError('Duplicate bond date')
            if not bars:continue
            b=bars[0]
            if not all(isinstance(b.get(k),(int,float)) and math.isfinite(b[k]) for k in ['close','volume']):raise ValueError('Invalid daily price or volume')
            if b['close']>0 and b['volume']>0:members.append({'code':code,'close':b['close'],'volume':b['volume']})
        values=[m['close'] for m in members]
        if len(values)!=control['count']:raise ValueError(f'Sample count differs on {date}: {len(values)} vs {control["count"]}')
        mean=round(statistics.mean(values),8);median=round(statistics.median(values),8)
        if abs(mean-control['mean'])>.0011:raise ValueError('Independent mean check failed: '+date)
        if date==anchor['date'] and (abs(mean-anchor['mean'])>.000002 or abs(median-anchor['median'])>.000002 or len(values)!=anchor['count']):raise ValueError('Historical overlap changed')
        # Same market aggregation, but preserve JSL's published 0.01亿元 precision.
        if date==anchor['date'] and abs(control['volume']-anchor['volume'])>.011:raise ValueError('Aggregate amount overlap changed')
        result.append({'date':date,'count':len(values),'mean':mean,'median':median,'volume':control['volume'],'amount':None,'turnover':None,'volumeSource':'JSL public aggregate; 0.01亿元','priceSource':'Sina unadjusted daily close','members':members})
    return result
def main():
    history=read('convertible-history.json');jsl=read('convertible-data.json');extension=read('convertible-price-extension.json')
    # Canonical recomputation always takes precedence when its upstream catches up.
    extension['rows']=[r for r in extension['rows'] if r['date']>history['rows'][-1]['date']]
    anchor=extension['rows'][-1] if extension['rows'] else history['rows'][-1]
    controls=[r for r in jsl['rows'] if r['date']>=anchor['date']]
    now=datetime.datetime.now(datetime.timezone.utc)
    extension['checkedAt']=now.isoformat();extension['status']='current'
    if len(controls)<2:
        save('convertible-price-extension.json',extension);return
    if controls[0]['date']!=anchor['date']:raise ValueError('Independent anchor date unavailable')
    fixture=pathlib.Path(sys.argv[2]) if len(sys.argv)>2 and sys.argv[1]=='--fixture' else None
    meta=[];quotes={};hashes={}
    if fixture:
        meta=json.loads((fixture/'metadata.json').read_text(encoding='utf-8'))
    else:
        params={'reportName':'RPT_BOND_CB_LIST','columns':'SECURITY_CODE,SECUCODE,LISTING_DATE,DELIST_DATE,ACTUAL_ISSUE_SCALE','pageSize':500,'pageNumber':1,'sortColumns':'SECURITY_CODE','sortTypes':'1'}
        for page in range(1,20):
            params['pageNumber']=page;data=fetch('https://datacenter-web.eastmoney.com/api/data/v1/get',params).json()['result'];meta.extend(data['data'])
            if page>=data['pages']:break
        else:raise ValueError('Metadata pagination exceeded limit')
    if len({m['SECUCODE'] for m in meta})!=len(meta):raise ValueError('Duplicate metadata')
    first,last=controls[0]['date'],controls[-1]['date']
    eligible=[m for m in meta if m.get('LISTING_DATE') and m['LISTING_DATE'][:10]<last and (not m.get('DELIST_DATE') or m['DELIST_DATE'][:10]>first) and m['SECUCODE'].endswith(('.SH','.SZ'))]
    local=threading.local()
    def get_quote(m):
        code=m['SECUCODE']
        if fixture:
            raw=(fixture/'sina-daily'/(code+'.json')).read_text(encoding='utf-8');rows=json.loads(raw)['rows']
        else:
            symbol=('sh' if code.endswith('.SH') else 'sz')+code[:6]
            url=f'https://finance.sina.com.cn/realstock/company/{symbol}/hisdata/klc_kl.js?d={now:%Y_%m_%d}'
            raw=fetch(url).text
            if not hasattr(local,'js'):local.js=MiniRacer();local.js.eval(hk_js_decode)
            rows=local.js.call('d',raw.split('=')[1].split(';')[0].replace('"',''))
            time.sleep(.2)
        if not isinstance(rows,list):raise ValueError('Invalid daily response: '+code)
        return code,[r for r in rows if first<=str(r['date'])[:10]<=last],hashlib.sha256(raw.encode()).hexdigest()
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for code,rows,digest in pool.map(get_quote,eligible):quotes[code]=rows;hashes[code]=digest
    computed=build_rows(eligible,quotes,controls,anchor)
    audit={'checkedAt':extension['checkedAt'],'start':first,'end':last,'metadata':eligible,'sourceHashes':hashes,'daily':computed,'checks':['all metadata pages','every candidate response','daily member count vs JSL','daily mean vs JSL','previous mean and standard median exact match'],'balanceStatus':'not independently verified; no continuation of turnover'}
    save('convertible-live-audit.json',audit)
    extension['rows'].extend([{k:v for k,v in r.items() if k!='members'} for r in computed[1:]])
    extension['status']='updated';save('convertible-price-extension.json',extension)
    print(json.dumps({'through':last,'added':len(computed)-1,'metrics':['mean','median','volume'],'turnover':'pending_balance'}))
if __name__=='__main__':
    try:main()
    except Exception as e:
        data=read('convertible-price-extension.json');data.update(checkedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),status='source_error',error=str(e)[:250]);save('convertible-price-extension.json',data);raise
