// Parede Maluca - definição das poses, extração de características e desenho das silhuetas.
//
// Os moldes (templates) estão em "espaço de espelho" (como o jogador se vê na tela),
// em unidades de TRONCO: 1 = distância entre o meio dos ombros e o meio do quadril.
// Origem (0,0) = meio do quadril; y cresce para baixo. Lado E (esquerdo do jogador) = x negativo.

// Índices do MediaPipe Pose (33 pontos) que a rede usa: 13 articulações.
export const PONTOS = [
  ['nariz', 0], ['ombroE', 11], ['ombroD', 12], ['cotoveloE', 13], ['cotoveloD', 14],
  ['punhoE', 15], ['punhoD', 16], ['quadrilE', 23], ['quadrilD', 24],
  ['joelhoE', 25], ['joelhoD', 26], ['tornozeloE', 27], ['tornozeloD', 28],
];
export const N_CARACTERISTICAS = PONTOS.length * 2; // 26 números (x, y de cada articulação)

// Pares esquerda/direita (índices em PONTOS), usados para espelhar amostras (aumento de dados)
const PARES = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12]];

const BASE = {
  nariz: [0, -1.4], ombroE: [-0.38, -1], ombroD: [0.38, -1],
  quadrilE: [-0.2, 0], quadrilD: [0.2, 0],
  joelhoE: [-0.22, 0.95], joelhoD: [0.22, 0.95], tornozeloE: [-0.22, 1.85], tornozeloD: [0.22, 1.85],
};
const sim = (cot, pun) => ({ cotoveloE: [-cot[0], cot[1]], cotoveloD: [cot[0], cot[1]], punhoE: [-pun[0], pun[1]], punhoD: [pun[0], pun[1]] });

