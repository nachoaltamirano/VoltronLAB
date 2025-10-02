const express = require('express');
const router = express.Router();
const Turno = require('../models/turno');
const { Op } = require('sequelize');

// Ruta para obtener los días que tienen turnos disponibles en un mes específico
router.get('/api/turnos/dias-disponibles', async (req, res) => {
    try {
        const { mes, sede } = req.query;

        // Construir la fecha de inicio y fin del mes
        const [year, month] = mes.split('-');
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0);

        // Construir la consulta base
        let whereClause = {
            fecha: {
                [Op.between]: [startDate, endDate]
            },
            disponible: true
        };

        // Si se especifica una sede, agregar al filtro
        if (sede && sede !== 'todas') {
            whereClause.sede = sede;
        }

        // Obtener todos los turnos disponibles del mes
        const turnos = await Turno.findAll({
            where: whereClause,
            attributes: ['fecha'],
            raw: true
        });

        // Extraer los días únicos
        const diasDisponibles = [...new Set(
            turnos.map(turno => turno.fecha.toISOString().split('T')[0])
        )];

        res.json(diasDisponibles);
    } catch (error) {
        console.error('Error al obtener días disponibles:', error);
        res.status(500).json({ error: 'Error al obtener días disponibles' });
    }
});

module.exports = router;