import { num, fmtInt, fmtMoney, withTotal, table } from '@/utils/warehouseDashboardHelpers'
import { weekInfo, fmtDmy } from '@/utils/warehouseWeek'
import { INVENTORY_LOCATIONS } from '@/config/warehouseDashboard'

// Vistas INVENTARIOS y NC X FALTANTES del Tablero de Almacén.
//   - INVENTARIOS: fotos semanales por site + ubicación (API-Base
//     warehouse_inventory_snapshots, que llena warehouse:snapshot-inventory cada noche;
//     las semanas del Excel se importaron). Tres semanas lado a lado (la
//     elegida y las dos anteriores), MTY arriba y MEX abajo, como el Excel.
//   - NC X FALTANTES: notas de crédito que QAD avisa por webhook (artículo que
//     se facturó y no estaba), por artículo. Se valúan a costo de QAD porque el
//     webhook no trae el monto de la nota.

const fmtMoney2 = (v) => num(v).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtPieces = (v) => num(v).toLocaleString('es-MX', { maximumFractionDigits: 2 })

function inventoryTotals(rows, site, locations, weekStart) {
  const list = rows.filter((r) => r.week_start === weekStart && r.site === site && locations.includes(String(r.location).toUpperCase()))
  return {
    found: list.length > 0,
    monto: list.reduce((s, r) => s + num(r.cost_total), 0),
    piezas: list.reduce((s, r) => s + num(r.quantity), 0),
    takenAt: list.map((r) => r.taken_at).filter(Boolean).sort().pop() || null,
    source: list[0]?.source || null,
  }
}

export function inventoryView(inventory) {
  const { weeks = [], rows = [] } = inventory
  const current = weeks[weeks.length - 1]
  const tables = []
  const cards = []
  for (const group of INVENTORY_LOCATIONS) {
    for (const ws of weeks) {
      const data = group.locations.map((loc) => {
        const row = rows.find((r) => r.week_start === ws && r.site === group.site && String(r.location).toUpperCase() === loc)
        return row ? { key: loc, monto: num(row.cost_total), piezas: num(row.quantity) } : { key: loc, monto: null, piezas: null }
      })
      const totals = inventoryTotals(rows, group.site, group.locations, ws)
      const withTotals = withTotal(data, ['monto', 'piezas'], 'Total general')
      // Semana sin foto: el total también es "—", no $0.
      if (!totals.found) Object.assign(withTotals[withTotals.length - 1], { monto: null, piezas: null })
      tables.push(table(
        `${group.label} · SEM ${weekInfo(ws).number}${totals.found ? '' : ' (sin datos)'}`,
        'Ubicación',
        withTotals,
        [
          { key: 'key', label: '' },
          { key: 'monto', label: 'Monto', format: (v) => (v === null ? '—' : fmtMoney2(v)) },
          { key: 'piezas', label: 'Piezas', format: (v) => (v === null ? '—' : fmtPieces(v)) },
        ],
      ))
    }
    if (current) {
      const now = inventoryTotals(rows, group.site, group.locations, current)
      const prev = weeks.length > 1 ? inventoryTotals(rows, group.site, group.locations, weeks[weeks.length - 2]) : null
      const diff = prev?.found && now.found ? now.monto - prev.monto : null
      // Sin foto de la semana: la última anterior que exista, diciendo de qué semana es
      // (el Excel mostraba siempre el último inventario cargado).
      const latest = !now.found && inventory.latest?.week_start
        ? inventoryTotals(inventory.latest.rows || [], group.site, group.locations, inventory.latest.week_start)
        : null
      const shown = now.found ? now : latest?.found ? latest : null
      const sub = now.found
        ? `${fmtPieces(now.piezas)} piezas`
        : shown
          ? `${fmtPieces(shown.piezas)} piezas · foto de la SEM ${weekInfo(inventory.latest.week_start).number}`
          : 'no hay ninguna foto hasta esta semana'
      cards.push(
        { label: `Inventario ${group.label}`, value: shown ? fmtMoney2(shown.monto) : 'Sin foto', sub, view: 'inventarios' },
        { label: `Cambio vs semana anterior · ${group.site}`, value: diff === null ? '—' : `${diff >= 0 ? '+' : ''}${fmtMoney(diff)}`, sub: diff === null ? 'falta alguna de las dos semanas' : `${fmtPieces(now.piezas - prev.piezas)} piezas` },
      )
    }
  }
  // Ubicaciones de la lista que no vinieron en la foto de QAD de la semana elegida
  // (inventories/read no regresa MTYTMP, MEXTEMP ni CONSIGNA): se marcan con "—".
  const missing = current
    ? INVENTORY_LOCATIONS.flatMap((g) => g.locations
      .filter((loc) => !rows.some((r) => r.week_start === current && r.site === g.site && String(r.location).toUpperCase() === loc))
      .map((loc) => `${loc} (${g.site})`))
    : []
  const currentHasData = current && rows.some((r) => r.week_start === current)
  const takenAt = current ? inventoryTotals(rows, '3000', INVENTORY_LOCATIONS[0].locations, current).takenAt : null
  return {
    cards,
    tables,
    tableGrid: 'xl:grid-cols-3',
    note: `${currentHasData && missing.length ? `Sin dato de QAD esta semana: ${missing.join(', ')} (la API de inventario no las regresa; "—" no es cero). ` : ''}Monto = existencia × costo de QAD; piezas = existencia que regresa QAD. La foto de la semana en curso se toma de QAD todas las noches a las 21:00${takenAt ? ` (última: ${new Date(takenAt.replace(' ', 'T')).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })})` : ''}; al cerrar la semana queda la del domingo.`,
  }
}

