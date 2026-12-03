# E2E smoke

Suite de humo y aceptación para Withyouly. Está versionada en `frontend/e2e/smoke.mjs` y usa
`playwright-core` con el Chrome instalado en el sistema. No descarga navegadores ni binarios.

## Requisitos

- Node.js 18 o superior (probado con Node 24).
- Google Chrome instalado. Si no está en una ruta estándar, define `CHROME_PATH`.
- Dependencias del frontend instaladas (`npm install` dentro de `frontend/`).
- Acceso de red a `E2E_BASE_URL` y a la API que use ese entorno.

## Uso local

```powershell
cd frontend
npm install
npm run e2e
```

Por defecto la suite apunta a `http://localhost:3000`. Para probar producción hay que indicarlo explícitamente:

```powershell
$env:E2E_BASE_URL = "https://withyouly.com"
npm run e2e
```

```bash
E2E_BASE_URL=https://withyouly.com npm run e2e
```

Para ver el navegador durante la ejecución:

```powershell
$env:E2E_HEADLESS = "0"
npm run e2e
```

## Tests autenticados opcionales

Si existen `E2E_EMAIL` y `E2E_PASSWORD`, la suite inicia sesión una vez y ejecuta las pruebas
autenticadas. Si faltan, esas pruebas se marcan como `SKIP` y el resto se ejecuta igual.

```powershell
$env:E2E_EMAIL = "cuenta-qa@example.com"
$env:E2E_PASSWORD = "......"
npm run e2e
```

No guardes credenciales en el repositorio. Usa una cuenta dedicada de QA y preferiblemente
secretos del CI. La suite no crea cuentas ni usuarios temporales.

## Variables de entorno

| Variable | Obligatoria | Valor por defecto | Uso |
| --- | --- | --- | --- |
| `E2E_BASE_URL` | No | `http://localhost:3000` | URL base del frontend. Para producción, indícala explícitamente. |
| `E2E_STORY_ID` | No | vacío | UUID de un relato público con lectura para invitados. Sin él, la prueba del relato invitado se omite. |
| `E2E_EMAIL` | No | vacío | Correo de la cuenta de QA. Sin él, los tests autenticados se omiten. |
| `E2E_PASSWORD` | No | vacío | Contraseña de la cuenta de QA. |
| `E2E_HEADLESS` | No | `1` | `0` muestra Chrome en pantalla. |
| `CHROME_PATH` | No | autodetectado | Ruta absoluta al ejecutable de Chrome. |
| `E2E_NAV_TIMEOUT` | No | `45000` | Timeout de navegación en milisegundos. |
| `E2E_ACTION_TIMEOUT` | No | `15000` | Timeout de acciones y esperas en milisegundos. |
| `NO_COLOR` | No | vacío | Si está definida, desactiva los colores de la salida. |

## Qué cubre

Pruebas públicas:

1. `/login` carga y el selector de idioma muestra exactamente `Español` y `English`.
2. A 360 px el selector sigue visible y no hay desbordamiento horizontal.
3. Cambiar a `English` actualiza `<html lang="en">` y persiste al recargar (cookie y localStorage).
4. `/presentacion` en inglés no contiene textos clave en español.
5. `/ayuda` en inglés no contiene textos clave en español.
6. Relato invitado (`E2E_STORY_ID`): selector de idioma visible y sin desbordamiento a 390 px y 1440 px.

Pruebas autenticadas (solo con `E2E_EMAIL` y `E2E_PASSWORD`):

1. Login correcto y redirección a `/feed` o `/onboarding`.
2. Feed en inglés: navegación y saludo traducidos.
3. Menú del relato en inglés: etiquetas traducidas y cierre con `Escape`.
4. `/cuenta/preferencias`: solo `Español` y `English`, y países en inglés.
5. `/mi-estado`: el modal de emoción se cierra con `Escape`.

La matriz de dispositivos mínima es 360x800, 390x844 y 1440x900. La suite es secuencial para no
competir por la rotación del refresh token de una misma sesión.

## Salida y código de salida

Cada prueba imprime `PASS`, `FAIL` o `SKIP` con su duración. Al final hay un resumen y el veredicto.

