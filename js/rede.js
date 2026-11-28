// Parede Maluca - a rede neural (MLP) treinada pela equipe, em TensorFlow.js.
//
//   entrada: 26 números (13 articulações x,y, normalizadas pelo tronco)
//   Dense 64 + ReLU -> Dropout 0.2 -> Dense 32 + ReLU -> Dense N + Softmax (uma saída por pose, N = POSES.length)
//
// Dados: gravados pela webcam no "Laboratório". Cada clique em "Gravar" é uma SESSÃO.
// Validação: separamos sessões inteiras (não quadros soltos), porque quadros vizinhos são quase
// idênticos e deixariam a acurácia falsamente alta ("vazamento").
import { N_CARACTERISTICAS, N_CLASSES, POSES, espelhar } from './poses.js';

/* global tf */
const CHAVE_DADOS = 'paredeMaluca.dados.v1';
const CHAVE_INFO = 'paredeMaluca.info.v1';
const URL_IDB = 'indexeddb://parede-maluca';
export const MIN_AMOSTRAS = 20; // mínimo por pose para poder treinar

export let modelo = null;
export let info = JSON.parse(localStorage.getItem(CHAVE_INFO) || 'null');

// ------------------------------------------------------------------ dataset
// amostra = { f: [26 números], c: índice da classe, s: id da sessão }
export let dados = carregarDadosLocais();

function carregarDadosLocais() {
  try { return JSON.parse(localStorage.getItem(CHAVE_DADOS) || '[]'); } catch { return []; }
}
export function salvarDados() {
  try { localStorage.setItem(CHAVE_DADOS, JSON.stringify(dados)); }
  catch (e) { console.warn('localStorage cheio', e); }
}
export function adicionarAmostra(f, c, s) {
  dados.push({ f: f.map(v => Math.round(v * 1000) / 1000), c, s });
}
export function limparClasse(c) { dados = dados.filter(a => a.c !== c); salvarDados(); }
export function contagemPorClasse() {
  const n = new Array(N_CLASSES).fill(0);
  for (const a of dados) n[a.c]++;
  return n;
}
export function substituirDados(novos) { dados = novos; salvarDados(); }

// Amostras SINTÉTICAS: geradas pelo computador a partir dos moldes (ferramentas/gerar_dados_sinteticos.mjs),
// não pela webcam. A sessão delas começa com "sint-".
const CHAVE_SINT = 'paredeMaluca.sinteticosCarregados.v1';
export const ehSintetica = a => String(a.s).startsWith('sint-');
export function apagarSinteticos() { dados = dados.filter(a => !ehSintetica(a)); salvarDados(); }

// ------------------------------------------------------------------ modelo
export function criarModelo() {
  const m = tf.sequential();
  m.add(tf.layers.dense({ inputShape: [N_CARACTERISTICAS], units: 64, activation: 'relu', kernelInitializer: 'heNormal' }));
  m.add(tf.layers.dropout({ rate: 0.2 }));
  m.add(tf.layers.dense({ units: 32, activation: 'relu', kernelInitializer: 'heNormal' }));
  m.add(tf.layers.dense({ units: N_CLASSES, activation: 'softmax' }));
  m.compile({ optimizer: tf.train.adam(0.001), loss: 'categoricalCrossentropy', metrics: ['accuracy'] });
  return m;
}
export const nParametros = m => m.countParams();

