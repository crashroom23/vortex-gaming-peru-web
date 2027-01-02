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
src=(root/'android-receiver-live/app/src/main/java/store/vortexperu/receiver/ReceiptParser.java').read_text()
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
        expectExact("Ana Car* te envió un pago por S/ 1.27. El cód. de seguridad es: 039", "Ana", 127, "039");
        expectExact("Confirmación de Pago\nEduardo Ram* te envió un pago por S/ 5. El cód. de seguridad es: 810", "Eduardo", 500, "810");
        expectExact("Lucía Pér* te envió un pago por S/ 12,43. El\ncód. de seguridad es: 000", "Lucía", 1243, "000");
        expectExact("Ana Del Río* te envió un pago por S/ 4.01. El código de seguridad es: 123", "Ana", 401, "123");
        expect("Ana Car* te envió un pago por S/ 1.27. El cód. de seguridad es: 039555", false, 0);
        expect("Ana Car* te envió un pago por S/ 1.27. El cód. de seguridad es: •••", false, 0);
        expect("Ana Car* te envió un pago por S/ 1.27.", false, 0);
        expect("Enviaste un pago a Ana por S/ 1.27. El cód. de seguridad es: 039", false, 0);
        expect("Ana Car* te envió un pago por S/ 1.27. El cód. de seguridad es: 039\nCódigo de seguridad: 111", false, 0);
        expect("Ana Car* te envió un pago por S/ 1.27. El cód. de seguridad es: 039\nAna Car* te envió un pago por S/ 1.28. El cód. de seguridad es: 040", false, 0);
        expect("Ana Car* te envió un pago por S/ 1.270. El cód. de seguridad es: 039", false, 0);
        expect("Ana Car* te envió un pago por S/ 1.27. El cód. de aprobación es: 039", false, 0);
        System.out.println("22 casos sintéticos del parser correctos.");
    }
    private static void expectExact(String text,String firstName,int cents,String code) {
        Receipt r=parse(text);
        if(r==null || !r.firstName().equals(firstName) || r.cents()!=cents || !r.code().equals(code))throw new AssertionError("Expected exact receipt");
    }
    private static void expect(String text, boolean accepted, int cents) {
        Receipt r=parse(text);
        if ((r!=null)!=accepted || (r!=null && r.cents()!=cents))throw new AssertionError("Parser result mismatch");
    }
'''
(tmp/'ReceiptParser.java').write_text(src[:src.rfind('}')]+tests+'\n}')
PY
java "$temp/ReceiptParser.java"
