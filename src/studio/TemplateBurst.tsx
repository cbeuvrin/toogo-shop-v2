// "Boom" de la pantalla inicial: las plantillas empiezan amontonadas y chuecas
// detrás de Toogi; la bolsa tiembla (y el montón con ella), estalla, y las 8
// miniaturas salen volando hasta quedar regadas alrededor del chat, flotando
// con un vaivén suave. Todo en CSS: una sola vez por montaje y sin movimiento
// si el sistema pide reducirlo.

// Cada tarjeta: posición inicial en el montón (px desde el centro de la bolsa,
// giro), destino en móvil (vw, px) y en escritorio (vw, px), giro final y
// retardo de salida.
const CARDS = [
  { src: '/assets/templates/burst/mediterraneo.jpg', pile: [-70, -34, -18], m: [-42, -30], d: [-37, -10], rot: -10, delay: 0 },
  { src: '/assets/templates/burst/caribe.jpg', pile: [74, -28, 16], m: [42, -10], d: [37, 0], rot: 9, delay: 40 },
  { src: '/assets/templates/burst/nature.jpg', pile: [-52, 22, -8], m: [-42, 140], d: [-31, 160], rot: 7, delay: 90 },
  { src: '/assets/templates/burst/atlantico.jpg', pile: [60, 26, 10], m: [42, 130], d: [32, 170], rot: -7, delay: 130 },
  { src: '/assets/templates/burst/adriatico.jpg', pile: [-86, 8, -27], m: [-42, 370], d: [-38, 350], rot: -5, delay: 170 },
  { src: '/assets/templates/burst/indico.jpg', pile: [90, 4, 25], m: [42, 390], d: [39, 360], rot: 6, delay: 210 },
  { src: '/assets/templates/burst/pacifico.jpg', pile: [-28, -56, -4], m: [-42, 530], d: [-27, 540], rot: 9, delay: 250 },
  { src: '/assets/templates/bauhaus.svg', pile: [34, -60, 6], m: [42, 555], d: [27, 550], rot: -9, delay: 290 },
];

const FLY_MS = 950; // duración del vuelo; el flotar empieza al aterrizar
const BOOM_MS = 1750; // momento del estallido (tras el temblor)

