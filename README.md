# ASNILO for Cursor

Publica aplicaciones PHP, Node.js y Python desde Cursor sin abandonar el
workspace. ASNILO valida el proyecto, crea un ZIP seguro y lo despliega en una
URL pública.

```text
https://tu-subdominio.asnilo.com/tu-aplicacion/
```

## Funciones

- Detección de proyectos PHP, Node.js y Python.
- Manifiesto `asnilo.yaml` para builds personalizados.
- Validación local antes de subir.
- Despliegues, historial, logs y rollback.
- Persistencia de SQLite y archivos bajo `/data`.
- Consulta de cuota de almacenamiento.
- Registro o conexión de dominios propios.
- Exclusión automática de secretos y dependencias locales.

## Requisitos

- Cursor con soporte para plugins.
- Node.js 20 o posterior.
- Una cuenta y suscripción activa en [asnilo.com](https://asnilo.com).
- Una API key `asn_...` creada en el panel de ASNILO.

## Instalación en Cursor

Después de instalar el plugin:

1. Abre **Customize → Plugins → ASNILO → Configure**.
2. Introduce `ASNILO_API_KEY`.
3. Conserva `ASNILO_API_URL` como `https://api.asnilo.com`.
4. En un proyecto, pide: `Publica esta aplicación con ASNILO`.

También puedes ejecutar `/deploy`.

## Desarrollo local

```bash
npm install
npm run validate
```

Para cargar este repositorio directamente:

```bash
ln -s /ruta/a/asnilo/plugin ~/.cursor/plugins/local/asnilo
```

Reinicia Cursor o ejecuta **Developer: Reload Window**.

El bundle `dist/index.cjs` debe existir antes de cargar el plugin:

```bash
npm run build
```

## Manifiesto de aplicación

La detección automática cubre proyectos comunes. Para controlar el proceso,
añade `asnilo.yaml`:

```yaml
version: 1
runtime: node
build: npm ci && npm run build
start: npm start
healthPath: /
persistentPath: /data
```

La aplicación debe escuchar en `0.0.0.0` usando la variable `PORT`. Guarda
SQLite, uploads y otros datos persistentes bajo `/data`.

## Archivos excluidos

El empaquetador respeta `.gitignore` y `.asniloignore`. Además excluye:

- `.git`, `node_modules`, entornos virtuales y cachés.
- `.env` y sus variantes, salvo ejemplos.
- Claves privadas, certificados y archivos de identidad SSH.
- Logs y directorios de build regenerables.
- Enlaces simbólicos.

Revisa siempre el resultado de `asnilo_validate_project` antes del primer
despliegue.

## Herramientas MCP

- `asnilo_account_status`
- `asnilo_detect_project`
- `asnilo_validate_project`
- `asnilo_deploy`
- `asnilo_list_apps`
- `asnilo_get_app`
- `asnilo_get_deployments`
- `asnilo_get_logs`
- `asnilo_rollback`
- `asnilo_delete_app`
- `asnilo_storage_usage`
- `asnilo_add_custom_domain`
- `asnilo_domain_status`
- `asnilo_remove_custom_domain`

Las operaciones que publican, eliminan, revierten o modifican dominios requieren
confirmación explícita.

## Seguridad y privacidad

El MCP se ejecuta localmente para leer el workspace. Solo envía los archivos
incluidos en el ZIP de despliegue, el manifiesto y los metadatos necesarios.
No registra ni muestra la API key. Consulta las políticas vigentes en
[asnilo.com](https://asnilo.com).

Para informar de una vulnerabilidad, escribe a `seguridad@asnilo.com`. No
publiques vulnerabilidades explotables en incidencias públicas.

## Publicador

Desarrollado por [Digitacode](https://digitacode.es). Contacto:
gonzalolinaresamezcua@gmail.com.

## Licencia

MIT — Copyright (c) 2026 Digitacode
