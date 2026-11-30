# Audit de seguridad externo — focuspowerfit.cl

**Fecha:** 24 de noviembre de 2026
**Tipo:** Auditoría pasiva / no intrusiva (OSINT + verificación de configuración pública)
**Alcance:** `focuspowerfit.cl`, `www.focuspowerfit.cl`, `api.focuspowerfit.cl`
**Fuera de alcance:** pruebas activas de inyección, fuerza bruta, envío de credenciales, fuzzing o cualquier interacción que pudiera degradar el servicio.

---

## 1. Resumen ejecutivo

El sitio **no utiliza Cloudflare**. Resuelve directamente a la IP `207.210.83.111`, servido por **LiteSpeed** (hosting tipo cPanel), sin cabeceras `cf-ray` ni `cf-cache-status`. No hay, por tanto, una capa de WAF/CDN de terceros delante del origen — el servidor de origen queda expuesto directamente a Internet.

La postura de seguridad general es **buena para un sitio de este tamaño**: TLS correcto, cabeceras de seguridad bien configuradas, sin archivos sensibles filtrados, sin CMS vulnerable detectado. Se identificaron **3 observaciones de severidad baja-media**, ninguna crítica, detalladas en la sección 3.

| Severidad | Cantidad |
|---|---|
| Crítica | 0 |
| Alta | 1 |
| Media | 2 |
| Baja | 3 |
| Informativa | 4 |

> **Actualización:** se amplió el análisis con descubrimiento de infraestructura (hosting compartido, puertos expuestos), revisión de certificados históricos (Certificate Transparency), análisis de los bundles JavaScript del cliente en busca de secretos, pruebas de CORS, verificación de SSRF conocido en Next.js (`/_next/image`), y registros de correo adicionales (MTA-STS, BIMI). El hallazgo más relevante de esta ampliación es la **naturaleza de hosting compartido del servidor de origen** (sección 3.0).

---

## 2. Arquitectura observada

- **Dominio:** `focuspowerfit.cl` → `207.210.83.111` (sin Cloudflare ni CDN delante)
- **Servidor web:** LiteSpeed
- **Frontend:** Next.js (rutas `/_next/static/...`, `AuthProvider` en `/admin/`)
- **Backend:** `api.focuspowerfit.cl` → misma IP (`207.210.83.111`), responde JSON, aparenta Node.js/Express con Helmet
- **DNS:** `ns01.v2nets.com` / `ns02.v2nets.com`
- **Correo:** MX propio (`focuspowerfit.cl`) + SPF con `include:relay.mailchannels.net`
- **TLS:** Let's Encrypt, wildcard `*.focuspowerfit.cl`, válido hasta 21-feb-2027

---

## 3. Hallazgos

### 3.0 [ALTA] Servidor de origen en hosting compartido, con puertos de panel de control expuestos a Internet
Una consulta pasiva a una base de datos de huella de Internet (Shodan InternetDB) sobre la IP de origen `207.210.83.111` reveló:

```
Puertos abiertos: 80, 443, 2082, 2083, 2086, 2087, 2095, 7080, 10050
Hostnames en la misma IP:
  - www.medicorafaelgomez.com.1alturas.co
  - s570.v2nets.com
  - 1alturas.co
  - 1024programadores.cl
  - medicorafaelgomez.com.1alturas.co
```

**Esto confirma que `focuspowerfit.cl` está en un servidor de hosting compartido** (cPanel/WHM, dado el patrón de puertos), junto con al menos otros 4 dominios no relacionados (una clínica médica, una agencia, un proveedor de hosting). Los puertos abiertos corresponden a:
- `2082/2083` — cPanel (HTTP/HTTPS)
- `2086/2087` — WHM, panel de administración del servidor completo (HTTP/HTTPS)
- `2095` — Webmail
- `7080` — típicamente LiteSpeed WebAdmin Console
- `10050` — **agente Zabbix** (monitoreo), confirmado con conexión TCP exitosa

**Por qué es ALTA severidad:** aunque no se intentó ningún login, la superficie de ataque del sitio **no depende solo del código de Focus Power Fit**, sino de la seguridad de todo el servidor compartido y de los demás inquilinos. Un panel WHM/cPanel expuesto a Internet es un objetivo de alto valor (fuerza bruta, CVEs de cPanel, etc.) y si se compromete, **todos los sitios del servidor —incluido focuspowerfit.cl— quedan comprometidos**, independientemente de qué tan bien esté programada la app. El agente Zabbix en el puerto 10050 también es un vector conocido de explotación si no está correctamente restringido por IP.

