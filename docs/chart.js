(() => {
  "use strict";

  const day = 86400000;
  const percentAxis = { low: 0, high: 100, step: 25, ticks: [0, 25, 50, 75, 100] };
  const font = '12px "IBM Plex Mono", Consolas, monospace';

  function groupsFor(data, key, times, gapLimit) {
    const groups = [];
    let group;
    data.forEach((row, index) => {
      if (!Number.isFinite(row[key])) { group = null; return; }
      if (!group || times[index] - times[index - 1] > gapLimit) {
        group = [];
        groups.push(group);
      }
      group.push(index);
    });
    return groups;
  }

  window.drawChart = function drawChart(canvas, rows, options = {}) {
    const { color = "#7657df", tooltip, average = true, weekly = false } = options;
    const yKey = "level", maKey = "ma";
    const data = rows.filter(row => Number.isFinite(row.level) && row.level >= 0 && row.level <= 100
      && Number.isFinite(Date.parse(row.date))).slice().sort((a,b) => a.date.localeCompare(b.date));
    const last = data.length - 1, times = data.map(row => Date.parse(row.date));
    const span = last > 0 ? times[last] - times[0] : 0;
    // Short exchange closures are normal. Longer reporting gaps get separate segments.
    const gapLimit = day * (weekly ? 11 : 8);
    const segments = groupsFor(data, yKey, times, gapLimit);
    const averageSegments = average ? groupsFor(data, maKey, times, gapLimit) : [];
    const axis = percentAxis;
    const pointNumbers = new Intl.NumberFormat("zh-CN", {minimumFractionDigits: 1, maximumFractionDigits: 1});
    const parent = canvas.parentElement, ctx = canvas.getContext("2d");
    let width = 0, height = 0, left = 0, right = 0, top = 0, bottom = 0;
    let selected = -1, frame = 0;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    const description = "历史分位";
    const latestText = last >= 0 ? "最近观测 " + data[last].date + "，" + pointNumbers.format(data[last][yKey]) + "%" + "。" : "当前区间暂无观测。";
    canvas.setAttribute("aria-label", description + "走势。" + latestText + "使用左右方向键查看观测值。");
    Object.assign(canvas.style, {width: "100%", height: "100%", display: "block", touchAction: "pan-y pinch-zoom"});
    if (tooltip) {
      Object.assign(tooltip.style, {position: "absolute", pointerEvents: "none", display: "none"});
      tooltip.hidden = true;
      tooltip.setAttribute("role", "status");
    }
    const xTime = time => span === 0 ? (left + right) / 2 : left + (right - left) * (time - times[0]) / span;
    const xAt = index => xTime(times[index]);
    const yAt = value => bottom - (bottom - top) * (value - axis.low) / (axis.high - axis.low);
    const tickLabel = value => value + "%";

    function dot(index, key, radius, stroke) {
      ctx.beginPath();
      ctx.arc(xAt(index), yAt(data[index][key]), radius, 0, 2 * Math.PI);
      ctx.fillStyle = stroke; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#fff"; ctx.stroke();
    }
    function drawSeries(groups, key, isAverage) {
      const seriesColor = isAverage ? "#43a7a7" : color;
      const fill = ctx.createLinearGradient(0, top, 0, bottom);
      fill.addColorStop(0, color); fill.addColorStop(1, "#ffffff");
      for (const group of groups) {
        if (group.length === 1) { dot(group[0], key, 3, seriesColor); continue; }
        ctx.beginPath();
        for (const [i, index] of group.entries()) {
          if (i === 0) ctx.moveTo(xAt(index), yAt(data[index][key]));
          else ctx.lineTo(xAt(index), yAt(data[index][key]));
        }
        ctx.lineJoin = ctx.lineCap = "round";
        ctx.setLineDash(isAverage ? [5, 4] : []);
        ctx.strokeStyle = seriesColor;
        ctx.lineWidth = isAverage ? 1.6 : 2.4;
        ctx.stroke(); ctx.setLineDash([]);
        if (!isAverage) {
          ctx.lineTo(xAt(group.at(-1)), bottom);
          ctx.lineTo(xAt(group[0]), bottom);
          ctx.closePath(); ctx.fillStyle = fill; ctx.globalAlpha = .12; ctx.fill(); ctx.globalAlpha = 1;
        }
      }
    }
    function paint() {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);
      ctx.font = font; ctx.lineWidth = 1; ctx.textBaseline = "middle";
      if (!data.length) {
        ctx.textAlign = "center"; ctx.fillStyle = "#686575";
        ctx.fillText("此时段暂无观测记录", width / 2, height / 2);
        return;
      }
      ctx.textAlign = "right"; ctx.fillStyle = "#737483";
      for (const tick of axis.ticks) {
        const y = yAt(tick);
        ctx.strokeStyle = "#e2e2eb"; ctx.setLineDash([3,4]);
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
        ctx.fillText(tickLabel(tick), left - 7, y);
      }
      ctx.setLineDash([]); ctx.textBaseline = "top";
      const count = span === 0 ? 1 : Math.min(6, Math.max(2, Math.floor((right - left) / 87)), Math.ceil(span / day) + 1);
      for (let i = 0; i < count; i++) {
        const time = count === 1 ? times[0] : times[0] + span * i / (count - 1);
        const date = new Date(time + day * .5).toISOString().slice(0,10);
        ctx.textAlign = count === 1 ? "center" : i === 0 ? "left" : i === count - 1 ? "right" : "center";
        ctx.fillText(span > 210 * day ? date.slice(0,7).replace("-", "/") : date.slice(5).replace("-", "/"), xTime(time), bottom + 10);
      }
      drawSeries(segments, yKey, false);
      if (average) drawSeries(averageSegments, maKey, true);
      dot(last, yKey, 4, color);
      if (selected >= 0) {
        ctx.strokeStyle = "#9b95aa"; ctx.lineWidth = 1; ctx.setLineDash([3,4]);
        ctx.beginPath(); ctx.moveTo(xAt(selected), top); ctx.lineTo(xAt(selected), bottom); ctx.stroke(); ctx.setLineDash([]);
        dot(selected, yKey, 5, color);
      }
    }
    function tooltipAt(index) {
      if (!tooltip) return;
      tooltip.hidden = index < 0;
      tooltip.style.display = index < 0 ? "none" : "block";
      if (index < 0) return;
      const row = data[index];
      const heading = document.createElement("strong");
      heading.textContent = row.date;
      tooltip.replaceChildren(heading);
      function add(text) {
        const line = document.createElement("div"); line.textContent = text; tooltip.append(line);
      }
      if (options.label && Number.isFinite(row.value)) add(options.label + "　" + row.value.toFixed(3) + " " + options.unit);
      if (options.showPbCount && Number.isInteger(row.pbCount)) add("有效正 PB　" + row.pbCount + " / 100 只");
      add("历史分位　" + pointNumbers.format(row[yKey]) + "%");
      if (row.sampleCount) add("比较样本　" + row.sampleCount.toLocaleString("zh-CN") + " 个收盘日");
      if (average && Number.isFinite(row[maKey])) add("20期均线　" + pointNumbers.format(row[maKey]) + "%");
      if (index > 0 && times[index] - times[index - 1] > gapLimit)
        add("距上次观测 " + Math.round((times[index] - times[index - 1]) / day) + " 天");
      const pr = parent.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
      const x = cr.left - pr.left + xAt(index), y = cr.top - pr.top + yAt(row[yKey]);
      const tw = tooltip.offsetWidth, th = tooltip.offsetHeight;
      const preferred = x + 12 + tw <= parent.clientWidth ? x + 12 : x - tw - 12;
      tooltip.style.left = Math.max(0, Math.min(preferred, parent.clientWidth - tw)) + "px";
      tooltip.style.top = Math.max(0, Math.min(y - th / 2, parent.clientHeight - th)) + "px";
    }
    function select(index) {
      if (selected === index) return;
      selected = index; paint(); tooltipAt(index);
    }
    function size() {
      width = canvas.clientWidth; height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.font = font;
      left = Math.ceil(Math.max(...axis.ticks.map(v => ctx.measureText(tickLabel(v)).width))) + 11;
      right = Math.max(left + 1, width - 8);
      top = 12; bottom = Math.max(top + 1, height - 30);
      paint(); tooltipAt(selected);
    }
    function scheduleSize() { cancelAnimationFrame(frame); frame = requestAnimationFrame(size); }
    function pointer(event) {
      if (!data.length) return;
      const offset = event.clientX - canvas.getBoundingClientRect().left - left;
      const time = times[0] + span * offset / (right - left);
      let lo = 0, hi = last;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] < time) lo = mid + 1; else hi = mid;
      }
      select(lo > 0 && time - times[lo - 1] <= times[lo] - time ? lo - 1 : lo);
    }
    function leave(event) { if (event.pointerType !== "touch") select(-1); }
    function blur() { select(-1); }
    function key(event) {
      if (!data.length) return;
      let next;
      switch (event.key) {
        case "ArrowLeft": next = selected < 0 ? last : Math.max(0, selected - 1); break;
        case "ArrowRight": next = selected < 0 ? 0 : Math.min(last, selected + 1); break;
        case "Home": next = 0; break;
        case "End": next = last; break;
        case "Escape": next = -1; break;
        default: return;
      }
      event.preventDefault(); select(next);
    }
    const events = [["pointermove", pointer], ["pointerdown", pointer], ["pointerleave", leave],
      ["pointercancel", blur], ["blur", blur], ["keydown", key]];
    events.forEach(([name, handler]) => canvas.addEventListener(name, handler));
    const observer = new ResizeObserver(scheduleSize);
    observer.observe(canvas);
    window.addEventListener("resize", scheduleSize);
    size();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      window.removeEventListener("resize", scheduleSize);
      events.forEach(([name, handler]) => canvas.removeEventListener(name, handler));
      if (tooltip) { tooltip.hidden = true; tooltip.style.display = "none"; }
    };
  };
})();
