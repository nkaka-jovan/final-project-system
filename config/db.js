const mysql = require('mysql2/promise');

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'FYP',
  port: Number(process.env.DB_PORT || 3306),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

const pool = mysql.createPool(dbConfig);

/**
 * Fetches all program options joined with their department, ordered cleanly by department then option.
 */
async function getOptionsWithDepartments() {
  const [rows] = await pool.query(`
    SELECT o.OptionCode, o.OptionName, d.DepartmentName
    FROM \`Option\` o
    LEFT JOIN Department d ON d.OptionCode = o.OptionCode
    ORDER BY d.DepartmentName ASC, o.OptionName ASC
  `);
  return rows;
}

module.exports = {
  pool,
  dbConfig,
  getOptionsWithDepartments,
};
