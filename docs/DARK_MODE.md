# Modo oscuro

## Uso

- Botón circular de **icono sol/luna** en la cabecera (autenticada, invitado,
  acceso/registro, onboarding, presentación y administración), con
  `aria-label` y `title` descriptivos: `Cambiar a modo claro` /
  `Cambiar a modo oscuro`. Sigue el lenguaje de botones circulares de la demo
  live v61.
- El botón indica siempre el tema al que se va a cambiar. En modo `system` se
  resuelve primero el tema efectivo del dispositivo, de modo que un primer clic
  desde sistema oscuro pasa a claro (y no vuelve a fijar oscuro).
- Control en **Cuenta → Preferencias → Tema** con tarjetas de opción
  (Claro / Oscuro / Sistema) con radio, icono y estado activo con borde de
  acento, y **Paleta de color** con tarjetas de radio + muestra de color.
- La preferencia se guarda en la cuenta (`UserPreference.theme`), en cookie
  `withyouly-theme` y en `localStorage`. En vistas autenticadas el botón de la
  cabecera también sincroniza `UserPreference.theme`; si la cuenta no responde,
  el cambio local sigue aplicándose y persiste en cookie/`localStorage`.
- Si la cookie desaparece, el cliente recupera la preferencia de `localStorage`.
- Se aplica al instante y sobrevive a recargas y nuevos inicios de sesión.

## Comportamiento

| Tema | Resultado |
|---|---|
| Claro | Fuerza la paleta clara v59. |
| Oscuro | Fuerza la paleta oscura v61. |
| Sistema | Usa `prefers-color-scheme`; sin `data-theme` en `<html>`. |

- El servidor lee la cookie y fija `data-theme` antes de pintar, evitando el
  destello claro en la primera carga.
- `ThemeProvider` expone `resolvedTheme` para que el icono del botón coincida
  con el tema efectivo, incluso con el modo sistema.
- Los invitados sin preferencia usan el tema del sistema.
- Las imágenes, avatares ilustrados, tarjetas visuales de relato y el canvas de
  compartir no se invierten ni se oscurecen.
- El logotipo usa un wordmark transparente con máscara, tintado en `#6246F5`:
  sin rectángulo negro ni recorte en cabeceras.

## Sistema visual alineado con la demo live v61

### Tokens

- **Oscuro** (`data-theme="dark"` o `prefers-color-scheme: dark`):
  `--canvas:#101117`, `--surface:#191C26`, `--field/--surface-2:#222633`,
  `--field-hover:#2C3142`, `--line:#3B4050`, `--line-strong:#474C60`,
  `--ink:#F3F4F8`, `--muted:#C4C5D0`, `--purple:#B8AAFF`,
  `--purple-3:#28223F`, `--primary-a:#6246F5`, `--feed-divider:#424858`.
- **Claro**:
  `--canvas:#fff`, `--surface:#fff`, `--field:#f5f4fa`, `--line:#d9d9e3`,
  `--ink:#171721`, `--muted:#515162`, `--purple:#6246f5`,
  `--purple-3:#f0edff`, `--primary-a:#6246f5`, `--feed-divider:#4b5563`.
- Paletas de acento actualizadas a los valores de la demo:
  océano `#006d8f` / oscuro `#7cd8f1`, bosque `#246c52` / `#8bdbb7`,
  rosa `#a42c65` / `#f2a2c9`.
- Primario plano de marca (`#6246F5` con texto blanco), secundario delineado
  con acento de texto, foco con acento, toast oscuro en lavanda claro
  (`#E9E4FF` / `#171126`), error `#7a3a47`.

### Componentes

- **Cabecera**: botones circulares de 42 px para tema, idioma corto (`ES`/`EN`),
  ayuda y notificaciones; en oscuro llevan borde `--line`, en claro son
  transparentes como la demo. El selector de idioma corto mantiene un `<select>`
  real superpuesto para accesibilidad; en acceso/registro se conserva el
  selector completo `Español/English`.
- **Feed**: `#feedList` sin tarjetas apiladas; publicaciones planas sobre
  `--canvas` con divisor inferior de 3 px (`--feed-divider`), estadísticas en
  tinta y acciones con estado activo `--purple-3` / `--purple`.
- **Pestañas del feed**: barra con borde inferior y subrayado de acento; activo
  con tinte `--purple-3` en oscuro y subrayado `#6246F5` en claro.
