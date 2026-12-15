// "Boom" de la pantalla inicial: las plantillas empiezan amontonadas y chuecas
// detrás de Toogi; la bolsa tiembla (y el montón con ella), estalla, y las 8
// miniaturas salen volando hasta quedar regadas alrededor del chat, flotando
// con un vaivén suave. Todo en CSS: una sola vez por montaje y sin movimiento
// si el sistema pide reducirlo.

// Cada tarjeta: posición inicial en el montón (px desde el centro de la bolsa,
// giro), destino en móvil (vw, px), en móvil de la portada (mh: sin las
// sugerencias la caja es más corta y el título va en una línea, así que las
// tarjetas se reparten junto a la bolsa y bajo la caja, nunca sobre el título)
// y en escritorio (vw, px), giro final y retardo de salida.
const CARDS = [
  { src: '/assets/templates/burst/mediterraneo.jpg', pile: [-70, -34, -18], m: [-42, -30], mh: [-42, -36], d: [-37, -10], rot: -10, delay: 0 },
  { src: '/assets/templates/burst/caribe.jpg', pile: [74, -28, 16], m: [42, -10], mh: [42, -20], d: [37, 0], rot: 9, delay: 40 },
  { src: '/assets/templates/burst/nature.jpg', pile: [-52, 22, -8], m: [-42, 140], mh: [-42, 54], d: [-31, 160], rot: 7, delay: 90 },
  { src: '/assets/templates/burst/atlantico.jpg', pile: [60, 26, 10], m: [42, 130], mh: [42, 60], d: [32, 170], rot: -7, delay: 130 },
  { src: '/assets/templates/burst/adriatico.jpg', pile: [-86, 8, -27], m: [-42, 370], mh: [-42, 330], d: [-38, 350], rot: -5, delay: 170 },
  { src: '/assets/templates/burst/indico.jpg', pile: [90, 4, 25], m: [42, 390], mh: [42, 345], d: [39, 360], rot: 6, delay: 210 },
  { src: '/assets/templates/burst/pacifico.jpg', pile: [-28, -56, -4], m: [-42, 530], mh: [-42, 430], d: [-27, 540], rot: 9, delay: 250 },
  { src: '/assets/templates/bauhaus.svg', pile: [34, -60, 6], m: [42, 555], mh: [42, 445], d: [27, 550], rot: -9, delay: 290 },
];

// Modo quieto (hero de la landing): sin temblor ni estallido. Las tarjetas
// quedan en abanico detrás de Toogi, asomando por los lados y por arriba, con
// el vaivén suave. Mismo orden que CARDS: [x, y, giro] en px desde el centro
// de la bolsa en escritorio; en móvil se multiplican por --fk. Las de afuera
// van primero para que las de adentro les queden encima.
const FAN: [number, number, number][] = [
  [-210, 22, -17],
  [210, 26, 16],
  [-155, -30, -10],
  [155, -26, 11],
  [-92, -62, -5],
  [92, -58, 6],
  [-30, -80, -2],
  [32, -84, 3],
];

const FLY_MS = 950; // duración del vuelo; el flotar empieza al aterrizar
const BOOM_MS = 1750; // momento del estallido (tras el temblor)

// Todos los retardos suman --t0 (0 por defecto). La portada llega
// prerenderizada (landing.html) y la animación arranca en el HTML estático;
// cuando React reemplaza ese DOM, un --t0 negativo con lo ya transcurrido hace
// que cada animación siga donde iba en vez de volver a empezar desde el montón.
const T0 = 'var(--t0,0ms)';

