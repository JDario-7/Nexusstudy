-- =====================================================
-- NEXUS STUDY - VISTAS ANALÍTICAS (SIN SESIONES)
-- 10 Vistas sin métricas de tiempo/sesiones de estudio
-- Base de Datos: PostgreSQL 12+
-- =====================================================

-- =====================================================
-- VISTA 1: vista_productividad_por_materia
-- Métricas de productividad (tareas, apuntes, flashcards)
-- =====================================================
CREATE OR REPLACE VIEW vista_productividad_por_materia AS
SELECT 
    m.id AS materia_id,
    m.nombre AS materia,
    m.codigo,
    m.color,
    m.emoji,
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    
    -- Métricas de tareas
    COUNT(DISTINCT t.id) AS total_tareas,
    COUNT(DISTINCT CASE WHEN t.completada = TRUE THEN t.id END) AS tareas_completadas,
    COUNT(DISTINCT CASE WHEN t.completada = FALSE THEN t.id END) AS tareas_pendientes,
    ROUND(
        100.0 * COUNT(DISTINCT CASE WHEN t.completada = TRUE THEN t.id END)::NUMERIC / 
        NULLIF(COUNT(DISTINCT t.id), 0), 
        2
    ) AS porcentaje_completado,
    
    -- Métricas de apuntes
    COUNT(DISTINCT a.id) AS total_apuntes,
    
    -- Métricas de flashcards
    COUNT(DISTINCT f.id) AS total_flashcards,
    ROUND(AVG(f.nivel_dominio), 2) AS nivel_dominio_promedio,
    
    -- Última actividad
    MAX(t.fecha_creacion) AS ultima_tarea_creada,
    MAX(a.fecha_creacion) AS ultimo_apunte_creado
    
FROM materias m
INNER JOIN usuarios u ON m.usuario_id = u.id
LEFT JOIN tareas t ON m.id = t.materia_id
LEFT JOIN apuntes a ON m.id = a.materia_id
LEFT JOIN flashcards f ON m.id = f.materia_id

WHERE m.activa = TRUE

GROUP BY m.id, m.nombre, m.codigo, m.color, m.emoji, u.id, u.nombre, u.apellido

ORDER BY tareas_completadas DESC, total_apuntes DESC;

COMMENT ON VIEW vista_productividad_por_materia IS 
'Dashboard principal: métricas de tareas, apuntes y flashcards por materia';


-- =====================================================
-- VISTA 2: vista_tareas_pendientes_prioritarias
-- Tareas pendientes ordenadas por urgencia
-- =====================================================
CREATE OR REPLACE VIEW vista_tareas_pendientes_prioritarias AS
SELECT 
    t.id AS tarea_id,
    t.titulo,
    t.descripcion,
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    m.nombre AS materia,
    m.color AS color_materia,
    m.emoji AS emoji_materia,
    
    -- Estado y prioridad
    e.nombre AS estado,
    p.nombre AS prioridad,
    p.nivel AS nivel_prioridad,
    p.color AS color_prioridad,
    
    -- Fechas
    t.fecha_vencimiento,
    t.fecha_creacion,
    CURRENT_DATE - t.fecha_vencimiento::DATE AS dias_vencidos,
    
    -- Categorización de urgencia
    CASE 
        WHEN t.fecha_vencimiento < CURRENT_DATE THEN '🔴 VENCIDA'
        WHEN t.fecha_vencimiento = CURRENT_DATE THEN '🟠 HOY'
        WHEN t.fecha_vencimiento = CURRENT_DATE + INTERVAL '1 day' THEN '🟡 MAÑANA'
        WHEN t.fecha_vencimiento <= CURRENT_DATE + INTERVAL '7 days' THEN '🟢 ESTA SEMANA'
        ELSE '⚪ MÁS DE 1 SEMANA'
    END AS urgencia
    
FROM tareas t
INNER JOIN usuarios u ON t.usuario_id = u.id
LEFT JOIN materias m ON t.materia_id = m.id
INNER JOIN estado_tarea e ON t.estado_id = e.id
INNER JOIN prioridad_tarea p ON t.prioridad_id = p.id

