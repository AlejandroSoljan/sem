# SEM Digital MVP

MVP web/PWA para un sistema de estacionamiento medido municipal.

Incluye:

- Pantalla para conductor.
- Pantalla para inspector.
- Panel administrador.
- Control por patente.
- Inicio/finalización de estacionamiento.
- Saldo virtual.
- Zonas y tarifas.
- Infracciones con foto y GPS.
- Exportación JSON.
- PWA instalable desde el celular.
- Persistencia en archivo JSON.

## URLs principales

Local o Render:

```txt
/             Conductor
/inspector    Inspector
/admin        Administrador
/api/health   Estado del servicio
```

## PIN iniciales

```txt
Admin: 1234
Inspector: 2222
```

En Render conviene cambiarlos desde Environment Variables:

```txt
ADMIN_PIN
INSPECTOR_PIN
DATA_DIR
```

## Deploy en Render

1. Subir estos archivos al repositorio:

```txt
https://github.com/AlejandroSoljan/sem
```

2. En Render crear o usar el servicio web:

```txt
https://sem-zys7.onrender.com
```

3. Configurar:

```txt
Runtime: Node
Build Command: npm install
Start Command: npm start
```

4. Variables recomendadas:

```txt
NODE_ENV=production
ADMIN_PIN=un_pin_seguro
INSPECTOR_PIN=otro_pin_seguro
DATA_DIR=/var/data
```

5. Para persistencia real en Render, agregar un Persistent Disk montado en:

```txt
/var/data
```

Sin disco persistente, la app funciona, pero los datos pueden perderse cuando Render reinicia el servicio.

## Desarrollo local

```bash
npm install
npm start
```

Abrir:

```txt
http://localhost:3000
```

## Estructura

```txt
server.js
package.json
render.yaml
public/
  index.html
  app.js
  inspector.html
  inspector.js
  admin.html
  admin.js
  styles.css
  manifest.json
  sw.js
  icon.svg
data/
  .gitkeep
```

## Próximas mejoras recomendadas

- Login real con usuario/contraseña o OTP por WhatsApp.
- Integración Mercado Pago.
- Notificaciones por WhatsApp antes del vencimiento.
- ABM completo de inspectores.
- Edición/anulación de infracciones.
- Pagos de multas online.
- Mapa de zonas con polígonos.
- Escaneo OCR de patente con cámara.
- Reportes CSV/Excel.
- Multi-localidad/multi-municipio.
