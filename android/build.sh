#!/bin/bash
# Сборка APK без Android Studio (Ubuntu/Debian):
#   sudo apt install android-sdk-build-tools android-sdk-platform-23 dalvik-exchange apksigner zipalign default-jdk
# Ключ grushhub.keystore не теряйте: без него обновление не встанет поверх старой версии.
set -e
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk
JAR=$SDK/platforms/android-23/android.jar
PASS=${KEY_PASS:-kabany2026}

rm -rf build && mkdir -p build/obj
aapt package -f -M AndroidManifest.xml -S res -I $JAR -F build/app.unsigned.apk
javac -source 8 -target 8 -bootclasspath $JAR -encoding UTF-8 -d build/obj src/ru/kabany/grushhub/*.java
dalvik-exchange --dex --output=build/classes.dex build/obj
(cd build && aapt add app.unsigned.apk classes.dex)
zipalign -f 4 build/app.unsigned.apk build/app.aligned.apk

if [ ! -f grushhub.keystore ]; then
  keytool -genkeypair -keystore grushhub.keystore -alias grushhub -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=Kabany, O=Kabany, C=RU"
fi
apksigner sign --ks grushhub.keystore --ks-pass "pass:$PASS" --out grushhub.apk build/app.aligned.apk
echo "Готово: android/grushhub.apk"
