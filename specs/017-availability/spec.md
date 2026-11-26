# 017 — Comprobación periódica de disponibilidad
Fecha: 2026-11-26. Motivación: segunda interrupción del sitio con Supabase inactivo.

US01: La pareja puede volver a abrir su sitio después de reanudar el proyecto existente, conservando su contenido.
US02: El sitio recibe una comprobación automática gratuita cada seis horas que verifica la base sin leer recuerdos ni requerir la contraseña.

- FR01: La comprobación comprueba conectividad con la base y responde únicamente un estado genérico; 503 si falla.
- FR02: No escribir, eliminar, listar ni exponer contenido personal; sin credenciales nuevas ni servicios pagos.
- FR03: Verificación programada y manual con espera acotada para arranque en frío y reintentos limitados; registrar fallo en GitHub Actions si no se recupera.
- FR04: Reducir las pausas por baja actividad mediante solicitudes normales de comprobación. No garantizar disponibilidad permanente ni reanudar automáticamente proyectos ya pausados.
- FR05: Documentar la desactivación de tareas programadas de GitHub por inactividad del repositorio y cómo comprobar/reanudar el flujo.

SC01: Base accesible devuelve 200/ok; falla de base devuelve 503 sin detalles internos, y vuelve a 200 al recuperar conexión.
SC02: Ejecución manual real de la comprobación finaliza correctamente y el calendario queda activo.
SC03: Biblioteca autenticada y archivo privado accesibles; contenido sin sesión sigue protegido y ningún registro anterior cambia por la comprobación.
