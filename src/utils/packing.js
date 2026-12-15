// Piezas por caja y modelo de cada producto (`packagePieces` / `modelId` del
// catálogo `/api/products`; el cubicaje se captura en el CMS y vive en QAD).
// Mismo esquema que outletProducts.js: las pantallas que imprimen
// PedidoReprintView no reciben el catálogo, así que se guarda aquí cuando la app
// lo carga.
let packingById = new Map();

export function setProductPacking(products) {
  packingById = new Map(
    (products || [])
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

// "1 caja + 5 piezas", "2 cajas", "5 piezas"; '' si el producto no tiene
// cubicaje capturado o la cantidad no es válida.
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

// Resumen de cajas del pedido completo, por modelo. Las sueltas del mismo
// modelo (aunque cambie talla o color) se juntan en la misma caja; modelos
// distintos no se mezclan. Dentro de un modelo cada suelta ocupa
// 1/piezasPorCaja de caja (las tallas grandes pueden traer otro empaque), y la
// suma se redondea hacia arriba. Las piezas sin cubicaje se reportan aparte.
export function summarizeBoxes(items) {
  const models = new Map();
  let piecesWithoutPacking = 0;

  (items || []).forEach(({ productId, quantity }) => {
    const qty = Math.floor(Number(quantity));
    if (!(qty > 0)) return;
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
      });
    }
    const model = models.get(key);
    const loose = qty % info.piecesPerBox;
    model.fullBoxes += Math.floor(qty / info.piecesPerBox);
    model.loosePieces += loose;
    model.looseFraction += loose / info.piecesPerBox;
  });

  const byModel = [...models.values()].map(({ looseFraction, ...model }) => {
    const mixedBoxes = Math.ceil(looseFraction - 1e-9);
    return { ...model, mixedBoxes, totalBoxes: model.fullBoxes + mixedBoxes };
  });

  return {
    byModel,
    totalBoxes: byModel.reduce((sum, m) => sum + m.totalBoxes, 0),
    totalFullBoxes: byModel.reduce((sum, m) => sum + m.fullBoxes, 0),
    totalLoosePieces: byModel.reduce((sum, m) => sum + m.loosePieces, 0),
    piecesWithoutPacking,
  };
}