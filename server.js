const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bodyParser = require('body-parser');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = express();
const port = process.env.PORT || 3000;

// Conectar a la base de datos SQLite
const db = new sqlite3.Database('turnos.db');

// Función para inicializar todo
async function initializeApp() {
    try {
        console.log('Initializing database...');
        await initializeDatabase();
        
        console.log('Initializing admin model...');
        const adminModel = new Admin(db);
        await adminModel.initialize();
        
        console.log('Creating default admin...');
        try {
            await db.run('DELETE FROM admins'); // Limpiar la tabla de admins
            await adminModel.create('admin', 'admin123', 'admin@example.com');
            console.log('Default admin created successfully');
        } catch (error) {
            if (!error.message.includes('UNIQUE constraint failed')) {
                console.error('Error creating default admin:', error);
            }
        }
        
        // Iniciar el servidor una vez que todo esté listo
        app.listen(port, () => {
            console.log(`Server running at http://localhost:${port}`);
        });
    } catch (error) {
        console.error('Error during initialization:', error);
        process.exit(1);
    }
}

// Inicializar la base de datos
async function initializeDatabase() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            try {
                // Tabla de turnos
    db.run(`CREATE TABLE IF NOT EXISTS turnos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nombre TEXT NOT NULL,
        apellido TEXT NOT NULL,
        edad INTEGER NOT NULL,
        sede TEXT NOT NULL,
        motivo TEXT NOT NULL,
        fechaHora DATETIME NOT NULL,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
    )`, (err) => {
        if (err) throw err;
    });

    // Tabla de turnos disponibles
    db.run(`CREATE TABLE IF NOT EXISTS turnos_disponibles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fecha DATETIME NOT NULL,
        sede TEXT NOT NULL,
        disponible BOOLEAN DEFAULT true,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_by INTEGER,
        FOREIGN KEY(created_by) REFERENCES admins(id)
    )`, (err) => {
        if (err) throw err;
    });

    // Tabla de reservas
    db.run(`CREATE TABLE IF NOT EXISTS reservas (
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
    )`, (err) => {
        if (err) throw err;
        resolve();
    });
        } catch (error) {
            reject(error);
        }
    });
});
}

// Importar el modelo Admin
const Admin = require('./models/admin');
const adminModel = new Admin(db);

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Middleware de autenticación
const authenticateAdmin = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
        return res.status(401).json({ error: 'No token provided' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
        req.adminId = decoded.adminId;
        next();
    } catch (error) {
        res.status(401).json({ error: 'Invalid token' });
    }
};