// A ordem aqui define a saída da rede. 'neutro' é a classe "nenhuma pose" (parado, andando, etc.)
export const POSES = [
  { chave: 'neutro', nome: 'Parado', emoji: '🧍', dica: 'Fique parado, ande, coce a cabeça... qualquer coisa que NÃO seja uma pose do jogo', molde: { ...BASE, ...sim([0.45, -0.5], [0.48, 0.0]) } },
  { chave: 'vitoria', nome: 'Vitória', emoji: '🙌', dica: 'Braços esticados para cima, em V', molde: { ...BASE, ...sim([0.6, -1.55], [0.85, -2.1]) } },
  { chave: 'aviao', nome: 'Avião', emoji: '✈️', dica: 'Braços abertos na horizontal, em T', molde: { ...BASE, ...sim([0.85, -1.0], [1.35, -1.0]) } },
  { chave: 'fortao', nome: 'Fortão', emoji: '💪', dica: 'Cotovelos na altura dos ombros, antebraços para cima (mostra o muque!)', molde: { ...BASE, ...sim([0.9, -0.95], [0.85, -1.6]) } },
  { chave: 'socorro', nome: 'Socorro!', emoji: '😱', dica: 'As duas mãos na cabeça, cotovelos abertos', molde: { ...BASE, ...sim([0.8, -1.5], [0.18, -1.75]) } },
  { chave: 'bailarina', nome: 'Bailarina', emoji: '🩰', dica: 'Braços em arco acima da cabeça, mãos se tocando', molde: { ...BASE, ...sim([0.55, -1.75], [0.06, -2.2]) } },
  { chave: 'dab', nome: 'Dab', emoji: '🫡', dica: 'Um braço esticado para cima na diagonal, o rosto escondido no outro cotovelo (vale para qualquer lado)', molde: { ...BASE, nariz: [-0.1, -1.3], cotoveloE: [-0.85, -1.45], punhoE: [-1.3, -1.85], cotoveloD: [0.45, -1.55], punhoD: [-0.3, -1.5] } },
  { chave: 'estrela', nome: 'Estrela', emoji: '⭐', dica: 'Braços e pernas bem abertos, formando um X', molde: { ...BASE, ...sim([0.75, -1.35], [1.2, -1.75]), joelhoE: [-0.5, 0.85], joelhoD: [0.5, 0.85], tornozeloE: [-0.8, 1.7], tornozeloD: [0.8, 1.7] } },
  // ---- poses novas: SEMPRE adicione no FIM da lista (o dataset guarda o número da pose, não o nome)
  { chave: 'egipcio', nome: 'Egípcio', emoji: '𓀀', dica: 'Cotovelos na altura dos ombros: um antebraço para CIMA, o outro para BAIXO (vale para qualquer lado)',
    molde: { ...BASE, cotoveloE: [-0.85, -1.0], punhoE: [-0.85, -1.62], cotoveloD: [0.85, -1.0], punhoD: [0.85, -0.38] } },
  { chave: 'arqueiro', nome: 'Arqueiro', emoji: '🏹', dica: 'Um braço esticado para o lado (o arco), a outra mão puxando a corda na frente do peito, cotovelo para fora',
    molde: { ...BASE, nariz: [-0.08, -1.4], cotoveloE: [-0.85, -1.0], punhoE: [-1.38, -1.0], cotoveloD: [0.8, -1.02], punhoD: [0.12, -1.02] } },
  { chave: 'heroi', nome: 'Super-herói', emoji: '🦸', dica: 'Um braço reto para CIMA (soco no céu), a outra mão na cintura',
    molde: { ...BASE, cotoveloD: [0.42, -1.62], punhoD: [0.45, -2.22], cotoveloE: [-0.78, -0.48], punhoE: [-0.3, -0.05] } },
  { chave: 'flamingo', nome: 'Flamingo', emoji: '🦩', dica: 'Equilibre-se num pé só, o outro joelho bem alto, braços abertos (precisa aparecer o corpo inteiro!)',
    molde: { ...BASE, ...sim([0.85, -0.95], [1.32, -0.82]), joelhoE: [-0.14, 0.95], tornozeloE: [-0.12, 1.85], joelhoD: [0.42, 0.32], tornozeloD: [0.2, 0.95] } },
  { chave: 'sumo', nome: 'Sumô', emoji: '🤼', dica: 'Pernas bem abertas e dobradas (agachado), mãos apoiadas nos joelhos',
    molde: { ...BASE, ...sim([0.8, -0.3], [0.68, 0.55]), joelhoE: [-0.72, 0.62], joelhoD: [0.72, 0.62], tornozeloE: [-0.78, 1.4], tornozeloD: [0.78, 1.4] } },
];
export const N_CLASSES = POSES.length;
export const indicePose = chave => POSES.findIndex(p => p.chave === chave);

// ------------------------------------------------------------------ características
/**
 * Converte os 33 pontos do MediaPipe (coordenadas da imagem, 0-1) em 26 números
 * invariantes a posição e tamanho: centraliza no meio do quadril e divide pelo tamanho do tronco.
 * Retorna null se o corpo não estiver confiável.
 */
export function extrairCaracteristicas(lm) {
  if (!lm || lm.length < 29) return null;
  const P = i => lm[i];
  const qx = (P(23).x + P(24).x) / 2, qy = (P(23).y + P(24).y) / 2;
  const ox = (P(11).x + P(12).x) / 2, oy = (P(11).y + P(12).y) / 2;
  const tronco = Math.hypot(ox - qx, oy - qy);
  if (!isFinite(tronco) || tronco < 0.03) return null;
  const f = new Array(N_CARACTERISTICAS);
  PONTOS.forEach(([, i], k) => {
    // x da imagem crua invertido -> mesmo referencial do espelho/moldes (E = negativo)
    f[2 * k] = -(P(i).x - qx) / tronco;
    f[2 * k + 1] = (P(i).y - qy) / tronco;
  });
  return f;
}

/** Espelha uma amostra (troca esquerda/direita). Usado como aumento de dados. */
export function espelhar(f) {
  const g = f.slice();
  for (let k = 0; k < PONTOS.length; k++) g[2 * k] = -f[2 * k];
  for (const [a, b] of PARES) {
    [g[2 * a], g[2 * b]] = [g[2 * b], g[2 * a]];
    [g[2 * a + 1], g[2 * b + 1]] = [g[2 * b + 1], g[2 * a + 1]];
  }
  return g;
}

