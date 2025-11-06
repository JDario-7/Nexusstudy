import express from 'express';
import session from 'express-session';
import passport from './passport-config.js';
import { hashPasswordSecure } from './passport-config.js';
import path from 'path';
import db from './db.js';
import dotenv from 'dotenv';
dotenv.config();
const { pool } = db;

const app = express();
const PORT = process.env.PORT || 3000;

import multer from 'multer';
import fs from 'fs';

import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configurar multer para subida de archivos
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = path.join(__dirname, 'public', 'uploads', 'attachments');
        // Crear directorio si no existe
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        // Generar nombre único: timestamp-nombreoriginal
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB máximo
    fileFilter: function (req, file, cb) {
        // Aceptar solo ciertos tipos de archivos
        const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|txt|zip/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Tipo de archivo no permitido'));
        }
    }
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));


// Configuración de sesiones
app.use(session({
    secret: process.env.SESSION_SECRET || 'nexus_study_secret_2025',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: false,
        maxAge: 30 * 60 * 1000 // 30 minutos por defecto
    }
}));

// Middleware
app.use(passport.initialize());
app.use(passport.session());

// Middleware para verificar si el usuario está autenticado
function requireAuth(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/login');
    }
    next();
}

// Middleware para verificar que el usuario sea administrador
function requireAdmin(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/login');
    }
    if (req.user.tipo_usuario !== 'administrador') {
        return res.status(403).send('Acceso denegado. Solo administradores.');
    }
    next();
}

// Middleware para verificar que el usuario sea estudiante
function requireStudent(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.redirect('/login');
    }
    if (req.user.tipo_usuario !== 'estudiante') {
        return res.status(403).send('Acceso denegado. Solo estudiantes.');
    }
    next();
}

// Middleware para verificar usuario activo en cada request
app.use((req, res, next) => {
    // Solo verificar si está autenticado
    if (req.isAuthenticated()) {
        // Si el usuario está inactivo, destruir sesión y redirigir
        if (req.user && !req.user.activo) {
            console.log('🚫 Usuario inactivo detectado, cerrando sesión:', req.user.email);
            req.logout((err) => {
                if (err) {
                    console.error('Error al cerrar sesión:', err);
                }
                req.session.destroy((err) => {
                    if (err) {
                        console.error('Error al destruir sesión:', err);
                    }
                    res.clearCookie('connect.sid');
                    return res.redirect('/login?error=' + encodeURIComponent('Tu cuenta ha sido desactivada'));
                });
            });
            return; // Importante: detener ejecución
        }
    }
    next();
});

// Middleware para pasar datos de usuario a todas las vistas
app.use((req, res, next) => {
    if (req.isAuthenticated() && req.user) {
        req.session.userId = req.user.id;
    }
    res.locals.user = req.user || null;
    next();
});

// Motor de vistas EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ==================== RUTAS DE VISTAS ====================

app.get('/', (req, res) => {
    res.render('pages/index');
});

app.get('/login', (req, res) => {
    // Si ya está autenticado, redirigir al dashboard
    if (req.isAuthenticated()) {
        return res.redirect('/dashboard');
    }
    res.render('pages/login');
});

// POST - Procesar login con Passport
app.post('/login', (req, res, next) => {
    passport.authenticate('local', (err, user, info) => {
        if (err) {
            console.error('Error en autenticación:', err);
            return next(err);
        }
        
        if (!user) {
            return res.redirect('/login?error=' + encodeURIComponent(info.message || 'Credenciales incorrectas'));
        }
        
        req.login(user, (err) => {
            if (err) {
                console.error('Error al iniciar sesión:', err);
                return next(err);
            }
            
            // ✅ CRÍTICO: Guardar userId en sesión
            req.session.userId = user.id;
            
            // ✅ NUEVO: Manejar "Mantener sesión iniciada"
            if (req.body.remember) {
    // Si marcó "recordar", extender sesión a 7 días
    req.session.cookie.maxAge = 7 * 24 * 60 * 60 * 1000; // 7 días
    console.log('✅ Login exitoso con sesión extendida (7 días). User ID:', user.id);
} else {
    // Si NO marcó "recordar", sesión de 30 minutos
    req.session.cookie.maxAge = 30 * 60 * 1000; // 30 minutos
    console.log('✅ Login exitoso con sesión corta (30 minutos). User ID:', user.id);
}
            
            if (user.tipo_usuario === 'administrador') {
    return res.redirect('/admin/dashboard');
} else {
    return res.redirect('/dashboard');
}
        });
    })(req, res, next);
});

// Cerrar sesión
app.get('/logout', async (req, res) => {
    try {
        // ✅ NUEVO: Finalizar sesión de estudio antes de logout
        if (req.session.userId) {
            const sesionActiva = await db.getActiveStudySession(req.session.userId);
            if (sesionActiva) {
                await db.endStudySession(sesionActiva.id);
                console.log('✅ Sesión de estudio finalizada al hacer logout:', sesionActiva.id);
            }
        }
    } catch (error) {
        console.error('❌ Error al finalizar sesión de estudio:', error);
        // No bloquear el logout si falla
    }
    
    req.logout((err) => {
        if (err) {
            console.error('Error en logout:', err);
            return res.redirect('/dashboard');
        }
        req.session.destroy((err) => {
            if (err) {
                console.error('Error al destruir sesión:', err);
            }
            res.clearCookie('connect.sid');
            res.redirect('/login?message=Sesión cerrada exitosamente');
        });
    });
});

app.get('/dashboard', requireAuth, requireStudent, async (req, res) => {
    try {
    // ✅ AGREGAR: Forzar verificación CADA VEZ que se carga dashboard
    console.log('🔔 Verificando recordatorios al cargar dashboard...');
    console.log('📅 Fecha actual:', new Date().toISOString());
    
    try {
        await db.checkAndCreateReminders();
    } catch (reminderError) {
        console.error('⚠️ Error al verificar recordatorios (no crítico):', reminderError);
        // No bloquear el dashboard si falla
    }
        
        const stats = await db.getDashboardStats(req.session.userId);
        const recentNotes = await db.getRecentNotes(req.session.userId);  
        const upcomingTasks = await db.getUpcomingTasks(req.session.userId); 
        
        res.render('pages/dashboard', { 
            stats,
            recentNotes,     
            upcomingTasks    
        });
    } catch (error) {
        console.error('Error en dashboard:', error);
        res.status(500).send('Error al cargar dashboard');
    }
});

app.get('/notes', requireAuth, requireStudent, async (req, res) => {
    try {
        const apuntes = await db.getNotesbyUser(req.session.userId);
        
        // ✅ AGREGAR: Cargar apuntes destacados
        const apuntesDestacados = await db.getApuntesDestacados(req.session.userId);
        
        res.render('pages/notes', { 
            apuntes,
            apuntesDestacados  // ✅ PASAR A LA VISTA
        });
    } catch (error) {
        console.error('Error en notes:', error);
        res.status(500).send('Error al cargar apuntes');
    }
});

