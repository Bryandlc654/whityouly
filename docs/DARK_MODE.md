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

## Pulido menor pendiente

- El reproductor `<audio>` nativo conserva el dibujo interno de Chromium; se
  integró con borde, radio y superficie oscura, pero no se sustituyó por un
  reproductor propio.
- El flujo de invitado de Withyouly mantiene su prompt de registro y su marco
  público propio (requisito de acceso de invitado); la demo live sirve como
  referencia visual de paleta, cabecera, feed y apariencia.
- Queda pendiente unificar algunos microcopys de invitación y terminar de mover
  hex históricos de `withyouly-v58-parity.css` a variables.
