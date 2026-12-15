# Modo oscuro

## Uso

- Botón visible **“Modo claro” / “Modo oscuro”** (icono sol/luna + texto) en
  cabecera autenticada, vistas públicas de invitado (`/feed`, `/explorar`,
  `/ayuda`, `/relato/[id]`, `/presentacion`), acceso y registro, onboarding y
  panel de administración. En móvil se compacta a icono con `aria-label` y
  `title` descriptivos.
- El botón indica siempre el tema al que se va a cambiar:
  `Cambiar a modo claro` / `Cambiar a modo oscuro`. En modo `system` se resuelve
  primero el tema efectivo del dispositivo, de modo que un primer clic desde
  sistema oscuro pasa a claro (y no vuelve a fijar oscuro).
- Control en **Cuenta → Preferencias → Tema**: Claro, Oscuro o Sistema.
- La preferencia se guarda en la cuenta (`UserPreference.theme`), en cookie
  `withyouly-theme` y en `localStorage`. En vistas autenticadas el botón de la
  cabecera también sincroniza `UserPreference.theme`; si la cuenta no responde,
  el cambio local sigue aplicándose y persiste en cookie/`localStorage`.
- Si la cookie desaparece, el cliente recupera la preferencia de `localStorage`.
- Se aplica al instante y sobrevive a recargas y nuevos inicios de sesión.

## Comportamiento

| Tema | Resultado |
|---|---|
| Claro | Fuerza la paleta clara. |
| Oscuro | Fuerza la paleta oscura. |
| Sistema | Usa `prefers-color-scheme`; sin `data-theme` en `<html>`. |

- El servidor lee la cookie y fija `data-theme` antes de pintar, evitando el
  destello claro en la primera carga.
- `ThemeProvider` expone `resolvedTheme` para que el icono y la etiqueta del
  botón coincidan con el tema efectivo, incluso con el modo sistema.
- Los invitados sin preferencia usan el tema del sistema.
- Las imágenes, avatares ilustrados, tarjetas visuales de relato y el canvas de
  compartir no se invierten ni se oscurecen.
- El logotipo usa un wordmark transparente tintado con el acento de la marca
  (`var(--purple-2)`): no hay rectángulo negro ni recorte en cabeceras públicas.

## Sistema visual oscuro

- Superficies reducidas a niveles distinguibles con matiz violácea:
  `--canvas:#0b0c13`, `--surface:#14151f`, `--surface-2/--field:#1b1c2a`,
  `--surface-3/--field-hover:#242536`, `--input-bg:#171826`.
- Bordes en dos roles: `--line:#2e3550` para tarjetas/divisores y
  `--line-strong:#3f4867` para controles interactivos (inputs, chips, botones
  secundarios, selector de idioma, checkbox/radio).
- Acento: `--purple:#9b85ff` para texto/iconos, `--purple-3:#2b2447` para
  selección suave y `--primary-a:#6246f5` para rellenos con texto blanco.
- Héroes teñidos contenidos: `--hero-bg` de `#2c2068` a `#3d2c93`, borde
  `#55448f` y chips con borde `rgba(155,133,255,.34)`.
- Estados activos unificados: track segmentado neutro y chip activo
  `--purple-3` con borde interior `--secondary-border`; error/éxito/aviso con
  sus tokens semánticos y borde de peligro `#7a3a47`.
- Controles propios: selector de idioma y select de país con `appearance:none` y
  chevron CSS; checkbox/radio oscuros con check/dot propios y estado deshabilitado
  diferenciado.
- Radios coherentes: tarjeta 16–18 px, panel/callout 14 px, input/botón 12 px,
  tile de icono 14 px, píldora 999 px.

## Cobertura visual

Feed, explorar, lector, crear, cuenta, preferencias, configuración, seguridad,
privacidad, lectura, bloqueados, Mi espacio/diario/estado, árbol, cápsulas,
Mis relatos, notificaciones, siguiendo, reportes, soporte, ayuda, perfil,
Pulso, Cuidarme, Transformar, onboarding, modales, hojas, comentarios,
formularios, filtros, rail, skeletons, toasts y estados deshabilitados; además
de login, registro, recuperación, restablecimiento, verificación y confirmación
de correo, presentación, ayuda (incluido recursos de emergencia) y relato
público de invitado.

