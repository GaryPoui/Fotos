# Plan 017
Reutilizar Express, adaptador de base y GitHub Actions del repositorio público. Sin dependencias, DDL ni secretos nuevos.

GET /api/health conserva {status:ok} y añade SELECT 1 AS ready. Capturar fallos con 503 {status:unavailable}; Cache-Control no-store para que cada prueba compruebe el servicio. SELECT constante no lee tablas ni cambia datos. El arranque sigue exigiendo Storage privado.

Workflow availability.yml: schedule a minuto 23 cada seis horas UTC y workflow_dispatch. contents:read, un solo trabajo Ubuntu con límite 8 minutos, checkout y Node24. Script Node sólo GET al endpoint fijo, sin cookies ni secretos; cinco intentos de hasta 60s, pausa 15s entre fallos y validación de HTTP/JSON. Validación manual en Actions tras desplegar.

Riesgos: proveedores gratuitos no tienen garantía de disponibilidad. GitHub puede demorar cron y desactivarlo tras 60 días sin actividad del repo público; documentar. Supabase puede pausar ante actividad insuficiente: la comprobación reduce el riesgo, no cambia las reglas del proveedor. No contratar planes ni automatizar restauraciones destructivas.

Constitución PASS: privacidad, persistencia y accesibilidad conservadas, especificación previa, comprobación de integración y proveedor real. Fuentes: Supabase Project Pausing consultada por MCP; documentación oficial GitHub sobre eventos schedule.
