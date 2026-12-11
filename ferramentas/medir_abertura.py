"""Mede o tempo de abertura de um .exe do Códice (do clique até a janela aparecer).

    .venv\\Scripts\\python ferramentas\\medir_abertura.py caminho\\do\\CodiceDaCampanha.exe [--vezes 5]

Cada abertura usa um APPDATA temporário (nunca os dados reais) e o autoteste do app
(CODICE_AUTOTESTE), que grava o instante em que a janela apareceu e fecha sozinho. A primeira
abertura só aquece o cache do disco e não entra na conta. O tempo inclui a extração do arquivo
único para a pasta temporária, que o "aberto_em_s" do autoteste não vê.
"""

import argparse
import json
import os
import statistics
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import exemplo_da_sala  # noqa: E402


def abrir_uma_vez(exe, extra_env=None, limite=120):
    with tempfile.TemporaryDirectory(prefix="codice_medida_") as tmp:
        appdata = os.path.join(tmp, "appdata")
        pasta = os.path.join(tmp, "autoteste")
        os.makedirs(appdata)
        exemplo_da_sala.gravar(appdata, "eras")   # a sala com as oito eras do exemplo
        env = dict(os.environ, APPDATA=appdata, CODICE_AUTOTESTE=pasta, **(extra_env or {}))
        inicio = time.time()
        proc = subprocess.Popen([exe], env=env)
        try:
            proc.wait(timeout=limite)
        except subprocess.TimeoutExpired:
            proc.kill()
            raise
        with open(os.path.join(pasta, "autoteste.json"), encoding="utf-8") as f:
            rel = json.load(f)
        rel["abertura_total_s"] = round(rel["aberto_em_epoch"] - inicio, 2)
        rel["processo_total_s"] = round(time.time() - inicio, 2)
        return rel


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("exe")
    ap.add_argument("--vezes", type=int, default=5)
    args = ap.parse_args()
    exe = os.path.abspath(args.exe)
    print(f"{exe}: {os.path.getsize(exe) / 1e6:.1f} MB")
    abrir_uma_vez(exe)   # aquece o cache do disco
    totais, python = [], []
    for i in range(args.vezes):
        rel = abrir_uma_vez(exe)
        totais.append(rel["abertura_total_s"])
        python.append(rel["aberto_em_s"])
        print(f"  {i + 1}: janela em {rel['abertura_total_s']:.2f} s (Python: {rel['aberto_em_s']:.2f} s)")
    print(f"mediana: janela em {statistics.median(totais):.2f} s, "
          f"das quais {statistics.median(python):.2f} s depois que o Python começou")


if __name__ == "__main__":
    main()
