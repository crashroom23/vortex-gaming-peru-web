export function parsePrice(value) {
  const clean = String(value).replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(clean)) return null;
  // DOP on the observed page uses commas for grouping and may use decimals.
  const normalized = /[.,]\d{2}$/.test(clean)
    ? clean.slice(0, -3).replace(/[.,]/g, '') + '.' + clean.slice(-2)
    : clean.replace(/[.,]/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function extractPrices(text) {
  return [...String(text).matchAll(/\bDOP\s*([\d.,]+)\b/gi)]
    .map(m => parsePrice(m[1])).filter(p => p !== null);
}

export function nearHalf(regular, current) {
  return Number.isFinite(regular) && regular > 0 &&
    Number.isFinite(current) && current > 0 && current < regular &&
    (Math.abs(regular / 2 - current) <= 0.51 || Math.abs(100 * (1 - current / regular) - 50) <= 0.15);
}

export function evaluatePackage(card, baseline) {
  if (!card || card.available === false) return {status: 'unknown'};
  const current = card.current;
  const explicit = !/hasta\s+50\s*%|up to\s+50\s*%/i.test(card.text) && /(?:descuento|rebaja|ahorra|ahorro)\s*(?:del?)?\s*50\s*%|50\s*%\s*(?:de\s+)?(?:descuento|rebaja|off)|(?:a\s+)?mitad\s+de\s+precio/i.test(card.text);
  if (!Number.isFinite(current) || current <= 0) return {status: 'unknown'};
  const original = Number.isFinite(card.original) ? card.original : baseline?.current;
  if (explicit && (!original || nearHalf(original, current))) {
    return {status:'discount', discountPercent:50, priceDOP:current, regularDOP:original ?? null, evidence:'explicit'};
  }
  if (nearHalf(original, current)) {
    return {status:'discount', discountPercent:50, priceDOP:current, regularDOP:original, evidence:card.original ? 'crossed_price' : 'public_comparison'};
  }
  if (explicit || !Number.isFinite(original)) return {status:'unknown'};
  return {status:'normal', priceDOP:current};
}
