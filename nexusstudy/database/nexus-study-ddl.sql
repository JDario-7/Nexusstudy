-- =====================================================
-- NEXUS STUDY - DDL CORREGIDO
-- Incluye tabla recordatorios que faltaba
-- Versión: 7.1 CORREGIDA
-- =====================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =====================================================
-- ELIMINAR TABLAS EXISTENTES (orden inverso dependencias)
-- =====================================================
DROP TABLE IF EXISTS apuntes_etiquetas CASCADE;
DROP TABLE IF EXISTS etiquetas CASCADE;
DROP TABLE IF EXISTS sesiones_pomodoro CASCADE;
DROP TABLE IF EXISTS flashcards CASCADE;
DROP TABLE IF EXISTS recordatorios CASCADE;
DROP TABLE IF EXISTS sesiones_estudio CASCADE;
DROP TABLE IF EXISTS horarios CASCADE;
DROP TABLE IF EXISTS recursos_materias CASCADE;
DROP TABLE IF EXISTS recursos_apuntes CASCADE;
DROP TABLE IF EXISTS apuntes CASCADE;
DROP TABLE IF EXISTS tareas CASCADE;
DROP TABLE IF EXISTS prioridad_tarea CASCADE;
DROP TABLE IF EXISTS estado_tarea CASCADE;
DROP TABLE IF EXISTS materias CASCADE;
DROP TABLE IF EXISTS usuarios CASCADE;

-- =====================================================
-- TABLA 1: usuarios
-- =====================================================
CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    apellido VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT,
    google_id VARCHAR(255) UNIQUE,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ultimo_acceso TIMESTAMP,
    activo BOOLEAN DEFAULT TRUE,
    tipo_usuario VARCHAR(20) DEFAULT 'estudiante' NOT NULL,
    
    CONSTRAINT email_valido CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT auth_method_required CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL),
    CONSTRAINT tipo_usuario_valido CHECK (tipo_usuario IN ('estudiante', 'administrador'))
);

CREATE INDEX idx_usuarios_email_lower ON usuarios (LOWER(email));
CREATE INDEX idx_usuarios_google_id ON usuarios (google_id) WHERE google_id IS NOT NULL;
CREATE INDEX idx_usuarios_activo ON usuarios (activo) WHERE activo = TRUE;
CREATE INDEX idx_usuarios_tipo ON usuarios (tipo_usuario);

