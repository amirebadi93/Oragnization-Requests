const MAX_VERSION = 9223372036854775807n;

// SQL bigint versions must remain strings to avoid JavaScript
// number precision loss.
export function validAuthVersion(value) {
  return typeof value === 'string'
    && /^(0|[1-9]\d{0,18})$/.test(value)
    && BigInt(value) <= MAX_VERSION;
}

export function requireAuthVersion(value) {
  if (!validAuthVersion(value)) {
    throw Error('Invalid SQL authentication version');
  }
  return value;
}

export function nextAuthVersion(value) {
  const next = BigInt(requireAuthVersion(value)) + 1n;
  return requireAuthVersion(next.toString());
}

export function sessionVersionMatches(stored, current) {
  return validAuthVersion(stored)
    && validAuthVersion(current)
    && stored === current;
}

// Additive migration: preserve existing session records.
// Existing SQL sessions without a version must be rejected.
export function initializeSessionVersion(db) {
  const columns = db.prepare('PRAGMA table_info(sessions)').all();

  if (!columns.length) {
    throw Error('Sessions table is missing');
  }

  const existing = columns.find(c => c.name === 'auth_version');

  if (!existing) {
    db.exec('ALTER TABLE sessions ADD COLUMN auth_version TEXT');
  } else if (existing.type.toUpperCase() !== 'TEXT') {
    throw Error('Unexpected authentication version column type');
  }
}

export function bindSessionVersion(db, tokenHash, version) {
  requireAuthVersion(version);

  const result = db.prepare(
    'UPDATE sessions SET auth_version=? WHERE token_hash=? AND auth_version IS NULL'
  ).run(version, tokenHash);

  if (Number(result.changes) !== 1) {
    throw Error('Session version binding failed');
  }
}

// Only advance the currently authenticated session after
// a successful atomic SQL password change.
export function advanceSessionVersion(db, tokenHash, expected) {
  const next = nextAuthVersion(expected);

  const result = db.prepare(
    'UPDATE sessions SET auth_version=? WHERE token_hash=? AND auth_version=?'
  ).run(next, tokenHash, expected);

  if (Number(result.changes) !== 1) {
    throw Error('Session changed or expired');
  }

  return next;
}