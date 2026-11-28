// Parede Maluca - aplicação principal (câmera + MediaPipe + jogo + laboratório)
import { FilesetResolver, PoseLandmarker } from '../lib/vision_bundle.mjs';
import { POSES, N_CLASSES, indicePose, extrairCaracteristicas, pernasVisiveis, poseSimulada, tracarSilhueta, iconePose, desenharEsqueleto } from './poses.js';
import * as rede from './rede.js';
import * as fx from './efeitos.js';

const $ = s => document.querySelector(s);
const tela = $('#tela'), ctx = tela.getContext('2d');
const video = document.createElement('video'); video.playsInline = true; video.muted = true;
let W = 0, H = 0;

// ---------------------------------------------------------------- configurações do jogo
const CFG = {
  limiar: 0.6,           // probabilidade mínima da pose certa para passar
  janelaJulgamento: 400, // ms de média antes do impacto
  vidas: 3,
  volume: 0.35,          // volume geral dos sons (0 = mudo, 1 = máximo). Ajuste aqui se ficar alto/baixo na TV.
  poseParaComecar: 'vitoria', // segure esta pose na tela inicial para começar (a rede neural decide)
  segurarParaComecar: 1000,    // ms segurando a pose
  paredesPorNivel: 5,          // "NÍVEL UP!" a cada 5 paredes
  // Cada parede leva  durInicial × fator^(nº de paredes)  segundos para chegar (nunca menos que durMinima).
  // Quanto mais perto de 1 o fator, mais devagar acelera. Com o mínimo bem baixo, todo mundo acaba perdendo.
  durInicial: 4.0, fator: 0.94, durMinima: 1.0,
  // Pausa entre paredes (s): encolhe do mesmo jeito.
  pausaInicial: 1.1, fatorPausa: 0.96, pausaMinima: 0.45,
};

// ---------------------------------------------------------------- estado
let modo = 'jogo';
let landmarker = null, camOk = false, ultimoTempoVideo = -1;
let lm = null, feat = null, probs = null, probsSuave = null;
const historico = []; // {t, p: probs}
let fpsT = [];

// ---------------------------------------------------------------- som (Web Audio, sem arquivos)
const Som = (() => {
  let ac = null, mestre = null, ronco = null, roncoGanho = null;
  const ctxA = () => {
    if (!ac) { // todos os sons passam por um "volume geral" (CFG.volume)
      ac = new (window.AudioContext || window.webkitAudioContext)();
      mestre = ac.createGain(); mestre.gain.value = CFG.volume; mestre.connect(ac.destination);
    }
    return ac;
  };
  function tom(freq, dur = 0.12, tipo = 'square', vol = 0.12, atraso = 0) {
    const a = ctxA(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + atraso;
    o.type = tipo; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(mestre); o.start(t); o.stop(t + dur + 0.02);
  }
  return {
    bip: (f = 660) => tom(f, 0.1),
    sucesso: () => [523, 659, 784, 1047].forEach((f, i) => tom(f, 0.15, 'square', 0.1, i * 0.07)),
    perfeito: () => [784, 988, 1175, 1568].forEach((f, i) => tom(f, 0.18, 'triangle', 0.14, i * 0.06)),
    falha: () => {
      const a = ctxA(), n = a.sampleRate * 0.5, b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
      const s = a.createBufferSource(), g = a.createGain(); g.gain.value = 0.5; s.buffer = b; s.connect(g).connect(mestre); s.start();
      tom(110, 0.4, 'sawtooth', 0.2); tom(70, 0.5, 'sawtooth', 0.2, 0.05);
    },
    fim: () => [392, 330, 262, 196].forEach((f, i) => tom(f, 0.25, 'triangle', 0.14, i * 0.18)),
    nivel: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tom(f, 0.12, 'square', 0.1, i * 0.09)),
    aplausos(seg = 1.2, vol = 0.35) { // "plateia": muitas palminhas de ruído filtrado
      const a = ctxA(), n = a.sampleRate * seg | 0, b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
      for (let c = 0; c < seg * 90; c++) {
        const ini = Math.random() * n * 0.85 | 0, len = a.sampleRate * 0.025 | 0, amp = 0.3 + Math.random() * 0.7;
        for (let i = 0; i < len && ini + i < n; i++) d[ini + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (len / 5));
      }
      for (let i = 0; i < n; i++) d[i] *= Math.min(1, (n - i) / (n * 0.4)); // vai sumindo
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7; g.gain.value = vol;
      src.buffer = b; src.connect(f).connect(g).connect(mestre); src.start();
    },
    ronco(nivel) {
      const a = ctxA();
      if (!ronco) {
        ronco = a.createOscillator(); roncoGanho = a.createGain(); ronco.type = 'sawtooth'; ronco.frequency.value = 45;
        const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
        roncoGanho.gain.value = 0; ronco.connect(f).connect(roncoGanho).connect(mestre); ronco.start();
      }
      roncoGanho.gain.setTargetAtTime(nivel * 0.18, a.currentTime, 0.05);
      ronco.frequency.setTargetAtTime(40 + nivel * 50, a.currentTime, 0.05);
    },
  };
})();

