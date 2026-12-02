(() => {
  "use strict";

  const pageSize = 15;
  const labels = {
    date: ["date", "tradedate", "日期", "交易日期", "交易日"],

  };
  const number = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const normalizeHeader = value => value.trim().toLowerCase().replace(/[\s_()（）-]/g, "");

  function exportCsv(rows, config = {}) {
    if (!rows.length) return;
    const title = config.label || "微盘水位";
    const unit = config.unit ? `（${config.unit}）` : "";
    const header = `日期,${title}${unit},水位分位(%)`;
    const content = [header, ...rows.map(row => {
      const fields = [row.date, row.value];
      fields.push(Number.isFinite(row.level) ? row.level.toFixed(2) : "");
      return fields.join(",");
    })].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
    const dates = rows.map(row => row.date).sort();
    const link = document.createElement("a");
    link.href = url;
    link.download = `微盘100_${title}_${dates[0]}_${dates.at(-1)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function readCsv(text) {
    const records = [];
    let record = [], token = "", quoted = false, closed = false;
    const endField = () => {
      record.push(token.trim());
      token = "";
      closed = false;
    };
    const endRecord = () => {
      endField();
      if (record.some(Boolean)) records.push(record);
      record = [];
    };
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char !== '"') token += char;
        else if (text[i + 1] === '"') { token += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (char === ",") endField();
      else if (char === "\n" || char === "\r") {
        if (char === "\r" && text[i + 1] === "\n") i++;
        endRecord();
      } else if (char === '"' && !token.trim() && !closed) {
        token = "";
        quoted = true;
      } else {
        if (char === '"' || (closed && char.trim())) throw Error("CSV 引号格式有误，请检查引号与逗号的位置。");
        token += char;
      }
    }
    if (quoted) throw Error("CSV 有未闭合的引号。");
    endRecord();
    return records;
  }

  function dateValue(raw, rowNo) {
    const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw) || /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
    if (match) {
      const iso = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
      const date = new Date(iso + "T00:00:00Z");
      if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso) return iso;
    }
    throw Error(`第 ${rowNo} 行日期无效，请使用 2026-11-19 这样的日期格式。`);
  }

  function positiveNumber(raw, label, rowNo, allowZero = false) {
    const plain = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(raw) ? raw.replace(/,/g, "") : "";
    const parsed = Number(plain);
    if (!plain || !Number.isFinite(parsed) || parsed < 0 || (!allowZero && parsed === 0)) throw Error(`第 ${rowNo} 行的${label}须为${allowZero ? "非负" : "大于零的"}数值。`);
    return parsed;
  }

  async function importCsv(file, config = {}) {
    if (!file || file.size > 5 * 1024 * 1024) throw Error("请选择小于 5 MB 的 CSV 文件。");
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const [headers, ...records] = readCsv(text);
    if (!headers || !records.length) throw Error("CSV 需要表头和至少一条交易记录。");
    const normalized = headers.map(normalizeHeader);
    const metricLabels = [
      "value", "数值", "观测值", config.key, config.label,
      config.label && config.unit ? `${config.label}（${config.unit}）` : ""
    ].filter(Boolean).map(normalizeHeader);
    const aliasesByKey = { date: labels.date, value: metricLabels };
    const indexes = {};
    for (const [key, aliases] of Object.entries(aliasesByKey)) {
      const matches = normalized.flatMap((header, index) => aliases.includes(header) ? [index] : []);
      if (matches.length !== 1) throw Error("CSV 须各含一列日期和数值，或使用英文表头 date,value。");
      indexes[key] = matches[0];
    }
    const unique = new Map();
    for (const [i, fields] of records.entries()) {
      const line = i + 2;
      if (fields.length !== headers.length) throw Error(`第 ${line} 行列数与表头不符。`);
      const row = { date: dateValue(fields[indexes.date], line) };
      const isShare = config.key === "turnover";
      const raw = isShare ? fields[indexes.value].replace(/[%％]$/, "").trim() : fields[indexes.value];
      row.value = positiveNumber(raw, config.label || "数值", line, isShare);
      if (isShare && row.value > 100) throw Error(`第 ${line} 行的成交额占比不能超过 100%。`);
      const prior = unique.get(row.date);
      if (prior && prior.value !== row.value) throw Error(`${row.date} 出现了不同数值，请核对后重新导入。`);
      unique.set(row.date, row);
    }
    return Array.from(unique.values()).sort((a,b) => a.date.localeCompare(b.date));
  }

  function render(container, rows, config = {}) {
    container.replaceChildren();
    const panel = document.createElement("section");
    panel.className = "history-panel";
    panel.innerHTML = `
      <div class="history-heading"><h2>历史数据</h2><button type="button" class="history-export">导出筛选结果</button></div>
      <form class="history-filters">
        <label>起始日期 <input type="date" name="from"></label>
        <label>截止日期 <input type="date" name="to"></label>
        <button type="reset" class="history-reset">重置</button>
      </form>
      <div class="history-error" role="status"></div>
      <div class="history-scroll"><table aria-label="历史水位数据"><thead><tr>
      </tr></thead><tbody></tbody></table></div>
      <div class="history-pagination"><span class="history-count" aria-live="polite"></span><div>
        <button type="button" data-turn="-1">上一页</button><span class="history-page"></span><button type="button" data-turn="1">下一页</button>
      </div></div>`;
    container.append(panel);
    const unit = config.unit ? `（${config.unit}）` : "";
    const columns = ["观测日期", (config.label || "观测值") + unit, "水位分位"];
    const headerRow = panel.querySelector("thead tr");
    for (const column of columns) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = column;
      headerRow.append(th);
    }
    const form = panel.querySelector("form");
    const from = form.elements.from, to = form.elements.to;
    const tbody = panel.querySelector("tbody");
    const ordered = rows.slice().reverse();
    const turns = panel.querySelectorAll("[data-turn]");
    const exportButton = panel.querySelector(".history-export");
    let filtered = ordered, page = 1;
    if (ordered.length) {
      from.min = to.min = from.defaultValue = ordered.at(-1).date;
      from.max = to.max = to.defaultValue = ordered[0].date;
    }
    function showPage() {
      const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
      const first = (page - 1) * pageSize;
      const visible = filtered.slice(first, first + pageSize);
      tbody.replaceChildren();
      for (const row of visible) {
        const tr = tbody.insertRow();
        const level = Number.isFinite(row.level) ? row.level.toFixed(1) + "%" : "—";
        const cells = [row.date, number.format(row.value), level];
        for (const value of cells) tr.insertCell().textContent = value;
      }
      if (!visible.length) {
        const empty = tbody.insertRow().insertCell();
        empty.colSpan = columns.length;
        empty.className = "history-empty";
        empty.textContent = "此日期范围暂无记录";
      }
      panel.querySelector(".history-count").textContent = `共 ${filtered.length.toLocaleString("zh-CN")} 条记录`;
      panel.querySelector(".history-page").textContent = `${page} / ${pages}`;
      turns[0].disabled = page === 1;
      turns[1].disabled = page === pages;
      exportButton.disabled = !filtered.length;
    }
    function filter() {
      const invalid = from.value && to.value && from.value > to.value;
      panel.querySelector(".history-error").textContent = invalid ? "起始日期须早于或等于截止日期。" : "";
      filtered = ordered.filter(row => (!from.value || row.date >= from.value) && (!to.value || row.date <= to.value));
      page = 1;
      showPage();
    }
    form.addEventListener("input", filter);
    form.addEventListener("submit", e => e.preventDefault());
    form.addEventListener("reset", () => queueMicrotask(filter));
    turns.forEach(button => button.addEventListener("click", () => { page += Number(button.dataset.turn); showPage(); }));
    exportButton.addEventListener("click", () => exportCsv(filtered.slice().reverse(), config));
    showPage();
  }

  window.HistoryView = { render, exportCsv, importCsv };
})();
