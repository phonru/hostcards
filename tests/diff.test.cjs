"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { compare } = require("../diff.js");

const talk = (code, patch = {}) => ({
  code, room: "甲厅", title: "讲题 " + code, speakers: "杨", language: "zh", abstract: "",
  start: "2026-12-28T09:00:00+08:00", end: "2026-12-28T09:30:00+08:00", ...patch
});
const snapshot = (talks, patch = {}) => ({
  event: "example", name: "模拟大会", version: "1", zone: "Asia/Shanghai", talks, ...patch
});
const codes = list => list.map(item => item.code);
const midnight = { start: "2026-12-29T00:10:00+08:00", end: "2026-12-29T00:45:00+08:00" };

function verifyRebuild(before, after) {
  const delta = compare(before, after);
  const stock = new Map(before.talks.map(row => [row.code, [before.name, row]]));
  for (const row of delta.pull) {
    assert.deepEqual(stock.get(row.code), [before.name, row]);
    stock.delete(row.code);
  }
  assert.equal(stock.size, delta.unchanged);
  for (const row of delta.print) {
    assert.equal(stock.has(row.code), false);
    stock.set(row.code, [after.name, row]);
  }
  const full = compare(null, after);
  assert.deepEqual(stock, new Map(full.print.map(row => [row.code, [after.name, row]])));
  return delta;
}

test("旧厅撤回、新厅补印，按完整卡面核对库存", () => {
  const before = snapshot(["A", "B", "C", "D"].map(code => talk(code)));
  const after = snapshot([
    talk("D"), talk("C", { speakers: "杨（Yáng）" }), talk("B", { room: "乙厅" }), talk("E")
  ], { version: "2" });
  const delta = verifyRebuild(before, after);
  assert.deepEqual(delta.pull.map(t => t.code + t.room), ["A甲厅", "B甲厅", "C甲厅"]);
  assert.deepEqual(delta.print.map(t => t.code + t.room), ["B乙厅", "C甲厅", "E甲厅"]);
  assert.equal(delta.unchanged, 1);
  assert.deepEqual(delta.warnings, []);
  assert.deepEqual(delta.changes.map(c => [c.code, c.fields]),
    [["A", []], ["B", ["room"]], ["C", ["speakers"]], ["E", []]]);
  assert.equal(delta.changes[0].new, null);
  assert.equal(delta.changes[3].old, null);
  assert.deepEqual(compare(snapshot([...before.talks].reverse()), snapshot([...after.talks].reverse())), delta);
});

test("首次全印按当地日期、厅、时间、场次号排序，不修改输入", () => {
  const input = Object.freeze([
    talk("X", midnight), talk("C", { room: "B" }), talk("B", { room: "A" }),
    talk("A", { room: "A" }), talk("D", { room: "A", start: "2026-12-28T08:50:00+08:00" })
  ]);
  const first = compare(null, snapshot(input));
  assert.deepEqual(codes(first.print), ["D", "A", "B", "C", "X"]);
  assert.deepEqual(first.warnings, []);
  assert.deepEqual(first.pull, []);
  assert.ok(first.changes.every(c => c.old === null && c.fields.length === 0));
  assert.equal(first.unchanged, 0);
});

test("忽略行序与版号，会名变化时所有留存场次均需重印", () => {
  const before = snapshot([talk("__proto__"), talk("constructor")]);
  const after = snapshot([...before.talks].reverse(), { version: "2" });
  assert.deepEqual(verifyRebuild(before, after),
    { changes: [], pull: [], print: [], unchanged: 2, warnings: [] });
  after.name = "模拟大会（冬季）";
  const delta = verifyRebuild(before, after);
  assert.deepEqual(delta.changes.map(c => c.fields), [["name"], ["name"]]);
});

test("每一处印刷字段变化均计入，含长摘要末字", () => {
  const a = talk("A", { abstract: "文".repeat(12000) });
  const values = { room: "乙厅", start: "2026-12-28T09:05:00+08:00", end: "2026-12-28T09:31:00+08:00",
    title: "新题", speakers: "", language: "en", abstract: a.abstract + "。" };
  for (const [key, value] of Object.entries(values)) {
    const delta = verifyRebuild(snapshot([a]), snapshot([{ ...a, [key]: value }]));
    assert.deepEqual(delta.changes.map(c => c.fields), [[key]]);
  }
});

test("跨午夜移厅按当地日期识别整日和整厅缺失，另报无共同号", () => {
  const before = snapshot([talk("A")]);
  const after = snapshot([talk("A", { room: "乙厅", ...midnight })]);
  const delta = verifyRebuild(before, after);
  assert.deepEqual(delta.changes[0].fields, ["room", "start", "end"]);
  assert.equal(delta.warnings.length, 2);
  assert.match(delta.warnings.join(" "), /2026-12-28/);
  assert.match(delta.warnings.join(" "), /甲厅/);
  const disjoint = verifyRebuild(before, snapshot([talk("B")]));
  assert.equal(disjoint.warnings.length, 1);
  assert.match(disjoint.warnings[0], /共同场次号/);
});

test("拒绝跨活动或跨时区比较，以及任一版的缺号、重号和无效字段", () => {
  const ok = snapshot([talk("A")]);
  assert.throws(() => compare(ok, { ...ok, event: "other" }), /活动/);
  assert.throws(() => compare(ok, { ...ok, zone: "UTC" }), /时区/);
  for (const invalid of [
    undefined, {}, { ...ok, talks: {} }, { ...ok, name: "" }, { ...ok, version: 2 },
    snapshot([null]), snapshot([talk("A"), talk("A")]), snapshot([talk(undefined)]),
    snapshot([talk(" ")]), snapshot([talk(" A")]), snapshot([talk("A B")]), snapshot([talk(0)]),
    ...[{ room: "" }, { title: null }, { speakers: [] }, { language: undefined }, { abstract: 42 },
      { start: "2026-02-30T09:00:00+08:00" }, { start: "2026-12-28T09:00:00" },
      { end: "2026-12-28T09:00:00+08:00" }, { end: "2026-12-28T17:00:00+15:00" }
    ].map(patch => snapshot([talk("A", patch)]))
  ]) {
    assert.throws(() => compare(invalid, ok), TypeError);
    assert.throws(() => compare(ok, invalid), TypeError);
  }
});

test("三个同名讲题，逐一枚举缺席、原厅和次日移厅的所有非空快照组合", () => {
  let possibilities = [[]];
  for (const code of ["A", "B", "C"]) {
    const original = talk(code, { title: "圆桌讨论" });
    const moved = { ...original, room: "乙厅", ...midnight };
    possibilities = possibilities.flatMap(rows => [rows, [...rows, original], [...rows, moved]]);
  }
  const inputs = possibilities.filter(rows => rows.length).map(rows => snapshot(rows));
  assert.equal(inputs.length, 26);
  for (const before of inputs) {
    for (const after of inputs) verifyRebuild(before, after);
  }
});
