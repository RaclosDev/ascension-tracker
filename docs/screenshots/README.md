# Capturas móviles

Las capturas del README salen de la demo pública, [ascension.raclos.es/demo](https://ascension.raclos.es/demo) (atleta) y [/demo/entrenador](https://ascension.raclos.es/demo/entrenador): la app real, con la sesión iniciada y los datos ficticios que la demo guarda en memoria. La atleta tiene once semanas de peso, pasos y calorías, entrenos con progresión de cargas, un diario de comidas y su temporada de powerlifting; el entrenador lleva a Lucía Vega, Nuria Prado, Carla Soto, Elena Costa, Sergio Luna y el resto de su cartera. No se accede a cuentas ni a bases de datos reales.

Las fotos de perfil son retratos de stock de [randomuser.me](https://randomuser.me/), los mismos que enseña la demo.

- [landing.png](landing.png): portada pública, sin sesión.
- [dashboard.png](dashboard.png): peso de hoy y de la semana, meta, kilos perdidos, racha y comidas y entreno del día.
- [workout.png](workout.png): entreno de empuje en curso, con dos series hechas y el cronómetro a 18 minutos.
- [nutrition.png](nutrition.png): diario con calorías, macronutrientes, su reparto y las comidas.
- [training.png](training.png): resumen de entreno con la semana, la recuperación por músculo y el mapa de músculos trabajados.
- [tracking.png](tracking.png): peso medio de la semana, gráfica de peso, pasos y calorías, y registros de cada día.
- [coach.png](coach.png): inicio del entrenador con la revisión de la semana y las semanas por entregar de cada atleta.
- [coach-clients.png](coach-clients.png): lista de atletas con foto, último registro, semana siguiente y seguimientos por responder.
- [coach-review.png](coach-review.png): ficha de Lucía Vega con su seguimiento semanal por responder.
- [coach-nutrition.png](coach-nutrition.png): pauta de nutrición de Lucía Vega con las comidas del día de entreno.
- [hero.jpg](hero.jpg): composición de la cabecera a partir de varias capturas.

Todas usan una ventana móvil de 402 × 874 píxeles CSS a densidad 3× (1206 × 2622), reducida a 804 × 1748. La demo arranca en modo claro; el script pulsa el botón de modo oscuro en cada pantalla y oculta la franja «Modo demo», que solo avisa de que los datos son ficticios. La portada pública tiene su propio diseño oscuro.

## Reproducirlas

Con Node.js 22+, desde la raíz:

```bash
npm --prefix frontend ci
npx --prefix frontend playwright install chromium
node docs/screenshots/capture.mjs
# Otro despliegue (o Vite en local, que también sirve /demo):
node docs/screenshots/capture.mjs http://localhost:5173
# Solo algunas capturas:
node docs/screenshots/capture.mjs https://ascension.raclos.es workout coach-review
# Las de la ficha de Google Play (1080 × 1920) en android/store/screenshots/:
CAPTURE_PLAY=1 node docs/screenshots/capture.mjs
```

El script sobrescribe las capturas PNG. Las esperas están acotadas: aguarda a las fuentes, a que no queden esqueletos de carga y a que las fotos e imágenes visibles terminen de cargar, y avisa (con código de salida 1) si algo no llega, si hay errores de página o si la pantalla desborda en horizontal. Los datos de la demo se calculan respecto al día de ejecución, así que las fechas cambian de una vez a otra.

Esta comprobación cubre el renderizado del frontend con los datos de la demo, no la autenticación real, la persistencia del backend ni la entrega de correo o notificaciones.

La portada de tres teléfonos se compone con HTML/CSS y estas capturas en el [generador compartido del perfil](https://github.com/RaclosDev/RaclosDev/tree/main/scripts). Los textos de las pantallas proceden de la aplicación; la composición no recrea su interfaz.
