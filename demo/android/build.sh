#!/bin/sh
# sh demo/android/build.sh OUT.apk KEYSTORE   (password in KEY_PASS)
# Needs Ubuntu packages: aapt apksigner zipalign dalvik-exchange android-sdk-platform-23, and a JDK.
set -e
here=$(cd "$(dirname "$0")" && pwd); out=$1; key=$2; tmp=$(mktemp -d); sdk=/usr/lib/android-sdk/platforms/android-23/android.jar
mkdir -p "$tmp/assets" "$tmp/classes"
node "$here/../build.mjs" "$tmp/assets/www"; rm "$tmp/assets/www/_headers" "$tmp/assets/www/sw.js"
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath "$sdk" -d "$tmp/classes" "$here"/src/in/kalaniketan/demo/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$tmp/classes.dex" "$tmp/classes"
aapt package -f -M "$here/AndroidManifest.xml" -S "$here/res" -A "$tmp/assets" -I "$sdk" -F "$tmp/raw.apk"
(cd "$tmp" && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 "$tmp/raw.apk" "$tmp/aligned.apk"
apksigner sign --ks "$key" --ks-pass env:KEY_PASS --out "$out" "$tmp/aligned.apk"
rm -r "$tmp"
