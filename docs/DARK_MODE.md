# Modo oscuro

## Uso

- Botón sol/luna en la cabecera autenticada.
- Control en **Cuenta → Preferencias → Tema**: Claro, Oscuro o Sistema.
- La preferencia se guarda en la cuenta, en cookie `withyouly-theme` y en
  `localStorage`. Se aplica al instante y sobrevive a recargas y nuevos inicios
  de sesión.

## Comportamiento

| Tema | Resultado |
|---|---|
| Claro | Fuerza la paleta clara. |
| Oscuro | Fuerza la paleta oscura. |
| Sistema | Usa `prefers-color-scheme`; sin `data-theme` en `<html>`. |

- El servidor lee la cookie y fija `data-theme` antes de pintar, evitando el
  destello claro en la primera carga.
- Los invitados sin preferencia usan el tema del sistema.
- Las imágenes, avatares, tarjetas visuales de relato y el canvas de compartir
  no se invierten ni se oscurecen.
- El logotipo de marca se ajusta para no dejar un bloque blanco en la cabecera
  oscura.

## Cobertura visual

Feed, explorar, lector, crear, cuenta, preferencias, login, onboarding, modales,
hojas, notificaciones, comentarios, formularios, filtros, rail, skeletons,
toasts y estados deshabilitados.

## Verificación

- E2E de tema: **9/9 PASS** (sistema oscuro, cookie, toggle, persistencia,
  preferencias claro/oscuro/sistema y páginas clave sin superficies blancas).
- E2E de invitado en modo claro: **16/16 PASS**.
- Build/lint: 0 errores.
- Desplegado: `91baa68`; web 200 y API `ok`.
