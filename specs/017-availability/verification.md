# Verificación — 2026-11-26

El 2026-11-23 el proyecto existente figuraba INACTIVE y Render reiniciaba con «El almacenamiento remoto no está disponible». Se solicitó reanudar Supabase. Tras la interrupción del trabajo, el 2026-11-26 se confirmó ACTIVE_HEALTHY y se reinició Render.

Código publicado: 6fcbc95. Render confirmó Live en dep-dc4bjuo473hc739e3v20. `/api/health` responde HTTP200, Cache-Control no-store y status ok con comprobación real de la base. Sesión, biblioteca e imagen privada funcionan; sin sesión la biblioteca devuelve 401; bucket confirmado privado.

Comparación contra instantánea privada previa: todos los registros anteriores de media, notes y meta, y el esquema, permanecen idénticos. Continúan accesibles 282 archivos, 8 escritos y 20 lugares. Cuota sin cambios: 331032245 bytes usados, 568967755 disponibles. No hubo escritura ni eliminación de contenido por los controles. Respaldo y captura de la entrada sin sesión en directorios privados ignorados por Git.

Prueba local de conectividad, falla sin filtrado de detalles, recuperación y conservación: 11 casos de API aprobados; build correcto. GitHub Verify 45908249367 SUCCESS: 63 pruebas de unidad/integración y 44 recorridos de navegador aprobados; 5 casos dependientes del emulador Firebase omitidos; contenedor y volumen persistente correctos.

Site availability 45908419055 SUCCESS ejecutado manualmente desde GitHub contra producción. Workflow confirmado active, calendario cada seis horas UTC, sin secretos y con permisos contents:read. Reducción de inactividad mediante consulta constante de sólo lectura; sin garantía de disponibilidad ni restauración automática. Límites de programación y desactivación a los 60 días documentados en docs/free-hosting.md.
