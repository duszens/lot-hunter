/**
 * Obrazek okazji w formacie stories (1080×1920, Instagram / Facebook / WhatsApp), rysowany w przeglądarce
 * na płótnie — działa dla każdej okazji, bez serwera. Udostępnianie plikiem (telefon) albo pobranie PNG.
 */
import type { Deal } from './api';
import { flagEmoji } from './format';

const W = 1080;
const H = 1920;
const SANS = "'Sofia Sans Semi Condensed Variable', 'Sofia Fallback', system-ui, sans-serif";
const MONO = "'Azeret Mono Variable', ui-monospace, monospace";
const C = { bg: '#0e151c', panel: '#131d26', line: '#24323f', ink: '#e4ecf1', ink2: '#a9b8c4', muted: '#7d8f9d', cyan: '#5ad2e6', green: '#63db95', magenta: '#f25cd0', amber: '#f5b547' };
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DAYS = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob'];
const day = (s: string) => `${DAYS[new Date(`${s}T12:00:00Z`).getUTCDay()]}. ${Number(s.slice(8))} ${MONTHS[Number(s.slice(5, 7)) - 1]}`;
const zl = (n: number) => `${Math.round(n).toLocaleString('pl-PL')} zł`;
const FROM: Record<string, string> = { KTW: 'z Katowic', KRK: 'z Krakowa', WRO: 'z Wrocławia', OSR: 'z Ostrawy', RZE: 'z Rzeszowa', VIE: 'z Wiednia', BUD: 'z Budapesztu', PRG: 'z Pragi', BER: 'z Berlina' };

/** Tekst dopasowany do szerokości: zmniejsza czcionkę, aż się zmieści. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 800, font = SANS) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(text).width <= max) break;
    s -= 4;
  } while (s > 24);
  return s;
}

export async function storyImage(d: Deal): Promise<Blob> {
  await document.fonts?.ready;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  // tło: ciemne z poświatą i siatką radaru
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.75, 520, 40, W * 0.75, 520, 900);
  glow.addColorStop(0, 'rgba(90,210,230,0.22)');
  glow.addColorStop(1, 'rgba(90,210,230,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(90,210,230,0.10)';
  ctx.lineWidth = 2;
  for (let r = 160; r < 1100; r += 160) {
    ctx.beginPath();
    ctx.arc(W * 0.75, 520, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // trasa: łuk z lotniska wylotu do celu
  const a = { x: 170, y: 760 };
  const b = { x: 900, y: 360 };
  ctx.strokeStyle = C.magenta;
  ctx.lineWidth = 6;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo(420, 260, b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const [p, col, r] of [
    [a, C.ink, 14],
    [b, C.cyan, 22],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = `700 40px ${MONO}`;
  ctx.fillStyle = C.ink2;
  ctx.fillText(d.origin.code, a.x - 40, a.y + 70);
  ctx.fillStyle = C.cyan;
  ctx.fillText(d.destination.code, b.x - 50, b.y - 50);

  // logo
  ctx.fillStyle = C.ink;
  ctx.font = `800 52px ${SANS}`;
  ctx.fillText('Lot Hunter', 80, 140);
  ctx.fillStyle = C.muted;
  ctx.font = `600 34px ${SANS}`;
  ctx.fillText('okazje lotnicze z Katowic i Krakowa', 80, 190);

  // miasto i rabat
  let y = 1000;
  const city = `${d.destination.city} ${flagEmoji(d.destination.countryCode)}`;
  ctx.fillStyle = C.ink;
  fit(ctx, city, W - 160, 132);
  ctx.fillText(city, 80, y);
  y += 70;
  ctx.fillStyle = C.ink2;
  ctx.font = `600 44px ${SANS}`;
  ctx.fillText(`${d.destination.country} · ${FROM[d.origin.code] ?? d.origin.code}`, 80, y);

  // cena
  y += 230;
  ctx.fillStyle = C.ink;
  ctx.font = `800 230px ${SANS}`;
  const price = zl(d.price);
  ctx.fillText(price, 74, y);
  const pw = ctx.measureText(price).width;
  if (d.discount >= 0.1) {
    const badge = `−${Math.round(d.discount * 100)}%`;
    ctx.font = `800 72px ${MONO}`;
    const bw = ctx.measureText(badge).width + 48;
    const bx = Math.min(W - bw - 60, 74 + pw + 30);
    ctx.fillStyle = 'rgba(99,219,149,0.15)';
    ctx.strokeStyle = C.green;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, y - 150, bw, 104, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.green;
    ctx.fillText(badge, bx + 24, y - 72);
  }
  y += 70;
  ctx.fillStyle = C.ink2;
  ctx.font = `600 46px ${SANS}`;
  const what = d.inbound ? 'tam i z powrotem, za osobę' : 'w jedną stronę, za osobę';
  ctx.fillText(what, 80, y);
  if (d.typicalPrice > d.price) {
    const tw = ctx.measureText(what).width;
    ctx.fillStyle = C.muted;
    const t = `zwykle ${zl(d.typicalPrice)}`;
    ctx.fillText(t, 80 + tw + 30, y);
    const w = ctx.measureText(t).width;
    ctx.strokeStyle = C.muted;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(80 + tw + 30 + ctx.measureText('zwykle ').width, y - 16);
    ctx.lineTo(80 + tw + 30 + w, y - 16);
    ctx.stroke();
  }

  // karta z terminem i dodatkami
  y += 70;
  const lines = [
    `${day(d.outbound.date)}${d.inbound ? `  →  ${day(d.inbound.date)}` : ''}${d.nights ? ` · ${d.nights} ${d.nights === 1 ? 'noc' : d.nights < 5 ? 'noce' : 'nocy'}` : ''}`,
    ...(d.weather ? [`${Math.round(d.weather.tmax)}°C w dzień${d.weather.sea != null && d.weather.sea >= 19 ? ` · morze ${Math.round(d.weather.sea)}°C` : ''}`] : []),
    ...(d.hotel ? [`z hotelem ${d.hotel.exact ? '' : 'ok. '}${zl(d.hotel.perPerson)} na osobę`] : []),
    ...(d.leave && d.leave.leave === 0 ? ['bez brania urlopu'] : []),
  ];
  const ch = 60 + lines.length * 72;
  ctx.fillStyle = C.panel;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(60, y, W - 120, ch, 28);
  ctx.fill();
  ctx.stroke();
  lines.forEach((l, i) => {
    ctx.fillStyle = i === 0 ? C.ink : C.ink2;
    ctx.font = `${i === 0 ? 700 : 600} 46px ${SANS}`;
    ctx.fillText(l, 100, y + 82 + i * 72);
  });

  // stopka
  ctx.fillStyle = C.cyan;
  ctx.font = `800 56px ${SANS}`;
  ctx.fillText('lot-hunter.xyz', 80, H - 150);
  ctx.fillStyle = C.muted;
  ctx.font = `600 32px ${SANS}`;
  ctx.fillText('Ceny bez bagażu rejestrowanego, mogą się zmienić.', 80, H - 96);

  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Nie udało się zapisać obrazka'))), 'image/png'));
}

/** Udostępnij obrazek (telefon) albo pobierz plik PNG. */
export async function shareStory(d: Deal) {
  const blob = await storyImage(d);
  const name = `lot-hunter-${d.destination.code.toLowerCase()}-${d.outbound.date}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${d.destination.city} — Lot Hunter` });
      return;
    } catch {
      // anulowane — pobieramy
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
