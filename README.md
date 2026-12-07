# Plataforma de Captura, Validación y Georreferenciación de Unidades Médicas (CLUES)

Aplicación Web Progresiva (PWA) **Offline-First** diseñada para dispositivos móviles y escritorio, conectada a **PostgreSQL** mediante pool de conexiones y **Drizzle ORM**, para localizar unidades médicas mediante su clave **CLUES**, validar su ubicación geográfica con **GPS y mapa comparativo**, capturar la **fotografía de fachada en WebP**, y monitorear el avance nacional desde `/usuario`.

Al cargar la aplicación se reproduce el video de presentación sin sonido, con el mismo video desenfocado como fondo; puede omitirse y, si no está disponible, la aplicación se muestra igualmente. El video se incluye en la caché de la PWA.

El logo oficial de IMSS Bienestar se almacena en `src/assets/imb_b.svg` para funcionar sin conexión; se muestra en blanco sobre una tarjeta verde translúcida en la presentación y en blanco en el encabezado.

En el encabezado, el planeta giratorio junto a **Instrucciones** abre una guía de llenado con once capturas reales de ejemplo, desde los datos del capturista hasta la fotografía de fachada. Incluye navegación por pasos, selector de sección e imágenes ampliables, sin modificar el avance del formulario. El planeta y las capturas usan recursos locales incluidos en la PWA.

La identificación institucional solicita seis datos: CLUES, clave de institución, clave INEGI del estado, nombre de unidad, tipología y estatus de operación. «Nombre tipo establecimiento» ya no se pregunta ni requiere confirmación para finalizar; sus valores anteriores se conservan por compatibilidad con los borradores y el backend.

En cada entidad, al activar el buscador aparece una lista desplazable de unidades. El catálogo local permite buscar por CLUES, nombre de unidad o municipio. Cada resultado muestra la CLUES y el nombre; al seleccionarlo se abre el formulario, salvo que la unidad o la entidad estén bloqueadas.

Para acceder a entidades o capturas se solicita nombre completo y correo del capturista. Son datos declarados, no autenticados: no prueban la identidad ni la titularidad del correo. Se recuerdan en IndexedDB de ese dispositivo y pueden cambiarse desde entidades o la cola. Cada borrador y captura conserva su propio capturista, incluso si se cambia el perfil; los borradores de otra persona no se pueden editar con el perfil actual. Las capturas anteriores sin autor requieren confirmación explícita para asignarlas antes de sincronizar.

Con el servidor Express y PostgreSQL disponibles, el perfil declarado se registra en `usuarios` y cada respuesta se vincula mediante `usuario_id`; el nombre y correo de la captura también quedan en `datos_identificacion_json`. Sin conexión, el perfil y las capturas quedan en el dispositivo para su envío posterior.

El frontend se publica como sitio estático en **GitHub Pages** mediante GitHub Actions. El servidor Express/PostgreSQL debe alojarse por separado; las funciones que consumen `/api` (administración, sincronización y catálogo remoto) requieren que ese backend esté disponible y accesible desde el dominio de Pages.

Al verificar la CLUES, la clave original sigue identificando la unidad; la clave confirmada o corregida se guarda por separado como `cluesVerificada`. Los borradores y la cola conservan ambas; al sincronizar, la respuesta JSON almacena también `cluesOriginal`.

La dirección completa (`fullAddress`) se forma automáticamente, separando por comas el número exterior, la vialidad, el asentamiento, la clave y el nombre del municipio, y la clave y el nombre de la entidad. Antes de finalizar debe confirmarse; si cambia algún componente, se solicita confirmarla de nuevo. La dirección se conserva junto con sus componentes y se envía también en el campo existente `sumaConjuntos`.

---

## Arquitectura y Estructura de Carpetas

