# Verificación de Wishlist

La función se publicó desde `f04d66a`. El respaldo local se amplió en `7770213`. La aplicación publicada sirvió el nuevo frontend y respondió con los deseos en la biblioteca autenticada. Se abrieron las listas de Ailu y Tomy y sus formularios a 360 px. La ruta de fotos respondió 401 sin sesión y 404 para un deseo inexistente con sesión.

Las pruebas en móvil y escritorio crearon deseos de ejemplo en ambas listas y verificaron la vista previa de la foto, el enlace, el estado gris después de recargar y la vuelta a pendiente. La prueba de PostgreSQL y Storage simulados verificó el original, miniatura, cuota, recuperación de una subida fallida, reintento sin duplicado, privacidad y estado después de reiniciar. Los respaldos ZIP y SQLite incluyen las fotos y los datos.

Compilación correcta, 64 pruebas de unidad e integración aprobadas y 5 casos de Firebase omitidos por requerir emulador. Los dos recorridos de Wishlist pasaron. Las cinco pruebas específicas de respaldo volvieron a pasar tras el cambio local.

El esquema y los registros previos coinciden con el respaldo privado anterior. La biblioteca publicada contiene 282 archivos, 8 escritos y 20 lugares. El recorrido de producción abrió los formularios sin crear deseos de prueba.
