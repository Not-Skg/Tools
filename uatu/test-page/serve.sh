#!/bin/bash
# Lance la page de test Uatu sur http://localhost:8765/
cd "$(dirname "$0")"
echo "Page de test Uatu : http://localhost:8765/"
exec python3 -m http.server 8765 --bind 127.0.0.1
