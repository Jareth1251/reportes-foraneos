import { downloadWorkbook, styleHeaderRow } from '@/utils/excelExport'
import { fmtDate, groupHistoryByMonth, histAmount, siteLabel, sumGroups, toInt } from '@/utils/inventoryLookupHelpers'

const MONEY = '"$"#,##0.00'
const GREEN = 'FF047857'
const RED = 'FFB91C1C'
const TOTAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }

const DETAIL_COLUMNS = [
  { header: 'Hora', key: 'hora', width: 22 },
  { header: 'product_id', key: 'pid', width: 14 },
  { header: 'Artículo', key: 'article', width: 26 },
  { header: 'Marca', key: 'brand', width: 16 },
  { header: 'Color', key: 'color', width: 18 },
  { header: 'Talla', key: 'size', width: 8 },
  { header: 'Contado', key: 'counted', width: 10 },
  { header: 'QAD antes', key: 'qad', width: 11 },
  { header: 'Diferencia', key: 'diff', width: 11 },
  { header: 'Movimiento', key: 'mov', width: 13 },
  { header: 'QAD final', key: 'final', width: 11 },
  { header: 'Costo u.', key: 'cost', width: 12, style: { numFmt: MONEY } },
  { header: 'Monto', key: 'amount', width: 14, style: { numFmt: MONEY } },
  { header: 'Usuario', key: 'user', width: 22 },
  { header: 'Estado', key: 'status', width: 10 },
]

function sheetName(label, used) {
  let name = label.replace(/[\\/*?:[\]]/g, '').slice(0, 31)
  let i = 2
  while (used.has(name)) name = `${label.slice(0, 28)} ${i++}`
  used.add(name)
  return name
}

function addTotalsRow(ws, values) {
  const row = ws.addRow(values)
  row.eachCell((cell) => { cell.font = { bold: true }; cell.fill = TOTAL_FILL })
  return row
}

function addMonthSheet(wb, group, name) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = DETAIL_COLUMNS
  for (const h of group.rows) {
    const diff = h.difference != null ? toInt(h.difference) : null
    const amount = histAmount(h)
    const row = ws.addRow({
      hora: fmtDate(h.sent_at),
      pid: h.product_id,
      article: h.article || '',
      brand: h.brand_name || '',
      color: h.color_label || '',
      size: h.size_label || '',
      counted: toInt(h.counted_qty),
      qad: h.qad_qty != null ? toInt(h.qad_qty) : null,
      diff: diff != null ? Math.abs(diff) : null,
      mov: diff < 0 ? 'Salida' : diff > 0 ? 'Entrada' : 'Sin diferencia',
      final: String(h.api_status || '').toUpperCase() === 'OK' ? toInt(h.counted_qty) : null,
      cost: h.unit_cost != null ? Number(h.unit_cost) : null,
      amount: amount != null ? Math.abs(amount) : null,
      user: h.user_name || h.user_id || '',
      status: h.api_status || '',
    })
    if (diff) {
      const color = diff < 0 ? RED : GREEN
      for (const k of ['diff', 'mov', 'amount']) row.getCell(k).font = { color: { argb: color } }
    }
  }
  styleHeaderRow(ws)
  ws.addRow([])
  const label = ws.columns.findIndex((c) => c.key === 'cost') + 1
  for (const [text, value, color] of [
    ['Entradas', group.rct, GREEN],
    ['Salidas', group.iss, RED],
    ['Neto', Math.abs(group.net), group.net < 0 ? RED : GREEN],
  ]) {
    const row = addTotalsRow(ws, [])
    row.getCell(label).value = text
    const cell = row.getCell(label + 1)
    cell.value = value
    cell.numFmt = MONEY
    cell.font = { bold: true, color: { argb: color } }
    if (text === 'Neto') row.getCell(label + 2).value = group.net < 0 ? 'Faltante' : group.net > 0 ? 'Sobrante' : ''
    row.getCell(label).fill = TOTAL_FILL
    cell.fill = TOTAL_FILL
  }
}

function addSummarySheet(wb, groups, { site, from, to }) {
  const ws = wb.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = [
    { header: 'Mes', key: 'mes', width: 18 },
    { header: 'Días contados', key: 'dias', width: 16 },
    { header: 'Artículos', key: 'count', width: 11 },
    { header: 'Entradas', key: 'rct', width: 15, style: { numFmt: MONEY } },
    { header: 'Salidas', key: 'iss', width: 15, style: { numFmt: MONEY } },
    { header: 'Neto', key: 'net', width: 15, style: { numFmt: MONEY } },
    { header: 'Resultado', key: 'res', width: 12 },
  ]
  const paint = (row, net) => {
    row.getCell('rct').font = { ...row.getCell('rct').font, color: { argb: GREEN } }
    row.getCell('iss').font = { ...row.getCell('iss').font, color: { argb: RED } }
    row.getCell('net').font = { ...row.getCell('net').font, color: { argb: net < 0 ? RED : GREEN } }
  }
  const result = (net) => (net < 0 ? 'Faltante' : net > 0 ? 'Sobrante' : 'Sin diferencia')
  for (const g of groups) {
    const row = ws.addRow({ mes: g.label, dias: g.days.join(', '), count: g.rows.length, rct: g.rct, iss: g.iss, net: Math.abs(g.net), res: result(g.net) })
    paint(row, g.net)
  }
  styleHeaderRow(ws)
  const t = sumGroups(groups)
  const total = addTotalsRow(ws, { mes: 'GLOBAL', count: t.count, rct: t.rct, iss: t.iss, net: Math.abs(t.net), res: result(t.net) })
  paint(total, t.net)
  ws.addRow([])
  ws.addRow([`Sucursal: ${siteLabel(site)} (${site})   ·   Periodo: ${from} a ${to}`]).getCell(1).font = { italic: true }
  ws.addRow(['Montos a costo. El neto global es el acumulado de ajustes enviados a QAD en el periodo.']).getCell(1).font = { italic: true }
}

export async function exportHistoryXlsx(rows, { site, from, to }) {
  const { default: ExcelJS } = await import('exceljs')
  const groups = groupHistoryByMonth(rows)
  const wb = new ExcelJS.Workbook()
  addSummarySheet(wb, groups, { site, from, to })
  const used = new Set(['Resumen'])
  for (const g of groups) addMonthSheet(wb, g, sheetName(g.label, used))
  const range = from === to ? from : `${from}_a_${to}`
  await downloadWorkbook(wb, `historial-qad-${siteLabel(site)}-${range}.xlsx`)
}
