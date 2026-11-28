// Parede Maluca - gerador de DADOS SINTÉTICOS (feitos pelo computador, não pela webcam).
//
// Para cada pose, cria várias "pessoas virtuais" a partir do molde da pose (js/poses.js):
// cada pessoa tem ombros, braços e pernas de tamanhos diferentes, fica um pouco inclinada ou
// virada de lado e treme um pouquinho a cada quadro, como numa gravação de verdade.
// Cada pessoa virtual = uma "sessão" (id começando com "sint-"), igual às gravações do Laboratório.
//
// Serve para a rede já sair funcionando. Para o evento, o ideal é MISTURAR com gravações reais
// da webcam (no Laboratório) e treinar de novo: gente de verdade é bem mais variada que isso.
//
// Uso (precisa do Node.js):   node ferramentas/gerar_dados_sinteticos.mjs
// Saída: modelo/parede-maluca-dados.json
import { writeFileSync } from 'node:fs';
import { POSES, PONTOS, extrairCaracteristicas } from '../js/poses.js';

const SESSOES_POR_POSE = 10, QUADROS_POR_SESSAO = 45;

// gerador aleatório com semente (o arquivo sai igual toda vez que rodar)
let semente = 20261130;
const aleatorio = () => ((semente = (semente * 1664525 + 1013904223) >>> 0) / 4294967296);
const entre = (a, b) => a + aleatorio() * (b - a);
const gauss = () => Math.sqrt(-2 * Math.log(aleatorio() + 1e-9)) * Math.cos(2 * Math.PI * aleatorio());

// Variações da classe "Parado" (qualquer coisa que NÃO é pose do jogo)
const B = POSES[0].molde;
const lado = (cot, pun) => ({ cotoveloE: [-cot[0], cot[1]], cotoveloD: [cot[0], cot[1]], punhoE: [-pun[0], pun[1]], punhoD: [pun[0], pun[1]] });
const PARADOS = [
  { ...B },                                                                  // braços soltos
  { ...B, ...lado([0.42, -0.5], [0.42, 0.05]) },                             // braços retos para baixo
  { ...B, ...lado([0.72, -0.5], [0.3, -0.05]) },                             // mãos na cintura
  { ...B, cotoveloE: [-0.5, -0.55], punhoE: [0.15, -0.75], cotoveloD: [0.5, -0.55], punhoD: [-0.15, -0.8] }, // braços cruzados
  { ...B, cotoveloD: [0.45, -0.55], punhoD: [0.12, -1.25] },                  // mão no queixo / celular
  { ...B, cotoveloE: [-0.4, -0.5], punhoE: [-0.3, 0.05], cotoveloD: [0.48, -0.45], punhoD: [0.58, 0.02], joelhoE: [-0.3, 0.9], tornozeloE: [-0.38, 1.8] }, // andando
  { ...B, cotoveloD: [0.62, -1.2], punhoD: [0.3, -1.6] },                    // coçando a cabeça
  { ...B, ...lado([0.4, -0.55], [0.12, -0.2]) },                             // mãos juntas na frente
];

/** Uma "pessoa virtual": proporções do corpo e jeito de ficar. */
function novaPessoa() {
  return {
    ombro: entre(0.85, 1.2), braco: entre(0.85, 1.15), perna: entre(0.9, 1.12), cabeca: entre(0.9, 1.1),
    virada: entre(0.82, 1.0),           // corpo um pouco de lado: tudo fica mais estreito
    inclinacao: entre(-0.12, 0.12),     // radianos (~7°)
    espelho: aleatorio() < 0.5,         // poses assimétricas valem para os dois lados
    escala: entre(0.12, 0.22), cx: entre(0.35, 0.65), cy: entre(0.5, 0.6),
  };
}

/** Aplica as proporções da pessoa ao molde (em unidades de tronco, origem no quadril). */
function corpo(molde, p) {
  const m = {};
  for (const k in molde) m[k] = molde[k].slice();
  for (const s of ['E', 'D']) {
    const o = m['ombro' + s], c = m['cotovelo' + s], u = m['punho' + s];
    const o2 = [o[0] * p.ombro, o[1]];
    const c2 = [o2[0] + (c[0] - o[0]) * p.braco, o2[1] + (c[1] - o[1]) * p.braco];
    const u2 = [c2[0] + (u[0] - c[0]) * p.braco, c2[1] + (u[1] - c[1]) * p.braco];
    m['ombro' + s] = o2; m['cotovelo' + s] = c2; m['punho' + s] = u2;
    const q = m['quadril' + s], j = m['joelho' + s], t = m['tornozelo' + s];
    const j2 = [q[0] + (j[0] - q[0]) * p.perna, q[1] + (j[1] - q[1]) * p.perna];
    m['joelho' + s] = j2; m['tornozelo' + s] = [j2[0] + (t[0] - j[0]) * p.perna, j2[1] + (t[1] - j[1]) * p.perna];
  }
  m.nariz = [m.nariz[0], -1 + (m.nariz[1] + 1) * p.cabeca];
  return m;
}

/** Um quadro: pessoa + tremidinha -> 33 pontos no formato do MediaPipe (imagem crua, não espelhada). */
function quadro(molde, p) {
  const lm = Array.from({ length: 33 }, () => ({ x: p.cx, y: p.cy - p.escala, z: 0, visibility: 0.9 }));
  const cos = Math.cos(p.inclinacao), sin = Math.sin(p.inclinacao);
  const balanco = [gauss() * 0.03, gauss() * 0.03];
  for (const [nome, i] of PONTOS) {
    let [x, y] = molde[nome];
    if (p.espelho) x = -x;
    x = x * p.virada + balanco[0] + gauss() * 0.045;
    y = y + balanco[1] + gauss() * 0.045;
    const xr = x * cos - y * sin, yr = x * sin + y * cos;
    lm[i] = { x: p.cx - xr * p.escala, y: p.cy + yr * p.escala, z: 0, visibility: 0.95 };
  }
  // espelho troca também quais pontos são E e D (como uma pessoa fazendo a pose do outro lado)
  if (p.espelho) for (const [a, b] of [[11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28]]) [lm[a], lm[b]] = [lm[b], lm[a]];
  return lm;
}

const dados = [];
POSES.forEach((pose, c) => {
  // "Parado" tem 8 jeitos diferentes: 3 pessoas virtuais para cada um, para a rede ver todos no treino E na validação
  const sessoes = pose.chave === 'neutro' ? PARADOS.length * 3 : SESSOES_POR_POSE;
  for (let s = 0; s < sessoes; s++) {
    const pessoa = novaPessoa();
    const base = pose.chave === 'neutro' ? PARADOS[s % PARADOS.length] : pose.molde;
    const molde = corpo(base, pessoa);
    for (let q = 0; q < QUADROS_POR_SESSAO; q++) {
      const f = extrairCaracteristicas(quadro(molde, pessoa));
      if (f) dados.push({ f: f.map(v => Math.round(v * 1000) / 1000), c, s: `sint-${pose.chave}-${s}` });
    }
  }
});

const saida = new URL('../modelo/parede-maluca-dados.json', import.meta.url);
writeFileSync(saida, JSON.stringify(dados));
console.log(`${dados.length} amostras sintéticas (${QUADROS_POR_SESSAO} quadros por pessoa virtual) -> modelo/parede-maluca-dados.json`);