export function inventoryMetrics(inventory) {
  const { weeks = [], rows = [] } = inventory
  const current = weeks[weeks.length - 1]
  const [mty, mex] = INVENTORY_LOCATIONS.map((g) => inventoryTotals(rows, g.site, g.locations, current))
  return {
    inventory_mty_cost: mty.found ? Math.round(mty.monto * 100) / 100 : null,
    inventory_mty_pieces: mty.found ? mty.piezas : null,
    inventory_mex_cost: mex.found ? Math.round(mex.monto * 100) / 100 : null,
    inventory_mex_pieces: mex.found ? mex.piezas : null,
  }
}

export function creditNotesView(shortages) {
  const { items = [], lines = [] } = shortages
  const piezas = items.reduce((s, i) => s + num(i.quantity), 0)
  const monto = items.reduce((s, i) => s + num(i.cost_total), 0)
  const sinCosto = items.filter((i) => i.unit_cost === null).length
  const notes = new Set(lines.map((l) => l.credit_note).filter(Boolean))
  const STATUS = { received: 'Recibida', in_review: 'En revisión', adjusting: 'Ajustando', adjusted: 'Ajustada', adjust_unknown: 'Sin respuesta de QAD' }

  return {
    cards: [
      { label: 'NC x faltantes', value: fmtInt(items.length), sub: `artículos · ${fmtMoney(monto)} a costo`, view: 'ncFaltantes' },
      { label: 'Piezas', value: fmtInt(piezas), sub: 'faltantes en NC' },
      { label: 'Notas de crédito', value: fmtInt(notes.size), sub: 'avisadas por QAD' },
      { label: 'Sin costo', value: fmtInt(sinCosto), sub: 'artículos sin costo en QAD (no suman)' },
    ],
    tables: [
      table('NC por faltantes por artículo', 'Número de artículo', withTotal(
        items.map((i) => ({ key: i.product_id, producto: i.product || '(no está en el catálogo)', cantidad: i.quantity, costo: i.unit_cost, monto: i.cost_total })),
        ['cantidad', 'monto'],
        'Total general',
      ), [
        { key: 'key', label: '' },
        { key: 'producto', label: 'Producto' },
        { key: 'cantidad', label: 'Cantidad factura', format: fmtInt, bar: true },
        { key: 'costo', label: 'Costo (QAD)', format: (v) => (v === null || v === undefined ? '' : fmtMoney2(v)) },
        { key: 'monto', label: 'Total a costo', format: (v) => (v === null || v === undefined ? '—' : fmtMoney2(v)) },
      ]),
      {
        title: 'Notas de crédito recibidas',
        columns: [
          { key: 'fecha', label: 'Fecha' },
          { key: 'credit_note', label: 'NC' },
          { key: 'product_id', label: 'Artículo' },
          { key: 'quantity', label: 'Cantidad', format: fmtInt },
          { key: 'ubicacion', label: 'Ubicación' },
          { key: 'estatus', label: 'Estatus' },
        ],
        rows: lines.map((l) => ({
          ...l,
          fecha: l.created_at ? fmtDmy(String(l.created_at).slice(0, 10)) : '',
          ubicacion: [l.site, l.location].filter(Boolean).join(' · '),
          estatus: STATUS[l.status] || l.status,
        })),
      },
    ],
    note: 'Cada NC que QAD avisa es un artículo que se facturó y no estaba (pasa a la ubicación temporal). El webhook no trae el monto de la nota: se valúa a costo de QAD, por eso el total sale menor que el "TOTAL MONTO" del Excel, que usaba el precio de venta.',
  }
}

export function creditNoteMetrics(shortages) {
  const items = shortages.items || []
  return {
    nc_shortage_items: items.length,
    nc_shortage_pieces: items.reduce((s, i) => s + num(i.quantity), 0),
    nc_shortage_cost: Math.round(items.reduce((s, i) => s + num(i.cost_total), 0) * 100) / 100,
  }
}
