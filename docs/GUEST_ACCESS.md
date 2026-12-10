# Acceso de invitado

## Qué puede hacer una persona sin cuenta

- Entrar a `/` y llegar al feed público.
- Ver relatos públicos y abrir su lector.
- Navegar por `/explorar`, buscar y filtrar.
- Leer perfiles públicos de personajes.
- Cambiar el idioma y compartir un relato.
- Ver la presentación y las páginas de ayuda públicas.

## Qué requiere cuenta

| Acción | Comportamiento |
|---|---|
| Publicar o guardar borrador | `/crear` redirige a `/login` |
| Comentar o responder | Se abre la invitación a crear cuenta |
| «Estoy contigo» | Se abre la invitación a crear cuenta |
| Guardar relato | Se abre la invitación a crear cuenta |
| Seguir autor o relato | Se abre la invitación a crear cuenta |
| Reportar contenido | Se abre la invitación a crear cuenta |
| Menú de opciones del relato | Se abre la invitación a crear cuenta |
| Notificaciones, cuenta, Mi espacio | Redirigen a `/login` |
| Mood tracker | Se abre la invitación a crear cuenta |

## Detalles

- El feed de invitado usa solo `GET /stories` (relatos `PUBLIC` y con
  `guestReadable`), sin pedir datos personales ni notificaciones.
- El lector de invitado usa la vista pública y mantiene el aviso de contenido.
- La cabecera pública muestra Explorar, idioma y acceso. En móvil se compacta:
  icono de búsqueda + “Entrar”.
- El login incluye “Explorar sin cuenta”.
- El modal de invitación se cierra con Escape y tiene botón de cerrar.
- Las cuentas autenticadas conservan exactamente su feed, acciones y rail.

## Verificación

- E2E de invitado: 10/10 PASS.
- Regresión autenticada: login, feed, apoyo, Explorar y logout correctos.
- 0 respuestas 5xx; único 401 esperado del sondeo de sesión de invitado.
