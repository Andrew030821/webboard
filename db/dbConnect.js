const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

async function connect() {
  const options = {
    host: process.env.DBHOST,
    port: Number(process.env.DBPORT || 3306),
    user: process.env.DBUSER,
    password: process.env.DBPASSWD,
    database: process.env.DATABASE,
    connectionLimit: 5
  };

  const pool = mysql.createPool(
    process.env.MYSQL_URL || options
  );

  const schema = fs.readFileSync(
    path.join(__dirname, 'schema.mysql.sql'), 'utf8'
  );

  const statements = schema.split(';');

  for (const statement of statements) {
    const sql = statement.trim();

    if (sql.length > 0) {
      await pool.query(sql);
    }
  }

  async function query(sql, params = []) {
    const result = await pool.execute(sql, params);

    if (Array.isArray(result[0])) {
      return { rows: result[0] };
    }

    return { changes: result[0].affectedRows };
  }

  return {
    query: query,
    userTable: '`user`'
  };
}

module.exports = connect;