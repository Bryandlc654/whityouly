# Política de Privacidad — borrador para revisión legal

> **No publicar todavía.** Este texto describe el comportamiento real de Withyouly, pero faltan los datos del responsable y la validación legal. Los campos entre `[corchetes]` debe completarlos y validarlos el responsable. Mientras no se cierre el anexo, el consentimiento del registro no debe presentar este documento como una política aprobada.

## Resumen

- Se escribe con seudónimo; el correo no aparece en el perfil público.
- Diario, emociones, cápsulas y actividades de cuidado son privados por diseño.
- Cada persona decide la visibilidad de su perfil y de cada relato.
- Se pueden descargar los datos y solicitar la baja; hay 30 días de margen reversible.
- No se venden datos, no hay publicidad ni analítica de terceros.

## 1. Responsable

- Razón social: **[Razón social]**
- NIF: **[NIF]**
- Domicilio: **[dirección completa]**
- Contacto de privacidad: **[correo de privacidad]**
- DPO / representante UE: **[si procede]**
- Jurisdicción: **[España / UE]**

## 2. Edad

Solo para personas de **18 años o más**. La fecha de nacimiento se usa para comprobarlo. Si se detecta una cuenta de menor, se suspende y se eliminan sus datos.

## 3. Datos tratados

| Categoría | Datos | Visibilidad |
|---|---|---|
| Cuenta | Correo, contraseña (hash), fecha de nacimiento, rol, estado, fechas | Privada |
| Seguridad | Sesiones, dispositivo, IP, intentos, MFA y códigos de recuperación | Privada |
| Personaje | Seudónimo, lema, biografía, intereses, avatar, privacidad | Pública según ajustes |
| Relatos | Título, texto, etapas, imágenes, audio, aviso, idioma, país opcional, categorías, emociones, etiquetas | Según visibilidad elegida |
| Interacciones | Comentarios, “Estoy contigo”, seguidos, guardados, bloqueos, reportes | Público/privado según el caso |
| Bienestar | Emoción, intensidad, diario, cápsulas, actividades de cuidado, árbol | Privada; agregada y anónima en el pulso |
| Preferencias | Idioma, país opcional, lectura, tema, avisos | Privada |
| Técnicos | IP, dispositivo, navegador, fecha, errores | Privada |

No se accede a contactos, ubicación precisa, cámara ni micrófono. El micrófono solo se usa si la persona decide grabar un audio.

## 4. Datos de bienestar

Pueden revelar información de salud emocional y se tratan como categoría especial:

- con consentimiento explícito, retirable desde la app;
- con finalidad limitada a las funciones que la persona activa;
- sin mostrarlos a otras personas;
- agregados y anónimos en el pulso comunitario.

**[Validar base jurídica y posible EIPD.]**

## 5. Finalidades y bases legales

| Finalidad | Base |
|---|---|
| Cuenta, personaje, publicación, lectura, comentarios, seguidos y guardados | Contrato |
| Diario, emociones, cápsulas, cuidado y árbol | Consentimiento explícito |
| Perfil y relatos públicos | Consentimiento y configuración de privacidad |
| Seguridad, prevención de abuso y límites | Interés legítimo |
| Moderación y reportes | Interés legítimo y obligación de seguridad |
| Correos de verificación, recuperación y soporte | Contrato |
| Derechos y requerimientos legales | Obligación legal |

No hay perfiles publicitarios ni decisiones automatizadas con efectos legales.

## 6. Lo que no se hace

- No se venden ni alquilan datos.
- No hay publicidad ni rastreadores publicitarios.
- No hay analítica de terceros.
- No se envían comunicaciones comerciales.
- La función de transformar relatos no envía el texto a servicios externos de IA.
- No se prometen funciones que aún no existen.

## 7. Retención