// ---------------------------------------------------------------- câmera e MediaPipe
async function iniciarCamera() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
    video.srcObject = s; await video.play(); camOk = true;
  } catch (e) {
    camOk = false; central(`📷 Câmera indisponível<small>${e.name}: permita a câmera no navegador e recarregue (F5)</small>`);
  }
}
async function iniciarMediaPipe() {
  const fs = await FilesetResolver.forVisionTasks('lib/wasm');
  const opcoes = d => ({ baseOptions: { modelAssetPath: 'lib/pose_landmarker_lite.task', delegate: d }, runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  try { landmarker = await PoseLandmarker.createFromOptions(fs, opcoes('GPU')); landmarker._dev = 'GPU'; }
  catch (e) { console.warn('GPU indisponível, usando CPU', e); landmarker = await PoseLandmarker.createFromOptions(fs, opcoes('CPU')); landmarker._dev = 'CPU'; }
}

function detectar(agora) {
  if (window.__simPose !== undefined) { // modo de teste sem câmera
    lm = window.__simPose ? poseSimulada(window.__simPose) : null;
  } else if (landmarker && camOk && video.readyState >= 2 && video.currentTime !== ultimoTempoVideo) {
    ultimoTempoVideo = video.currentTime;
    const r = landmarker.detectForVideo(video, agora);
    lm = r.landmarks?.[0] ?? null;
  } else return;
  feat = extrairCaracteristicas(lm);
  probs = feat ? rede.prever(feat) : null;
  // suavização exponencial para as barras e o medidor
  if (probs) probsSuave = probsSuave ? probsSuave.map((v, i) => v * 0.6 + probs[i] * 0.4) : probs.slice();
  else probsSuave = null;
  historico.push({ t: agora, p: probs });
  while (historico.length && agora - historico[0].t > 1500) historico.shift();
  fpsT.push(agora); fpsT = fpsT.filter(t => agora - t < 1000);
}

/** Média da probabilidade da classe c nos últimos `ms` milissegundos (quadros sem corpo contam 0). */
function mediaRecente(c, ms, agora) {
  const r = historico.filter(h => agora - h.t <= ms);
  if (!r.length) return 0;
  return r.reduce((s, h) => s + (h.p ? h.p[c] : 0), 0) / r.length;
}

// ---------------------------------------------------------------- desenho base
function redimensionar() {
  W = tela.width = innerWidth * devicePixelRatio; H = tela.height = innerHeight * devicePixelRatio;
  jogo.cacheParede = null;
}
addEventListener('resize', redimensionar);

function geometriaVideo() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const k = Math.max(W / vw, H / vh), dw = vw * k, dh = vh * k;
  return { ox: (W - dw) / 2, oy: (H - dh) / 2, dw, dh };
}
function paraTela(p, g) { return [g.ox + (1 - p.x) * g.dw, g.oy + p.y * g.dh]; } // espelhado

function desenharFundo() {
  const g = geometriaVideo();
  if (camOk && window.__simPose === undefined) {
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, g.ox, g.oy, g.dw, g.dh); ctx.restore();
    ctx.fillStyle = 'rgba(18,11,31,.35)'; ctx.fillRect(0, 0, W, H);
  } else {
    const gr = ctx.createRadialGradient(W / 2, H / 2, 50, W / 2, H / 2, W * 0.7);
    gr.addColorStop(0, '#2a1a45'); gr.addColorStop(1, '#120b1f'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  if (modo === 'jogo') fx.holofotes(ctx, W, H, performance.now(), jogo.estado === 'parede' ? 0.6 : 1);
  return g;
}

// ---------------------------------------------------------------- parede (pré-renderizada)
function renderizarParede(chave) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  // tijolos
  const bh = H / 14, bw = bh * 2.2, matiz = fx.matizDoNivel(nivel()); // a cor da parede muda a cada nível
  x.fillStyle = `hsl(${matiz} 45% 16%)`; x.fillRect(0, 0, W, H);
  for (let r = 0, y = 0; y < H; r++, y += bh) {
    for (let xx = (r % 2) * -bw / 2; xx < W; xx += bw) {
      x.fillStyle = `hsl(${matiz} ${50 + Math.random() * 15 | 0}% ${32 + Math.random() * 12 | 0}%)`;
      x.fillRect(xx + 3, y + 3, bw - 6, bh - 6);
      x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(xx + 3, y + 3, bw - 6, 4);
    }
  }
  // buraco com borda brilhante
  const molde = POSES[indicePose(chave)].molde;
  const u = H / 5.0, cx = W / 2, cy = H * 0.53;
  x.save(); x.fillStyle = x.strokeStyle = '#ffd23f'; x.shadowColor = '#ffd23f'; x.shadowBlur = 30;
  tracarSilhueta(x, molde, cx, cy, u, 14); x.restore();
  x.save(); x.globalCompositeOperation = 'destination-out'; x.fillStyle = x.strokeStyle = '#000';
  tracarSilhueta(x, molde, cx, cy, u, 6); x.restore();
  return c;
}

// ---------------------------------------------------------------- JOGO
const jogo = { estado: 'espera', pontos: 0, vidas: CFG.vidas, combo: 0, paredes: 0, perfeitos: 0, parede: null, cacheParede: null, tEstado: 0, pausa: 1300,
  segurandoInicio: 0, ultimaPose: null };
const nivel = () => Math.floor(jogo.paredes / CFG.paredesPorNivel) + 1;

function central(html, cls = '') { $('#central').innerHTML = html ? `<div class="${cls}">${html}</div>` : ''; }

function irPara(estado) { jogo.estado = estado; jogo.tEstado = performance.now(); }

function resetarJogo() {
  Object.assign(jogo, { pontos: 0, vidas: CFG.vidas, combo: 0, paredes: 0, perfeitos: 0, parede: null, proxima: null, segurandoInicio: 0 });
  $('#fim').classList.add('oculto');
  ['#hud', '#alvo', '#encaixe', '#proxima'].forEach(s => $(s).classList.add('oculto'));
  $('#faixa').classList.remove('ativa');
  Som.ronco(0); fx.limparEfeitos(); mostrarTop3(); irPara('espera');
}

/** Sorteia uma pose do jogo (nunca "parado", nunca a mesma duas vezes seguidas). */
function sortearPose(evitar) {
  const opcoes = POSES.filter(p => p.chave !== 'neutro' && p.chave !== evitar);
  return opcoes[Math.floor(Math.random() * opcoes.length)];
}
/** Mostra no canto qual é a PRÓXIMA parede, para o jogador já ir se preparando. */
function mostrarProxima() {
  const p = jogo.proxima, ic = $('#proximaIcone').getContext('2d');
  ic.clearRect(0, 0, 130, 130); ic.drawImage(iconePose(p.chave, 130, '#3ec5ff'), 0, 0);
  $('#proximaNome').textContent = `${p.emoji} ${p.nome.toUpperCase()}`;
  const el = $('#proxima'); el.classList.remove('oculto', 'chegou'); void el.offsetWidth; el.classList.add('chegou');
}

function iniciarPartida() {
  if (!rede.modelo) return;
  resetarJogo();
  ['#hud'].forEach(s => $(s).classList.remove('oculto'));
  jogo.proxima = sortearPose(null); mostrarProxima();
  atualizarHud(); irPara('contagem');
}

/** Tempo (s) que a parede leva para chegar: cai um pouco a cada parede, sem platô fácil. */
function duracaoParede() {
  return Math.max(CFG.durMinima, CFG.durInicial * Math.pow(CFG.fator, jogo.paredes));
}
/** Pausa (ms) entre uma parede e a próxima: também encolhe. */
function pausaEntreParedes() {
  return 1000 * Math.max(CFG.pausaMinima, CFG.pausaInicial * Math.pow(CFG.fatorPausa, jogo.paredes));
}

function novaParede() {
  const pose = jogo.proxima ?? sortearPose(jogo.ultimaPose);
  jogo.ultimaPose = pose.chave;
  jogo.proxima = sortearPose(pose.chave); mostrarProxima();
  const dur = duracaoParede();
  jogo.parede = { pose, c: indicePose(pose.chave), t0: performance.now(), dur: dur * 1000, resultado: null };
  jogo.cacheParede = renderizarParede(pose.chave);
  const ic = $('#alvoIcone').getContext('2d'); ic.clearRect(0, 0, 90, 90); ic.drawImage(iconePose(pose.chave, 90), 0, 0);
  $('#alvoNome').textContent = `${pose.emoji} ${pose.nome.toUpperCase()}`;
  ['#alvo', '#encaixe'].forEach(s => $(s).classList.remove('oculto'));
  central('');
  irPara('parede');
}

function julgar(agora) {
  const p = jogo.parede, media = mediaRecente(p.c, CFG.janelaJulgamento, agora);
  p.nota = media;
  if (media >= CFG.limiar) {
    jogo.combo++; jogo.paredes++;
    const mult = Math.min(5, jogo.combo), perfeito = media >= 0.9;
    const ganho = 100 * mult + (perfeito ? 50 : 0);
    jogo.pontos += ganho; if (perfeito) jogo.perfeitos++;
    p.resultado = 'passou';
    perfeito ? Som.perfeito() : Som.sucesso();
    Som.aplausos(perfeito ? 1.6 : 1.0, perfeito ? 0.45 : 0.3);
    fx.explodirParede(W, H, fx.matizDoNivel(nivel()));
    if (perfeito) fx.confete(W, H, 90);
    central(`${perfeito ? 'PERFEITO!' : 'PASSOU!'}<small>+${ganho} pontos ${mult > 1 ? `(combo ×${mult})` : ''} · a rede deu ${(media * 100).toFixed(0)}%</small>`, perfeito ? 'amarelo' : 'ok');
  } else {
    jogo.combo = 0; jogo.vidas--; jogo.paredes++;
    p.resultado = 'bateu';
    Som.falha();
    fx.poeira(W, H, fx.matizDoNivel(nivel()));
    tela.classList.remove('tremer'); void tela.offsetWidth; tela.classList.add('tremer');
    const top = probsSuave ? probsSuave.indexOf(Math.max(...probsSuave)) : 0;
    const visto = probsSuave ? `a rede viu: ${POSES[top].emoji} ${POSES[top].nome}` : 'a rede não te encontrou';
    central(`💥 SPLAT!<small>${visto} · pose certa só ${(media * 100).toFixed(0)}%</small>`, 'ruim');
  }
  jogo.pausa = pausaEntreParedes();
  Som.ronco(0); atualizarHud(); irPara('resultado');
}

function atualizarHud() {
  $('#vidas').textContent = '❤️'.repeat(Math.max(0, jogo.vidas)) + '🖤'.repeat(Math.max(0, CFG.vidas - jogo.vidas));
  $('#pontos').textContent = jogo.pontos;
  $('#nivel').textContent = `NÍVEL ${nivel()}`;
  $('#combo').textContent = jogo.combo > 1 ? `COMBO ×${Math.min(5, jogo.combo)} 🔥` : '';
}

/** Depois do resultado: fim de jogo, "NÍVEL UP!" (a cada 5 paredes) ou a próxima parede. */
function depoisDoResultado() {
  if (jogo.vidas <= 0) return fimDeJogo();
  if (jogo.paredes % CFG.paredesPorNivel === 0) {
    ['#alvo', '#encaixe'].forEach(s => $(s).classList.add('oculto'));
    Som.nivel(); Som.aplausos(1.6, 0.4);
    central('');
    $('#faixaTitulo').textContent = `⚡ NÍVEL ${nivel()} ⚡`;
    $('#faixaSub').textContent = `as paredes agora levam ${duracaoParede().toFixed(1).replace('.', ',')} s · segura firme!`;
    const f = $('#faixa'); f.style.setProperty('--matiz', fx.matizDoNivel(nivel()));
    f.classList.remove('ativa'); void f.offsetWidth; f.classList.add('ativa');
    fx.confete(W, H, 160); fx.clarao(0.4);
    return irPara('nivel');
  }
  novaParede();
}

function fimDeJogo() {
  ['#alvo', '#encaixe'].forEach(s => $(s).classList.add('oculto'));
  central('');
  Som.fim();
  $('#fimPontos').textContent = jogo.pontos;
  $('#fimDetalhe').textContent = `chegou ao nível ${nivel()} · ${jogo.paredes - (CFG.vidas - jogo.vidas)} paredes atravessadas · ${jogo.perfeitos} perfeitas`;
  $('#proxima').classList.add('oculto');
  const recorde = jogo.pontos > 0 && jogo.pontos > (lerPlacar()[0]?.pontos ?? 0);
  $('#fimRecorde').classList.toggle('oculto', !recorde);
  if (recorde) { fx.confete(W, H, 220); Som.aplausos(2.5, 0.5); }
  $('#fim').classList.remove('oculto');
  $('#nome').value = ''; $('#nome').focus();
  irPara('fim');
}

function atualizarJogo(agora, g) {
  const t = agora - jogo.tEstado;
  switch (jogo.estado) {
    case 'espera': {
      if (!rede.modelo) {
        central(rede.aviso ? `🧠 Treine a rede de novo<small>${rede.aviso} (tecla L)</small>` :
          '🧠 A rede ainda não foi treinada<small>Abra o Laboratório (tecla L), grave as poses e treine</small>');
        break;
      }
      // Tela inicial: quem decide se você fez a pose de começar é a própria rede neural.
      const pose = POSES[indicePose(CFG.poseParaComecar)];
      const fazendo = probsSuave && probsSuave[indicePose(CFG.poseParaComecar)] > 0.75;
      if (fazendo) jogo.segurandoInicio ||= agora; else jogo.segurandoInicio = 0;
      const carga = fazendo ? Math.min(1, (agora - jogo.segurandoInicio) / CFG.segurarParaComecar) : 0;
      $('#comecar').classList.toggle('segurando', fazendo);
      $('#comecar .carga i').style.width = carga * 100 + '%';
      central(fazendo ? `${pose.emoji} SEGURA… ${((1 - carga) * CFG.segurarParaComecar / 1000).toFixed(1)}` :
        `<span class="letreiro">PAREDE <b>MALUCA</b></span><small>Fique de corpo inteiro na tela e faça a pose ${pose.emoji} ${pose.nome.toUpperCase()} por 1 segundo · ou aperte Enter</small>`, fazendo ? 'amarelo' : 'pulsar');
      if (carga >= 1) iniciarPartida();
      break;
    }
    case 'contagem': {
      const n = 3 - Math.floor(t / 800);
      if (n !== jogo._ultimoN) { jogo._ultimoN = n; n > 0 ? Som.bip(520) : Som.bip(990); }
      central(n > 0 ? `${n}` : 'VAI!', 'amarelo');
      if (t > 3000) novaParede();
      break;
    }
    case 'parede': {
      const p = jogo.parede, prog = Math.min(1, (agora - p.t0) / p.dur);
      desenharParede(prog, 1, false);
      Som.ronco(prog);
      const pc = probsSuave ? probsSuave[p.c] : 0;
      $('#encaixeBarra').style.width = (pc * 100).toFixed(0) + '%';
      $('#encaixeTxt').textContent = (pc * 100).toFixed(0) + '%';
      if (prog >= 1) julgar(agora);
      break;
    }
    case 'resultado': {
      const p = jogo.parede, k = Math.min(1, t / Math.min(600, jogo.pausa));
      if (p.resultado === 'passou') { if (k < 0.25) desenharParede(1 + k, 1 - k * 4, false); } // explodiu em tijolos
      else desenharParede(1, 1 - k * 0.6, true);                               // bateu: parede vermelha
      if (t > (jogo.vidas <= 0 ? 1300 : jogo.pausa)) depoisDoResultado();
      break;
    }
    case 'nivel': {
      if (t > 1800) { $('#faixa').classList.remove('ativa'); novaParede(); }
      break;
    }
  }
  // esqueleto por cima de tudo: verde se a rede aceita a pose atual
  if (lm) {
    let cor = '#7CFFCB';
    if (jogo.estado === 'parede' && probsSuave) cor = probsSuave[jogo.parede.c] >= CFG.limiar ? '#3dffa2' : '#ff3e7f';
    desenharEsqueleto(ctx, lm.map(p => paraTela(p, g)), cor);
  }
}

function desenharParede(escalaOuProg, alfaMult, bateu) {
  if (!jogo.cacheParede) jogo.cacheParede = renderizarParede(jogo.parede.pose.chave);
  const prog = escalaOuProg;
  const s = prog <= 1 ? 0.1 + 0.9 * prog * prog : prog;
  const alfa = (prog <= 1 ? 0.3 + 0.5 * prog : 0.8) * alfaMult;
  const cy = H * 0.53;
  ctx.save(); ctx.globalAlpha = Math.max(0, alfa);
  ctx.drawImage(jogo.cacheParede, W / 2 - (W / 2) * s, cy - cy * s, W * s, H * s);
  if (bateu) { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = 'rgba(255,40,80,.35)'; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

// ---------------------------------------------------------------- RAIO-X (barras de probabilidade)
function montarRaioX() {
  $('#barras').innerHTML = POSES.map((p, i) => `<div class="barra-classe" id="bc${i}"><span>${p.emoji}</span><div class="b"><i></i></div><span class="v">0%</span></div>`).join('');
}
function atualizarRaioX() {
  const alvo = jogo.estado === 'parede' ? jogo.parede.c : -1;
  const top = probsSuave ? probsSuave.indexOf(Math.max(...probsSuave)) : -1;
  for (let i = 0; i < N_CLASSES; i++) {
    const el = document.getElementById('bc' + i), v = probsSuave ? probsSuave[i] : 0;
    el.querySelector('i').style.width = (v * 100).toFixed(0) + '%';
    el.querySelector('.v').textContent = (v * 100).toFixed(0) + '%';
    el.classList.toggle('alvo', i === alvo); el.classList.toggle('top', i === top);
  }
  const pv = lm ? pernasVisiveis(lm) : 0;
  $('#raioxInfo').textContent = !lm ? '👀 Nenhum corpo na câmera' :
    pv < 0.5 ? '👣 Afaste-se: preciso ver suas pernas' : top >= 0 ? `A rede acha que é: ${POSES[top].nome}` : '';
}

// ---------------------------------------------------------------- LABORATÓRIO
let gravacao = null; // {c, s, fase:'contagem'|'gravando', t0, n}
function montarLab() {
  $('#classes').innerHTML = '';
  POSES.forEach((p, i) => {
    const d = document.createElement('div'); d.className = 'classe'; d.id = 'cl' + i;
    d.appendChild(iconePose(p.chave, 44));
    d.insertAdjacentHTML('beforeend', `<div><b>${p.emoji} ${p.nome}</b><small>${p.dica}</small></div><span class="n">0</span>
      <div><button data-gravar="${i}">● Gravar</button> <button data-limpar="${i}" title="apagar amostras desta pose">🗑</button></div>`);
    $('#classes').appendChild(d);
  });
  $('#classes').onclick = e => {
    const g = e.target.dataset.gravar, l = e.target.dataset.limpar;
    if (g !== undefined) iniciarGravacao(+g);
    if (l !== undefined && confirm(`Apagar todas as amostras de "${POSES[+l].nome}"?`)) { rede.limparClasse(+l); atualizarContagens(); }
  };
  atualizarContagens(); desenharResultados(rede.info);
}
function atualizarContagens() {
  const n = rede.contagemPorClasse();
  const sess = POSES.map((_, i) => new Set(rede.dados.filter(a => a.c === i).map(a => a.s)).size);
  n.forEach((v, i) => {
    document.querySelector(`#cl${i} .n`).textContent = `${v} · ${sess[i]}×`;
    document.getElementById('cl' + i).classList.toggle('falta', v < rede.MIN_AMOSTRAS);
  });
  const faltam = POSES.filter((_, i) => n[i] < rede.MIN_AMOSTRAS);
  $('#labAviso').innerHTML = faltam.length ? `⚠️ Falta gravar (mín. ${rede.MIN_AMOSTRAS} amostras): <b>${faltam.map(p => p.emoji + ' ' + p.nome).join(', ')}</b>` : '';
  $('#labAviso').classList.toggle('oculto', !faltam.length);
  const sint = rede.dados.filter(rede.ehSintetica).length, reais = rede.dados.length - sint;
  $('#labOrigem').innerHTML = `📷 <b>${reais}</b> amostras gravadas pela webcam · 🧪 <b>${sint}</b> sintéticas (geradas pelo computador a partir dos moldes)`;
  $('#apagarSint').classList.toggle('oculto', !sint);
}
function iniciarGravacao(c) {
  if (gravacao) return;
  gravacao = { c, s: Date.now(), fase: 'contagem', t0: performance.now(), n: 0, ultimo: 0 };
  document.getElementById('cl' + c).classList.add('gravando');
}
function atualizarGravacao(agora) {
  if (!gravacao) return;
  const g = gravacao, t = agora - g.t0, p = POSES[g.c];
  if (g.fase === 'contagem') {
    const n = 3 - Math.floor(t / 1000);
    if (n !== g._n) { g._n = n; if (n > 0) Som.bip(520); }
    central(`${n}<small>prepare a pose ${p.emoji} ${p.nome}</small>`, 'amarelo');
    if (t >= 3000) { g.fase = 'gravando'; g.t0 = agora; Som.bip(990); }
  } else {
    if (feat && agora - g.ultimo > 45) { rede.adicionarAmostra(feat, g.c, g.s); g.n++; g.ultimo = agora; }
    central(`🔴 GRAVANDO ${p.emoji} ${p.nome}<small>${g.n} amostras · mexa-se um pouquinho mantendo a pose · ${(4 - t / 1000).toFixed(1)}s</small>`, 'ruim');
    if (t >= 4000) {
      rede.salvarDados(); Som.sucesso(); central('');
      document.getElementById('cl' + g.c).classList.remove('gravando');
      gravacao = null; atualizarContagens();
    }
  }
}

function grafico(canvas, series, { min = null, max = null } = {}) {
  const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height, m = 26;
  c.clearRect(0, 0, w, h);
  const todos = series.flatMap(s => s.v).filter(Number.isFinite);
  if (!todos.length) return;
  const lo = min ?? Math.min(...todos), hi = max ?? Math.max(...todos), n = Math.max(...series.map(s => s.v.length));
  const X = i => m + (i / Math.max(1, n - 1)) * (w - m - 8), Y = v => h - 18 - ((v - lo) / (hi - lo || 1)) * (h - 30);
  c.strokeStyle = '#ffffff22'; c.fillStyle = '#ffffff88'; c.font = '10px sans-serif';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v); c.beginPath(); c.moveTo(m, y); c.lineTo(w, y); c.stroke(); c.fillText(v.toFixed(2), 0, y + 3); }
  c.fillText('época →', w - 46, h - 4);
  series.forEach((s, j) => {
    c.strokeStyle = s.cor; c.lineWidth = 2; c.beginPath();
    s.v.forEach((v, i) => i ? c.lineTo(X(i), Y(v)) : c.moveTo(X(i), Y(v))); c.stroke();
    c.fillStyle = s.cor; c.fillText(s.nome, m + 6 + j * 90, 12);
  });
}
function matrizConfusao(canvas, conf) {
  const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  c.clearRect(0, 0, w, h);
  if (!conf) return;
  const n = conf.length, m = 34, cel = Math.min((w - m) / n, (h - m) / n);
  c.font = `${Math.min(16, cel * 0.7) | 0}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  POSES.forEach((p, i) => { c.fillText(p.emoji, m + cel * i + cel / 2, 14); c.fillText(p.emoji, 14, m + cel * i + cel / 2); });
  c.font = `bold ${Math.min(11, cel * 0.45) | 0}px sans-serif`;
  conf.forEach((linha, i) => {
    const tot = linha.reduce((a, b) => a + b, 0) || 1;
    linha.forEach((v, j) => {
      const f = v / tot;
      c.fillStyle = i === j ? `rgba(61,255,162,${0.15 + f * 0.85})` : `rgba(255,62,127,${f ? 0.15 + f * 0.85 : 0.05})`;
      c.fillRect(m + cel * j + 1, m + cel * i + 1, cel - 2, cel - 2);
      if (v) { c.fillStyle = '#fff'; c.fillText(v, m + cel * j + cel / 2, m + cel * i + cel / 2); }
    });
  });
}
function desenharResultados(info) {
  if (!info) { $('#labInfo').textContent = 'Nenhum treino ainda.'; return; }
  const h = info.historico || [];
  grafico($('#gPerda'), [{ nome: 'treino', cor: '#3ec5ff', v: h.map(x => x.loss) }, { nome: 'validação', cor: '#ffd23f', v: h.map(x => x.val_loss) }], { min: 0 });
  grafico($('#gAcc'), [{ nome: 'treino', cor: '#3ec5ff', v: h.map(x => x.acc) }, { nome: 'validação', cor: '#ffd23f', v: h.map(x => x.val_acc) }], { min: 0, max: 1 });
  matrizConfusao($('#gConf'), info.confusao);
  const pct = v => v == null ? '—' : (v * 100).toFixed(1) + '%';
  $('#labInfo').textContent =
`Treinado em ${info.data}
Amostras: ${info.amostras} (${info.sessoes} sessões)${info.sinteticas ? `
  ${info.sinteticas} sintéticas + ${info.amostras - info.sinteticas} da webcam` : ''}
  treino ${info.treino} → ${info.treinoAumentado} com aumento de dados
  validação ${info.validacao} (sessões separadas)
Parâmetros da rede: ${info.parametros}
Épocas: ${info.epocas} · tempo: ${info.segundos}s
Acurácia treino: ${pct(info.accTreino)}
Acurácia VALIDAÇÃO: ${pct(info.accValidacao)}`;
  $('#comoParams').textContent = `${info.parametros} parâmetros`;
  const origem = !info.sinteticas ? `${info.amostras} amostras em ${info.sessoes} gravações pela webcam`
    : info.sinteticas === info.amostras ? `${info.amostras} amostras sintéticas (pessoas virtuais geradas a partir dos moldes)`
    : `${info.amostras - info.sinteticas} amostras gravadas pela webcam + ${info.sinteticas} sintéticas`;
  $('#comoDados').textContent = `${origem}, ${N_CLASSES} classes (${N_CLASSES - 1} poses + "parado").`;
  $('#comoRes').textContent = `Acurácia de validação: ${pct(info.accValidacao)} · treino em ${info.segundos}s no próprio navegador.`;
}

$('#treinar').onclick = async () => {
  const b = $('#treinar'); b.disabled = true; b.textContent = '⏳ Treinando…';
  try {
    const info = await rede.treinar({
      epocas: +$('#epocas').value || 60,
      aoFimDaEpoca: (ep, logs, hist) => {
        b.textContent = `⏳ Época ${ep}/${+$('#epocas').value || 60}`;
        desenharResultados({ historico: hist, confusao: null, data: '…', amostras: rede.dados.length, sessoes: '…', treino: '…', treinoAumentado: '…', validacao: '…', parametros: '…', epocas: ep, segundos: '…', accTreino: logs.acc, accValidacao: logs.val_acc });
      },
    });
    desenharResultados(info); Som.sucesso();
  } catch (e) { alert(e.message); }
  b.disabled = false; b.textContent = '🧠 Treinar a rede';
};
$('#exportar').onclick = () => rede.exportarTudo();
$('#apagarSint').onclick = () => {
  if (!confirm('Apagar as amostras sintéticas e ficar só com as gravações da webcam? (depois treine de novo)')) return;
  rede.apagarSinteticos(); atualizarContagens();
};
$('#importar').onclick = () => $('#arqImport').click();
$('#arqImport').onchange = async e => {
  try { await rede.importarDados(e.target.files[0]); atualizarContagens(); alert('Dados importados! Agora treine a rede.'); }
  catch (err) { alert('Erro: ' + err.message); }
  e.target.value = '';
};

// ---------------------------------------------------------------- PLACAR
const CHAVE_PLACAR = 'paredeMaluca.placar.v2'; // v2: placar novo para a versão com níveis (o v1 era do jogo antigo, mais fácil)
const lerPlacar = () => JSON.parse(localStorage.getItem(CHAVE_PLACAR) || '[]');
function salvarNoPlacar() {
  const nome = $('#nome').value.trim() || `Jogador ${lerPlacar().length + 1}`;
  const l = lerPlacar(); l.push({ nome, pontos: jogo.pontos, nivel: nivel(), data: Date.now() });
  l.sort((a, b) => b.pontos - a.pontos || a.data - b.data);
  localStorage.setItem(CHAVE_PLACAR, JSON.stringify(l.slice(0, 50)));
  resetarJogo(); trocarModo('placar', nome);
}
function mostrarPlacar(destaque) {
  const l = lerPlacar().slice(0, 10);
  $('#listaPlacar').innerHTML = l.length ? l.map(p => `<li${p.nome === destaque ? ' style="color:#ffd23f"' : ''}>${p.nome.replace(/[<>&]/g, '')} <span class="tag">${p.nivel ? 'nível ' + p.nivel : ''}</span><b>${p.pontos}</b></li>`).join('') : '<li>Ninguém jogou ainda. Seja o primeiro!</li>';
}
$('#salvar').onclick = salvarNoPlacar;

/** Pódio com os 3 melhores na tela inicial (para chamar o público do estande). */
function mostrarTop3() {
  const l = lerPlacar().slice(0, 3), med = ['🥇', '🥈', '🥉'];
  $('#top3').innerHTML = `<h4>🏆 TOP 3</h4>` + (l.length
    ? l.map((p, i) => `<div class="pos p${i + 1}"><span>${med[i]}</span><b>${p.nome.replace(/[<>&]/g, '')}</b><i>${p.pontos}</i></div>`).join('')
    : '<p>Ninguém no ranking ainda.<br>Seja o primeiro!</p>');
}
$('#zerarPlacar').onclick = e => { e.preventDefault(); if (confirm('Zerar o placar?')) { localStorage.removeItem(CHAVE_PLACAR); mostrarPlacar(); mostrarTop3(); } };

// ---------------------------------------------------------------- MODOS / TECLAS
function trocarModo(m, extra) {
  modo = m;
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('ativo', b.dataset.modo === m));
  $('#lab').classList.toggle('oculto', m !== 'lab');
  $('#placar').classList.toggle('oculto', m !== 'placar');
  $('#como').classList.toggle('oculto', m !== 'como');
  document.body.classList.toggle('modo-lab', m === 'lab');
  if (m !== 'jogo') { if (jogo.estado !== 'espera') resetarJogo(); central(''); }
  if (m === 'placar') mostrarPlacar(extra);
  if (m === 'lab') montarLab();
}
document.querySelectorAll('#menu button').forEach(b => b.onclick = () => trocarModo(b.dataset.modo));
$('#como').onclick = () => trocarModo('jogo');
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') {
    if (e.key === 'Enter' && e.target.id === 'nome') salvarNoPlacar();
    if (e.key === 'Escape' && e.target.id === 'nome') { resetarJogo(); }
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (jogo.estado === 'fim') resetarJogo(); trocarModo('jogo'); }
  else if (k === 'j') trocarModo('jogo');
  else if (k === 'l') trocarModo('lab');
  else if (k === 'p') trocarModo('placar');
  else if (k === 'h') trocarModo(modo === 'como' ? 'jogo' : 'como');
  else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  else if (k === 'enter' && modo === 'jogo' && jogo.estado === 'espera') iniciarPartida();
});

// ---------------------------------------------------------------- TELA INICIAL (cartão "faça a pose para começar")
function montarInicio() {
  const pose = POSES[indicePose(CFG.poseParaComecar)];
  $('#inicio').innerHTML = '';
  const el = document.createElement('div'); el.className = 'dif'; el.id = 'comecar';
  el.appendChild(iconePose(pose.chave, 96));
  el.insertAdjacentHTML('beforeend', `<b>▶ JOGAR</b><small>faça ${pose.emoji} ${pose.nome.toUpperCase()}</small><kbd>Enter</kbd><div class="carga"><i></i></div>`);
  $('#inicio').appendChild(el);
}

// ---------------------------------------------------------------- LOOP
function loop() {
  requestAnimationFrame(loop);
  const agora = performance.now();
  detectar(agora);
  const g = desenharFundo();
  const naInicial = modo === 'jogo' && jogo.estado === 'espera' && !!rede.modelo;
  $('#inicio').classList.toggle('oculto', !naInicial);
  $('#top3').classList.toggle('oculto', !naInicial);
  if (modo === 'jogo') atualizarJogo(agora, g);
  else if (lm) desenharEsqueleto(ctx, lm.map(p => paraTela(p, g)));
  fx.desenharEfeitos(ctx, W, H, agora);
  if (modo === 'lab') atualizarGravacao(agora);
  atualizarRaioX();
  $('#status').innerHTML = `${fpsT.length} fps · pose ${landmarker?._dev ?? '…'} · rede ${rede.modelo ? '✅' : '❌ não treinada'}`;
}

(async () => {
  redimensionar(); montarRaioX(); montarInicio(); mostrarTop3();
  $('#comoArq').textContent = `26 → 64 → 32 → ${N_CLASSES} neurônios`;
  central('Carregando…<small>câmera e modelos de IA</small>');
  const origem = await rede.carregarModelo();
  await iniciarCamera();
  try { await iniciarMediaPipe(); }
  catch (e) { central(`Erro ao carregar o MediaPipe<small>${e.message}</small>`, 'ruim'); console.error(e); }
  if (rede.info) desenharResultados(rede.info);
  console.log('modelo:', origem);
  central('');
  loop();
})();
window.__app = { jogo, rede, CFG };