WHERE t.completada = FALSE

ORDER BY 
    CASE 
        WHEN t.fecha_vencimiento < CURRENT_DATE THEN 1
        ELSE 2
    END,
    p.nivel DESC,
    t.fecha_vencimiento ASC;

COMMENT ON VIEW vista_tareas_pendientes_prioritarias IS 
'Sistema de alertas: tareas pendientes ordenadas por urgencia y prioridad';


-- =====================================================
-- VISTA 3: vista_actividad_usuario
-- Resumen de actividad general del usuario
-- =====================================================
CREATE OR REPLACE VIEW vista_actividad_usuario AS
SELECT 
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    u.email,
    
    -- Actividad general
    COUNT(DISTINCT m.id) AS materias_activas,
    COUNT(DISTINCT t.id) AS total_tareas,
    COUNT(DISTINCT CASE WHEN t.completada = TRUE THEN t.id END) AS tareas_completadas,
    COUNT(DISTINCT a.id) AS total_apuntes,
    COUNT(DISTINCT f.id) AS total_flashcards,
    
    -- Actividad reciente (últimos 7 días)
    COUNT(DISTINCT CASE 
        WHEN t.fecha_creacion >= CURRENT_DATE - INTERVAL '7 days' 
        THEN t.id 
    END) AS tareas_creadas_semana,
    
    COUNT(DISTINCT CASE 
        WHEN a.fecha_creacion >= CURRENT_DATE - INTERVAL '7 days' 
        THEN a.id 
    END) AS apuntes_creados_semana,
    
    -- Última actividad
    MAX(t.fecha_creacion) AS ultima_tarea,
    MAX(a.fecha_creacion) AS ultimo_apunte,
    
    -- Estado general
    CASE 
        WHEN MAX(t.fecha_creacion) >= CURRENT_DATE - INTERVAL '1 day' 
             OR MAX(a.fecha_creacion) >= CURRENT_DATE - INTERVAL '1 day'
        THEN '🟢 ACTIVO'
        WHEN MAX(t.fecha_creacion) >= CURRENT_DATE - INTERVAL '7 days' 
             OR MAX(a.fecha_creacion) >= CURRENT_DATE - INTERVAL '7 days'
        THEN '🟡 MODERADO'
        ELSE '🔴 INACTIVO'
    END AS estado_actividad
    
FROM usuarios u
LEFT JOIN materias m ON u.id = m.usuario_id AND m.activa = TRUE
LEFT JOIN tareas t ON u.id = t.usuario_id
LEFT JOIN apuntes a ON u.id = a.usuario_id
LEFT JOIN flashcards f ON u.id = f.usuario_id

WHERE u.activo = TRUE

GROUP BY u.id, u.nombre, u.apellido, u.email

ORDER BY tareas_completadas DESC, total_apuntes DESC;

COMMENT ON VIEW vista_actividad_usuario IS 
'Resumen general de actividad del usuario (materias, tareas, apuntes, flashcards)';


