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
- Las imágenes, avatares, tarjetas visuales de relato y el canvas de compartir
  no se invierten ni se oscurecen.
- El logotipo de marca se ajusta para no dejar un bloque blanco en la cabecera
  oscura.

## Cobertura visual

Feed, explorar, lector, crear, cuenta, preferencias, configuración, seguridad,
privacidad, lectura, bloqueados, Mi espacio/diario/estado, árbol, cápsulas,
Mis relatos, notificaciones, siguiendo, reportes, soporte, ayuda, perfil,
Pulso, Cuidarme, Transformar, onboarding, modales, hojas, comentarios,
formularios, filtros, rail, skeletons, toasts y estados deshabilitados; además
de login, registro, recuperación, restablecimiento, verificación y confirmación
de correo, presentación, ayuda (incluido recursos de emergencia) y relato
público de invitado.

Correcciones específicas de contraste en oscuro:

- Acceso y registro: subtítulos, etiquetas, enlaces legales, línea de creación
  de cuenta, reglas de contraseña, foco de campos, iconos y avisos de éxito.
- Páginas públicas: checklist de contraseña, tarjetas de recursos de
  emergencia, iconos de invitación, cierre de sesión y botón de tema.
- Vistas autenticadas: aviso de borrador en Crear, títulos e icono de
  Configuración, tarjeta de etapa/progreso/racha del árbol, explicación de
  privacidad de cápsulas, insights de Pulso, tarjetas de experiencias de
  Cuidarme y estado vacío/editor de Transformar.

## Verificación (15 de diciembre de 2026)

- E2E público en producción: **19 PASS / 0 FAIL / 5 SKIP** (las omitidas
  requieren credenciales externas). Incluye la prueba de tema: botón visible en
  login y presentación, cambio a oscuro/claro, cookie, `localStorage`,
  `data-theme` SSR, recarga y modo sistema oscuro.
- Auditoría visual pública en oscuro (14 rutas + relato público): **0
  superficies claras** y **0 problemas de contraste**; todas las rutas muestran
  botón de tema. El único fondo claro detectado en el relato es el avatar
  ilustrado, que no se invierte por diseño.
- Auditoría visual autenticada en producción con cuenta temporal (26 rutas de
  feed, explorar, crear, cuenta y subpáginas, diario/estado, árbol, cápsulas,
  relatos, notificaciones, siguiendo, reportes, soporte, ayuda, perfil, Pulso,
  Cuidarme y Transformar): **0 superficies claras** y **0 problemas de
  contraste** en modo oscuro. La cuenta temporal se eliminó y se verificó que
  no quedaran usuario, sesiones ni personaje.
- Preferencias de cuenta: guardar Claro y Oscuro actualiza
  `UserPreference.theme`, cookie y `localStorage`, y sobrevive a recargar; la
  sincronización desde el botón de cabecera se verificó en la misma cuenta
  temporal.
- Build/lint/TypeScript: 0 errores (81 avisos históricos de lint).
- Desplegado en producción: correcciones `62376ef` y `2604658`, despliegue final
  `774c2ce`; build activo `.next-774c2ce-1797350527`; API y web responden 200,
  health `ok`.
