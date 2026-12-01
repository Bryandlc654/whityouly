# Plan de internacionalización (inglés funcional)

## Estado actual

- 44 pantallas con ruta propia; **8** usan el sistema de traducción.
- **36** tienen textos fijos en español.
- El diccionario tiene ~603 claves en español y las mismas en inglés, sin faltantes.
- Correos transaccionales y formatos de fecha siguen en español.
- Idioma por defecto: español (correcto).

## Decisión recomendada

**Inglés acotado con aviso visible** en las secciones aún no traducidas. No se debe ofrecer un inglés silenciosamente incompleto.

## “Inglés funcional”: recorrido mínimo

La persona debe poder, sin texto en español en las pantallas P0:

1. Registrarse y aceptar normas/privacidad.
2. Verificar el correo.
3. Crear el personaje.
4. Entrar al feed y entender qué ve.
5. Abrir un relato y escuchar audio.
6. Comentar y responder.
7. Seguir y guardar.
8. Ver y editar su perfil.
9. Revisar seguridad, sesiones y MFA.
10. Descargar datos y darse de baja.
11. Recuperar la contraseña.
12. Cambiar de idioma y conservar la preferencia.

Además: correos en inglés, fechas/números con `Intl`, `<html lang>` correcto y ninguna clave cruda visible.

## Prioridad P0

| Pantalla | Prioridad | Esfuerzo |
|---|---|---|
| Registro y errores de validación | P0 | S |
| Verificación de correo + plantilla | P0 | M |
| Recuperación de contraseña (2 pantallas) | P0 | S |
| Onboarding | P0 | M |
| Feed + modales de primera vez | P0 | M |
| Lector de relato + audio + invitación | P0 | M |
| Comentarios (panel y sección) | P0 | M |
| Perfil público | P0 | M |
| Cuenta/seguridad y marco de ajustes | P0 | L |
| Privacidad y datos | P0 | M |
| Baja de cuenta | P0 | S |
| Navegación y menú de cuenta unificados | P0 | M |
| Preferencia de idioma aplicada a la UI | P0 | S |
| Aviso de sección no traducida | P0 | S |
| Publicar/editar relato | P0 | L |

## P1 recomendado

`/explorar`, `/mis-relatos`, `/siguiendo`, `/notificaciones` (tras sustituir los datos demo), `/perfil/editar`, preferencias, lectura, contenido, ayuda, 404 global y estados vacíos.

## Fuera de alcance con aviso

Cuidarme, diario, estado, pulso, árbol, cápsulas, transformar, ayuda/normas, ayuda/privacidad, recursos, soporte, reportes, bloqueados, moderación, admin y presentación.

Aviso propuesto:

- ES: «Esta sección todavía está solo en español. Estamos traduciéndola. Puedes cambiar de idioma desde el menú superior.»
- EN: “This section is currently available in Spanish only. We’re working on the translation. You can switch language from the top menu at any time.”

## Trabajo transversal

1. Unificar el menú de cuenta duplicado antes de traducir.
2. Mensajes de validación del servidor por códigos, traducidos en cliente.
3. Fechas, números y plurales con el idioma activo (no `es-ES` fijo).
4. Correos bilingües y enlace a la política en el idioma de la persona.
5. Persistencia: cookie, `<html lang>`, preferencia de cuenta y dispositivo.
6. Etiquetar el idioma del contenido de usuario; no traducirlo.
7. Toda clave nueva en ES y EN a la vez.

## Pruebas de aceptación

1. Registro completo en EN, incluido el correo.
2. Verificación por código y enlace.
3. Onboarding completo y personaje creado.
4. Feed: saludo, secciones, vacíos y modales en EN.
5. Relato con audio y aviso de contenido.
6. Comentar, responder y pausar comentarios propios.
7. Seguir/dejar de seguir y guardar.
8. Perfil propio/ajeno y caso no encontrado.
9. MFA: activar, desactivar y cerrar sesiones.
10. Descarga y baja reversible con fechas EN.
11. Cambio ES/EN y persistencia tras cerrar sesión y en otro dispositivo.
12. Sección no traducida con aviso visible y sin texto roto.
