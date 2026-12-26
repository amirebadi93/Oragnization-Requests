import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';

import {
  validAuthVersion,
  requireAuthVersion,
  nextAuthVersion,
  sessionVersionMatches,
  initializeSessionVersion,
  bindSessionVersion,
  advanceSessionVersion
} from './session-version.mjs';

function fixture() {
  const db = new DatabaseSync(':memory:');

  db.exec(`
    CREATE TABLE sessions(
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    INSERT INTO sessions VALUES ('session-a',1,9999999999999);
    INSERT INTO sessions VALUES ('session-b',1,9999999999999);
  `);

  return db;
}

test('SQL authentication versions reject invalid values', () => {
  for (const value of [
    null, undefined, 0, 1, '', '-1', '01',
    '1.5', '1e3', 'abc', '9223372036854775808'
  ]) {
    assert.equal(validAuthVersion(value), false);
  }

  assert.equal(validAuthVersion('0'), true);
  assert.equal(validAuthVersion('1'), true);
  assert.equal(validAuthVersion('9223372036854775807'), true);

  assert.throws(() => requireAuthVersion(null));
});

test('authentication versions preserve SQL bigint precision', () => {
  assert.equal(
    nextAuthVersion('9007199254740992'),
    '9007199254740993'
  );

  assert.throws(() =>
    nextAuthVersion('9223372036854775807')
  );
});

test('password reset invalidates previous session versions', () => {
  assert.equal(sessionVersionMatches('1','1'), true);
  assert.equal(sessionVersionMatches('1','2'), false);
});

test('account suspension and reactivation cannot restore old sessions', () => {
  assert.equal(sessionVersionMatches('3','4'), false);
  assert.equal(sessionVersionMatches('3','5'), false);
});

test('unversioned SQL sessions fail closed', () => {
  assert.equal(sessionVersionMatches(null,'0'), false);
  assert.equal(sessionVersionMatches(null,null), false);
  assert.equal(sessionVersionMatches(undefined,'0'), false);
});

test('session schema migration is additive and repeatable', () => {
  const db = fixture();

  try {
    initializeSessionVersion(db);
    initializeSessionVersion(db);

    assert.equal(
      db.prepare('SELECT count(*) n FROM sessions').get().n,
      2
    );

    assert.equal(
      db.prepare(
        'SELECT auth_version FROM sessions WHERE token_hash=?'
      ).get('session-a').auth_version,
      null
    );

    assert.equal(
      db.prepare('PRAGMA table_info(sessions)').all()
        .filter(c => c.name === 'auth_version').length,
      1
    );
  } finally {
    db.close();
  }
});

test('new session can bind its SQL authentication version only once', () => {
  const db = fixture();

  try {
    initializeSessionVersion(db);

    bindSessionVersion(db,'session-a','5');

    const row = db.prepare(
      'SELECT auth_version FROM sessions WHERE token_hash=?'
    ).get('session-a');

    assert.equal(row.auth_version,'5');

    assert.throws(() =>
      bindSessionVersion(db,'session-a','6')
    );

    assert.throws(() =>
      bindSessionVersion(db,'missing-session','5')
    );
  } finally {
    db.close();
  }
});

test('password change advances only the authenticated session', () => {
  const db = fixture();

  try {
    initializeSessionVersion(db);

    bindSessionVersion(db,'session-a','5');
    bindSessionVersion(db,'session-b','5');

    assert.equal(
      advanceSessionVersion(db,'session-a','5'),
      '6'
    );

    const a = db.prepare(
      'SELECT auth_version FROM sessions WHERE token_hash=?'
    ).get('session-a');

    const b = db.prepare(
      'SELECT auth_version FROM sessions WHERE token_hash=?'
    ).get('session-b');

    assert.equal(sessionVersionMatches(a.auth_version,'6'),true);
    assert.equal(sessionVersionMatches(b.auth_version,'6'),false);
  } finally {
    db.close();
  }
});

test('stale or deleted sessions cannot be advanced', () => {
  const db = fixture();

  try {
    initializeSessionVersion(db);
    bindSessionVersion(db,'session-a','5');

    assert.throws(() =>
      advanceSessionVersion(db,'session-a','4')
    );

    db.prepare(
      'DELETE FROM sessions WHERE token_hash=?'
    ).run('session-a');

    assert.throws(() =>
      advanceSessionVersion(db,'session-a','5')
    );
  } finally {
    db.close();
  }
});