# Recuperación del servicio — 2026-11-10

La aplicación de Render fallaba durante el arranque al comprobar el almacenamiento remoto. Los
registros mostraban «El almacenamiento remoto no está disponible» y reinicios sucesivos.
El proyecto de Supabase existente figuraba INACTIVE. Se reanudó ese mismo proyecto; pasó por
COMING_UP y RESTORING hasta ACTIVE_HEALTHY. Después se solicitó reiniciar el servicio existente
en Render, conservando la versión desplegada y la configuración.

Verificación: `/api/health` responde 200/ok; el inicio de sesión y la biblioteca privada funcionan;
hay 282 archivos, 8 escritos y 20 lugares. La lectura de una miniatura privada funciona y la
biblioteca sin sesión devuelve 401. Bucket confirmado privado. Espacio usado 331032245 bytes,
disponible 568967755 bytes, sin reservas pendientes.

No se modificaron ni eliminaron registros, archivos, credenciales, políticas, esquema o planes.
Sólo reanudación de infraestructura y reinicio. Se guardó una instantánea privada de la biblioteca
y el resultado de las comprobaciones en backups/recovery-2026-11-10, excluido de Git.
La pausa automática por baja actividad es una condición del plan Free; no se consultó un evento
de auditoría que pruebe el motivo exacto de esta pausa. Consultar la guía de reanudación en
[free-hosting.md](../free-hosting.md) si vuelve a ocurrir.