- **Composer**: en oscuro `--surface`, borde `#48415F`, radio 16 y trigger
  integrado; en claro conserva superficie y borde de sistema.
- **Apariencia/Preferencias**: tarjetas de modo de visualización con radio,
  icono (sol/luna/ajuste) y borde de acento al seleccionar; tarjetas de paleta
  con radio, muestra de color y borde de acento.
- **Contenido público y autenticado**: hero de ayuda teñido, tarjeta urgente con
  tinte de peligro, ilustración del árbol sobre `--field` con base oscura,
  mini-árbol del rail y tarjetas de experiencias en superficie oscura, barras
  semanales vacías tenues, selector de país y checkbox/radio propios.
- **Móvil**: cabecera pública compacta, CTA en una línea, prompts y acciones
  apiladas, composer sin etiquetas partidas; presentación con controles en una
  fila.

## Cobertura visual

Feed, explorar, lector, crear, cuenta, preferencias, configuración, seguridad,
privacidad, lectura, bloqueados, Mi espacio/diario/estado, árbol, cápsulas,
Mis relatos, notificaciones, siguiendo, reportes, soporte, ayuda, perfil,
Pulso, Cuidarme, Transformar, onboarding, modales, hojas, comentarios,
formularios, filtros, rail, skeletons, toasts y estados deshabilitados; además
de login, registro, recuperación, restablecimiento, verificación y confirmación
de correo, presentación, ayuda (incluido recursos de emergencia) y relato
público de invitado.

## Verificación (15 de diciembre de 2026)

- **Referencia**: comparación visual y de tokens contra la demo live
  `withyouly-feed-concept` en claro y oscuro (home, explorar, mi espacio,
  perfil y apariencia), con capturas propias de producción en ambos temas.
- **Revisión UI/UX previa**: dos agentes especializados revisaron 37 capturas
  reales de producción (13 públicas y 24 autenticadas, escritorio 1440×900 y
  móvil 390×844) y se corrigieron los hallazgos de armonía.
- E2E público en producción: **19 PASS / 0 FAIL / 5 SKIP** (las omitidas
  requieren credenciales externas). Incluye tema, paletas, login 360 px y
  relato invitado 390/1440.
- Auditoría de contraste/superficies final en producción:
  - Público oscuro (12 rutas): **0 superficies claras, 0 problemas de contraste,
    botón de tema presente**.
  - Público claro (12 rutas): **0 problemas de contraste** (superficies claras
    esperadas por el tema).
  - Autenticado oscuro con cuenta temporal (13 rutas): **0 superficies claras,
    0 problemas de contraste, botón de tema presente**.
  - Móvil 390×844 y 360×800: **0 desbordamientos horizontales de página**
    (`/login`, `/presentacion`, `/feed`, `/explorar`, `/ayuda`,
    `/ayuda/recursos`, `/relato/[id]`); los filtros de Explorar permanecen en su
    carril horizontal desplazable.
- La cuenta temporal usada para capturas/auditoría se eliminó y se verificó
  `remaining=0`.
- Preferencias de cuenta: guardar Claro y Oscuro actualiza
  `UserPreference.theme`, cookie y `localStorage`, y sobrevive a recargar; la
  sincronización desde el botón de cabecera se verificó en la misma cuenta
  temporal.
- Build/lint/TypeScript: 0 errores (avisos históricos de lint).
- Desplegado en producción: build activo `.next-4e37790-1797368622` (commit
  `4e37790`); API y web responden 200, health `ok`.

## Actualización: Inicio, feed, Explorar, Mis relatos y resto de páginas privadas alineados con la demo live v61 (17 de diciembre de 2026)

- **Invitado**: `/feed` conserva la retícula de tres columnas (200 / 680 / 280),
  raíl izquierdo con navegación y tarjeta de bienestar, raíl derecho con
  «Tu relato conecta», composer visible con candado de participación y pestañas
  «Para ti / Siguiendo». La tarjeta central de invitación se sustituyó por el
  modal de participación; publicar, comentar, apoyar, guardar, seguir y el
  botón central `+` abren la invitación.
- **Cabecera de invitado**: logo, buscador, `ES`, tema, ayuda y botón primario
  `Unirme`; en móvil se compacta a logo, `ES`, tema y `Unirme`.
