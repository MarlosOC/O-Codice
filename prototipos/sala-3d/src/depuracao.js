// Modo de depuração: contador de FPS e tempo por quadro.
// Liga com ?depurar na URL ou com a tecla F2.

export function criarDepuracao(renderer) {
  const el = document.createElement('div');
  el.id = 'depuracao';
  document.body.appendChild(el);
  let ligado = new URLSearchParams(location.search).has('depurar');
  let quadros = 0;
  let acumulado = 0;
  let pior = 0;
  const mostrar = () => (el.style.display = ligado ? 'block' : 'none');
  mostrar();

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F2') {
      ligado = !ligado;
      mostrar();
      e.preventDefault();
    }
  });

  return {
    get ligado() {
      return ligado;
    },
    quadro(dt) {
      quadros++;
      acumulado += dt;
      pior = Math.max(pior, dt);
      if (acumulado >= 0.5) {
        const fps = quadros / acumulado;
        if (ligado) {
          const info = renderer.info.render;
          el.textContent =
            `${fps.toFixed(0)} FPS · ${((acumulado / quadros) * 1000).toFixed(1)} ms ` +
            `(pior ${(pior * 1000).toFixed(1)}) · ${info.calls} draw calls · ${(info.triangles / 1000).toFixed(0)}k tri`;
        }
        window.__sala && (window.__sala.fps = fps);
        quadros = 0;
        acumulado = 0;
        pior = 0;
      }
    },
  };
}
