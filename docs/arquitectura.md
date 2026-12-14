# Arquitectura

Ascension Tracker separa una SPA React de una API REST Spring Boot. PostgreSQL almacena los datos de usuario y también la coordinación que debe sobrevivir a un reinicio o compartirse entre instancias.

```mermaid
flowchart LR
    UI[React / TypeScript] -->|REST + JWT| API[Spring Boot]
    UI --> LOCAL[Zustand / IndexedDB]
    API --> DB[(PostgreSQL)]
    API --> GOOGLE[Google: identidad]
    API --> FOOD[Open Food Facts / FatSecret]
    API --> AI[Gemini]
    API --> PUSH[Web Push]
```

## Límites de responsabilidad

| Capa | Responsabilidad | Dónde empezar |
| --- | --- | --- |
| Páginas y componentes | Interacción, formularios, estados de carga y error | [frontend/src/pages](../frontend/src/pages) |
| Consultas y estado | Caché remota, mutaciones y entrenamiento activo | [hooks](../frontend/src/hooks), [workout](../frontend/src/lib/workout) |
| Cliente HTTP | Autenticación en memoria, refresh compartido e idempotencia | [api](../frontend/src/api) |
| Controladores y DTOs | Contratos HTTP, validación y usuario autenticado | [controller](../backend/src/main/java/com/ascension/controller), [dto](../backend/src/main/java/com/ascension/dto) |
| Servicios y repositorios | Reglas de negocio, transacciones y consultas | [service](../backend/src/main/java/com/ascension/service), [repository](../backend/src/main/java/com/ascension/repository) |
| Migraciones | Evolución versionada del esquema | [Flyway](../backend/src/main/resources/db/migration) |

## Integridad de las escrituras

`IdempotencyFilter` admite claves en las rutas de creación/restauración compatibles y en la fusión de ejercicios. `IdempotencyService` registra la clave, la firma de la petición y la respuesta junto con la operación de negocio. Una clave reutilizada con otro contenido devuelve 409; un error revierte la transacción. El cliente conserva las intenciones inciertas durante 24 horas y el servidor retiene los recibos durante 30 días. No se aplica indiscriminadamente a cualquier POST.

Las dos rutas de IA que guardan lo que genera Gemini (`/api/nutrition/ai/log` y `/ai/food`) usan otra variante (`executeOutsideTransaction`) para no retener una conexión del pool mientras esperan hasta 25 s a Gemini: registran la clave, sueltan la conexión, llaman y guardan la respuesta. Un reintento simultáneo espera sin conexión y reproduce la respuesta; si la llamada falla, la clave se borra y se puede repetir. La escritura de negocio confirma por su cuenta, así que solo queda un hueco: si la instancia cae entre esa escritura y guardar la respuesta, pasados 60 s un reintento con la misma clave la repetiría.

Las restauraciones MERGE deduplican antes de comprobar las cuotas finales, dentro de la misma transacción. La fusión de ejercicios actualiza el historial completo y las plantillas antes de eliminar un ejercicio personalizado. Un fallo intermedio revierte el conjunto.

Las comidas tienen una identidad estable (`mealKey`). Cada registro conserva además nombre e icono históricos. La migración protege los cambios posteriores, pero no puede reconstruir información que se perdió antes de introducir esa identidad.

## Sesión y datos locales

Google acredita la identidad; el backend emite JWT de acceso y refresh tokens rotatorios. El token de acceso vive en memoria, y el refresh viaja en una cookie HttpOnly. Consulta [SECURITY.md](../SECURITY.md) para las garantías y límites exactos.

El entrenamiento activo usa claves IndexedDB por cuenta. Al cambiar de usuario se reinicia el estado visible antes de hidratar la cuenta de destino. Las respuestas tardías y los reintentos HTTP comprueban la identidad vigente. Si un entrenamiento legacy no tiene propietario identificable, se ofrece como copia recuperable en vez de asignarlo automáticamente.