const CSS = `
.burst-layer{--oy:96px;--pile-k:.6;--ss:.9}
@media (min-width:768px){.burst-layer{--oy:136px;--pile-k:1;--ss:.5}}
.burst-mascot{animation:burst-shake 1.2s ease-in-out .5s both,burst-pop .6s cubic-bezier(.3,1.3,.5,1) ${BOOM_MS}ms forwards}
@keyframes burst-shake{
  0%,8%{transform:rotate(0) scale(1)}
  16%{transform:rotate(-2deg) scale(1.01)}24%{transform:rotate(2deg) scale(1.02)}
  32%{transform:rotate(-4deg) scale(1.04)}40%{transform:rotate(4deg) scale(1.05)}
  48%{transform:rotate(-6deg) scale(1.07)}56%{transform:rotate(6deg) scale(1.09)}
  64%{transform:rotate(-7deg) scale(1.11)}72%{transform:rotate(7deg) scale(1.13)}
  80%{transform:rotate(-8deg) scale(1.15)}88%{transform:rotate(8deg) scale(1.17)}
  94%{transform:rotate(-6deg) scale(1.19)}100%{transform:rotate(0) scale(1.2)}
}
@keyframes burst-pop{
  0%{transform:scale(1.2)}35%{transform:scale(1.45)}60%{transform:scale(.9)}80%{transform:scale(1.05)}100%{transform:scale(1)}
}
.burst-ring{position:absolute;left:50%;top:var(--oy);width:140px;height:140px;margin:-70px 0 0 -70px;border-radius:9999px;border:3px solid rgba(124,58,237,.5);opacity:0;animation:burst-ring .8s ease-out ${BOOM_MS}ms forwards}
.burst-ring.b{border-width:2px;animation-delay:${BOOM_MS + 90}ms}
@keyframes burst-ring{0%{opacity:.9;transform:scale(.25)}100%{opacity:0;transform:scale(3.6)}}
.burst-card{position:absolute;left:50%;top:var(--oy);width:58px;
  --tx:var(--tx-m);--ty:var(--ty-m);
  --pile:translate(calc(-50% + var(--sx) * var(--pile-k)),calc(-50% + var(--sy) * var(--pile-k))) scale(var(--ss)) rotate(var(--srot));
  transform:var(--pile);
  animation:burst-jitter 1.25s ease-in-out .5s both,burst-fly ${FLY_MS}ms cubic-bezier(.2,.9,.3,1.18) var(--d) forwards;will-change:transform}
@media (min-width:768px){.burst-card{width:128px;--tx:var(--tx-d);--ty:var(--ty-d)}}
@media (min-width:1024px){.burst-card{width:160px}}
@keyframes burst-jitter{
  0%,30%,100%{transform:var(--pile)}
  45%{transform:var(--pile) translate(-2px,1px) rotate(-1deg)}
  60%{transform:var(--pile) translate(2px,-1px) rotate(1deg)}
  75%{transform:var(--pile) translate(-3px,2px) rotate(-2deg)}
  90%{transform:var(--pile) translate(3px,-2px) rotate(2deg)}
}
@keyframes burst-fly{
  0%{transform:var(--pile)}
  100%{transform:translate(calc(-50% + var(--tx)),calc(-50% + var(--ty))) scale(1) rotate(var(--rot))}
}
.burst-float{display:block;animation:burst-float var(--fdur) ease-in-out var(--fdelay) infinite}
.burst-float.b{animation-name:burst-float-b}
@keyframes burst-float{
  0%,100%{transform:translate(0,0) rotate(0)}
  25%{transform:translate(5px,-8px) rotate(1.5deg)}
  50%{transform:translate(-3px,-13px) rotate(-1deg)}
  75%{transform:translate(-7px,-4px) rotate(1deg)}
}
@keyframes burst-float-b{
  0%,100%{transform:translate(0,0) rotate(0)}
  25%{transform:translate(-6px,-6px) rotate(-1.5deg)}
  50%{transform:translate(4px,-12px) rotate(1deg)}
  75%{transform:translate(7px,-3px) rotate(-1deg)}
}
@media (prefers-reduced-motion:reduce){
  .burst-mascot,.burst-ring,.burst-float{animation:none}
  .burst-card{animation:none;transform:translate(calc(-50% + var(--tx)),calc(-50% + var(--ty))) rotate(var(--rot))}
}
`;

// Clase para la bolsa de Toogi (tiembla y estalla).
export const MASCOT_BURST_CLASS = 'burst-mascot';

export const TemplateBurst = () => (
  <div aria-hidden className="burst-layer pointer-events-none absolute inset-0 z-0 overflow-visible">
    <style>{CSS}</style>
    <span className="burst-ring" />
    <span className="burst-ring b" />
    {CARDS.map((c, i) => (
      <span
        key={c.src}
        className="burst-card"
        style={
          {
            '--sx': `${c.pile[0]}px`,
            '--sy': `${c.pile[1]}px`,
            '--srot': `${c.pile[2]}deg`,
            '--tx-m': `${c.m[0]}vw`,
            '--ty-m': `${c.m[1]}px`,
            '--tx-d': `${c.d[0]}vw`,
            '--ty-d': `${c.d[1]}px`,
            '--rot': `${c.rot}deg`,
            '--d': `${BOOM_MS + c.delay}ms`,
            '--fdur': `${5.5 + (i % 4) * 0.7}s`,
            '--fdelay': `${BOOM_MS + c.delay + FLY_MS}ms`,
          } as React.CSSProperties
        }
      >
        <span className={`burst-float rounded-xl bg-white p-1 shadow-[0_12px_32px_rgba(17,24,39,0.16)] ring-1 ring-black/5 md:rounded-2xl md:p-1.5 ${i % 2 ? 'b' : ''}`}>
          <img src={c.src} alt="" className="aspect-square w-full rounded-lg object-cover object-top md:rounded-xl" loading="eager" decoding="async" draggable={false} />
        </span>
      </span>
    ))}
  </div>
);
