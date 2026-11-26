# Plan 018

Agregar Wishlist a React y usar el diálogo y botones existentes. Cada lista tiene tarjetas con foto, estado, enlace y descripción. En ese orden, los pendientes aparecen antes que los comprados. La capa gris no intercepta ni tapa los controles.

Persistir cada deseo en `meta` con prefijo `wish:`. Guardar foto y miniatura con el mismo flujo privado que Recuerdos y un UUID estable por reintento. Mantener registros independientes de `media`. Contabilizar ambos tipos de archivo en la cuota y agregarlos al ZIP. Usar los permisos de sesión y verificación de origen existentes. No fetch de enlaces externos desde el servidor.

API: `POST /api/wishlist` multipart, `PATCH /api/wishlist/:id` con `purchased`, `GET /api/wishlist/:id/photo` con miniatura opcional. Incorporar `wishlist` a la biblioteca autenticada. Mantener compatibilidad con bibliotecas anteriores.

Sin dependencias nuevas. Verificar rutas privadas, carga, reintento, cuota, estado al recargar, enlaces y tamaños móvil/escritorio con pruebas existentes y nuevas de integración.
