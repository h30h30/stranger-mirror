export interface GiftEnvelopeData {
  recipientName: string;
  amount: string;
  token: "USDT" | "USDC";
  note: string;
  payAddress: string;
  isValidAddress: boolean;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    let tail = current;
    while (ctx.measureText(tail).width > maxWidth && tail.length > 4) {
      tail = `${tail.slice(0, -4)}...`;
    }
    lines.push(tail);
  }
  return lines;
}

function shortPayAddr(addr: string): string {
  const clean = addr.trim();
  if (clean.length <= 28) return clean;
  return `${clean.slice(0, 14)}...${clean.slice(-12)}`;
}

function drawFilmGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number
) {
  // Deterministic PRNG so the card preview never flickers while typing.
  let seed = 42193;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(rand() * width);
    const y = Math.floor(rand() * height);
    const bright = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgb(${bright},${bright},${bright})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();
}

export function renderGiftEnvelopeCanvas(
  canvas: HTMLCanvasElement,
  data: GiftEnvelopeData
): void {
  const W = 1200;
  const H = 675;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Brushed warm silver to champagne gold and deep bronze-obsidian foil backdrop.
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#ede9e4");
  grad.addColorStop(0.46, "#d9d3cb");
  grad.addColorStop(0.55, "#c5ab76");
  grad.addColorStop(0.62, "#423727");
  grad.addColorStop(0.8, "#1f1b16");
  grad.addColorStop(1, "#12110f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle champagne-gold metallic sheen across the dark panel.
  const sheen = ctx.createRadialGradient(1040, 140, 20, 980, 220, 520);
  sheen.addColorStop(0, "rgba(226, 200, 142, 0.24)");
  sheen.addColorStop(0.55, "rgba(196, 168, 108, 0.08)");
  sheen.addColorStop(1, "rgba(18, 17, 15, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  drawFilmGrain(ctx, W, H, 0.038);

  // Subtle architectural champagne-silver outer rule.
  ctx.strokeStyle = "rgba(196, 168, 108, 0.38)";
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // Left warm pearl-ivory envelope plate so text stays effortlessly crisp.
  ctx.fillStyle = "#fbf8f5";
  ctx.beginPath();
  ctx.roundRect(56, 56, 730, H - 112, 20);
  ctx.fill();
  ctx.strokeStyle = "#d5cbbd";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top label and geometric aperture stamp.
  ctx.fillStyle = "#161412";
  ctx.beginPath();
  ctx.arc(106, 108, 12, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.fill();
  ctx.fillStyle = "rgba(224, 58, 46, 0.18)";
  ctx.strokeStyle = "#d93529";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(110, 108, 12, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#c9ab6f";
  ctx.fillRect(106, 93, 4, 30);

  ctx.fillStyle = "#625a52";
  ctx.font = '600 17px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText("PRIVATE GIFT ENVELOPE", 138, 114);

  // Recipient heading.
  const name = data.recipientName.trim() || "Friend";
  ctx.fillStyle = "#6a6258";
  ctx.font = '500 22px "IBM Plex Sans", system-ui, sans-serif';
  ctx.fillText("For", 92, 188);

  ctx.fillStyle = "#141210";
  ctx.font = '700 58px "Archivo", "IBM Plex Sans", system-ui, sans-serif';
  const safeName = name.length > 20 ? `${name.slice(0, 19)}...` : name;
  ctx.fillText(safeName, 92, 250);

  // Optional amount badge on right side of the paper plate.
  const amountClean = data.amount.trim();
  if (amountClean) {
    const label = `${amountClean} ${data.token}`;
    ctx.font = '700 28px "IBM Plex Mono", ui-monospace, monospace';
    const textW = ctx.measureText(label).width;
    const pillW = Math.min(260, textW + 44);
    const pillX = 786 - 36 - pillW;
    const pillGrad = ctx.createLinearGradient(pillX, 82, pillX + pillW, 134);
    pillGrad.addColorStop(0, "#e2ca95");
    pillGrad.addColorStop(1, "#c4a362");
    ctx.fillStyle = pillGrad;
    ctx.beginPath();
    ctx.roundRect(pillX, 82, pillW, 52, 999);
    ctx.fill();
    ctx.strokeStyle = "rgba(130, 102, 48, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#18140e";
    ctx.fillText(label, pillX + 22, 117);
  }

  // Personal note block.
  const noteText =
    data.note.trim() ||
    "Sent privately so your wallet history stays between us, not on BscScan.";
  ctx.fillStyle = "#2b2722";
  ctx.font = '400 28px "IBM Plex Sans", system-ui, sans-serif';
  const lines = wrapText(ctx, noteText, 646, 3);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 92, 326 + idx * 42);
  });

  // Subtle champagne divider line.
  ctx.strokeStyle = "#dfd5c5";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(92, 474);
  ctx.lineTo(748, 474);
  ctx.stroke();

  // Pay Address line (never prints sender 0x wallet address).
  ctx.fillStyle = "#625a52";
  ctx.font = '600 15px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(
    data.isValidAddress
      ? "ANOMAPAY PAY ADDRESS (CRC32 VERIFIED)"
      : "ANOMAPAY PAY ADDRESS",
    92,
    510
  );

  ctx.fillStyle = "#141210";
  ctx.font = '500 22px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(
    data.payAddress.trim()
      ? shortPayAddr(data.payAddress)
      : "Open anomapay.app to create your Pay Address",
    92,
    546
  );

  // Verification dot.
  ctx.fillStyle = data.isValidAddress ? "#5d8d7f" : "#9c9489";
  ctx.beginPath();
  ctx.arc(98, 576, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#625a52";
  ctx.font = '500 15px "IBM Plex Sans", system-ui, sans-serif';
  ctx.fillText("Private transfer on BNB Smart Chain", 112, 581);

  // Right brushed bronze-obsidian panel copy.
  ctx.fillStyle = "#f5efe3";
  ctx.font = '700 34px "Archivo", "IBM Plex Sans", system-ui, sans-serif';
  ctx.fillText("Sent privately", 834, 240);
  ctx.fillText("via AnomaPay", 834, 282);

  ctx.fillStyle = "#cfc6b6";
  ctx.font = '400 20px "IBM Plex Sans", system-ui, sans-serif';
  const sideLines = [
    "No public wallet link",
    "between sender and",
    "recipient on BscScan.",
  ];
  sideLines.forEach((line, i) => {
    ctx.fillText(line, 834, 344 + i * 32);
  });

  // Champagne-gold bottom seal pill on right panel.
  const sealGrad = ctx.createLinearGradient(834, 514, 1110, 568);
  sealGrad.addColorStop(0, "#e5cf9c");
  sealGrad.addColorStop(0.5, "#d2b475");
  sealGrad.addColorStop(1, "#b89653");
  ctx.fillStyle = sealGrad;
  ctx.beginPath();
  ctx.roundRect(834, 514, 276, 54, 999);
  ctx.fill();
  ctx.fillStyle = "#16130f";
  ctx.font = '600 20px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText("anomapay.app", 894, 548);
}

