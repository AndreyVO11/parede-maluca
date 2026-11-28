// Parede Maluca - efeitos visuais "de game show": tijolos voando, confete, poeira, holofotes e flash.
// Tudo é desenhado no mesmo canvas do jogo (sem imagens externas, funciona offline).

const particulas = []; // {tipo, x, y, vx, vy, g, rot, vr, w, h, cor, vida, t}
let flash = 0;         // 0..1: clarão branco que some sozinho
let ultimoT = 0;

const rnd = (a, b) => a + Math.random() * (b - a);
const CORES_CONFETE = ['#ffd23f', '#ff3e7f', '#3dffa2', '#3ec5ff', '#ffffff', '#b46bff'];

/** Cor de tijolo para cada nível (a parede muda de cor quando o nível sobe). */
const MATIZES = [14, 200, 275, 145, 40, 330, 180];
export const matizDoNivel = nivel => MATIZES[(nivel - 1) % MATIZES.length];

/** A parede explode: pedaços de tijolo voam do centro para fora (e para "perto" da câmera). */
export function explodirParede(W, H, matiz) {
  const bh = H / 14, cx = W / 2, cy = H * 0.53;
  for (let i = 0; i < 80; i++) {
    const x = rnd(0, W), y = rnd(0, H);
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1, v = rnd(0.5, 1.4) * H;
    particulas.push({ tipo: 'tijolo', x, y, vx: dx / d * v, vy: dy / d * v - rnd(0.2, 0.6) * H, g: 2.6 * H,
      rot: rnd(0, 6.3), vr: rnd(-9, 9), w: bh * rnd(0.8, 2.2), h: bh * rnd(0.5, 1), vida: rnd(0.9, 1.4), t: 0,
      cor: `hsl(${matiz} ${rnd(45, 65) | 0}% ${rnd(32, 46) | 0}%)` });
  }
  flash = 0.55;
}

/** Bateu: poeira e caquinhos caindo na frente da parede. */
export function poeira(W, H, matiz) {
  for (let i = 0; i < 40; i++) {
    const x = rnd(W * 0.15, W * 0.85), y = rnd(H * 0.2, H * 0.8);
    particulas.push({ tipo: 'tijolo', x, y, vx: rnd(-0.3, 0.3) * H, vy: rnd(-0.5, 0) * H, g: 2.2 * H,
      rot: rnd(0, 6.3), vr: rnd(-6, 6), w: H * rnd(0.01, 0.035), h: H * rnd(0.01, 0.025), vida: rnd(0.6, 1.1), t: 0,
      cor: `hsl(${matiz} 40% ${rnd(25, 45) | 0}%)` });
  }
}

/** Chuva de confete (PERFEITO, nível novo, recorde). */
export function confete(W, H, n = 120) {
  for (let i = 0; i < n; i++) {
    particulas.push({ tipo: 'confete', x: rnd(0, W), y: rnd(-H * 0.4, 0), vx: rnd(-0.1, 0.1) * H, vy: rnd(0.15, 0.4) * H, g: 0.15 * H,
      rot: rnd(0, 6.3), vr: rnd(-8, 8), w: H * rnd(0.008, 0.016), h: H * rnd(0.016, 0.03), vida: rnd(2.2, 3.5), t: 0,
      cor: CORES_CONFETE[i % CORES_CONFETE.length], fase: rnd(0, 6.3) });
  }
}

export function clarao(intensidade = 0.5) { flash = Math.max(flash, intensidade); }
export function limparEfeitos() { particulas.length = 0; flash = 0; }

/** Holofotes de palco varrendo a tela (desenhados por cima do vídeo, antes da parede). */
export function holofotes(ctx, W, H, agora, forca = 1) {
  const s = agora / 1000;
  const fontes = [
    { x: 0, y: H, ang: -Math.PI / 4 + Math.sin(s * 0.7) * 0.45, cor: '255,62,127' },
    { x: W, y: H, ang: -3 * Math.PI / 4 + Math.sin(s * 0.9 + 2) * 0.45, cor: '62,197,255' },
    { x: W / 2, y: 0, ang: Math.PI / 2 + Math.sin(s * 0.6 + 4) * 0.6, cor: '255,210,63' },
  ];
  const L = Math.hypot(W, H), abertura = 0.13;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const f of fontes) {
    const g = ctx.createLinearGradient(f.x, f.y, f.x + Math.cos(f.ang) * L, f.y + Math.sin(f.ang) * L);
    g.addColorStop(0, `rgba(${f.cor},${0.22 * forca})`); g.addColorStop(1, `rgba(${f.cor},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x + Math.cos(f.ang - abertura) * L, f.y + Math.sin(f.ang - abertura) * L);
    ctx.lineTo(f.x + Math.cos(f.ang + abertura) * L, f.y + Math.sin(f.ang + abertura) * L);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/** Atualiza e desenha as partículas e o clarão. Chamar uma vez por quadro, por cima de tudo. */
export function desenharEfeitos(ctx, W, H, agora) {
  const dt = Math.min(0.05, (agora - (ultimoT || agora)) / 1000); ultimoT = agora;
  for (let i = particulas.length - 1; i >= 0; i--) {
    const p = particulas[i];
    p.t += dt; if (p.t >= p.vida) { particulas.splice(i, 1); continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    if (p.tipo === 'confete') p.x += Math.sin(p.t * 4 + p.fase) * H * 0.002;
    const k = p.t / p.vida, cresce = p.tipo === 'tijolo' && p.w > H * 0.04 ? 1 + p.t * 0.9 : 1; // tijolos "vêm na sua direção"
    ctx.save(); ctx.globalAlpha = Math.min(1, (1 - k) * 2);
    ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(cresce, p.tipo === 'confete' ? Math.cos(p.t * 6 + p.fase) : cresce);
    ctx.fillStyle = p.cor; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    if (p.tipo === 'tijolo') { ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * 0.18); }
    ctx.restore();
  }
  if (flash > 0.01) {
    ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, W, H);
    flash *= Math.pow(0.02, dt); // some em ~1/4 s
  }
}
