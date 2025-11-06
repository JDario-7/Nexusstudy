-- =====================================================
-- NEXUS STUDY - SCRIPT DE GENERACIÓN MASIVA DE DATOS
-- Versión: 1.0
-- Genera datos coherentes y distribuidos automáticamente
-- =====================================================

-- =====================================================
-- 1. INSERTAR USUARIOS BASE (4 existentes)
-- =====================================================
INSERT INTO usuarios (nombre, apellido, email, password_hash, google_id, tipo_usuario, fecha_registro, ultimo_acceso, activo) VALUES
('Juan', 'Pérez', 'juan@test.com', crypt('password123', gen_salt('bf')), NULL, 'estudiante', NOW() - INTERVAL '30 days', NOW(), TRUE),
('María', 'García', 'maria@test.com', crypt('maria2024', gen_salt('bf')), NULL, 'estudiante', NOW() - INTERVAL '20 days', NOW() - INTERVAL '1 day', TRUE),
('Carlos', 'López', 'carlos@test.com', crypt('carlos456', gen_salt('bf')), NULL, 'estudiante', NOW() - INTERVAL '15 days', NOW() - INTERVAL '2 hours', TRUE),
('Admin', 'Sistema', 'admin@nexusstudy.com', crypt('admin2025', gen_salt('bf')), NULL, 'administrador', NOW(), NOW(), TRUE);

-- =====================================================
-- 2. GENERAR 496 ESTUDIANTES ADICIONALES (Total: 500)
-- =====================================================
INSERT INTO usuarios (nombre, apellido, email, password_hash, tipo_usuario, fecha_registro, ultimo_acceso, activo)
SELECT 
    (ARRAY['Ana','Luis','Pedro','Sofia','Diego','Laura','Miguel','Carmen','José','Elena','Roberto','Isabel','Fernando','Patricia','Antonio','Lucía','Manuel','Rosa','Francisco','Teresa','Javier','Marta','Daniel','Cristina','Pablo','Sara','Andrés','Beatriz','Rafael','Natalia','Alberto','Silvia','Sergio','Paula','Ricardo','Alicia','Guillermo','Victoria','Raúl','Claudia','Héctor','Mónica','Oscar','Adriana','Arturo','Gabriela','Eduardo','Valeria','Ignacio','Carolina'])[1 + floor(random() * 50)::int],
    (ARRAY['González','Rodríguez','Fernández','Martínez','Sánchez','Ramírez','Torres','Flores','Rivera','Gómez','Díaz','Morales','Jiménez','Hernández','Castro','Ortiz','Ruiz','Vargas','Romero','Álvarez','Méndez','Cruz','Reyes','Gutiérrez','Pérez','García','López','Martín','Navarro','Serrano','Molina','Vega','Aguilar','Cabrera','Campos','Delgado','Domínguez','Herrera','Iglesias','León','Medina','Moreno','Muñoz','Núñez','Ortega','Peña','Ramos','Santos','Silva','Suárez'])[1 + floor(random() * 50)::int],
    'estudiante' || n || '@nexusstudy.com',
    crypt('password' || n, gen_salt('bf')),
    'estudiante',
    NOW() - (random() * INTERVAL '90 days'),
    NOW() - (random() * INTERVAL '7 days'),
    (random() > 0.05) -- 95% activos
FROM generate_series(5, 500) n;

-- =====================================================
-- 3. GENERAR 24 ADMINISTRADORES ADICIONALES (Total: 25)
-- =====================================================
INSERT INTO usuarios (nombre, apellido, email, password_hash, tipo_usuario, fecha_registro, ultimo_acceso, activo)
SELECT 
    (ARRAY['Dr. Carlos','Dra. Ana','Prof. Luis','Profa. María','Ing. Pedro','Lic. Laura','Mtro. José','Mtra. Carmen','Dr. Miguel','Dra. Elena','Prof. Roberto','Profa. Isabel','Ing. Fernando','Lic. Patricia','Mtro. Antonio','Mtra. Lucía','Dr. Manuel','Dra. Rosa','Prof. Francisco','Profa. Teresa','Ing. Javier','Lic. Marta','Mtro. Daniel','Mtra. Cristina'])[n],
    (ARRAY['Mendoza','Salazar','Cordero','Rojas','Parra','Soto','Bravo','Carrillo','Espinoza','Figueroa','Herrera','Ibarra','Juárez','Lagos','Montoya','Nieto','Ochoa','Pereira','Quintero','Rivas','Sandoval','Toledo'])[1 + floor(random() * 22)::int],
    'profesor' || n || '@nexusstudy.com',
    crypt('admin' || n, gen_salt('bf')),
    'administrador',
    NOW() - (random() * INTERVAL '180 days'),
    NOW() - (random() * INTERVAL '2 days'),
    TRUE