const CSS = `
.burst-layer{--oy:96px;--pile-k:.6;--ss:.9}
@media (min-width:768px){.burst-layer{--oy:136px;--pile-k:1;--ss:.5}}
.burst-mascot{animation:burst-shake 1.2s ease-in-out calc(.5s + ${T0}) both,burst-pop .6s cubic-bezier(.3,1.3,.5,1) calc(${BOOM_MS}ms + ${T0}) forwards}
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
.burst-ring{position:absolute;left:50%;top:var(--oy);width:140px;height:140px;margin:-70px 0 0 -70px;border-radius:9999px;border:3px solid rgba(124,58,237,.5);opacity:0;animation:burst-ring .8s ease-out calc(${BOOM_MS}ms + ${T0}) forwards}
.burst-ring.b{border-width:2px;animation-delay:calc(${BOOM_MS + 90}ms + ${T0})}
@keyframes burst-ring{0%{opacity:.9;transform:scale(.25)}100%{opacity:0;transform:scale(3.6)}}
.burst-card{position:absolute;left:50%;top:var(--oy);width:58px;
  --tx:var(--tx-m);--ty:var(--ty-m);
  --pile:translate(calc(-50% + var(--sx) * var(--pile-k)),calc(-50% + var(--sy) * var(--pile-k))) scale(var(--ss)) rotate(var(--srot));
  transform:var(--pile);
  animation:burst-jitter 1.25s ease-in-out calc(.5s + ${T0}) both,burst-fly ${FLY_MS}ms cubic-bezier(.2,.9,.3,1.18) calc(var(--d) + ${T0}) forwards;will-change:transform}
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
.burst-float{display:block;animation:burst-float var(--fdur) ease-in-out calc(var(--fdelay) + ${T0}) infinite}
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
.burst-layer.still{--fk:.55}
.burst-layer.still .burst-card{width:70px;animation:none;transform:translate(calc(-50% + var(--fx) * var(--fk)),calc(-50% + var(--fy) * var(--fk))) rotate(var(--rot))}
@media (min-width:768px){.burst-layer.still{--fk:1}.burst-layer.still .burst-card{width:128px}}
@media (prefers-reduced-motion:reduce){
  .burst-mascot,.burst-ring,.burst-float{animation:none}
  .burst-card{animation:none;transform:translate(calc(-50% + var(--tx)),calc(-50% + var(--ty))) rotate(var(--rot))}
}
`;

// Clase para la bolsa de Toogi (tiembla y estalla).
export const MASCOT_BURST_CLASS = 'burst-mascot';

// Estilo para el contenedor de la bolsa y la capa (ahí se hereda --t0). Solo
// aplica la primera vez que se monta sobre una página prerenderizada: ahí la
// animación ya corre desde el primer pintado y debe continuar, no reiniciarse.
// Al volver a la portada después (navegación interna) el boom se repite entero.
let resumed = false;
export function burstResumeStyle(): React.CSSProperties | undefined {
  if (resumed || typeof window === 'undefined' || !(window as any).__prerendered) return undefined;
  resumed = true;
  const paint = performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint');
  const elapsed = Math.max(0, performance.now() - (paint?.startTime ?? 0));
  return { '--t0': `-${Math.round(elapsed)}ms` } as React.CSSProperties;
}

export const TemplateBurst = ({ home = false, still = false }: { home?: boolean; still?: boolean }) => (
  <div aria-hidden className={`burst-layer pointer-events-none absolute inset-0 z-0 overflow-visible ${still ? 'still' : ''}`}>
    <style>{CSS}</style>
    {!still && <span className="burst-ring" />}
    {!still && <span className="burst-ring b" />}
    {CARDS.map((c, i) => (
      <span
        key={c.src}
        className="burst-card"
        style={
          {
            '--sx': `${c.pile[0]}px`,
            '--sy': `${c.pile[1]}px`,
            '--srot': `${c.pile[2]}deg`,
            '--tx-m': `${(home ? c.mh : c.m)[0]}vw`,
            '--ty-m': `${(home ? c.mh : c.m)[1]}px`,
            '--tx-d': `${c.d[0]}vw`,
            '--ty-d': `${c.d[1]}px`,
            '--rot': `${still ? FAN[i][2] : c.rot}deg`,
            '--fx': `${FAN[i][0]}px`,
            '--fy': `${FAN[i][1]}px`,
            '--d': `${BOOM_MS + c.delay}ms`,
            '--fdur': `${5.5 + (i % 4) * 0.7}s`,
            // Quietas: el vaivén ya va a medio ciclo desde el inicio, cada una en otro punto
            '--fdelay': still ? `-${(i * 0.9).toFixed(1)}s` : `${BOOM_MS + c.delay + FLY_MS}ms`,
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