- `server.ts` — Servidor Express (API REST, compresión HTTP, cabeceras de seguridad, limitación de tasa, OpenTelemetry-style spans, subida y validación de fotografías WebP en disco, sesiones administrativas y middleware Vite).
- `src/db/`
  - `schema.ts` — Esquema relacional normalizado en PostgreSQL con 14 tablas (`entidades_federativas`, `estados_formulario`, `unidades_medicas` con `CLUES UNIQUE`, `identificacion_unidades`, `direcciones_unidades`, `coordenadas_originales`, `historial_coordenadas`, `horarios_unidades`, `respuestas_formulario`, `fotografias_unidades`, `usuarios`, `administradores`, `historial_sincronizacion`, `auditoria_modificaciones`).
  - `index.ts` — Pool de conexiones `pg.Pool` (método por objeto usando `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
  - `queries.ts` — Consultas parametrizadas sin N+1, paginación del lado del servidor y transacciones idempotentes.
- `src/components/UnitLocationMap.tsx` — Mapa **MapLibre GL** con estilo OpenFreeMap Positron, centrado en la ubicación registrada de la CLUES antes de activar el GPS. Compara ambos puntos, precisión y distancia; informa errores de carga sin sustituir el mapa por un respaldo vectorial. El marcador circular de la unidad usa `nivel_atencion`: primer nivel `#1E5B4F`, segundo `#9B2247`, tercero `#611232` y no aplica `#98989A`; el GPS conserva su verde luminoso.
- `src/data/coordenadas_clues.json` — Coordenadas `latitud`/`longitud` por CLUES, generadas a partir del dataset operativo, para que la unidad aparezca en el mapa aun sin backend.
- `src/lib/`
  - `offlineDb.ts` — Almacenamiento IndexedDB (`entidades_cache`, `unidades_cache`, `form_drafts`, `sync_queue`).
  - `syncManager.ts` — Sincronización automática e idempotente por `clientSubmissionId` al recuperar conectividad.
  - `imageCompression.ts` — Validación, redimensionado y conversión a WebP en cliente.
  - `rum.ts` — Monitoreo de experiencia real del usuario (LCP, TTFB y tipo de red).
- `src/pages/` — Carga diferida (*code splitting*): `HomePage`, `EntitiesPage`, `CluesSearchPage`, `ProgressiveFormPage`, `SyncQueuePage` y `AdminDashboardPage` (`/usuario`).

---

## Acceso Administrativo (`/usuario`)

1. Navega a `/usuario`.
2. Si `ADMIN_PASSCODE` no está definida en secretos del servidor y aún no existe un administrador en PostgreSQL, se mostrará el formulario único de configuración inicial para establecer la contraseña (almacenada con hash `scrypt`).
3. Una vez configurada, inicia sesión y podrás cambiarla en **Seguridad y monitoreo**, cargar el catálogo oficial CLUES (CSV o Excel `.xlsx` con las 22 columnas oficiales), exportar la base cruda en CSV/Excel, visualizar el mapa nacional y habilitar o deshabilitar entidades.

---

## Despliegue y Producción

### Variables de Entorno (Backend)
Consulta `.env.example`. Nunca expongas credenciales de PostgreSQL o contraseñas en variables `VITE_*` ni en el código cliente.

### Despliegue automático en GitHub Pages
El workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) se ejecuta al hacer push a `main` (o manualmente desde **Actions**). Instala dependencias, compila con la ruta base del repositorio, genera `404.html` para las rutas del SPA y publica el artefacto en GitHub Pages.

En **Settings → Pages → Build and deployment → Source** selecciona **GitHub Actions**. La aplicación quedará disponible en:

```text
https://<usuario-u-organizacion>.github.io/formulario-clues/
```

### Compilación manual del Frontend (compatible con GitHub Pages)
```bash
# Para raíz del dominio:
npm run build

# Para subruta en GitHub Pages (ejemplo /formulario-clues/):
VITE_BASE_PATH=/formulario-clues/ npm run build
```

### Servidor Backend en Producción
```bash
NODE_ENV=production npm start
```

### Respaldo de Base de Datos PostgreSQL
```bash
pg_dump -h "$SQL_HOST" -U "$SQL_ADMIN_USER" -d "$SQL_DB_NAME" -F c -f respaldo_clues_$(date +%Y%m%d).dump
```

---

## Pruebas de Carga y Rendimiento Móvil (10,000 Usuarios)

- **Auditoría Lighthouse (móvil / 3G lento):** verificar rendimiento de carga inicial, manifest PWA instalable, Service Worker activo y contraste AA.
- **Pruebas de concurrencia con k6 (ejemplo progresivo):**
  - Escenario 1: `50 VUs` durante 2 min sobre `GET /api/entidades` y `GET /api/entidades/09/unidades?q=...` (validando respuesta en caché y paginación).
  - Escenario 2: `150 VUs` concurrentes simulando envíos idempotentes `POST /api/unidades/:clues/submit` verificando cero duplicados y bloqueo transaccional de CLUES.
