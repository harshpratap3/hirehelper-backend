import pkg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pkg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

pool.connect()
  .then(() => {
    console.log("Database Connected ✅");
  })
  .catch((err) => {
    console.error("Database Connection Failed ❌", err.message);
  });

export default pool;