FROM generate_series(1, 24) n;

-- =====================================================
-- 4. GENERAR 200 MATERIAS (distribuidas entre estudiantes)
-- =====================================================
-- Genera materias con códigos únicos usando ROW_NUMBER para garantizar unicidad
INSERT INTO materias (usuario_id, nombre, codigo, color, emoji, descripcion, activa, fecha_creacion)
WITH estudiantes AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY RANDOM()) as rn
    FROM usuarios 
    WHERE tipo_usuario = 'estudiante'
),
materias_nombres AS (
    SELECT * FROM (VALUES
        ('Cálculo Diferencial','CALC','#4f46e5','📐'),
        ('Álgebra Lineal','ALG','#7c3aed','📊'),
        ('Física I','FIS','#2563eb','⚛️'),
        ('Química General','QUIM','#0891b2','🧪'),
        ('Biología Celular','BIO','#059669','🔬'),
        ('Historia Universal','HIST','#d97706','📚'),
        ('Literatura Española','LIT','#dc2626','📖'),
        ('Inglés Avanzado','ING','#ea580c','🗣️'),
        ('Francés Básico','FRA','#c026d3','🇫🇷'),
        ('Alemán Intermedio','ALE','#9333ea','🇩🇪'),
        ('Programación I','PROG','#3b82f6','💻'),
        ('Bases de Datos','BD','#06b6d4','🗄️'),
        ('Estructuras de Datos','ED','#10b981','🌳'),
        ('Algoritmos','ALGO','#84cc16','🔢'),
        ('Sistemas Operativos','SO','#eab308','🖥️'),
        ('Redes de Computadoras','RED','#f59e0b','🌐'),
        ('Inteligencia Artificial','IA','#ef4444','🤖'),
        ('Ingeniería de Software','ISOF','#ec4899','⚙️'),
        ('Desarrollo Web','WEB','#8b5cf6','🌍'),
        ('Aplicaciones Móviles','MOV','#6366f1','📱'),
        ('Contabilidad Básica','CONT','#14b8a6','💰'),
        ('Microeconomía','MICRO','#22c55e','📈'),
        ('Macroeconomía','MACRO','#a3e635','💹'),
        ('Finanzas Corporativas','FIN','#facc15','💵'),
        ('Administración','ADM','#fb923c','📋'),
        ('Marketing Digital','MKT','#f97316','📢'),
        ('Recursos Humanos','RH','#f43f5e','👥'),
        ('Derecho Civil','DCIV','#e11d48','⚖️'),
        ('Derecho Penal','DPEN','#be123c','🔨'),
        ('Derecho Laboral','DLAB','#9f1239','👔'),
        ('Anatomía Humana','ANAT','#0d9488','🫀'),
        ('Fisiología','FISI','#16a34a','🧠'),
        ('Farmacología','FARM','#65a30d','💊'),
        ('Patología','PAT','#ca8a04','🦠'),
        ('Microbiología','MICR','#ea580c','🔬'),
        ('Psicología General','PSI','#db2777','🧘'),
        ('Psicología Social','PSOC','#c026d3','👫'),
        ('Neuropsicología','NEURO','#a21caf','🧬'),
        ('Estadística','STAT','#86198f','📊'),
        ('Métodos Cuantitativos','MET','#701a75','🔢')
    ) AS t(nombre, codigo_base, color, emoji)
),
combinaciones AS (
    SELECT 
        ROW_NUMBER() OVER () as id_unico,
        e.id as usuario_id,
        mn.nombre,
        mn.codigo_base,
        mn.color,
        mn.emoji
    FROM materias_nombres mn
    CROSS JOIN estudiantes e
    ORDER BY RANDOM()
    LIMIT 200
)
SELECT 
    usuario_id,
    nombre,
    codigo_base || '-' || LPAD(id_unico::text, 4, '0') as codigo,
    color,
    emoji,
    'Descripción de ' || nombre,
    (random() > 0.1),
    NOW() - (random() * INTERVAL '60 days')
