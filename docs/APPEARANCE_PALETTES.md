# Paletas de apariencia (v61)

## Qué se añadió

- Paletas de acento **Violeta**, **Océano**, **Bosque** y **Rosa**, combinables con
  **Claro**, **Oscuro** y **Sistema**.
- Capa CSS aditiva `frontend/src/app/palettes.css`, cargada al final del layout.
  Violeta no se redefine: conserva los tokens y colores previos.
- Persistencia sin migración: cookie `withyouly-palette` y `localStorage`
  (`withyouly-palette`). El servidor lee la cookie y fija `data-palette` en
  `<html>` para evitar un destello al cargar.
- Selector en **Cuenta → Preferencias**, con cuatro muestras y textos ES/EN.
- Se sustituyeron los 26 `rgba()` de marca por variables (`--brand-rgb` y
  `--brand-rgb-2`) para que foco, halos y bordes activos sigan la paleta.
- Overrides acotados para botones primarios, enlaces, etiquetas activas,
  filtros, pestañas, pasos, barra inferior, calendario, comentarios, ayudas,
  formularios y foco.

## Tokens por paleta

| Paleta | Claro `--purple` / `--purple-3` | Oscuro `--purple` / `--purple-3` |
|---|---|---|
| Violeta | `#6246F5` / `#F1EDFF` (base existente) | `#9B85FF` / `#2B2447` (base existente) |
| Océano | `#006D8F` / `#E6F4F8` | `#5FC3DE` / `#13303B` |
| Bosque | `#246C52` / `#E9F5EF` | `#6ED8AE` / `#14382B` |
| Rosa | `#A42C65` / `#FBEAF3` | `#F18CBC` / `#3D1B2D` |

## Contraste verificado (AA)

Pares medidos para las paletas nuevas; texto ≥ 4.5:1 y UI/no texto ≥ 3:1.

| Paleta / modo | Acento / superficie | Acento / fondo suave | Blanco / botón A | Blanco / botón B | Botón / superficie | Borde / superficie |
|---|---:|---:|---:|---:|---:|---:|
| Océano claro | 5.86 | 5.21 | 5.86 | 4.94 | 5.86 | 4.00 |
| Océano oscuro | 8.54 | 6.84 | 4.94 | 4.68 | 3.51 | 3.29 |
| Bosque claro | 6.28 | 5.62 | 6.28 | 4.93 | 6.28 | 4.98 |
| Bosque oscuro | 9.98 | 7.42 | 4.93 | 4.68 | 3.51 | 4.36 |
| Rosa claro | 6.72 | 5.81 | 6.72 | 5.65 | 6.72 | 5.60 |
| Rosa oscuro | 7.60 | 6.62 | 5.65 | 5.68 | 3.07 | 3.40 |

Violeta mantiene sin cambios los valores y reglas del modo claro/oscuro
estabilizados en la entrega anterior.

## Deuda registrada

- **Sincronización con la cuenta:** resuelta con la columna `palette` en
  `UserPreference` (migración `20261214180000_user_preference_palette`), DTO y
  sincronización al guardar preferencias y al iniciar sesión. La cookie sigue
  siendo la fuente SSR para evitar destellos.
- **Hexes de marca restantes:** quedan ~200 usos de hex de marca en hojas
  históricas fuera de los selectores cubiertos; se migrarán a tokens de forma
  incremental sin reescribir los 590 KB de CSS.
- **`themeColor` del PWA:** `layout.tsx` mantiene `#6246F5` estático.
- **Prueba visual:** cobertura E2E de selección, tokens claro/oscuro y
  persistencia SSR; la revisión visual completa de las 8 combinaciones en
  dispositivo real queda para la ventana de despliegue.