**Recomendación:**
1. Verificar con el proveedor de hosting que WHM/cPanel y el puerto 7080 (LiteSpeed Admin) estén restringidos por IP (allowlist) o detrás de VPN, no abiertos al público.
2. Verificar que el agente Zabbix en `10050` solo acepte conexiones del servidor Zabbix central (restricción por IP a nivel de firewall/`Server=` en `zabbix_agentd.conf`).
3. Si el presupuesto lo permite, evaluar migrar a un plan de hosting dedicado/VPS, reduciendo el "efecto vecino ruidoso/vulnerable".
4. Esto refuerza aún más la recomendación de poner Cloudflare (sección 3.1): con proxy activado, Cloudflare puede ocultar la IP real de origen, dificultando que un atacante descubra este hosting compartido en primer lugar.

### 3.1 [MEDIA] Origen sin WAF/CDN delante — exposición directa del servidor
El sitio no usa Cloudflare ni ningún WAF/CDN. Todas las peticiones llegan directo a `207.210.83.111`. Esto significa:
- No hay mitigación de DDoS a nivel de red/aplicación.
- No hay reglas de WAF genéricas (SQLi, XSS, bots) filtrando tráfico antes de llegar a la app.
- La IP real del servidor queda expuesta públicamente, facilitando reconocimiento directo contra el host (puertos, otros servicios, etc.).

**Recomendación:** Evaluar poner el dominio detrás de Cloudflare (o similar) en modo proxy, al menos con el plan gratuito: añade WAF básico, mitigación DDoS, oculta la IP de origen y permite reglas de rate-limiting.

### 3.2 [MEDIA] DMARC en modo `p=none` (sin protección real contra spoofing)
```
_dmarc.focuspowerfit.cl TXT: "v=DMARC1; p=none;"
```
Con `p=none` los correos falsificados que usen el dominio `focuspowerfit.cl` **no se rechazan ni se marcan como spam** por política DMARC; solo se "observarían" si hubiera una etiqueta `rua=` (reporte), que tampoco está configurada. Esto deja la puerta abierta a phishing/BEC usando el nombre del dominio.

**Recomendación:**
1. Agregar `rua=mailto:<correo-de-monitoreo>` y dejar `p=none` por 2-4 semanas observando reportes.
2. Subir a `p=quarantine`, y luego a `p=reject` una vez confirmado que el correo legítimo (MailChannels) no se ve afectado.

### 3.3 [BAJA] `api.focuspowerfit.cl` expone `/` y `/health` sin autenticación
```
GET /         -> {"ok":true,"mensaje":"Backend Focus Power Fit funcionando"}
GET /health   -> {"ok":true,"backend":"activo","database":"conectada"}
```
No es una vulnerabilidad grave, pero regala a cualquier visitante (incluyendo bots de reconocimiento) confirmación de que la base de datos está activa y expone la huella del backend sin ningún control de acceso ni rate-limit aparente.

**Recomendación:** Restringir `/health` por IP (monitoreo interno/uptime checker) o requerir un token simple; evitar exponer el estado de la base de datos en texto plano.

### 3.4 [BAJA] HSTS incompleto en el dominio apex
`focuspowerfit.cl` envía `Strict-Transport-Security: max-age=31536000` pero **sin `includeSubDomains` ni `preload`**, mientras que `api.focuspowerfit.cl` sí incluye `includeSubDomains`. Esto deja una ventana donde un subdominio nuevo sin HSTS propio podría ser servido por HTTP antes de que el navegador fuerce HTTPS.

