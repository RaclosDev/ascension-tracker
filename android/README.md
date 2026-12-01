# App de Android (Google Play)

La app de Android es una [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity):
abre `https://ascension.raclos.es/?app=android&login=nativo&version=1` a pantalla completa con Chrome
y se actualiza con cada despliegue de la web. Solo hay que publicar otra versión en Play para cambiar
el icono, el nombre, los colores o el código nativo.

- Paquete: `es.raclos.ascension.twa` · `minSdkVersion 24` · solo vertical.
- Pantalla de arranque con la marca «A.» sin fondo: tinta sobre papel en claro y papel sobre negro en
  oscuro. Icono adaptable a sangre, capa monocroma para los iconos temáticos de Android 13 y silueta
  blanca para el icono pequeño de las notificaciones (`native-login/make_splash.py`, que también
  genera `frontend/public/notification-badge.png` para los avisos web).

## Qué hace distinto dentro de la app

La web sabe que la abre la app (`frontend/src/lib/android/app.ts`) y entonces:

- **Acceso propio**: sin portada ni demo; la primera pantalla es la de entrar.
- **«Continuar con Google» nativo** (`native-login/GoogleSignInActivity.java`): una pantalla
  transparente abre el selector de cuentas de Android (Credential Manager) y devuelve el ID token a la
  web en el fragmento de la URL, con un nonce que la web comprueba. Si falla, la web pasa al botón de
  Google de siempre. El flujo está explicado en `frontend/src/lib/android/googleSignIn.ts`.
- **Avisos nativos por FCM** (`native-login/NativePush*.java`, `AscensionMessagingService.java`): la app
  pide el permiso de notificaciones al abrirla la primera vez, le pasa a la web el estado y su token de
  Firebase en la URL, y la web registra el móvil (`/api/push/native-devices`). El servidor le manda por
  FCM los mismos avisos que a la web: fin del descanso entre series y seguimientos con el entrenador.
  «Activar avisos» abre el diálogo de Android o, si se negó, los ajustes de notificaciones de la app;
  al volver de los ajustes, la web pregunta a la app por el servidor (mensaje silencioso) y el
  interruptor de avisos se actualiza solo. Explicado en `frontend/src/lib/android/nativePush.ts`.
- **Sin pagos**: Google Play no admite cobrar servicios digitales fuera de su sistema de cobro. En
  _Suscripción_ el entrenador ve su plan actual y sus límites, y nada más: ni precios, ni datos de la
  transferencia, ni el formulario para contratar o cambiar de plan (solo queda «Consulta»). Un
  entrenador con plan lo sigue usando igual; los planes se contratan fuera de la app. La demo (que
  enseña precios) no se enlaza.
- **Aviso de versión nueva** con botón a Google Play cuando la versión instalada es más antigua que
  `LATEST_ANDROID_VERSION` (`frontend/src/lib/android/app.ts`).
- **Versión de la app en la cuenta**: con la sesión iniciada, la web apunta en `users.android_app_version`
  la versión con la que se usa (una vez por visita).

## Generar el paquete

Requiere Node y PowerShell. La primera vez, Bubblewrap ofrece descargar el JDK y el SDK de Android.

```powershell
npm i -g @bubblewrap/cli
.\android\build-native.ps1
```

El script rehace el proyecto Gradle desde `twa-manifest.json` (`bubblewrap update`), vuelve a añadir
el código nativo (`node native-login/apply.mjs`, que no duplica nada si se repite) y genera
`app-release-bundle.aab` y `app-release-signed.apk` firmados. Al terminar escribe la huella SHA-256
de la clave de subida.

