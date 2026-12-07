import com.android.apksig.ApkSigner;
import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Collections;

/** Signe l'APK (signature v2, Android 7.0 et plus) avec apksig. Usage : Signer <keystore.p12> <motdepasse> <entrée.apk> <sortie.apk> */
public class Signer {
    public static void main(String[] a) throws Exception {
        KeyStore ks = KeyStore.getInstance("PKCS12");
        try (FileInputStream in = new FileInputStream(a[0])) { ks.load(in, a[1].toCharArray()); }
        String alias = ks.aliases().nextElement();
        PrivateKey cle = (PrivateKey) ks.getKey(alias, a[1].toCharArray());
        X509Certificate cert = (X509Certificate) ks.getCertificate(alias);
        ApkSigner.SignerConfig conf = new ApkSigner.SignerConfig.Builder("scorpion", cle, Collections.singletonList(cert)).build();
        new ApkSigner.Builder(Collections.singletonList(conf))
            .setInputApk(new File(a[2])).setOutputApk(new File(a[3]))
            .setV1SigningEnabled(false).setV2SigningEnabled(true) // v2 suffit : Android 7.0 et plus
            .build().sign();
        System.out.println("APK signe : " + a[3]);
    }
}