export function buildTelegramGiftMessage(data: GiftEnvelopeData): string {
  const nickname = data.recipientName.trim();
  const greeting = nickname ? `Hey ${nickname},` : "Hey,";
  const valueLabel = data.amount.trim()
    ? `${data.amount.trim()} ${data.token}`
    : data.token;
  const noteText = data.note.trim();
  const payAddress = data.payAddress.trim();

  const blocks: string[] = [];

  if (!payAddress) {
    blocks.push(
      `${greeting} I want to send you ${valueLabel} privately on BNB Smart Chain.`
    );
    if (noteText) {
      blocks.push(`"${noteText}"`);
    }
    blocks.push(
      "I'm using AnomaPay so our wallets don't get linked publicly on BscScan. Create your Pay Address there and send it over so I can transfer it."
    );
    blocks.push("https://anomapay.app/");
  } else {
    blocks.push(
      `${greeting} I'm sending you ${valueLabel} privately on BNB Smart Chain via AnomaPay.`
    );
    if (noteText) {
      blocks.push(`"${noteText}"`);
    }
    blocks.push(
      `Using AnomaPay keeps our regular wallets unlinked on BscScan.\nPay Address: ${payAddress}`
    );
    blocks.push("https://anomapay.app/");
  }

  return blocks.join("\n\n");
}
