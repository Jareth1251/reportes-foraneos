import { dayLabel } from '@/utils/warehouseWeek'
import { EXCLUDED_CARRIERS, EXCLUDED_DRIVERS, EXCLUDED_STATUSES } from '@/config/warehouseDashboard'

// Helpers compartidos del Tablero de Almacén (useWarehouseDashboard y
// warehouseProductivity): normalización, filtros del Reporte Maestro,
// formatos y armado de tablas { title, columns, rows }.

export function norm(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .trim()
}

export function carrierKey(value) {
  return norm(value).replace(/[\s-]+/g, '')
}

export function num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

// El Excel cuenta celdas no vacías de "Conteo de pedidos": "N/A" sí cuenta.
export function filled(value) {
  return value !== '' && value != null
}

export function isWorked(row) {
  return !EXCLUDED_STATUSES.includes(norm(row.status_label))
}

export function isCanceled(row) {
  return norm(row.status_label).startsWith('cancel')
}

export function isTiendaArea(row) {
  return row.area === 'Tienda' || row.area === 'Cliente pasa'
}

export function isExcludedCarrier(carrier) {
  return EXCLUDED_CARRIERS.includes(carrierKey(carrier))
}

export function isExcludedDriver(name) {
  const upper = String(name || '').toUpperCase().replace(/Y/g, 'I')
  return EXCLUDED_DRIVERS.some((words) => words.every((w) => upper.includes(w)))
}

export function prettyLabel(value, fallback = '(sin dato)') {
  const text = String(value ?? '').trim()
  if (!text || text === 'N/A') return fallback
  return text
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

export const fmtInt = (n) => Math.round(num(n)).toLocaleString('es-MX')
export const fmtMoney = (n) => num(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 })
export const fmtPct = (n, digits = 1) => `${(num(n) * 100).toFixed(digits)}%`
export const ratio = (a, b) => (b ? a / b : 0)

// --- agregaciones -----------------------------------------------------------

export function totals(list, pieces = (r) => num(r.quantity)) {
  return { pedidos: list.length, piezas: list.reduce((s, r) => s + pieces(r), 0) }
}

export function byDay(list, days, dateOf, pieces = (r) => num(r.quantity)) {
  const map = new Map(days.map((d) => [d, { pedidos: 0, piezas: 0 }]))
  for (const r of list) {
    const bucket = map.get(dateOf(r))
    if (!bucket) continue
    bucket.pedidos += 1
    bucket.piezas += pieces(r)
  }
  const rows = days
    .map((d) => ({ key: dayLabel(d), ...map.get(d) }))
    .filter((r, i) => i < 6 || r.pedidos > 0) // el domingo solo si hubo operación
  return withTotal(rows, ['pedidos', 'piezas'])
}

export function groupBy(list, keyOf, pieces = (r) => num(r.quantity)) {
  const map = new Map()
  for (const r of list) {
    const key = keyOf(r)
    if (!map.has(key)) map.set(key, { key, pedidos: 0, piezas: 0 })
    const bucket = map.get(key)
    bucket.pedidos += 1
    bucket.piezas += pieces(r)
  }
  return [...map.values()].sort((a, b) => b.pedidos - a.pedidos || String(a.key).localeCompare(String(b.key)))
}

export function withTotal(rows, sumKeys, label = 'Total') {
  if (!rows.length) return rows
  const total = { key: label, _total: true }
  for (const k of sumKeys) total[k] = rows.reduce((s, r) => s + num(r[k]), 0)
  return [...rows, total]
}

export const COLS_PED_PZS = [
  { key: 'key', label: '' },
  { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
  { key: 'piezas', label: 'Piezas', format: fmtInt },
]

export function table(title, firstLabel, rows, columns = COLS_PED_PZS) {
  return {
    title,
    columns: columns.map((c, i) => (i === 0 ? { ...c, label: firstLabel } : c)),
    rows,
  }
}
