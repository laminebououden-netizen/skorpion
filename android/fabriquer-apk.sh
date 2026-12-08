#!/usr/bin/env bash
# Fabrique dist/scorpion-<version>.apk sans le SDK Android complet.
# Outils (Maven Central) : android.jar (API 16, pour compiler), dalvik-dx (classes.dex), apksig (signature).
# Clé de signature : variables SCORPION_KEYSTORE et SCORPION_KEYSTORE_MDP.
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; RACINE="$ICI/.."
OUTILS="${OUTILS:-$HOME/.cache/scorpion-outils}"; mkdir -p "$OUTILS"
VCODE="${VCODE:-6}"; VNAME="${VNAME:-1.2.3}"
M=https://repo1.maven.org/maven2
dl() { [ -s "$OUTILS/$2" ] || curl -fsSL -o "$OUTILS/$2" "$1"; }
dl $M/com/google/android/android/4.1.1.4/android-4.1.1.4.jar android.jar
dl $M/com/jakewharton/android/repackaged/dalvik-dx/16.0.1/dalvik-dx-16.0.1.jar dx.jar
dl $M/com/android/tools/build/apksig/2.3.0/apksig-2.3.0.jar apksig.jar
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
(cd "$RACINE" && node scripts/build.mjs >/dev/null)
mkdir -p "$T/classes" "$T/signer"
javac -nowarn -Xlint:-options --release 8 -cp "$OUTILS/android.jar" -d "$T/classes" $(find "$ICI/src" -name '*.java')
java -cp "$OUTILS/dx.jar" com.android.dx.command.Main --dex --min-sdk-version=24 --output="$T/classes.dex" "$T/classes"
python3 "$ICI/outils/paquet.py" "$T/classes.dex" "$RACINE/dist/scorpion.html" "$ICI/icone.png" "$T/non-signe.apk" "$VCODE" "$VNAME"
javac -nowarn -cp "$OUTILS/apksig.jar" -d "$T/signer" "$ICI/outils/Signer.java"
java --add-exports java.base/sun.security.x509=ALL-UNNAMED --add-exports java.base/sun.security.pkcs=ALL-UNNAMED --add-exports java.base/sun.security.util=ALL-UNNAMED -cp "$OUTILS/apksig.jar:$T/signer" Signer "$SCORPION_KEYSTORE" "$SCORPION_KEYSTORE_MDP" "$T/non-signe.apk" "$RACINE/dist/scorpion-$VNAME.apk"
