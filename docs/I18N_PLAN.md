# Plan de internacionalización (español / inglés)

## Estado actual (1 de diciembre de 2026)

- 44 pantallas con ruta propia.
- Diccionario con **1.256 claves** en español y **1.256** en inglés, con paridad
  exacta y **0 claves usadas sin definir**.
- Idioma por defecto: español. La preferencia se guarda en cookie y
  `localStorage`, y `<html lang>` se actualiza sin recargar.
- Selector de idioma con nombre completo (**Español / English**) también en
  móvil, sin recortes a 360 px.

### Traducido y verificado en producción

| Área | Pantallas / componentes |
|---|---|
| Acceso | login, registro, recuperación, restablecimiento, verificación y confirmación de correo |
| Onboarding | seudónimo, avatares, intereses y preferencias |
| Feed y descubrimiento | feed, explorar, tarjeta de relato, tiempo relativo |
| Lectura | lector de relato, visor de etapas, avisos, transcripción, música |
| Conversación | comentarios, respuestas, reportes, «me ayudó», invitación a unirse |
| Avisos | campana, página de notificaciones y textos generados en tiempo real |
| Perfil | edición de perfil, avatar, visibilidad y privacidad básica |
| Publicación | crear relato (texto, tarjeta y audio), taxonomía y vista previa |
| Compartir | modal de compartir, personalización de imagen y toasts |
| Cuenta | portada, menú de cuenta y cabeceras de las 6 subpáginas |
| Bienestar | registro privado de emoción |

## Pendiente

### Ola 1 — Cuerpo de las secciones de cuenta

`SecuritySection`, `PreferencesSection`, `PrivacySection`, `SessionsSection`,
`FilesSection`, `DeleteAccountSection`, `DataExportSection`,
`ContentControlsSection`, `ContentPreferencesSection`, `ReadingSizeChooser`.

Las cabeceras ya están en inglés; falta el contenido de cada sección. Es la ola
más sensible porque incluye privacidad, baja y exportación de datos.

### Ola 2 — Comunidad y contenido propio

`mis-relatos`, `mis-relatos/retirados`, `siguiendo`, `seguidores/[name]`,
`personaje/[name]`, `soporte`, `mis-reportes`, `ayuda`,
`ayuda/normas`, `ayuda/privacidad`, `ayuda/recursos`.

Incluye el perfil público (server component: leer la cookie de idioma en el
servidor o mover el copy a un componente cliente) y las hojas de cuenta
repetidas en estas páginas.

### Ola 3 — Mi espacio y bienestar

`mi-diario`, `mi-estado`, `mi-arbol`, `mis-capsulas`, `pulso`, `cuidarme`,
`transformar` y `presentacion`. Son las pantallas con más texto y las de mayor
sensibilidad emocional; conviene revisar el tono en inglés con producto.

### Componentes secundarios

`StoryForm`, `StoryComposer`, `StoryDetailModal`, `StoryMetaModal`,
`AudioRecorder`, `GuideModal`/`Guide58Modal`, `RightRail`, `ShareStoryModal`
(ya traducido) y recursos de emergencia (`EmergencyResources`).

## Trabajo transversal pendiente

1. **Mensajes del backend**: los DTO y excepciones siguen en español. Hace falta
   un `code` estable y un mapa en cliente; el fallback nunca debe mostrar el
   `message` español en inglés.
2. **Correos transaccionales**: verificación, recuperación y cambio de correo
   siguen solo en español.
3. **Taxonomía**: categorías, emociones y etiquetas se guardan en español y se
   envían por nombre a la API. Traducir solo la etiqueta visible, nunca el valor
   canónico (mapa `id`/`name` → etiqueta).
4. **Fechas y números**: quedan usos de `es-ES`/`es-PE` fijos en pantallas de
   las olas 1–3; usar `localeFor(language)`.
5. **Preferencia de idioma de cuenta**: hoy el selector guarda en cookie y
   `localStorage`, pero no sincroniza con `UserPreference.language`. También hay
   que retirar `pt`/`fr` de preferencias o marcarlos como no disponibles.
6. **Aviso de sección no traducida**: mientras existan olas pendientes, mostrar
   un aviso honesto en las rutas aún solo en español.
7. **Detección inicial**: `Accept-Language` en la primera visita.

## Criterios de aceptación

- 0 texto en español visible en modo EN en el recorrido P0 (incluidos
  `aria-label`, `title`, `placeholder`, toasts y estados vacíos).
- 0 claves crudas o `undefined`.
- Toda clave nueva en ES y EN en el mismo commit.
- Fechas, horas, números y plurales con el idioma activo.
- Sin desbordes a 360 / 390 / 768 / 1440 px.
- `npm run build`, `npm run lint` y el script de paridad en verde.
