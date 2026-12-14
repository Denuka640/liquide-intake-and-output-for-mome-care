$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$JdkBin = "C:\Program Files\Java\jdk-21\bin"
$JavaExe = Join-Path $JdkBin "java.exe"
$JavacExe = Join-Path $JdkBin "javac.exe"
$KeytoolExe = Join-Path $JdkBin "keytool.exe"

$SdkRoot = "C:\Users\USER\AppData\Local\Android\Sdk"
$BuildTools = Join-Path $SdkRoot "build-tools\35.0.0"
$AndroidJar = Join-Path $SdkRoot "platforms\android-35\android.jar"

$Aapt2Exe = Join-Path $BuildTools "aapt2.exe"
$ZipAlignExe = Join-Path $BuildTools "zipalign.exe"
$D8Jar = Join-Path $BuildTools "lib\d8.jar"
$ApkSignerJar = Join-Path $BuildTools "lib\apksigner.jar"

$BuildDir = Join-Path $ProjectRoot "app\build\direct_apk"
if (Test-Path $BuildDir) {
    Remove-Item -Recurse -Force $BuildDir
}
New-Item -ItemType Directory -Force -Path "$BuildDir\res_flat" | Out-Null
New-Item -ItemType Directory -Force -Path "$BuildDir\gen" | Out-Null
New-Item -ItemType Directory -Force -Path "$BuildDir\classes" | Out-Null
New-Item -ItemType Directory -Force -Path "$BuildDir\dex" | Out-Null

Write-Host "1/7 Preparing merged AndroidManifest.xml..."
$RawManifest = Get-Content "app\src\main\AndroidManifest.xml" -Raw -Encoding UTF8
$MergedManifest = $RawManifest.Replace(
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.forher.sandimomcare">'
).Replace(
    'android:name=".MainActivity"',
    'android:name="com.forher.sandimomcare.MainActivity"'
)
$MergedManifestPath = Join-Path $BuildDir "AndroidManifest.xml"
[System.IO.File]::WriteAllText($MergedManifestPath, $MergedManifest, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "2/7 Compiling Android resources with aapt2..."
$ResZip = Join-Path $BuildDir "res_flat\compiled_res.zip"
& $Aapt2Exe compile --dir "app\src\main\res" -o $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "3/7 Linking resources, manifest, and HTML/CSS/JS assets..."
$UnalignedApk = Join-Path $BuildDir "unaligned.apk"
& $Aapt2Exe link `
    -o $UnalignedApk `
    -I $AndroidJar `
    --manifest $MergedManifestPath `
    -A "app\src\main\assets" `
    --java "$BuildDir\gen" `
    --min-sdk-version 24 `
    --target-sdk-version 35 `
    --version-code 5 `
    --version-name "1.4.0" `
    $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "4/7 Compiling Java sources (SQLite + CloudBackup + WebView Bridge)..."
$JavaFiles = @()
$JavaFiles += Get-ChildItem -Path "app\src\main\java" -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName
$JavaFiles += Get-ChildItem -Path "$BuildDir\gen" -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName

& $JavacExe -encoding UTF-8 -source 8 -target 8 -bootclasspath $AndroidJar -d "$BuildDir\classes" $JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac compilation failed" }

Write-Host "5/7 Converting Java bytecode to Dalvik DEX with D8..."
$ClassFiles = Get-ChildItem -Path "$BuildDir\classes" -Recurse -Filter "*.class" | Select-Object -ExpandProperty FullName
& $JavaExe -cp $D8Jar com.android.tools.r8.D8 --min-api 24 --lib $AndroidJar --output "$BuildDir\dex" $ClassFiles
if ($LASTEXITCODE -ne 0) { throw "D8 dexing failed" }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ZipArchive = [System.IO.Compression.ZipFile]::Open($UnalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $ZipArchive,
        (Join-Path $BuildDir "dex\classes.dex"),
        "classes.dex",
        [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
} finally {
    $ZipArchive.Dispose()
}

Write-Host "6/7 Aligning APK with zipalign..."
$AlignedApk = Join-Path $BuildDir "aligned.apk"
& $ZipAlignExe -f -p 4 $UnalignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

Write-Host "7/7 Signing APK (v1 + v2 + v3 Android signatures) and verifying..."
$KeystorePath = Join-Path $ProjectRoot "app\sandi_care_release.jks"
if (-not (Test-Path $KeystorePath)) {
    & $KeytoolExe -genkeypair `
        -v `
        -keystore $KeystorePath `
        -alias sandicare `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -storepass sandilove123 `
        -keypass sandilove123 `
        -dname "CN=Sandi Mom Care, OU=Love Gift, O=ForSandi, L=Colombo, S=WP, C=LK"
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

$FinalApkRoot = Join-Path $ProjectRoot "Sandi_Mom_Care.apk"
$ReleaseOutDir = Join-Path $ProjectRoot "app\build\outputs\apk\release"
New-Item -ItemType Directory -Force -Path $ReleaseOutDir | Out-Null
$FinalApkRelease = Join-Path $ReleaseOutDir "Sandi_Mom_Care.apk"

& $JavaExe -jar $ApkSignerJar sign `
    --ks $KeystorePath `
    --ks-key-alias sandicare `
    --ks-pass pass:sandilove123 `
    --key-pass pass:sandilove123 `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --out $FinalApkRoot `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

Copy-Item -Force $FinalApkRoot $FinalApkRelease

Write-Host "--- VERIFYING SIGNED APK ---"
& $JavaExe -jar $ApkSignerJar verify --verbose --print-certs $FinalApkRoot
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

& $Aapt2Exe dump badging $FinalApkRoot | Select-Object -First 12
Write-Host "SUCCESS! APK built at: $FinalApkRoot"