// Rutas de administración
app.post('/api/admin/login', async (req, res) => {
    const { username, password } = req.body;

    try {
        const admin = await adminModel.authenticate(username, password);

        if (!admin) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign(
            { adminId: admin.id },
            process.env.JWT_SECRET || 'your-secret-key',
            { expiresIn: '24h' }
        );

        res.json({ token });
    } catch (error) {
        console.error('Error during login:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Importar rutas de pacientes
const pacientesRoutes = require('./routes/pacientes');

// Rutas de pacientes (protegidas por autenticación)
app.use('/api/admin/pacientes', authenticateAdmin, pacientesRoutes);

// Rutas protegidas de administración
app.post('/api/admin/turnos', authenticateAdmin, async (req, res) => {
    const { fecha, sede } = req.body;

    try {
        const result = await new Promise((resolve, reject) => {
            db.run(
                'INSERT INTO turnos_disponibles (fecha, sede, created_by) VALUES (?, ?, ?)',
                [fecha, sede, req.adminId],
                function(err) {
                    if (err) reject(err);
                    resolve(this.lastID);
                }
            );
        });

        res.json({ id: result, message: 'Turno created successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Ruta para eliminar turno
app.delete('/api/admin/turnos/:id', authenticateAdmin, async (req, res) => {
    const { id } = req.params;

    try {
        await new Promise((resolve, reject) => {
            db.run('DELETE FROM turnos_disponibles WHERE id = ? AND created_by = ?', 
                [id, req.adminId], 
                (err) => {
                    if (err) reject(err);
                    resolve();
                });
        });

        res.json({ message: 'Turno eliminado exitosamente' });
    } catch (error) {
        console.error('Error al eliminar turno:', error);
        res.status(500).json({ error: 'Error al eliminar el turno' });
    }
});

app.get('/api/admin/turnos', authenticateAdmin, async (req, res) => {
    try {
        // Devolver los turnos del admin y, si existe, la reserva relacionada (pendiente o confirmada)
        const turnos = await new Promise((resolve, reject) => {
            const sql = `
                SELECT t.*, 
                       r.id AS reserva_id, r.nombre AS reserva_nombre, r.apellido AS reserva_apellido,
                       r.edad AS reserva_edad, r.motivo AS reserva_motivo, r.estado AS reserva_estado
                FROM turnos_disponibles t
                LEFT JOIN reservas r ON r.turno_id = t.id AND r.estado IN ('pendiente','confirmada')
                WHERE t.created_by = ?
                ORDER BY t.fecha ASC
            `;
            db.all(sql, [req.adminId], (err, rows) => {
                if (err) reject(err);
                resolve(rows);
            });
        });

        res.json(turnos);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Rutas públicas
app.get('/api/turnos/dias-disponibles', (req, res) => {
    const { mes, sede } = req.query;
    
    // Construir las fechas de inicio y fin del mes
    const [year, month] = mes.split('-');
    const startDate = `${mes}-01`;
    const endDate = `${mes}-${new Date(year, month, 0).getDate()}`;
    
    let query = `
        SELECT DISTINCT DATE(fecha) as fecha 
        FROM turnos_disponibles 
        WHERE disponible = 1 
        AND DATE(fecha) BETWEEN DATE(?) AND DATE(?)
    `;
    let params = [startDate, endDate];

    if (sede && sede !== 'todas') {
        query += ' AND sede = ?';
        params.push(sede);
    }

    db.all(query, params, (err, rows) => {
        if (err) {
            console.error('Error al obtener días disponibles:', err);
            return res.status(500).json({ error: 'Error al obtener días disponibles' });
        }
        // Devolver array de fechas en formato YYYY-MM-DD
        const diasDisponibles = rows.map(row => row.fecha);
        res.json(diasDisponibles);
    });
});

app.get('/api/turnos/disponibles', (req, res) => {
    const { sede, fecha } = req.query;
    let query = 'SELECT * FROM turnos_disponibles WHERE disponible = 1';
    let params = [];

    if (sede) {
        query += ' AND sede = ?';
        params.push(sede);
    }

    if (fecha) {
        // Asegurarse de comparar solo la fecha, ignorando la hora
        query += ' AND DATE(fecha) = DATE(?)';
        params.push(fecha);
    }

    query += ' ORDER BY fecha ASC';

    db.all(query, params, (err, rows) => {
        if (err) {
            console.error('Error al obtener turnos:', err);
            return res.status(500).json({ error: 'Error al obtener turnos' });
        }
        res.json(rows);
    });
});

// Ruta para obtener reservas pendientes (Admin)
app.get('/api/admin/reservas', authenticateAdmin, async (req, res) => {
    try {
        const reservas = await new Promise((resolve, reject) => {
            const sql = `
                SELECT r.*, t.fecha, t.sede
                FROM reservas r
                JOIN turnos_disponibles t ON r.turno_id = t.id
                WHERE r.estado = 'pendiente'
                ORDER BY r.fecha_reserva DESC
            `;
            db.all(sql, [], (err, rows) => {
                if (err) reject(err);
                resolve(rows);
            });
        });
        res.json(reservas);
    } catch (error) {
        console.error('Error al obtener reservas:', error);
        res.status(500).json({
            error: 'Error interno del servidor',
            message: 'Error al obtener las reservas pendientes'
        });
    }
});

// Ruta para actualizar estado de reserva (Admin)
app.put('/api/admin/reservas/:id', authenticateAdmin, async (req, res) => {
    const { id } = req.params;
    const { estado, mensaje } = req.body;

    if (!['confirmada', 'rechazada'].includes(estado)) {
        return res.status(400).json({
            error: 'Estado inválido',
            message: 'El estado debe ser "confirmada" o "rechazada"'
        });
    }

    try {
        await new Promise((resolve, reject) => {
            const sql = `
                UPDATE reservas 
                SET estado = ?,
                    mensaje_admin = ?,
                    fecha_actualizacion = CURRENT_TIMESTAMP
                WHERE id = ?
            `;
            db.run(sql, [estado, mensaje || null, id], function(err) {
                if (err) reject(err);
                if (this.changes === 0) {
                    reject(new Error('Reserva no encontrada'));
                }
                resolve();
            });
        });

        res.json({
            success: true,
            message: `Reserva ${estado === 'confirmada' ? 'confirmada' : 'rechazada'} exitosamente`
        });
    } catch (error) {
        console.error('Error al actualizar reserva:', error);
        if (error.message === 'Reserva no encontrada') {
            return res.status(404).json({
                error: 'Reserva no encontrada',
                message: 'La reserva especificada no existe'
            });
        }
        res.status(500).json({
            error: 'Error interno del servidor',
            message: 'Error al actualizar el estado de la reserva'
        });
    }
});

app.post('/api/turnos', async (req, res) => {
    const { nombre, apellido, edad, sede, motivo, fechaHora } = req.body;

    // Validar campos requeridos
    if (!nombre || !apellido || !edad || !sede || !motivo || !fechaHora) {
        return res.status(400).json({
            error: 'Campos incompletos',
            message: 'Por favor, complete todos los campos requeridos',
            details: {
                nombre: !nombre ? 'El nombre es requerido' : null,
                apellido: !apellido ? 'El apellido es requerido' : null,
                edad: !edad ? 'La edad es requerida' : null,
                sede: !sede ? 'La sede es requerida' : null,
                motivo: !motivo ? 'El motivo es requerido' : null,
                fechaHora: !fechaHora ? 'La fecha y hora son requeridas' : null
            }
        });
    }

    try {
        // Verificar si el turno está disponible
        const turnoDisponible = await new Promise((resolve, reject) => {
            db.get(
                `SELECT id, fecha 
                FROM turnos_disponibles 
                WHERE fecha = ? 
                AND sede = ? 
                AND disponible = 1
                AND fecha > datetime('now', 'localtime')`,
                [fechaHora, sede],
                (err, row) => {
                    if (err) reject(err);
                    resolve(row);
                }
            );
        });

        if (!turnoDisponible) {
            return res.status(400).json({
                error: 'Turno no disponible',
                message: 'El turno seleccionado ya no está disponible. Por favor, seleccione otro horario.',
                code: 'TURNO_NO_DISPONIBLE'
            });
        }

        // Guardar el turno y marcarlo como no disponible
        await new Promise((resolve, reject) => {
            db.run('BEGIN TRANSACTION', err => {
                if (err) reject(err);
                resolve();
            });
        });

        try {
            // Insertar en la tabla de reservas
            const reservaId = await new Promise((resolve, reject) => {
                db.run(
                    'INSERT INTO reservas (turno_id, nombre, apellido, edad, motivo) VALUES (?, ?, ?, ?, ?)',
                    [turnoDisponible.id, nombre, apellido, edad, motivo],
                    function(err) {
                        if (err) reject(err);
                        resolve(this.lastID);
                    }
                );
            });

            // Marcar el turno como no disponible
            await new Promise((resolve, reject) => {
                db.run(
                    'UPDATE turnos_disponibles SET disponible = 0 WHERE id = ?',
                    [turnoDisponible.id],
                    err => {
                        if (err) reject(err);
                        resolve();
                    }
                );
            });

            await new Promise((resolve, reject) => {
                db.run('COMMIT', err => {
                    if (err) reject(err);
                    resolve();
                });
            });

            res.json({ message: 'Turno reservado exitosamente' });
        } catch (error) {
            await new Promise((resolve, reject) => {
                db.run('ROLLBACK', err => {
                    if (err) reject(err);
                    resolve();
                });
            });
            throw error;
        }
    } catch (error) {
        console.error('Error al procesar turno:', error);
        
        // Manejar diferentes tipos de errores
        if (error.code === 'SQLITE_CONSTRAINT') {
            return res.status(400).json({
                error: 'Error de validación',
                message: 'No se pudo procesar la reserva debido a un conflicto de datos',
                code: 'VALIDATION_ERROR'
            });
        }
        
        if (error.code === 'SQLITE_BUSY') {
            return res.status(503).json({
                error: 'Servicio temporalmente no disponible',
                message: 'El sistema está ocupado, por favor intente nuevamente en unos segundos',
                code: 'SERVICE_BUSY'
            });
        }
        
        res.status(500).json({
            error: 'Error interno del servidor',
            message: 'Hubo un error al procesar la reserva. Por favor, intente nuevamente.',
            code: 'INTERNAL_ERROR'
        });
    }
});

// Iniciar la aplicación
initializeApp().catch(error => {
    console.error('Failed to initialize app:', error);
    process.exit(1);
});