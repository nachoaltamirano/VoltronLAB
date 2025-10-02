const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');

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

module.exports = (db) => {
    const Admin = require('../models/admin');
    const Turno = require('../models/turno');
    const adminModel = new Admin(db);
    const turnoModel = new Turno(db);

    // Login de administrador
    router.post('/login', async (req, res) => {
        try {
            const { username, password } = req.body;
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
            res.status(500).json({ error: error.message });
        }
    });

    // Crear nuevo turno disponible
    router.post('/turnos', authenticateAdmin, async (req, res) => {
        try {
            const { fecha, sede, disponible = true } = req.body;
            const turno = {
                fecha,
                sede,
                disponible,
                created_by: req.adminId
            };
            
            const id = await turnoModel.crear(turno);
            res.json({ id, ...turno });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // Actualizar disponibilidad de turno
    router.put('/turnos/:id', authenticateAdmin, async (req, res) => {
        try {
            const { id } = req.params;
            const { disponible } = req.body;
            
            const updated = await turnoModel.actualizarDisponibilidad(id, disponible, req.adminId);
            if (!updated) {
                return res.status(404).json({ error: 'Turno not found' });
            }
            
            res.json({ message: 'Turno updated successfully' });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // Obtener todos los turnos del admin
    router.get('/turnos', authenticateAdmin, async (req, res) => {
        try {
            const turnos = await turnoModel.obtenerTodos(req.adminId);
            res.json(turnos);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // Obtener reservas pendientes
    router.get('/reservas', authenticateAdmin, async (req, res) => {
        try {
            const reservas = await turnoModel.obtenerReservasPendientes();
            res.json(reservas);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // Actualizar estado de una reserva
    router.put('/reservas/:id', authenticateAdmin, async (req, res) => {
        try {
            const { id } = req.params;
            const { estado, mensaje } = req.body;
            
            if (!['confirmada', 'rechazada'].includes(estado)) {
                return res.status(400).json({ error: 'Estado inválido' });
            }

            const result = await turnoModel.actualizarEstadoReserva(id, estado, mensaje);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // Eliminar turno
    router.delete('/turnos/:id', authenticateAdmin, async (req, res) => {
        try {
            const { id } = req.params;
            const deleted = await turnoModel.eliminar(id, req.adminId);
            
            if (!deleted) {
                return res.status(404).json({ error: 'Turno not found' });
            }
            
            res.json({ message: 'Turno deleted successfully' });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    return router;
};