FROM combinaciones;

-- =====================================================
-- 5. GENERAR 2,000 APUNTES (distribuidos entre estudiantes)
-- =====================================================
WITH estudiantes_materias AS (
    SELECT DISTINCT m.usuario_id, m.id as materia_id
    FROM materias m
    WHERE m.activa = TRUE
)
INSERT INTO apuntes (usuario_id, materia_id, titulo, contenido, emoji, fecha_creacion, fecha_modificacion)
SELECT 
    em.usuario_id,
    em.materia_id,
    (ARRAY['Introducción a','Conceptos básicos de','Resumen de','Apuntes completos de','Guía de estudio','Ejercicios de','Teoría de','Práctica de','Notas sobre','Repaso de'])[1 + floor(random() * 10)::int] || ' - Tema ' || (1 + floor(random() * 20)::int),
    'Contenido detallado del apunte. ' || repeat('Este es un texto de ejemplo que simula contenido real de apuntes académicos. ', (3 + floor(random() * 10)::int)),
    (ARRAY['📝','📖','📚','✍️','📄','📋','🗒️','📑','📓','📔'])[1 + floor(random() * 10)::int],
    NOW() - (random() * INTERVAL '50 days'),
    NOW() - (random() * INTERVAL '30 days')
FROM estudiantes_materias em
CROSS JOIN generate_series(1, 10)
LIMIT 2000;

-- =====================================================
-- 6. GENERAR 5,000 TAREAS (3,000 completadas + 2,000 pendientes)
-- =====================================================
WITH estudiantes AS (
    SELECT id FROM usuarios WHERE tipo_usuario = 'estudiante' LIMIT 500
),
materias_usuarios AS (
    SELECT m.usuario_id, m.id as materia_id
    FROM materias m
    WHERE m.activa = TRUE
)
INSERT INTO tareas (usuario_id, materia_id, estado_id, prioridad_id, titulo, descripcion, fecha_vencimiento, completada, fecha_completado, fecha_creacion)
SELECT 
    COALESCE(mu.usuario_id, (SELECT id FROM estudiantes ORDER BY random() LIMIT 1)),
    mu.materia_id,
    CASE 
        WHEN random() < 0.6 THEN 3 -- 60% "Listo"
        WHEN random() < 0.8 THEN 2 -- 20% "En progreso"
        ELSE 1 -- 20% "Sin empezar"
    END,
    (1 + floor(random() * 4)::int), -- Prioridades 1-4
    (ARRAY['Entregar','Completar','Realizar','Estudiar','Resolver','Preparar','Revisar','Investigar','Analizar','Desarrollar'])[1 + floor(random() * 10)::int] || ' ' ||
    (ARRAY['tarea','proyecto','ejercicios','práctica','informe','presentación','examen','trabajo','investigación','análisis'])[1 + floor(random() * 10)::int] || ' ' ||
    (1 + floor(random() * 20)::int),
    'Descripción detallada de la tarea. ' || repeat('Requisitos y detalles específicos. ', (1 + floor(random() * 5)::int)),
    CURRENT_DATE + (floor(random() * 60 - 30)::int || ' days')::interval,
    (random() < 0.6), -- 60% completadas
    CASE WHEN random() < 0.6 THEN NOW() - (random() * INTERVAL '20 days') ELSE NULL END,
    NOW() - (random() * INTERVAL '40 days')
FROM materias_usuarios mu
CROSS JOIN generate_series(1, 25)
LIMIT 5000;