**La clave de subida no está en el repositorio.** Vive en `%USERPROFILE%\claves-android\ascension\`:
`ascension-upload.keystore` y `.claves-firma`, con la contraseña cifrada con DPAPI (solo tu usuario de
Windows en ese PC puede descifrarla). Si no existe, el script la crea con una contraseña aleatoria.
**Haz copia de esa carpeta fuera del equipo**: sin ella no se pueden subir versiones nuevas (aunque
con la firma de apps de Google Play se puede pedir a Google que cambie la clave de subida).

Si Gradle deja bloqueado algún archivo de `android/app/build` (pasa en Windows con el daemon abierto),
copia `twa-manifest.json`, `build-native.ps1` y `native-login/` a una carpeta vacía y ejecuta el script
allí.

Para cada versión nueva, sube `appVersionCode`, `appVersionName` y el `version=` de `startUrl` en
`twa-manifest.json` (`apply.mjs` comprueba que `version=` y `appVersionCode` coinciden). Cuando Google
apruebe la versión, sube `LATEST_ANDROID_VERSION` en `frontend/src/lib/android/app.ts` para que las
versiones anteriores vean el aviso.

## Pasos manuales pendientes (con tu cuenta)

### 1. Alta en Play Console y prueba cerrada

1. [Play Console](https://play.google.com/console) → _Crear aplicación_: nombre «Ascension: entreno y
   nutrición», idioma español (España), aplicación, gratuita.
2. Rellena la ficha y _Contenido de la app_ con `android/store/ficha.md` y sube los gráficos de
   `android/store/`.
3. _Pruebas → Prueba cerrada_ → crea la pista, añade como testers el Google Group de porrApp y sube
   `Ascension-1.0.0-v1.aab`. Acepta la firma de apps de Google Play.
4. Las cuentas personales necesitan **12 testers durante 14 días seguidos** antes de pedir el acceso a
   producción (respuestas preparadas en `ficha.md`).

### 2. Verificar el dominio (sin barra de direcciones)

`frontend/public/.well-known/assetlinks.json` ya lleva la huella de la clave de subida (sirve para los
`.apk` instalados a mano). Falta la de Google Play:

1. Play Console → _Integridad de la app_ → _Firma de apps_ → copia la huella **SHA-256** del
   certificado de firma de apps.
2. Añádela a `sha256_cert_fingerprints` en `assetlinks.json` (junto a la que ya está), despliega y
   comprueba que `https://ascension.raclos.es/.well-known/assetlinks.json` responde con el JSON.

### 3. Cliente OAuth de Android (acceso con Google nativo)

En [Google Cloud Console](https://console.cloud.google.com/apis/credentials), en el mismo proyecto
que el cliente OAuth web de Ascension (es el proyecto `498045926443`, el mismo que el de porrApp):

1. _Crear credenciales_ → _ID de cliente de OAuth_ → tipo **Android**.
2. Nombre del paquete: `es.raclos.ascension.twa`.
3. Huella **SHA-1** del certificado de firma de apps de Google Play (Play Console → _Firma de apps_).
4. Repite con la SHA-1 de la clave de subida (`keytool -list -v -keystore
   %USERPROFILE%\claves-android\ascension\ascension-upload.keystore`) para probar los `.apk` a mano.

No hay que copiar el id de esos clientes en ningún sitio: la app pide el token para el cliente web
(está en `native-login/GoogleSignInActivity.java`) y el backend lo valida como siempre. Sin el cliente
Android, el selector falla y la app pasa al botón de Google de la web.

### 4. Firebase (avisos nativos)

1. [Consola de Firebase](https://console.firebase.google.com) → añade Firebase al proyecto de Google
   Cloud de arriba (o usa el de porrApp) → _Añadir app_ → Android → paquete `es.raclos.ascension.twa`.
2. Descarga `google-services.json` y déjalo en `android/google-services.json` (está en `.gitignore`).
3. _Configuración del proyecto_ → _Cuentas de servicio_ → _Generar nueva clave privada_. Pon ese JSON
   (tal cual o en base64) en la variable `FCM_SERVICE_ACCOUNT` del backend en Heroku.
4. Sube la versión (`appVersionCode` 2, `version=2`), genera el paquete y súbelo a la prueba cerrada.

Sin `google-services.json` la app se genera igual (la versión 1 va así) y los avisos siguen
llegando por Chrome; sin `FCM_SERVICE_ACCOUNT` en el servidor, la web tampoco usa los avisos nativos.

## Rehacer los gráficos de la ficha

```powershell
# Con el frontend en marcha (npm --prefix frontend run dev -- --port 5173):
$env:CAPTURE_PLAY = '1'; node docs/screenshots/capture.mjs http://localhost:5173 dashboard workout nutrition training tracking coach coach-clients coach-review
node android/store/make-graphics.mjs
```

`capture.mjs` con `CAPTURE_PLAY=1` hace las capturas a 1080 × 1920 con la web en modo app (sin
precios) en `android/store/screenshots/`; se renombran a `01-inicio.png`… según el orden de
`ficha.md`. `make-graphics.mjs` genera `icon-512.png` y `feature-graphic.png`.
