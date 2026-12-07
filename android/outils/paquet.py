#!/usr/bin/env python3
"""Fabrique un APK Scorpion sans le SDK Android : écrit le manifeste binaire (AXML),
la table de ressources (resources.arsc, une seule icône) et assemble le zip aligné.
Usage : paquet.py <classes.dex> <index.html> <icone.png> <sortie.apk> <versionCode> <versionName>
"""
import struct, sys, zipfile

ANDROID_NS = 'http://schemas.android.com/apk/res/android'
ATTR = {  # identifiants des attributs Android (android.R.attr)
    'theme': 0x01010000, 'label': 0x01010001, 'icon': 0x01010002, 'name': 0x01010003,
    'exported': 0x01010010, 'configChanges': 0x0101001f, 'mimeType': 0x01010026,
    'minSdkVersion': 0x0101020c, 'versionCode': 0x0101021b, 'versionName': 0x0101021c,
    'windowSoftInputMode': 0x0101022b, 'targetSdkVersion': 0x01010270, 'allowBackup': 0x01010280,
}
T_REF, T_STRING, T_INT, T_HEX, T_BOOL = 0x01, 0x03, 0x10, 0x11, 0x12
ICONE = 0x7f010000


def pool(chaines):
    """Bloc de chaînes UTF-16."""
    offs, data = [], b''
    for s in chaines:
        offs.append(len(data))
        u = s.encode('utf-16-le')
        data += struct.pack('<H', len(s)) + u + b'\0\0'
    data += b'\0' * (-len(data) % 4)
    debut = 28 + 4 * len(chaines)
    corps = b''.join(struct.pack('<I', o) for o in offs) + data
    return struct.pack('<HHIIIIII', 0x0001, 28, 28 + len(corps), len(chaines), 0, 0, debut, 0) + corps


def manifeste(version_code, version_name):
    # (élément, [(attribut, type, valeur)], enfants)
    activite = ('activity', [
        ('name', T_STRING, 'dz.scorpion.app.MainActivity'), ('exported', T_BOOL, True),
        ('configChanges', T_HEX, 0x04a0), ('windowSoftInputMode', T_HEX, 0x10)], [
        ('intent-filter', [], [('action', [('name', T_STRING, 'android.intent.action.MAIN')], []),
                               ('category', [('name', T_STRING, 'android.intent.category.LAUNCHER')], [])]),
        ('intent-filter', [], [('action', [('name', T_STRING, 'android.intent.action.SEND')], []),
                               ('category', [('name', T_STRING, 'android.intent.category.DEFAULT')], []),
                               ('data', [('mimeType', T_STRING, 'text/plain')], [])]),
    ])
    racine = ('manifest', [('versionCode', T_INT, version_code), ('versionName', T_STRING, version_name),
                           ('package', T_STRING, 'dz.scorpion.app')], [
        ('uses-sdk', [('minSdkVersion', T_INT, 24), ('targetSdkVersion', T_INT, 34)], []),
        ('application', [('label', T_STRING, 'Scorpion'), ('icon', T_REF, ICONE),
                         ('allowBackup', T_BOOL, False)], [activite]),
    ])
    # Les noms d'attributs Android d'abord (dans l'ordre de la table des identifiants), puis le reste.
    noms_attr = sorted({a for a in ATTR}, key=lambda a: ATTR[a])
    autres = []

    def collecter(el):
        nom, attrs, enfants = el
        for a, t, v in attrs:
            if a not in ATTR and a not in autres: autres.append(a)
            if t == T_STRING and v not in autres: autres.append(v)
        if nom not in autres: autres.append(nom)
        for e in enfants: collecter(e)
    collecter(racine)
    chaines = noms_attr + [s for s in ['android', ANDROID_NS] + autres if s not in noms_attr]
    idx = {s: i for i, s in enumerate(chaines)}
    out = pool(chaines)
    carte = b''.join(struct.pack('<I', ATTR[a]) for a in noms_attr)
    out += struct.pack('<HHI', 0x0180, 8, 8 + len(carte)) + carte
    out += struct.pack('<HHIIIII', 0x0100, 16, 24, 1, 0xffffffff, idx['android'], idx[ANDROID_NS])
    NONE = 0xffffffff

    def ecrire(el):
        nonlocal out
        nom, attrs, enfants = el
        # tri par identifiant de ressource, comme aapt
        attrs = sorted(attrs, key=lambda x: ATTR.get(x[0], 0x7fffffff))
        corps = b''
        for a, t, v in attrs:
            ns = idx[ANDROID_NS] if a in ATTR else NONE
            if t == T_STRING: brut, data = idx[v], idx[v]
            elif t == T_BOOL: brut, data = NONE, 0xffffffff if v else 0
            else: brut, data = NONE, v
            corps += struct.pack('<IIIHBBI', ns, idx[a], brut, 8, 0, t, data)
        taille = 16 + 20 + len(corps)
        out += struct.pack('<HHIII', 0x0102, 16, taille, 1, NONE)
        out += struct.pack('<IIHHHHHH', NONE, idx[nom], 20, 20, len(attrs), 0, 0, 0) + corps
        for e in enfants: ecrire(e)
        out += struct.pack('<HHIIIII', 0x0103, 16, 24, 1, NONE, NONE, idx[nom])
    ecrire(racine)
    out += struct.pack('<HHIIIII', 0x0101, 16, 24, 1, NONE, idx['android'], idx[ANDROID_NS])
    return struct.pack('<HHI', 0x0003, 8, 8 + len(out)) + out


