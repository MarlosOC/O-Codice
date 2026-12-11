"""Shaders GLSL 3.30 da Teia do Destino.

Tudo é desenhado em coordenadas de tela (pixels, origem no canto de cima à esquerda):
a projeção 3D é feita na CPU (numpy), que também precisa dela para o clique e os nomes.
Nós, linhas, pulsos e poeira são quadriláteros instanciados com mistura aditiva.
"""

# ---------------------------------------------------------------------------
# Sprites (nós, pulsos, poeira): núcleo brilhante + halo suave
# ---------------------------------------------------------------------------

SPRITE_VS = """
#version 330
in vec2 in_canto;          // canto do quadrado unitário (-1..1)
in vec2 in_centro;         // por instância: centro em pixels
in float in_raio;          // raio do núcleo em pixels
in vec4 in_cor;            // rgb + intensidade
in float in_desfoque;      // 0 = nítido (em foco) .. 1 = bem fora de foco
uniform vec2 u_tela;
out vec2 v_uv;
out vec4 v_cor;
out float v_desfoque;
void main() {
    float alcance = 3.4 + in_desfoque * 1.6;          // o quadrado cobre o halo
    vec2 p = in_centro + in_canto * in_raio * alcance;
    gl_Position = vec4(p.x / u_tela.x * 2.0 - 1.0, 1.0 - p.y / u_tela.y * 2.0, 0.0, 1.0);
    v_uv = in_canto * alcance;                        // em unidades de raio
    v_cor = in_cor;
    v_desfoque = in_desfoque;
}
"""

SPRITE_FS = """
#version 330
in vec2 v_uv;
in vec4 v_cor;
in float v_desfoque;
out vec4 f_cor;
void main() {
    float r = length(v_uv);
    float suave = mix(0.10, 0.85, v_desfoque);         // fora de foco: borda mais macia
    float nucleo = 1.0 - smoothstep(1.0 - suave, 1.0 + suave, r);
    float centro = exp(-r * r * mix(3.0, 1.2, v_desfoque));
    float halo = exp(-r * r * 0.45) * 0.42 + exp(-r * 1.15) * 0.22;
    vec3 c = v_cor.rgb;
    vec3 quente = mix(c, vec3(1.0), 0.6);              // núcleo puxando para o branco
    vec3 cor = c * nucleo * 0.75 + quente * centro * 0.85 + c * halo;
    f_cor = vec4(cor * v_cor.a, 1.0);
}
"""

# ---------------------------------------------------------------------------
# Linhas com espessura e borda suave (o core profile não tem glLineWidth > 1)
# ---------------------------------------------------------------------------

LINHA_VS = """
#version 330
in vec2 in_canto;          // x: 0..1 ao longo da linha, y: -1..1 de lado a lado
in vec2 in_p0;
in vec2 in_p1;
in float in_largura;       // pixels
in vec4 in_cor;            // rgb + intensidade
in float in_desfoque;
uniform vec2 u_tela;
out float v_lado;
out float v_meia;
out vec4 v_cor;
out float v_desfoque;
void main() {
    vec2 d = in_p1 - in_p0;
    float comp = max(length(d), 0.001);
    vec2 normal = vec2(-d.y, d.x) / comp;
    float meia = in_largura * 0.5;
    float margem = meia + 1.5 + in_desfoque * 3.0;
    vec2 p = in_p0 + d * in_canto.x + normal * in_canto.y * margem;
    gl_Position = vec4(p.x / u_tela.x * 2.0 - 1.0, 1.0 - p.y / u_tela.y * 2.0, 0.0, 1.0);
    v_lado = in_canto.y * margem;
    v_meia = meia;
    v_cor = in_cor;
    v_desfoque = in_desfoque;
}
"""

LINHA_FS = """
#version 330
in float v_lado;
in float v_meia;
in vec4 v_cor;
in float v_desfoque;
out vec4 f_cor;
void main() {
    float suave = 0.8 + v_desfoque * 3.0;
    float a = 1.0 - smoothstep(v_meia - suave * 0.5, v_meia + suave, abs(v_lado));
    f_cor = vec4(v_cor.rgb * v_cor.a * a, 1.0);
}
"""

# ---------------------------------------------------------------------------
# Pós-processamento: brilho -> desfoque gaussiano (ping-pong) -> composição
# ---------------------------------------------------------------------------

TELA_VS = """
#version 330
in vec2 in_pos;
out vec2 v_uv;
void main() {
    v_uv = in_pos * 0.5 + 0.5;
    gl_Position = vec4(in_pos, 0.0, 1.0);
}
"""

BRILHO_FS = """
#version 330
in vec2 v_uv;
uniform sampler2D u_cena;
uniform float u_limiar;
out vec4 f_cor;
void main() {
    vec3 c = texture(u_cena, v_uv).rgb;
    float l = max(c.r, max(c.g, c.b));
    f_cor = vec4(c * smoothstep(u_limiar, u_limiar + 0.35, l), 1.0);
}
"""

DESFOQUE_FS = """
#version 330
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_passo;      // (1/largura, 0) ou (0, 1/altura), já multiplicado pelo espalhamento
out vec4 f_cor;
const float PESOS[5] = float[](0.2270270270, 0.1945945946, 0.1216216216, 0.0540540541, 0.0162162162);
void main() {
    vec3 soma = texture(u_tex, v_uv).rgb * PESOS[0];
    for (int i = 1; i < 5; i++) {
        soma += texture(u_tex, v_uv + u_passo * float(i)).rgb * PESOS[i];
        soma += texture(u_tex, v_uv - u_passo * float(i)).rgb * PESOS[i];
    }
    f_cor = vec4(soma, 1.0);
}
"""

COMPOSICAO_FS = """
#version 330
in vec2 v_uv;
uniform sampler2D u_cena;
uniform sampler2D u_bloom;
uniform vec3 u_fundo;
uniform float u_forca_bloom;
uniform float u_aspecto;   // largura / altura
out vec4 f_cor;
vec3 tonemap(vec3 x) {     // curva suave (ACES aproximada): o brilho satura sem estourar
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
    vec3 luz = texture(u_cena, v_uv).rgb + texture(u_bloom, v_uv).rgb * u_forca_bloom;
    vec2 q = (v_uv - 0.5) * vec2(u_aspecto, 1.0);
    float vinheta = mix(0.55, 1.0, smoothstep(1.05, 0.25, length(q)));
    vec3 cor = u_fundo * vinheta + tonemap(luz) * mix(0.8, 1.0, vinheta);
    f_cor = vec4(cor, 1.0);
}
"""
