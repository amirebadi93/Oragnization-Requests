import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { importRows } from "./import.mjs";
test("A5 import: idempotence, source updates, badge remapping and validation", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
    const r = {
      BadgeNumber: "9007199254740993",
      CheckTime: "2026-12-13 09:00:00",
      CheckType: 0,
      MachineNumber: 2,
      VerifyMode: 0,
      Invalid: null,
      OriginalCheckType: null,
      Source: null,
    };
    assert.equal(importRows(db, [r]).inserted, 1);
    assert.equal(importRows(db, [r]).unchanged, 1);
    assert.equal(importRows(db, [{ ...r, CheckType: 1 }]).updated, 1);
    db.prepare(
      "INSERT INTO users(punch_id,first_name,last_name,email,username,password_hash,role_id) VALUES (?,'Demo','Employee','demo@example.invalid','demo','not-a-real-password',(SELECT id FROM roles WHERE kind='employee' LIMIT 1))",
    ).run(r.BadgeNumber);
    assert.equal(importRows(db, [{ ...r, CheckType: 1 }]).matched, 1);
    assert.equal(importRows(db, [{ ...r, CheckType: 1 }]).unchanged, 1);
    assert.throws(() =>
      importRows(db, [{ ...r, CheckTime: "2026-02-30 09:00:00" }]),
    );
    assert.throws(() => importRows(db, [r, r]));
    const saved = db.prepare("SELECT * FROM attendance_events").all();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].punch_id, r.BadgeNumber);
    assert.equal(saved[0].direction, "unknown");
    assert.ok(saved[0].user_id);
    assert.equal(JSON.parse(saved[0].raw_status).CheckType, 1);
  } finally {
    db.close();
  }
});