- `PASS`: la comprobación se ejecutó y pasó.
- `FAIL`: la comprobación se ejecutó y falló. El proceso termina con código `1`.
- `SKIP`: falta un dato externo (credenciales, relato público) o el flujo requiere un paso manual.
  Un `SKIP` no hace fallar la suite.

Las capturas se guardan **solo cuando una prueba falla**, en `frontend/e2e/.artifacts/`. Esa carpeta
está ignorada por Git. En CI se puede publicar como artefacto de fallo.

## Uso en CI

Ejemplo con GitHub Actions. Los runners de Ubuntu ya incluyen Chrome; si no, define `CHROME_PATH`.

```yaml
- uses: actions/setup-node@v4
  with:
    node-version: 22

- name: Instalar dependencias
  working-directory: frontend
  run: npm ci

- name: E2E smoke
  working-directory: frontend
  run: npm run e2e
  env:
    E2E_BASE_URL: https://staging.withyouly.com
    E2E_STORY_ID: ${{ vars.E2E_STORY_ID }}
    E2E_EMAIL: ${{ secrets.E2E_EMAIL }}
    E2E_PASSWORD: ${{ secrets.E2E_PASSWORD }}

- name: Publicar capturas de fallo
  if: failure()
  uses: actions/upload-artifact@v4
  with:
    name: e2e-artifacts
    path: frontend/e2e/.artifacts
    if-no-files-found: ignore
```

Un `FAIL` devuelve código `1` y detiene el job. Un `SKIP` no lo detiene. Si el pipeline exige
cobertura autenticada, configura los secretos y verifica que el login no quede en `SKIP` por MFA o
correo sin verificar.

## Qué no muta

La suite está diseñada para ser de solo lectura sobre el contenido:

- No crea cuentas ni usuarios temporales.
- No publica, edita, retira ni restaura relatos.
- No comenta, reacciona, guarda, sigue, silencia ni bloquea a nadie.
- No envía reportes ni escribe en el diario.
- No cambia preferencias, perfil, privacidad ni configuración de la cuenta.
- No sube archivos ni audio.
- El relato invitado se abre en modo lectura.
- El contexto de prueba marca el tutorial de bienvenida como visto en `localStorage` para que no
  tape el feed. Es estado del navegador de prueba, no de la cuenta.
- Los tests autenticados abren el menú del relato y el modal de emoción, y los cierran sin guardar.
  Solo se leen las opciones de `/cuenta/preferencias`; no se pulsa Guardar.

El único estado que se crea es una sesión de login cuando se proporcionan credenciales. La suite la
revoca al final desde la propia interfaz (Cuenta -> Cerrar sesión). Si el proceso se interrumpe, esa
sesión puede quedar abierta hasta su caducidad; se puede revocar desde Cuenta -> Seguridad.

## Bloqueos conocidos

- **MFA**: si la cuenta pide un código de 6 dígitos, el login se marca `SKIP`. La suite no pide ni
  almacena códigos MFA.
- **Correo sin verificar**: el login deriva al paso de verificación; se marca `SKIP` porque requiere
  acceso al buzón.
- **Relato invitado**: requiere un `E2E_STORY_ID` que sea público y tenga lectura para invitados.
  Si el relato no existe o no es público, la prueba falla con un mensaje explícito.
- **Datos externos**: correo, DNS, pagos y códigos de terceros no se automatizan; se consideran
  bloqueados, no fallos de producto.
- **Límites de peticiones**: si el entorno aplica rate limiting, espera antes de repetir la suite.

## Solución de problemas

- `No se pudo abrir Chrome`: instala Chrome o define `CHROME_PATH` con la ruta al ejecutable.
- `GET /ruta devolvio HTTP 4xx/5xx`: revisa que `E2E_BASE_URL` apunte al entorno correcto y que la
  API esté disponible.
- `El feed no llego a cargar`: la cuenta puede no tener personaje, la sesión puede haber caducado o
  el entorno puede estar limitando peticiones. La salida indica si el login quedó en `SKIP`.
- Para depurar un fallo, abre la captura de `e2e/.artifacts/` y repite con `E2E_HEADLESS=0`.