| Dato | Plazo |
|---|---|
| Cuenta, personaje, relatos e interacciones | Mientras la cuenta esté activa |
| Baja | 30 días reversibles; después se eliminan perfil, relatos, comentarios, datos privados y archivos |
| Archivos huérfanos | Hasta 24 horas |
| Sesiones | Hasta caducidad o revocación |
| Verificación / recuperación / cambio de correo | 24 h / 15 min / 1 h |
| Auditoría, reportes, soporte y copias | **[definir]** |

**[Confirmar que la purga alcanza a las copias de seguridad.]**

## 8. Proveedores

| Proveedor | Servicio | Estado |
|---|---|---|
| **[Hosting]** | Alojamiento | Contrato y región a confirmar |
| **[Cloud]** | Infraestructura | Contrato y región a confirmar |
| **[Correo]** | Correos transaccionales | Contrato y región a confirmar |
| **[Medios]** | Avatares, imágenes y audio | Confirmar local/S3/R2 |
| **[Contraseñas filtradas]** | Aviso de contraseña comprometida | Solo prefijo de hash |

No se ceden datos salvo obligación legal o requerimiento de autoridad.

## 9. Transferencias internacionales

Si hay tratamiento fuera del EEE: decisión de adecuación o cláusulas contractuales tipo, con evaluación de impacto. **[Indicar países y garantía.]**

## 10. Derechos

Acceso, rectificación, supresión, oposición, limitación, portabilidad y retirada del consentimiento.

- Descarga y baja: **Cuenta → Privacidad y mis datos**.
- Resto: **[correo de privacidad]** desde el correo de la cuenta.
- Respuesta en un mes, ampliable si es complejo.
- Reclamación: **[autoridad de control competente]**.

## 11. Seguridad

TLS en tránsito, contraseñas con hash, refresh tokens con hash y rotación con detección de reutilización, MFA opcional, cierre de sesiones por dispositivo, permisos comprobados en cada operación, validación de entradas, límites de uso, subidas endurecidas y auditoría. Se notificarán las brechas cuando corresponda.

## 12. Cookies y almacenamiento local

| Nombre | Tipo | Finalidad | Duración |
|---|---|---|---|
| `__Secure-wy_refresh` | Cookie httpOnly/Secure | Sesión y renovación | Caducidad de la sesión |
| `withyouly-language` | Cookie de preferencia | Idioma | 1 año |
| `withyouly-language`, `withyouly-reading-size` | localStorage | Preferencias | Hasta borrarlas |
| `creativeDraft` | sessionStorage | Borrador de transformación | Hasta cerrar la pestaña |

Sin cookies publicitarias ni analítica de terceros. **[Decidir si hace falta banner.]**

## 13. Contenido publicado

Los relatos, comentarios y audios pueden ser visibles para otras personas, incluidas visitantes sin cuenta si se permite. No se deben publicar datos de terceros ni información identificativa.

## 14. Moderación y reportes

Los reportes registran motivo y estado y solo los consulta el equipo de moderación. Un reporte no elimina automáticamente el contenido.

## 15. Cambios y contacto

Cada versión llevará fecha. Los cambios materiales se avisarán en la app; si afectan al consentimiento, se pedirá de nuevo. Contacto: **[correo de privacidad]** · **[dirección postal]**.

## Anexo A — Antes de publicar

1. Completar razón social, NIF, domicilio, correo, DPO/representante UE.
2. Revisión legal completa y base jurídica de los datos de bienestar.
3. Decidir si procede EIPD.
4. Alinear proveedores con la infraestructura real y firmar encargos.
5. Definir retención de auditoría, reportes, soporte y copias.
6. Decidir política de cookies y banner si hace falta.
7. Enlazar la política desde el registro; hoy el consentimiento enlaza a una guía.
8. Publicar normas de comunidad estables y enlazarlas.
9. Redactar condiciones del servicio separadas.
10. Traducir al inglés y mantener ambas versiones; prevalece el español.
11. Revisar plantillas de correo.
12. Registrar actividad de tratamiento y procedimiento de derechos.
