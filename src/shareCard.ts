import { shareWhatsApp } from './utils';

export interface DueCardData {
  title: string; // 'LENT DUE — RAJU' — splits into heading + nameplate
  rows: [string, string][];
  total: [string, string];
  note: string;
  fileName: string;
}

const TEAL = '#0d9488';
const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e2e8f0';

const F = (w: number, s: number) =>
  `${w} ${s}px -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCard(d: DueCardData): HTMLCanvasElement {
  const W = 1080;
  const margin = 90;
  const cw = W - margin * 2;
  const [head, sub] = d.title.split('—').map((s) => s.trim());

  const headerH = 210;
  const nameH = sub ? 120 : 30;
  const rowsH = d.rows.length * 82;
  const cardH = headerH + nameH + 40 + rowsH + 190 + 80;
  const H = margin + cardH + margin + 110;

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;

  // page backdrop
  ctx.fillStyle = '#e8eef2';
  ctx.fillRect(0, 0, W, H);

  const cx = margin;
  const cy = margin;

  // card shadow + body
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,.20)';
  ctx.shadowBlur = 45;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, cx, cy, cw, cardH, 30);
  ctx.fill();
  ctx.restore();

  // teal header band — clipped to the card's top corners
  ctx.save();
  roundRect(ctx, cx, cy, cw, cardH, 30);
  ctx.clip();
  ctx.fillStyle = TEAL;
  ctx.fillRect(cx, cy, cw, headerH);
  // subtle diagonal accent
  ctx.fillStyle = 'rgba(255,255,255,.07)';
  ctx.beginPath();
  ctx.moveTo(cx + cw * 0.62, cy);
  ctx.lineTo(cx + cw, cy);
  ctx.lineTo(cx + cw, cy + headerH);
  ctx.lineTo(cx + cw * 0.42, cy + headerH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,.82)';
  ctx.font = F(600, 32);
  ctx.fillText('M Y   B U D G E T', W / 2, cy + 74);
  ctx.fillStyle = '#ffffff';
  ctx.font = F(800, 60);
  ctx.fillText(head.toUpperCase(), W / 2, cy + 148);

  let y = cy + headerH;

  // nameplate
  if (sub) {
    y += 84;
    ctx.fillStyle = INK;
    ctx.font = F(800, 52);
    ctx.fillText(sub.toUpperCase(), W / 2, y);
    y += 36;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 90, y);
    ctx.lineTo(cx + cw - 90, y);
    ctx.stroke();
  }

  // field rows — label left, value right
  y += 78;
  for (const [l, v] of d.rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = F(500, 40);
    ctx.fillText(l.trim(), cx + 72, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.font = F(700, 40);
    ctx.fillText(v, cx + cw - 72, y);
    y += 82;
  }

  // total band
  ctx.fillStyle = TEAL;
  roundRect(ctx, cx + 44, y + 4, cw - 88, 112, 18);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = F(800, 50);
  ctx.fillText(`${d.total[0].trim()}  ${d.total[1]}`, W / 2, y + 76);
  y += 112;

  // note
  ctx.fillStyle = MUTED;
  ctx.font = F(500, 36);
  ctx.fillText(d.note, W / 2, y + 64);

  // brand footer on the page
  ctx.fillStyle = '#9aa7b5';
  ctx.font = F(600, 30);
  ctx.fillText('— sent via My Budget —', W / 2, cy + cardH + 66);

  return cv;
}

/** Draws the due card as a PNG and shares it through the native
    sheet (WhatsApp receives it as an image). When files can't be
    shared, the same sheet carries the text card; without the Web
    Share API the card downloads and the text card opens in WhatsApp. */
export async function shareDueImage(d: DueCardData, fallbackText: string) {
  const nav = navigator as Navigator & {
    canShare?: (data: { files?: File[] }) => boolean;
    share?: (data: {
      files?: File[];
      title?: string;
      text?: string;
    }) => Promise<void>;
  };
  const nativeShare = typeof nav.share === 'function';
  // no Web Share API → the wa.me fallback needs a tab opened during the
  // click gesture, before the async canvas work, or it gets popup-blocked
  const fallbackWin = nativeShare ? null : window.open('', '_blank');

  let blob: Blob | null = null;
  try {
    blob = await new Promise<Blob | null>((r) =>
      drawCard(d).toBlob(r, 'image/png')
    );
  } catch {
    blob = null;
  }

  if (nativeShare) {
    if (blob) {
      const file = new File([blob], d.fileName, { type: 'image/png' });
      if (nav.canShare?.({ files: [file] }) !== false) {
        try {
          await nav.share!({
            files: [file],
            title: d.title,
            text: d.note,
          });
          return;
        } catch (err) {
          if ((err as Error).name === 'AbortError') return; // user cancelled
        }
      }
    }
    // files unsupported or failed → share the text card via the same sheet
    try {
      await nav.share!({ title: d.title, text: fallbackText });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }

  // no usable share → keep the image as a download, send the text card
  if (blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = d.fileName;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  if (fallbackWin) fallbackWin.location.href = `https://wa.me/?text=${encodeURIComponent(fallbackText)}`;
  else shareWhatsApp(fallbackText);
}
