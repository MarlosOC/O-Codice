"""Testes da interface ANTIGA (legacy/interface_qt). Não rodam com o `pytest` de sempre (que só
olha tests/); rode à parte:  .venv\\Scripts\\python -m pytest legacy\\interface_qt\\tests

As mesmas proteções de tests/conftest.py: APPDATA numa pasta temporária em todo teste e o
Ollama numa porta fechada."""

import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
for p in (RAIZ, os.path.join(RAIZ, "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)
# legacy/ no fim: legacy/codice.py (o app Tkinter) não pode esconder o pacote codice
if os.path.join(RAIZ, "legacy") not in sys.path:
    sys.path.append(os.path.join(RAIZ, "legacy"))

with open(os.path.join(RAIZ, "tests", "conftest.py"), encoding="utf-8") as _f:
    exec(compile(_f.read(), "tests/conftest.py", "exec"))
