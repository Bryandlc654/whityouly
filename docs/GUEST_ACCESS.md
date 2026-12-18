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
- `/feed` como invitado conserva la retícula de la demo: raíl izquierdo
  (Inicio, Explorar, Mis relatos, Siguiendo, Mi espacio, Perfil y bienestar),
  composer bloqueado, pestañas «Para ti / Siguiendo» y raíl derecho «Tu relato
  conecta» con «Crear cuenta», «Idioma y comunidad» y «Apariencia».
- `/explorar` usa la misma retícula, cabecera, raíl izquierdo con «Explorar»
  activo, raíl derecho de invitado y barra inferior en móvil. El buscador, los
  filtros y las tarjetas de temas mantienen la geometría de la demo; el relato
  recomendado usa la tarjeta plana con divisor de 3 px.
- `/mis-relatos` como invitado muestra la vista de visitante de la demo:
  etiqueta «Vista de visitante», explicación, candado y «Crear cuenta», con raíl
  izquierdo activo, raíl derecho de invitado y barra inferior en móvil. No se
  consultan datos privados ni se muestran relatos propios.
- La misma vista de visitante está disponible en `/siguiendo`, `/mi-diario`,
  `/mi-estado`, `/cuenta`, `/notificaciones`, `/mi-arbol`, `/mis-capsulas`,
  `/cuidarme` y `/crear`; el raíl izquierdo de invitado navega entre ellas sin
  redirigir al login y sin cargar datos privados.
- La cabecera pública muestra logo, buscador, `ES`, tema, ayuda y `Unirme`.
  En móvil se compacta a logo, `ES`, tema y `Unirme`, con barra inferior.
- Publicar, comentar, apoyar, guardar, seguir, reportar, «Siguiendo», el
  composer y el botón central `+` abren la invitación modal de participación,
  que incluye «Seguir explorando»; Escape y la X también la cierran. En
  `/explorar` las acciones sociales de invitado usan el mismo modal.
- La navegación lateral permite ir a `/explorar` y `/ayuda`; el resto de
  secciones privadas pide unirse sin sacar a la persona del feed o de Explorar.
- El login incluye “Explorar sin cuenta”.
- Las cuentas autenticadas conservan su feed, Explorar y Mis relatos con rail
  personal, acciones y composer, alineados con la misma geometría y tarjetas
  planas de la demo. Siguiendo, Mi diario, Mis emociones, Perfil,
  Configuración, Notificaciones, Mi árbol, Cápsulas, Cuidarme, Pulso y Crear
  usan el mismo marco de tres columnas y barra inferior móvil.

## Verificación (17 de diciembre de 2026)

- E2E en producción: **23 PASS / 0 FAIL / 1 SKIP** (24 pruebas; incluye las 5
  autenticadas con cuenta temporal y las públicas de tema, idioma y
  accesibilidad). La cuenta temporal se eliminó y se verificó
  `users_remaining=0`, `characters_remaining=0`, `sessions_remaining=0`.
- Capturas de invitado y autenticado en claro/oscuro, escritorio 1440×900 y
  móvil 390×844, comparadas contra la demo live v61 en Inicio, Explorar y Mis
  relatos.
- 0 respuestas 5xx; único 401 esperado del sondeo de sesión de invitado.
- Build activo `.next-38c5d56-1797559562` (commit `38c5d56`).