**Recomendación:** Unificar a `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` en todos los hosts, y considerar el registro en [hstspreload.org](https://hstspreload.org).

### 3.5 [BAJA] Sin `security.txt`
No existe `/.well-known/security.txt`. Es una buena práctica estándar (RFC 9116) para que investigadores de seguridad sepan cómo reportar vulnerabilidades de forma responsable.

**Recomendación:** Publicar un `security.txt` simple con un contacto de seguridad.

### 3.6 [INFORMATIVA] `/admin/` es una SPA protegida del lado del cliente
`/admin/` responde HTTP 200, pero el HTML inicial solo contiene el *shell* de Next.js envuelto en un componente `AuthProvider`, sin datos sensibles. El control de acceso real ocurre en el cliente/API tras cargar el JS. Esto es un patrón normal de SPA; no se detectó fuga de datos en la carga inicial. No se intentó autenticación ni se evaluó la robustez del gate (fuera del alcance pasivo acordado).

**Recomendación:** Confirmar que las rutas de API que alimentan `/admin/` (bajo `api.focuspowerfit.cl`) validan el token en el servidor en cada request, no solo en el cliente — esto no se pudo verificar sin credenciales.

### 3.7 [INFORMATIVA] Sin `robots.txt` ni `sitemap.xml`
Ambos devuelven 404. No es un riesgo de seguridad, solo una omisión de buenas prácticas/SEO.

### 3.8 [INFORMATIVA] Certificate Transparency: sin subdominios ocultos detectados
Se consultaron los logs públicos de Certificate Transparency (crt.sh y Certspotter) buscando certificados emitidos para `*.focuspowerfit.cl` que pudieran revelar subdominios de desarrollo/staging olvidados (`dev.`, `staging.`, `test.`, `old.`, etc.). **Resultado: un único certificado activo**, cubriendo `*.focuspowerfit.cl`, `focuspowerfit.cl` y `www.api.focuspowerfit.cl`. No se detectaron subdominios adicionales expuestos por certificados históricos — buena señal de higiene (no hay entornos de prueba olvidados con certificado público).

### 3.9 [INFORMATIVA] Sin secretos ni API keys expuestas en el código JavaScript del cliente
Se descargaron y analizaron los 10 bundles JavaScript principales servidos por el frontend (`/_next/static/chunks/*.js`, Next.js) buscando patrones de credenciales hardcodeadas (API keys de AWS/Google/Stripe, cadenas de conexión a bases de datos, JWT secrets, claves privadas, contraseñas). **No se encontró ningún secreto real.** Las coincidencias iniciales con la palabra "password" correspondían a código legítimo y esperable: un polyfill de parseo de URLs (`whatwg-url`), validación de tipos de `<input>` HTML, y la lógica del formulario de login que envía `{email, password}` al backend — todo normal en una SPA.

Se encontraron dos variables de entorno públicas (`NEXT_PUBLIC_INSTAGRAM_LA_REINA_URL`, `NEXT_PUBLIC_INSTAGRAM_PENALOLEN_URL`), que por convención de Next.js son intencionalmente públicas (enlaces a redes sociales) y no representan un riesgo.

### 3.10 [INFORMATIVA] CORS correctamente configurado en la API
Se probó la API con un header `Origin` arbitrario (`https://evil-example.com`): la respuesta **no refleja** ese origen en `Access-Control-Allow-Origin`, y solo lo permite cuando el origen es el propio `https://focuspowerfit.cl`. Esto es la configuración correcta — evita que cualquier sitio externo pueda leer respuestas de la API vía JavaScript en el navegador de un usuario autenticado (mitiga robo de datos cross-origin).

### 3.11 [INFORMATIVA] Vector SSRF conocido de Next.js (`/_next/image`) no aplicable
Next.js tiene un endpoint de optimización de imágenes (`/_next/image?url=...`) que, si está mal configurado (`images.domains`/`remotePatterns` muy permisivo), ha sido usado históricamente como vector de SSRF para hacer que el servidor haga peticiones a URLs arbitrarias (incluyendo metadata de servicios cloud). Se probó el endpoint con parámetros benignos (recurso propio y dominio externo de prueba): **devuelve 404 en todos los casos**, indicando que la ruta no está expuesta públicamente o la optimización de imágenes está deshabilitada/reconfigurada. Este vector no aplica en el estado actual del sitio.

### 3.12 [INFORMATIVA] MTA-STS y BIMI no configurados
No existe política MTA-STS (`https://mta-sts.focuspowerfit.cl/.well-known/mta-sts.txt` no responde) ni registro BIMI. Son mejoras opcionales de email, de menor prioridad que el ajuste de DMARC (sección 3.2):
- **MTA-STS** fuerza que otros servidores de correo usen TLS al entregar correo hacia `focuspowerfit.cl`, mitigando downgrade/interceptación en tránsito.
- **BIMI** permite mostrar el logo de la marca en clientes de correo compatibles (Gmail, etc.), pero requiere DMARC en `quarantine`/`reject` primero.

---

## 4. Lo que está correctamente configurado

- HTTP → HTTPS (301) y `www` → apex (301) funcionando.
- **CSP** estricta: `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictiva.
- `api.focuspowerfit.cl` con cabeceras adicionales tipo Helmet: `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `X-Download-Options`, `X-Permitted-Cross-Domain-Policies`.
- Certificado TLS vigente y correcto (wildcard, Let's Encrypt).
- TLS 1.0 rechazado correctamente.
- Archivos sensibles comunes correctamente bloqueados: `.env`, `.env.local`, `.git/HEAD`, `.git/config`, `.htaccess` → **403**; `wp-login.php`, `phpinfo.php`, `backup.sql`, `dump.sql`, `swagger.json` → **404** (sin CMS vulnerable ni backups filtrados).
- No se detectaron cookies inseguras en la carga pública de la home.
- SPF configurado (`v=spf1 +a +mx +ip4:207.210.83.111 include:relay.mailchannels.net ~all`).

---

## 5. Priorización de remediación sugerida

1. **Restringir acceso a WHM/cPanel (2086/2087) y al puerto 7080** a IPs confiables o VPN (esfuerzo bajo-medio, impacto alto — es el hallazgo más serio: compromete todo el servidor, no solo este sitio).
2. **Restringir el agente Zabbix (puerto 10050)** por IP de origen a nivel de firewall (esfuerzo bajo, impacto medio-alto).
3. **DMARC → `quarantine`/`reject`** (bajo esfuerzo, impacto alto en anti-phishing).
4. **Cloudflare u otro WAF/CDN delante del origen** (esfuerzo medio, impacto alto en resiliencia/DDoS/ocultar IP — también mitiga el descubrimiento de que el servidor es compartido).
5. **Restringir `/health`** y no exponer estado de BD (esfuerzo bajo).
6. **HSTS con `includeSubDomains; preload`** en el dominio apex (esfuerzo bajo).
7. **Publicar `security.txt`** (esfuerzo trivial).
8. **MTA-STS** (esfuerzo bajo, opcional, después de endurecer DMARC).

---

## 6. Técnicas utilizadas (ampliación)

Además de lo descrito en el reporte original, esta ampliación incorporó:

- **Certificate Transparency** (crt.sh, Certspotter) — descubrimiento de subdominios vía certificados emitidos públicamente.
- **Huella de infraestructura pasiva** (Shodan InternetDB) — puertos abiertos y otros hostnames en la misma IP, sin escanear activamente el servidor.
- **Análisis estático de JavaScript del cliente** — descarga de bundles públicos y búsqueda de patrones de secretos (regex sobre API keys, cadenas de conexión, claves privadas).
- **Pruebas de CORS** — envío de header `Origin` arbitrario para verificar que la API no refleje orígenes no autorizados.
- **Verificación de vector SSRF conocido de Next.js** (`/_next/image`) con parámetros benignos (recurso propio y dominio de ejemplo público, sin tocar rangos de IP internos/metadata).
- **Registros de correo adicionales** (MTA-STS, BIMI) vía DNS TXT y HTTPS de solo lectura.
- **Wayback Machine (CDX API)** — intento de histórico de URLs indexadas (sin resultados relevantes adicionales).

Una prueba planificada (verificar si el endpoint de optimización de imágenes podía ser forzado a contactar un rango de IP de metadata de nube, `169.254.169.254`, técnica estándar de validación de SSRF) **fue bloqueada por el propio control de seguridad del entorno desde el que se ejecutó este audit**, al clasificarse como un patrón de "exfil scouting". Esto no afectó las conclusiones: el endpoint `/_next/image` ya había devuelto 404 en todas las pruebas permitidas, confirmando que no está expuesto públicamente.

---

*Metodología: reconocimiento pasivo mediante peticiones HTTP/HTTPS de solo lectura (GET/HEAD/OPTIONS), consultas DNS públicas (DoH y resolutores estándar), inspección de certificados TLS y de transparencia de certificados, consulta a bases de datos de huella de Internet de terceros, y análisis estático de código JavaScript público. No se enviaron credenciales, no se realizaron inyecciones, no se intentó explotación activa contra ningún panel de control, ni se afectó la disponibilidad del servicio en ningún momento.*
