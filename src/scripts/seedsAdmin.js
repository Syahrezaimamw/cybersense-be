
import bcrypt from 'bcryptjs'
import { pool } from '../config/database.js'

const admins = [
  {
    name: 'Syahreza Imam Wahyudi',
    email: process.env.ADMIN_1_EMAIL,
    password: process.env.ADMIN_1_PASSWORD,
  },
  {
    name: 'Admin CyberSense',
    email: process.env.ADMIN_2_EMAIL,
    password: process.env.ADMIN_2_PASSWORD,
  },
]

export async function seedAdmins() {
  console.log('[ADMIN SEEDER] Starting...')

  for (const admin of admins) {
    if (!admin.email || !admin.password) {
      throw new Error('Admin credentials are not configured.')
    }

    const email = admin.email.trim().toLowerCase()

    const existing = await pool.query(
      `SELECT id, role FROM "users" WHERE LOWER(email) = $1 LIMIT 1`,
      [email]
    )

    if (existing.rows.length > 0) {
      console.log(`[ADMIN SEEDER] Account exists: ${email}`)

      // Do not silently promote an existing normal user.
      if (existing.rows[0].role !== 'admin') {
        throw new Error(
          `Email ${email} already belongs to a non-admin account.`
        )
      }

      continue
    }

    const hashedPassword = await bcrypt.hash(admin.password, 12)

    await pool.query(
      `INSERT INTO "users" (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)`,
      [admin.name, email, hashedPassword, 'admin']
    )

    console.log(`[ADMIN SEEDER] Created: ${email}`)
  }

  console.log('[ADMIN SEEDER] Completed.')
}