app.get('/subjects', requireAuth, requireStudent, async (req, res) => {
    try {
        const query = `
            SELECT 
                vp.*,
                m.descripcion  -- ✅ AGREGAR ESTA LÍNEA
            FROM vista_productividad_por_materia vp
            INNER JOIN materias m ON vp.materia_id = m.id
            WHERE vp.usuario_id = $1
            ORDER BY vp.tareas_completadas DESC, vp.total_apuntes DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        const materias = result.rows;
        
        res.render('pages/subjects', { 
            materias
        });
    } catch (error) {
        console.error('Error en subjects:', error);
        res.status(500).send('Error al cargar materias');
    }
});

app.get('/tasks', requireAuth, requireStudent, async (req, res) => {
    try {
        const tareas = await db.getTasksWithStates(req.session.userId);
        const subjects = await db.getSubjectsWithStats(req.session.userId);
        
        const totalTasks = tareas.length;
        const completedCount = tareas.filter(t => t.estado_nombre === 'Listo').length;
        const sinEmpezarCount = tareas.filter(t => t.estado_nombre === 'Sin empezar').length;
        const enProgresoCount = tareas.filter(t => t.estado_nombre === 'En progreso').length;
        
        res.render('pages/tasks', {
            tareas,
            subjects,
            totalTasks,
            completedCount,
            sinEmpezarCount,
            enProgresoCount
        });
    } catch (error) {
        console.error('Error en tasks:', error);
        res.status(500).send('Error al cargar tareas');
    }
});


app.get('/analytics', requireAuth, requireStudent, async (req, res) => {
    try {
        const alertas = await db.getItemsRequiringAttention(req.session.userId);
        const combinedStats = await db.getCombinedStudyStats(req.session.userId);
        const fullAnalysis = await db.getUsuariosMateriasFullAnalysis(req.session.userId);
        
        // ✅ NUEVO: Obtener sesión activa
        const sesionActiva = await db.getActiveStudySession(req.session.userId);
        
        // ✅ Calcular totalMinutos (históricos)
        const totalMinutos = combinedStats.reduce((sum, s) => sum + (s.duracion_minutos || 0), 0);
        
        res.render('pages/analytics', { 
            alertas,
            combinedStats,
            fullAnalysis,
            sesionActiva,      // ✅ NUEVO
            totalMinutos       // ✅ NUEVO
        });
    } catch (error) {
        console.error('Error en analytics:', error);
        res.status(500).send('Error al cargar analítica');
    }
});

app.get('/api/analytics/explain/:queryType', requireAuth, async (req, res) => {
    try {
        const { queryType } = req.params;
        
        // ✅ Llamar a la nueva función que analiza consultas UNION
        const explainResult = await db.explainUnionQuery(queryType, req.session.userId);
        
        // ✅ Extraer métricas clave
        const metrics = {
            success: true,
            queryType,
            planningTime: explainResult[0]?.['Planning Time'],
            executionTime: explainResult[0]?.['Execution Time'],
            totalCost: explainResult[0]?.Plan?.['Total Cost'],
            actualRows: explainResult[0]?.Plan?.['Actual Rows'],
            plan: explainResult
        };
        
        res.json(metrics);
        
    } catch (error) {
        console.error('Error en EXPLAIN:', error);
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});

app.get('/games', requireAuth, requireStudent, (req, res) => {
    res.render('pages/games');
});

// Obtener tareas de una materia específica
app.get('/api/subjects/:id/tasks', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Obtener tareas de la materia
        const query = `
            SELECT 
                t.*,
                e.nombre as estado_nombre
            FROM tareas t
            LEFT JOIN estado_tarea e ON t.estado_id = e.id
            WHERE t.materia_id = $1 AND t.usuario_id = $2
            ORDER BY t.fecha_vencimiento ASC
        `;
        const result = await db.pool.query(query, [id, req.session.userId]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener tareas de la materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== RUTA DE FLASHCARDS ====================

app.get('/flashcards', requireAuth, requireStudent, async (req, res) => {
    try {
        const flashcards = await db.getFlashcardsByUser(req.session.userId);
        const stats = await db.getFlashcardStats(req.session.userId);
        const subjects = await db.getSubjectsWithStats(req.session.userId);
        const apuntes = await db.getNotesbyUser(req.session.userId);
        
        // ✅ NUEVO: Cargar datos de rendimiento por materia
        const queryRendimiento = `
            SELECT * FROM vista_rendimiento_flashcards
            WHERE usuario_id = $1
            ORDER BY nivel_dominio_promedio DESC
        `;
        const rendimientoResult = await db.pool.query(queryRendimiento, [req.session.userId]);
        const rendimientoPorMateria = rendimientoResult.rows;
        
        res.render('pages/flashcards', { 
            flashcards,
            stats,
            subjects,
            apuntes,
            rendimientoPorMateria  // ✅ NUEVO
        });
    } catch (error) {
        console.error('Error en flashcards:', error);
        res.status(500).send('Error al cargar flashcards');
    }
});

app.get('/flashcards/study', requireAuth, requireStudent, async (req, res) => {
    try {
        const flashcardsDue = await db.getFlashcardsDueForReview(req.session.userId);
        
        if (flashcardsDue.length === 0) {
            return res.redirect('/flashcards?message=' + encodeURIComponent('¡No tienes flashcards pendientes de repasar!'));
        }
        
        res.render('pages/flashcards-study', { 
            flashcards: flashcardsDue
        });
    } catch (error) {
        console.error('Error en modo estudio:', error);
        res.status(500).send('Error al cargar modo de estudio');
    }
});

// ==================== RUTAS DE ADMINISTRADOR ====================

// Dashboard de administrador
app.get('/admin/dashboard', requireAuth, requireAdmin, async (req, res) => {
    try {
        // Obtener todos los usuarios estudiantes
        const usersQuery = `
            SELECT id, nombre, apellido, email, fecha_registro, ultimo_acceso, activo
            FROM usuarios
            WHERE tipo_usuario = 'estudiante'
            ORDER BY fecha_registro DESC
        `;
        const usersResult = await db.pool.query(usersQuery);
        
        // Estadísticas
        const statsQuery = `
            SELECT 
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE activo = TRUE) as activos,
                COUNT(*) FILTER (WHERE activo = FALSE) as inactivos
            FROM usuarios
            WHERE tipo_usuario = 'estudiante'
        `;
        const statsResult = await db.pool.query(statsQuery);
        
        res.render('pages/admin-dashboard', {
            user: req.user,
            users: usersResult.rows,
            stats: statsResult.rows[0]
        });
    } catch (error) {
        console.error('Error en admin dashboard:', error);
        res.status(500).send('Error al cargar panel de administración');
    }
});

// API: Toggle estado de usuario
app.patch('/api/admin/users/:id/toggle', requireAuth, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        
        const query = `
            UPDATE usuarios
            SET activo = NOT activo
            WHERE id = $1 AND tipo_usuario = 'estudiante'
            RETURNING *
        `;
        const result = await db.pool.query(query, [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }
        
        res.json({ success: true, user: result.rows[0] });
    } catch (error) {
        console.error('Error al cambiar estado:', error);
        res.status(500).json({ error: 'Error al cambiar estado del usuario' });
    }
});

// API: Eliminar usuario
app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        
        const query = `
            DELETE FROM usuarios
            WHERE id = $1 AND tipo_usuario = 'estudiante'
            RETURNING *
        `;
        const result = await db.pool.query(query, [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }
        
        res.json({ success: true, message: 'Usuario eliminado correctamente' });
    } catch (error) {
        console.error('Error al eliminar usuario:', error);
        res.status(500).json({ error: 'Error al eliminar usuario' });
    }
});

// ==================== CRUD: TAREAS ====================

// Crear nueva tarea
app.post('/api/tasks', requireAuth, async (req, res) => {
    try {
        const { titulo, descripcion, materia_id, fecha_vencimiento, estado_id, prioridad_id } = req.body;
        const usuario_id = req.session.userId;
        
        const newTaskData = {
            usuario_id,
            materia_id: materia_id || null,
            titulo,
            descripcion: descripcion || null,
            fecha_vencimiento,
            estado_id: estado_id || 1,
            prioridad_id: prioridad_id || 2,
            completada: false
        };
        
        // Si el estado es "Listo" (id=3), marcar como completada
        if (parseInt(estado_id) === 3) {
            newTaskData.completada = true;
            newTaskData.fecha_completado = new Date();
        }
        
        const nuevaTarea = await db.insert('tareas', newTaskData);
       await db.checkAndCreateReminders();
        
        console.log('Tarea creada:', nuevaTarea);
        res.json({ success: true, tarea: nuevaTarea });
    } catch (error) {
        console.error('Error al crear tarea:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Actualizar tarea
// Actualizar tarea
// Actualizar tarea
app.put('/api/tasks/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { titulo, descripcion, materia_id, fecha_vencimiento, estado_id, prioridad_id, completada } = req.body;

        console.log('🔥 Datos recibidos en PUT:', { 
            titulo, 
            descripcion, 
            materia_id, 
            fecha_vencimiento, 
            estado_id, 
            prioridad_id,  // ✅ Verificar que llegue
            completada 
        });

        // Verificar que la tarea pertenece al usuario
        const tareaExistente = await db.getById('tareas', id);
        if (!tareaExistente || tareaExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }

        // ✅ CRÍTICO: Garantizar que prioridad_id NUNCA sea undefined
        let prioridadFinal = prioridad_id;
        
        // Si prioridad_id es undefined, null, o inválido, usar el existente o default 2
        if (prioridadFinal === undefined || prioridadFinal === null || prioridadFinal === '') {
            prioridadFinal = tareaExistente.prioridad_id || 2;
            console.log('⚠️ prioridad_id no recibido, usando existente:', prioridadFinal);
        } else {
            prioridadFinal = parseInt(prioridadFinal);
            if (isNaN(prioridadFinal)) {
                prioridadFinal = tareaExistente.prioridad_id || 2;
                console.log('⚠️ prioridad_id inválido, usando existente:', prioridadFinal);
            }
        }

        // Preparar datos para actualizar
        const updateData = {
            titulo,
            descripcion,
            materia_id,
            fecha_vencimiento,
            estado_id,
            prioridad_id: prioridadFinal  // ✅ Garantizado que es un número válido
        };

        // ✅ CRÍTICO: Sincronizar completada con estado_id
if (parseInt(estado_id) === 3) {
    updateData.completada = true;
    updateData.fecha_completado = new Date();
} else {
    updateData.completada = false;
    updateData.fecha_completado = null;
}
        
        console.log('✅ Datos finales para UPDATE:', updateData);
        
        const tareaActualizada = await db.update('tareas', id, updateData);
        await db.checkAndCreateReminders();
        
        console.log('✅ Tarea actualizada en BD:', tareaActualizada);
        res.json({ success: true, tarea: tareaActualizada });
    } catch (error) {
        console.error('Error al actualizar tarea:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Marcar tarea como completada/incompleta
app.patch('/api/tasks/:id/toggle', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { completada } = req.body;
        
        // Verificar que la tarea pertenece al usuario
        const tareaExistente = await db.getById('tareas', id);
        if (!tareaExistente || tareaExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const updateData = {
            completada,
            fecha_completado: completada ? new Date() : null
        };
        
        const tareaActualizada = await db.update('tareas', id, updateData);
        await db.checkAndCreateReminders();
        res.json({ success: true, tarea: tareaActualizada });
    } catch (error) {
        console.error('Error al cambiar estado de tarea:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Actualizar solo el estado de una tarea
app.patch('/api/tasks/:id/estado', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { estado_id } = req.body;
        
        // Verificar que la tarea pertenece al usuario
        const tareaExistente = await db.getById('tareas', id);
        if (!tareaExistente || tareaExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const updateData = { estado_id };
        
        // Si el estado es "Listo" (id=3), marcar como completada
        if (parseInt(estado_id) === 3) {
            updateData.completada = true;
            updateData.fecha_completado = new Date();
        } else {
            updateData.completada = false;
            updateData.fecha_completado = null;
        }
        
        const tareaActualizada = await db.update('tareas', id, updateData);
        
        console.log('Estado actualizado:', tareaActualizada);
        res.json({ success: true, tarea: tareaActualizada });
    } catch (error) {
        console.error('Error al actualizar estado:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar tarea
app.delete('/api/tasks/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la tarea pertenece al usuario
        const tareaExistente = await db.getById('tareas', id);
        if (!tareaExistente || tareaExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        await db.deleteById('tareas', id);
        
        console.log('Tarea eliminada:', id);
        res.json({ success: true, message: 'Tarea eliminada correctamente' });
    } catch (error) {
        console.error('Error al eliminar tarea:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Obtener tarea por ID
app.get('/api/tasks/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const tarea = await db.getById('tareas', id);
        
        if (!tarea) {
            return res.status(404).json({ success: false, error: 'Tarea no encontrada' });
        }
        
        // Verificar que la tarea pertenece al usuario
        if (tarea.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        res.json(tarea);
    } catch (error) {
        console.error('Error al obtener tarea:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});



// ==================== API FLASHCARDS ====================

// Obtener todas las flashcards del usuario
app.get('/api/flashcards', requireAuth, async (req, res) => {
    try {
        const flashcards = await db.getFlashcardsByUser(req.session.userId);
        res.json({ success: true, flashcards });
    } catch (error) {
        console.error('Error al obtener flashcards:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Crear flashcard manualmente
app.post('/api/flashcards', requireAuth, async (req, res) => {
    try {
        const { pregunta, respuesta, materia_id } = req.body;
        
        if (!pregunta || !respuesta) {
            return res.status(400).json({ 
                success: false, 
                error: 'Pregunta y respuesta son obligatorias' 
            });
        }
        
        const newFlashcard = await db.createFlashcard({
            usuario_id: req.session.userId,
            materia_id: materia_id || null,
            pregunta,
            respuesta,
            nivel_dominio: 1,
            proxima_revision: new Date()
        });
        
        res.json({ success: true, flashcard: newFlashcard });
    } catch (error) {
        console.error('Error al crear flashcard:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Actualizar flashcard
app.put('/api/flashcards/:id', requireAuth, async (req, res) => {
    try {
        const flashcardId = req.params.id;
        const { pregunta, respuesta, materia_id } = req.body;
        
        // Verificar que la flashcard pertenece al usuario
        const flashcard = await db.getFlashcardById(flashcardId);
        if (!flashcard || flashcard.usuario_id !== req.session.userId) {
            return res.status(404).json({ 
                success: false, 
                error: 'Flashcard no encontrada' 
            });
        }
        
        const updated = await db.updateFlashcard(flashcardId, {
            pregunta,
            respuesta,
            materia_id: materia_id || null
        });
        
        res.json({ success: true, flashcard: updated });
    } catch (error) {
        console.error('Error al actualizar flashcard:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar flashcard
app.delete('/api/flashcards/:id', requireAuth, async (req, res) => {
    try {
        const flashcardId = req.params.id;
        
        // Verificar que la flashcard pertenece al usuario
        const flashcard = await db.getFlashcardById(flashcardId);
        if (!flashcard || flashcard.usuario_id !== req.session.userId) {
            return res.status(404).json({ 
                success: false, 
                error: 'Flashcard no encontrada' 
            });
        }
        
        await db.deleteFlashcard(flashcardId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error al eliminar flashcard:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Registrar revisión de flashcard (durante el estudio)
app.post('/api/flashcards/:id/review', requireAuth, async (req, res) => {
    try {
        const flashcardId = req.params.id;
        const { resultado } = req.body; // 'mal', 'regular', 'bien'
        
        if (!['mal', 'regular', 'bien'].includes(resultado)) {
            return res.status(400).json({ 
                success: false, 
                error: 'Resultado inválido' 
            });
        }
        
        // Verificar que la flashcard pertenece al usuario
        const flashcard = await db.getFlashcardById(flashcardId);
        if (!flashcard || flashcard.usuario_id !== req.session.userId) {
            return res.status(404).json({ 
                success: false, 
                error: 'Flashcard no encontrada' 
            });
        }
        
        const updated = await db.recordFlashcardReview(flashcardId, resultado);
        res.json({ success: true, flashcard: updated });
    } catch (error) {
        console.error('Error al registrar revisión:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});


// =====================================================
// 🔔 RUTAS DE RECORDATORIOS
// =====================================================

// Obtener recordatorios no leídos (API)
app.get('/api/reminders/unread', requireAuth, async (req, res) => {
    try {
        const reminders = await db.getUnreadReminders(req.session.userId);
        const count = await db.countUnreadReminders(req.session.userId);
        res.json({ success: true, reminders, count });
    } catch (error) {
        console.error('Error al obtener recordatorios:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Marcar recordatorio como leído
app.post('/api/reminders/:id/read', requireAuth, async (req, res) => {
    try {
        await db.markReminderAsRead(req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error('Error al marcar recordatorio:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});




// Ejecutar verificación manual de recordatorios (para testing)
app.post('/api/reminders/check', requireAuth, async (req, res) => {
    try {
        const created = await db.checkAndCreateReminders();
        res.json({ success: true, created, message: `${created} recordatorios creados` });
    } catch (error) {
        console.error('Error al verificar recordatorios:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== CRUD: APUNTES ====================

// Crear nuevo apunte
app.post('/api/notes', requireAuth, async (req, res) => {
    try {
        const { titulo, contenido, materia_id, emoji } = req.body;
        const usuario_id = req.session.userId;
        
        const nuevoApunte = await db.insert('apuntes', {
            usuario_id,
            materia_id: materia_id || null,
            titulo,
            contenido: contenido || '',
            emoji: emoji || '📝'
        });
        
        console.log('Apunte creado:', nuevoApunte);
        res.json({ success: true, apunte: nuevoApunte });
    } catch (error) {
        console.error('Error al crear apunte:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Actualizar apunte
app.put('/api/notes/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { titulo, contenido, materia_id, emoji } = req.body;
        
        // Verificar que el apunte pertenece al usuario
        const apunteExistente = await db.getById('apuntes', id);
        if (!apunteExistente || apunteExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const apunteActualizado = await db.update('apuntes', id, {
            titulo,
            contenido,
            materia_id,
            emoji
        });
        
        console.log('Apunte actualizado:', apunteActualizado);
        res.json({ success: true, apunte: apunteActualizado });
    } catch (error) {
        console.error('Error al actualizar apunte:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar apunte
app.delete('/api/notes/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que el apunte pertenece al usuario
        const apunteExistente = await db.getById('apuntes', id);
        if (!apunteExistente || apunteExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        await db.deleteById('apuntes', id);
        
        console.log('Apunte eliminado:', id);
        res.json({ success: true, message: 'Apunte eliminado correctamente' });
    } catch (error) {
        console.error('Error al eliminar apunte:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Obtener apunte por ID
app.get('/api/notes/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const apunte = await db.getById('apuntes', id);
        
        if (!apunte) {
            return res.status(404).json({ success: false, error: 'Apunte no encontrado' });
        }
        
        // Verificar que el apunte pertenece al usuario
        if (apunte.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        res.json(apunte);
    } catch (error) {
        console.error('Error al obtener apunte:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== CRUD: ARCHIVOS ADJUNTOS ====================

// Obtener archivos adjuntos de un apunte
app.get('/api/notes/:id/attachments', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que el apunte pertenece al usuario
        const apunte = await db.getById('apuntes', id);
        if (!apunte || apunte.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const query = `
    SELECT * FROM recursos_apuntes 
    WHERE apunte_id = $1 
    ORDER BY fecha_subida DESC
`;
        const result = await db.pool.query(query, [id]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener adjuntos:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Subir archivo adjunto
app.post('/api/notes/:id/attachments/upload', requireAuth, upload.single('file'), async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que el apunte pertenece al usuario
        const apunte = await db.getById('apuntes', id);
        if (!apunte || apunte.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'No se recibió ningún archivo' });
        }
        


        // Guardar en base de datos
        const nuevoRecurso = await db.insert('recursos_apuntes', {
    apunte_id: id,
    tipo_recurso: getTipoRecurso(req.file.mimetype),  // ✅ CORRECTO
    nombre_archivo: req.file.originalname,            // ✅ CORRECTO
    ruta_archivo: '/uploads/attachments/' + req.file.filename,
    tamanio_bytes: req.file.size
});
        
        console.log('✅ Archivo adjunto guardado:', nuevoRecurso);
        res.json({ success: true, attachment: nuevoRecurso });
    } catch (error) {
        console.error('❌ Error al subir archivo:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Crear adjunto tipo enlace
app.post('/api/notes/:id/attachments/link', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, url } = req.body;
        
        // Verificar que el apunte pertenece al usuario
        const apunte = await db.getById('apuntes', id);
        if (!apunte || apunte.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        if (!name || !url) {
            return res.status(400).json({ success: false, error: 'Faltan datos' });
        }
        
        // Guardar en base de datos
        const nuevoRecurso = await db.insert('recursos_apuntes', {
    apunte_id: id,
    tipo_recurso: 'enlace',   // ✅ CORRECTO
    nombre_archivo: name,
    ruta_archivo: url,
    tamanio_bytes: 0
});
        
        console.log('✅ Enlace adjunto guardado:', nuevoRecurso);
        res.json({ success: true, attachment: nuevoRecurso });
    } catch (error) {
        console.error('❌ Error al guardar enlace:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar adjunto
app.delete('/api/notes/:id/attachments/:attachmentId', requireAuth, async (req, res) => {
    try {
        const { id, attachmentId } = req.params;
        
        // Verificar que el apunte pertenece al usuario
        const apunte = await db.getById('apuntes', id);
        if (!apunte || apunte.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Obtener el recurso
        const recurso = await db.getById('recursos_apuntes', attachmentId);
        if (!recurso || recurso.apunte_id !== parseInt(id)) {
            return res.status(404).json({ success: false, error: 'Adjunto no encontrado' });
        }
        
        // Si es un archivo (no un enlace), eliminar del sistema de archivos
        if (recurso.tipo_recurso && recurso.tipo_recurso !== 'enlace') {
    const filePath = path.join(__dirname, 'public', recurso.ruta_archivo);
    if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
    }
}
        
        // Eliminar de la base de datos
        await db.deleteById('recursos_apuntes', attachmentId);
            
        console.log('✅ Adjunto eliminado:', attachmentId);
        res.json({ success: true, message: 'Adjunto eliminado correctamente' });
    } catch (error) {
        console.error('❌ Error al eliminar adjunto:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});


// ==================== CRUD: MATERIAS ====================

// Crear nueva materia
app.post('/api/subjects', requireAuth, async (req, res) => {
    try {
        const { nombre, codigo, color, emoji, descripcion } = req.body;
        const usuario_id = req.session.userId;
        
        console.log('🔥 Datos recibidos en POST /api/subjects:', req.body);
        
        const nuevaMateria = await db.insert('materias', {
            usuario_id,
            nombre,
            codigo,
            color: color || '#4f5b93',
            emoji: emoji || '📚',
            descripcion: descripcion || null,
            activa: true
        });
        
        console.log('✅ Materia creada:', nuevaMateria);
        res.json({ success: true, materia: nuevaMateria });
    } catch (error) {
        console.error('❌ Error al crear materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Actualizar materia
app.put('/api/subjects/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, codigo, color, emoji, descripcion } = req.body;
        
        console.log('🔥 Datos recibidos en PUT /api/subjects/:id:', req.body);
        
        // Verificar que la materia pertenece al usuario
        const materiaExistente = await db.getById('materias', id);
        if (!materiaExistente || materiaExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const materiaActualizada = await db.update('materias', id, {
            nombre,
            codigo,
            color,
            emoji,
            descripcion
        });
        
        console.log('✅ Materia actualizada:', materiaActualizada);
        res.json({ success: true, materia: materiaActualizada });
    } catch (error) {
        console.error('❌ Error al actualizar materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar materia
app.delete('/api/subjects/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materiaExistente = await db.getById('materias', id);
        if (!materiaExistente || materiaExistente.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        await db.deleteById('materias', id);
        
        console.log('Materia eliminada:', id);
        res.json({ success: true, message: 'Materia eliminada correctamente' });
    } catch (error) {
        console.error('Error al eliminar materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Obtener recursos de una materia específica
app.get('/api/subjects/:id/resources', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Obtener recursos de la materia
        const query = `
            SELECT * FROM recursos_materias 
            WHERE materia_id = $1 
            ORDER BY fecha_creacion DESC
        `;
        const result = await db.pool.query(query, [id]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener recursos:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Subir archivo a materia
app.post('/api/subjects/:id/resources/upload', requireAuth, upload.single('file'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'No se recibió ningún archivo' });
        }
        
        // ✅ USAR COLUMNAS CORRECTAS: tipo_recurso, nombre, url
        const nuevoRecurso = await db.insert('recursos_materias', {
            materia_id: id,
            tipo_recurso: 'archivo',  // ✅ Tipo genérico
            nombre: req.file.originalname,
            url: '/uploads/attachments/' + req.file.filename,
            descripcion: null
        });
        
        console.log('✅ Recurso (archivo) guardado:', nuevoRecurso);
        res.json({ success: true, resource: nuevoRecurso });
    } catch (error) {
        console.error('❌ Error al subir archivo:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Agregar enlace a materia
app.post('/api/subjects/:id/resources/link', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { titulo, url } = req.body;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        if (!titulo || !url) {
            return res.status(400).json({ success: false, error: 'Faltan datos' });
        }
        
        // Guardar en base de datos
        const nuevoRecurso = await db.insert('recursos_materias', {
    materia_id: id,
    tipo_recurso: 'enlace',
    nombre: titulo,
    url: url,
    descripcion: null
});
        
        console.log('✅ Recurso (enlace) guardado:', nuevoRecurso);
        res.json({ success: true, resource: nuevoRecurso });
    } catch (error) {
        console.error('❌ Error al guardar enlace:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar recurso de materia
app.delete('/api/subjects/:id/resources/:resourceId', requireAuth, async (req, res) => {
    try {
        const { id, resourceId } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Obtener el recurso
        const recurso = await db.getById('recursos_materias', resourceId);
        if (!recurso || recurso.materia_id !== parseInt(id)) {
            return res.status(404).json({ success: false, error: 'Recurso no encontrado' });
        }
        
        // Si es un archivo (no un enlace), eliminar del sistema de archivos
        if (recurso.tipo_recurso === 'archivo' && recurso.url && !recurso.url.startsWith('http')) {
    const filePath = path.join(__dirname, 'public', recurso.url);
    if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
    }
}
        
        // Eliminar de la base de datos
        await db.deleteById('recursos_materias', resourceId);
            
        console.log('✅ Recurso eliminado:', resourceId);
        res.json({ success: true, message: 'Recurso eliminado correctamente' });
    } catch (error) {
        console.error('❌ Error al eliminar recurso:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ✅ NUEVAS RUTAS PARA HORARIOS

// Obtener horarios de una materia específica
app.get('/api/subjects/:id/schedule', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const query = `
            SELECT * FROM horarios 
            WHERE materia_id = $1 
            ORDER BY dia_semana, hora_inicio
        `;
        const result = await db.pool.query(query, [id]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener horarios:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Guardar horario de una materia
app.post('/api/subjects/:id/schedule', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { dia_semana, hora_inicio, hora_fin, aula } = req.body;
        
        console.log('🔥 POST /api/subjects/:id/schedule recibido');
        console.log('   - materia_id:', id);
        console.log('   - dia_semana:', dia_semana, typeof dia_semana);
        console.log('   - hora_inicio:', hora_inicio);
        console.log('   - hora_fin:', hora_fin);
        console.log('   - aula:', aula);
        console.log('   - usuario_id:', req.session.userId);
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia) {
            console.error('❌ Materia no encontrada:', id);
            return res.status(404).json({ success: false, error: 'Materia no encontrada' });
        }
        
        if (materia.usuario_id !== req.session.userId) {
            console.error('❌ No autorizado. Materia usuario_id:', materia.usuario_id, 'Session userId:', req.session.userId);
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Validar que los campos no estén vacíos
if (!dia_semana || dia_semana === '') {
    return res.status(400).json({ success: false, error: 'día_semana es obligatorio' });
}
        
        if (!hora_inicio || !hora_fin) {
            return res.status(400).json({ success: false, error: 'hora_inicio y hora_fin son obligatorios' });
        }
        
        // Validar que hora_inicio < hora_fin
        if (hora_inicio >= hora_fin) {
            return res.status(400).json({ success: false, error: 'La hora de inicio debe ser menor que la hora de fin' });
        }
        
        // Crear nuevo horario (sin eliminar existentes para ese día)
        const nuevoHorario = await db.insert('horarios', {
        materia_id: id,
        dia_semana: dia_semana.toLowerCase(),
            hora_inicio: hora_inicio,
            hora_fin: hora_fin,
            aula: aula || null
        });
        
        console.log('✅ Horario creado exitosamente:', nuevoHorario);
        res.json({ success: true, horario: nuevoHorario });
        
    } catch (error) {
        console.error('❌ Error al guardar horario:', error);
        console.error('Stack:', error.stack);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar horario de una materia
app.delete('/api/subjects/:id/schedule/:scheduleId', requireAuth, async (req, res) => {
    try {
        const { id, scheduleId } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Verificar que el horario pertenece a la materia
        const horario = await db.getById('horarios', scheduleId);
        if (!horario || horario.materia_id !== parseInt(id)) {
            return res.status(403).json({ success: false, error: 'Horario no encontrado' });
        }
        
        await db.deleteById('horarios', scheduleId);
        
        console.log('Horario eliminado:', scheduleId);
        res.json({ success: true, message: 'Horario eliminado correctamente' });
    } catch (error) {
        console.error('Error al eliminar horario:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ✅ Actualizar horario existente
app.put('/api/subjects/:id/schedule/:scheduleId', requireAuth, async (req, res) => {
    try {
        const { id, scheduleId } = req.params;
        const { dia_semana, hora_inicio, hora_fin, aula } = req.body;
        
        console.log('📥 Actualizar horario recibido:', { dia_semana, hora_inicio, hora_fin, scheduleId });
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Verificar que el horario pertenece a la materia
        const horario = await db.getById('horarios', scheduleId);
        if (!horario || horario.materia_id !== parseInt(id)) {
            return res.status(404).json({ success: false, error: 'Horario no encontrado' });
        }
        
        // Validar que los campos no estén vacíos
        if (dia_semana === undefined || !hora_inicio || !hora_fin) {
            return res.status(400).json({ success: false, error: 'Datos incompletos' });
        }
        
        // Validar que hora_inicio < hora_fin
        if (hora_inicio >= hora_fin) {
            return res.status(400).json({ success: false, error: 'La hora de inicio debe ser menor que la hora de fin' });
        }
        
        // Actualizar horario
        const horarioActualizado = await db.update('horarios', scheduleId, {
        dia_semana: dia_semana.toLowerCase(),
            hora_inicio: hora_inicio,
            hora_fin: hora_fin,
            aula: aula || null
        });
        
        console.log('✅ Horario actualizado:', horarioActualizado);
        res.json({ success: true, horario: horarioActualizado });
    } catch (error) {
        console.error('❌ Error al actualizar horario:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// =====================================================
// 📅 RUTAS PARA HORARIOS - VISTA COMPLETA Y DEL DÍA
// =====================================================

// Obtener TODOS los horarios del usuario (para modal de horario semanal)
app.get('/api/schedules/week', requireAuth, async (req, res) => {
    try {
        const usuario_id = req.session.userId;
        
        const query = `
            SELECT 
                h.id,
                h.dia_semana,
                h.hora_inicio,
                h.hora_fin,
                h.aula,
                m.id as materia_id,
                m.nombre as materia_nombre,
                m.codigo as materia_codigo,
                m.color as materia_color,
                m.emoji as materia_emoji,
                -- ✅ AGREGAR: Convertir dia_semana a número
                CASE h.dia_semana
                    WHEN 'domingo' THEN 0
                    WHEN 'lunes' THEN 1
                    WHEN 'martes' THEN 2
                    WHEN 'miércoles' THEN 3
                    WHEN 'jueves' THEN 4
                    WHEN 'viernes' THEN 5
                    WHEN 'sábado' THEN 6
                    ELSE CAST(h.dia_semana AS INTEGER)
                END as dia_semana_num
            FROM horarios h
            INNER JOIN materias m ON h.materia_id = m.id
            WHERE m.usuario_id = $1 AND m.activa = true
            ORDER BY dia_semana_num, h.hora_inicio
        `;
        
        const result = await db.pool.query(query, [usuario_id]);
        
        console.log('✅ Horarios semanales obtenidos:', result.rows.length);
        console.log('📋 Datos:', result.rows);
        
        res.json({ success: true, horarios: result.rows });
    } catch (error) {
        console.error('❌ Error al obtener horarios semanales:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Obtener horarios del DÍA ACTUAL (para dashboard)
app.get('/api/schedules/today', requireAuth, async (req, res) => {
    try {
        const usuario_id = req.session.userId;
        
        // Obtener día actual (0=Domingo, 1=Lunes, ..., 6=Sábado)
        const hoy = new Date().getDay();
        
        const query = `
            SELECT 
                h.id,
                h.dia_semana,
                h.hora_inicio,
                h.hora_fin,
                h.aula,
                m.id as materia_id,
                m.nombre as materia_nombre,
                m.codigo as materia_codigo,
                m.color as materia_color,
                m.emoji as materia_emoji
            FROM horarios h
            INNER JOIN materias m ON h.materia_id = m.id
            WHERE m.usuario_id = $1 
                AND m.activa = true 
                AND h.dia_semana = $2
            ORDER BY h.hora_inicio
        `;
        
        const result = await db.pool.query(query, [usuario_id, hoy]);
        
        console.log(`✅ Horarios de hoy (día ${hoy}) obtenidos:`, result.rows.length);
        res.json({ success: true, horarios: result.rows, dia: hoy });
    } catch (error) {
        console.error('❌ Error al obtener horarios del día:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ✅ NUEVAS RUTAS PARA ARCHIVOS ADJUNTOS DE MATERIAS

// Obtener archivos adjuntos de una materia
app.get('/api/subjects/:id/attachments', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        const query = `
            SELECT * FROM adjuntos_materias 
            WHERE materia_id = $1 
            ORDER BY fecha_subida DESC
        `;
        const result = await db.pool.query(query, [id]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener adjuntos de materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Subir archivo adjunto a materia
app.post('/api/subjects/:id/attachments/upload', requireAuth, upload.single('file'), async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'No se recibió ningún archivo' });
        }
        
        // Guardar en base de datos
        const nuevoAdjunto = await db.insert('adjuntos_materias', {
            materia_id: id,
            nombre_archivo: req.file.originalname,
            ruta_archivo: '/uploads/attachments/' + req.file.filename,
            tipo_mime: req.file.mimetype,
            tamanio_bytes: req.file.size
        });
        
        console.log('✅ Archivo adjunto guardado en materia:', nuevoAdjunto);
        res.json({ success: true, attachment: nuevoAdjunto });
    } catch (error) {
        console.error('❌ Error al subir archivo a materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Crear adjunto tipo enlace para materia
app.post('/api/subjects/:id/attachments/link', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, url } = req.body;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        if (!name || !url) {
            return res.status(400).json({ success: false, error: 'Faltan datos' });
        }
        
        // Guardar en base de datos
        const nuevoAdjunto = await db.insert('adjuntos_materias', {
            materia_id: id,
            nombre_archivo: name,
            ruta_archivo: url,
            tipo_mime: 'link/url',
            tamanio_bytes: 0
        });
        
        console.log('✅ Enlace adjunto guardado en materia:', nuevoAdjunto);
        res.json({ success: true, attachment: nuevoAdjunto });
    } catch (error) {
        console.error('❌ Error al guardar enlace en materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar adjunto de materia
app.delete('/api/subjects/:id/attachments/:attachmentId', requireAuth, async (req, res) => {
    try {
        const { id, attachmentId } = req.params;
        
        // Verificar que la materia pertenece al usuario
        const materia = await db.getById('materias', id);
        if (!materia || materia.usuario_id !== req.session.userId) {
            return res.status(403).json({ success: false, error: 'No autorizado' });
        }
        
        // Obtener el adjunto
        const adjunto = await db.getById('adjuntos_materias', attachmentId);
        if (!adjunto || adjunto.materia_id !== parseInt(id)) {
            return res.status(404).json({ success: false, error: 'Adjunto no encontrado' });
        }
        
        // Si es un archivo (no un enlace), eliminar del sistema de archivos
        if (adjunto.tipo_mime !== 'link/url') {
            const filePath = path.join(__dirname, 'public', adjunto.ruta_archivo);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        }
        
        // Eliminar de la base de datos
        await db.deleteById('adjuntos_materias', attachmentId);
            
        console.log('✅ Adjunto de materia eliminado:', attachmentId);
        res.json({ success: true, message: 'Adjunto eliminado correctamente' });
    } catch (error) {
        console.error('❌ Error al eliminar adjunto de materia:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});


// ==================== API DE CONSULTA ====================

// Obtener lista de materias para select/dropdown
app.get('/api/subjects-list', requireAuth, async (req, res) => {
    try {
        const query = `SELECT * FROM materias WHERE usuario_id = $1 AND activa = TRUE ORDER BY nombre ASC`;
        const result = await db.pool.query(query, [req.session.userId]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener lista de materias:', error);
        res.status(500).json({ error: error.message });
    }
});

// Obtener prioridades para select/dropdown (DEPRECADO - mantener por compatibilidad)
app.get('/api/priorities', async (req, res) => {
    try {
        const prioridades = await db.getAll('prioridad_tarea', 'id ASC');
        res.json(prioridades);
    } catch (error) {
        console.error('Error al obtener prioridades:', error);
        res.status(500).json({ error: error.message });
    }
});

// Obtener prioridades
app.get('/api/prioridades', requireAuth, async (req, res) => {
    try {
        // Obtener prioridades predefinidas + prioridades personalizadas del usuario
        const query = `
            SELECT * FROM prioridad_tarea 
            WHERE usuario_id IS NULL OR usuario_id = $1
            ORDER BY 
                es_predefinida DESC,
                CASE WHEN nivel IS NOT NULL THEN nivel ELSE 999 END ASC,
                orden ASC,
                id ASC
        `;
        const result = await db.pool.query(query, [req.session.userId]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener prioridades:', error);
        res.status(500).json({ error: error.message });
    }
});

// Obtener estados para select/dropdown
app.get('/api/estados', requireAuth, async (req, res) => {
    try {
        // Obtener estados predefinidos + estados personalizados del usuario
        const query = `
            SELECT * FROM estado_tarea 
            WHERE usuario_id IS NULL OR usuario_id = $1
            ORDER BY es_predefinido DESC, orden ASC, id ASC
        `;
        const result = await db.pool.query(query, [req.session.userId]);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener estados:', error);
        res.status(500).json({ error: error.message });
    }
});



// Crear estado personalizado
app.post('/api/estados', requireAuth, async (req, res) => {
    try {
        const { nombre, descripcion } = req.body;
        const usuario_id = req.session.userId;
        
        if (!nombre || nombre.trim() === '') {
            return res.status(400).json({ 
                success: false, 
                error: 'El nombre del estado es obligatorio' 
            });
        }
        
        // Verificar que no exista ya un estado con ese nombre para el usuario
        const checkQuery = `
            SELECT id FROM estado_tarea 
            WHERE nombre = $1 AND (usuario_id = $2 OR usuario_id IS NULL)
        `;
        const existing = await db.pool.query(checkQuery, [nombre.trim(), usuario_id]);
        
        if (existing.rows.length > 0) {
            return res.status(400).json({ 
                success: false, 
                error: 'Ya existe un estado con ese nombre' 
            });
        }
        
        // Obtener el siguiente orden
        const ordenQuery = `
            SELECT COALESCE(MAX(orden), 0) + 1 as siguiente_orden 
            FROM estado_tarea 
            WHERE usuario_id = $1
        `;
        const ordenResult = await db.pool.query(ordenQuery, [usuario_id]);
        const orden = ordenResult.rows[0].siguiente_orden;
        
        const nuevoEstado = await db.insert('estado_tarea', {
            usuario_id,
            nombre: nombre.trim(),
            descripcion: descripcion || null,
            orden,
            es_predefinido: false
        });
        
        res.json({ success: true, estado: nuevoEstado });
    } catch (error) {
        console.error('Error al crear estado:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar estado personalizado
app.delete('/api/estados/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const usuario_id = req.session.userId;
        
        // Verificar que el estado pertenece al usuario y no es predefinido
        const estadoQuery = `
            SELECT * FROM estado_tarea 
            WHERE id = $1 AND usuario_id = $2 AND es_predefinido = FALSE
        `;
        const estadoResult = await db.pool.query(estadoQuery, [id, usuario_id]);
        
        if (estadoResult.rows.length === 0) {
            return res.status(403).json({ 
                success: false, 
                error: 'No puedes eliminar este estado' 
            });
        }
        
        // ✅ NUEVO: Cambiar todas las tareas que usan este estado a "Sin empezar" (id=1)
        const updateTareasQuery = `
            UPDATE tareas 
            SET estado_id = 1, completada = FALSE, fecha_completado = NULL
            WHERE estado_id = $1 AND usuario_id = $2
        `;
        const updateResult = await db.pool.query(updateTareasQuery, [id, usuario_id]);
        
        console.log(`✅ ${updateResult.rowCount} tarea(s) cambiada(s) a "Sin empezar"`);
        
        // Ahora eliminar el estado
        await db.deleteById('estado_tarea', id);
        
        res.json({ 
            success: true, 
            message: 'Estado eliminado correctamente',
            tareasActualizadas: updateResult.rowCount
        });
        
    } catch (error) {
        console.error('Error al eliminar estado:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// AGREGAR después de línea 1505, después de las rutas de estados personalizados:

// Crear prioridad personalizada
app.post('/api/prioridades', requireAuth, async (req, res) => {
    try {
        const { nombre, color, descripcion } = req.body;
        const usuario_id = req.session.userId;
        
        if (!nombre || nombre.trim() === '') {
            return res.status(400).json({ 
                success: false, 
                error: 'El nombre de la prioridad es obligatorio' 
            });
        }
        
        if (!color || !color.match(/^#[0-9A-Fa-f]{6}$/)) {
            return res.status(400).json({ 
                success: false, 
                error: 'Color inválido. Usa formato hexadecimal (#RRGGBB)' 
            });
        }
        
        // Verificar que no exista ya una prioridad con ese nombre para el usuario
        const checkQuery = `
            SELECT id FROM prioridad_tarea 
            WHERE nombre = $1 AND (usuario_id = $2 OR usuario_id IS NULL)
        `;
        const existing = await db.pool.query(checkQuery, [nombre.trim(), usuario_id]);
        
        if (existing.rows.length > 0) {
            return res.status(400).json({ 
                success: false, 
                error: 'Ya existe una prioridad con ese nombre' 
            });
        }
        
        // Obtener el siguiente orden
        const ordenQuery = `
            SELECT COALESCE(MAX(orden), 0) + 1 as siguiente_orden 
            FROM prioridad_tarea 
            WHERE usuario_id = $1
        `;
        const ordenResult = await db.pool.query(ordenQuery, [usuario_id]);
        const orden = ordenResult.rows[0].siguiente_orden;
        
        const nuevaPrioridad = await db.insert('prioridad_tarea', {
            usuario_id,
            nombre: nombre.trim(),
            nivel: null,  // Las personalizadas no tienen nivel numérico
            color: color.toUpperCase(),
            descripcion: descripcion || null,
            orden,
            es_predefinida: false
        });
        
        res.json({ success: true, prioridad: nuevaPrioridad });
    } catch (error) {
        console.error('Error al crear prioridad:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Eliminar prioridad personalizada
app.delete('/api/prioridades/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const usuario_id = req.session.userId;
        
        // Verificar que la prioridad pertenece al usuario y no es predefinida
        const prioridadQuery = `
            SELECT * FROM prioridad_tarea 
            WHERE id = $1 AND usuario_id = $2 AND es_predefinida = FALSE
        `;
        const prioridadResult = await db.pool.query(prioridadQuery, [id, usuario_id]);
        
        if (prioridadResult.rows.length === 0) {
            return res.status(403).json({ 
                success: false, 
                error: 'No puedes eliminar esta prioridad' 
            });
        }
        
        // ✅ CAMBIAR todas las tareas que usan esta prioridad a "Media" (id=2)
        const updateTareasQuery = `
            UPDATE tareas 
            SET prioridad_id = 2
            WHERE prioridad_id = $1 AND usuario_id = $2
        `;
        const updateResult = await db.pool.query(updateTareasQuery, [id, usuario_id]);
        
        console.log(`✅ ${updateResult.rowCount} tarea(s) cambiada(s) a prioridad "Media"`);
        
        // Ahora eliminar la prioridad
        await db.deleteById('prioridad_tarea', id);
        
        res.json({ 
            success: true, 
            message: 'Prioridad eliminada correctamente',
            tareasActualizadas: updateResult.rowCount
        });
    } catch (error) {
        console.error('Error al eliminar prioridad:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== RUTAS GOOGLE OAUTH ====================

// Iniciar flujo de autenticación con Google
app.get('/auth/google',
    passport.authenticate('google', { 
        scope: ['profile', 'email'] 
    })
);

// Callback después de autenticación con Google
app.get('/auth/google/callback',
    passport.authenticate('google', { 
        failureRedirect: '/login?error=Error+al+autenticar+con+Google'
    }),
    (req, res) => {
        // Redirigir según tipo de usuario
        if (req.user.tipo_usuario === 'administrador') {
            return res.redirect('/admin/dashboard');
        } else {
            return res.redirect('/dashboard');
        }
    }
);


// Ruta de registro (redirige a login con tab de registro activo)
app.get('/register', (req, res) => {
    if (req.session.userId) {
        return res.redirect('/dashboard');
    }
    res.redirect('/login#register');
});

// Procesar registro
app.post('/register', async (req, res) => {
    const { nombre, apellido, email, password, confirmPassword } = req.body;
    
    // Validaciones
    if (!nombre || !apellido || !email || !password) {
        return res.redirect('/login?error=' + encodeURIComponent('Todos los campos son obligatorios') + '#register');
    }
    
    if (password !== confirmPassword) {
        return res.redirect('/login?error=' + encodeURIComponent('Las contraseñas no coinciden') + '#register');
    }
    
    if (password.length < 6) {
        return res.redirect('/login?error=' + encodeURIComponent('La contraseña debe tener al menos 6 caracteres') + '#register');
    }
    
    try {
        // Verificar si el email ya existe
        const existingUser = await pool.query(
            'SELECT id FROM usuarios WHERE LOWER(email) = LOWER($1)',
            [email]
        );
        
        if (existingUser.rows.length > 0) {
            return res.redirect('/login?error=' + encodeURIComponent('Este email ya está registrado') + '#register');
        }
        
        // Hashear contraseña con cryptography-password-js
        const hashedPassword = await hashPasswordSecure(password);
        
        console.log('📏 Longitud del hash generado:', hashedPassword.length);
        
        // Crear usuario
        const result = await pool.query(
    `INSERT INTO usuarios 
     (nombre, apellido, email, password_hash, tipo_usuario, activo, fecha_registro, ultimo_acceso) 
     VALUES ($1, $2, $3, $4, 'estudiante', TRUE, NOW(), NOW())
     RETURNING id, nombre, apellido, email, tipo_usuario`,
    [nombre, apellido, email, hashedPassword]
);
        
        const newUser = result.rows[0];
        
        // Iniciar sesión automáticamente
        req.login(newUser, (err) => {
            if (err) {
                console.error('Error al iniciar sesión:', err);
                return res.redirect('/login?error=' + encodeURIComponent('Usuario creado, pero error al iniciar sesión. Intenta hacer login.'));
            }
            
            // ✅ CRÍTICO: Guardar userId en sesión
            req.session.userId = newUser.id;
            console.log('✅ Registro exitoso. User ID:', newUser.id);
            
            res.redirect('/dashboard');
        });
        
    } catch (error) {
        console.error('❌ Error en registro:', error);
        console.error('Detalles del error:', error.message);
        return res.redirect('/login?error=' + encodeURIComponent('Error en el servidor: ' + error.message) + '#register');
    }
});


// ============================================
// RUTAS DE MODO ESTUDIO Y POMODORO
// ============================================

// Ruta: Modo Estudio (página de selección)
app.get('/study-mode', requireAuth, requireStudent, async (req, res) => {
    res.render('pages/study-mode', {  // ✅ Cambiado
        user: req.user
    });
});

app.get('/pomodoro', requireAuth, requireStudent, async (req, res) => {
    try {
        const materiasResult = await pool.query(
            'SELECT * FROM materias WHERE usuario_id = $1 ORDER BY nombre',
            [req.user.id]
        );

        // ✅ AGREGAR: Cargar tareas pendientes del usuario
        const tareasResult = await pool.query(
            `SELECT t.id, t.titulo, m.nombre as materia_nombre
             FROM tareas t
             LEFT JOIN materias m ON t.materia_id = m.id
             WHERE t.usuario_id = $1 AND t.completada = FALSE
             ORDER BY t.fecha_vencimiento ASC`,
            [req.user.id]
        );

        res.render('pages/pomodoro', {
            user: req.user,
            materias: materiasResult.rows,
            tareas: tareasResult.rows  // ✅ AGREGAR ESTA LÍNEA
        });
    } catch (error) {
        console.error('Error al cargar pomodoro:', error);
        res.status(500).send('Error al cargar la página');
    }
});

// ✅ Ruta única: Crear sesión YA completada
app.post('/api/pomodoro/complete', requireAuth, async (req, res) => {
    try {
        const { materiaId, tarea, interruptions, duracionMinutos } = req.body;
        
        // Insertar sesión YA completada (completada=TRUE desde el inicio)
        const result = await pool.query(
            `INSERT INTO sesiones_pomodoro 
             (usuario_id, materia_id, notas, fecha_inicio, tipo, duracion_minutos, completada, interrupciones) 
             VALUES ($1, $2, $3, NOW(), 'trabajo', $4, TRUE, $5) 
             RETURNING id`,
            [
                req.user.id, 
                materiaId || null, 
                tarea || null,
                duracionMinutos || 25,
                interruptions || 0
            ]
        );

        res.json({ 
            success: true,
            sessionId: result.rows[0].id 
        });
    } catch (error) {
        console.error('Error al guardar sesión pomodoro:', error);
        res.status(500).json({ error: 'Error al guardar sesión' });
    }
});

// API: Obtener estadísticas del día
app.get('/api/pomodoro/stats', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT 
                COUNT(*) FILTER (WHERE completada = TRUE AND DATE(fecha_inicio) = CURRENT_DATE) as today_pomodoros,
                COALESCE(SUM(duracion_minutos) FILTER (WHERE completada = TRUE AND DATE(fecha_inicio) = CURRENT_DATE), 0) / 60.0 as today_hours,
                MAX(streak) as best_streak
             FROM (
                SELECT 
                    duracion_minutos,
                    completada,
                    fecha_inicio,
                    COUNT(*) OVER (
                        PARTITION BY usuario_id, DATE(fecha_inicio)
                        ORDER BY fecha_inicio
                    ) as streak
                FROM sesiones_pomodoro
                WHERE usuario_id = $1 AND completada = TRUE
             ) subquery`,
            [req.user.id]
        );

        // Calcular racha actual
        const streakResult = await pool.query(
            `WITH daily_counts AS (
                SELECT DATE(fecha_inicio) as dia
                FROM sesiones_pomodoro
                WHERE usuario_id = $1 AND completada = TRUE
                GROUP BY DATE(fecha_inicio)
                HAVING COUNT(*) > 0
                ORDER BY dia DESC
            ),
            streak_calc AS (
                SELECT dia,
                    dia - (ROW_NUMBER() OVER (ORDER BY dia))::integer * INTERVAL '1 day' AS grp
                FROM daily_counts
            )
            SELECT COUNT(*) as current_streak
            FROM streak_calc
            WHERE grp = (SELECT grp FROM streak_calc LIMIT 1)`,
            [req.user.id]
        );

        res.json({
            todayPomodoros: parseInt(result.rows[0].today_pomodoros) || 0,
            todayHours: parseFloat(result.rows[0].today_hours).toFixed(1) || 0,
            currentStreak: parseInt(streakResult.rows[0]?.current_streak) || 0,
            bestStreak: parseInt(result.rows[0].best_streak) || 0
        });
    } catch (error) {
        console.error('Error al obtener estadísticas:', error);
        res.status(500).json({ error: 'Error al cargar estadísticas' });
    }
});

