---
name: deploy
description: Valida y publica el proyecto actual en ASNILO
---

Publica el proyecto actual en ASNILO siguiendo la skill `deploy-to-asnilo`.

1. Detecta el runtime y presenta el manifiesto propuesto.
2. Valida el paquete y muestra número de archivos y tamaño.
3. Pregunta el nombre y slug solo si no pueden inferirse con seguridad.
4. Solicita confirmación explícita.
5. Despliega y espera el resultado.
6. Si falla, muestra los logs relevantes y propone una corrección.

No incluyas secretos ni despliegues sin confirmación.
