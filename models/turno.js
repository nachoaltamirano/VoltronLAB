const sqlite3 = require('sqlite3').verbose();

class Turno {
    constructor(db) {
        this.db = db;
        this.initTable();
    }

    initTable() {
        // Tabla de turnos disponibles
        const sqlTurnos = `
            CREATE TABLE IF NOT EXISTS turnos_disponibles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                fecha DATETIME NOT NULL,
                sede TEXT NOT NULL,
                disponible BOOLEAN DEFAULT true,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                created_by INTEGER,
                FOREIGN KEY(created_by) REFERENCES admins(id)
            )
        `;
        
        // Tabla de reservas con estado y mensajes
        const sqlReservas = `
            CREATE TABLE IF NOT EXISTS reservas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                turno_id INTEGER NOT NULL,
                nombre TEXT NOT NULL,
                apellido TEXT NOT NULL,
                edad INTEGER NOT NULL,
                motivo TEXT NOT NULL,
                fecha_reserva DATETIME DEFAULT CURRENT_TIMESTAMP,
                estado TEXT DEFAULT 'pendiente',
                mensaje_admin TEXT,
                fecha_actualizacion DATETIME,
                FOREIGN KEY(turno_id) REFERENCES turnos_disponibles(id)
            )
        `;
        
        this.db.serialize(() => {
            this.db.run(sqlTurnos);
            this.db.run(sqlReservas);
        });
    }

    crear(turno) {
        return new Promise((resolve, reject) => {
            const sql = `
                INSERT INTO turnos_disponibles (fecha, sede, disponible, created_by)
                VALUES (?, ?, ?, ?)
            `;
            this.db.run(sql, [turno.fecha, turno.sede, true, turno.created_by], function(err) {
                if (err) reject(err);
                resolve({ id: this.lastID, ...turno, disponible: true });
            });
        });
    }

    actualizarDisponibilidad(id, disponible, adminId) {
        return new Promise((resolve, reject) => {
            const sql = `
                UPDATE turnos_disponibles 
                SET disponible = ?, 
                    updated_at = CURRENT_TIMESTAMP 
                WHERE id = ? AND created_by = ?
            `;
            this.db.run(sql, [disponible, id, adminId], function(err) {
                if (err) reject(err);
                resolve(this.changes > 0);
            });
        });
    }

    obtenerPorSede(sede) {
        return new Promise((resolve, reject) => {
            let sql;
            let params;

            if (sede === 'todas') {
                sql = `
                    SELECT * FROM turnos_disponibles 
                    WHERE fecha >= datetime('now', 'localtime')
                    AND disponible = true
                    ORDER BY fecha ASC
                `;
                params = [];
            } else {
                sql = `
                    SELECT * FROM turnos_disponibles 
                    WHERE sede = ? 
                    AND fecha >= datetime('now', 'localtime')
                    AND disponible = true
                    ORDER BY fecha ASC
                `;
                params = [sede];
            }

            this.db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                resolve(rows);
            });
        });
    }

    obtenerTodos(adminId) {
        return new Promise((resolve, reject) => {
            const sql = `
                SELECT * FROM turnos_disponibles 
                WHERE created_by = ?
                ORDER BY fecha ASC
            `;
            this.db.all(sql, [adminId], (err, rows) => {
                if (err) reject(err);
                resolve(rows);
            });
        });
    }

    eliminar(id, adminId) {
        return new Promise((resolve, reject) => {
            const sql = 'DELETE FROM turnos_disponibles WHERE id = ? AND created_by = ?';
            this.db.run(sql, [id, adminId], function(err) {
                if (err) reject(err);
                resolve(this.changes > 0);
            });
        });
    }

    async validarTurno(turnoId) {
        return new Promise((resolve, reject) => {
            const sql = `
                SELECT * FROM turnos_disponibles 
                WHERE id = ? AND disponible = true 
                AND fecha >= datetime('now', 'localtime')
            `;
            this.db.get(sql, [turnoId], (err, row) => {
                if (err) reject(err);
                resolve(row ? true : false);
            });
        });
    }

    async obtenerReservasPendientes() {
        return new Promise((resolve, reject) => {
            const sql = `
                SELECT r.*, t.fecha, t.sede
                FROM reservas r
                JOIN turnos_disponibles t ON r.turno_id = t.id
                WHERE r.estado = 'pendiente'
                ORDER BY r.fecha_reserva DESC
            `;
            this.db.all(sql, [], (err, rows) => {
                if (err) reject(err);
                resolve(rows);
            });
        });
    }

    async actualizarEstadoReserva(reservaId, estado, mensaje) {
        return new Promise((resolve, reject) => {
            const sql = `
                UPDATE reservas 
                SET estado = ?,
                    mensaje_admin = ?,
                    fecha_actualizacion = CURRENT_TIMESTAMP
                WHERE id = ?
            `;
            this.db.run(sql, [estado, mensaje || null, reservaId], function(err) {
                if (err) reject(err);
                if (this.changes === 0) {
                    reject(new Error('Reserva no encontrada'));
                } else {
                    resolve({ success: true, message: 'Estado actualizado correctamente' });
                }
            });
        });
    }

    async reservar(turnoData) {
        return new Promise((resolve, reject) => {
            // Validar datos requeridos
            if (!turnoData.turnoId || !turnoData.nombre || !turnoData.apellido || 
                !turnoData.edad || !turnoData.motivo) {
                reject(new Error('Faltan datos requeridos para la reserva'));
                return;
            }

            this.db.serialize(async () => {
                try {
                    // Iniciar transacción
                    this.db.run('BEGIN TRANSACTION');

                    // Verificar si el turno está disponible
                    const disponible = await this.validarTurno(turnoData.turnoId);
                    if (!disponible) {
                        throw new Error('El turno seleccionado ya no está disponible');
                    }

                    // Crear la reserva
                    const sqlReserva = `
                        INSERT INTO reservas (turno_id, nombre, apellido, edad, motivo)
                        VALUES (?, ?, ?, ?, ?)
                    `;
                    await new Promise((resolve, reject) => {
                        this.db.run(sqlReserva, [
                            turnoData.turnoId,
                            turnoData.nombre,
                            turnoData.apellido,
                            turnoData.edad,
                            turnoData.motivo
                        ], function(err) {
                            if (err) reject(err);
                            resolve(this.lastID);
                        });
                    });

                    // Marcar el turno como no disponible
                    const sqlUpdate = `
                        UPDATE turnos_disponibles 
                        SET disponible = false, 
                            updated_at = CURRENT_TIMESTAMP 
                        WHERE id = ?
                    `;
                    await new Promise((resolve, reject) => {
                        this.db.run(sqlUpdate, [turnoData.turnoId], function(err) {
                            if (err) reject(err);
                            resolve();
                        });
                    });

                    // Confirmar transacción
                    this.db.run('COMMIT');
                    resolve({ success: true, message: 'Turno reservado exitosamente' });

                } catch (error) {
                    // Revertir transacción en caso de error
                    this.db.run('ROLLBACK');
                    reject(error);
                }
            });
        });
    }
}

module.exports = Turno;