function embaralhar(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Separa treino/validação por SESSÃO de gravação (≈20% das sessões de cada pose). */
export function separar(amostras = dados) {
  const treino = [], valid = [];
  for (let c = 0; c < N_CLASSES; c++) {
    const daClasse = amostras.filter(a => a.c === c);
    const sessoes = [...new Set(daClasse.map(a => a.s))];
    if (sessoes.length >= 2) {
      const nVal = Math.max(1, Math.round(sessoes.length * 0.2));
      const val = new Set(embaralhar(sessoes.slice()).slice(0, nVal));
      for (const a of daClasse) (val.has(a.s) ? valid : treino).push(a);
    } else {
      const emb = embaralhar(daClasse.slice()), nVal = Math.round(emb.length * 0.2);
      valid.push(...emb.slice(0, nVal)); treino.push(...emb.slice(nVal));
    }
  }
  return { treino, valid };
}

/** Aumento de dados: espelho (pose vale para os dois lados) + pequeno ruído e escala. */
function aumentar(amostras) {
  const out = [];
  for (const a of amostras) {
    out.push(a);
    out.push({ ...a, f: espelhar(a.f) });
    const k = 0.92 + Math.random() * 0.16;
    out.push({ ...a, f: a.f.map(v => v * k + (Math.random() - 0.5) * 0.06) });
  }
  return out;
}

function tensores(amostras) {
  return {
    x: tf.tensor2d(amostras.map(a => a.f), [amostras.length, N_CARACTERISTICAS]),
    y: tf.oneHot(tf.tensor1d(amostras.map(a => a.c), 'int32'), N_CLASSES),
  };
}

/**
 * Treina do zero. aoFimDaEpoca(epoca, logs) é chamado para atualizar os gráficos.
 * Retorna as métricas finais e a matriz de confusão da validação.
 */
export async function treinar({ epocas = 60, aoFimDaEpoca } = {}) {
  const n = contagemPorClasse();
  const faltando = POSES.filter((p, i) => n[i] < MIN_AMOSTRAS).map(p => `${p.emoji} ${p.nome}`);
  if (faltando.length) throw new Error(`Grave pelo menos ${MIN_AMOSTRAS} amostras de: ` + faltando.join(', '));

  const { treino, valid } = separar();
  const treinoAum = embaralhar(aumentar(treino));
  const T = tensores(treinoAum), V = tensores(valid);
  const novo = criarModelo();
  const historico = [];
  const t0 = performance.now();
  await novo.fit(T.x, T.y, {
    epochs: epocas, batchSize: 32, shuffle: true, validationData: [V.x, V.y],
    callbacks: {
      onEpochEnd: async (ep, logs) => {
        historico.push({ ep: ep + 1, loss: logs.loss, val_loss: logs.val_loss, acc: logs.acc, val_acc: logs.val_acc });
        aoFimDaEpoca?.(ep + 1, logs, historico);
        await tf.nextFrame();
      },
    },
  });
  const segundos = (performance.now() - t0) / 1000;

  // matriz de confusão na validação
  const pred = tf.tidy(() => novo.predict(V.x).argMax(-1).dataSync());
  const conf = Array.from({ length: N_CLASSES }, () => new Array(N_CLASSES).fill(0));
  valid.forEach((a, i) => conf[a.c][pred[i]]++);
  const acertos = valid.reduce((s, a, i) => s + (a.c === pred[i] ? 1 : 0), 0);
  tf.dispose([T.x, T.y, V.x, V.y]);

  modelo?.dispose();
  modelo = novo; aviso = '';
  await modelo.save(URL_IDB);
  const ultimo = historico[historico.length - 1];
  info = {
    data: new Date().toLocaleString('pt-BR'), amostras: dados.length, sinteticas: dados.filter(ehSintetica).length, treino: treino.length, treinoAumentado: treinoAum.length,
    validacao: valid.length, sessoes: new Set(dados.map(a => a.s)).size, epocas, segundos: Math.round(segundos),
    parametros: nParametros(modelo), accTreino: ultimo.acc, accValidacao: valid.length ? acertos / valid.length : null,
    lossValidacao: ultimo.val_loss, confusao: conf, historico, porClasse: contagemPorClasse(),
  };
  localStorage.setItem(CHAVE_INFO, JSON.stringify(info));
  return info;
}

/** Aviso para a tela quando o modelo salvo não serve mais (ex.: poses novas foram adicionadas). */
export let aviso = '';

/** O modelo só serve se tiver exatamente uma saída por pose da lista POSES. */
function compativel(m) {
  const saidas = m?.outputs?.[0]?.shape?.[1];
  if (saidas === N_CLASSES) return true;
  console.warn(`Modelo salvo tem ${saidas} saídas, mas agora existem ${N_CLASSES} poses: descartado.`);
  aviso = `A rede salva conhece ${saidas} poses, mas agora o jogo tem ${N_CLASSES}. ` +
    'Grave as poses novas no Laboratório e treine de novo (as poses antigas continuam gravadas).';
  m?.dispose();
  return false;
}

/** Carrega o modelo salvo no navegador; se não houver (ou estiver desatualizado), tenta a pasta modelo/ (backup exportado). */
export async function carregarModelo() {
  await carregarDadosDaPasta();
  try {
    const m = await tf.loadLayersModel(URL_IDB);
    if (compativel(m)) { modelo = m; aviso = ''; return 'navegador'; }
  } catch { /* sem modelo salvo */ }
  try {
    const m = await tf.loadLayersModel('modelo/parede-maluca.json');
    if (!compativel(m)) { modelo = null; return null; }
    modelo = m; aviso = '';
    if (!info || info.confusao?.length !== N_CLASSES) { // resultados do treino que gerou o modelo da pasta
      const r = await fetch('modelo/parede-maluca-info.json');
      if (r.ok) { info = await r.json(); localStorage.setItem(CHAVE_INFO, JSON.stringify(info)); }
    }
    return 'pasta modelo/';
  } catch { modelo = null; return null; }
}

/**
 * Dados da pasta modelo/: se o navegador não tem nenhum dado, carrega tudo (backup).
 * Se já tem dados gravados, junta só as amostras sintéticas, uma única vez
 * (se você apagar as sintéticas no Laboratório, elas não voltam sozinhas).
 */
async function carregarDadosDaPasta() {
  try {
    const r = await fetch('modelo/parede-maluca-dados.json');
    if (!r.ok) return;
    const arquivo = await r.json();
    if (!dados.length) substituirDados(arquivo);
    else if (!localStorage.getItem(CHAVE_SINT) && !dados.some(ehSintetica)) substituirDados(dados.concat(arquivo.filter(ehSintetica)));
    localStorage.setItem(CHAVE_SINT, '1');
  } catch { /* sem arquivo de dados */ }
}

/** Probabilidades de cada pose para um vetor de características. */
export function prever(f) {
  if (!modelo || !f) return null;
  return tf.tidy(() => Array.from(modelo.predict(tf.tensor2d([f], [1, N_CARACTERISTICAS])).dataSync()));
}

// ------------------------------------------------------------------ exportar / importar
function baixarTexto(nome, texto) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
  a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function exportarTudo() {
  if (modelo) await modelo.save('downloads://parede-maluca'); // parede-maluca.json + parede-maluca.weights.bin
  baixarTexto('parede-maluca-dados.json', JSON.stringify(dados));
  if (info) baixarTexto('parede-maluca-info.json', JSON.stringify(info, null, 1));
}
export async function importarDados(arquivo) {
  const novos = JSON.parse(await arquivo.text());
  if (!Array.isArray(novos) || !novos.every(a => Array.isArray(a.f) && a.f.length === N_CARACTERISTICAS)) throw new Error('arquivo inválido');
  substituirDados(dados.concat(novos));
}