// API: Obtener historial del día
app.get('/api/pomodoro/history', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT 
                sp.id,
                sp.fecha_inicio,
                sp.duracion_minutos,
                sp.interrupciones,
                sp.completada,
                sp.notas,
                m.nombre as materia_nombre
             FROM sesiones_pomodoro sp
             LEFT JOIN materias m ON sp.materia_id = m.id
             WHERE sp.usuario_id = $1 
             AND DATE(sp.fecha_inicio) = CURRENT_DATE
             ORDER BY sp.fecha_inicio DESC
             LIMIT 20`,
            [req.user.id]
        );

        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener historial:', error);
        res.status(500).json({ error: 'Error al cargar historial' });
    }
});

// API: Obtener estadísticas semanales
app.get('/api/pomodoro/weekly', requireAuth, async (req, res) => {
    try {
        // Obtener los últimos 7 días (lunes a domingo de esta semana)
        const result = await pool.query(
            `WITH week_days AS (
                SELECT 
                    generate_series(
                        date_trunc('week', CURRENT_DATE),
                        date_trunc('week', CURRENT_DATE) + INTERVAL '6 days',
                        INTERVAL '1 day'
                    )::date AS dia
            )
            SELECT 
                wd.dia,
                COALESCE(COUNT(sp.id), 0) as count,
                wd.dia = CURRENT_DATE as is_today
            FROM week_days wd
            LEFT JOIN sesiones_pomodoro sp 
                ON DATE(sp.fecha_inicio) = wd.dia 
                AND sp.usuario_id = $1 
                AND sp.completada = TRUE
            GROUP BY wd.dia
            ORDER BY wd.dia`,
            [req.user.id]
        );

        const days = result.rows.map(row => ({
            count: parseInt(row.count),
            isToday: row.is_today
        }));

        const total = days.reduce((sum, day) => sum + day.count, 0);
        const hours = (total * 25 / 60).toFixed(1);

        res.json({
            days: days,
            total: total,
            hours: hours
        });
    } catch (error) {
        console.error('Error al obtener estadísticas semanales:', error);
        res.status(500).json({ error: 'Error al cargar estadísticas semanales' });
    }
});

// API: Obtener estadísticas globales para study-mode
app.get('/api/study/stats', requireAuth, async (req, res) => {
    try {
        const pomodoroStats = await pool.query(
            `SELECT 
                COUNT(*) FILTER (WHERE completada = TRUE AND DATE(fecha_inicio) = CURRENT_DATE) as today_pomodoros,
                COALESCE(SUM(duracion_minutos) FILTER (WHERE completada = TRUE AND DATE(fecha_inicio) = CURRENT_DATE), 0) / 60.0 as today_hours
             FROM sesiones_pomodoro
             WHERE usuario_id = $1`,
            [req.user.id]
        );

        const flashcardStats = await pool.query(
            `SELECT COUNT(*) as total_flashcards
             FROM flashcards
             WHERE usuario_id = $1`,
            [req.user.id]
        );

        res.json({
            flashcardsActivas: parseInt(flashcardStats.rows[0].total_flashcards) || 0,
            pomodorosHoy: parseInt(pomodoroStats.rows[0].today_pomodoros) || 0,
            tiempoTotal: parseFloat(pomodoroStats.rows[0].today_hours).toFixed(1) || 0
        });
    } catch (error) {
        console.error('Error al obtener estadísticas globales:', error);
        res.status(500).json({ error: 'Error al cargar estadísticas' });
    }
});

// =====================================================
// 📊 RUTAS DE SESIONES DE ESTUDIO (TRACKING)
// =====================================================

// POST - Iniciar nueva sesión de estudio
app.post('/api/sesiones/start', requireAuth, async (req, res) => {
    try {
        const { materia_id } = req.body;
        
        // ✅ CAMBIO CRÍTICO: Verificar si ya existe sesión activa
        const sesionActiva = await db.getActiveStudySession(req.session.userId);
        if (sesionActiva) {
            console.log('♻️ Ya existe sesión activa, reutilizando:', sesionActiva.id);
            // ✅ Devolver la sesión existente en lugar de crear una nueva
            return res.json({ 
                success: true, 
                sesion: sesionActiva,
                reused: true  // ✅ Flag para indicar que se reutilizó
            });
        }
        
        // ✅ SOLO crear nueva sesión si NO existe ninguna
        const nuevaSesion = await db.startStudySession(
            req.session.userId, 
            materia_id || null
        );
        
        console.log('✅ Nueva sesión de estudio iniciada:', nuevaSesion.id);
        res.json({ 
            success: true, 
            sesion: nuevaSesion 
        });
        
    } catch (error) {
        console.error('❌ Error al iniciar sesión de estudio:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error al iniciar sesión' 
        });
    }
});

// PUT - Finalizar sesión de estudio
app.put('/api/sesiones/:id/end', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        const sesionFinalizada = await db.endStudySession(id);
        
        if (!sesionFinalizada) {
            return res.status(404).json({ 
                success: false, 
                error: 'Sesión no encontrada o ya finalizada' 
            });
        }
        
        res.json({ 
            success: true, 
            sesion: sesionFinalizada 
        });
        
    } catch (error) {
        console.error('❌ Error al finalizar sesión:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error al finalizar sesión' 
        });
    }
});

// GET - Obtener sesión activa del usuario
app.get('/api/sesiones/active', requireAuth, async (req, res) => {
    try {
        const sesionActiva = await db.getActiveStudySession(req.session.userId);
        
        res.json({ 
            success: true, 
            sesion: sesionActiva 
        });
        
    } catch (error) {
        console.error('❌ Error al obtener sesión activa:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error al obtener sesión' 
        });
    }
});

// PUT - Actualizar heartbeat (mantener sesión viva)
app.put('/api/sesiones/:id/heartbeat', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        await db.updateStudySessionHeartbeat(id);
        
        res.json({ 
            success: true, 
            message: 'Heartbeat actualizado' 
        });
        
    } catch (error) {
        console.error('❌ Error al actualizar heartbeat:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error al actualizar heartbeat' 
        });
    }
});

// GET - Obtener historial de sesiones
app.get('/api/sesiones/history', requireAuth, async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 20;
        
        const historial = await db.getStudySessionHistory(
            req.session.userId, 
            limit
        );
        
        res.json({ 
            success: true, 
            sesiones: historial 
        });
        
    } catch (error) {
        console.error('❌ Error al obtener historial:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error al obtener historial' 
        });
    }
});

// POST - Cerrar sesiones abandonadas (tarea de mantenimiento)
app.post('/api/sesiones/cleanup', requireAuth, async (req, res) => {
    try {
        const cerradas = await db.closeAbandonedSessions();
        
        res.json({ 
            success: true, 
            sesiones_cerradas: cerradas,
            message: `${cerradas} sesión(es) abandonada(s) cerrada(s)` 
        });
        
    } catch (error) {
        console.error('❌ Error en cleanup:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error en cleanup' 
        });
    }
});

// ✅ NUEVO: Endpoint POST para sendBeacon (compatible con beforeunload)
app.post('/api/sesiones/:id/end-beacon', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        const sesionFinalizada = await db.endStudySession(id);
        
        if (!sesionFinalizada) {
            return res.status(404).json({ 
                success: false, 
                error: 'Sesión no encontrada o ya finalizada' 
            });
        }
        
        console.log('✅ Sesión finalizada con sendBeacon:', id);
        res.json({ 
            success: true, 
            sesion: sesionFinalizada 
        });
        
    } catch (error) {
        console.error('❌ Error al finalizar sesión con beacon:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Error al finalizar sesión' 
        });
    }
});

// =====================================================
// 🏷️ RUTAS DE GESTIÓN DE ETIQUETAS
// =====================================================

// GET - Obtener todas las etiquetas del usuario autenticado
app.get('/api/etiquetas', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM etiquetas WHERE usuario_id = $1 ORDER BY nombre ASC',
            [req.session.userId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error('❌ Error al obtener etiquetas:', error);
        res.status(500).json({ error: 'Error al obtener etiquetas' });
    }
});

// POST - Crear nueva etiqueta
app.post('/api/etiquetas', requireAuth, async (req, res) => {
    try {
        const { nombre, color, descripcion } = req.body;
        
        // Validación básica
        if (!nombre || nombre.trim().length === 0) {
            return res.status(400).json({ error: 'El nombre es obligatorio' });
        }
        
        const result = await pool.query(
            `INSERT INTO etiquetas (usuario_id, nombre, color, descripcion)
             VALUES ($1, $2, $3, $4) 
             RETURNING *`,
            [req.session.userId, nombre.trim(), color || '#6B7280', descripcion || null]
        );
        
        console.log('✅ Etiqueta creada:', result.rows[0].nombre);
        
        // ✅ CAMBIO: Retornar el objeto completo (incluye id, nombre, color, etc.)
        res.status(201).json(result.rows[0]);
        
    } catch (error) {
        console.error('❌ Error al crear etiqueta:', error);
        
        // Manejo de error de duplicado
        if (error.constraint === 'nombre_unico_por_usuario') {
            return res.status(400).json({ 
                error: 'Ya existe una etiqueta con ese nombre' 
            });
        }
        
        res.status(500).json({ error: 'Error al crear etiqueta' });
    }
});

// PUT - Actualizar etiqueta existente
app.put('/api/etiquetas/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, color, descripcion } = req.body;
        
        // Validación
        if (!nombre || nombre.trim().length === 0) {
            return res.status(400).json({ error: 'El nombre es obligatorio' });
        }
        
        const result = await pool.query(
            `UPDATE etiquetas 
             SET nombre = $1, color = $2, descripcion = $3
             WHERE id = $4 AND usuario_id = $5 
             RETURNING *`,
            [nombre.trim(), color || '#6B7280', descripcion || null, id, req.session.userId]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Etiqueta no encontrada' });
        }
        
        console.log('✅ Etiqueta actualizada:', result.rows[0].nombre);
        res.json(result.rows[0]);
        
    } catch (error) {
        console.error('❌ Error al actualizar etiqueta:', error);
        
        if (error.constraint === 'nombre_unico_por_usuario') {
            return res.status(400).json({ 
                error: 'Ya existe otra etiqueta con ese nombre' 
            });
        }
        
        res.status(500).json({ error: 'Error al actualizar etiqueta' });
    }
});

// DELETE - Eliminar etiqueta
app.delete('/api/etiquetas/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Eliminar etiqueta (las relaciones se eliminan automáticamente por CASCADE)
        const result = await pool.query(
            'DELETE FROM etiquetas WHERE id = $1 AND usuario_id = $2 RETURNING *',
            [id, req.session.userId]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Etiqueta no encontrada' });
        }
        
        console.log('✅ Etiqueta eliminada:', result.rows[0].nombre);
        res.json({ 
            message: 'Etiqueta eliminada correctamente', 
            etiqueta: result.rows[0] 
        });
        
    } catch (error) {
        console.error('❌ Error al eliminar etiqueta:', error);
        res.status(500).json({ error: 'Error al eliminar etiqueta' });
    }
});

// =====================================================
// 🏷️ RUTAS DE RELACIÓN: APUNTES ↔ ETIQUETAS
// =====================================================

// GET - Obtener todas las etiquetas de un apunte específico
app.get('/api/apuntes/:id/etiquetas', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que el apunte pertenece al usuario
        const apunteCheck = await pool.query(
            'SELECT id FROM apuntes WHERE id = $1 AND usuario_id = $2',
            [id, req.session.userId]
        );
        
        if (apunteCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Apunte no encontrado' });
        }
        
        // Obtener etiquetas del apunte
        const result = await pool.query(
            `SELECT e.id, e.nombre, e.color, e.descripcion, ae.fecha_asignacion
             FROM etiquetas e
             INNER JOIN apuntes_etiquetas ae ON e.id = ae.etiqueta_id
             WHERE ae.apunte_id = $1 AND e.usuario_id = $2
             ORDER BY e.nombre ASC`,
            [id, req.session.userId]
        );
        
        res.json(result.rows);
        
    } catch (error) {
        console.error('❌ Error al obtener etiquetas del apunte:', error);
        res.status(500).json({ error: 'Error al obtener etiquetas' });
    }
});

// POST - Asignar etiqueta a un apunte
app.post('/api/apuntes/:id/etiquetas/:etiquetaId', requireAuth, async (req, res) => {
    try {
        const { id, etiquetaId } = req.params;
        
        // Verificar que el apunte y la etiqueta pertenecen al usuario
        const verificacion = await pool.query(
            `SELECT 
                (SELECT COUNT(*) FROM apuntes WHERE id = $1 AND usuario_id = $3) as apunte_valido,
                (SELECT COUNT(*) FROM etiquetas WHERE id = $2 AND usuario_id = $3) as etiqueta_valida`,
            [id, etiquetaId, req.session.userId]
        );
        
        const { apunte_valido, etiqueta_valida } = verificacion.rows[0];
        
        if (apunte_valido === '0') {
            return res.status(404).json({ error: 'Apunte no encontrado' });
        }
        
        if (etiqueta_valida === '0') {
            return res.status(404).json({ error: 'Etiqueta no encontrada' });
        }
        
        // Insertar relación (ON CONFLICT evita duplicados)
        await pool.query(
            `INSERT INTO apuntes_etiquetas (apunte_id, etiqueta_id)
             VALUES ($1, $2) 
             ON CONFLICT (apunte_id, etiqueta_id) DO NOTHING`,
            [id, etiquetaId]
        );
        
        console.log(`✅ Etiqueta ${etiquetaId} asignada al apunte ${id}`);
        res.json({ message: 'Etiqueta asignada correctamente al apunte' });
        
    } catch (error) {
        console.error('❌ Error al asignar etiqueta al apunte:', error);
        res.status(500).json({ error: 'Error al asignar etiqueta' });
    }
});

// DELETE - Quitar etiqueta de un apunte
app.delete('/api/apuntes/:id/etiquetas/:etiquetaId', requireAuth, async (req, res) => {
    try {
        const { id, etiquetaId } = req.params;
        
        const result = await pool.query(
            `DELETE FROM apuntes_etiquetas 
             WHERE apunte_id = $1 AND etiqueta_id = $2
             RETURNING *`,
            [id, etiquetaId]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Relación no encontrada' });
        }
        
        console.log(`✅ Etiqueta ${etiquetaId} removida del apunte ${id}`);
        res.json({ message: 'Etiqueta removida correctamente del apunte' });
        
    } catch (error) {
        console.error('❌ Error al remover etiqueta del apunte:', error);
        res.status(500).json({ error: 'Error al remover etiqueta' });
    }
});

// Endpoint: Estadísticas combinadas de estudio (Sesiones + Pomodoro)
app.get('/api/analytics/combined-study-stats', requireAuth, async (req, res) => {
    try {
        const sesiones = await db.getCombinedStudyStats(req.session.userId);
        res.json({ success: true, sesiones });
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
});

// ✅ Ejecutar limpieza de sesiones abandonadas cada 10 minutos
setInterval(async () => {
    try {
        const cerradas = await db.closeAbandonedSessions();
        if (cerradas > 0) {
            console.log(`🧹 Limpieza automática: ${cerradas} sesión(es) cerrada(s)`);
        }
    } catch (error) {
        console.error('❌ Error en limpieza automática:', error);
    }
}, 10 * 60 * 1000); // Cada 10 minutos



//  VISTAS
// 📊 NUEVA RUTA: Vista de Productividad por Materia
app.get('/api/vistas/productividad-materias', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_productividad_por_materia
            WHERE usuario_id = $1
            ORDER BY tareas_completadas DESC, total_apuntes DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista productividad:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 2: Tareas Pendientes Prioritarias
app.get('/api/vistas/tareas-urgentes', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_tareas_pendientes_prioritarias
            WHERE usuario_id = $1
            ORDER BY 
                CASE 
                    WHEN fecha_vencimiento < CURRENT_DATE THEN 1
                    ELSE 2
                END,
                nivel_prioridad DESC,
                fecha_vencimiento ASC
            LIMIT 10
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista tareas urgentes:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 3: Actividad del Usuario
app.get('/api/actividad-usuario', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_actividad_usuario
            WHERE usuario_id = $1
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows[0] || null });
    } catch (error) {
        console.error('❌ Error al cargar vista actividad usuario:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 4: Rendimiento de Flashcards
app.get('/api/rendimiento-flashcards', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_rendimiento_flashcards
            WHERE usuario_id = $1
            ORDER BY nivel_dominio_promedio DESC, total_flashcards DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista rendimiento flashcards:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 5: Distribución de Tareas por Materia
app.get('/api/vistas/distribucion-tareas', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_distribucion_tareas_materias
            WHERE usuario_id = $1
            ORDER BY numero_tareas DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista distribución tareas:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 6: Tareas por Estado y Prioridad
app.get('/api/vistas/tareas-por-estado', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_tareas_por_estado
            WHERE usuario_id = $1
            ORDER BY orden_estado, nivel_prioridad DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista tareas por estado:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 7: Resumen de Sesiones Pomodoro
app.get('/api/vistas/pomodoro-resumen', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_sesiones_pomodoro_resumen
            WHERE usuario_id = $1
            ORDER BY tasa_completitud DESC, total_pomodoros DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista pomodoro resumen:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 8: Apuntes más referenciados
app.get('/api/vistas/apuntes-destacados', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_apuntes_mas_referenciados
            WHERE usuario_id = $1
            ORDER BY puntaje_referencia DESC, flashcards_vinculadas DESC
            LIMIT 10
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista apuntes destacados:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 9: Materias en Riesgo
app.get('/api/vistas/materias-en-riesgo', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_materias_en_riesgo
            WHERE usuario_id = $1
            ORDER BY 
                CASE 
                    WHEN nivel_riesgo LIKE '%CRÍTICO%' THEN 1
                    WHEN nivel_riesgo LIKE '%ATENCIÓN%' THEN 2
                    WHEN nivel_riesgo LIKE '%VIGILAR%' THEN 3
                    ELSE 4
                END,
                dias_sin_actividad DESC
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista materias en riesgo:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// 📊 VISTA 10: Progreso Semanal de Tareas
app.get('/api/vistas/progreso-semanal', requireAuth, async (req, res) => {
    try {
        const query = `
            SELECT * FROM vista_progreso_semanal_tareas
            WHERE usuario_id = $1
            ORDER BY inicio_semana DESC
            LIMIT 12
        `;
        
        const result = await db.pool.query(query, [req.session.userId]);
        res.json({ success: true, data: result.rows });
    } catch (error) {
        console.error('❌ Error al cargar vista progreso semanal:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});


// ==================== MANEJO DE ERRORES ====================

app.use((req, res) => {
    res.status(404).send(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>404 - Página no encontrada</title>
            <style>
                body {
                    font-family: 'Inter', sans-serif;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    height: 100vh;
                    margin: 0;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: white;
                }
                .error-container {
                    text-align: center;
                }
                h1 {
                    font-size: 8rem;
                    margin: 0;
                }
                p {
                    font-size: 1.5rem;
                    margin: 1rem 0;
                }
                a {
                    color: white;
                    text-decoration: none;
                    border: 2px solid white;
                    padding: 0.75rem 2rem;
                    border-radius: 50px;
                    display: inline-block;
                    margin-top: 1rem;
                    transition: all 0.3s ease;
                }
                a:hover {
                    background: white;
                    color: #667eea;
                }
            </style>
        </head>
        <body>
            <div class="error-container">
                <h1>404</h1>
                <p>Página no encontrada</p>
                <a href="/">Volver al inicio</a>
            </div>
        </body>
        </html>
    `);
});

