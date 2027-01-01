'use strict';

// Grants or revokes the admin role. The only way to do it: the app has no screen or endpoint for roles.
//
//   node scripts/set-admin.js grant <user-id>
//   node scripts/set-admin.js revoke <user-id>
//
// Takes the numeric account id, never an email: similar addresses must not be confused, and the run log of
// .github/workflows/set-admin.yml is public. The id is in the answer of GET /api/auth/me of that account.
// DB_* come from process.env, like for migrate.js.

const db = require('../db');

const USAGE = 'usage: node scripts/set-admin.js grant|revoke <user-id>';
const USER_ID = /^[1-9][0-9]{0,8}$/;

// -> { ok, message }. ok = the account now has the requested role (also when it already had it).
async function setAdmin(action, id) {
  return db.transaction(async (tx) => {
    // Locks the current admins first, so two revokes at the same time cannot both pass the last-admin check.
    const [admins] = await tx.query(
      "SELECT id FROM users WHERE role = 'admin' ORDER BY id FOR UPDATE",
    );
    const [rows] = await tx.query(
      'SELECT role, email_verified_at IS NOT NULL AS verified FROM users WHERE id = ? FOR UPDATE',
      [id],
    );
    if (rows.length === 0) return { ok: false, message: `refused: no account with id ${id}` };
    const isAdmin = rows[0].role === 'admin';

    if (action === 'grant') {
      if (isAdmin) return { ok: true, message: `account ${id} is already an admin` };
      if (!rows[0].verified) {
        return { ok: false, message: `refused: account ${id} has not verified its email` };
      }
      await tx.query("UPDATE users SET role = 'admin' WHERE id = ?", [id]);
      return { ok: true, message: `account ${id} is now an admin` };
    }

    if (!isAdmin) return { ok: true, message: `account ${id} is not an admin` };
    if (admins.length === 1) {
      return { ok: false, message: `refused: account ${id} is the last admin` };
    }
    await tx.query("UPDATE users SET role = 'user' WHERE id = ?", [id]);
    return { ok: true, message: `account ${id} is no longer an admin` };
  });
}

// Returns the exit code. io is injectable for tests.
async function run(argv, io = { out: console.log, err: console.error }) {
  const [action, id] = argv;
  if (argv.length !== 2 || !['grant', 'revoke'].includes(action) || !USER_ID.test(id)) {
    io.err(USAGE);
    return 2;
  }
  try {
    const result = await setAdmin(action, Number(id));
    (result.ok ? io.out : io.err)(result.message);
    return result.ok ? 0 : 1;
  } catch (error) {
    // MissingConfigError names variables only; anything else may contain the user or host, so code only.
    if (error?.code === 'MISSING_CONFIG') io.err(error.message);
    else io.err(`set-admin failed: ${error?.code || 'UNKNOWN'}`);
    return 1;
  }
}

if (require.main === module) {
  run(process.argv.slice(2)).then(async (code) => {
    process.exitCode = code;
    await db.closePool().catch(() => {}); // the outcome is already known and printed
  });
}

module.exports = { run };
