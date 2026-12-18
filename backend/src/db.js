const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

// Asegura que exista la carpeta backend/data
const dataDir = path.resolve(__dirname, '../data');
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'rutasegura.db');
const db = new Database(dbPath);

// Modo WAL para mejor concurrencia entre módulos
db.pragma('journal_mode = WAL');

// Tabla principal de reportes ciudadanos
db.exec(`
  CREATE TABLE IF NOT EXISTS reportes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL,
    descripcion TEXT DEFAULT '',
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    foto TEXT,
    gravedad TEXT,
    verificado INTEGER NOT NULL DEFAULT 0,
    fecha TEXT NOT NULL
  )
`);

module.exports = db;
