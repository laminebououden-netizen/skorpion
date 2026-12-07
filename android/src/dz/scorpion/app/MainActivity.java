package dz.scorpion.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.Window;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Scorpion pour Android : affiche l'appli (assets/index.html) dans une vue web locale.
 * L'appli ne demande pas la permission INTERNET : Android lui interdit donc toute connexion.
 * Le bouton Partager d'Android (texte) envoie le texte à la page.
 */
public class MainActivity extends Activity {
    private WebView vue;
    private String partageEnAttente;
    private boolean pagePrete;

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
        vue.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !url.startsWith("file:///android_asset/"); // aucune navigation ailleurs
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                pagePrete = true;
                envoyerPartage();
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

    private void envoyerPartage() {
        if (!pagePrete || partageEnAttente == null) return;
        String js = "window.scorpionPartage && window.scorpionPartage(" + chaineJs(partageEnAttente) + ")";
        partageEnAttente = null;
        try { // evaluateJavascript (Android 4.4+) ne modifie pas le texte, contrairement à loadUrl
            vue.getClass().getMethod("evaluateJavascript", String.class, android.webkit.ValueCallback.class).invoke(vue, js, null);
        } catch (Exception e) {
            vue.loadUrl("javascript:" + js);
        }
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
