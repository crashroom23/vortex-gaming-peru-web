# Run in your own Windows PowerShell, with a trusted JDK 17+ installed.
# Nothing is transmitted by this script. Never send the key/password in chat.
$ErrorActionPreference = 'Stop'
$keytool = Get-Command keytool -ErrorAction SilentlyContinue
if (-not $keytool) { throw 'Falta Java JDK 17+. Instala el JDK desde una fuente oficial antes de continuar.' }
$dir = Join-Path $env:LOCALAPPDATA 'VortexYapeFirma'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$file = Join-Path $dir 'vortex-yape.p12'
if (Test-Path $file) { throw 'Ya existe una clave. No la sobrescribas; usa la clave existente.' }
Write-Host 'Escoge una contraseña larga y única; guárdala en tu gestor de contraseñas.'
& $keytool.Source -genkeypair -storetype PKCS12 -keystore $file -alias vortex-yape -keyalg RSA -keysize 3072 -validity 10950 -dname 'CN=Vortex Peru Yape Receiver'
if ($LASTEXITCODE -ne 0) { throw 'No se generó la clave.' }
Write-Host 'Clave creada en una carpeta local. Guarda una copia cifrada en un lugar seguro.'
Write-Host $file
Write-Host 'Para guardar el contenido en el secreto cifrado de GitHub, usa el comando siguiente en tu propia terminal:'
Write-Host ('[Convert]::ToBase64String([IO.File]::ReadAllBytes("' + $file + '")) | Set-Clipboard')
Write-Host 'Pega SOLO en GitHub Actions Secrets: YAPE_RELEASE_KEYSTORE_BASE64. Luego limpia el portapapeles con Set-Clipboard -Value "".'
Write-Host 'Agrega YAPE_RELEASE_KEYSTORE_PASSWORD con la misma contraseña. Nunca compartas estos valores.'
