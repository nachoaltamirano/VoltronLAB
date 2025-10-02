const express = require('express');
const router = express.Router();
const Paciente = require('../models/paciente');

// Obtener todos los pacientes
router.get('/', async (req, res) => {
    try {
        const pacientes = await Paciente.obtenerTodos();
        res.json(pacientes);
    } catch (error) {
        res.status(500).json({ error: 'Error al obtener pacientes' });
    }
});

// Crear nuevo paciente
router.post('/', async (req, res) => {
    try {
        // Validar campos requeridos
        const { nombre, apellido, dni } = req.body;
        if (!nombre || !apellido || !dni) {
            return res.status(400).json({
                error: 'Faltan campos requeridos',
                details: {
                    nombre: !nombre ? 'El nombre es requerido' : null,
                    apellido: !apellido ? 'El apellido es requerido' : null,
                    dni: !dni ? 'El DNI es requerido' : null
                }
            });
        }

        const id = await Paciente.crear(req.body);
        return res.status(201).json({ 
            success: true,
            id, 
            message: 'Paciente creado exitosamente' 
        });
    } catch (error) {
        console.error('Error al crear paciente:', error);
        if (error.message.includes('UNIQUE constraint failed')) {
            return res.status(400).json({ error: 'Ya existe un paciente con ese DNI' });
        } else {
            return res.status(500).json({ error: 'Error al crear paciente', details: error.message });
        }
    }
});

// Obtener un paciente específico con sus notas
router.get('/:id', async (req, res) => {
    try {
        const paciente = await Paciente.obtenerPorId(req.params.id);
        if (!paciente) {
            return res.status(404).json({ error: 'Paciente no encontrado' });
        }
        const notas = await Paciente.obtenerNotas(req.params.id);
        res.json({ paciente, notas });
    } catch (error) {
        res.status(500).json({ error: 'Error al obtener paciente' });
    }
});

// Agregar nota médica
router.post('/:id/notas', async (req, res) => {
    try {
        const notaId = await Paciente.agregarNota(req.params.id, req.body.contenido);
        res.json({ id: notaId, message: 'Nota agregada exitosamente' });
    } catch (error) {
        res.status(500).json({ error: 'Error al agregar nota' });
    }
});

// Eliminar paciente y sus notas médicas
router.delete('/:id', async (req, res) => {
    try {
        const eliminado = await Paciente.eliminar(req.params.id);
        if (eliminado) {
            res.json({ message: 'Paciente eliminado exitosamente' });
        } else {
            res.status(404).json({ error: 'Paciente no encontrado' });
        }
    } catch (error) {
        console.error('Error al eliminar paciente:', error);
        res.status(500).json({ error: 'Error al eliminar paciente' });
    }
});

module.exports = router;