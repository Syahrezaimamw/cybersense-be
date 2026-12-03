import "dotenv/config";
import app from "./app.js";
import { connectDatabase, pool } from "./config/database.js";
import { validateEnv } from "./config/env.js";

import { seedAdmins } from "./scripts/seedsAdmin.js";

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    validateEnv();
    // Menguji koneksi Supabase
    await connectDatabase();

    // Initialize admin accounts
    await seedAdmins();

    // Menjalankan Express setelah database terhubung
    app.listen(PORT, () => {
      console.log(`Backend server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Supabase PostgreSQL connection failed:", error.message);

    await pool.end();
    process.exit(1);
  }
}

startServer();
