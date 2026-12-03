# Auditoría funcional — 3 de diciembre de 2026

## Pruebas ejecutadas

| Suite | Resultado |
|---|---|
| E2E de flujos principales (publicar, feed, corazón, comentar, seguir, guardar, notificaciones SSE, responder, preferencias, idioma, logout, PWA) | **17/17 PASS** |
| E2E de casos límite (editar/eliminar comentario, quitar apoyo, dejar de seguir, buscar, filtros, borrador, reportar, invitado, 404, navegación móvil, campana, perfil, privacidad) | **14/15 PASS**; los 2 fallos se corrigieron y se volvieron a probar |
| Suite versionada `npm run e2e` | **11/11 PASS** con cuenta temporal |
| Build/lint frontend | 0 errores |
| Tests backend | **539/539** |
| Restauración de backup | Correcta: 27 usuarios, 25 relatos, 120 sesiones |

## Errores corregidos

1. **Privacidad de visibilidad**: un relato `PRIVATE`/`FOLLOWERS` se guardaba como `PUBLIC` al editarlo desde el feed. Ahora la visibilidad viaja en la vista de lista y se conserva; verificado con un relato privado editado que siguió privado.
2. **Estado de guardados**: el icono no se hidrataba tras recargar en feed y explorar. Ahora se carga `listSavedStories()` y persiste.
3. **Apoyo duplicado**: el contador sumaba dos veces el apoyo propio al recargar. Se usa el valor del servidor.
4. **Contador de comentarios**: incluía eliminados/ocultos. Ahora solo cuenta `ACTIVE`; feed y lector coinciden con el panel.
5. **Paginación de comentarios**: “Cargar más” reiniciaba a la página 1. El efecto inicial ya no depende del cursor.
6. **Panel del feed**: los comentarios nuevos no aparecían si había más de 50; ahora se insertan localmente y hay paginación.
7. **Comentarios pausados**: el panel del feed permitía escribir; ahora muestra el aviso y oculta el compositor.
8. **Responder a una respuesta**: generaba error 400 o notificaba a la persona equivocada; la acción se oculta en respuestas.
9. **Me ayudó en comentario propio**: el panel lo permitía y el backend lo rechazaba; ahora se oculta y hay guard anti doble toque.
10. **Búsqueda en móvil**: el buscador de cabecera está oculto a ≤520 px; se añadió un acceso “Buscar” en el feed.
11. **Ver original/traducción**: solo cambiaba el título; ahora se remonta el visor y cambia el cuerpo.
12. **Edición de metadatos**: aviso de contenido, música, compartir fuera y lectura sin sesión no se enviaban; ahora se guardan de extremo a extremo.
13. **Feed robusto**: un relato retirado entre consultas ya no provoca un 500.
14. **Alta de MFA**: `setup`/`enable` ahora exigen contraseña actual y, al reconfigurar, un código válido. Sin contraseña → 400; incorrecta → 401; correcta → 200.
15. **Sesiones revocadas**: refrescar una sesión cerrada por logout/seguridad ya no revoca todas las sesiones nuevas; solo el reuse de un token rotado dispara la alarma. Verificado con dos sesiones: revocada → 401, actual → 200.
16. **Step-up**: acepta códigos de recuperación además de TOTP.
17. **Moderación**: monta `AdminStepUp`, por lo que el step-up y el alta de MFA funcionan también en `/moderacion`.
18. **Aviso de contraseña cambiada**: `/login?motivo=clave` muestra el mensaje en vez de una pantalla limpia.
19. **Correos**: el correo nuevo se escapa antes de interpolarlo en HTML; los errores SMTP ya no registran el objeto completo.
20. **E2E y secretos**: la suite apunta por defecto a `localhost`, las credenciales temporales se eliminaron y `.qa-temp` está ignorado.

## Pendientes conocidos (no corregidos en esta pasada)

| Prioridad | Tema |
|---|---|
| Alta | Recuperación de MFA: no hay regeneración de códigos ni reset por soporte; perder dispositivo + códigos bloquea la cuenta. |
| Media | Seguir un personaje no tiene índice único: dobles clics pueden duplicar filas y notificaciones. |
| Media | `adminFetch` crea el `AbortSignal` de 15 s antes del step-up; si el código tarda más, la mutación falla una vez. |
| Media | Solicitar la baja revoca la sesión actual y provoca el modal de “sesión expirada” inmediatamente después. |
| Media | `authFetch` interpreta cualquier 401 de negocio como token caducado y rota la sesión. |
| Media | `restore-test.sh` pasa la URL con contraseña como argumento (`ps`); usar `PGPASSWORD`/`PGSERVICE`. |
| Baja | Step-up sin bloqueo por cuenta (solo throttle por IP). |
| Baja | Logout sin garantía de revocación si falla la red. |
| Producto | Taxonomía nueva creada por administración se muestra sin traducir hasta añadirla al mapa. |
| Backend | Mensajes de validación siguen llegando en español. |
