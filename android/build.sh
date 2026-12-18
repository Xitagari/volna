set -eu
cd "$(dirname "$0")"
sdk=../sdk
bt=$sdk/android-15
jar=$sdk/android-35/android.jar
src=.
mkdir -p classes dex assets
cp ../Volna.html assets/
java -jar $sdk/ecj.jar -nowarn -1.8 -proc:none -bootclasspath "$jar:$bt/core-lambda-stubs.jar" -d classes "$src/MainActivity.java"
"$bt/d8" --min-api 26 --lib "$jar" --output dex classes/app/volnamusic/player/*.class
"$bt/aapt2" compile --dir "$src/res" -o res.zip
"$bt/aapt2" link -I "$jar" --manifest "$src/AndroidManifest.xml" -A assets -o base.apk res.zip
(cd dex && zip -q -0 ../base.apk classes.dex)
"$bt/zipalign" -f -p 4 base.apk aligned.apk
if ! test -f signing.p12; then
 umask 077
 openssl rand -hex 30 >pass
 keytool -genkeypair -keystore signing.p12 -storepass:file pass -alias volna -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Volna Local'
fi
"$bt/apksigner" sign --ks signing.p12 --ks-pass file:pass --out Volna.apk aligned.apk
"$bt/apksigner" verify --verbose Volna.apk
"$bt/aapt" dump badging Volna.apk|head -9