- **Feed**: primer relato de «Para ti» marcado como `RELATO TENDENCIA`; lista
  plana con divisor inferior de 3 px; pestañas con subrayado en claro y tinte
  `--purple-3` en oscuro; composer plano (`#F0EDFF` en claro invitado y
  `--surface` + borde `#48415F` en oscuro). El check-in emocional autenticado
  usa superficie plana también en oscuro.
- **Móvil**: una columna, sin raíles, con barra inferior de cinco accesos y
  botón central que abre la invitación como invitado.
- **Explorar**: misma retícula de tres columnas y cabecera que Inicio; en
  invitado conserva raíl izquierdo con «Explorar» activo, raíl derecho «Tu
  relato conecta» y barra inferior en móvil. El contenido central mide 680 px,
  el buscador y los filtros mantienen sus medidas, y el relato recomendado usa
  la misma tarjeta plana con divisor de 3 px. En móvil la cabecera mide 64 px,
  el buscador ocupa el ancho y las secciones mantienen los márgenes de la demo.
  Las acciones sociales de invitado abren el modal de participación.
- **Mis relatos**: la vista autenticada usa la misma retícula y los mismos
  controles que la demo: cabecera con «Nuevo relato», enlace centrado a relatos
  retirados, pestañas en segmentado con activo claro/oscuro, tarjetas de relato
  con etiqueta, título, continuar y menú, y barra inferior en móvil. En
  invitado, `/mis-relatos` muestra la vista de visitante («Vista de visitante»,
  candado y «Crear cuenta») con raíl izquierdo activo, raíl derecho de invitado
  y el mismo modal de participación.
- **Resto de páginas privadas**: Siguiendo, Mi diario, Mis emociones, Perfil
  (`/cuenta`), Configuración y sus subpáginas, Notificaciones, Mi árbol,
  Cápsulas, Cuidarme, Pulso, Crear, Mis reportes, Ayuda, Moderación y
  Transformar comparten ya el marco de la demo: retícula 200/680/280, cabecera
  y rails, barra inferior en móvil con `--top: 64px`, controles segmentados
  (claro `#EEEAF8` con activo blanco; oscuro `surface` con activo
  `--purple-3`), enlaces de acción de cabecera sin fondo residual y el mismo
  ancho central de 680 px. Como en la demo, las rutas privadas muestran una
  vista de visitante con «Vista de visitante» y «Crear cuenta» cuando no hay
  sesión, sin redirigir al login.
- **Selector de idioma**: control propio en forma de píldora, con globo,
  código `ES`/`EN` o nombre completo, chevron y estados hover/foco, en
  claro y oscuro; mantiene el `<select>` nativo superpuesto para teclado y
  lector de pantalla. En móvil conserva globo + código sin chevron para no
  ampliar la cabecera. Verificado en cabecera, acceso, presentación y relato
  invitado a 360 px sin desbordamiento.
- **Verificación en producción**:
  - Capturas claro/oscuro en escritorio 1440×900 y móvil 390×844 para invitado
    y cuenta autenticada (Inicio y Explorar); métricas de retícula, cabecera,
    composer, pestañas, buscador, filtros, tarjetas planas, raíl derecho e
    invitación coincidentes con la demo live.
  - E2E en producción: **23 PASS / 0 FAIL / 1 SKIP** (24 pruebas; incluye las
    5 autenticadas con cuenta temporal y las públicas de tema, idioma y
    accesibilidad). La cuenta temporal se eliminó y se verificó
    `users_remaining=0`, `characters_remaining=0`, `sessions_remaining=0`.
  - `i18n:check`, `tsc --noEmit`, `next build` y revisión ESLint sin errores.
  - Build activo: `.next-13e96b0-1797604408` (commit `13e96b0`); API y web
    responden 200.

## Pulido menor pendiente

- El reproductor `<audio>` nativo conserva el dibujo interno de Chromium; se
  integró con borde, radio y superficie oscura, pero no se sustituyó por un
  reproductor propio.
- El invitado conserva su cabecera pública y el modal propio de participación;
  la demo live sirve como referencia de paleta, cabecera, retícula, composer,
  pestañas, buscador, filtros y tarjetas planas de Inicio, Explorar y Mis
  relatos.
- Queda pendiente unificar algunos microcopys de invitación y terminar de mover
  hex históricos de `withyouly-v58-parity.css` a variables.
