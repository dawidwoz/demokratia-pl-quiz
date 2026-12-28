'use strict';

// The only module with saved-results SQL (change save-quiz-result, S-04). A saved result is a snapshot:
// the quiz id and title, how many questions were answered, and each party's rounded percent. Answers
// are never passed in or stored. The quiz is referenced without a foreign key on purpose, so a saved
// result survives the quiz or a party being deleted; deleting the user cascades.
// Age arithmetic uses the database clock (NOW()); writes go through db.write()/db.transaction(), which
// never retry.

const db = require('./db');
const config = require('./results-config');

// A result is visible while it is younger than RETENTION_DAYS, whether or not the purge has run.
const NOT_EXPIRED = 'created_at > DATE_SUB(NOW(), INTERVAL ? DAY)';
// The save time travels as epoch seconds: a TIMESTAMP string would be read in Node's own time zone, which
// need not be the database's.
const COLUMNS =
  'id, quiz_id, quiz_title, answered, total, parties_json, UNIX_TIMESTAMP(created_at) AS saved_at';

function isParty(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    Number.isInteger(value.id) &&
    value.id > 0 &&
    typeof value.name === 'string' &&
    (value.percent === null ||
      (Number.isInteger(value.percent) && value.percent >= 0 && value.percent <= 100)) &&
    Number.isInteger(value.counted) &&
    value.counted >= 0
  );
}

// Row -> SavedResult, or null when the stored JSON or date is unusable (such a row is skipped, so one
// damaged row never breaks the whole list).
function toSavedResult(row) {
  let parties;
  try {
    parties = JSON.parse(row.parties_json);
  } catch (_) {
    return null;
  }
  if (!Array.isArray(parties) || !parties.every(isParty)) return null;
  const seconds = Number(row.saved_at); // a string or a number, depending on the server
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return {
    id: row.id,
    quizId: row.quiz_id,
    quizTitle: row.quiz_title,
    savedAt: new Date(seconds * 1000).toISOString(),
    answered: row.answered,
    total: row.total,
    parties: parties.map(({ id, name, percent, counted }) => ({ id, name, percent, counted })),
  };
}

// Saves one result and keeps only the MAX_PER_QUIZ newest (highest id) of this user's results for
// this quiz. The user row is locked first, so two saves of one user run one after the other and can
// never leave more than MAX_PER_QUIZ rows. -> the SavedResult, read back before the commit: if that read
// fails the save is rolled back, so an error never hides a stored result.
async function saveResult({ userId, quizId, quizTitle, answered, total, parties, consentVersion }) {
  // Only these four fields per party are stored, whatever else the caller's objects carry.
  const partiesJson = JSON.stringify(
    parties.map(({ id, name, percent, counted }) => ({ id, name, percent, counted })),
  );
  return db.transaction(async (tx) => {
    await tx.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [inserted] = await tx.query(
      'INSERT INTO saved_results ' +
        '(user_id, quiz_id, quiz_title, answered, total, parties_json, consent_version) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, quizId, quizTitle, answered, total, partiesJson, consentVersion],
    );
    // MySQL/MariaDB refuse LIMIT inside IN (subquery): find the oldest id to keep, then delete below it.
    const [boundary] = await tx.query(
      'SELECT id FROM saved_results WHERE user_id = ? AND quiz_id = ? ' +
        'ORDER BY id DESC LIMIT 1 OFFSET ?',
      [userId, quizId, config.MAX_PER_QUIZ - 1],
    );
    if (boundary.length > 0) {
      await tx.query('DELETE FROM saved_results WHERE user_id = ? AND quiz_id = ? AND id < ?', [
        userId,
        quizId,
        boundary[0].id,
      ]);
    }
    const [rows] = await tx.query(`SELECT ${COLUMNS} FROM saved_results WHERE id = ?`, [
      inserted.insertId,
    ]);
    const saved = rows.length > 0 ? toSavedResult(rows[0]) : null;
    if (!saved) {
      throw Object.assign(new Error('saved result unreadable'), { code: 'SAVED_UNREADABLE' });
    }
    return saved;
  });
}

// -> the user's unexpired results, newest first.
async function listResults(userId) {
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM saved_results WHERE user_id = ? AND ${NOT_EXPIRED} ORDER BY id DESC`,
    [userId, config.RETENTION_DAYS],
  );
  return rows.map(toSavedResult).filter((result) => result !== null);
}

// -> one unexpired result of this user, or null (unknown, someone else's, expired or unreadable).
async function getResult(userId, id) {
  const [rows] = await db.query(
    `SELECT ${COLUMNS} FROM saved_results WHERE id = ? AND user_id = ? AND ${NOT_EXPIRED}`,
    [id, userId, config.RETENTION_DAYS],
  );
  return rows.length > 0 ? toSavedResult(rows[0]) : null;
}

// Deletes one of this user's results. -> true when a row was deleted.
async function deleteResult(userId, id) {
  const [result] = await db.write('DELETE FROM saved_results WHERE id = ? AND user_id = ?', [
    id,
    userId,
  ]);
  return result.affectedRows > 0;
}

// Housekeeping: results older than RETENTION_DAYS.
async function purgeExpired() {
  const [result] = await db.write(
    'DELETE FROM saved_results WHERE created_at <= DATE_SUB(NOW(), INTERVAL ? DAY)',
    [config.RETENTION_DAYS],
  );
  return { results: result.affectedRows };
}

module.exports = { saveResult, listResults, getResult, deleteResult, purgeExpired };
