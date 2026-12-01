# Ficha de Google Play: Ascension

Todo lo que pide Play Console para publicar la app, listo para copiar. La app y la web están solo en
español, así que la ficha va solo en español (España, `es-ES`), que es el idioma predeterminado.

## Detalles de la app

| Campo | Valor |
| --- | --- |
| Nombre (≤ 30) | `Ascension: entreno y nutrición` (30) |
| Paquete | `es.raclos.ascension.twa` |
| Categoría | Aplicación · **Salud y bienestar** |
| Etiquetas | Fitness, Nutrición, Seguimiento de la salud, Entrenamiento personal |
| Email de contacto | el mismo que muestra la web en la política de privacidad |
| Sitio web | `https://ascension.raclos.es` |
| Política de privacidad | `https://ascension.raclos.es/privacidad` |
| Eliminación de la cuenta | `https://ascension.raclos.es/privacidad` (sección «Tus derechos»: Ajustes → Datos y cuenta → borrar la cuenta) |
| Precio | Gratis, sin compras en la app ni anuncios |

### Descripción breve (≤ 80)

```
Registra series, comidas y peso, y sigue el plan de tu entrenador en el móvil.
```

(78 caracteres)

### Descripción completa (≤ 4000)

```
Ascension reúne en una app tu entrenamiento, tu alimentación y tu progreso. Y, si trabajas con un entrenador, también todo lo que te pauta.

ENTRENA
• Crea rutinas y registra cada serie con su peso, repeticiones y variante.
• El descanso entre series sigue contando con la pantalla apagada y te avisa al terminar.
• Consulta tu historial, tus récords y el 1RM estimado de sentadilla, banca y peso muerto.
• Mira qué músculos has trabajado esta semana y cómo se recuperan.
• Importa tus entrenos desde Hevy.

COME CON CABEZA
• Busca alimentos, escanea códigos de barras o fotografía la etiqueta nutricional.
• Calorías y macros del día, por comidas, con tus objetivos.
• Describe o fotografía un plato y la IA estima sus calorías; tú revisas el resultado antes de guardarlo.
• Guarda tus recetas y tus alimentos habituales.

MIDE TU PROGRESO
• Peso, pasos y calorías semana a semana, con la tendencia hacia tu meta.
• Fotos de progreso privadas.
• Exporta tus datos cuando quieras.

CON TU ENTRENADOR
• Recibe tus programas de entreno y tus pautas de nutrición.
• Envía tu seguimiento semanal y lee sus respuestas.
• Tú decides qué compartes: cuerpo, entrenamiento o nutrición, por separado.

PARA ENTRENADORES
• Tus atletas, sus semanas por entregar y sus seguimientos pendientes en un solo inicio.
• Bibliotecas de programas y pautas con versiones, adaptadas a cada atleta.
• Preparación de powerlifting: marcas, competiciones e intentos.

PRIVACIDAD
Tus datos de salud solo se usan con tu consentimiento explícito y nunca se venden ni se usan para publicidad. Puedes descargarlos o borrar tu cuenta desde los ajustes.

Entra con tu cuenta de Google o con una llave de acceso.

Ascension no es un producto sanitario ni sustituye el consejo de un profesional de la salud.
```

## Gráficos

| Recurso | Archivo | Requisito |
| --- | --- | --- |
| Icono | `icon-512.png` | 512 × 512 PNG |
| Gráfico destacado | `feature-graphic.png` | 1024 × 500 PNG |
| Capturas de teléfono (8) | `screenshots/01…08-*.png` | 1080 × 1920 (9:16), mínimo 2, recomendado ≥ 4 |

Las capturas son la interfaz real con datos ficticios, tal como se ve dentro de la app de Android
(sin precios). Para rehacerlas, ver «Rehacer los gráficos» en `android/README.md`.

Orden recomendado: 01 inicio, 02 entreno en curso, 03 nutrición, 04 progreso del entreno,
05 seguimiento, 06–08 modo entrenador.

## Contenido de la app (Política → Contenido de la app)

### Acceso a la app

Hay que dar a Google una cuenta de prueba con la que entrar:

- «Toda la funcionalidad está disponible sin restricciones especiales» → **No**: hace falta iniciar sesión.
- Cuenta: `revision-play@ascension.raclos.es`, creada directamente en la base de datos con el email
  verificado (en producción no hay proveedor de correo, así que el registro con email no está
  disponible). La contraseña está en `%USERPROFILE%\claves-android\ascension\cuenta-revision-play.txt`.
- Instrucciones (en inglés, como pide Play): «On the sign-in screen, type the email and password above
  and tap "Iniciar sesión" (the app is in Spanish). On first use, accept the health-data consent to
  continue. The app has no payments, subscriptions or ads.»

### Anuncios

**No**, la app no contiene anuncios.

### Clasificación de contenido (cuestionario IARC)

- Categoría: **Todas las demás tipos de aplicaciones** (no es juego, ni red social, ni tienda).
- Violencia, sangre, miedo: **No**.
- Contenido sexual o desnudos: **No** (las fotos de progreso son privadas de cada persona; no se
  publican).
- Lenguaje soez: **No**.
- Sustancias controladas (alcohol, tabaco, drogas): **No**.
- Apuestas o simulación de apuestas: **No**.
- ¿Los usuarios pueden interactuar o intercambiar contenido? **Sí**: entrenador y atleta se escriben
  en los seguimientos semanales (solo entre personas vinculadas por invitación; no hay chat público).
