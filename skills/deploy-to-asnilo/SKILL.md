---
name: deploy-to-asnilo
description: Detecta, valida y publica aplicaciones PHP, Node.js y Python en ASNILO desde Cursor. Úsala cuando el usuario pida desplegar, alojar, publicar o actualizar un proyecto en asnilo.com, consultar logs, hacer rollback o conectar un dominio propio.
---

# Publicar en ASNILO

## Flujo

1. Identifica la ruta raíz del proyecto.
2. Ejecuta `asnilo_detect_project`.
3. Revisa runtime, manifiesto y advertencias.
4. Si falta un comando correcto, crea o corrige `asnilo.yaml` con permiso del
   usuario.
5. Ejecuta `asnilo_validate_project`.
6. Informa del runtime, número de archivos, tamaño y archivos excluidos.
7. Obtén confirmación explícita antes de publicar.
8. Ejecuta `asnilo_deploy` con `confirm: true`.
9. Si falla, consulta `asnilo_get_logs`, corrige el proyecto y vuelve a validar.
10. Comunica el estado y la URL devuelta por ASNILO.

No despliegues si el usuario solo solicita análisis, explicación o estimación.

## Manifiesto

ASNILO detecta proyectos comunes. Para personalizar el build, crea
`asnilo.yaml` en la raíz:

```yaml
version: 1
runtime: node
build: npm ci && npm run build
start: npm start
healthPath: /
persistentPath: /data
```

`runtime` solo puede ser `node`, `php` o `python`. La aplicación debe escuchar
en `0.0.0.0` y usar la variable de entorno `PORT`.

Los datos persistentes y SQLite deben guardarse bajo `/data`. No guardes datos
persistentes dentro de la imagen o del directorio de código.

## Archivos y secretos

El empaquetador respeta `.gitignore` y `.asniloignore`. Excluye automáticamente
repositorios Git, dependencias locales, entornos virtuales, logs, `.env`, claves
privadas y certificados.

Antes de publicar:

- No incluyas credenciales en código o archivos versionados.
- Usa variables de entorno desde el panel ASNILO.
- No modifiques `.gitignore` para incluir secretos.
- Revisa rutas de base de datos y uploads.

## Operaciones sensibles

Solicita confirmación explícita inmediatamente antes de:

- Publicar o actualizar una aplicación.
- Hacer rollback.
- Eliminar una aplicación.
- Registrar o conectar un dominio.
- Eliminar la configuración de un dominio.

No inventes identificadores. Obtenlos con las herramientas de listado o estado.

## Diagnóstico

- Autenticación o plan: `asnilo_account_status`.
- Espacio: `asnilo_storage_usage`.
- Aplicaciones: `asnilo_list_apps`.
- Historial: `asnilo_get_deployments`.
- Error de build/runtime: `asnilo_get_logs`.
- Dominio o TLS: `asnilo_domain_status`.
