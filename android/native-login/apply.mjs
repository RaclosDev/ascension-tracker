#!/usr/bin/env node
/**
 * Añade el código nativo de Ascension al proyecto que genera Bubblewrap: «Continuar con Google»
 * nativo (Credential Manager), los avisos por Firebase Cloud Messaging, la pantalla de arranque con
 * la marca y el icono temático.
 *
 * `bubblewrap update` rehace el proyecto Gradle a partir de twa-manifest.json y borra lo que no
 * sale de sus plantillas, así que hay que volver a aplicarlo después de cada `update`:
 *
 *   node native-login/apply.mjs
 *
 * Copia los .java y las reglas de R8, registra las pantallas y el servicio en el manifiesto y añade
 * las dependencias a app/build.gradle. Se puede ejecutar varias veces: no duplica nada.
 *
 * Los avisos nativos necesitan android/google-services.json, que se descarga de la consola de
 * Firebase y no se sube al repositorio. Sin él la app se genera igual y los avisos siguen por
 * Chrome.
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..', 'app');
const MARK = 'ascension-native-login';
const SPLASH_MARK = 'ascension-splash';
const PUSH_MARK = 'ascension-native-push';
const PACKAGE = 'es.raclos.ascension.twa';
const javaDir = join(app, 'src', 'main', 'java', ...PACKAGE.split('.'));

const CREDENTIALS_VERSION = '1.5.0';
const GOOGLEID_VERSION = '1.1.1';
const FIREBASE_MESSAGING_VERSION = '24.1.2';

function fail(message) {
  console.error(`native-login: ${message}`);
  process.exit(1);
}

function patch(file, edit, mark = MARK) {
  const before = readFileSync(file, 'utf8');
  if (before.includes(mark)) return false;
  const after = edit(before);
  if (after === before) fail(`no se ha encontrado dónde tocar ${file}`);
  writeFileSync(file, after);
  return true;
}

// La web sabe qué versión de la app la abre por `version=` en la URL de inicio (aviso de versión
// nueva): tiene que ser el mismo número que el versionCode.
const twa = JSON.parse(readFileSync(join(here, '..', 'twa-manifest.json'), 'utf8'));
const startVersion = new URL(twa.startUrl, 'https://ascension.raclos.es').searchParams.get('version');
if (startVersion !== String(twa.appVersionCode)) {
  fail(
    `startUrl lleva version=${startVersion} y appVersionCode es ${twa.appVersionCode}: ` +
      'ponlos iguales en twa-manifest.json',
  );
}

if (!existsSync(join(app, 'build.gradle'))) {
  fail('no está el proyecto de Bubblewrap: ejecuta antes `bubblewrap update` en android/');
}

copyFileSync(join(here, 'proguard-native-login.pro'), join(app, 'proguard-native-login.pro'));
// El LauncherActivity propio sustituye al que genera Bubblewrap.
for (const file of [
  'GoogleSignInActivity.java',
  'NativePush.java',
  'NativePushActivity.java',
  'AscensionMessagingService.java',
  'LauncherActivity.java',
]) {
  copyFileSync(join(here, file), join(javaDir, file));
}

// Configuración de Firebase de la app (la que el plugin google-services sacaría del JSON).
const googleServicesFile = join(here, '..', 'google-services.json');
let firebaseValues = null;
if (existsSync(googleServicesFile)) {
  const googleServices = JSON.parse(readFileSync(googleServicesFile, 'utf8'));
  const firebaseClient = googleServices.client?.find(
    (client) => client.client_info?.android_client_info?.package_name === PACKAGE,
  );
  firebaseValues = {
    google_app_id: firebaseClient?.client_info?.mobilesdk_app_id,
    gcm_defaultSenderId: googleServices.project_info?.project_number,
    google_api_key: firebaseClient?.api_key?.[0]?.current_key,
    project_id: googleServices.project_info?.project_id,
    google_storage_bucket: googleServices.project_info?.storage_bucket,
  };
  for (const [name, value] of Object.entries(firebaseValues)) {
    if (!value && name !== 'google_storage_bucket') fail(`google-services.json no trae ${name}`);
  }
} else {
  console.warn(
    `native-login: falta android/google-services.json (app ${PACKAGE} en Firebase): ` +
      'la app se genera sin avisos nativos y los avisos siguen por Chrome.',
  );
}
const escapeXml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const manifest = patch(join(app, 'src', 'main', 'AndroidManifest.xml'), (xml) =>
  xml.replace(
    /(\s*)<\/application>/,
    `
        <!-- ${MARK}: selector de cuentas de Google nativo (android/native-login). -->
        <activity android:name=".GoogleSignInActivity"
            android:exported="true"
            android:theme="@android:style/Theme.Translucent.NoTitleBar"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="ascension-auth" android:host="google" />
            </intent-filter>
        </activity>
$1</application>`,
  ),
);

// Pantalla de arranque: la marca sin fondo (tinta sobre papel, papel sobre negro) en vez del icono
// con su cuadrado, sobre un fondo que sigue el modo oscuro del móvil; la capa monocroma del icono
// para los iconos temáticos de Android 13, y la silueta de las notificaciones. Las imágenes salen de
// make_splash.py.
const res = join(app, 'src', 'main', 'res');
cpSync(join(here, 'res'), res, { recursive: true });
mkdirSync(join(res, 'values-night'), { recursive: true });
writeFileSync(
  join(res, 'values-night', 'ascension-colors.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- ${SPLASH_MARK}: fondo de la pantalla de arranque en modo oscuro (android/native-login). -->
<resources>
    <color name="backgroundColor">#0A0A0A</color>
</resources>
`,
);
const launcherIcon = join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml');
const monochrome = patch(
  launcherIcon,
  (xml) =>
    xml.replace(
      /(\s*)<\/adaptive-icon>/,
      `
    <!-- ascension-monochrome -->
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />$1</adaptive-icon>`,
    ),
  'ascension-monochrome',
);

// El icono de Ascension llega al borde (fondo partido en diagonal): sin el margen blanco que
// Bubblewrap pone a los iconos adaptables pensando en los que tienen margen propio.
const fullBleed = patch(
  launcherIcon,
  (xml) =>
    xml
      .replace(/android:(top|right|left|bottom)="8\.5dp"/g, 'android:$1="0dp"')
      .replace('<!-- ascension-monochrome -->', '<!-- ascension-monochrome ascension-full-bleed -->'),
  'ascension-full-bleed',
);

const gradle = patch(join(app, 'build.gradle'), (text) => {
  if (
    !/minifyEnabled true/.test(text) ||
    !/androidbrowserhelper:androidbrowserhelper:/.test(text)
  ) {
    return text;
  }
  return text
    .replace(
      /(minifyEnabled true)/,
      `$1\n            // ${MARK}\n            proguardFiles 'proguard-native-login.pro'`,
    )
    .replace(
      /(implementation 'com\.google\.androidbrowserhelper:androidbrowserhelper:[^']+')/,
      `$1

    // ${MARK}: selector de cuentas de Google nativo (android/native-login).
    implementation 'androidx.credentials:credentials:${CREDENTIALS_VERSION}'
    implementation 'androidx.credentials:credentials-play-services-auth:${CREDENTIALS_VERSION}'
    implementation 'com.google.android.libraries.identity.googleid:googleid:${GOOGLEID_VERSION}'`,
    );
});

const firebaseXml = join(res, 'values', 'ascension-firebase.xml');
mkdirSync(join(res, 'values'), { recursive: true });
if (firebaseValues) {
  writeFileSync(
    firebaseXml,
    `<?xml version="1.0" encoding="utf-8"?>
<!-- ${PUSH_MARK}: configuración de Firebase (android/google-services.json). -->
<resources>
${Object.entries(firebaseValues)
  .filter(([, value]) => value)
  .map(
    ([name, value]) =>
      `    <string name="${name}" translatable="false">${escapeXml(value)}</string>`,
  )
  .join('\n')}
</resources>
`,
  );
} else {
  rmSync(firebaseXml, { force: true });
}

const pushManifest = patch(
  join(app, 'src', 'main', 'AndroidManifest.xml'),
  (xml) =>
    xml.replace(
      /(\s*)<\/application>/,
      `
        <!-- ${PUSH_MARK}: avisos nativos por Firebase Cloud Messaging (android/native-login). -->
        <activity android:name=".NativePushActivity"
            android:exported="true"
            android:excludeFromRecents="true"
            android:theme="@android:style/Theme.Translucent.NoTitleBar">
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="ascension-auth" android:host="avisos-nativos" />
            </intent-filter>
        </activity>
        <service android:name=".AscensionMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>
        <meta-data android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="@drawable/ic_notification_icon" />
        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="avisos" />
$1</application>`,
    ),
  PUSH_MARK,
);

const pushGradle = patch(
  join(app, 'build.gradle'),
  (text) =>
    text.replace(
      /(implementation 'com\.google\.androidbrowserhelper:androidbrowserhelper:[^']+')/,
      `$1

    // ${PUSH_MARK}: avisos nativos por Firebase Cloud Messaging (android/native-login).
    implementation 'com.google.firebase:firebase-messaging:${FIREBASE_MESSAGING_VERSION}'`,
    ),
  PUSH_MARK,
);

console.log(
  manifest || monochrome || fullBleed || gradle || pushManifest || pushGradle
    ? 'native-login: aplicado al proyecto de Bubblewrap.'
    : 'native-login: ya estaba aplicado (Java y reglas copiados de nuevo).',
);
