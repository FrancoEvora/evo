#!/usr/bin/env bash
# Package a Vite release without a network dependency on the web deployment.
set -euo pipefail
if [[ $# != 1 || "$1" != *.apk ]]; then
    echo "Uso: ANDROID_HOME=/caminho/sdk bash android/build.sh /tmp/Manny-unsigned.apk" >&2
    exit 2
fi
project="$(cd "$(dirname "$0")" && pwd)"
dist="$(cd "$project/../dist" && pwd)"
destination="$(realpath -m "$1")"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
tools="${BUILD_TOOLS:-$sdk/build-tools/35.0.0}"
android="${ANDROID_JAR:-$sdk/platforms/android-35/android.jar}"
if [[ ! -x "$tools/aapt2" && -x "$sdk/build-tools/aapt2" ]]; then tools="$sdk/build-tools"; fi
if [[ ! -f "$android" && -f "$sdk/platform/android.jar" ]]; then android="$sdk/platform/android.jar"; fi
if [[ ! -x "$tools/aapt2" || ! -f "$android" ]]; then
    echo "Confira ANDROID_HOME, a plataforma 35 e o Android Build Tools 35.0.0." >&2
    exit 1
fi
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp"/{assets,gen,classes,dex}

# No .env, source map, uploaded document or dynamic JavaScript from a remote server.
python3 - "$dist" "$tmp" "$project/AndroidManifest.xml" <<'PY'
from pathlib import Path
import base64, json, os, re, shutil, sys
from xml.etree import ElementTree as ET
dist, tmp, manifest = map(Path, sys.argv[1:])
variant = os.environ.get('MANNY_ANDROID_VARIANT','standard')
if variant not in ('standard','campo'):
    sys.exit('Escolha a distribuição standard ou campo.')
namespace='http://schemas.android.com/apk/res/android'
ET.register_namespace('android',namespace)
attr='{'+namespace+'}'
xml=ET.parse(manifest)
root=xml.getroot()
package=root.get('package')
app_id=package if variant=='standard' else package+'.campo'
provider=app_id+'.capture'
if variant=='campo':
    root.set('package',app_id)
    application=root.find('application')
    application.set(attr+'label','Manny Obras Campo')
    for component in ('activity','provider'):
        node=application.find(component)
        name=node.get(attr+'name')
        if name.startswith('.'):node.set(attr+'name',package+name)
root.find('application/provider').set(attr+'authorities',provider)
xml.write(tmp/'AndroidManifest.xml',encoding='utf-8',xml_declaration=True)
(tmp/'gen'/'CaptureAuthority.java').write_text(
    'package br.com.evora.mannyobras; final class CaptureAuthority { static final String NAME = "' + provider + '"; }')
paths = [f for f in dist.rglob('*') if f.is_file() or f.is_symlink()]
names = ('index.html','icon.svg','manifest.webmanifest','font-licenses.txt','acad-ts-LICENSE.txt',
         'three-LICENSE.txt','pdfjs-LICENSE.txt','pdfjs-NOTICE.txt')
# Only the reader's local support files. A user's PDF never belongs in dist.
assets = re.compile(
    r'assets/[\w.-]+\.(?:m?js|css|woff2|svg|png)|examples/viario-exemplo\.(?:xml|dxf)|(?:icons/)?[\w.-]+\.png'
    r'|pdf-assets/cmaps/[\w-]+\.bcmap'
    r'|pdf-assets/standard_fonts/[\w-]+\.(?:pfb|ttf)'
    r'|pdf-assets/wasm/(?:[\w-]+\.wasm|openjpeg_nowasm_fallback\.js)'
    r'|pdf-assets/(?:cmaps/|standard_fonts/|wasm/)?LICENSE(?:_[A-Z0-9_]+)?(?:\.txt)?',re.ASCII)
hosts = set()
public_key = False
for f in paths:
    name = f.relative_to(dist).as_posix()
    allowed = name in names or assets.fullmatch(name)
    if f.is_symlink() or '..' in name or not allowed:
        sys.exit('Arquivo inesperado no dist: '+name)
    if f.suffix in ('.js','.mjs'):
        js = f.read_text(encoding='utf-8')
        hosts.update(re.findall(r'https://([a-z0-9-]+\.supabase\.co)\b',js))
        if 'sb_secret_' in js:
            sys.exit('Não distribua chaves privadas no cliente.')
        public_key |= bool(re.search(r'sb_publishable_[a-zA-Z0-9_-]+',js))
        for encoded in re.findall(r'eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+',js):
            role = json.loads(base64.urlsafe_b64decode(encoded+'===')).get('role')
            if role != 'anon':
                sys.exit('JWT de acesso indevido no cliente.')
            public_key = True
    out = tmp / 'assets' / name
    out.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(f,out)
if not (dist/'index.html').is_file() or not list(dist.glob('assets/index-*.js')):
    sys.exit('Compile a versão web antes de empacotar o APK.')
if not hosts and os.environ.get('MANNY_ANDROID_ALLOW_DEMO')=='1':
    hosts.add('demo.invalid')
elif len(hosts) != 1 or not public_key:
    sys.exit('Gere o dist com um único projeto Supabase e sua chave pública para a sincronização.')
(tmp/'gen'/'CloudHost.java').write_text(
    'package br.com.evora.mannyobras; final class CloudHost { static final String HOST = "' + hosts.pop() + '"; }')
PY

"$tools/aapt2" compile --dir "$project/res" -o "$tmp/resources.zip"
"$tools/aapt2" link --manifest "$tmp/AndroidManifest.xml" --custom-package br.com.evora.mannyobras -I "$android" \
    --java "$tmp/gen" -A "$tmp/assets" -o "$tmp/app.apk" "$tmp/resources.zip"
mapfile -d '' -t sources < <(find "$project/src" "$tmp/gen" -type f -name '*.java' -print0)
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -Xlint:-options -encoding UTF-8 \
    -bootclasspath "$android:$tools/core-lambda-stubs.jar" -d "$tmp/classes" "${sources[@]}"
java -m jdk.jartool/sun.tools.jar.Main cf "$tmp/classes.jar" -C "$tmp/classes" .
"$tools/d8" --release --min-api 24 --lib "$android" --output "$tmp/dex" "$tmp/classes.jar"
(cd "$tmp/dex" && zip -q "$tmp/app.apk" classes*.dex)
"$tools/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
"$tools/zipalign" -c 4 "$tmp/aligned.apk"
mkdir -p "$(dirname "$destination")"
cp "$tmp/aligned.apk" "$destination"
echo "APK alinhado, ainda sem assinatura em $destination"
