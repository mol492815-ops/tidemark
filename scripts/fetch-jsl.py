"""AKShare aggregate endpoint, not the potentially truncated individual bond list."""
import json
import sys
import akshare as ak

frame = ak.bond_cb_index_jsl()
data = {key: list(values.values()) for key, values in json.loads(frame.to_json(orient='columns', date_format='iso')).items()}
with open(sys.argv[1], 'w', encoding='utf-8') as stream:
    json.dump({'code': 200, 'data': data}, stream, ensure_ascii=False, allow_nan=False)
