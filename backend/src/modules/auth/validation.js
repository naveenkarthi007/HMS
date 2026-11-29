const { z } = require('zod');
const { id } = require('../../utils/schemas');

/** Passwords people try first; rejected as new passwords. Compared case-insensitively. */
const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password12',
  'password123',
  'password@123',
  'passw0rd',
  'qwerty123',
  'qwertyuiop',
  'abc12345',
  'abcd1234',
  'admin123',
  'admin@123',
  'welcome1',
  'welcome123',
  'iloveyou1',
  'letmein1',
  'changeme1',
  'student123',
  'student@123',
  'hostel123',
  'hostel@123',
  '12345678a',
  'a12345678',
]);

// bcrypt only uses the first 72 *bytes*; longer (or multi-byte) input would be silently truncated.
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number')
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'This password is too common. Choose another one.');

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(150).email('Enter a valid email'),
  password: z.string().min(1, 'Password is required').max(72, 'Password is too long'),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(72, 'Password is too long'),
    newPassword: password,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });

const viewOrganisationSchema = z.object({
  organisationId: id.nullable(),
});

module.exports = { password, loginSchema, changePasswordSchema, viewOrganisationSchema };
