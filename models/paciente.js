const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const db = new sqlite3.Database(path.join(__dirname, '..', 'turnos.db'));

// Crear tabla de pacientes si no existe
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS pacientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    apellido TEXT NOT NULL,
    dni TEXT NOT NULL UNIQUE,
    edad INTEGER,
    altura REAL,
    peso REAL,
    telefono TEXT,
    fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP
)`)

    // Crear tabla de notas médicas si no existe
    db.run(`CREATE TABLE IF NOT EXISTS notas_medicas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paciente_id INTEGER,
    fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
    contenido TEXT NOT NULL,
    FOREIGN KEY (paciente_id) REFERENCES pacientes (id)
)`)
});

const Paciente = {
    // Crear nuevo paciente
    crear: (paciente) => {
        return new Promise((resolve, reject) => {
            const { nombre, apellido, dni, edad, altura, peso, telefono } = paciente;
            db.run(
                'INSERT INTO pacientes (nombre, apellido, dni, edad, altura, peso, telefono) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [nombre, apellido, dni, edad, altura, peso, telefono || null],
                function(err) {
                    if (err) reject(err);
                    resolve(this.lastID);
                }
            );
        });
    },

    // Obtener todos los pacientes
    obtenerTodos: () => {
        return new Promise((resolve, reject) => {
            db.all('SELECT * FROM pacientes ORDER BY apellido, nombre', [], (err, rows) => {
                if (err) reject(err);
                resolve(rows);
            });
        });
    },

    // Obtener paciente por ID
    obtenerPorId: (id) => {
        return new Promise((resolve, reject) => {
            db.get('SELECT * FROM pacientes WHERE id = ?', [id], (err, row) => {
                if (err) reject(err);
                resolve(row);
            });
        });
    },

    // Agregar nota médica
    agregarNota: (pacienteId, contenido) => {
        return new Promise((resolve, reject) => {
            db.run(
                'INSERT INTO notas_medicas (paciente_id, contenido) VALUES (?, ?)',
                [pacienteId, contenido],
                function(err) {
                    if (err) reject(err);
                    resolve(this.lastID);
                }
            );
        });
    },

    // Obtener notas médicas de un paciente
    obtenerNotas: (pacienteId) => {
        return new Promise((resolve, reject) => {
            db.all(
                'SELECT * FROM notas_medicas WHERE paciente_id = ? ORDER BY fecha DESC',
                [pacienteId],
                (err, rows) => {
                    if (err) reject(err);
                    resolve(rows);
                }
            );
        });
    },

    // Eliminar paciente y todas sus notas médicas
    eliminar: (pacienteId) => {
        return new Promise((resolve, reject) => {
            db.run('BEGIN TRANSACTION', (err) => {
                if (err) {
                    return reject(err);
                }

                // Primero eliminamos todas las notas médicas del paciente
                db.run('DELETE FROM notas_medicas WHERE paciente_id = ?', [pacienteId], (err) => {
                    if (err) {
                        db.run('ROLLBACK');
                        return reject(err);
                    }

                    // Luego eliminamos al paciente
                    db.run('DELETE FROM pacientes WHERE id = ?', [pacienteId], function(err) {
                        if (err) {
                            db.run('ROLLBACK');
                            return reject(err);
                        }

                        db.run('COMMIT', (err) => {
                            if (err) {
                                db.run('ROLLBACK');
                                return reject(err);
                            }
                            resolve(this.changes > 0);
                        });
                    });
                });
            });
        });
    }
};

module.exports = Paciente;