-- =====================================================
-- VISTA 4: vista_rendimiento_flashcards
-- Análisis de efectividad del sistema de flashcards
-- =====================================================
CREATE OR REPLACE VIEW vista_rendimiento_flashcards AS
SELECT 
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    m.id AS materia_id,
    m.nombre AS materia,
    m.emoji,
    
    -- Estadísticas de flashcards
    COUNT(f.id) AS total_flashcards,
    COUNT(CASE WHEN f.veces_repasada > 0 THEN f.id END) AS flashcards_repasadas,
    COUNT(CASE WHEN f.veces_repasada = 0 THEN f.id END) AS flashcards_nuevas,
    
    -- Métricas de desempeño
    SUM(f.veces_repasada) AS total_repasos,
    SUM(f.veces_correcta) AS total_correctas,
    SUM(f.veces_incorrecta) AS total_incorrectas,
    
    -- Tasa de acierto
    ROUND(
        100.0 * SUM(f.veces_correcta)::NUMERIC / 
        NULLIF(SUM(f.veces_repasada), 0),
        2
    ) AS tasa_acierto,
    
    -- Nivel de dominio
    ROUND(AVG(f.nivel_dominio), 2) AS nivel_dominio_promedio,
    COUNT(CASE WHEN f.nivel_dominio = 5 THEN f.id END) AS flashcards_dominadas,
    COUNT(CASE WHEN f.nivel_dominio <= 2 THEN f.id END) AS flashcards_dificiles,
    
    -- Próximas revisiones
    COUNT(CASE WHEN f.proxima_revision <= CURRENT_DATE THEN f.id END) AS pendientes_hoy,
    COUNT(CASE WHEN f.proxima_revision <= CURRENT_DATE + INTERVAL '7 days' THEN f.id END) AS pendientes_semana,
    
    -- Última actividad
    MAX(f.fecha_ultima_revision) AS ultima_revision
    
FROM usuarios u
INNER JOIN flashcards f ON u.id = f.usuario_id
LEFT JOIN materias m ON f.materia_id = m.id

GROUP BY u.id, u.nombre, u.apellido, m.id, m.nombre, m.emoji

ORDER BY nivel_dominio_promedio DESC, total_flashcards DESC;

COMMENT ON VIEW vista_rendimiento_flashcards IS 
'Analítica de aprendizaje: efectividad del sistema de flashcards con tasa de acierto y nivel de dominio';


-- =====================================================
-- VISTA 5: vista_distribucion_tareas_materias
-- Distribución de tareas por materia
-- =====================================================
CREATE OR REPLACE VIEW vista_distribucion_tareas_materias AS
WITH tareas_total AS (
    SELECT 
        usuario_id,
        COUNT(*) AS total_tareas_usuario
    FROM tareas
    GROUP BY usuario_id
)
SELECT 
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    m.id AS materia_id,
    m.nombre AS materia,
    m.color,
    m.emoji,
    
    -- Conteo de tareas
    COUNT(t.id) AS numero_tareas,
    COUNT(CASE WHEN t.completada = TRUE THEN t.id END) AS tareas_completadas,
    COUNT(CASE WHEN t.completada = FALSE THEN t.id END) AS tareas_pendientes,
    
    -- Porcentaje del total de tareas
    ROUND(
        100.0 * COUNT(t.id)::NUMERIC / 
        NULLIF(tt.total_tareas_usuario, 0),
        2
    ) AS porcentaje_tareas,
    
    -- Tasa de completitud
    ROUND(
        100.0 * COUNT(CASE WHEN t.completada = TRUE THEN t.id END)::NUMERIC / 
        NULLIF(COUNT(t.id), 0),
        2
    ) AS tasa_completitud
    
FROM usuarios u
CROSS JOIN materias m
LEFT JOIN tareas t ON u.id = t.usuario_id AND m.id = t.materia_id
LEFT JOIN tareas_total tt ON u.id = tt.usuario_id

WHERE m.usuario_id = u.id AND m.activa = TRUE

GROUP BY u.id, u.nombre, u.apellido, m.id, m.nombre, m.color, m.emoji, tt.total_tareas_usuario

HAVING COUNT(t.id) > 0

ORDER BY u.id, numero_tareas DESC;

COMMENT ON VIEW vista_distribucion_tareas_materias IS 
'Distribución porcentual de tareas por materia con tasa de completitud';


-- =====================================================
-- VISTA 6: vista_tareas_por_estado
-- Resumen de tareas agrupadas por estado y prioridad
-- =====================================================
CREATE OR REPLACE VIEW vista_tareas_por_estado AS
SELECT 
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    e.nombre AS estado,
    e.orden AS orden_estado,
    p.nombre AS prioridad,
    p.nivel AS nivel_prioridad,
    p.color AS color_prioridad,
    
    -- Conteos
    COUNT(t.id) AS cantidad_tareas,
    
    -- Tareas vencidas en este estado
    COUNT(CASE WHEN t.fecha_vencimiento < CURRENT_DATE THEN t.id END) AS tareas_vencidas,
    
    -- Tareas próximas a vencer (7 días)
    COUNT(CASE 
        WHEN t.fecha_vencimiento BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '7 days' 
        THEN t.id 
    END) AS tareas_proximas
    