Correcciones de armonía visual aplicadas tras la revisión de dos agentes UI/UX
(15 de diciembre de 2026):

- **Cabeceras y marca**: wordmark transparente con máscara, selector de idioma
  como píldora continua sin caja nativa, cabecera pública móvil compacta de una
  fila, CTA de acceso unificados y bloqueo de etiquetas partidas; presentación
  móvil con controles en una fila y accesos duplicados ocultos.
- **Superficies y bordes**: columna pública sin panel soldado (tarjetas separadas
  sobre el lienzo), divisores internos de feed/relato con `--line`, bordes de
  campos/textareas de cápsulas y select de país con `--line-strong`, y
  separadores blancos residuales eliminados.
- **Controles y estados**: control segmentado con activo claro, checkbox/radio
  propios, avatares de iniciales en la familia violeta, mini-árbol del rail y
  base de la ilustración del árbol en superficie oscura, barras vacías del
  resumen semanal tenues y micro-labels del rail sin partirse.
- **Públicas**: presentación sin huecos verticales ni iconos gigantes; Ayuda con
  héroe teñido, tarjeta urgente diferenciada y prompt de registro compactado
  (oculto en Ayuda para invitados); acciones móviles y botones de unirse en una
  sola línea; composer móvil sin etiquetas partidas.
- **Contraste previo mantenido**: acceso/registro, ayuda/recursos, estados
  vacíos, árbol, cápsulas, Pulso, Cuidarme y Transformar.

## Verificación (15 de diciembre de 2026)

- **Revisión UI/UX**: dos agentes especializados revisaron 37 capturas reales de
  producción (13 públicas y 24 autenticadas, escritorio 1440×900 y móvil
  390×844), con muestreo de píxeles y trazado de causas CSS. Después se
  recapturaron las mismas pantallas para validar la armonización.
- E2E público en producción: **19 PASS / 0 FAIL / 5 SKIP** (las omitidas
  requieren credenciales externas). Incluye la prueba de tema: botón visible en
  login y presentación, cambio a oscuro/claro, cookie, `localStorage`,
  `data-theme` SSR, recarga y modo sistema oscuro.
- Auditoría visual y de contraste final en producción:
  - Público (14 rutas, incluidas login, registro, presentación, feed/explorar
    invitado, ayuda/recursos y relato público): **0 superficies claras, 0
    problemas de contraste, botón de tema presente**.
  - Autenticado con cuenta temporal (26 rutas de feed, explorar, crear, cuenta y
    subpáginas, diario/estado, árbol, cápsulas, relatos, notificaciones,
    siguiendo, reportes, soporte, ayuda, perfil, Pulso, Cuidarme y Transformar):
    **0 superficies claras, 0 problemas de contraste, botón de tema presente**.
  - Móvil 390×844 y 360×800 en público: **0 desbordamientos horizontales**
    (`/login`, `/presentacion`, `/feed`, `/explorar`, `/ayuda`,
    `/ayuda/recursos`, `/relato/[id]`).
- La cuenta temporal usada para capturas/auditoría se eliminó y se verificó que
  no quedaran usuario, sesiones ni personaje.
- Preferencias de cuenta: guardar Claro y Oscuro actualiza
  `UserPreference.theme`, cookie y `localStorage`, y sobrevive a recargar; la
  sincronización desde el botón de cabecera se verificó en la misma cuenta
  temporal.
- Build/lint/TypeScript: 0 errores (avisos históricos de lint).
- Desplegado en producción: correcciones `62376ef`, `2604658`, `5d351ec`,
  `b791e72`, `324e800` y `e9c8531`; build activo
  `.next-e9c8531-1797354063`; API y web responden 200, health `ok`.

## Pulido menor pendiente

- El reproductor `<audio>` nativo conserva el dibujo interno de Chromium; se
  integró con borde, radio y superficie oscura, pero no se sustituyó por un
  reproductor propio.
- Queda pendiente unificar algunos microcopys de invitación y terminar de mover
  hex históricos de `withyouly-v58-parity.css` a variables para reducir la capa
  de overrides.
