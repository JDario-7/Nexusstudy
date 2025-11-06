// =====================================================
// NEXUS STUDY - Session Tracker (VERSIÓN SESIÓN ÚNICA)
// UNA SOLA sesión por login hasta logout/cierre
// =====================================================

class SessionTracker {
    constructor() {
        this.sessionId = null;
        this.heartbeatInterval = null;
        this.isActive = false;
        this.lastHeartbeat = null;
    }

    // ✅ Iniciar sesión de estudio
    async start(materiaId = null) {
        // Si ya hay una sesión activa, NO crear otra
        if (this.isActive && this.sessionId) {
            console.log('⚠️ Ya hay una sesión activa:', this.sessionId);
            return null;
        }

        try {
            const response = await fetch('/api/sesiones/start', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ materia_id: materiaId })
            });

            const data = await response.json();

            if (data.success) {
                this.sessionId = data.sesion.id;
                this.isActive = true;
                this.lastHeartbeat = Date.now();
                
                // ✅ Guardar session ID en localStorage para persistir entre páginas
                localStorage.setItem('nexus_active_session_id', this.sessionId);
                
                console.log('✅ Sesión de estudio iniciada:', this.sessionId);

                // Iniciar heartbeat cada 2 minutos
                this.startHeartbeat();

                return data.sesion;
            }
        } catch (error) {
            console.error('❌ Error al iniciar sesión:', error);
        }
    }

    // ✅ Finalizar sesión de estudio
    async end() {
        if (!this.sessionId || !this.isActive) {
            console.log('⚠️ No hay sesión activa para finalizar');
            return null;
        }

        try {
            // Detener heartbeat primero
            this.stopHeartbeat();

            const sessionIdToEnd = this.sessionId;

            // Limpiar estado local ANTES de hacer la petición
            this.sessionId = null;
            this.isActive = false;
            this.lastHeartbeat = null;
            
            // ✅ Limpiar localStorage
            localStorage.removeItem('nexus_active_session_id');

            // Usar PUT con fetch normal
            const response = await fetch(`/api/sesiones/${sessionIdToEnd}/end`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            const data = await response.json();

            if (data.success) {
                console.log('✅ Sesión finalizada. Duración:', data.sesion.duracion_minutos, 'min');
                return data.sesion;
            }
        } catch (error) {
            console.error('❌ Error al finalizar sesión:', error);
        }
    }

    // ✅ Finalizar sesión con sendBeacon (para beforeunload)
    endWithBeacon() {
        if (!this.sessionId || !this.isActive) return;

        try {
            const sessionIdToEnd = this.sessionId;
            
            // Detener heartbeat
            this.stopHeartbeat();

            // Limpiar estado local
            this.sessionId = null;
            this.isActive = false;
            this.lastHeartbeat = null;
            
            // ✅ Limpiar localStorage
            localStorage.removeItem('nexus_active_session_id');

            // Usar sendBeacon para garantizar que se envíe
            const blob = new Blob([JSON.stringify({ session_id: sessionIdToEnd })], {
                type: 'application/json'
            });
            
            const sent = navigator.sendBeacon(`/api/sesiones/${sessionIdToEnd}/end-beacon`, blob);
            
            if (sent) {
                console.log('✅ Sesión finalizada con sendBeacon');
            } else {
                console.warn('⚠️ No se pudo enviar beacon');
            }
        } catch (error) {
            console.error('❌ Error en endWithBeacon:', error);
        }
    }

    // ✅ Enviar heartbeat para mantener sesión viva
    async sendHeartbeat() {
        if (!this.sessionId || !this.isActive) return;

        try {
            await fetch(`/api/sesiones/${this.sessionId}/heartbeat`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            this.lastHeartbeat = Date.now();
            console.log('💚 Heartbeat enviado - Sesión:', this.sessionId);
        } catch (error) {
            console.error('❌ Error en heartbeat:', error);
        }
    }

    // ✅ Iniciar heartbeat automático cada 2 minutos
    startHeartbeat() {
        // Limpiar cualquier intervalo previo
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
        }

        this.heartbeatInterval = setInterval(() => {
            this.sendHeartbeat();
        }, 2 * 60 * 1000); // 2 minutos

        console.log('💚 Heartbeat iniciado (cada 2 minutos)');
    }

    // ✅ Detener heartbeat
    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
            console.log('🛑 Heartbeat detenido');
        }
    }

    // ✅ Verificar si hay sesión activa (RECUPERAR DE LOCALSTORAGE Y BACKEND)
    async checkActive() {
        try {
            // 1. Primero intentar recuperar del localStorage
            const storedSessionId = localStorage.getItem('nexus_active_session_id');
            
            if (storedSessionId) {
                console.log('🔄 Session ID encontrado en localStorage:', storedSessionId);
                
                // 2. Verificar en el backend si esta sesión sigue activa
                const response = await fetch('/api/sesiones/active');
                const data = await response.json();

                if (data.success && data.sesion && data.sesion.id == storedSessionId) {
                    // La sesión existe y coincide
                    this.sessionId = data.sesion.id;
                    this.isActive = true;
                    this.lastHeartbeat = Date.now();
                    this.startHeartbeat();
                    console.log('✅ Sesión activa recuperada:', this.sessionId);
                    return data.sesion;
                } else {
                    // La sesión no existe en el backend, limpiar localStorage
                    console.log('⚠️ Sesión en localStorage no válida, limpiando...');
                    localStorage.removeItem('nexus_active_session_id');
                }
            }
            
            // 3. Si no hay en localStorage, verificar en el backend
            const response = await fetch('/api/sesiones/active');
            const data = await response.json();

            if (data.success && data.sesion) {
                this.sessionId = data.sesion.id;
                this.isActive = true;
                this.lastHeartbeat = Date.now();
                
                // Guardar en localStorage
                localStorage.setItem('nexus_active_session_id', this.sessionId);
                
                this.startHeartbeat();
                console.log('✅ Sesión activa recuperada del backend:', this.sessionId);
                return data.sesion;
            }
        } catch (error) {
            console.error('❌ Error al verificar sesión activa:', error);
        }

        return null;
    }

    // ✅ Obtener estado actual
    getStatus() {
        return {
            sessionId: this.sessionId,
            isActive: this.isActive,
            lastHeartbeat: this.lastHeartbeat,
            timeSinceLastHeartbeat: this.lastHeartbeat 
                ? Math.floor((Date.now() - this.lastHeartbeat) / 1000) 
                : null
        };
    }
}