FROM usuarios u
CROSS JOIN estado_tarea e
CROSS JOIN prioridad_tarea p
LEFT JOIN tareas t ON u.id = t.usuario_id 
    AND e.id = t.estado_id 
    AND p.id = t.prioridad_id

WHERE u.activo = TRUE
    AND (e.es_predefinido = TRUE OR e.usuario_id = u.id)
    AND (p.es_predefinida = TRUE OR p.usuario_id = u.id)

GROUP BY u.id, u.nombre, u.apellido, e.nombre, e.orden, p.nombre, p.nivel, p.color

HAVING COUNT(t.id) > 0

ORDER BY u.id, e.orden, p.nivel DESC;

COMMENT ON VIEW vista_tareas_por_estado IS 
'Dashboard de tareas: matriz de tareas por estado y prioridad con alertas de vencimiento';


-- =====================================================
-- VISTA 7: vista_sesiones_pomodoro_resumen
-- Resumen de sesiones Pomodoro por materia
-- =====================================================
CREATE OR REPLACE VIEW vista_sesiones_pomodoro_resumen AS
SELECT 
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    m.id AS materia_id,
    m.nombre AS materia,
    m.emoji,
    
    -- Estadísticas generales
    COUNT(sp.id) AS total_pomodoros,
    COUNT(CASE WHEN sp.completada = TRUE THEN sp.id END) AS pomodoros_completados,
    COUNT(CASE WHEN sp.completada = FALSE THEN sp.id END) AS pomodoros_incompletos,
    
    -- Tasa de completitud
    ROUND(
        100.0 * COUNT(CASE WHEN sp.completada = TRUE THEN sp.id END)::NUMERIC / 
        NULLIF(COUNT(sp.id), 0),
        2
    ) AS tasa_completitud,
    
    -- Interrupciones
    SUM(sp.interrupciones) AS total_interrupciones,
    ROUND(AVG(sp.interrupciones), 2) AS interrupciones_promedio,
    
    -- Distribución de tipos
    COUNT(CASE WHEN sp.tipo = 'trabajo' THEN sp.id END) AS sesiones_trabajo,
    COUNT(CASE WHEN sp.tipo = 'descanso_corto' THEN sp.id END) AS sesiones_descanso_corto,
    COUNT(CASE WHEN sp.tipo = 'descanso_largo' THEN sp.id END) AS sesiones_descanso_largo,
    
    -- Última sesión
    MAX(sp.fecha_inicio) AS ultima_sesion_pomodoro
    
FROM usuarios u
LEFT JOIN sesiones_pomodoro sp ON u.id = sp.usuario_id
LEFT JOIN materias m ON sp.materia_id = m.id

WHERE u.activo = TRUE

GROUP BY u.id, u.nombre, u.apellido, m.id, m.nombre, m.emoji

HAVING COUNT(sp.id) > 0

ORDER BY tasa_completitud DESC, total_pomodoros DESC;

COMMENT ON VIEW vista_sesiones_pomodoro_resumen IS 
'Resumen de sesiones Pomodoro con tasa de completitud e interrupciones (sin tiempo en horas)';


