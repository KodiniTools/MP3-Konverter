#!/bin/sh
# Test-Stub: kopiert die Eingabe (-i <in>) auf die Zieldatei (letztes Argument).
# Beginnt die Eingabe mit "KAPUTT", meldet er wie ffmpeg einen Lesefehler;
# mit "LANGSAM" wartet er 5 s vor dem Kopieren (für den Abbruch-Test).
in=""; prev=""; out=""
for a in "$@"; do
  [ "$prev" = "-i" ] && in="$a"
  prev="$a"; out="$a"
done
case "$(head -c 7 "$in")" in
  KAPUTT*)
    echo "ffmpeg version stub" >&2
    echo "Error opening input file $in." >&2
    echo "Error opening input files: Invalid data found when processing input" >&2
    exit 1 ;;
  LANGSAM)
    sleep 5 ;;
esac
cp "$in" "$out"
