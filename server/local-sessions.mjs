import { createHash, randomBytes } from 'node:crypto'
import { LocalApiError } from './local-writes.mjs'

function tokenHash(token) {
  if (!/^[\w-]{43}$/.test(token || '')) return null
  return createHash('sha256').update(token).digest()
}

export function createLocalSessions(pool) {
  return {
    async find(token) {
      const hash = tokenHash(token)
      if (!pool || !hash) return null
      const { rows } = await pool.query(`SELECT s.user_id AS "userId", c.email, s.role,
          s.verified_at AS "verifiedAt", isfinite(s.expires_at) AS "hasFixedExpiry"
        FROM aa_local.sessions s
        JOIN aa_local.login_credentials c ON c.user_id = s.user_id
        JOIN aa_local.profiles p ON p.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND p.is_active AND p.role = s.role`, [hash])
      return rows[0] || null
    },

    async create(user, previousToken) {
      const token = randomBytes(32).toString('base64url')
      const { rowCount } = await pool.query(`WITH credential AS (
          SELECT c.user_id FROM aa_local.login_credentials c
          JOIN aa_local.profiles p ON p.id = c.user_id
          WHERE c.user_id = $3 AND c.password_salt = $5 AND p.is_active AND p.role = $4
          FOR SHARE OF c
        ), revoked AS (
          DELETE FROM aa_local.sessions WHERE token_hash = $1 AND EXISTS (SELECT 1 FROM credential)
        )
        INSERT INTO aa_local.sessions (token_hash, user_id, role, expires_at)
        SELECT $2, user_id, $4, 'infinity'::timestamptz FROM credential`,
      [tokenHash(previousToken), tokenHash(token), user.userId, user.role, user.passwordSalt])
      if (!rowCount) throw new LocalApiError(401, 'Las credenciales cambiaron. Vuelve a iniciar sesión.')
      return token
    },

    async removeFixedExpiry(token) {
      const { rowCount } = await pool.query(`UPDATE aa_local.sessions SET expires_at = 'infinity'::timestamptz
        WHERE token_hash = $1 AND expires_at > now()`, [tokenHash(token)])
      return rowCount === 1
    },

    async verify(token) {
      const hash = tokenHash(token)
      if (!hash) return false
      const { rowCount } = await pool.query(`UPDATE aa_local.sessions SET verified_at = now()
        WHERE token_hash = $1 AND expires_at > now()`, [hash])
      return rowCount === 1
    },

    async revoke(token) {
      const hash = tokenHash(token)
      if (pool && hash) await pool.query('DELETE FROM aa_local.sessions WHERE token_hash = $1', [hash])
    },

    async prune() {
      if (pool) await pool.query('DELETE FROM aa_local.sessions WHERE expires_at <= now()')
    },
  }
}
