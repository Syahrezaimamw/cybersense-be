
import 'dotenv/config'
import pg from 'pg'

const { Pool } = pg

const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL tidak ditemukan. Periksa file backend/.env'
  )
}

export const pool = new Pool({
  connectionString: databaseUrl,
  ssl: {
    rejectUnauthorized: process.env.NODE_ENV === 'production'
  },
  connectionTimeoutMillis: 10000,
  max: 5,
  idleTimeoutMillis: 30000
})

// Menguji koneksi database
export async function connectDatabase() {
  try {
    const result = await pool.query('SELECT NOW() AS current_time')

    console.log('Successfully connected to Supabase PostgreSQL.')
    console.log('Database time:', result.rows[0].current_time)

  } catch (error) {
    console.error('Database connection error:', error.message)
    throw error
  }
}
