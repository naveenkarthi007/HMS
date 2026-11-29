const { pool } = require('../../config/db');
const { getPagination, likeParam, Where } = require('../../utils/pagination');

/**
 * Writes an audit log row. Pass `conn` to include it in an open transaction.
 * Audit failures are logged but never break the business operation when used outside a transaction.
 */
async function logAudit({ organisationId = null, userId = null, action, entity, entityId = null, meta = null }, conn) {
  const sql =
    'INSERT INTO audit_logs (organisation_id, user_id, action, entity, entity_id, meta) VALUES (?, ?, ?, ?, ?, ?)';
  const params = [organisationId, userId, action, entity, entityId, meta ? JSON.stringify(meta) : null];
  if (conn) {
    await conn.query(sql, params);
    return;
  }
  try {
    await pool.query(sql, params);
  } catch (err) {
    console.error('[audit] failed to write audit log:', err.message);
  }
}

async function list(query) {
  const pagination = getPagination(query);
  const where = new Where().add("al.action <> 'seed'");
  where.addIf(query.organisationId, 'al.organisation_id = ?', query.organisationId);
  where.addIf(query.entity, 'al.entity = ?', query.entity);
  where.addIf(query.action, 'al.action = ?', query.action);
  if (query.search) {
    const like = likeParam(query.search);
    where.add('(u.name LIKE ? OR u.email LIKE ? OR al.action LIKE ? OR al.entity LIKE ?)', like, like, like, like);
  }

  const FROM = `
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.user_id
    LEFT JOIN organisations o ON o.id = al.organisation_id`;

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${FROM} ${where.toSql()}`, where.params);
  const [rows] = await pool.query(
    `SELECT al.id, al.organisation_id AS organisationId, o.name AS organisationName, o.code AS organisationCode,
            al.user_id AS userId, u.name AS userName, u.email AS userEmail, u.role AS userRole,
            al.action, al.entity, al.entity_id AS entityId, al.meta, al.created_at AS createdAt
       ${FROM}
       ${where.toSql()}
      ORDER BY al.created_at DESC, al.id DESC
      LIMIT ? OFFSET ?`,
    [...where.params, pagination.limit, pagination.offset],
  );
  return { rows, total, pagination };
}

module.exports = { logAudit, list };
