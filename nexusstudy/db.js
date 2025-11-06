// =====================================================
// NEXUS STUDY - Configuración de Conexión a PostgreSQL
// db.js
// =====================================================

import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';
dotenv.config();

console.log('Password leída del .env:', process.env.DB_PASSWORD);

// Configuración del pool de conexiones
const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'nexus_study_db',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'tu_contraseña_aqui',
    
    // Configuración del pool
    max: 20, // Máximo de conexiones
    idleTimeoutMillis: 30000, // Tiempo de espera antes de cerrar conexión idle
    connectionTimeoutMillis: 2000, // Tiempo máximo de espera para obtener conexión
});

// Event listener para errores del pool
pool.on('error', (err, client) => {
    console.error('Error inesperado en el cliente de PostgreSQL:', err);
    process.exit(-1);
});

// Event listener para cuando se conecta exitosamente
pool.on('connect', () => {
    console.log('✅ Conexión establecida con PostgreSQL');
});

// Función para probar la conexión
const testConnection = async () => {
    try {
        const client = await pool.connect();
        const result = await client.query('SELECT NOW()');
        console.log('🔗 Base de datos conectada:', result.rows[0].now);
        client.release();
        return true;
    } catch (err) {
        console.error('❌ Error al conectar con la base de datos:', err.message);
        return false;
    }
};

// Función helper para queries
const query = async (text, params) => {
    const start = Date.now();
    try {
        const res = await pool.query(text, params);
        const duration = Date.now() - start;
        console.log('Consulta ejecutada', { text, duration, rows: res.rowCount });
        return res;
    } catch (error) {
        console.error('Error en query:', error.message);
        throw error;
    }
};

// Función para transacciones
const transaction = async (callback) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

// Funciones CRUD genéricas

// Obtener todos los registros de una tabla
const getAll = async (tableName, orderBy = 'id') => {
    const query = `SELECT * FROM ${tableName} ORDER BY ${orderBy}`;
    const result = await pool.query(query);
    return result.rows;
};

// Obtener un registro por ID
const getById = async (tableName, id) => {
    const query = `SELECT * FROM ${tableName} WHERE id = $1`;
    const result = await pool.query(query, [id]);
    return result.rows[0];
};

// Insertar un nuevo registro - MEJORADO
const insert = async (tableName, data) => {
    // Filtrar valores undefined y null vacíos, pero mantener valores explícitos
    const cleanData = {};
    Object.keys(data).forEach(key => {
        if (data[key] !== undefined) {
            cleanData[key] = data[key];
        }
    });
    
    const keys = Object.keys(cleanData);
    const values = Object.values(cleanData);
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    
    const queryText = `
        INSERT INTO ${tableName} (${keys.join(', ')})
        VALUES (${placeholders})
        RETURNING *
    `;
    
    console.log('🔵 INSERT Query:', queryText);
    console.log('🔵 INSERT Values:', values);
    
    const result = await pool.query(queryText, values);
    return result.rows[0];
};

// Actualizar un registro - MEJORADO
const update = async (tableName, id, data) => {
    // ✅ CRÍTICO: Filtrar SOLO undefined, mantener null y valores falsy válidos
    const cleanData = {};
    Object.keys(data).forEach(key => {
        // No excluir si es 0, false, '', o null (solo undefined)
        if (data[key] !== undefined) {
            cleanData[key] = data[key];
        }
    });
    
    const keys = Object.keys(cleanData);
    const values = Object.values(cleanData);
    const setClause = keys.map((key, i) => `${key} = $${i + 1}`).join(', ');
    
    const queryText = `
        UPDATE ${tableName}
        SET ${setClause}
        WHERE id = $${keys.length + 1}
        RETURNING *
    `;
    
    console.log('🟡 UPDATE Query:', queryText);
    console.log('🟡 UPDATE Values:', [...values, id]);
    
    const result = await pool.query(queryText, [...values, id]);
    return result.rows[0];
};

// Eliminar un registro
const deleteById = async (tableName, id) => {
    const query = `DELETE FROM ${tableName} WHERE id = $1 RETURNING *`;
    const result = await pool.query(query, [id]);
    return result.rows[0];
};

// Funciones específicas para Nexus Study