El service worker permite instalar la aplicación y abrirla sin conexión. Precachea el shell (`app.html`), el JS y el CSS que enlaza y las pantallas del atleta con los trozos que importan. Quedan fuera las pantallas del entrenador, el escáner de códigos y el alta de una cuenta nueva, que necesitan red. Las navegaciones van siempre a la red primero. Si la red falla o tarda más de 3 s, se sirve el shell precacheado, que se renueva entero con cada versión junto a sus trozos. Nunca se guarda una copia del HTML en tiempo de ejecución, porque podría apuntar a trozos de un despliegue anterior. La persistencia tolera errores y avisa cuando no puede guardar.

`/` y `/entrenadores` se entregan con el HTML de la portada ya escrito (`index.html` y `entrenadores.html`, de `frontend/scripts/prerender-landing.mjs`), así que buscadores y vistas previas los leen sin JavaScript. Las demás direcciones reciben el shell vacío (`app.html`): lo hacen Vercel (`frontend/vercel.json`), nginx (`frontend/nginx.conf`) y `vite preview`. Las fuentes (Inter, de 400 a 700, y Anton) están alojadas en la propia app. El script de Google solo se carga en las pantallas con su botón: el acceso y la confirmación de identidad. No hay sincronización general de conflictos entre ediciones offline de varios dispositivos.

## Concurrencia y servicios externos

- **Cuotas HTTP:** token bucket atómico en PostgreSQL por defecto. El almacenamiento en memoria es una opción explícita; una configuración desconocida impide arrancar.
- **IA:** reservas y límites compartidos; un reembolso corresponde al día original y solo se aplica una vez. El circuito de fallos también se persiste.
- **Push:** el scheduler reclama temporizadores con `FOR UPDATE SKIP LOCKED`; un pool acotado entrega las notificaciones. La reclamación caduca, el resultado se confirma después del envío y los fallos transitorios se reintentan dentro de una ventana limitada. El tag estable permite reemplazar duplicados; no existe garantía de entrega exactamente una vez ni de visualización en el dispositivo.
- **HTTP externo:** timeouts y reintentos configurables. La descarga de certificados de Google tiene una prueba contra un servidor lento para comprobar el timeout efectivo. Ninguna llamada externa espera con una conexión de la base tomada (la IA, ver arriba). Plazos totales: búsqueda de alimentos 4 s, código de barras 6 s (los dos en el pool `food-api-`, fuera del hilo de la petición) y Gemini 25 s. Web Push usa un solo cliente HTTP con conexión 5 s, espera del pool 5 s y lectura 10 s (`PooledPushService`). El sondeo de la app de Android sale por FCM en el ejecutor de avisos, no en la petición.
- **Trazas:** `RequestTraceFilter` da a cada petición un id (el `X-Request-Id` del router de Heroku, o uno nuevo). Va en cada línea de log (`[trace_id]`), en la cabecera `X-Request-Id` y en el `trace_id` de los errores. Las peticiones de más de 500 ms (`app.trace.slow-request-ms`) dejan una línea `slow_request method=… route=… status=… duration_ms=…` con la plantilla de la ruta, nunca la ruta real.

### Con varias instancias

Hoy corre una sola instancia. Con dos o más (otro dyno de Heroku, un despliegue sin cortes) esto dejaría de funcionar como se espera:

| Pieza | Qué pasaría | Arreglo cuando haga falta |
| --- | --- | --- |
| Limitadores por correo en memoria (`EmailKeyedLimiter`, `service/auth/EmailKeyedLimiter.java`): fallos de login (10 cada 15 min), confirmación de identidad, reenvío de verificación y aviso de cuenta existente o restablecimiento | Cada instancia cuenta por su lado: con N instancias el límite real es N veces mayor | Llevarlos a PostgreSQL como el limitador general (`PostgresRateLimiterService`) |
| Consultas del estado de avisos de Android (`NativePushProbeService.probes`, un mapa en memoria) | La web pide la consulta a una instancia, el móvil contesta a otra y la web pregunta a una tercera: la respuesta no aparece y la pantalla se queda como estaba. Es un fallo funcional, no solo de rendimiento | Guardar la consulta en una tabla con caducidad de 2 minutos |
| Reintento de borrados en R2 (`ProgressPhotoService.retryPendingDeletions`, cada 15 min) | Sin bloqueo distribuido: dos instancias leen la misma cola y borran las mismas claves. El borrado en R2 es idempotente, así que solo duplica trabajo y llamadas | `FOR UPDATE SKIP LOCKED` al leer la cola, como los temporizadores |
| Repetición automática de semanas (`WeekAutoRepeat.repeatDueWeeks`, viernes a domingo a las 6:00) | Las dos instancias recorren todos los vínculos. El candado por vínculo (`ProgramSchedule.lock`) y la comprobación de semana ya empezada impiden duplicar la semana, pero la segunda instancia hace todo el trabajo otra vez y deja un aviso por cada vínculo | Un candado de tarea (advisory lock de PostgreSQL o ShedLock) para que solo corra una |
| Resto de tareas programadas | Seguras: los avisos de revisión reclaman con `ON CONFLICT`, los temporizadores con `SKIP LOCKED` y las limpiezas son `DELETE` idempotentes | — |

