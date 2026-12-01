# Autenticación de correo (SPF, DKIM, DMARC y CAA)

Estado comprobado el **1 de diciembre de 2026** con consultas DNS públicas.
No se incluyen credenciales ni claves privadas.

| Registro | Estado actual | Objetivo |
|---|---|---|
| SPF | Presente: `v=spf1 include:_spf.mail.hostinger.com ~all` | `-all` cuando estén confirmados todos los emisores |
| DKIM | **No localizado** en los selectores habituales | Activar en Hostinger y publicar el selector real |
| DMARC | Presente en modo observación: `v=DMARC1; p=none` | `p=quarantine` y después `p=reject` |
| CAA | **No se localizaron registros** en las consultas realizadas | Publicar CAA del CA que emite el certificado |

El envío sale por Hostinger SMTP (`smtp.hostinger.com`). Sin DKIM y con
`p=none`, un tercero puede falsificar el remitente `@withyouly.com` y los
proveedores no rechazan esos correos. El certificado TLS observado lo emite
Let's Encrypt, pero confirma el CA antes de publicar CAA.

## 1. Activar DKIM en Hostinger

1. Entra en el panel de Hostinger con la cuenta titular del dominio.
2. Abre **Correo → Dominio → DNS / DKIM** (el nombre exacto puede variar).
3. Activa DKIM para `withyouly.com` y copia el **selector** y el valor TXT que
   publique Hostinger. No inventes el selector: solo es válido el que muestre el
   panel.
4. Publica el registro TXT `<selector>._domainkey.withyouly.com` con el valor
   copiado. Si Hostinger lo publica automáticamente, verifica que exista.
5. Espera la propagación (minutos a horas) y comprueba con las consultas de la
   sección 5.

## 2. Endurecer DMARC

Sustituye el buzón de informes por uno **real y monitorizado**; no uses una
dirección inventada.

```text
Nombre: _dmarc.withyouly.com
Tipo:   TXT
Valor:  v=DMARC1; p=quarantine; sp=quarantine; adkim=s; aspf=s; pct=100; fo=1; rua=mailto:dmarc@withyouly.com
```

- Empieza en `p=quarantine` durante unos días y revisa los informes.
- Cuando el correo legítimo pase la autenticación, cambia a `p=reject`.
- `adkim=s` y `aspf=s` exigen alineación estricta. Si algún emisor legítimo
  falla, relaja temporalmente a `r` y documenta por qué.
- No publiques varios registros DMARC; debe existir uno solo.

## 3. Endurecer SPF

Mantén un único registro SPF. El actual es:

```text
v=spf1 include:_spf.mail.hostinger.com ~all
```

Cuando esté confirmado que **todo** el correo legítimo sale por Hostinger (y
por cualquier otro proveedor que se añada), cambia `~all` por `-all`:

```text
v=spf1 include:_spf.mail.hostinger.com -all
```

Si más adelante se usa un proveedor transaccional distinto, añade su `include`
antes de `-all`; no crees un segundo registro SPF.

## 4. CAA

El certificado observado lo emite Let's Encrypt. Si se confirma que ese es el
único CA usado, publica:

```text
withyouly.com. CAA 0 issue "letsencrypt.org"
withyouly.com. CAA 0 issuewild "letsencrypt.org"
withyouly.com. CAA 0 iodef "mailto:security@withyouly.com"
```

- Sustituye el buzón `iodef` por uno real.
- Si el certificado se emite por otro CA (o se usa un proxy/CDN con su propio
  CA), ajusta los valores; un CAA incorrecto puede impedir renovaciones.
- No publiques CAA hasta confirmar el CA y el proceso de renovación.
- La consulta CAA desde Windows no fue concluyente; confirma con `dig` o
  DNS-over-HTTPS antes de cambiar nada.

## 5. Verificación

Linux/macOS:

```bash
dig +short TXT _dmarc.withyouly.com
dig +short TXT withyouly.com | grep spf
dig +short TXT <selector>._domainkey.withyouly.com
dig +short CAA withyouly.com
```

Windows:

```powershell
nslookup -type=TXT _dmarc.withyouly.com 1.1.1.1
nslookup -type=TXT withyouly.com 1.1.1.1
nslookup -type=TXT <selector>._domainkey.withyouly.com 1.1.1.1
nslookup -type=CAA withyouly.com 1.1.1.1
```

Comprobación final:

1. Envía un correo de prueba a una cuenta externa (Gmail/Outlook).
2. Revisa `Authentication-Results` en las cabeceras: debe indicar `spf=pass`,
   `dkim=pass` y `dmarc=pass`.
3. Prueba también el correo de verificación y el de recuperación de contraseña
   de la aplicación.
4. Usa una herramienta tipo mail-tester para detectar problemas de reputación.

## 6. Notas

- Estos cambios requieren acceso al panel DNS de Hostinger; no se pueden hacer
  desde el repositorio.
- No se han publicado claves, contraseñas ni tokens en este documento.
- La política legal de privacidad, retención y consentimiento para correo
  transaccional requiere revisión legal independiente.
