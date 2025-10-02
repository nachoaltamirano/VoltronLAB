const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');

class Admin {
    constructor(db) {
        this.db = db;
    }

    async initialize() {
        await this.initTable();
    }

    async initTable() {
        return new Promise((resolve, reject) => {
            const sql = `
                CREATE TABLE IF NOT EXISTS admins (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT UNIQUE NOT NULL,
                    password TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `;
            this.db.run(sql, (err) => {
                if (err) reject(err);
                resolve();
            });
        });
    }

    async create(username, password, email) {
        const hashedPassword = await bcrypt.hash(password, 10);
        return new Promise((resolve, reject) => {
            const sql = 'INSERT INTO admins (username, password, email) VALUES (?, ?, ?)';
            this.db.run(sql, [username, hashedPassword, email], function(err) {
                if (err) reject(err);
                resolve(this.lastID);
            });
        });
    }

    async authenticate(username, password) {
        return new Promise((resolve, reject) => {
            const sql = 'SELECT * FROM admins WHERE username = ?';
            this.db.get(sql, [username], async (err, admin) => {
                try {
                    if (err) return reject(err);
                    if (!admin) return resolve(false);
                    
                    const match = await bcrypt.compare(password, admin.password);
                    if (!match) return resolve(false);
                    
                    resolve(admin);
                } catch (error) {
                    reject(error);
                }
            });
        });
    }
}

module.exports = Admin;