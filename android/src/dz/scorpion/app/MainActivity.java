package dz.scorpion.app;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Parcelable;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import android.os.Bundle;
import android.util.Base64;
import android.view.Window;
import android.webkit.JsPromptResult;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Scorpion pour Android : affiche l'appli (assets/index.html) dans une vue web locale.
 * L'appli ne demande pas la permission INTERNET : Android lui interdit donc toute connexion.
 * Le bouton Partager d'Android (texte) envoie le texte à la page.
 * La page peut ouvrir la feuille de partage (adresse scorpion://partager) pour un signalement :
 * l'utilisateur choisit lui-même l'appli qui reçoit le texte.
 * Fichier Excel (1.2.4) : la page demande, par une question (prompt) que seule cette activité intercepte,
 * d'enregistrer ou d'ouvrir un fichier ; le sélecteur de fichiers d'Android (Storage Access Framework)
 * laisse l'utilisateur choisir l'endroit. Aucune permission de stockage n'est nécessaire.
 */
public class MainActivity extends Activity {
    private WebView vue;
    private String partageEnAttente;
    private boolean pagePrete;
    static final String VERSION = "1.2.4";
    static final String PARTAGER = "scorpion://partager?t=";
    static final String PAGE = "file:///android_asset/";
    static final String TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    static final int DEMANDE_ENREGISTRER = 41, DEMANDE_OUVRIR = 42;
    static final int TAILLE_MAX_FICHIER = 10000000; // 10 Mo, comme la page
    private byte[] fichierAEnregistrer;

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        couleurBarre(0xFF1F3D2B);
        vue = new WebView(this);
        WebSettings r = vue.getSettings();
        r.setJavaScriptEnabled(true);
        r.setDomStorageEnabled(true);
        r.setAllowFileAccess(true); // pour lire assets/index.html uniquement
        r.setAllowContentAccess(false);
        r.setGeolocationEnabled(false);
        r.setSaveFormData(false);
        r.setUserAgentString(r.getUserAgentString() + " ScorpionAndroid/" + VERSION);
        vue.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith(PARTAGER)) {
                    partager(Uri.decode(url.substring(PARTAGER.length())));
                    return true;
                }
                return !url.startsWith(PAGE); // aucune navigation ailleurs
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                pagePrete = true;
                envoyerPartage();
            }
        });
        vue.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsPrompt(WebView v, String url, String message, String valeur, JsPromptResult r) {
                if (url == null || !url.startsWith(PAGE) || message == null || !message.startsWith("scorpion:")) {
                    r.cancel(); // aucune autre question n'est affichée
                    return true;
                }
                r.confirm(demandeFichier(message, valeur) ? "ok" : "non");
                return true;
            }
        });
        setContentView(vue);
        lirePartage(getIntent());
        if (etat != null) vue.restoreState(etat);
        else vue.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onSaveInstanceState(Bundle etat) {
        super.onSaveInstanceState(etat);
        vue.saveState(etat);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        lirePartage(intent);
        envoyerPartage();
    }

    private void lirePartage(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        StringBuilder t = new StringBuilder();
        String sujet = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        CharSequence texte = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (sujet != null) t.append(sujet).append('\n');
        if (texte != null) t.append(texte);
        if (t.length() > 0) partageEnAttente = t.length() > 200000 ? t.substring(0, 200000) : t.toString();
    }

    /** Ouvre la feuille de partage d'Android avec le rapport ; Scorpion lui-même est retiré de la liste. */
    private void partager(String texte) {
        if (texte.length() > 20000) texte = texte.substring(0, 20000);
        Intent envoi = new Intent(Intent.ACTION_SEND);
        envoi.setType("text/plain");
        envoi.putExtra(Intent.EXTRA_SUBJECT, "Scorpion : retour");
        envoi.putExtra(Intent.EXTRA_TEXT, texte);
        Intent choix = Intent.createChooser(envoi, "Envoyer le rapport");
        choix.putExtra("android.intent.extra.EXCLUDE_COMPONENTS", new Parcelable[] { new ComponentName(this, MainActivity.class) });
        try {
            startActivity(choix);
        } catch (Exception ignore) {
        }
    }

    /** scorpion:enregistrer:<nom> (contenu en base64) ou scorpion:ouvrir. */
    private boolean demandeFichier(String message, String valeur) {
        try {
            if (message.startsWith("scorpion:enregistrer:")) {
                String nom = message.substring("scorpion:enregistrer:".length()).replaceAll("[^A-Za-z0-9._-]", "");
                if (!nom.endsWith(".xlsx") || nom.length() > 80) nom = "scorpion.xlsx";
                if (valeur == null || valeur.length() > TAILLE_MAX_FICHIER * 2) return false;
                fichierAEnregistrer = Base64.decode(valeur, Base64.DEFAULT);
                Intent i = new Intent("android.intent.action.CREATE_DOCUMENT"); // Intent.ACTION_CREATE_DOCUMENT (API 19)
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(TYPE_XLSX);
                i.putExtra("android.intent.extra.TITLE", nom); // Intent.EXTRA_TITLE
                startActivityForResult(i, DEMANDE_ENREGISTRER);
                return true;
            }
            if (message.equals("scorpion:ouvrir")) {
                Intent i = new Intent("android.intent.action.OPEN_DOCUMENT"); // Intent.ACTION_OPEN_DOCUMENT (API 19)
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*"); // certains gestionnaires de fichiers ne marquent pas les .xlsx : la page vérifie le contenu
                i.putExtra("android.intent.extra.MIME_TYPES", new String[] { TYPE_XLSX, "application/octet-stream", "application/zip" });
                startActivityForResult(i, DEMANDE_OUVRIR);
                return true;
            }
        } catch (Exception e) {
            fichierAEnregistrer = null;
        }
        return false;
    }

    @Override
    protected void onActivityResult(int demande, int resultat, Intent donnees) {
        super.onActivityResult(demande, resultat, donnees);
        Uri uri = resultat == RESULT_OK && donnees != null ? donnees.getData() : null;
        if (demande == DEMANDE_ENREGISTRER) {
            byte[] octets = fichierAEnregistrer;
            fichierAEnregistrer = null;
            boolean ok = false;
            if (uri != null && octets != null) {
                OutputStream sortie = null;
                try {
                    sortie = getContentResolver().openOutputStream(uri, "wt");
                    sortie.write(octets);
                    ok = true;
                } catch (Exception ignore) {
                } finally {
                    try { if (sortie != null) sortie.close(); } catch (Exception ignore) { ok = false; }
                }
            }
            appelerPage("window.scorpionFichierEnregistre && window.scorpionFichierEnregistre(" + ok + ")");
        } else if (demande == DEMANDE_OUVRIR) {
            String reponse = "\"\"";
            if (uri != null) {
                InputStream entree = null;
                try {
                    entree = getContentResolver().openInputStream(uri);
                    ByteArrayOutputStream lu = new ByteArrayOutputStream();
                    byte[] tampon = new byte[65536];
                    int n;
                    while ((n = entree.read(tampon)) > 0) {
                        lu.write(tampon, 0, n);
                        if (lu.size() > TAILLE_MAX_FICHIER) break;
                    }
                    reponse = lu.size() > TAILLE_MAX_FICHIER ? "\"trop-grand\"" : chaineJs(Base64.encodeToString(lu.toByteArray(), Base64.NO_WRAP));
                } catch (Exception e) {
                    reponse = "null";
                } finally {
                    try { if (entree != null) entree.close(); } catch (Exception ignore) { }
                }
            }
            appelerPage("window.scorpionFichierRecu && window.scorpionFichierRecu(" + reponse + ")");
        }
    }

    private void appelerPage(String js) {
        try { // evaluateJavascript (Android 4.4+) ne modifie pas le texte, contrairement à loadUrl
            vue.getClass().getMethod("evaluateJavascript", String.class, android.webkit.ValueCallback.class).invoke(vue, js, null);
        } catch (Exception e) {
            vue.loadUrl("javascript:" + js);
        }
    }

    private void envoyerPartage() {
        if (!pagePrete || partageEnAttente == null) return;
        String js = "window.scorpionPartage && window.scorpionPartage(" + chaineJs(partageEnAttente) + ")";
        partageEnAttente = null;
        appelerPage(js);
    }

    /** Texte → chaîne JavaScript sûre (tout caractère spécial est échappé en \\uXXXX). */
    static String chaineJs(String s) {
        StringBuilder b = new StringBuilder(s.length() + 16).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= 0x20 && c < 0x7f && c != '"' && c != '\\' && c != '<' && c != '>') b.append(c);
            else b.append(String.format("\\u%04x", (int) c));
        }
        return b.append('"').toString();
    }

    private void couleurBarre(int couleur) {
        try { // Android 5 et plus
            Window w = getWindow();
            w.getClass().getMethod("setStatusBarColor", int.class).invoke(w, couleur);
        } catch (Exception ignore) {
        }
    }
}
