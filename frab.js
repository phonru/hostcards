(function (root) {
  "use strict";

  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_TALKS = 1000;

  function fail(message) {
    throw new Error(message);
  }

  // JSON.parse silently keeps only the last value for repeated keys. In
  // particular, a repeated room name could erase a whole list of talks.
  function checkKeys(source) {
    const stack = [];
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === "{" || c === "[") {
        if (stack.length >= 64) fail("JSON 层级超过 64 层，请检查日程文件。");
        stack.push(c === "{" ? new Set() : null);
      } else if (c === "}" || c === "]") {
        stack.pop();
      } else if (c === '"') {
        const begin = i;
        while (++i < source.length && source[i] !== '"') {
          if (source[i] === "\\") i++;
        }
        let next = i + 1;
        while (next < source.length && /[ \n\r\t]/.test(source[next])) next++;
        const keys = stack[stack.length - 1];
        if (source[next] === ":" && keys) {
          const key = JSON.parse(source.slice(begin, i + 1));
          if (keys.has(key)) fail("JSON 对象中出现重复字段或重复厅名，请检查文件。");
          keys.add(key);
        }
      }
    }
  }

  function readJSON(text) {
    if (typeof text !== "string") fail("请传入 schedule.json 的文本内容。");
    if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) {
      fail("日程文件超过 8 MiB，请检查是否为公开的 schedule.json。");
    }
    const source = text.replace(/^\uFEFF/, "");
    try {
      checkKeys(source);
      return JSON.parse(source);
    } catch (error) {
      if (error instanceof SyntaxError) fail("无法读取 JSON，请检查文件是否完整、格式是否正确。");
      throw error;
    }
  }

  function object(value, path) {
    if (!value || typeof value !== "object" || Array.isArray(value)) fail(path + " 必须是对象。");
    return value;
  }

  function array(value, path) {
    if (!Array.isArray(value)) fail(path + " 必须是数组。");
    return value;
  }

  function field(value, path, optional = false) {
    if (optional && value == null) return "";
    if (typeof value !== "string") fail(path + " 缺失或不是文本。");
    const cap=path.endsWith('.abstract')?24000:path.endsWith('.title')?640:path.endsWith('.code')?96:2048;
    if (value.length>cap) fail(path+" 字段过长，上限 "+cap+" 个字符。");
    if (path.endsWith('.code')&&/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}]/u.test(value))
      fail(path+" 包含不可见字符。");
    if (!optional&&value&&/^[\p{Default_Ignorable_Code_Point}\p{Cf}\s]+$/u.test(value)) fail(path+" 必须有可见内容。");
    if (!optional && !value.trim()) fail(path + " 不能为空。");
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uD800-\uDFFF]/u.test(value)) {
      fail(path + " 含无效字符。");
    }
    const cleaned=value.trim().replace(/\r\n?/g,"\n");
    return /\.(?:title|name|language)$/.test(path)?cleaned.replace(/[ \t\n]+/g," "):cleaned;
  }

  function eventUrl(value) {
    const raw = field(value, "schedule.url");
    const error = "schedule.url 必须是完整的 HTTP(S) 活动地址，不能含账号、查询参数或片段。";
    if (!/^https?:\/\/[^/]/i.test(raw) || /[?#\\\s]/.test(raw)) fail(error);
    let url;
    try {
      url = new URL(raw);
    } catch {
      fail(error);
    }
    if (url.username || url.password) fail(error);
    return url.href.replace(/\/+$/, "");
  }

  function instant(value, path) {
    const raw = field(value, path);
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00)(Z|[+-](\d{2}):(\d{2}))$/.exec(raw);
    if (!match) fail(path + " 须含时区偏移，秒须为 00，例如 2026-12-28T09:30:00+08:00。");
    const [, local, offset, hours = "00", minutes = "00"] = match;
    const offsetMinutes = Number(hours) * 60 + Number(minutes);
    if (offset === "-00:00" || Number(minutes) > 59 || offsetMinutes > 14 * 60) {
      fail(path + " 的时区偏移无效。");
    }
    // Parsing a nonexistent local calendar day can silently roll into the
    // next month. Check it in UTC before applying the supplied offset.
    const date = new Date(local + "Z");
    if (local.startsWith("0000") || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 19) !== local) fail(path + " 的日期或时刻无效。");
    return local + (offset === "Z" ? "+00:00" : offset);
  }

  function talk(item, room, path, codes) {
    object(item, path);
    const code = field(item.code, path + ".code");
    if (code !== item.code || /\s/.test(code)) fail(path + ".code 不能含空白字符。");
    if (codes.has(code)) fail(path + ".code 重复，无法区分同一投稿的多场演讲。");
    codes.add(code);
    if (field(item.room, path + ".room") !== room) fail(path + ".room 与所在厅名不一致。");
    const start = instant(item.date, path + ".date");
    const end = instant(item.end, path + ".end");
    const elapsed = Date.parse(end) - Date.parse(start);
    if (!(elapsed > 0 && elapsed <= 86400000)) fail(path + " 时长须大于零且不超过 24 小时。");
    const speakers = array(item.persons, path + ".persons").map((person, i) => {
      const key = path + ".persons[" + i + "]";
      return field(object(person, key).name, key + ".name");
    }).join(" / ");
    return {
      code, room, start, end,
      title: field(item.title, path + ".title"),
      speakers,
      language: field(item.language, path + ".language", true),
      abstract: field(item.abstract, path + ".abstract", true)
    };
  }

  function parse(text) {
    const source = object(readJSON(text), "日程文件");
    const schedule = object(source.schedule, "schedule");
    const conference = object(schedule.conference, "schedule.conference");
    const event = eventUrl(schedule.url);
    const name = field(conference.title, "conference.title");
    const zone = field(conference.time_zone_name, "conference.time_zone_name");
    const version = field(schedule.version, "schedule.version");
    if(version.length>256||name.length>240||zone.length>128)fail("活动名称、版本号或时区过长。");
    const talks = [];
    const codes = new Set();
    array(conference.days, "conference.days").forEach((day, i) => {
      const path = "days[" + i + "]";
      const rooms = object(object(day, path).rooms, path + ".rooms");
      Object.entries(rooms).forEach(([label, entries], j) => {
        const key = path + ".rooms 第 " + (j + 1) + " 厅";
        const room = field(label, key + "名称");
        if (room !== label) fail(key + "名称首尾不能含空白字符。");
        array(entries, key).forEach((entry, k) => {
          if (talks.length >= MAX_TALKS) fail("每份日程最多支持 1000 场演讲。");
          talks.push(talk(entry, room, key + " 第 " + (k + 1) + " 场", codes));
        });
      });
    });
    if (!talks.length) fail("日程中没有公开演讲，请检查文件是否完整。");
    talks.sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
    return { event, name, zone, version, talks };
  }

  const api = Object.freeze({ parse });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HostFrab = api;
})(globalThis);
