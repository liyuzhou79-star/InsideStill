#!/bin/bash
# Build WebView APK from game/out static export. Usage: build-apk.sh 0.3-test 3
set -e
VER="${1:?versionName}"; CODE="${2:?versionCode}"
cd "$(dirname "$0")"
export JAVA_HOME="$HOME/workspace/jdk/jdk-17.0.21+9"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$HOME/Android/build-tools/35.0.0"
AJAR="$HOME/Android/platforms/android-35/android.jar"
sed -i "s/android:versionCode=\"[0-9]*\"/android:versionCode=\"$CODE\"/; s/android:versionName=\"[^\"]*\"/android:versionName=\"$VER\"/" android/AndroidManifest.xml
rm -rf /tmp/laowu-build && mkdir -p /tmp/laowu-build/classes /tmp/laowu-build/dex
"$BT/aapt2" compile --dir android/res -o /tmp/laowu-build/res.zip
"$BT/aapt2" link -o /tmp/laowu-build/unsigned.apk -I "$AJAR" --manifest android/AndroidManifest.xml -A game/out /tmp/laowu-build/res.zip
javac -cp "$AJAR" -d /tmp/laowu-build/classes android/src/com/tuxun/laowu/MainActivity.java
"$BT/d8" --lib "$AJAR" --output /tmp/laowu-build/dex /tmp/laowu-build/classes/com/tuxun/laowu/MainActivity.class
cd /tmp/laowu-build && zip -q unsigned.apk -j dex/classes.dex && cd - >/dev/null
"$BT/zipalign" -f 4 /tmp/laowu-build/unsigned.apk /tmp/laowu-build/aligned.apk
"$BT/apksigner" sign --ks "$HOME/.android/debug.keystore" --ks-pass pass:android --key-pass pass:android \
  --out "laowu-jinghun-$VER.apk" /tmp/laowu-build/aligned.apk
"$BT/apksigner" verify "laowu-jinghun-$VER.apk"
"$BT/aapt2" dump badging "laowu-jinghun-$VER.apk" | head -5
ls -lh "laowu-jinghun-$VER.apk"
