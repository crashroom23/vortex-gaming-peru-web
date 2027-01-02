#!/bin/sh
# Run with JDK 17+ (single source launcher); no Android SDK required.
set -eu
root="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
python3 - "$root" "$temp" <<'PY'
from pathlib import Path
import sys
root,tmp=map(Path,sys.argv[1:])
src=(root/'android-receiver/app/src/main/java/store/vortexperu/receiver/ReceiptParser.java').read_text()
tests=r'''
    public static void main(String[] args) {
        expect("Carlos Pérez te yapeó S/ 10.42\nCódigo de seguridad: 042", true, 1042);
        expect("¡Álvaro te yapeó S/ 2,50!\nCódigo de seguridad: 007", true, 250);
        expect("Recibiste S/ 20.01 de Carlos\nCódigo de seguridad: 000", true, 2001);
        expect("Carlos te yapeó S/ 10.123\nCódigo de seguridad: 042", false, 0);
        expect("Carlos te yapeó S/ 10.42\nCódigo de aprobación: 042", false, 0);
        expect("Código de seguridad: 042", false, 0);
        expect("Carlos te yapeó S/ 10.42\nCódigo de seguridad: 123456", false, 0);
        expect("Carlos te yapeó S/ 10.42\nCódigo de seguridad: 042\nCódigo de seguridad: 777", false, 0);
        expect("Yapeaste a Carlos S/ 10.42\nCódigo de seguridad: 042", false, 0);
        expect("Carlos te yapeó S/ 10.42", false, 0);
        System.out.println("10 casos sintéticos del parser correctos.");
    }
    private static void expect(String text, boolean accepted, int cents) {
        Receipt r=parse(text);
        if ((r!=null)!=accepted || (r!=null && r.cents()!=cents))throw new AssertionError("Parser result mismatch");
    }
'''
(tmp/'ReceiptParser.java').write_text(src[:src.rfind('}')]+tests+'\n}')
PY
java "$temp/ReceiptParser.java"