// Obtener apuntes de un usuario
const getNotesbyUser = async (userId) => {
    const query = `
        SELECT 
            a.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji
        FROM apuntes a
        LEFT JOIN materias m ON a.materia_id = m.id
        WHERE a.usuario_id = $1
        ORDER BY a.fecha_creacion DESC
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Obtener tareas pendientes de un usuario
const getPendingTasks = async (userId) => {
    const query = `
        SELECT 
            t.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji,
            p.nombre as prioridad_nombre
        FROM tareas t
        INNER JOIN materias m ON t.materia_id = m.id
        INNER JOIN prioridad_tarea p ON t.prioridad_id = p.id
        WHERE t.usuario_id = $1 AND t.completada = FALSE
        ORDER BY t.fecha_vencimiento ASC
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Obtener materias de un usuario con estadísticas - MEJORADO CON EMOJI
const getSubjectsWithStats = async (userId) => {
    const query = `
        SELECT 
    m.*,
    COUNT(DISTINCT a.id) as total_apuntes,
    COUNT(DISTINCT t.id) as total_tareas,
    COALESCE(
    json_agg(DISTINCT h.dia_semana) FILTER (WHERE h.dia_semana IS NOT NULL),
    '[]'::json
) as dias_clase,
    
    -- ✅ NUEVO: Detectar materias sin ningún contenido
    NOT EXISTS (
        SELECT 1 FROM apuntes ap WHERE ap.materia_id = m.id
    ) AND NOT EXISTS (
        SELECT 1 FROM tareas ta WHERE ta.materia_id = m.id
    ) AND NOT EXISTS (
        SELECT 1 FROM flashcards fl WHERE fl.materia_id = m.id
    ) as materia_vacia
    
        FROM materias m
        LEFT JOIN apuntes a ON m.id = a.materia_id
        LEFT JOIN tareas t ON m.id = t.materia_id
        LEFT JOIN horarios h ON m.id = h.materia_id
        WHERE m.usuario_id = $1
        GROUP BY m.id
        ORDER BY m.fecha_creacion DESC
    `;
    const result = await pool.query(query, [userId]);
    
    console.log('📚 Materias cargadas con emoji:', result.rows.map(m => ({ 
        id: m.id, 
        nombre: m.nombre, 
        emoji: m.emoji,
        color: m.color,
        dias_clase: m.dias_clase 
    })));
    
    return result.rows;
};

// Obtener estadísticas del dashboard
const getDashboardStats = async (userId) => {
    const query = `
        SELECT 
            -- Estadísticas básicas
            (SELECT COUNT(*) FROM apuntes WHERE usuario_id = $1) as total_apuntes,
            (SELECT COUNT(*) FROM materias WHERE usuario_id = $1 AND activa = TRUE) as materias_activas,
            (SELECT COUNT(*) FROM tareas WHERE usuario_id = $1 AND completada = FALSE) as tareas_pendientes,
            4 as juegos_disponibles,  -- ✅ Valor fijo: 4 juegos (hardcoded en games.ejs)
            
            -- ✅ Minutos totales esta semana
            (SELECT COALESCE(SUM(duracion_minutos), 0) 
             FROM sesiones_estudio 
             WHERE usuario_id = $1 
             AND fecha_inicio >= CURRENT_DATE - INTERVAL '7 days') as minutos_esta_semana,
            
            -- ✅ Promedio diario esta semana
            (SELECT COALESCE(AVG(daily_minutes), 0)
             FROM (
                 SELECT DATE(fecha_inicio) as study_date, 
                        SUM(duracion_minutos) as daily_minutes
                 FROM sesiones_estudio
                 WHERE usuario_id = $1 
                 AND fecha_inicio >= CURRENT_DATE - INTERVAL '7 days'
                 GROUP BY DATE(fecha_inicio)
             ) as daily_stats) as promedio_diario_minutos,
            
            -- ✅ Días con sesiones de estudio esta semana (racha)
            (SELECT COUNT(DISTINCT DATE(fecha_inicio))
             FROM sesiones_estudio
             WHERE usuario_id = $1 
             AND fecha_inicio >= CURRENT_DATE - INTERVAL '7 days') as dias_estudiados_semana,
            
            -- ✅ Actividad por día de la semana (últimos 7 días)
            (SELECT json_agg(day_data ORDER BY day_num)
             FROM (
                 SELECT 
                     EXTRACT(DOW FROM d.day) as day_num,
                     TO_CHAR(d.day, 'Dy') as day_name,
                     COALESCE(SUM(se.duracion_minutos), 0) as minutes
                 FROM (
                     SELECT generate_series(
                         CURRENT_DATE - INTERVAL '6 days',
                         CURRENT_DATE,
                         '1 day'::interval
                     )::date as day
                 ) d
                 LEFT JOIN sesiones_estudio se ON DATE(se.fecha_inicio) = d.day 
                     AND se.usuario_id = $1
                 GROUP BY d.day
                 ORDER BY d.day
             ) as day_data) as actividad_semanal
    `;
    
    const result = await pool.query(query, [userId]);
    const stats = result.rows[0];
    
    // Calcular productividad (% del objetivo semanal de 16 horas)
    const objetivoSemanalMinutos = 16 * 60; // 16 horas = 960 minutos
    stats.productividad = Math.min(Math.round((stats.minutos_esta_semana / objetivoSemanalMinutos) * 100), 100);
    
    // Calcular racha actual (días consecutivos estudiando)
    const rachaQuery = `
        WITH daily_study AS (
            SELECT DISTINCT DATE(fecha_inicio) as study_date
            FROM sesiones_estudio
            WHERE usuario_id = $1
            ORDER BY study_date DESC
        ),
        streak_calc AS (
            SELECT 
                study_date,
                study_date - (ROW_NUMBER() OVER (ORDER BY study_date DESC))::integer AS streak_group
            FROM daily_study
        )
        SELECT COUNT(*) as racha
        FROM streak_calc
        WHERE streak_group = (
            SELECT streak_group 
            FROM streak_calc 
            WHERE study_date = CURRENT_DATE
            LIMIT 1
        )
    `;
    
    const rachaResult = await pool.query(rachaQuery, [userId]);
    stats.racha_actual = rachaResult.rows[0]?.racha || 0;
    
    return stats;
};

// Obtener tareas con estados
const getTasksWithStates = async (userId) => {
    const query = `
    SELECT 
    t.*,
    m.nombre as materia_nombre,
    m.color,
    m.emoji as materia_emoji,
    e.nombre as estado_nombre,
    p.nombre as prioridad_nombre,
    p.nivel as prioridad_nivel,
    p.color as prioridad_color,
    
    -- NUEVO: Detectar tareas sin recordatorios creados
    NOT EXISTS (
        SELECT 1 FROM recordatorios r 
        WHERE r.tarea_id = t.id 
        AND r.leido = FALSE
    ) as sin_recordatorios_pendientes,
    
    -- Detectar tareas sin materia asignada
    NOT EXISTS (
        SELECT 1 FROM materias mat 
        WHERE mat.id = t.materia_id
    ) as sin_materia
    
    FROM tareas t
    LEFT JOIN materias m ON t.materia_id = m.id
    LEFT JOIN estado_tarea e ON t.estado_id = e.id
    LEFT JOIN prioridad_tarea p ON t.prioridad_id = p.id
    WHERE t.usuario_id = $1
    ORDER BY t.fecha_vencimiento ASC
`;

    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Obtener los 3 apuntes más recientes de un usuario
const getRecentNotes = async (userId) => {
    const query = `
        SELECT 
            a.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji
        FROM apuntes a
        LEFT JOIN materias m ON a.materia_id = m.id
        WHERE a.usuario_id = $1
        ORDER BY a.fecha_creacion DESC
        LIMIT 3
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Obtener las 3 tareas más próximas a vencer (no completadas)
const getUpcomingTasks = async (userId) => {
    const query = `
        SELECT 
            t.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji,
            e.nombre as estado_nombre
        FROM tareas t
        LEFT JOIN materias m ON t.materia_id = m.id
        LEFT JOIN estado_tarea e ON t.estado_id = e.id
        WHERE t.usuario_id = $1 
        AND t.completada = FALSE
        AND t.fecha_vencimiento >= CURRENT_DATE
        ORDER BY t.fecha_vencimiento ASC
        LIMIT 3
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

 // =====================================================
// SISTEMA DE RECORDATORIOS ESCALONADOS
// =====================================================

// Verificar y crear recordatorios para todas las tareas próximas
const checkAndCreateReminders = async () => {
    try {
        console.log('🔔 Verificando recordatorios con sistema retroactivo...');
        console.log('📅 Fecha actual:', new Date().toISOString());
        
        // Query que encuentra TODAS las tareas pendientes en los próximos 7 días
        const query = `
            SELECT 
                t.id,
                t.usuario_id,
                t.titulo,
                t.fecha_vencimiento,
                m.nombre as materia_nombre,
                m.color as materia_color,
                CURRENT_DATE as hoy,
                DATE(t.fecha_vencimiento) as fecha_vence,
                DATE(t.fecha_vencimiento) - CURRENT_DATE as dias_restantes
            FROM tareas t
            LEFT JOIN materias m ON t.materia_id = m.id
            WHERE t.completada = FALSE
            AND DATE(t.fecha_vencimiento) >= CURRENT_DATE
            AND DATE(t.fecha_vencimiento) <= CURRENT_DATE + INTERVAL '7 days'
            ORDER BY t.fecha_vencimiento
        `;
        
        const result = await pool.query(query);
        const tareas = result.rows;
        
        console.log(`📋 Tareas pendientes (próximos 7 días): ${tareas.length}`);
        
        if (tareas.length === 0) {
            console.log('✨ No hay tareas próximas');
            return 0;
        }
        
        // Mostrar cada tarea encontrada
        tareas.forEach(t => {
            console.log(`  - "${t.titulo}" vence en ${t.dias_restantes} día(s) [${t.fecha_vence}]`);
        });
        
        let recordatoriosCreados = 0;
        
        for (const tarea of tareas) {
            const diasRestantes = parseInt(tarea.dias_restantes);
            const fechaVencimiento = new Date(tarea.fecha_vencimiento);
            
            // Definir todos los hitos de recordatorios que debería tener esta tarea
            const hitos = [];
            
            // Hito 1: 7 días antes (si aplica)
            if (diasRestantes <= 7) {
                const fecha7Dias = new Date(fechaVencimiento);
                fecha7Dias.setDate(fecha7Dias.getDate() - 7);
                fecha7Dias.setHours(9, 0, 0, 0);
                
                hitos.push({
    tipo: '7dias',
    diasAntes: 7,
    titulo: `📅 Próximamente: ${tarea.titulo}`,
    descripcion: `Vence en 1 semana${tarea.materia_nombre ? ' - ' + tarea.materia_nombre : ''}`,
    icono: '📅',
    fechaRecordatorio: fecha7Dias
});
            }
            
            // Hito 2: 3 días antes (si aplica)
            if (diasRestantes <= 3) {
                const fecha3Dias = new Date(fechaVencimiento);
                fecha3Dias.setDate(fecha3Dias.getDate() - 3);
                fecha3Dias.setHours(9, 0, 0, 0);
                
                hitos.push({
                    tipo: '3dias',
                    diasAntes: 3,
                    titulo: `⚠️ Recordatorio: ${tarea.titulo}`,
                    descripcion: `Vence en 3 días${tarea.materia_nombre ? ' - ' + tarea.materia_nombre : ''}`,
                    icono: '⚠️',
                    fechaRecordatorio: fecha3Dias
                });
            }
            
            // Hito 3: 1 día antes (si aplica)
            if (diasRestantes <= 1) {
                const fecha1Dia = new Date(fechaVencimiento);
                fecha1Dia.setDate(fecha1Dia.getDate() - 1);
                fecha1Dia.setHours(9, 0, 0, 0);
                
                hitos.push({
                    tipo: '1dia',
                    diasAntes: 1,
                    titulo: `🔥 Urgente: ${tarea.titulo}`,
                    descripcion: `Vence mañana${tarea.materia_nombre ? ' - ' + tarea.materia_nombre : ''}`,
                    icono: '🔥',
                    fechaRecordatorio: fecha1Dia
                });
            }
            
            // Hito 4: El mismo día (si aplica)
            if (diasRestantes === 0) {
                const fechaHoy = new Date(fechaVencimiento);
                fechaHoy.setHours(8, 0, 0, 0);
                
                hitos.push({
                    tipo: '0dias',
                    diasAntes: 0,
                    titulo: `🚨 ¡Hoy vence!: ${tarea.titulo}`,
                    descripcion: `Vence hoy${tarea.materia_nombre ? ' - ' + tarea.materia_nombre : ''}`,
                    icono: '🚨',
                    fechaRecordatorio: fechaHoy
                });
            }
            
            console.log(`\n  📌 Procesando: "${tarea.titulo}" (${diasRestantes} días restantes)`);
            console.log(`     Hitos a verificar: ${hitos.length}`);
            
            // Crear cada hito si no existe
            for (const hito of hitos) {
                // Verificar si ya existe este recordatorio
                const existente = await pool.query(
    `SELECT id, fecha_hora FROM recordatorios 
     WHERE tarea_id = $1 
     AND usuario_id = $2
     AND mensaje LIKE $3
     LIMIT 1`,
    [tarea.id, tarea.usuario_id, `%${hito.descripcion}%`]
);
                
                if (existente.rows.length > 0) {
                    console.log(`     ⏭️ Ya existe recordatorio (${hito.tipo})`);
                    continue;
                }
                
                // Crear el recordatorio con la fecha correcta (puede ser en el pasado)
                // ✅ CÓDIGO CORREGIDO (usa 'mensaje' como dice el DDL)
await pool.query(
    `INSERT INTO recordatorios 
     (usuario_id, tarea_id, tipo, mensaje, fecha_hora, leido)
     VALUES ($1, $2, $3, $4, $5, FALSE)`,
    [
        tarea.usuario_id, 
        tarea.id, 
        'tarea',
        `${hito.titulo}\n${hito.descripcion}`,
        hito.fechaRecordatorio
    ]
);
                
                recordatoriosCreados++;
                
                const ahora = new Date();
                const diffMs = ahora - hito.fechaRecordatorio;
                const diffHoras = Math.floor(diffMs / (1000 * 60 * 60));
                const diffDias = Math.floor(diffHoras / 24);
                
                let tiempoTexto = '';
                if (diffDias > 0) {
                    tiempoTexto = `hace ${diffDias} día${diffDias !== 1 ? 's' : ''}`;
                } else if (diffHoras > 0) {
                    tiempoTexto = `hace ${diffHoras} hora${diffHoras !== 1 ? 's' : ''}`;
                } else {
                    tiempoTexto = 'recién creado';
                }
                
                console.log(`     ✅ Creado: ${hito.titulo} (${tiempoTexto})`);
            }
        }
        
        console.log(`\n🎉 Total: ${recordatoriosCreados} recordatorio(s) nuevo(s) creado(s)\n`);
        return recordatoriosCreados;
        
    } catch (error) {
        console.error('❌ Error al verificar recordatorios:', error);
        console.error('Stack:', error.stack);
        throw error;
    }
};

// Obtener recordatorios no leídos del usuario
const getUnreadReminders = async (userId) => {
    const query = `
    SELECT 
        r.id,
        r.usuario_id,
        r.tarea_id,
        r.tipo,
        r.mensaje,
        r.fecha_hora,
        r.leido,
        r.fecha_creacion,
        t.titulo as tarea_titulo,
        t.fecha_vencimiento,
        m.nombre as materia_nombre,
        m.color as materia_color,
        m.emoji as materia_emoji
    FROM recordatorios r
    LEFT JOIN tareas t ON r.tarea_id = t.id
    LEFT JOIN materias m ON t.materia_id = m.id
    WHERE r.usuario_id = $1 
    AND r.leido = FALSE
    AND r.fecha_hora >= CURRENT_TIMESTAMP - INTERVAL '7 days'
    ORDER BY r.fecha_hora DESC
    LIMIT 50
`;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Contar recordatorios no leídos
const countUnreadReminders = async (userId) => {
    const query = `
        SELECT COUNT(*) as total
        FROM recordatorios
        WHERE usuario_id = $1 
        AND leido = FALSE
        AND fecha_hora >= CURRENT_TIMESTAMP - INTERVAL '7 days'
    `;
    const result = await pool.query(query, [userId]);
    return parseInt(result.rows[0].total);
};

// Marcar recordatorio como leído
const markReminderAsRead = async (reminderId) => {
    const query = `
        UPDATE recordatorios 
        SET leido = TRUE 
        WHERE id = $1 
        RETURNING *
    `;
    const result = await pool.query(query, [reminderId]);
    return result.rows[0];
};

// Limpiar recordatorios antiguos (más de 7 días)
const cleanOldReminders = async () => {
    const query = `
        DELETE FROM recordatorios
        WHERE fecha_creacion < CURRENT_TIMESTAMP - INTERVAL '7 days'
        AND leido = TRUE
    `;
    const result = await pool.query(query);
    console.log(`🧹 ${result.rowCount} recordatorios antiguos eliminados`);
    return result.rowCount;
};



// Cerrar el pool de conexiones
const closePool = async () => {
    await pool.end();
    console.log('🔌 Pool de conexiones cerrado');
};

// =====================================================
// FUNCIONES PARA FLASHCARDS
// =====================================================

// Obtener todas las flashcards de un usuario
const getFlashcardsByUser = async (userId) => {
    const query = `
        SELECT 
            f.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji,
            a.titulo as apunte_titulo,
    
            -- Detectar flashcards "huérfanas" (sin materia activa)
            NOT EXISTS (
                SELECT 1 FROM materias mat 
                WHERE mat.id = f.materia_id 
                AND mat.activa = TRUE
            ) as materia_inactiva,
    
            --Detectar flashcards sin apunte vinculado
            NOT EXISTS (
            SELECT 1 FROM apuntes ap 
            WHERE ap.id = f.apunte_id
            ) as apunte_eliminado
    
        FROM flashcards f
        LEFT JOIN materias m ON f.materia_id = m.id
        LEFT JOIN apuntes a ON f.apunte_id = a.id
        WHERE f.usuario_id = $1
        ORDER BY f.fecha_creacion DESC
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Obtener flashcards por materia
const getFlashcardsBySubject = async (userId, materiaId) => {
    const query = `
        SELECT 
            f.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji,
            a.titulo as apunte_titulo
        FROM flashcards f
        LEFT JOIN materias m ON f.materia_id = m.id
        LEFT JOIN apuntes a ON f.apunte_id = a.id
        WHERE f.usuario_id = $1 AND f.materia_id = $2
        ORDER BY f.fecha_creacion DESC
    `;
    const result = await pool.query(query, [userId, materiaId]);
    return result.rows;
};

// Obtener flashcards que necesitan revisión
const getFlashcardsDueForReview = async (userId) => {
    const query = `
        SELECT 
            f.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji
        FROM flashcards f
        LEFT JOIN materias m ON f.materia_id = m.id
        WHERE f.usuario_id = $1 
        AND f.proxima_revision <= CURRENT_DATE
        ORDER BY f.proxima_revision ASC, f.nivel_dominio ASC
        LIMIT 20
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Obtener estadísticas de flashcards
const getFlashcardStats = async (userId) => {
    const query = `
        SELECT 
            COUNT(*) as total_flashcards,
            COUNT(*) FILTER (WHERE proxima_revision <= CURRENT_DATE) as pendientes_revision,
            COUNT(*) FILTER (WHERE nivel_dominio = 5) as dominadas,
            COALESCE(SUM(veces_repasada), 0) as total_repasos,
            COALESCE(AVG(nivel_dominio), 0) as nivel_promedio
        FROM flashcards
        WHERE usuario_id = $1
    `;
    const result = await pool.query(query, [userId]);
    return result.rows[0];
};

// Registrar una revisión de flashcard
const recordFlashcardReview = async (flashcardId, resultado) => {
    // resultado: 'mal' (1), 'regular' (2), 'bien' (3)
    
    // Calcular nuevo nivel de dominio
    let nivelCambio = 0;
    if (resultado === 'mal') {
        nivelCambio = -1; // Bajar nivel
    } else if (resultado === 'regular') {
        nivelCambio = 0; // Mantener nivel
    } else if (resultado === 'bien') {
        nivelCambio = 1; // Subir nivel
    }
    
    // Calcular días hasta próxima revisión según nivel
    const diasProximaRevision = {
        1: 1,   // Nivel 1: revisar mañana
        2: 3,   // Nivel 2: revisar en 3 días
        3: 7,   // Nivel 3: revisar en 1 semana
        4: 14,  // Nivel 4: revisar en 2 semanas
        5: 30   // Nivel 5: revisar en 1 mes
    };
    
    const query = `
        UPDATE flashcards
        SET 
            nivel_dominio = LEAST(5, GREATEST(1, nivel_dominio + $2)),
            fecha_ultima_revision = NOW(),
            veces_repasada = veces_repasada + 1,
            veces_correcta = veces_correcta + CASE WHEN $3 = 'bien' THEN 1 ELSE 0 END,
            veces_incorrecta = veces_incorrecta + CASE WHEN $3 = 'mal' THEN 1 ELSE 0 END,
            proxima_revision = CURRENT_DATE + (
                CASE 
                    WHEN nivel_dominio + $2 <= 1 THEN 1
                    WHEN nivel_dominio + $2 = 2 THEN 3
                    WHEN nivel_dominio + $2 = 3 THEN 7
                    WHEN nivel_dominio + $2 = 4 THEN 14
                    ELSE 30
                END
            )
        WHERE id = $1
        RETURNING *
    `;
    
    const result = await pool.query(query, [flashcardId, nivelCambio, resultado]);
    return result.rows[0];
};

// Crear flashcard
const createFlashcard = async (data) => {
    return await insert('flashcards', data);
};

// Actualizar flashcard
const updateFlashcard = async (id, data) => {
    return await update('flashcards', id, data);
};

// Eliminar flashcard
const deleteFlashcard = async (id) => {
    return await deleteById('flashcards', id);
};

// Obtener una flashcard por ID
const getFlashcardById = async (id) => {
    return await getById('flashcards', id);
};

// =====================================================
// FUNCIONES PARA SESIONES DE ESTUDIO
// =====================================================

// Crear nueva sesión de estudio (cuando el usuario entra a estudiar)
const startStudySession = async (userId, materiaId = null) => {
    const query = `
        INSERT INTO sesiones_estudio (usuario_id, materia_id, fecha_inicio)
        VALUES ($1, $2, NOW())
        RETURNING *
    `;
    const result = await pool.query(query, [userId, materiaId]);
    console.log('✅ Sesión de estudio iniciada:', result.rows[0].id);
    return result.rows[0];
};

// Finalizar sesión de estudio (cuando el usuario sale o termina)
const endStudySession = async (sessionId) => {
    const query = `
        UPDATE sesiones_estudio
        SET 
            fecha_fin = NOW(),
            duracion_minutos = ROUND(
                CAST(EXTRACT(EPOCH FROM (NOW() - fecha_inicio)) / 60 AS NUMERIC), 
                2
            )  -- ✅ Calcular duración SOLO al finalizar
        WHERE id = $1 AND fecha_fin IS NULL
        RETURNING *
    `;
    const result = await pool.query(query, [sessionId]);
    
    if (result.rows.length > 0) {
        console.log(`✅ Sesión ${sessionId} finalizada. Duración: ${result.rows[0].duracion_minutos} min`);
    }
    
    return result.rows[0];
};

// Obtener sesión activa del usuario (sin fecha_fin)
const getActiveStudySession = async (userId) => {
    const query = `
        SELECT * FROM sesiones_estudio
        WHERE usuario_id = $1 AND fecha_fin IS NULL
        ORDER BY fecha_inicio DESC
        LIMIT 1
    `;
    const result = await pool.query(query, [userId]);
    return result.rows[0] || null;
};

// Actualizar "heartbeat" de sesión (para mantenerla viva)
const updateStudySessionHeartbeat = async (sessionId) => {
    const query = `
        UPDATE sesiones_estudio
        SET ultimo_heartbeat = NOW()  -- ✅ Cambiar a campo específico
        WHERE id = $1 AND fecha_fin IS NULL
        RETURNING *
    `;
    const result = await pool.query(query, [sessionId]);
    return result.rows[0];
};

// Cerrar sesiones huérfanas (más de 30 minutos sin actividad)
const closeAbandonedSessions = async () => {
    const query = `
        UPDATE sesiones_estudio
        SET 
            fecha_fin = COALESCE(ultimo_heartbeat, fecha_inicio) + INTERVAL '2 minutes',
            duracion_minutos = EXTRACT(EPOCH FROM (
                COALESCE(ultimo_heartbeat, fecha_inicio) + INTERVAL '2 minutes' - fecha_inicio
            )) / 60,
            notas = CASE 
                WHEN notas IS NULL THEN 'Sesión cerrada automáticamente por inactividad'
                ELSE notas || ' (cerrada por inactividad)'
            END
        WHERE fecha_fin IS NULL
        AND COALESCE(ultimo_heartbeat, fecha_inicio) < NOW() - INTERVAL '30 minutes'
        RETURNING id, duracion_minutos
    `;
    const result = await pool.query(query);
    
    if (result.rows.length > 0) {
        console.log(`🧹 ${result.rows.length} sesión(es) abandonada(s) cerrada(s)`);
        result.rows.forEach(s => {
            console.log(`   - Sesión ${s.id}: ${Math.round(s.duracion_minutos)} minutos`);
        });
    }
    
    return result.rows.length;
};

// Obtener historial de sesiones del usuario
const getStudySessionHistory = async (userId, limit = 20) => {
    const query = `
        SELECT 
            se.*,
            m.nombre as materia_nombre,
            m.color as materia_color,
            m.emoji as materia_emoji
        FROM sesiones_estudio se
        LEFT JOIN materias m ON se.materia_id = m.id
        WHERE se.usuario_id = $1
        ORDER BY se.fecha_inicio DESC
        LIMIT $2
    `;
    const result = await pool.query(query, [userId, limit]);
    return result.rows;
};

// Obtener análisis completo: usuarios con/sin materias Y materias con/sin usuarios activos
const getUsuariosMateriasFullAnalysis = async (userId) => {
    const query = `
        -- ✅ Materias con contenido (apuntes, tareas o flashcards)
        SELECT 
            m.id as materia_id,
            m.nombre as materia_nombre,
            m.codigo as materia_codigo,
            m.color as materia_color,
            m.emoji as materia_emoji,
            m.activa,
            COUNT(DISTINCT a.id) as total_apuntes,
            COUNT(DISTINCT t.id) as total_tareas,
            COUNT(DISTINCT f.id) as total_flashcards,
            'materia_con_contenido' as tipo_relacion
        FROM materias m
        LEFT JOIN apuntes a ON m.id = a.materia_id
        LEFT JOIN tareas t ON m.id = t.materia_id
        LEFT JOIN flashcards f ON m.id = f.materia_id
        WHERE m.usuario_id = $1 AND m.activa = TRUE
        GROUP BY m.id, m.nombre, m.codigo, m.color, m.emoji, m.activa
        HAVING COUNT(DISTINCT a.id) > 0 
            OR COUNT(DISTINCT t.id) > 0 
            OR COUNT(DISTINCT f.id) > 0
        
        UNION
        
        -- ✅ Materias vacías (sin ningún contenido)
        SELECT 
            m.id as materia_id,
            m.nombre as materia_nombre,
            m.codigo as materia_codigo,
            m.color as materia_color,
            m.emoji as materia_emoji,
            m.activa,
            0 as total_apuntes,
            0 as total_tareas,
            0 as total_flashcards,
            'materia_sin_contenido' as tipo_relacion
        FROM materias m
        WHERE m.usuario_id = $1 
        AND m.activa = TRUE
        AND NOT EXISTS (SELECT 1 FROM apuntes WHERE materia_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM tareas WHERE materia_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM flashcards WHERE materia_id = m.id)
        
        ORDER BY tipo_relacion, materia_nombre
    `;
    
    const result = await pool.query(query, [userId]);
    return result.rows;
};



// ✅ FUNCIÓN NUEVA: EXPLAIN para consultas UNION
// =====================================================

const explainUnionQuery = async (queryType, userId) => {
    let explainQuery = '';
    
    switch(queryType) {
        case 'items-requiring-attention':
            explainQuery = `
                EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
                SELECT * FROM (
                    -- Tareas vencidas
                    SELECT 
                        'tarea_vencida' as tipo_alerta,
                        t.id,
                        t.titulo,
                        m.nombre as materia,
                        t.fecha_vencimiento as fecha_referencia,
                        'URGENTE' as nivel_urgencia,
                        1 as orden_urgencia
                    FROM tareas t
                    LEFT JOIN materias m ON t.materia_id = m.id
                    WHERE t.usuario_id = $1
                    AND t.completada = FALSE
                    AND t.fecha_vencimiento < CURRENT_DATE
                    
                    UNION
                    
                    -- Flashcards atrasadas
                    SELECT 
                        'flashcard_atrasada' as tipo_alerta,
                        f.id,
                        f.pregunta as titulo,
                        m.nombre as materia,
                        f.proxima_revision as fecha_referencia,
                        'MEDIA' as nivel_urgencia,
                        2 as orden_urgencia
                    FROM flashcards f
                    LEFT JOIN materias m ON f.materia_id = m.id
                    WHERE f.usuario_id = $1
                    AND f.proxima_revision < CURRENT_DATE - INTERVAL '7 days'
                    
                    UNION
                    
                    -- Materias inactivas
                    SELECT 
                        'materia_inactiva' as tipo_alerta,
                        m.id,
                        m.nombre as titulo,
                        m.nombre as materia,
                        MAX(se.fecha_inicio) as fecha_referencia,
                        'BAJA' as nivel_urgencia,
                        3 as orden_urgencia
                    FROM materias m
                    LEFT JOIN sesiones_estudio se ON m.id = se.materia_id
                    WHERE m.usuario_id = $1
                    AND m.activa = TRUE
                    GROUP BY m.id, m.nombre
                    HAVING MAX(se.fecha_inicio) < CURRENT_DATE - INTERVAL '14 days'
                       OR MAX(se.fecha_inicio) IS NULL
                ) as alertas_combinadas
                ORDER BY orden_urgencia, fecha_referencia ASC NULLS LAST
            `;
            break;
            
        case 'combined-study-stats':
            explainQuery = `
                EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
                -- Sesiones de estudio tradicionales
                SELECT 
                    'Sesión Regular' as tipo_sesion,
                    m.nombre as materia,
                    DATE(se.fecha_inicio) as fecha,
                    se.duracion_minutos,
                    NULL as interrupciones,
                    se.id
                FROM sesiones_estudio se
                LEFT JOIN materias m ON se.materia_id = m.id
                WHERE se.usuario_id = $1
                AND se.fecha_inicio >= CURRENT_DATE - INTERVAL '30 days'
                
                UNION ALL
                
                -- Sesiones Pomodoro
                SELECT 
                    'Pomodoro' as tipo_sesion,
                    m.nombre as materia,
                    DATE(sp.fecha_inicio) as fecha,
                    sp.duracion_minutos,
                    sp.interrupciones,
                    sp.id
                FROM sesiones_pomodoro sp
                LEFT JOIN materias m ON sp.materia_id = m.id
                WHERE sp.usuario_id = $1
                AND sp.completada = TRUE
                AND sp.fecha_inicio >= CURRENT_DATE - INTERVAL '30 days'
                
                ORDER BY fecha DESC, tipo_sesion
            `;
            break;
            
        case 'usuarios-materias-analysis':
            // ✅ CORRECCIÓN: Query sincronizada con getUsuariosMateriasFullAnalysis
            explainQuery = `
                EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
                -- Materias con contenido
                SELECT 
                    m.id as materia_id,
                    m.nombre as materia_nombre,
                    m.codigo as materia_codigo,
                    m.color as materia_color,
                    m.emoji as materia_emoji,
                    m.activa,
                    COUNT(DISTINCT a.id) as total_apuntes,
                    COUNT(DISTINCT t.id) as total_tareas,
                    COUNT(DISTINCT f.id) as total_flashcards,
                    'materia_con_contenido' as tipo_relacion
                FROM materias m
                LEFT JOIN apuntes a ON m.id = a.materia_id
                LEFT JOIN tareas t ON m.id = t.materia_id
                LEFT JOIN flashcards f ON m.id = f.materia_id
                WHERE m.usuario_id = $1 AND m.activa = TRUE
                GROUP BY m.id, m.nombre, m.codigo, m.color, m.emoji, m.activa
                HAVING COUNT(DISTINCT a.id) > 0 
                    OR COUNT(DISTINCT t.id) > 0 
                    OR COUNT(DISTINCT f.id) > 0
                
                UNION
                
                -- Materias vacías
                SELECT 
                    m.id as materia_id,
                    m.nombre as materia_nombre,
                    m.codigo as materia_codigo,
                    m.color as materia_color,
                    m.emoji as materia_emoji,
                    m.activa,
                    0 as total_apuntes,
                    0 as total_tareas,
                    0 as total_flashcards,
                    'materia_sin_contenido' as tipo_relacion
                FROM materias m
                WHERE m.usuario_id = $1 
                AND m.activa = TRUE
                AND NOT EXISTS (SELECT 1 FROM apuntes WHERE materia_id = m.id)
                AND NOT EXISTS (SELECT 1 FROM tareas WHERE materia_id = m.id)
                AND NOT EXISTS (SELECT 1 FROM flashcards WHERE materia_id = m.id)
                
                ORDER BY tipo_relacion, materia_nombre
            `;
            break;
            
        default:
            throw new Error('Tipo de consulta no válido');
    }
    
    const result = await pool.query(explainQuery, [userId]);
    return result.rows[0]['QUERY PLAN'];
};

// Detectar tareas y flashcards que requieren atención
const getItemsRequiringAttention = async (userId) => {
    const query = `
        -- ✅ UNION envuelto en subconsulta para poder ordenar
        SELECT * FROM (
            -- Tareas vencidas
            SELECT 
                'tarea_vencida' as tipo_alerta,
                t.id,
                t.titulo,
                m.nombre as materia,
                t.fecha_vencimiento as fecha_referencia,
                'URGENTE' as nivel_urgencia,
                1 as orden_urgencia
            FROM tareas t
            LEFT JOIN materias m ON t.materia_id = m.id
            WHERE t.usuario_id = $1
            AND t.completada = FALSE
            AND t.fecha_vencimiento < CURRENT_DATE
            
            UNION
            
            -- Flashcards atrasadas (más de 7 días)
            SELECT 
                'flashcard_atrasada' as tipo_alerta,
                f.id,
                f.pregunta as titulo,
                m.nombre as materia,
                f.proxima_revision as fecha_referencia,
                'MEDIA' as nivel_urgencia,
                2 as orden_urgencia
            FROM flashcards f
            LEFT JOIN materias m ON f.materia_id = m.id
            WHERE f.usuario_id = $1
            AND f.proxima_revision < CURRENT_DATE - INTERVAL '7 days'
            
            UNION
            
            -- Materias sin actividad (más de 14 días)
            SELECT 
                'materia_inactiva' as tipo_alerta,
                m.id,
                m.nombre as titulo,
                m.nombre as materia,
                MAX(se.fecha_inicio) as fecha_referencia,
                'BAJA' as nivel_urgencia,
                3 as orden_urgencia
            FROM materias m
            LEFT JOIN sesiones_estudio se ON m.id = se.materia_id
            WHERE m.usuario_id = $1
            AND m.activa = TRUE
            GROUP BY m.id, m.nombre
            HAVING MAX(se.fecha_inicio) < CURRENT_DATE - INTERVAL '14 days'
               OR MAX(se.fecha_inicio) IS NULL
        ) as alertas_combinadas
        ORDER BY orden_urgencia, fecha_referencia ASC NULLS LAST
    `;
    
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Estadísticas combinadas de estudio (Sesiones + Pomodoro)
const getCombinedStudyStats = async (userId) => {
    const query = `
        -- ✅ Sesiones de estudio COMPLETADAS (últimos 30 días)
        SELECT 
            'Sesión Regular' as tipo_sesion,
            m.nombre as materia,
            se.fecha_inicio::date as fecha,
            ROUND(se.duracion_minutos)::integer as duracion_minutos,
            NULL::integer as interrupciones,
            se.id,
            false as sesion_activa,
            se.fecha_inicio as orden_fecha
        FROM sesiones_estudio se
        LEFT JOIN materias m ON se.materia_id = m.id
        WHERE se.usuario_id = $1
        AND se.fecha_inicio >= CURRENT_DATE - INTERVAL '30 days'
        AND se.fecha_fin IS NOT NULL  -- ✅ SOLO sesiones finalizadas
        AND se.duracion_minutos > 0
        
        UNION ALL
        
        -- ✅ Sesiones Pomodoro (últimos 30 días)
        SELECT 
            'Pomodoro' as tipo_sesion,
            m.nombre as materia,
            sp.fecha_inicio::date as fecha,
            sp.duracion_minutos::integer as duracion_minutos,
            sp.interrupciones::integer as interrupciones,
            sp.id,
            false as sesion_activa,
            sp.fecha_inicio as orden_fecha
        FROM sesiones_pomodoro sp
        LEFT JOIN materias m ON sp.materia_id = m.id
        WHERE sp.usuario_id = $1
        AND sp.completada = TRUE
        AND sp.fecha_inicio >= CURRENT_DATE - INTERVAL '30 days'
        
        ORDER BY orden_fecha DESC
    `;
    
    const result = await pool.query(query, [userId]);
    return result.rows;
};



// Vista 3: Actividad del Usuario
const getActividadUsuario = async (userId) => {
    const query = `
        SELECT * FROM vista_actividad_usuario
        WHERE usuario_id = $1
    `;
    const result = await pool.query(query, [userId]);
    return result.rows[0] || null;
};

// Vista 5: Distribución de Tareas por Materia
const getDistribucionTareasMaterias = async (userId) => {
    const query = `
        SELECT * FROM vista_distribucion_tareas_materias
        WHERE usuario_id = $1
        ORDER BY numero_tareas DESC
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Vista 7: Resumen de Sesiones Pomodoro por Materia
const getSesionesPomodoroPorMateria = async (userId) => {
    const query = `
        SELECT * FROM vista_sesiones_pomodoro_resumen
        WHERE usuario_id = $1
        ORDER BY tasa_completitud DESC, total_pomodoros DESC
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};

// Vista 8: Apuntes más referenciados
const getApuntesDestacados = async (userId) => {
    const query = `
        SELECT * FROM vista_apuntes_mas_referenciados
        WHERE usuario_id = $1
        ORDER BY puntaje_referencia DESC, flashcards_vinculadas DESC
        LIMIT 10
    `;
    const result = await pool.query(query, [userId]);
    return result.rows;
};



export default {
    pool,
    query,
    transaction,
    testConnection,
    
    // CRUD genérico
    getAll,
    getById,
    insert,
    update,
    deleteById,
    
    // Funciones específicas
    getNotesbyUser,
    getPendingTasks,
    getSubjectsWithStats,
    getDashboardStats,
    getTasksWithStates,
    getRecentNotes,      
    getUpcomingTasks,

    // Recordatorios
    checkAndCreateReminders,
    getUnreadReminders,
    countUnreadReminders,
    markReminderAsRead,
    cleanOldReminders,

   
    getFlashcardsByUser,
    getFlashcardsBySubject,
    getFlashcardsDueForReview,
    getFlashcardStats,
    recordFlashcardReview,
    createFlashcard,
    updateFlashcard,
    deleteFlashcard,
    getFlashcardById,

     // 🆕 SESIONES DE ESTUDIO 
    startStudySession,
    endStudySession,
    getActiveStudySession,
    updateStudySessionHeartbeat,
    closeAbandonedSessions,
    getStudySessionHistory,

    // ✅ NUEVAS CONSULTAS AVANZADAS (UNION)
    getUsuariosMateriasFullAnalysis,
    getItemsRequiringAttention,
    getCombinedStudyStats,
    explainUnionQuery,

    getActividadUsuario,
    getDistribucionTareasMaterias,
    getSesionesPomodoroPorMateria,
     getApuntesDestacados,
    
    // Utilidades
    closePool
};