-- =====================================================
-- 7. ACTUALIZAR ESTADOS DE TAREAS COMPLETADAS
-- =====================================================
UPDATE tareas 
SET estado_id = 3 
WHERE completada = TRUE;

-- =====================================================
-- 8. GENERAR 600 TAREAS VENCIDAS SIN COMPLETAR
-- =====================================================
UPDATE tareas 
SET 
    fecha_vencimiento = CURRENT_DATE - (1 + floor(random() * 30)::int || ' days')::interval,
    completada = FALSE,
    fecha_completado = NULL,
    estado_id = CASE 
        WHEN random() < 0.5 THEN 1 -- Sin empezar
        ELSE 2 -- En progreso
    END
WHERE id IN (
    SELECT id 
    FROM tareas 
    WHERE completada = FALSE 
    ORDER BY random() 
    LIMIT 600
);

-- =====================================================
-- 9. GENERAR 2,000 SESIONES DE ESTUDIO
-- =====================================================
WITH estudiantes_materias AS (
    SELECT DISTINCT m.usuario_id, m.id as materia_id
    FROM materias m
    WHERE m.activa = TRUE
)
INSERT INTO sesiones_estudio (usuario_id, materia_id, fecha_inicio, fecha_fin, duracion_minutos, tipo_sesion, productividad, notas, completada, ultimo_heartbeat)
SELECT 
    em.usuario_id,
    em.materia_id,
    NOW() - (random() * INTERVAL '60 days'),
    NOW() - (random() * INTERVAL '60 days') + ((30 + random() * 120)::int || ' minutes')::interval,
    (30 + random() * 120)::decimal(10,2),
    (ARRAY['estudio','repaso','examen','proyecto','otro'])[1 + floor(random() * 5)::int],
    (1 + floor(random() * 5)::int),
    CASE WHEN random() < 0.3 THEN 'Notas de la sesión de estudio' ELSE NULL END,
    (random() > 0.1), -- 90% completadas
    NOW() - (random() * INTERVAL '60 days')
FROM estudiantes_materias em
CROSS JOIN generate_series(1, 10)
LIMIT 2000;

-- =====================================================
-- 10. GENERAR 2,000 SESIONES POMODORO
-- =====================================================
WITH estudiantes AS (
    SELECT id FROM usuarios WHERE tipo_usuario = 'estudiante' LIMIT 500
),
materias_tareas AS (
    SELECT m.usuario_id, m.id as materia_id, t.id as tarea_id
    FROM materias m
    LEFT JOIN tareas t ON t.materia_id = m.id
    WHERE m.activa = TRUE
    LIMIT 500
)
INSERT INTO sesiones_pomodoro (usuario_id, materia_id, tarea_id, fecha_inicio, fecha_fin, duracion_minutos, tipo, completada, interrupciones, notas)
SELECT 
    COALESCE(mt.usuario_id, (SELECT id FROM estudiantes ORDER BY random() LIMIT 1)),
    mt.materia_id,
    mt.tarea_id,
    NOW() - (random() * INTERVAL '45 days'),
    NOW() - (random() * INTERVAL '45 days') + ((25 + random() * 30)::int || ' minutes')::interval,
    CASE 
        WHEN random() < 0.7 THEN 25
        WHEN random() < 0.9 THEN 5
        ELSE 15
    END,
    CASE 
        WHEN random() < 0.7 THEN 'trabajo'
        WHEN random() < 0.9 THEN 'descanso_corto'
        ELSE 'descanso_largo'
    END,
    (random() > 0.15), -- 85% completadas
    floor(random() * 3)::int,
    CASE WHEN random() < 0.2 THEN 'Sesión productiva' ELSE NULL END
FROM materias_tareas mt
CROSS JOIN generate_series(1, 4)
LIMIT 2000;

