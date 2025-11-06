// =====================================================
// NEXUS STUDY - Configuración de Passport.js CORREGIDO
// passport-config.js - VERSIÓN CORREGIDA
// =====================================================

import passport from 'passport';
import { Strategy as LocalStrategy } from 'passport-local';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { hashPassword, verifyPassword } from 'cryptography-password-js';
import bcrypt from 'bcrypt';
import db from './db.js';

const { pool } = db;

// =====================================================
// ESTRATEGIA LOCAL (Email + Password)
// ✅ VERSIÓN CORREGIDA CON CRYPTOGRAPHY
// =====================================================

passport.use(new LocalStrategy({
    usernameField: 'email',
    passwordField: 'password',
    passReqToCallback: false
}, async (email, password, done) => {
    try {
        console.log('🔍 Intentando login local con email:', email);
        
        // Buscar usuario por email
        const result = await pool.query(
            'SELECT * FROM usuarios WHERE LOWER(email) = LOWER($1)', 
            [email]
        );
        
        if (result.rows.length === 0) {
            console.log('❌ Usuario no encontrado');
            return done(null, false, { message: 'Email o contraseña incorrectos' });
        }
        
        const user = result.rows[0];
        
        // Verificar si el usuario se registró con Google
        if (!user.password_hash && user.google_id) {
            console.log('❌ Usuario registrado con Google');
            return done(null, false, { 
                message: 'Este email se registró con Google. Usa el botón "Continuar con Google".' 
            });
        }
        
        // Verificar si el usuario tiene contraseña
        if (!user.password_hash) {
            console.log('❌ Usuario sin contraseña configurada');
            return done(null, false, { message: 'Cuenta sin contraseña configurada' });
        }
        
        // ✅ DETECCIÓN AUTOMÁTICA: bcrypt vs cryptography
        let isValid = false;
        
        // Si el hash comienza con $2a$ o $2b$, es bcrypt
        if (user.password_hash.startsWith('$2a$') || user.password_hash.startsWith('$2b$')) {
            console.log('🔒 Detectado hash de BCRYPT');
            isValid = await bcrypt.compare(password, user.password_hash);
        } 
        // Si el hash está en formato JSON (cryptography-password-js v3+)
        else if (user.password_hash.startsWith('{')) {
            console.log('🔒 Detectado hash de CRYPTOGRAPHY (JSON format)');
            try {
                const hashObject = JSON.parse(user.password_hash);
                isValid = await verifyPassword(password, hashObject);
            } catch (error) {
                console.error('❌ Error al parsear hash JSON:', error);
                isValid = false;
            }
        }
        // Si el hash es un string largo (cryptography-password-js v2 o formato legacy)
        else if (user.password_hash.length > 100) {
            console.log('🔒 Detectado hash de CRYPTOGRAPHY (string format)');
            try {
                isValid = await verifyPassword(password, user.password_hash);
            } catch (error) {
                console.error('❌ Error al verificar con cryptography:', error);
                isValid = false;
            }
        }
        else {
            console.error('❌ Formato de hash desconocido');
            return done(null, false, { message: 'Error en la autenticación' });
        }
        
        if (!isValid) {
    console.log('❌ Contraseña incorrecta');
    return done(null, false, { message: 'Email o contraseña incorrectos' });
}

// ✅ BLOQUE COMPLETO AGREGADO
if (!user.activo) {
    console.log('❌ Usuario inactivo:', user.email);
    return done(null, false, { 
        message: 'Tu cuenta ha sido desactivada. Contacta al administrador.' 
    });
}

console.log('✅ Login exitoso para:', user.email);

// Actualizar último acceso
await pool.query(
    'UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = $1',
    [user.id]
);
        
        return done(null, user);
        
    } catch (error) {
        console.error('❌ Error en estrategia local:', error);
        return done(error);
    }
}));

// =====================================================
// ESTRATEGIA GOOGLE OAUTH 2.0
// =====================================================

passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3000/auth/google/callback',
    scope: ['profile', 'email']
}, async (accessToken, refreshToken, profile, done) => {
    try {
        console.log('🔵 Google OAuth callback recibido');
        console.log('📧 Email de Google:', profile.emails[0].value);
        console.log('🆔 Google ID:', profile.id);
        
        const googleEmail = profile.emails[0].value;
        const googleId = profile.id;
        const displayName = profile.displayName || '';
        
        // Separar nombre y apellido
        const nameParts = displayName.split(' ');
        const nombre = nameParts[0] || 'Usuario';
        const apellido = nameParts.slice(1).join(' ') || 'Google';
        
        // 1. Buscar por google_id
        let result = await pool.query(
            'SELECT * FROM usuarios WHERE google_id = $1',
            [googleId]
        );
        
        if (result.rows.length > 0) {
    console.log('✅ Usuario existente con Google ID encontrado');
    const user = result.rows[0];
    
    // ✅ Verificar si el usuario está activo
    if (!user.activo) {
        console.log('❌ Usuario inactivo (Google):', user.email);
        return done(null, false, { 
            message: 'Tu cuenta ha sido desactivada. Contacta al administrador.' 
        });
    }
    
    await pool.query(
        'UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = $1',
        [user.id]
    );
    
    return done(null, user);
}
        
        // 2. Verificar si email existe (vincular cuenta)
        result = await pool.query(
            'SELECT * FROM usuarios WHERE LOWER(email) = LOWER($1)',
            [googleEmail]
        );
        
        if (result.rows.length > 0) {
    console.log('⚠️ Email ya existe. Vinculando con Google...');
    
    const existingUser = result.rows[0];
    
    // ✅ Verificar si el usuario está activo
    if (!existingUser.activo) {
        console.log('❌ Usuario inactivo (vinculación Google):', existingUser.email);
        return done(null, false, { 
            message: 'Tu cuenta ha sido desactivada. Contacta al administrador.' 
        });
    }
    
    const updateResult = await pool.query(
        `UPDATE usuarios 
         SET google_id = $1, ultimo_acceso = NOW() 
         WHERE id = $2 
         RETURNING *`,
        [googleId, existingUser.id]
    );
    
    console.log('✅ Cuenta vinculada con Google');
    return done(null, updateResult.rows[0]);
}
        
        // 3. Crear nuevo usuario
        console.log('🆕 Creando nuevo usuario desde Google');
        
        const newUserResult = await pool.query(
    `INSERT INTO usuarios 
     (nombre, apellido, email, google_id, password_hash, tipo_usuario, activo, fecha_registro, ultimo_acceso) 
     VALUES ($1, $2, $3, $4, NULL, 'estudiante', TRUE, NOW(), NOW())
     RETURNING *`,
    [nombre, apellido, googleEmail, googleId]
);
        
        console.log('✅ Usuario creado:', newUserResult.rows[0].email);
        return done(null, newUserResult.rows[0]);
        
    } catch (error) {
        console.error('❌ Error en estrategia de Google:', error);
        return done(error, null);
    }
}));

// =====================================================
// SERIALIZACIÓN Y DESERIALIZACIÓN
// =====================================================

passport.serializeUser((user, done) => {
    console.log('📝 Serializando usuario:', user.id);
    done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
    try {
        console.log('📖 Deserializando usuario:', id);
        const result = await pool.query(
            'SELECT id, nombre, apellido, email, google_id, activo, tipo_usuario FROM usuarios WHERE id = $1',
            [id]
        );
        
        if (result.rows.length === 0) {
            return done(new Error('Usuario no encontrado'), null);
        }
        
        const user = result.rows[0];
        
        // ✅ Verificar si el usuario está activo
        if (!user.activo) {
            console.log('❌ Usuario inactivo en deserialización:', user.email);
            return done(new Error('Cuenta desactivada'), null);
        }
        
        done(null, user);
    } catch (error) {
        console.error('❌ Error al deserializar usuario:', error);
        done(error, null);
    }
});

// =====================================================
// ✅ FUNCIÓN HELPER PARA HASHEAR CONTRASEÑAS (CORREGIDA)
// =====================================================

export const hashPasswordSecure = async (plainPassword) => {
    try {
        // Usar hashPassword de cryptography-password-js
        const hashedPassword = await hashPassword(plainPassword, {
            keyLen: parseInt(process.env.SCRYPT_KEYLEN) || 64,
            N: parseInt(process.env.SCRYPT_N) || 16384,
            r: parseInt(process.env.SCRYPT_R) || 8,
            p: parseInt(process.env.SCRYPT_P) || 1,
            maxmem: parseInt(process.env.SCRYPT_MAXMEM) || 64 * 1024 * 1024
        });
        
        console.log('🔐 Contraseña hasheada con cryptography');
        console.log('📦 Tipo de hash:', typeof hashedPassword);
        
        // ✅ IMPORTANTE: cryptography-password-js puede devolver un objeto o string
        // Si es un objeto, convertirlo a JSON para guardarlo en la BD
        if (typeof hashedPassword === 'object') {
            console.log('📦 Hash es objeto, convirtiendo a JSON...');
            return JSON.stringify(hashedPassword);
        }
        
        return hashedPassword;
    } catch (error) {
        console.error('❌ Error al hashear contraseña:', error);
        throw error;
    }
};

export default passport;

// =====================================================
// 📋 NOTAS IMPORTANTES:
// =====================================================
// 1. cryptography-password-js puede devolver un OBJETO o STRING dependiendo de la versión
// 2. Si devuelve objeto, debemos guardarlo como JSON en la BD (TEXT column)
// 3. Al verificar, detectamos el formato automáticamente:
//    - Comienza con $2a$ o $2b$ → bcrypt
//    - Comienza con { → cryptography (JSON)
//    - String largo → cryptography (string legacy)
// 4. Usuarios nuevos usan cryptography, usuarios viejos mantienen bcrypt
// =====================================================