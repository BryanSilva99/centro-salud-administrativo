# Despliegue en Dokploy (VPS) — despliegue vigente

Actualización: 6 de diciembre de 2026. URL pública: https://centro-salud.ryodev.me

Alternativa evaluada y respaldo: [Render Free](DESPLIEGUE_NUBE.md). Decisión y trade-offs: DA-10 y DA-11 del [ADD final](07_ADD_FINAL.md).

## Arquitectura

```
Navegador ──HTTPS──> Cloudflare ──> Traefik (Dokploy, Let's Encrypt)
                                       │  solo el host centro-salud.ryodev.me
                                       ▼
                                   frontend (nginx + React)
                                       │  /api/* · red interna Docker
                                       ▼
                                   backend (Spring Boot)  ── OTLP ──> SigNoz Cloud
                                       │  JDBC · rol centro_salud
                                       ▼
                                   postgres (volumen persistente)
```

- Un proyecto de Dokploy con **un** servicio de tipo *Compose*, definido en [`compose.dokploy.yaml`](../compose.dokploy.yaml).
- No es una arquitectura de microservicios: es el mismo monolito modular, empaquetado en tres contenedores más un `bootstrap` que se ejecuta una vez.
- Solo `frontend` tiene dominio. `backend` y `postgres` no publican puertos.
- El VPS solo recibe tráfico por Cloudflare: los dominios generados por Dokploy (`*.sslip.io`, que apuntan a la IP directa) no funcionan en este servidor.

## Configuración en el panel

1. **Proyecto:** `centro-salud` → *Create Service* → **Compose**.
2. **General:** proveedor Git/GitHub, repositorio `BryanSilva99/centro-salud-administrativo`, rama `main`, *Compose Path* `./compose.dokploy.yaml` (sin punto final). Guardar.
3. **Environment** (valores reales, nunca en el repositorio ni en chats):

   | Variable | Uso |
   |---|---|
   | `POSTGRES_PASSWORD` | Superusuario `centro_admin`; solo se usa al crear el volumen. |
   | `DB_PASSWORD` | Rol `centro_salud` de la aplicación. |
   | `ADMIN_IDENTIFIER`, `ADMIN_PASSWORD` | ADM inicial creado por `bootstrap` (12 caracteres o más). |
   | `SESSION_COOKIE_SECURE` | `true` (el sitio se sirve con HTTPS). |
   | `OTEL_EXPORTER_OTLP_ENDPOINT`, `SIGNOZ_INGESTION_KEY` | Telemetría hacia SigNoz (opcionales). |

   El Compose se niega a desplegar si falta una contraseña.
4. **Domains:** host `centro-salud.ryodev.me`, path `/`, servicio `frontend`, puerto `80`, HTTPS con `letsencrypt`. El subdominio lo crea en Cloudflare el administrador de `ryodev.me`.
5. **Deploy.** La primera compilación tarda varios minutos. `bootstrap` termina con «Cuenta ADM inicial creada» (o «ya existe y se verificó») y queda detenido.

## Lecciones del primer despliegue

| Síntoma | Causa | Solución |
|---|---|---|
| `Compose file not found` | Archivo aún no subido a `main`, ruta por defecto `docker-compose.yml` o punto final en la ruta. | Subir el archivo y escribir `./compose.dokploy.yaml` exacto. |
| `404 page not found` | Traefik no tenía el host configurado. | Añadir el dominio y redesplegar. |
| `sslip.io` no carga | El VPS no acepta conexiones directas, solo vía Cloudflare. | Subdominio de `ryodev.me`. |
| Backend *unhealthy* tras cambiar `DB_PASSWORD` | PostgreSQL solo lee las contraseñas al crear el volumen. | Borrar el servicio marcando *Delete volumes* y recrearlo (o `ALTER ROLE` desde la terminal del contenedor). |
| Cookie sin `Secure` | `SESSION_COOKIE_SECURE=false`. | Poner `true` y redesplegar. |

## Verificación pública

| Comprobación | Esperado |
|---|---|
| `GET /health` | `200 ok` |
| `http://` | Redirección 301 a HTTPS |
| `GET /api/auth/me` sin sesión | `401` |
| Puertos 5432 y 8080 desde Internet | Cerrados |
| Cookie `SESSION` | `HttpOnly; Secure; SameSite=Strict` |
| Latencia de una solicitud ligera | ≈0,3 s, sin arranque en frío |

## Límites conocidos

- Capacidad compartida con otros proyectos del VPS: límites de memoria por contenedor (512 MB + 768 MB + 128 MB + 128 MB).
- Copias de la BD no configuradas (EC-04): requieren un destino S3 en *Volume Backups* y una prueba de restauración.
- Redespliegue manual; sin zero-downtime.