-- =====================================================
-- 11. GENERAR 1,200 FLASHCARDS
-- =====================================================
WITH estudiantes_materias_apuntes AS (
    SELECT DISTINCT m.usuario_id, m.id as materia_id, a.id as apunte_id
    FROM materias m
    LEFT JOIN apuntes a ON a.materia_id = m.id
    WHERE m.activa = TRUE
    LIMIT 300
)
INSERT INTO flashcards (usuario_id, materia_id, apunte_id, pregunta, respuesta, nivel_dominio, proxima_revision, fecha_creacion, fecha_ultima_revision, veces_repasada, veces_correcta, veces_incorrecta)
SELECT 
    ema.usuario_id,
    ema.materia_id,
    ema.apunte_id,
    '¿' || (ARRAY['Qué es','Cómo funciona','Cuál es la definición de','Explica','Describe','Cuáles son las características de','Por qué','Cuándo se utiliza','Dónde se aplica','Quién desarrolló'])[1 + floor(random() * 10)::int] || ' concepto ' || (1 + floor(random() * 100)::int) || '?',
    'Respuesta detallada: ' || repeat('Esta es la explicación del concepto. ', (2 + floor(random() * 5)::int)),
    (1 + floor(random() * 5)::int),
    CURRENT_DATE + (floor(random() * 30)::int || ' days')::interval,
    NOW() - (random() * INTERVAL '40 days'),
    CASE WHEN random() < 0.6 THEN NOW() - (random() * INTERVAL '20 days') ELSE NULL END,
    floor(random() * 10)::int,
    floor(random() * 8)::int,
    floor(random() * 4)::int
FROM estudiantes_materias_apuntes ema
CROSS JOIN generate_series(1, 4)
LIMIT 1200;

-- =====================================================
-- 12. GENERAR 800 HORARIOS
-- =====================================================
WITH materias_activas AS (
    SELECT id, usuario_id
    FROM materias
    WHERE activa = TRUE
    LIMIT 200
),
horarios_generados AS (
    SELECT 
        ma.id as materia_id,
        (ARRAY['lunes','martes','miércoles','jueves','viernes','sábado'])[1 + floor(random() * 6)::int] as dia,
        (TIME '07:00' + (floor(random() * 12)::int || ' hours')::interval) as hora_inicio_temp,
        (ARRAY['Presencial','Virtual','Híbrido','Laboratorio'])[1 + floor(random() * 4)::int] as tipo,
        'Aula ' || (100 + floor(random() * 50)::int) || CASE WHEN random() < 0.3 THEN '-' || chr(65 + floor(random() * 5)::int) ELSE '' END as aula
    FROM materias_activas ma
    CROSS JOIN generate_series(1, 4)
)
INSERT INTO horarios (materia_id, dia_semana, hora_inicio, hora_fin, aula, tipo_clase, fecha_creacion)
SELECT 
    materia_id,
    dia,
    hora_inicio_temp as hora_inicio,
    hora_inicio_temp + ((1 + floor(random() * 3)::int) || ' hours')::interval as hora_fin,
    aula,
    tipo,
    NOW() - (random() * INTERVAL '60 days')
FROM horarios_generados
LIMIT 800;

-- =====================================================
-- RESUMEN FINAL
-- =====================================================
SELECT 
    '✅ SCRIPT EJECUTADO EXITOSAMENTE' as status,
    (SELECT COUNT(*) FROM usuarios WHERE tipo_usuario = 'estudiante') as estudiantes,
    (SELECT COUNT(*) FROM usuarios WHERE tipo_usuario = 'administrador') as administradores,
    (SELECT COUNT(*) FROM materias) as materias,
    (SELECT COUNT(*) FROM apuntes) as apuntes,
    (SELECT COUNT(*) FROM tareas) as tareas_total,
    (SELECT COUNT(*) FROM tareas WHERE completada = TRUE) as tareas_completadas,
    (SELECT COUNT(*) FROM tareas WHERE completada = FALSE) as tareas_pendientes,
    (SELECT COUNT(*) FROM tareas WHERE fecha_vencimiento < CURRENT_DATE AND completada = FALSE) as tareas_vencidas,
    (SELECT COUNT(*) FROM sesiones_estudio) as sesiones_estudio,
    (SELECT COUNT(*) FROM sesiones_pomodoro) as sesiones_pomodoro,
    (SELECT COUNT(*) FROM flashcards) as flashcards,
    (SELECT COUNT(*) FROM horarios) as horarios;