/** Visibilidade média das pernas (para avisar "afaste-se da câmera"). */
export function pernasVisiveis(lm) {
  if (!lm) return 0;
  return ([25, 26, 27, 28].reduce((s, i) => s + (lm[i].visibility ?? 1), 0)) / 4;
}

// ------------------------------------------------------------------ simulação (testes sem câmera)
/** Gera 33 pontos falsos (coordenadas de imagem crua) a partir do molde de uma pose, com ruído. */
export function poseSimulada(chave, ruido = 0.06, cx = 0.5, cy = 0.55, escala = 0.17) {
  const m = POSES[indicePose(chave)].molde;
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: cy - escala, z: 0, visibility: 0.9 }));
  const rnd = () => (Math.random() * 2 - 1) * ruido;
  const s = escala * (0.85 + Math.random() * 0.3);
  PONTOS.forEach(([nome, i]) => {
    const [x, y] = m[nome];
    lm[i] = { x: cx - (x + rnd()) * s, y: cy + (y + rnd()) * s, z: 0, visibility: 0.95 };
  });
  return lm;
}

// ------------------------------------------------------------------ desenho
const OSSOS = [
  ['ombroE', 'cotoveloE'], ['cotoveloE', 'punhoE'], ['ombroD', 'cotoveloD'], ['cotoveloD', 'punhoD'],
  ['quadrilE', 'joelhoE'], ['joelhoE', 'tornozeloE'], ['quadrilD', 'joelhoD'], ['joelhoD', 'tornozeloD'],
];

/** Desenha a silhueta "gorda" de um molde (usada para recortar o buraco na parede e nos ícones). */
export function tracarSilhueta(ctx, molde, cx, cy, u, folga = 0) {
  const p = n => [cx + molde[n][0] * u, cy + molde[n][1] * u];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // tronco
  ctx.beginPath();
  [p('ombroE'), p('ombroD'), p('quadrilD'), p('quadrilE')].forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.lineWidth = 0.3 * u + folga * 2; ctx.fill(); ctx.stroke();
  // membros
  ctx.lineWidth = 0.3 * u + folga * 2;
  ctx.beginPath();
  for (const [a, b] of OSSOS) { const [x1, y1] = p(a), [x2, y2] = p(b); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
  ctx.stroke();
  // pescoço + cabeça
  const [nx, ny] = p('nariz');
  const mo = [(p('ombroE')[0] + p('ombroD')[0]) / 2, (p('ombroE')[1] + p('ombroD')[1]) / 2];
  ctx.beginPath(); ctx.moveTo(mo[0], mo[1]); ctx.lineTo(nx, ny); ctx.stroke();
  ctx.beginPath(); ctx.arc(nx, ny - 0.05 * u, 0.3 * u + folga, 0, Math.PI * 2); ctx.fill();
}

/** Ícone pequeno de uma pose (para menus). */
export function iconePose(chave, tam = 56, cor = '#ffd23f') {
  const c = document.createElement('canvas'); c.width = c.height = tam;
  const x = c.getContext('2d');
  x.fillStyle = x.strokeStyle = cor;
  tracarSilhueta(x, POSES[indicePose(chave)].molde, tam / 2, tam * 0.52, tam / 4.8);
  return c;
}

/** Desenha o esqueleto detectado (pontos já convertidos para a tela). */
export function desenharEsqueleto(ctx, pts, cor = '#7CFFCB') {
  const LIG = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
  ctx.save();
  ctx.strokeStyle = cor; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.shadowColor = cor; ctx.shadowBlur = 12;
  ctx.beginPath();
  for (const [a, b] of LIG) { ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); }
  ctx.stroke();
  ctx.fillStyle = '#fff';
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], 5, 0, 7); ctx.fill(); }
  ctx.restore();
}
