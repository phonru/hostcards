(function (root) {
  "use strict";

  const cardFields = ["room", "start", "end", "title", "speakers", "language", "abstract"];
  const optional = new Set(["speakers", "language", "abstract"]);
  const timestamp = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/;

  function checkText(record, key, where) {
    if (!record || typeof record !== "object" || Array.isArray(record) ||
        !Object.prototype.hasOwnProperty.call(record, key) || typeof record[key] !== "string" ||
        (!optional.has(key) && !record[key].trim())) {
      throw new TypeError(`${where}的 ${key} 缺失或无效。`);
    }
  }

  function instant(value, where) {
    const time = Date.parse(value);
    // Date.parse can silently roll a February 30 into March.
    const day = value.slice(0, 10);
    if (!timestamp.test(value) || value.startsWith("0000") || value.endsWith("-00:00") ||
        !Number.isFinite(time) ||
        new Date(day).toISOString().slice(0, 10) !== day) {
      throw new TypeError(`${where}日期或时区偏移无效。`);
    }
    return time;
  }

  function index(snapshot, label) {
    for (const key of ["event", "name", "zone", "version"]) checkText(snapshot, key, label);
    if (!Array.isArray(snapshot.talks)) throw new TypeError(`${label}缺少场次列表。`);
    const byCode = new Map();
    for (const [i, talk] of snapshot.talks.entries()) {
      const where = `${label}第 ${i + 1} 场`;
      checkText(talk, "code", where);
      if (/\s/.test(talk.code)) throw new TypeError(`${where}场次号 code 含空白字符。`);
      if (byCode.has(talk.code)) throw new TypeError(`${label}存在重复场次号 code “${talk.code}”。`);
      for (const key of cardFields) checkText(talk, key, where);
      const duration = instant(talk.end, where) - instant(talk.start, where);
      if (duration <= 0 || duration > 86400000) throw new TypeError(`${where}起止时间无效。`);
      byCode.set(talk.code, talk);
    }
    return byCode;
  }

  const date = talk => talk.start.slice(0, 10);
  const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  function dispatchOrder(a, b) {
    return order(date(a), date(b)) || order(a.room, b.room) ||
      Date.parse(a.start) - Date.parse(b.start) || order(a.code, b.code);
  }

  function missing(before, after, key) {
    const current = new Set(after.map(key));
    return [...new Set(before.map(key))].filter(value => !current.has(value)).sort();
  }

  function compare(before, after) {
    const previous = before === null ? new Map() : index(before, "旧版");
    const current = index(after, "新版");
    if (before && before.event !== after.event) throw new Error("两版活动标识不同，无法比较。");
    if (before && before.zone !== after.zone) throw new Error("两版时区不同，无法比较。");

    const changes = [], pull = [], print = [], warnings = [];
    let unchanged = 0, common = 0;
    const codes = new Set([...previous.keys(), ...current.keys()]);
    for (const code of [...codes].sort()) {
      const old = previous.get(code) || null;
      const next = current.get(code) || null;
      const fields = [];
      if (old && next) {
        common++;
        if (before.name !== after.name) fields.push("name");
        for (const key of cardFields) if (old[key] !== next[key]) fields.push(key);
        if (!fields.length) {
          unchanged++;
          continue;
        }
      }
      changes.push({ code, old, new: next, fields });
      if (old) pull.push(old);
      if (next) print.push(next);
    }

    if (before) {
      if (!common) warnings.push("两版没有共同场次号，请核实活动、导出范围和场次号是否一致。");
      const days = missing(before.talks, after.talks, date);
      const rooms = missing(before.talks, after.talks, talk => talk.room);
      const pairs=missing(before.talks,after.talks,t=>JSON.stringify([date(t),t.room]))
        .map(s=>JSON.parse(s)).filter(([d,r])=>!days.includes(d)&&!rooms.includes(r));
      if(pairs.length)warnings.push("新版部分日期缺少原会场，请核实是否漏导。"+pairs.map(([d,r])=>d+' '+r).join('、'));
      const absent=previous.size-common;
      if(common&&absent>=2&&absent*3>=previous.size)warnings.push("新版未列出原日程的 "+absent+" 场，至少占三分之一。请另行核对。");
      if (days.length) warnings.push(`新版缺少整日的场次（${days.join("、")}），请确认已导出全部日期。`);
      if (rooms.length) warnings.push(`新版缺少整厅的场次（${rooms.join("、")}），请确认已导出全部会场。`);
    }
    pull.sort(dispatchOrder);
    print.sort(dispatchOrder);
    return { changes, pull, print, unchanged, warnings };
  }

  const api = Object.freeze({ compare });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HostDiff = api;
})(globalThis);