- ¿Comparte la ubicación del usuario con otros? **No**.
- ¿Permite compras de bienes digitales? **No**.
- ¿Es un navegador web o un buscador? **No**.

Resultado esperado: PEGI 3 / Everyone, con el elemento interactivo «Los usuarios interactúan».

### Público objetivo

- Edad: **18 años o más** (trata datos de salud; no está dirigida a menores).
- ¿Podría atraer a niños sin querer? **No**.

### Apps de salud (declaración)

- Funciones: **Gestión de la actividad física y el entrenamiento**, **Nutrición y control del peso**.
- No es un producto sanitario, no diagnostica ni trata enfermedades.
- No usa Health Connect ni sensores del móvil.

### Seguridad de los datos

Respuestas generales:

- ¿Recoge o comparte alguno de los tipos de datos obligatorios? **Sí**.
- ¿Todos los datos se cifran en tránsito? **Sí** (HTTPS).
- ¿Se puede pedir que se borren los datos? **Sí**: Ajustes → Datos y cuenta → borrar la cuenta, y la
  URL de eliminación de arriba.
- Datos compartidos con terceros: **Ninguno**. Los proveedores que tratan datos por encargo
  (alojamiento, base de datos, almacenamiento de fotos, envío de correos, Google Gemini para la IA y
  Firebase Cloud Messaging para los avisos) no cuentan como «compartir» en Play. Lo que el atleta
  decide compartir con su entrenador es una transferencia que inicia la propia persona y que espera,
  así que tampoco cuenta.

Datos recogidos (ninguno es opcional salvo lo indicado; ninguno se usa para publicidad ni analítica):

| Tipo de dato (Play) | Qué es en Ascension | Finalidad | Opcional |
| --- | --- | --- | --- |
| Información personal → Nombre | Nombre de la cuenta de Google | Funcionalidad de la app, gestión de la cuenta | Sí (solo con Google) |
| Información personal → Dirección de email | Email de la cuenta | Funcionalidad de la app, gestión de la cuenta, comunicaciones | No |
| Información personal → IDs de usuario | Identificador interno de la cuenta | Gestión de la cuenta | No |
| Salud y actividad física → Información de salud | Peso, medidas, registros de alimentación | Funcionalidad de la app | Sí |
| Salud y actividad física → Información de actividad física | Entrenos, series, pasos | Funcionalidad de la app | Sí |
| Fotos y vídeos → Fotos | Fotos de progreso; fotos de platos y etiquetas para la IA | Funcionalidad de la app | Sí |
| Mensajes → Otros mensajes en la app | Seguimientos con el entrenador, formulario de contacto | Funcionalidad de la app | Sí |
| Identificadores de dispositivo u otros IDs | Token de avisos del móvil (Firebase Cloud Messaging) | Funcionalidad de la app (avisos) | Sí |

No se recogen: ubicación, contactos, información financiera (la app no cobra nada), audio (el
dictado lo transcribe el propio teclado o navegador del móvil), archivos, calendario, historial web,
actividad en la app para analítica ni diagnósticos.

### Otras declaraciones

- App gubernamental: **No**. Funciones financieras: **No**. App de noticias: **No**.
- Permisos sensibles: la app solo pide **notificaciones** (Android 13+), para el fin del descanso y
  los seguimientos. La cámara la pide Chrome desde la web al escanear códigos o hacer fotos.

## Prueba cerrada y acceso a producción

Las cuentas personales nuevas necesitan una prueba cerrada con **al menos 12 testers** durante
**14 días seguidos** antes de pedir el acceso a producción. Se reutiliza el Google Group de testers
de porrApp.

Respuestas preparadas para el cuestionario de acceso a producción:

- **¿Cómo has encontrado testers?** Amigos, compañeros de gimnasio y personas que ya usaban la web de
  Ascension, reunidos en un Google Group compartido con mis otras apps.
- **¿Qué tal ha sido conseguir testers?** Fácil: la mayoría ya usaba la versión web.
- **¿Cómo has recogido sus comentarios?** Por el formulario de contacto de la app, por mensajes
  directos y por el canal de comentarios privados de Google Play.
- **¿Qué has cambiado a partir de los comentarios?** (rellenar al terminar la prueba con lo que haya
  salido; por ejemplo, ajustes en el acceso con Google o en los avisos de descanso).
- **¿Para quién es la app?** Personas que entrenan en el gimnasio y cuidan su alimentación, y
  entrenadores personales que siguen a sus atletas a distancia.
- **¿Qué valor aporta?** Junta en una app entreno, nutrición y progreso, y la relación con el
  entrenador, sin hojas de cálculo ni mensajes sueltos.
- **¿Cuántas instalaciones esperas el primer año?** Entre 100 y 1.000.
- **¿Qué hiciste para preparar el lanzamiento?** Prueba cerrada de 14 días, revisión de la ficha y de
  la política de privacidad, avisos nativos y acceso con Google nativo, y pruebas automáticas de la
  web y del servidor.
- **¿La app está lista para producción?** Sí: la web lleva meses en uso y la app de Android es la
  misma web con acceso, avisos y pantalla de arranque nativos.