// =====================================================
// INICIALIZACIÓN GLOBAL
// =====================================================

// Instancia global única
const sessionTracker = new SessionTracker();

// ✅ SOLO iniciar/recuperar cuando se carga CUALQUIER página
document.addEventListener('DOMContentLoaded', async () => {
    console.log('📚 Inicializando Session Tracker...');
    
    // Verificar si hay sesión activa (del backend o localStorage)
    const sesionActiva = await sessionTracker.checkActive();

    // ✅ CAMBIO CRÍTICO: SOLO crear nueva sesión si NO existe ninguna
    if (!sesionActiva) {
    console.log('🆕 No hay sesión activa, creando nueva...');
    await sessionTracker.start();
} else {
    console.log('♻️ Sesión activa recuperada, NO crear nueva');
    // ✅ NO llamar a start() si ya existe sesión
}

    // Debug: mostrar estado cada 30 segundos
    setInterval(() => {
        const status = sessionTracker.getStatus();
        console.log('📊 Estado del tracker:', status);
    }, 30000);
});

// ✅ Finalizar sesión cuando se cierra el navegador/tab
window.addEventListener('beforeunload', (event) => {
    if (sessionTracker.isActive && sessionTracker.sessionId) {
        console.log('🚪 Navegador cerrándose, finalizando sesión...');
        sessionTracker.endWithBeacon();
    }
});

// ✅ Detectar inactividad (10 minutos sin interacción)
let inactivityTimer = null;

function resetInactivityTimer() {
    clearTimeout(inactivityTimer);

    inactivityTimer = setTimeout(async () => {
        console.log('⚠️ Usuario inactivo por 10 minutos, finalizando sesión...');
        await sessionTracker.end();
    }, 10 * 60 * 1000); // 10 minutos
}

// Eventos que resetean el timer de inactividad
['mousedown', 'keypress', 'scroll', 'touchstart', 'click'].forEach(event => {
    document.addEventListener(event, resetInactivityTimer, true);
});

// Iniciar timer de inactividad
resetInactivityTimer();

// ✅ Exportar para uso manual
window.sessionTracker = sessionTracker;

console.log('✅ Session Tracker cargado correctamente');