También son por instancia, sin romper nada: las cachés locales (búsqueda de alimentos, modelos de Gemini), los pools de llamadas externas (`ExternalApiExecution`) y el pool de conexiones (8 por instancia: con N instancias son 8 × N contra el límite del plan de PostgreSQL). La cuota de IA y el limitador general ya están en PostgreSQL y valen para cualquier número de instancias.

No se introduce trabajo JPA en paralelo dentro de una transacción. La concurrencia se concentra en llamadas externas y en los puntos donde las pruebas demuestran que es segura.

## Rendimiento y pruebas

Las consultas paginadas se comprueban contando SQL para detectar N+1. Los resúmenes semanales materializan como máximo 520 semanas, conservando el historial exportable. El índice de récords evita recorrer todo el historial por cada ejercicio, y el reloj del entrenamiento no fuerza renderizados del layout completo.

[limites-de-calidad.md](limites-de-calidad.md) fija los presupuestos de JS, CSS y precache, además de límites de tamaño de componentes y cobertura. Las mediciones locales de operaciones, consultas o renders no se presentan como Core Web Vitals de producción.

**Medición con usuarios reales.** Una muestra de las visitas (la mitad, `VITE_VITALS_SAMPLE_RATE`) mide LCP, INP y CLS con `web-vitals` y los manda con `sendBeacon` a `POST /api/vitals` ([vitals.ts](../frontend/src/lib/vitals/vitals.ts), [WebVitalsController](../backend/src/main/java/com/ascension/controller/WebVitalsController.java)). Cada métrica deja una línea de log `web_vital name=LCP route=/login value=2900 rating=… nav=… device=mobile`, que se agrupa por ruta y métrica en el buscador de logs (percentiles por día). No hay tabla ni nada que identifique a la persona: la ruta va como plantilla (`/entrenador/atletas/:id`, y el servidor vuelve a quitar cualquier id), el beacon no lleva sesión (la cookie de refresco vive en `/api/auth`) y no se registra la IP. La ruta tiene su propio límite por IP (`app.rate-limit.vitals-limit`, 12 por minuto).
- **CSP:** no cambia. El beacon va al mismo origen (`connect-src 'self'`, Vercel lo reescribe a Heroku) y la librería viaja dentro del JS propio (`script-src 'self'`).
- **Consentimiento:** no hace falta. Es medición de rendimiento anónima, de primera parte y agregada: no guarda ni lee nada en el dispositivo, no usa identificadores y no permite seguir a nadie. Si algún día se añade algo que identifique (cuenta, id de sesión, IP en el log), pasaría a necesitarlo.

**Móvil lento en la CI.** [mobile-slow.spec.ts](../frontend/tests/mobile-slow.spec.ts) abre `/` y `/login` del build de producción con CPU ×4 y 1,6 Mbps con 150 ms, y falla si el LCP o el JS (en gzip) superan su presupuesto. Corre en su propio runner del job de E2E.

Pruebas representativas: [idempotencia](../backend/src/test/java/com/ascension/service/IdempotencyIntegrationTest.java), [fusión transaccional](../backend/src/test/java/com/ascension/service/ExerciseMergeIntegrationTest.java), [aislamiento de cuentas](../frontend/src/test/workoutAccountIsolation.test.ts) y [logout entre pestañas](../frontend/tests/durable-logout.spec.ts).
