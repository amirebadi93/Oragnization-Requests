import { reconcileApprovedLeaves } from "./reconcile-leave.mjs";
import { recordSnapshot, invalidateChangedCoverage } from "./coverage.mjs";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function normalize(row) {
  const badge = row.BadgeNumber;
  const time = row.CheckTime;
  if (
    typeof badge !== "string" ||
    !/^-?\d{1,19}$/.test(badge) ||
    BigInt(badge).toString() !== badge
  )
    throw new Error("Invalid BadgeNumber; must be canonical decimal string");
  if (
    typeof time !== "string" ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)
  )
    throw new Error("Invalid CheckTime");
  const instant = new Date(time.replace(" ", "T") + "Z");
  if (
    !Number.isFinite(instant.getTime()) ||
    instant.toISOString().slice(0, 19).replace("T", " ") !== time
  )
    throw new Error("Invalid date");
  const raw = {};
  for (const k of [
    "CheckType",
    "MachineNumber",
    "VerifyMode",
    "Invalid",
    "OriginalCheckType",
    "Source",
  ]) {
    const v = row[k];
    if (v === null && ["Invalid", "OriginalCheckType", "Source"].includes(k))
      raw[k] = null;
    else if (!Number.isInteger(v) || v < -2147483648 || v > 2147483647)
      throw new Error("Invalid " + k);
    else raw[k] = v;
  }
  return {
    badge,
    time,
    key: badge + "|" + time,
    device: String(raw.MachineNumber),
    raw: JSON.stringify(raw),
  };
}
export function importRows(db, rows, snapshot = null) {
  if (!Array.isArray(rows) || rows.length > 1000000)
    throw new Error("Expected array of attendance records");
  const records = rows.map(normalize);
  if (new Set(records.map((r) => r.key)).size !== records.length)
    throw new Error("Duplicate source keys in input");
  const find = db.prepare(
    "SELECT id,user_id,device_id,raw_status FROM attendance_events WHERE source='A5' AND source_event_key=?",
  );
  const user = db.prepare("SELECT id FROM users WHERE punch_id=?");
  const insert = db.prepare(
    "INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,device_id,source,source_event_key,raw_status) VALUES (?,?,?,'unknown',?,'A5',?,?)",
  );
  const update = db.prepare(
    "UPDATE attendance_events SET user_id=?,device_id=?,raw_status=?,imported_at=CURRENT_TIMESTAMP WHERE id=?",
  );
  const result = {
    received: records.length,
    inserted: 0,
    updated: 0,
    unchanged: 0,
    matched: 0,
    unmatched: 0,
  };
  const changedDates=new Set();
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const r of records) {
      const uid = user.get(r.badge)?.id ?? null;
      result[uid === null ? "unmatched" : "matched"]++;
      const old = find.get(r.key);
      if (!old) {
        insert.run(uid, r.badge, r.time, r.device, r.key, r.raw);
        result.inserted++;
        changedDates.add(r.time.slice(0,10));
      } else if (
        old.user_id !== uid ||
        old.device_id !== r.device ||
        old.raw_status !== r.raw
      ) {
        update.run(uid, r.device, r.raw, old.id);
        result.updated++;
        changedDates.add(r.time.slice(0,10));
      } else result.unchanged++;
    }
    invalidateChangedCoverage(db,changedDates);
    recordSnapshot(db,snapshot,rows);
    const revoked=reconcileApprovedLeaves(db);
    if(revoked)result.revokedLeaves=revoked;
    db.prepare(
      "INSERT INTO audit_log(actor_id,action,target) VALUES (NULL,'attendance.import',?)",
    ).run(JSON.stringify(result));
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const input = process.argv[2];
    if (!input)
      throw new Error(
        "Usage: node server/attendance/import.mjs <snapshot.json>",
      );
    const path = resolve(process.env.HR_DB_PATH || "server/data/hr.sqlite");
    if (!existsSync(path))
      throw new Error("HR database not found. Initialize backend first.");
    const rows = JSON.parse(readFileSync(input, "utf8").replace(/^\uFEFF/, ""));
    const db = new DatabaseSync(path);
    try {
      db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000");
      const envelope=Array.isArray(rows)?null:rows;
      if(envelope&&(envelope.version!==1||!envelope.snapshot||!Array.isArray(envelope.rows)))throw new Error("Invalid snapshot envelope");
      console.log(JSON.stringify(importRows(db,envelope?envelope.rows:rows,envelope?.snapshot),null,2));
    } finally {
      db.close();
    }
  } catch (e) {
    console.error("Import failed:", e.message);
    process.exitCode = 1;
  }
}