-- =====================================================
-- VISTA 8: vista_apuntes_mas_referenciados
-- Apuntes más valiosos basados en uso y referencias
-- =====================================================
CREATE OR REPLACE VIEW vista_apuntes_mas_referenciados AS
SELECT 
    a.id AS apunte_id,
    a.titulo,
    a.emoji,
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    m.nombre AS materia,
    m.color AS color_materia,
    
    -- Fecha de creación
    a.fecha_creacion,
    
    -- Referencias de flashcards
    COUNT(DISTINCT f.id) AS flashcards_vinculadas,
    
    -- Referencias de recursos
    COUNT(DISTINCT ra.id) AS recursos_adjuntos,
    
    -- Referencias de etiquetas
    COUNT(DISTINCT ae.etiqueta_id) AS etiquetas_asignadas,
    
    -- Puntaje de "valor" (suma ponderada)
    (
        COUNT(DISTINCT f.id) * 3 +  -- Flashcards valen más
        COUNT(DISTINCT ra.id) * 2 +  -- Recursos
        COUNT(DISTINCT ae.etiqueta_id) * 1  -- Etiquetas
    ) AS puntaje_referencia,
    
    -- Longitud del contenido
    LENGTH(a.contenido) AS longitud_caracteres,
    
    -- Clasificación
    CASE 
        WHEN COUNT(DISTINCT f.id) >= 5 THEN '⭐⭐⭐ MUY USADO'
        WHEN COUNT(DISTINCT f.id) >= 2 THEN '⭐⭐ USADO'
        WHEN COUNT(DISTINCT f.id) >= 1 THEN '⭐ POCO USADO'
        ELSE '📝 SIN FLASHCARDS'
    END AS nivel_uso
    
FROM apuntes a
INNER JOIN usuarios u ON a.usuario_id = u.id
LEFT JOIN materias m ON a.materia_id = m.id
LEFT JOIN flashcards f ON a.id = f.apunte_id
LEFT JOIN recursos_apuntes ra ON a.id = ra.apunte_id
LEFT JOIN apuntes_etiquetas ae ON a.id = ae.apunte_id

GROUP BY a.id, a.titulo, a.emoji, a.fecha_creacion, 
         a.contenido, u.id, u.nombre, u.apellido, m.nombre, m.color

ORDER BY puntaje_referencia DESC, flashcards_vinculadas DESC, fecha_creacion DESC;

COMMENT ON VIEW vista_apuntes_mas_referenciados IS 
'Contenido popular: apuntes más valiosos según flashcards, recursos y etiquetas vinculadas';


-- =====================================================
-- VISTA 9: vista_materias_en_riesgo
-- Sistema de alerta temprana para materias descuidadas
-- =====================================================
CREATE OR REPLACE VIEW vista_materias_en_riesgo AS
SELECT 
    m.id AS materia_id,
    m.nombre AS materia,
    m.codigo,
    m.emoji,
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    
    -- Última actividad
    GREATEST(
        MAX(t.fecha_creacion),
        MAX(a.fecha_creacion)
    ) AS ultima_actividad,
    
    CURRENT_DATE - GREATEST(
        MAX(t.fecha_creacion)::DATE,
        MAX(a.fecha_creacion)::DATE
    ) AS dias_sin_actividad,
    
    -- Tareas pendientes y vencidas
    COUNT(DISTINCT CASE 
        WHEN t.completada = FALSE AND t.fecha_vencimiento < CURRENT_DATE 
        THEN t.id 
    END) AS tareas_vencidas,
    
    COUNT(DISTINCT CASE 
        WHEN t.completada = FALSE 
        THEN t.id 
    END) AS tareas_pendientes,
    
    -- Nivel de riesgo
    CASE 
        WHEN CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 14 
             OR COUNT(DISTINCT CASE 
                 WHEN t.completada = FALSE AND t.fecha_vencimiento < CURRENT_DATE 
                 THEN t.id 
             END) >= 3
        THEN '🔴 CRÍTICO'
        
        WHEN CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 7 
             OR COUNT(DISTINCT CASE 
                 WHEN t.completada = FALSE AND t.fecha_vencimiento < CURRENT_DATE 
                 THEN t.id 
             END) >= 1
        THEN '🟠 ATENCIÓN'
        
        WHEN CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 3
        THEN '🟡 VIGILAR'
        
        ELSE '🟢 BIEN'
    END AS nivel_riesgo
    
FROM materias m
INNER JOIN usuarios u ON m.usuario_id = u.id
LEFT JOIN tareas t ON m.id = t.materia_id
LEFT JOIN apuntes a ON m.id = a.materia_id