-- =====================================================
-- TABLA 2: materias
-- =====================================================
CREATE TABLE materias (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    codigo VARCHAR(20) NOT NULL,
    color VARCHAR(7) DEFAULT '#4f5b93',
    emoji VARCHAR(10) DEFAULT '📚',
    descripcion TEXT,
    activa BOOLEAN DEFAULT TRUE,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_materias_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT color_hex_valido CHECK (color ~* '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT codigo_unico_por_usuario UNIQUE (usuario_id, codigo)
);

CREATE INDEX idx_materias_usuario_activa ON materias (usuario_id, activa);
CREATE INDEX idx_materias_usuario_fecha ON materias (usuario_id, fecha_creacion DESC);
CREATE INDEX idx_materias_nombre_lower ON materias(LOWER(nombre));

-- =====================================================
-- TABLA 3: estado_tarea
-- =====================================================
CREATE TABLE estado_tarea (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER,
    nombre VARCHAR(30) NOT NULL,
    descripcion TEXT,
    orden INTEGER NOT NULL DEFAULT 0,
    es_predefinido BOOLEAN DEFAULT FALSE,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_estado_tarea_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE
);

CREATE INDEX idx_estado_tarea_usuario ON estado_tarea(usuario_id) WHERE usuario_id IS NOT NULL;
CREATE UNIQUE INDEX idx_estado_nombre_usuario ON estado_tarea(usuario_id, nombre) WHERE usuario_id IS NOT NULL;
CREATE UNIQUE INDEX idx_estado_nombre_predefinido ON estado_tarea(nombre) WHERE usuario_id IS NULL;

INSERT INTO estado_tarea (usuario_id, nombre, descripcion, orden, es_predefinido) VALUES
(NULL, 'Sin empezar', 'Tarea recién creada, sin iniciar', 1, TRUE),
(NULL, 'En progreso', 'Tarea iniciada, en desarrollo', 2, TRUE),
(NULL, 'Listo', 'Tarea completada', 3, TRUE);

-- =====================================================
-- TABLA 4: prioridad_tarea
-- =====================================================
CREATE TABLE prioridad_tarea (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER,
    nombre VARCHAR(30) NOT NULL,
    nivel INTEGER,
    color VARCHAR(7) NOT NULL,
    descripcion TEXT,
    orden INTEGER NOT NULL DEFAULT 0,
    es_predefinida BOOLEAN DEFAULT FALSE,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_prioridad_tarea_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT color_hex_valido_prioridad CHECK (color ~* '^#[0-9A-Fa-f]{6}$')
);

CREATE INDEX idx_prioridad_tarea_usuario ON prioridad_tarea(usuario_id) WHERE usuario_id IS NOT NULL;
CREATE UNIQUE INDEX idx_prioridad_nombre_usuario ON prioridad_tarea(usuario_id, nombre) WHERE usuario_id IS NOT NULL;
CREATE UNIQUE INDEX idx_prioridad_nombre_predefinido ON prioridad_tarea(nombre) WHERE usuario_id IS NULL;
CREATE INDEX idx_prioridad_nivel ON prioridad_tarea(nivel) WHERE nivel IS NOT NULL;

INSERT INTO prioridad_tarea (usuario_id, nombre, nivel, color, descripcion, orden, es_predefinida) VALUES
(NULL, 'Baja', 1, '#10B981', 'Tareas sin urgencia', 1, TRUE),
(NULL, 'Media', 2, '#F59E0B', 'Tareas importantes pero no urgentes', 2, TRUE),
(NULL, 'Alta', 3, '#EF4444', 'Tareas urgentes e importantes', 3, TRUE),
(NULL, 'Crítica', 4, '#DC2626', 'Máxima prioridad', 4, TRUE);

-- =====================================================
-- TABLA 5: tareas
-- =====================================================
CREATE TABLE tareas (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    materia_id INTEGER,
    estado_id INTEGER NOT NULL,
    prioridad_id INTEGER NOT NULL,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    fecha_vencimiento DATE,
    completada BOOLEAN DEFAULT FALSE,
    fecha_completado TIMESTAMP,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_tareas_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_tareas_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_tareas_estado 
        FOREIGN KEY (estado_id) 
        REFERENCES estado_tarea(id) 
        ON DELETE RESTRICT 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_tareas_prioridad 
        FOREIGN KEY (prioridad_id) 
        REFERENCES prioridad_tarea(id) 
        ON DELETE RESTRICT 
        ON UPDATE CASCADE
);

CREATE INDEX idx_tareas_usuario ON tareas(usuario_id);
CREATE INDEX idx_tareas_usuario_completada ON tareas(usuario_id, completada);
CREATE INDEX idx_tareas_materia ON tareas(materia_id);
CREATE INDEX idx_tareas_fecha_vencimiento ON tareas(fecha_vencimiento);
CREATE INDEX idx_tareas_usuario_fecha ON tareas(usuario_id, fecha_vencimiento);
CREATE INDEX idx_tareas_estado_prioridad ON tareas(estado_id, prioridad_id);
CREATE INDEX idx_tareas_semana ON tareas(usuario_id, fecha_creacion);
CREATE INDEX idx_tareas_completadas ON tareas(usuario_id, completada, fecha_completado) WHERE completada = TRUE;

-- =====================================================
-- TABLA 6: apuntes
-- =====================================================
CREATE TABLE apuntes (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    materia_id INTEGER,
    titulo VARCHAR(200) NOT NULL,
    contenido TEXT,
    emoji VARCHAR(10) DEFAULT '📝',
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_modificacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_apuntes_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_apuntes_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE
);

CREATE INDEX idx_apuntes_usuario ON apuntes(usuario_id);
CREATE INDEX idx_apuntes_materia ON apuntes(materia_id);
CREATE INDEX idx_apuntes_usuario_fecha ON apuntes(usuario_id, fecha_creacion DESC);
CREATE INDEX idx_apuntes_contenido_fulltext ON apuntes USING GIN(to_tsvector('spanish', contenido));

-- =====================================================
-- TABLA 7: recursos_apuntes
-- =====================================================
CREATE TABLE recursos_apuntes (
    id SERIAL PRIMARY KEY,
    apunte_id INTEGER NOT NULL,
    tipo_recurso VARCHAR(20) NOT NULL,
    nombre_archivo VARCHAR(255) NOT NULL,
    ruta_archivo VARCHAR(500) NOT NULL,
    tamanio_bytes BIGINT,
    fecha_subida TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_recursos_apuntes_apunte 
        FOREIGN KEY (apunte_id) 
        REFERENCES apuntes(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT tipo_recurso_valido_apuntes 
        CHECK (tipo_recurso IN ('imagen', 'pdf', 'documento', 'enlace', 'video', 'otro'))
);

-- =====================================================
-- TABLA 8: recursos_materias
-- =====================================================
CREATE TABLE recursos_materias (
    id SERIAL PRIMARY KEY,
    materia_id INTEGER NOT NULL,
    tipo_recurso VARCHAR(20) NOT NULL,
    nombre VARCHAR(200) NOT NULL,
    url TEXT,
    descripcion TEXT,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_recursos_materias_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT tipo_recurso_valido_materias 
        CHECK (tipo_recurso IN ('enlace', 'archivo', 'video', 'otro'))
);

-- =====================================================
-- TABLA 9: horarios
-- =====================================================
CREATE TABLE horarios (
    id SERIAL PRIMARY KEY,
    materia_id INTEGER NOT NULL,
    dia_semana VARCHAR(10) NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    aula VARCHAR(50),
    tipo_clase VARCHAR(50) DEFAULT 'Presencial',
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_horarios_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT dia_semana_valido 
        CHECK (dia_semana IN ('lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')),
    
    CONSTRAINT horario_valido CHECK (hora_fin > hora_inicio)
);

CREATE INDEX idx_horarios_materia ON horarios(materia_id);

-- =====================================================
-- TABLA 10: sesiones_estudio
-- =====================================================
CREATE TABLE sesiones_estudio (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    materia_id INTEGER,
    fecha_inicio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_fin TIMESTAMP,
    duracion_minutos DECIMAL(10,2),
    tipo_sesion VARCHAR(20) DEFAULT 'estudio',
    productividad INTEGER,
    notas TEXT,
    completada BOOLEAN DEFAULT FALSE,
    ultimo_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_sesiones_estudio_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_sesiones_estudio_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE,
    
    CONSTRAINT tipo_sesion_valido 
        CHECK (tipo_sesion IN ('estudio', 'repaso', 'examen', 'proyecto', 'otro')),
    
    CONSTRAINT productividad_valida 
        CHECK (productividad IS NULL OR (productividad >= 1 AND productividad <= 5)),
    
    CONSTRAINT duracion_valida 
        CHECK (duracion_minutos IS NULL OR duracion_minutos > 0)
);

-- =====================================================
-- TABLA 11: recordatorios ✅ TABLA QUE FALTABA
-- =====================================================
CREATE TABLE recordatorios (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    tarea_id INTEGER,
    tipo VARCHAR(20) NOT NULL DEFAULT 'tarea',
    mensaje TEXT NOT NULL,
    fecha_hora TIMESTAMP NOT NULL,
    leido BOOLEAN DEFAULT FALSE,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_recordatorios_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_recordatorios_tarea 
        FOREIGN KEY (tarea_id) 
        REFERENCES tareas(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT tipo_recordatorio_valido 
        CHECK (tipo IN ('tarea', 'examen', 'clase', 'personalizado'))
);

CREATE INDEX idx_recordatorios_usuario_fecha ON recordatorios (usuario_id, fecha_hora DESC);
CREATE INDEX idx_recordatorios_leido ON recordatorios (usuario_id, leido);
CREATE INDEX idx_recordatorios_tarea ON recordatorios (tarea_id);

-- =====================================================
-- TABLA 12: flashcards
-- =====================================================
CREATE TABLE flashcards (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    materia_id INTEGER,
    apunte_id INTEGER,
    pregunta TEXT NOT NULL,
    respuesta TEXT NOT NULL,
    nivel_dominio INTEGER DEFAULT 1,
    proxima_revision DATE DEFAULT CURRENT_DATE,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_ultima_revision TIMESTAMP,
    veces_repasada INTEGER DEFAULT 0,
    veces_correcta INTEGER DEFAULT 0,
    veces_incorrecta INTEGER DEFAULT 0,
    
    CONSTRAINT fk_flashcards_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_flashcards_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_flashcards_apunte 
        FOREIGN KEY (apunte_id) 
        REFERENCES apuntes(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE,
    
    CONSTRAINT nivel_dominio_valido CHECK (nivel_dominio BETWEEN 1 AND 5)
);

CREATE INDEX idx_flashcards_usuario ON flashcards(usuario_id);
CREATE INDEX idx_flashcards_materia ON flashcards(materia_id);
CREATE INDEX idx_flashcards_revision ON flashcards(usuario_id, proxima_revision);
CREATE INDEX idx_flashcards_nivel ON flashcards(usuario_id, nivel_dominio);

-- =====================================================
-- TABLA 13: sesiones_pomodoro
-- =====================================================
CREATE TABLE sesiones_pomodoro (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    materia_id INTEGER,
    tarea_id INTEGER,
    fecha_inicio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_fin TIMESTAMP,
    duracion_minutos INTEGER NOT NULL DEFAULT 25,
    tipo VARCHAR(20) DEFAULT 'trabajo',
    completada BOOLEAN DEFAULT FALSE,
    interrupciones INTEGER DEFAULT 0,
    notas TEXT,
    
    CONSTRAINT fk_pomodoro_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_pomodoro_materia 
        FOREIGN KEY (materia_id) 
        REFERENCES materias(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_pomodoro_tarea 
        FOREIGN KEY (tarea_id) 
        REFERENCES tareas(id) 
        ON DELETE SET NULL 
        ON UPDATE CASCADE,
    
    CONSTRAINT tipo_sesion_valido CHECK (tipo IN ('trabajo', 'descanso_corto', 'descanso_largo')),
    CONSTRAINT duracion_valida_pomodoro CHECK (duracion_minutos > 0 AND duracion_minutos <= 120),
    CONSTRAINT interrupciones_validas CHECK (interrupciones >= 0)
);

CREATE INDEX idx_sesiones_pomodoro_usuario ON sesiones_pomodoro(usuario_id);
CREATE INDEX idx_sesiones_pomodoro_fecha ON sesiones_pomodoro(fecha_inicio DESC);
CREATE INDEX idx_sesiones_pomodoro_materia ON sesiones_pomodoro(materia_id);
CREATE INDEX idx_sesiones_pomodoro_completada ON sesiones_pomodoro(usuario_id, completada, fecha_inicio);

-- =====================================================
-- TABLA 14: etiquetas
-- =====================================================
CREATE TABLE etiquetas (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER NOT NULL,
    nombre VARCHAR(50) NOT NULL,
    color VARCHAR(7) DEFAULT '#6B7280',
    descripcion TEXT,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT fk_etiquetas_usuario 
        FOREIGN KEY (usuario_id) 
        REFERENCES usuarios(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT color_hex_valido_etiquetas CHECK (color ~* '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT nombre_unico_por_usuario UNIQUE (usuario_id, nombre)
);

CREATE INDEX idx_etiquetas_usuario ON etiquetas(usuario_id);
CREATE INDEX idx_etiquetas_nombre ON etiquetas(usuario_id, nombre);

-- =====================================================
-- TABLA 15: apuntes_etiquetas
-- =====================================================
CREATE TABLE apuntes_etiquetas (
    apunte_id INTEGER NOT NULL,
    etiqueta_id INTEGER NOT NULL,
    fecha_asignacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    PRIMARY KEY (apunte_id, etiqueta_id),
    
    CONSTRAINT fk_apuntes_etiquetas_apunte 
        FOREIGN KEY (apunte_id) 
        REFERENCES apuntes(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE,
    
    CONSTRAINT fk_apuntes_etiquetas_etiqueta 
        FOREIGN KEY (etiqueta_id) 
        REFERENCES etiquetas(id) 
        ON DELETE CASCADE 
        ON UPDATE CASCADE
);

CREATE INDEX idx_apuntes_etiquetas_apunte ON apuntes_etiquetas(apunte_id);
CREATE INDEX idx_apuntes_etiquetas_etiqueta ON apuntes_etiquetas(etiqueta_id);

-- =====================================================
-- RESUMEN FINAL
-- =====================================================
SELECT '15 TABLAS' as tablas,
       '25 FOREIGN KEYS' as foreign_keys,
       '32 ÍNDICES' as indices;