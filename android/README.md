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

## Cuentas y claves (estado a 1 dic 2026)

- **Play Console**: app «Ascension: entreno y nutrición» (`es.raclos.ascension.twa`) creada en la
  cuenta RaclosDEV, con la firma de apps de Google Play. Prueba cerrada «Alpha» con el Google Group
  `porrapp-testers@googlegroups.com` y la versión 1 subida.
- **Firma de apps de Play**: Google firma con rotación de clave y, además de la clave clásica, tiene
  una clave poscuántica (Play Console → Integridad de la app → Firma de aplicaciones). `assetlinks.json`
  lleva la SHA-256 de la clave original (`2D:CC…`), la clásica actual (`A9:0A…`), la poscuántica
  (`60:A1…`) y la de subida (`EE:02…`).
- **Clientes OAuth de Android** (proyecto `miporra`, el mismo que el cliente web de Ascension): uno
  por cada SHA-1 (Play clásica `9F:80…`, Play poscuántica `B6:07…`, Play original `70:FA…`, que es con la que Play firma hoy los APK; hay otro cliente con `81:F1…`, una huella equivocada que no sirve y clave
  de subida `C5:30…`). Si falta el de la clave con la que Google firma la app instalada, «Continuar
  con Google» falla (en la web sale el error de Android, p. ej. «Developer console is not set up
  correctly»). Para saber con qué clave está firmada la app instalada: `adb shell pm path
  es.raclos.ascension.twa`, `adb pull` de ese APK y `apksigner verify --print-certs` (SHA-1 del
  «Signer #1»). La pantalla de consentimiento del proyecto tiene que estar «En producción»: en
  «Prueba» solo entran los usuarios de prueba. No hay que copiar los id de los clientes en ningún
  sitio: la app pide el token para el cliente web (`native-login/GoogleSignInActivity.java`) y el
  backend lo valida como siempre.
- **Firebase**: proyecto `ascension-4787d` (sin Analytics) con la app Android. `google-services.json`
  y la cuenta de servicio (`fcm-service-account.json`) están en `%USERPROFILE%\claves-android\ascension\`;
  `build-native.ps1` copia `google-services.json` al proyecto en cada compilación.
- **Backend**: la variable `FCM_SERVICE_ACCOUNT` de Heroku lleva la cuenta de servicio en base64.
  Sin ella el servidor no envía por FCM y la web sigue usando los avisos de Chrome. Para ponerla:

  ```powershell
  heroku config:set -a ascension-backend FCM_SERVICE_ACCOUNT=([Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\claves-android\ascension\fcm-service-account.json")))
  ```

Las cuentas personales de Play Console necesitan **12 testers durante 14 días seguidos** en la prueba
cerrada antes de pedir el acceso a producción (respuestas preparadas en `store/ficha.md`).

## Rehacer los gráficos de la ficha

```powershell
# Con el frontend en marcha (npm --prefix frontend run dev -- --port 5173):
$env:CAPTURE_PLAY = '1'; node docs/screenshots/capture.mjs http://localhost:5173 dashboard workout nutrition training tracking coach coach-clients coach-review
node android/store/make-graphics.mjs
```

`capture.mjs` con `CAPTURE_PLAY=1` hace las capturas a 1080 × 1920 con la web en modo app (sin
precios) en `android/store/screenshots/`; se renombran a `01-inicio.png`… según el orden de
`ficha.md`. `make-graphics.mjs` genera `icon-512.png` y `feature-graphic.png`.