WHERE m.activa = TRUE

GROUP BY m.id, m.nombre, m.codigo, m.emoji, u.id, u.nombre, u.apellido

HAVING 
    CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 3
    OR COUNT(DISTINCT CASE 
        WHEN t.completada = FALSE AND t.fecha_vencimiento < CURRENT_DATE 
        THEN t.id 
    END) >= 1

ORDER BY 
    CASE 
        WHEN CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 14 THEN 1
        WHEN CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 7 THEN 2
        WHEN CURRENT_DATE - GREATEST(MAX(t.fecha_creacion)::DATE, MAX(a.fecha_creacion)::DATE) > 3 THEN 3
        ELSE 4
    END,
    tareas_vencidas DESC,
    dias_sin_actividad DESC;

COMMENT ON VIEW vista_materias_en_riesgo IS 
'Sistema de alertas tempranas: detecta materias con baja actividad o tareas vencidas';


-- =====================================================
-- VISTA 10: vista_progreso_semanal_tareas
-- Progreso de tareas completadas por semana
-- =====================================================
CREATE OR REPLACE VIEW vista_progreso_semanal_tareas AS
SELECT 
    u.id AS usuario_id,
    u.nombre || ' ' || u.apellido AS estudiante,
    
    -- Información de la semana
    DATE_TRUNC('week', t.fecha_completado)::DATE AS inicio_semana,
    DATE_TRUNC('week', t.fecha_completado)::DATE + INTERVAL '6 days' AS fin_semana,
    EXTRACT(WEEK FROM t.fecha_completado) AS numero_semana,
    EXTRACT(YEAR FROM t.fecha_completado) AS año,
    
    -- Métricas de tareas
    COUNT(t.id) AS tareas_completadas,
    COUNT(DISTINCT t.materia_id) AS materias_trabajadas,
    
    -- Clasificación de la semana
    CASE 
        WHEN COUNT(t.id) >= 15 THEN '🏆 EXCELENTE (15+ tareas)'
        WHEN COUNT(t.id) >= 10 THEN '⭐ MUY BIEN (10-14 tareas)'
        WHEN COUNT(t.id) >= 5 THEN '✅ BIEN (5-9 tareas)'
        WHEN COUNT(t.id) >= 2 THEN '⚠️ BAJO (2-4 tareas)'
        ELSE '❌ MUY BAJO (1 tarea)'
    END AS evaluacion_semana
    
FROM usuarios u
INNER JOIN tareas t ON u.id = t.usuario_id

WHERE t.completada = TRUE
    AND t.fecha_completado IS NOT NULL
    AND t.fecha_completado >= CURRENT_DATE - INTERVAL '12 weeks'

GROUP BY u.id, u.nombre, u.apellido, 
         DATE_TRUNC('week', t.fecha_completado)::DATE,
         EXTRACT(WEEK FROM t.fecha_completado),
         EXTRACT(YEAR FROM t.fecha_completado)

ORDER BY u.id, inicio_semana DESC;

COMMENT ON VIEW vista_progreso_semanal_tareas IS 
'Progreso de tareas completadas por semana (últimas 12 semanas)';


-- =====================================================
-- VERIFICACIÓN FINAL
-- =====================================================
SELECT 
    '✅ 10 VISTAS CREADAS EXITOSAMENTE (SIN MÉTRICAS DE TIEMPO)' AS resultado,
    COUNT(*) AS total_vistas
FROM information_schema.views 
WHERE table_schema = 'public' 
    AND table_name LIKE 'vista_%';

-- =====================================================
-- LISTA DE VISTAS CREADAS
-- =====================================================
SELECT 
    table_name AS vista,
    obj_description((quote_ident(table_schema)||'.'||quote_ident(table_name))::regclass, 'pg_class') AS descripcion
FROM information_schema.views 
WHERE table_schema = 'public' 
    AND table_name LIKE 'vista_%'
ORDER BY table_name;