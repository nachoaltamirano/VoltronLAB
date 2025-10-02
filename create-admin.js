const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const path = require('path');

const db = new sqlite3.Database('turnos.db');
const Admin = require('./models/admin');

async function createDefaultAdmin() {
    const adminModel = new Admin(db);
    
    try {
        // Crear admin por defecto
        const defaultAdmin = {
            username: 'admin',
            password: 'voltron2024',  // Cambiar esta contraseña
            email: 'admin@voltronlab.com'
        };

        await adminModel.create(defaultAdmin.username, defaultAdmin.password, defaultAdmin.email);
        console.log('Admin default creado exitosamente');
        console.log('Username:', defaultAdmin.username);
        console.log('Password:', defaultAdmin.password);
    } catch (error) {
        if (error.message.includes('UNIQUE constraint failed')) {
            console.log('El admin ya existe');
        } else {
            console.error('Error al crear admin:', error);
        }
    } finally {
        db.close();
    }
}

createDefaultAdmin();