<div align="center">

<img src="docs/screenshots/hero.jpg" alt="Ascension: entrenamiento, nutrición y seguimiento de atletas desde el móvil" width="100%">

# Ascension Tracker

**Entrenamiento, nutrición y progreso personal, con un espacio propio para entrenadores y atletas.**

Aplicación full-stack con Java y React: desde el registro de una serie en el gimnasio hasta el seguimiento semanal de un atleta.

[![Abrir la app](https://img.shields.io/badge/Abrir_la_app-ascension.raclos.es-8bc7d8?style=for-the-badge&logo=googlechrome&logoColor=white&labelColor=101827)](https://ascension.raclos.es)

**Demo sin registro:** [ascension.raclos.es/demo](https://ascension.raclos.es/demo) (atleta) y [/demo/entrenador](https://ascension.raclos.es/demo/entrenador) (panel de entrenador), con datos ficticios.

[![CI](https://img.shields.io/github/actions/workflow/status/RaclosDev/ascension-tracker/ci.yml?branch=main&style=for-the-badge&label=CI&logo=githubactions&logoColor=white)](https://github.com/RaclosDev/ascension-tracker/actions/workflows/ci.yml)

![Java](https://img.shields.io/badge/Java_21-ED8B00?style=flat-square&logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot_4.1-6DB33F?style=flat-square&logo=springboot&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini_AI-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)
![License](https://img.shields.io/badge/licencia-MIT-lightgrey?style=flat-square)

[Qué hace](#qué-hace) · [Decisiones técnicas](#decisiones-técnicas) · [Arquitectura](docs/arquitectura.md) · [Modo entrenador](docs/modo-entrenador.md) · [Desarrollo y pruebas](docs/desarrollo.md)

</div>

## La app

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/dashboard.png" alt="Inicio con el peso de hoy y los de la semana, la meta, lo perdido, la racha y las comidas y el entreno del día" width="240"><br><sub><b>Tu día</b> · peso, meta y racha</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/workout.png" alt="Entreno de empuje en curso con el cronómetro, las series completadas y la miniatura de cada ejercicio" width="240"><br><sub><b>Entreno en curso</b> · series, cargas y descansos</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/nutrition.png" alt="Diario de nutrición con las calorías del día, los macronutrientes, su reparto y las comidas" width="240"><br><sub><b>Nutrición</b> · calorías y macros del día</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/training.png" alt="Resumen de entreno con los entrenos, el volumen y el tiempo de la semana, la recuperación por músculo y el mapa de músculos trabajados" width="240"><br><sub><b>Entreno</b> · semana, recuperación y músculos</sub></td>
    <td align="center"><img src="docs/screenshots/tracking.png" alt="Seguimiento con el peso medio de la semana, la gráfica de peso, pasos y calorías y los registros de cada día" width="240"><br><sub><b>Seguimiento</b> · peso medio, pasos y calorías</sub></td>
    <td align="center"><img src="docs/screenshots/coach.png" alt="Inicio del entrenador con la revisión de la semana y las semanas por entregar de cada atleta, con su foto" width="240"><br><sub><b>Entrenador</b> · qué vence esta semana</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/coach-clients.png" alt="Lista de atletas con foto, último registro, estado de la semana siguiente y seguimientos por responder" width="240"><br><sub><b>Atletas</b> · prioridad y seguimientos</sub></td>
    <td align="center"><img src="docs/screenshots/coach-review.png" alt="Ficha de una atleta con su seguimiento semanal por responder: energía, sueño, cumplimiento, peso medio y respuestas" width="240"><br><sub><b>Seguimiento semanal</b> · valoraciones y respuestas</sub></td>
    <td align="center"><img src="docs/screenshots/coach-nutrition.png" alt="Pauta de nutrición de una atleta con las calorías, los macros y las comidas pautadas del día de entreno" width="240"><br><sub><b>Pauta de nutrición</b> · kcal, macros y comidas</sub></td>
  </tr>
</table>

<sub>Capturas de la [demo pública](https://ascension.raclos.es/demo) en modo oscuro, de diciembre de 2026: la app real con sus datos ficticios y fotos de stock de randomuser.me. [Más pantallas y cómo reproducirlas](docs/screenshots/README.md).</sub>

## Qué hace

- **Entrenar:** crear rutinas, registrar series y variantes, consultar historial y récords, y controlar los descansos con avisos push. El entreno en curso se conserva localmente entre recargas.
- **Registrar comidas:** buscar alimentos, escanear códigos de barras, fotografiar la etiqueta nutricional, guardar recetas y seguir calorías y macros. Gemini estima una comida a partir de una foto del plato o de una descripción escrita o dictada y propone recetas; las estimaciones se pueden revisar antes de guardarlas.
- **Ver el progreso:** peso, pasos y resúmenes semanales, junto con fotos privadas y mapa de recuperación muscular. Importación de sesiones desde Hevy y exportación/restauración de datos.
- **Trabajar como entrenador:** inicio con tareas pendientes, cartera de atletas, agenda semanal y ajustes profesionales. Cada atleta tiene una ficha con resumen, registro, planificación y seguimientos semanales, y sus entrenos se pueden comparar entre sí. Bibliotecas de programas y pautas nutricionales con versiones, adaptación individual, borradores y permisos de cada atleta.
- **Preparar powerlifting:** perfiles y marcas de sentadilla, banca y peso muerto; competiciones con bloques y nueve intentos; seguimiento de cargas, volumen y RPE desde las sesiones. Las estimaciones de fuerza y los totales de competición se muestran por separado. [Funcionamiento y límites](docs/powerlifting.md).
- **Empezar como atleta:** invitación del entrenador, configuración inicial guiada y permisos para decidir qué datos compartir y qué puede pautar el entrenador.
- **Acceder a la cuenta:** Google, email y contraseña, o llaves de acceso (*passkeys*), con recuperación de contraseña por correo.

## Decisiones técnicas

El proyecto reúne interfaz, reglas de negocio, persistencia e infraestructura. Estos son algunos de los problemas que resuelve el código:

| Decisión | Aplicación |
| --- | --- |
| **Reintentos sin duplicados** | [`IdempotencyFilter`](backend/src/main/java/com/ascension/filter/IdempotencyFilter.java) conserva la clave, la firma de la petición y la respuesta para las escrituras protegidas. Una petición repetida recupera la respuesta anterior. |
| **Concurrencia en PostgreSQL** | Límites de uso con *token bucket* atómico compartido entre instancias, y temporizadores push reclamados con `FOR UPDATE SKIP LOCKED`. |
| **Tres formas de acceso, una sesión** | Google OAuth, email/contraseña y WebAuthn convergen en JWT de acceso en memoria y refresh token rotatorio en cookie `HttpOnly`. La [política de seguridad](SECURITY.md) recoge el alcance y cómo reportar problemas. |
| **Persistencia durante el entreno** | IndexedDB conserva el entreno activo y aísla el almacenamiento por cuenta. Los datos locales permiten recuperar esa sesión aunque se recargue la página; la sincronización con la API requiere conexión. |
| **Permisos por atleta** | El atleta controla por separado el acceso a cuerpo, entrenamiento y nutrición, además de la capacidad de pautar. El backend aplica esos permisos y registra el acceso del entrenador. |
| **Rendimiento medido** | Tests que cuentan las consultas SQL para detectar N+1, y presupuestos de tamaño de JS, CSS y precache comprobados en CI. |

```mermaid
flowchart LR
    UI[React 19 PWA] -->|REST + JWT| API[Spring Boot 4.1]
    UI --> LOCAL[(IndexedDB)]
    API --> DB[(PostgreSQL + Flyway)]
    API --> AI[Gemini]
    API --> FOOD[Open Food Facts / FatSecret]
    API --> PUSH[Web Push]
    API --> AUTH[Google OAuth / WebAuthn / correo]
```

## Cómo se verifica

- **Backend:** JUnit y Testcontainers sobre PostgreSQL para reglas de negocio, permisos, transacciones e integración.
- **Frontend:** Vitest y Testing Library para componentes y estado; Playwright con API simulada para recorridos de usuario, espacio de entrenador, aislamiento entre cuentas y cierre de sesión entre pestañas.
- **CI en GitHub Actions:** tipos, cobertura, formato, pruebas y build de las partes afectadas; presupuestos de JS/CSS/precache y comprobación de la CSP generada.
- **Análisis automatizado:** CodeQL, Trivy para imágenes de contenedor y actualizaciones de dependencias con Dependabot.

Las capturas validan el renderizado del frontend con fixtures; no sustituyen las pruebas de integración ni verifican servicios externos.

## Stack

| Área | Tecnología |
| --- | --- |
| Interfaz | React 19, TypeScript, Vite, Tailwind CSS, PWA (Workbox) |
| Estado | TanStack Query, Zustand, IndexedDB |
| API y acceso | Java 21, Spring Boot 4.1, Spring Security, JWT, WebAuthn, MapStruct |
| Persistencia | PostgreSQL 16, Spring Data JPA, Flyway |
| Integraciones | Gemini, Open Food Facts, FatSecret, Web Push, almacenamiento S3 |
| Pruebas | JUnit, Testcontainers, Vitest, Testing Library, Playwright |
| Automatización | GitHub Actions, CodeQL, Trivy, Docker Compose |

## Ejecutarla en local

```bash
cp .env.example .env
# Configura los secretos locales y las integraciones que vayas a utilizar.
docker compose up --build
```

Abre [localhost:3000](http://localhost:3000). La [guía de desarrollo](docs/desarrollo.md) explica la configuración base, la recarga en caliente y las verificaciones. Las integraciones de IA, alimentos, fotos, correo y notificaciones dependen de sus credenciales; no son necesarias para [reproducir las capturas](docs/screenshots/README.md).

## Autor

**Carlos Sanz Tomero**: desarrollador full-stack Java y React.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-carlos--sanz--tomero-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/carlos-sanz-tomero/)
[![Portfolio](https://img.shields.io/badge/Portfolio-portfolio.raclos.es-181717?style=for-the-badge&logo=googlechrome&logoColor=white)](https://portfolio.raclos.es)

Código publicado bajo [licencia MIT](LICENSE).
