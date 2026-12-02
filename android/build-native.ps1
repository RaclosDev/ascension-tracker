# Genera el .aab firmado de la app de Android (ver README.md).
#
# La clave de subida y sus contraseñas no están en el repositorio: viven en
# %USERPROFILE%\claves-android\ascension\ (ascension-upload.keystore y .claves-firma, con las
# contraseñas cifradas con DPAPI: solo tu usuario de Windows en este PC puede descifrarlas). Si no
# existen, la primera ejecución crea la clave con una contraseña aleatoria. Haz copia de esa carpeta
# fuera del equipo: sin la clave no se pueden subir versiones nuevas a Google Play.
Remove-Item Env:NoDefaultCurrentDirectoryInExePath -ErrorAction SilentlyContinue
Set-Location $PSScriptRoot
$ErrorActionPreference = 'Stop'

$carpeta = Join-Path $env:USERPROFILE 'claves-android\ascension'
$almacen = Join-Path $carpeta 'ascension-upload.keystore'
$claves = Join-Path $carpeta '.claves-firma'
$alias = 'ascension-upload'

if (-not (Test-Path $almacen)) {
    New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $nueva = [Convert]::ToBase64String($bytes) -replace '[+/=]', 'x'
    $keytool = Join-Path (Get-Content "$env:USERPROFILE\.bubblewrap\config.json" | ConvertFrom-Json).jdkPath 'bin\keytool.exe'
    & $keytool -genkeypair -v -keystore $almacen -alias $alias -keyalg RSA -keysize 2048 `
        -validity 10000 -storetype PKCS12 -storepass $nueva -keypass $nueva `
        -dname 'CN=Ascension, O=Ascension, C=ES' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'keytool no ha podido crear la clave de subida' }
    $segura = ConvertTo-SecureString $nueva -AsPlainText -Force
    @((ConvertFrom-SecureString $segura), (ConvertFrom-SecureString $segura)) |
        Set-Content -Path $claves -Encoding ascii
    Write-Host "Clave de subida creada en $carpeta. Haz copia de esa carpeta fuera del equipo."
}

# Bubblewrap busca la clave junto a twa-manifest.json (está en .gitignore).
Copy-Item $almacen (Join-Path $PSScriptRoot 'ascension-upload.keystore') -Force
# La configuración de Firebase (avisos nativos) se guarda en la misma carpeta.
$firebase = Join-Path $carpeta 'google-services.json'
if (Test-Path $firebase) { Copy-Item $firebase (Join-Path $PSScriptRoot 'google-services.json') -Force }

$guardadas = Get-Content -Path $claves
$env:BUBBLEWRAP_KEYSTORE_PASSWORD = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $guardadas[0])).Password
$env:BUBBLEWRAP_KEY_PASSWORD = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $guardadas[1])).Password

try {
    bubblewrap update --skipVersionUpgrade
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node native-login/apply.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    bubblewrap build --skipPwaValidation
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $huella = & (Join-Path (Get-Content "$env:USERPROFILE\.bubblewrap\config.json" | ConvertFrom-Json).jdkPath 'bin\keytool.exe') `
        -list -v -keystore $almacen -alias $alias -storepass $env:BUBBLEWRAP_KEYSTORE_PASSWORD |
        Select-String 'SHA256:'
    Write-Host "Huella de la clave de subida: $huella"
} finally {
    Remove-Item Env:BUBBLEWRAP_KEYSTORE_PASSWORD, Env:BUBBLEWRAP_KEY_PASSWORD -ErrorAction SilentlyContinue
}