app.use((err, req, res, next) => {
    console.error('Error del servidor:', err.stack);
    res.status(500).json({ 
        success: false, 
        error: 'Error interno del servidor',
        message: err.message 
    });
});



// Middleware de error general
app.use((err, req, res, next) => {
    console.error('Error del servidor:', err.stack);
    res.status(500).json({ 
        success: false, 
        error: 'Error interno del servidor',
        message: err.message 
    });
});

// ==================== INICIAR SERVIDOR ====================

app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════╗
║                                                    ║
║            🚀  NEXUS STUDY SERVER RUNNING          ║
║                                                    ║
║  Servidor:  http://localhost:${PORT}                ║
║  Estado:    ✅ Activo                              ║
║  Sesiones:  ✅ Habilitadas                         ║
║                                                    ║
║  CRUD ENDPOINTS DISPONIBLES:                       ║
║                                                    ║
║  🏷️ ETIQUETAS (NUEVO):                             ║
║  • GET    /api/etiquetas      → Listar etiquetas  ║
║  • POST   /api/etiquetas      → Crear etiqueta    ║
║  • PUT    /api/etiquetas/:id  → Actualizar etiq.  ║
║  • DELETE /api/etiquetas/:id  → Eliminar etiq.    ║
║                                                    ║
║  🏷️ APUNTES + ETIQUETAS:                           ║
║  • GET    /api/apuntes/:id/etiquetas              ║
║  • POST   /api/apuntes/:id/etiquetas/:etiquetaId  ║
║  • DELETE /api/apuntes/:id/etiquetas/:etiquetaId  ║
║                                                    ║
║  🏷️ TAREAS + ETIQUETAS:                            ║
║  • GET    /api/tareas/:id/etiquetas               ║
║  • POST   /api/tareas/:id/etiquetas/:etiquetaId   ║
║  • DELETE /api/tareas/:id/etiquetas/:etiquetaId   ║
║                                                    ║
║  📝 TAREAS:                                        ║
║  • POST   /api/tasks          → Crear tarea       ║
║  • PUT    /api/tasks/:id      → Actualizar tarea  ║
║  • PATCH  /api/tasks/:id/toggle → Toggle completada║
║  • DELETE /api/tasks/:id      → Eliminar tarea    ║
║                                                    ║
║  📖 APUNTES:                                       ║
║  • POST   /api/notes          → Crear apunte      ║
║  • PUT    /api/notes/:id      → Actualizar apunte ║
║  • DELETE /api/notes/:id      → Eliminar apunte   ║
║                                                    ║
║  📚 MATERIAS:                                      ║
║  • POST   /api/subjects       → Crear materia     ║
║  • PUT    /api/subjects/:id   → Actualizar materia║
║  • DELETE /api/subjects/:id   → Eliminar materia  ║
║                                                    ║
║  🔗 RECURSOS:                                      ║
║  • GET    /api/subjects/:id/resources             ║
║  • POST   /api/subjects/:id/resources             ║
║  • DELETE /api/subjects/:id/resources/:resourceId ║
║                                                    ║
║  📅 HORARIOS:                                      ║
║  • GET    /api/subjects/:id/schedule              ║
║  • POST   /api/subjects/:id/schedule              ║
║  • DELETE /api/subjects/:id/schedule/:scheduleId  ║
║                                                    ║
║  🔐 AUTENTICACIÓN:                                 ║
║  • POST   /login              → Iniciar sesión    ║
║  • GET    /logout             → Cerrar sesión     ║
║                                                    ║
╚════════════════════════════════════════════════════╝
    `);
});

process.on('SIGTERM', () => {
    console.log('SIGTERM recibido. Cerrando servidor...');
    process.exit(0);
});

process.on('SIGINT', () => {
    console.log('\nSIGINT recibido. Cerrando servidor...');
    process.exit(0);
});

// =====================================================
// 🔔 CRON JOB: Verificar recordatorios cada 5 minutos
// =====================================================
setInterval(async () => {
    try {
        console.log('🔔 [CRON] Verificando recordatorios automáticamente...');
        const created = await db.checkAndCreateReminders();
        if (created > 0) {
            console.log(`✅ [CRON] ${created} recordatorio(s) creado(s)`);
        }
    } catch (error) {
        console.error('❌ [CRON] Error al verificar recordatorios:', error);
    }
}, 5 * 60 * 1000); // Cada 5 minutos

console.log('✅ CRON JOB de recordatorios iniciado (cada 5 minutos)');

// =====================================================
// 🔔 CRON JOB: Verificar recordatorios cada 5 minutos
// =====================================================
setInterval(async () => {
    try {
        console.log('🔔 [CRON] Verificando recordatorios automáticamente...');
        const created = await db.checkAndCreateReminders();
        if (created > 0) {
            console.log(`✅ [CRON] ${created} recordatorio(s) creado(s)`);
        }
    } catch (error) {
        console.error('❌ [CRON] Error al verificar recordatorios:', error);
    }
}, 5 * 60 * 1000); // Cada 5 minutos

console.log('✅ CRON JOB de recordatorios iniciado (cada 5 minutos)');