# 汐衡 Tidemark

微盘100、自编微盘400与可转债水位观测。静态网站目录为 `docs/`，无登录、无浏览器端密钥。

## 发布

仓库 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**。
然后 Actions → Update data and publish Pages → Run workflow。
网站预期地址：https://mol492815-ops.github.io/tidemark/ （以 Pages 部署成功后的实际链接为准）。

## 更新范围

- 北京时间工作日17:40、20:40、23:40，以及周二至周六08:40检查。Actions排队可能延迟，长期无活动的公开仓库可能暂停定时任务。
- AKShare `bond_cb_index_jsl()` 采集集思录全市场汇总，保留既有历史，不能从近期接口凭空恢复十年数据。字段缺失、单位不一致、历史值修订则拒绝覆盖并记录错误。
- 长期序列保留2017年以来公开逐券复算；每次从不可变来源版本下载4份CSV，记录SHA256，核验上次末日完全一致，并以集思录核验样本数量、均价、成交额后追加连续日期。中位数和换手率不拼接不同口径。
- 微盘页面沿用已有数据及原站公开接口快照，定时同步原站，不承诺脱离原站重新生成每天成分。万得公开数据本来存在缺口，保留原有标示。
- 数据源没有更新就保留已核验数据。`docs/update-status.json` 与 Actions 日志展示错误和最近检查时间。不要把运行成功等同于来源已更新到今天。

## 2026-12-03 独立续算

`scripts/extend-prices.py` 在每次更新后执行。历史CSV未更新时，分页取得东方财富上市退市名单，再以新浪未复权逐券日线续算标准均价和中位价。候选券请求失败、历史末日不一致、每日样本数或均价未通过集思录独立核验，都会拒绝追加整批数据，保留此前有效记录。

`convertible-price-extension.json` 保存独立续算日期。续算成交额取集思录公开全市场汇总（精度0.01亿元），明确标注来源；历史逐券成交额保持原精度。`convertible-live-audit.json` 保存最近一批的每日逐券价格、成交量、元数据、来源摘要与核验说明。价格和成交额独立更新，不再被余额缺失阻止。

尚未核实已披露余额的日期，其长期换手率和当日分位为null，图表不补线，历史分位仅统计有效值。页面另列集思录最新四项指标，但不把其换手率混入长期历史。当原长期CSV补齐时优先采用完整复算记录。

## 本地检查

Node22、Python3.12：`pip install -r requirements.txt`，`node scripts/validate.mjs`，`node scripts/update.mjs`。
静态预览可运行 `python -m http.server 4173 --directory docs`。

旧网站的服务器、账号凭证、托管配置没有复制到本仓库。GitHub Actions只使用仓库自带的短期GITHUB_TOKEN提交数据并部署Pages。
