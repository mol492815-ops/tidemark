(() => {
  "use strict";

  const keys = ["pb", "size", "turnover"];
  const storageKey = (layer, key) => `tidemark.micro100.v1.${layer}.${key}`;
  const sharedCacheKey = "tidemark.micro100.shared.v1";
  const byId = id => document.getElementById(id);
  const sortedMerge = (...groups) => {
    const byDate = new Map();
    for (const group of groups) for (const row of group) byDate.set(row.date, row);
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  };

  function validDate(date) {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  }

  function validRow(key, row) {
    if (!row || !validDate(row.date)) return false;
    if (!Number.isFinite(row.value)) return false;
    return key === "turnover" ? row.value >= 0 && row.value <= 100 : row.value > 0;
  }

  function readSaved(layer, key) {
    try {
      const records = JSON.parse(localStorage.getItem(storageKey(layer, key)));
      return Array.isArray(records) && records.every(row => validRow(key, row)) ? records : [];
    } catch { return []; }
  }

  function startDataManager({ config, selected, onChange }) {
    const dialog = byId("data-dialog");
    const kind = byId("import-kind"), file = byId("file");
    const notice = byId("notice"), summary = byId("sync-desc");
    const sync = byId("sync"), reset = byId("reset"), pick = byId("pick-file");
    const baked = Object.fromEntries(keys.map(key => [key, config[key].source.rows]));
    const legacy = {}, local = {};
    const offline = location.protocol === "file:";
    const bakedDate = keys.map(key => baked[key].at(-1)?.date || "").sort()[0];
    let shared, sharedContent, lastRequest = 0;
    let importing = false, syncing = false;

    function notify(changed) {
      const groups = {};
      for (const key of changed) {
        const cloud = shared ? shared.rows.map(row => ({...row, value: row[key]})) : [];
        groups[key] = sortedMerge(shared ? [] : legacy[key], baked[key], cloud, local[key]);
      }
      onChange(groups, shared);
    }

    function displayImport() {
      const key = kind.value;
      const metric = config[key];
      byId("format-tip").textContent = `CSV 表头为 date,value，数值单位为${metric.unit}。` + (key === "turnover" ? "填写 1.02 表示 1.02%。" : "");
      reset.hidden = !local[key].length;
      reset.disabled = importing;
    }

    function readShared(data) {
      if (!Array.isArray(data?.rows)) throw Error("共享历史记录格式有误");
      const dates = new Set();
      for (const row of data.rows) {
        if (!row || !validDate(row.date) || dates.has(row.date) || row.count !== 100 ||
            !Number.isInteger(row.pbCount) || row.pbCount < 1 || row.pbCount > 100 ||
            !keys.every(key => validRow(key, {date: row.date, value: row[key]}))) {
          throw Error("共享记录未通过完整性检查");
        }
        dates.add(row.date);
      }
      const snapshot = {rows: [...data.rows].sort((a, b) => a.date.localeCompare(b.date))};
      const members = data.latestMembers;
      if (Array.isArray(members) && members.length === 100 && validDate(data.latestMemberDate) &&
          (dates.has(data.latestMemberDate) || data.latestMemberDate === bakedDate) &&
          members.every(m => typeof m?.code === "string" && typeof m.name === "string" &&
            Number.isFinite(m.size) && m.size > 0) && new Set(members.map(m => m.code)).size === 100) {
        snapshot.latestMemberDate = data.latestMemberDate;
        snapshot.latestMembers = members;
      }
      return snapshot;
    }

    async function checkUpdates() {
      if (syncing || offline) return;
      syncing = true;
      lastRequest = Date.now();
      sync.disabled = true;
      sync.textContent = "正在检查…";
      summary.textContent = "正在读取云端共享历史。";
      try {
        const response = await fetch("micro100-live.json", {signal: AbortSignal.timeout(25000), cache: "no-store"});
        if (!response.ok) throw Error("暂时无法连接云端历史库");
        const data = await response.json();
        const snapshot = readShared(data);
        const content = JSON.stringify(snapshot);
        let cacheNote = "";
        if (content !== sharedContent) {
          shared = snapshot;
          sharedContent = content;
          try { localStorage.setItem(sharedCacheKey, content); }
          catch { cacheNote = " 浏览器无法保存离线副本。"; }
          notify(keys);
        }
        const date = [bakedDate, snapshot.rows.at(-1)?.date || ""].sort().at(-1);
        summary.textContent = `已同步公共看板，最近收盘日为 ${date}。` +
          (typeof data.note === "string" && data.note ? " " + data.note : "") + cacheNote;
      } catch (error) {
        const date = [bakedDate, shared?.rows.at(-1)?.date || ""].sort().at(-1);
        summary.textContent = `本次未能同步云端历史。已载入的公共收盘记录截至 ${date}。`;
      } finally {
        syncing = false;
        sync.disabled = false;
        sync.textContent = "检查数据更新";
      }
    }

    async function importFile() {
      const choice = file.files[0];
      if (!choice || importing) return;
      const key = kind.value;
      importing = true;
      kind.disabled = pick.disabled = reset.disabled = true;
      notice.textContent = "正在校验记录…";
      try {
        const rows = await window.HistoryView.importCsv(choice, config[key]);
        const today = new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
        if (rows.some(row => row.date > today)) throw Error("文件包含未来日期，请检查观测日期。");
        const next = sortedMerge(local[key], rows.map(row => ({ ...row, local: true })));
        try { localStorage.setItem(storageKey("local", key), JSON.stringify(next)); }
        catch { throw Error("浏览器无法保存导入记录，请允许本地存储或释放空间后重试。"); }
        local[key] = next;
        notify([key]);
        notice.textContent = `已导入 ${rows.length} 条${config[key].label}记录，历史水位已重新计算。`;
      } catch (error) { notice.textContent = error.message; }
      finally {
        importing = false;
        kind.disabled = pick.disabled = false;
        file.value = "";
        displayImport();
      }
    }

    for (const key of keys) {
      legacy[key] = readSaved("live", key);
      local[key] = readSaved("local", key);
      kind.add(new Option(config[key].label, key));
    }
    try {
      shared = readShared(JSON.parse(localStorage.getItem(sharedCacheKey)));
      sharedContent = JSON.stringify(shared);
    } catch { /* Historical snapshots or local imports can still be displayed. */ }
    if (shared || keys.some(key => legacy[key].length || local[key].length)) notify(keys);
    byId("manage").addEventListener("click", () => {
      if (!importing) {
        kind.value = selected();
        notice.textContent = "";
        displayImport();
      }
      if (!dialog.open) dialog.showModal();
    });
    byId("close-dialog").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
    kind.addEventListener("change", () => { displayImport(); notice.textContent = ""; });
    pick.addEventListener("click", () => file.click());
    file.addEventListener("change", importFile);
    reset.addEventListener("click", () => {
      const key = kind.value;
      if (importing || !local[key].length) return;
      if (!window.confirm(`清除当前浏览器导入的 ${local[key].length} 条${config[key].label}记录？清除后显示来源数据。`)) return;
      try { localStorage.removeItem(storageKey("local", key)); }
      catch { notice.textContent = "浏览器未能清除本地记录，请再次尝试。"; return; }
      local[key] = [];
      notify([key]);
      displayImport();
      notice.textContent = `已清除${config[key].label}的本地导入记录。`;
    });
    sync.addEventListener("click", checkUpdates);
    displayImport();
    if (offline) {
      summary.textContent = "本地文件展示已保存的记录。打开线上看板或桌面入口即可同步云端历史。";
      sync.disabled = true;
    } else {
      checkUpdates();
      const poll = () => {
        if (document.visibilityState === "visible" && Date.now() - lastRequest >= 60000) checkUpdates();
      };
      window.setInterval(poll, 5 * 60 * 1000);
      document.addEventListener("visibilitychange", poll);
      window.addEventListener("online", checkUpdates);
    }
  }

  window.startDataManager = startDataManager;
})();