def table_ressources():
    valeurs = pool(['res/drawable-nodpi-v4/icon.png'])
    types = pool(['drawable'])
    cles = pool(['icon'])
    spec = struct.pack('<HHIBBHI', 0x0202, 16, 20, 1, 0, 0, 1) + struct.pack('<I', 0)
    config = struct.pack('<I', 64) + bytearray(60)
    config = bytearray(config)
    struct.pack_into('<H', config, 14, 0xffff)  # densité : nodpi (pas de mise à l'échelle)
    struct.pack_into('<H', config, 24, 4)  # sdkVersion v4
    entree = struct.pack('<HHI', 8, 0, 0) + struct.pack('<HBBI', 8, 0, T_STRING, 0)
    entete_type = 20 + 64
    debut_entrees = entete_type + 4
    typ = struct.pack('<HHIBBHII', 0x0201, entete_type, debut_entrees + len(entree), 1, 0, 0, 1, debut_entrees) + bytes(config) + struct.pack('<I', 0) + entree
    nom = 'dz.scorpion.app'.encode('utf-16-le').ljust(256, b'\0')
    entete_pkg = 288
    off_types = entete_pkg
    off_cles = entete_pkg + len(types)
    corps = types + cles + spec + typ
    pkg = struct.pack('<HHII', 0x0200, entete_pkg, entete_pkg + len(corps), 0x7f) + nom + struct.pack('<IIIII', off_types, 1, off_cles, 1, 0) + corps
    corps_table = valeurs + pkg
    return struct.pack('<HHII', 0x0002, 12, 12 + len(corps_table), 1) + corps_table


def zip_aligne(sortie, fichiers):
    """Fichiers non compressés alignés sur 4 octets (exigé pour resources.arsc depuis Android 11)."""
    with zipfile.ZipFile(sortie, 'w') as z:
        for nom, data, compresse in fichiers:
            info = zipfile.ZipInfo(nom, date_time=(2026, 12, 7, 0, 0, 0))
            if compresse:
                info.compress_type = zipfile.ZIP_DEFLATED
            else:
                info.compress_type = zipfile.ZIP_STORED
                pos = z.fp.tell() + 30 + len(nom.encode())
                info.extra = b'\0' * (-pos % 4)
            z.writestr(info, data)


if __name__ == '__main__':
    dex, html, png, sortie, vcode, vname = sys.argv[1:7]
    zip_aligne(sortie, [
        ('AndroidManifest.xml', manifeste(int(vcode), vname), True),
        ('classes.dex', open(dex, 'rb').read(), True),
        ('resources.arsc', table_ressources(), False),
        ('res/drawable-nodpi-v4/icon.png', open(png, 'rb').read(), False),
        ('assets/index.html', open(html, 'rb').read(), True),
    ])
    print('APK non signé :', sortie)
