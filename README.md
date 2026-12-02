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

## 本地检查

Node22、Python3.12：`pip install -r requirements.txt`，`node scripts/validate.mjs`，`node scripts/update.mjs`。
静态预览可运行 `python -m http.server 4173 --directory docs`。

旧网站的服务器、账号凭证、托管配置没有复制到本仓库。GitHub Actions只使用仓库自带的短期GITHUB_TOKEN提交数据并部署Pages。
