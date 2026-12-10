import { Capacitor } from '@capacitor/core';
import type { Match } from '../../core/model';
import { finalScore } from '../../core/util';
import { dayLabel, matchLocalDate } from './format';

/** Draws a clean result card (1080x1350) and shares or downloads it. Returns a status message. */
export async function shareResultCard(m: Match): Promise<string | null> {
  const s = finalScore(m.score);
  if (!s) return null;
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  await document.fonts?.ready;
  x.fillStyle = '#0c0d0f'; x.fillRect(0, 0, W, H);
  // Halfspace mark (through-pass H)
  x.save(); x.translate(96, 96); x.scale(120 / 256, 120 / 256);
  x.fillStyle = '#f3f0e9'; x.beginPath(); x.moveTo(96, 140); x.lineTo(160, 123); x.lineTo(160, 155); x.lineTo(96, 172); x.closePath(); x.fill();
  x.fillStyle = '#ff6b4a'; roundRect(x, 56, 36, 48, 184, 24); x.fill();
  x.fillStyle = '#f3f0e9'; roundRect(x, 152, 36, 48, 184, 24); x.fill();
  x.restore();
  x.fillStyle = '#f3f0e9';
  x.font = '600 38px "Bricolage Grotesque Variable", Inter, sans-serif';
  x.fillText('Halfspace', 236, 172);
  x.fillStyle = '#b6b3ac';
  x.font = '500 34px "Inter Variable", sans-serif';
  x.fillText(`${m.compName}${m.round ? ' · ' + m.round : ''}`.slice(0, 52), 96, 330);
  x.fillText(dayLabel(matchLocalDate(m)), 96, 380);
  x.fillStyle = '#f3f0e9';
  x.font = '700 300px "Bricolage Grotesque Variable", sans-serif';
  x.textAlign = 'center';
  x.fillText(`${s[0]}–${s[1]}`, W / 2, 790);
  x.font = '650 56px "Inter Variable", sans-serif';
  wrapCenter(x, m.home.name, W / 2, 470, 880, 62);
  wrapCenter(x, m.away.name, W / 2, 930, 880, 62);
  x.font = '500 34px "Inter Variable", sans-serif';
  x.fillStyle = '#b6b3ac';
  const extra = m.score.pen ? `${m.score.pen[0]}–${m.score.pen[1]} on penalties` : m.score.et ? 'After extra time' : 'Full-time';
  x.fillText(extra, W / 2, 1060);
  x.textAlign = 'left';
  x.font = '500 26px "Inter Variable", sans-serif';
  x.fillStyle = '#7d7b76';
  x.fillText('Data: ' + [...new Set(m.sources.map((s) => s.provider))].join(', '), 96, H - 96);
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
  const name = `${m.home.name}-${m.away.name}-${m.date}.png`.replace(/[^\w.-]+/g, '-');
  if (Capacitor.isNativePlatform()) {
    try {
      const { Share } = await import('@capacitor/share');
      const dataUrl = c.toDataURL('image/png');
      await Share.share({ title: `${m.home.name} ${s[0]}–${s[1]} ${m.away.name}`, text: `${m.home.name} ${s[0]}–${s[1]} ${m.away.name} · via Halfspace`, url: dataUrl });
      return null;
    } catch { /* fall through */ }
  }
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Result', text: `${m.home.name} ${s[0]}–${s[1]} ${m.away.name}` });
      return null;
    } catch { return null; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'Result card saved';
}

function roundRect(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) {
  x.beginPath();
  x.moveTo(X + r, Y);
  x.arcTo(X + w, Y, X + w, Y + h, r);
  x.arcTo(X + w, Y + h, X, Y + h, r);
  x.arcTo(X, Y + h, X, Y, r);
  x.arcTo(X, Y, X + w, Y, r);
  x.closePath();
}

function wrapCenter(x: CanvasRenderingContext2D, text: string, cx: number, y: number, max: number, lh: number) {
  const words = text.split(' ');
  let line = '';
  const lines: string[] = [];
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t;
  }
  lines.push(line);
  lines.slice(0, 2).forEach((l, i) => x.fillText(l, cx, y + i * lh));
}
