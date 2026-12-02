# Plan de internacionalización (español / inglés)

## Estado actual (2 de diciembre de 2026)

- **Todas las rutas de usuario y las pantallas de staff** usan el sistema de
  traducción.
- Diccionario con **2.540 claves** en español y **2.540** en inglés, paridad
  exacta y **0 claves usadas sin definir**.
- Selector con nombre completo (**Español / English**) en móvil y escritorio,
  también en relatos compartidos sin sesión.
- La preferencia se guarda en cookie y `localStorage`; `<html lang>` cambia sin
  recargar. La preferencia de cuenta solo ofrece Español/English y aplica el
  cambio al instante.
- Nombres de países en el idioma activo.
- Detección inicial por `Accept-Language` si no hay cookie; al iniciar sesión se
  aplica el idioma guardado en la cuenta.
- Fallback invertido: una clave ausente en inglés nunca muestra español.
- Script `npm run i18n:check` que falla si se rompe la paridad ES/EN.
- Correos transaccionales (verificación, recuperación, contraseña, cambio de
  correo y baja) en el idioma de la cuenta.

### Verificado en producción (modo EN, móvil 390 px)

| Ruta | Resultado |
|---|---|
| `/mis-relatos`, `/siguiendo` | My stories · Following |
| `/mi-diario`, `/mi-estado` | My diary · My emotional summary |
| `/mi-arbol`, `/mis-capsulas` | My tree · Capsule for my future |
| `/cuidarme`, `/pulso` | Self-care · Community pulse |
| `/cuenta/seguridad`, `/cuenta/preferencias` | Account and security · App preferences |
| `/cuenta/privacidad-datos`, `/cuenta/lectura` | Privacy and my data · Reading size |
| `/soporte`, `/mis-reportes` | Help and support · My report status |
| `/ayuda`, `/presentacion` | Help and safety · Your personal sanctuary of empathy |
| Feed, explorar, lector, comentarios, notificaciones, crear, compartir | Sin restos en español |
| Taxonomía | Categorías, emociones, etiquetas e intereses con etiqueta inglesa; el valor canónico no cambia |

## Pendiente real

### 1. Mensajes del backend

Las excepciones y mensajes de validación se siguen mostrando tal cual llegan en
español. Hace falta un `code` estable por error y un mapa en cliente. Es el
mayor resto visible posible en modo EN.

### 2. Taxonomía personalizada

Las 18 categorías, 13 emociones, 10 etiquetas y 30 intereses del catálogo actual
tienen traducción. Si un administrador crea una categoría nueva, se mostrará su
nombre canónico hasta añadirla al mapa `lib/i18n/taxonomy.ts`.

### 3. Contenido de usuarios

Títulos, relatos, comentarios y biografías no se traducen: son contenido. El
relato conserva su propio idioma.

## Mejoras recomendadas

1. Códigos estables en los DTO y excepciones del backend, con mapa en cliente.
2. Panel de administración para traducir categorías nuevas al crearlas.
3. Medir el tamaño del bundle de los diccionarios si siguen creciendo.

## Criterios de aceptación

- 0 texto en español visible en modo EN en todas las pantallas.
- 0 claves crudas o `undefined`.
- Toda clave nueva en ES y EN en el mismo commit.
- Fechas, horas, números y plurales con el idioma activo.
- Sin desbordes a 360 / 390 / 768 / 1440 px.
- `npm run build` y `npm run lint` en verde.
