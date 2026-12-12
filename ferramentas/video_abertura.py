"""Grava a tela de abertura (a constelação do emblema) dentro do app, quadro a quadro.

    .venv\\Scripts\\python ferramentas\\video_abertura.py [--saida pasta] [--qps 30] [--pronta 4.4]

APPDATA temporário com os dados de exemplo (ferramentas/exemplo_da_sala.py): os dados reais
nunca são tocados. A página abre com ?abertura=video: a animação não anda sozinha, e cada
instante é desenhado por window.__abertura.desenharEm(t) e fotografado com QWidget.grab()
(nunca a tela). A sala fica "pronta" no instante --pronta (antes dele, a constelação completa
respira). Depois do fim, mais meio segundo da biblioteca. O ffmpeg junta os quadros em
abertura.mp4 e abertura.gif.
"""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=os.path.join(RAIZ, "prototipos", "sala-3d", "capturas"))
    ap.add_argument("--qps", type=int, default=30)
    ap.add_argument("--pronta", type=float, default=4.4, help="instante (s) em que a sala conta como pronta")
    ap.add_argument("--largura", type=int, default=1280)
    ap.add_argument("--altura", type=int, default=720)
    args = ap.parse_args()
    os.makedirs(args.saida, exist_ok=True)

    tmp = tempfile.mkdtemp(prefix="codice_video_abertura_")
    os.environ["APPDATA"] = os.path.join(tmp, "appdata")
    os.makedirs(os.environ["APPDATA"])
    quadros = os.path.join(tmp, "quadros")
    os.makedirs(quadros)
    sys.path.insert(0, os.path.join(RAIZ, "ferramentas"))
    import exemplo_da_sala
    exemplo_da_sala.gravar(os.environ["APPDATA"], "eras")
    os.environ.pop("CODICE_SEM_SALA", None)
    os.environ["CODICE_SALA_QUERY"] = "abertura=video"
    sys.path.insert(0, RAIZ)
    from codice.app import criar_aplicacao
    app = criar_aplicacao([])
    from PySide6.QtCore import QTimer

    from codice.sala.janela import JanelaSala
    j = JanelaSala()
    j.show()
    s = j.cena
    j.resize(j.width() + args.largura - s.vista.width(), j.height() + args.altura - s.vista.height())

    passo = 1 / args.qps
    estado = {"t": 0.0, "n": 0, "fim": None}

    def esperar(cond, fn, tentativas=0):
        s.pagina.runJavaScript(f"!!({cond})", 0, lambda ok: fn() if ok or tentativas >= 240 else
                               QTimer.singleShot(250, lambda: esperar(cond, fn, tentativas + 1)))

    def foto():
        j.grab().save(os.path.join(quadros, f"q{estado['n']:05d}.png"))
        estado["n"] += 1

    def quadro():
        t = estado["t"]
        if estado["fim"] is not None and t > estado["fim"] + 0.5:
            juntar()
            return
        if estado["fim"] is None:
            pronta = "true" if t >= args.pronta else "false"
            s.pagina.runJavaScript(
                f"window.__abertura.desenharEm({t:.4f}, {{ pronta: {pronta} }}).then((f) => (window.__faseVideo = f)); 1")
        # o quadro chega ao compositor; depois do fim, a sala segue no relógio dela
        QTimer.singleShot(70, depois_do_quadro)

    def depois_do_quadro():
        foto()
        s.pagina.runJavaScript("window.__faseVideo || ''", 0, avancar)

    def avancar(fase):
        if fase == "fim" and estado["fim"] is None:
            estado["fim"] = estado["t"]
        estado["t"] += passo
        quadro()

    def juntar():
        j.close()
        ffmpeg = shutil.which("ffmpeg") or os.environ.get("FFMPEG")
        if not ffmpeg:
            print("ffmpeg não encontrado: os quadros ficaram em", quadros)
            app.quit()
            return
        entrada = ["-framerate", str(args.qps), "-i", os.path.join(quadros, "q%05d.png")]
        mp4 = os.path.join(args.saida, "abertura.mp4")
        gif = os.path.join(args.saida, "abertura.gif")
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", *entrada, "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-crf", "20", "-preset", "slow", "-movflags", "+faststart", mp4], check=True)
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", *entrada, "-vf",
                        "fps=15,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];"
                        "[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", gif], check=True)
        print(mp4)
        print(gif)
        print(f"{estado['n']} quadros; a abertura terminou em {estado['fim']:.2f} s")
        app.quit()

    # a sala de pé (atrás do escuro) e a abertura esperando os instantes
    esperar("window.__sala?.pronta && window.__abertura?.desenharEm", lambda: QTimer.singleShot(800, quadro))
    app.exec()


if __name__ == "__main__":
    main()
