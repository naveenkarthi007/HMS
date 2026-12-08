/**
 * Reads the super admin's per-side role switches for an organisation and refuses work for a switched-off side.
 */
const { pool } = require('../config/db');
const AppError = require('./AppError');
const { toggleSelect, isRoleSideEnabled, enabledRoleSides } = require('./roles');

const ROLE_LABELS = {
  boys_hostel_manager: 'boys hostel manager',
  girls_hostel_manager: 'girls hostel manager',
  warden: 'warden',
  mess_manager: 'mess manager',
  caretaker: 'caretaker',
};
const SIDE_LABELS = { male: 'boys’ hostels', female: 'girls’ hostels' };

async function organisationSwitches(organisationId, conn = pool) {
  const [rows] = await conn.query(`SELECT ${toggleSelect('o')} FROM organisations o WHERE o.id = ?`, [organisationId]);
  return rows[0] || {};
}

/** `{ role: ['male', 'female'] }` for the organisation. */
async function roleSidesOf(organisationId, conn = pool) {
  return enabledRoleSides(await organisationSwitches(organisationId, conn));
}

/** 403 ROLE_DISABLED unless `role` is on for `side` (or, with no side, for any side). */
async function assertRoleSideEnabled(organisationId, role, side = null, conn = pool) {
  const org = await organisationSwitches(organisationId, conn);
  if (isRoleSideEnabled(org, role, side)) return;
  const where = side ? ` for ${SIDE_LABELS[side]}` : '';
  throw new AppError(
    403,
    'ROLE_DISABLED',
    `The ${ROLE_LABELS[role] || role} role is not enabled${where} in this organisation`,
  );
}

module.exports = { organisationSwitches, roleSidesOf, assertRoleSideEnabled, SIDE_LABELS };
