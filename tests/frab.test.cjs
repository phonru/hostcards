"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { parse } = require("../frab.js");

// Synthetic public Frab export. A post-midnight session can belong to the
// preceding programme day. Never concatenate day.date and item.start.
function entry(overrides = {}) {
  return {
    code: "B1", id: 82, guid: "unstable", room: "甲厅", title: "纸与笔",
    date: "2024-02-29T00:10:00Z", end: "2024-02-29T01:10:00Z", start: "00:10",
    language: "zh", abstract: "<em>原文</em>\n第二行 🎤",
    persons: [{ name: "苏", email: "private@example.invalid" }, { name: "方", avatar: "hidden" }],
    description: "不会印刷", ...overrides
  };
}

function schedule(rooms = { 甲厅: [entry()] }) {
  return { schedule: {
    url: "https://MEET.example:443/spring/", version: "1.0",
    conference: { title: "春会", time_zone_name: "UTC", days: [{ date: "2024-02-28", rooms }] }
  } };
}

const text = overrides => JSON.stringify(schedule({ 甲厅: [entry(overrides)] }));
const rejects = (overrides, reason) => assert.throws(() => parse(text(overrides)), reason);

test("Frab retains just the printable fields, preserving order and the session day", () => {
  assert.deepEqual(parse("\uFEFF" + text()), {
    event: "https://meet.example/spring", version: "1.0", name: "春会", zone: "UTC",
    talks: [{
      code: "B1", room: "甲厅", title: "纸与笔", start: "2024-02-29T00:10:00+00:00",
      end: "2024-02-29T01:10:00+00:00", speakers: "苏 / 方", language: "zh",
      abstract: "<em>原文</em>\n第二行 🎤"
    }]
  });
  assert.deepEqual(parse(text({ id: 94, guid: "changed", attachments: ["picture"] })), parse(text()));
  const empty = parse(text({ persons: [], language: null, abstract: undefined })).talks[0];
  assert.deepEqual([empty.speakers, empty.language, empty.abstract], ["", "", ""]);
});

test("Frab visits every room and day, sorts by code and rejects duplicate or missing codes", () => {
  const input = schedule({ 甲厅: [entry()], 乙厅: [entry({ room: "乙厅", code: "C1" })] });
  input.schedule.conference.days.push({ rooms: { 甲厅: [entry({ code: "A1" })] } });
  assert.deepEqual(parse(JSON.stringify(input)).talks.map(t => t.code), ["A1", "B1", "C1"]);
  input.schedule.conference.days[1].rooms.甲厅[0].code = "C1";
  assert.throws(() => parse(JSON.stringify(input)), /重复/);
  for (const code of [undefined, " ", " A", 13, null]) rejects({ code }, /code/);
});

test("Frab rejects malformed records and incomplete schedules", () => {
  for (const raw of [null, "{", "null", "[]", "{}"]) assert.throws(() => parse(raw), /文本|JSON|对象/);
  for (const rooms of [null, [], {}, { 甲厅: [] }, { 甲厅: {} }, { 甲厅: [null] }]) {
    assert.throws(() => parse(JSON.stringify(schedule(rooms))), /厅|rooms|演讲/);
  }
  for (const url of ["file:///test", "https://user@meet.example", "https://meet.example/x?v=1", "/x/"]) {
    const data = schedule();
    data.schedule.url = url;
    assert.throws(() => parse(JSON.stringify(data)), /url/);
  }
  rejects({ room: "乙厅" }, /room/);
  rejects({ title: null }, /title/);
  rejects({ persons: {} }, /persons/);
  rejects({ persons: [{ email: "private@example.invalid" }] }, /name/);
  rejects({ language: [] }, /language/);
  rejects({ abstract: {} }, /abstract/);
});

test("Frab requires the release, conference identity and complete day structure", () => {
  const data = schedule();
  for (const [target, key] of [
    [data.schedule, "version"], [data.schedule, "url"],
    [data.schedule.conference, "title"], [data.schedule.conference, "time_zone_name"],
    [data.schedule.conference, "days"], [data.schedule.conference.days[0], "rooms"]
  ]) {
    const saved = target[key];
    delete target[key];
    assert.throws(() => parse(JSON.stringify(data)), new RegExp(key));
    target[key] = saved;
  }
  data.schedule.conference.days = [];
  assert.throws(() => parse(JSON.stringify(data)), /没有公开演讲/);
});

test("Frab checks calendar validity and elapsed minutes including offset changes", () => {
  for (const date of ["2023-02-29", "2024-02-30", "2024-13-29", "0000-02-29"]) {
    rejects({ date: date + "T00:10:00Z" }, /日期/);
  }
  for (const time of ["24:00:00Z", "00:20:30Z", "00:10:00", "00:10:00+14:01", "00:10:00-00:00", "00:10:00-04:60"]) {
    rejects({ date: "2024-02-29T" + time }, /date/);
  }
  assert.doesNotThrow(() => parse(text({ end: "2024-03-01T00:10:00Z" })));
  for (const end of ["2024-02-29T00:10:00Z", "2024-02-29T01:00:00+01:00", "2024-03-01T00:11:00Z"]) {
    rejects({ end }, /时长/);
  }
  const repeatedHour = { date: "2026-10-25T02:50:00+02:00", end: "2026-10-25T02:10:00+01:00" };
  assert.equal(parse(text(repeatedHour)).talks[0].start, repeatedHour.date);
});

test("Frab rejects shadowed keys including escaped names, without treating quoted text as keys", () => {
  const input = text({ title: '["code": "A", "code": "B"] \\ " ' });
  assert.doesNotThrow(() => parse(input));
  assert.throws(() => parse(input.replace('"code":', '"cod\\u0065":"A","code":')), /重复/);
  assert.throws(() => parse(input.replace('"甲厅":', '"甲厅":[],"甲厅":')), /重复/);
  assert.throws(() => parse("[".repeat(65) + "]".repeat(65)), /层/);
});

test("Frab limits the number of talks and counts UTF-8 bytes, including non-ASCII text", () => {
  const items = Array.from({ length: 1000 }, (_, i) => entry({ code: String(i) }));
  const data = schedule({ 甲厅: items });
  assert.equal(parse(JSON.stringify(data)).talks.length, 1000);
  items.push(entry());
  assert.throws(() => parse(JSON.stringify(data)), /1000/);
  const raw = text();
  const exact = raw.padEnd(raw.length + 8 * 1024 * 1024 - Buffer.byteLength(raw));
  assert.equal(parse(exact).talks.length, 1);
  assert.throws(() => parse(exact + " "), /8 MiB/);
});

test("Frab exposes a classic script API without CommonJS", () => {
  const context = { URL, TextEncoder };
  vm.runInNewContext(fs.readFileSync(require.resolve("../frab.js"), "utf8"), context);
  assert.equal(context.HostFrab.parse(text()).talks[0].code, "B1");
});
