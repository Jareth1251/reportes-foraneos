// Piezas por caja y modelo de cada producto (`packagePieces` / `modelId` del
// catálogo `/api/products`; el cubicaje se captura en el CMS y vive en QAD).
export function isServiceProduct(p) {
  const um = String(p?.um ?? '').trim().toUpperCase();
  const price = Number(p?.price ?? p?.unitPrice ?? NaN);
  const modelId = String(p?.modelId ?? '').trim().toUpperCase();
  const productCode = String(p?.productCode ?? '').trim();

  if (um === 'SV') return true;
  if (Number.isFinite(price) && price === 0 && modelId === 'MD000') return true;
  if (!productCode && modelId === 'MD000') return true;
  return false;
}

let packingById = new Map();

export function setProductPacking(products) {
  packingById = new Map(
    (products || [])
      .filter((p) => !isServiceProduct(p))         
      .map((p) => [
        p.id,
        {
          piecesPerBox: parseInt(p.packagePieces, 10),
          modelId: p.modelId || '',
          modelName: p.modelName || '',
        },
      ])
      .filter(([, info]) => info.piecesPerBox > 0)
  );
}
export function getPiecesPerBox(productId) {
  return packingById.get(productId)?.piecesPerBox || 0;
}

export function formatBoxBreakdown(productId, quantity) {
  const piecesPerBox = getPiecesPerBox(productId);
  const qty = Math.floor(Number(quantity));
  if (!piecesPerBox || !(qty > 0)) return '';

  const boxes = Math.floor(qty / piecesPerBox);
  const loose = qty % piecesPerBox;
  const parts = [];
  if (boxes > 0) parts.push(`${boxes} ${boxes === 1 ? 'caja' : 'cajas'}`);
  if (loose > 0) parts.push(`${loose} ${loose === 1 ? 'pieza' : 'piezas'}`);
  return parts.join(' + ');
}


export function summarizeBoxes(items) {
  const models = new Map();
  let piecesWithoutPacking = 0;
  let totalPieces = 0;

  (items || []).forEach(({ productId, quantity }) => {
    const qty = Math.floor(Number(quantity));
    if (!(qty > 0)) return;
    totalPieces += qty;

    const info = packingById.get(productId);
    if (!info) {
      piecesWithoutPacking += qty;
      return;
    }
    const key = info.modelId || productId;
    if (!models.has(key)) {
      models.set(key, {
        modelName: info.modelName || key,
        fullBoxes: 0,
        loosePieces: 0,
        looseFraction: 0,
        looseChunks: [],
        piecesPerBox: info.piecesPerBox,
      });
    }
    const model = models.get(key);
    const loose = qty % info.piecesPerBox;
    model.fullBoxes += Math.floor(qty / info.piecesPerBox);
    model.loosePieces += loose;
    model.looseFraction += loose / info.piecesPerBox;
    if (loose > 0) {
      model.looseChunks.push({ qty: loose, piecesPerBox: info.piecesPerBox });
    }
  });

  const byModel = [...models.values()].map(({ looseFraction, looseChunks, ...model }) => {
    const mixedBoxes = Math.ceil(looseFraction - 1e-9);
    return { ...model, mixedBoxes, totalBoxes: model.fullBoxes + mixedBoxes };
  });

  // ── Detalle de cajas físicas: única fuente de verdad ────────────────
  const boxes = buildBoxesDetail(items);

  const totalLoosePieces = byModel.reduce((s, m) => s + m.loosePieces, 0);

  return {
    byModel,
    totalBoxes: boxes.length,             
    totalFullBoxes: byModel.reduce((s, m) => s + m.fullBoxes, 0),
    totalLoosePieces,
    piecesWithoutPacking,
    totalPieces,
    boxes,
    loosePiecesTotal: totalLoosePieces + piecesWithoutPacking,
  };
}

/**
 * Construye el detalle de cajas físicas: una entrada por caja con la
 * cantidad de piezas que lleva dentro. Siempre devuelve un array con
 * `pieces` numérico > 0 por cada caja.
 */
function buildBoxesDetail(items) {
  const models = new Map();

  (items || []).forEach(({ productId, quantity }) => {
    const qty = Math.floor(Number(quantity));
    if (!(qty > 0)) return;
    const info = packingById.get(productId);
    if (!info) return;

    const key = info.modelId || productId;
    if (!models.has(key)) {
      models.set(key, { fullBoxes: [], looseChunks: [] });
    }
    const m = models.get(key);
    const full = Math.floor(qty / info.piecesPerBox);
    const loose = qty % info.piecesPerBox;

    for (let i = 0; i < full; i++) {
      m.fullBoxes.push(info.piecesPerBox);
    }
    if (loose > 0) {
      m.looseChunks.push({ qty: loose, piecesPerBox: info.piecesPerBox });
    }
  });

  const boxes = [];

  for (const m of models.values()) {
    // Cajas completas
    for (const pcs of m.fullBoxes) {
      boxes.push({ pieces: pcs });
    }


    if (m.looseChunks.length) {
      const cap = m.looseChunks[0].piecesPerBox;
      const acc = m.looseChunks.reduce((s, c) => s + c.qty, 0);
      const numMixed = Math.ceil(acc / cap);

      let remaining = acc;
      for (let i = 0; i < numMixed; i++) {
        const take = Math.min(cap, remaining);
       if (take > 0) boxes.push({ pieces: take });
        remaining -= take;
      }
    }
  }

  return boxes;
}