export function toInt(v) {
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

export function siteLabel(site) {
  return String(site) === '3100' ? 'CDMX' : 'MTY'
}

export function fmtDate(v) {
  if (!v) return ''
  const d = new Date(v)
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleString('es-MX', {
        timeZone: 'America/Monterrey',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: true,
      })
}

export function shortName(fullName) {
  if (!fullName) return ''
  const parts = String(fullName).trim().split(/\s+/)
  return parts.length >= 2 ? `${parts[0]} ${parts[1]}` : parts[0] || ''
}

export function fmtMoney(n) {
  return Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

// Monto del ajuste a costo: con signo para sumar, la vista muestra el absoluto.
export function histAmount(h) {
  return h.difference != null && h.unit_cost != null ? toInt(h.difference) * Number(h.unit_cost) : null
}

export function pillClass(n) {
  if (n > 0) return 'MIL-pillPos'
  if (n < 0) return 'MIL-pillNeg'
  return 'MIL-pillZero'
}

export function rowKey(r, idx) {
  return `${r.product_id || ''}__${r.color_label || ''}__${r.size_label || ''}__${idx}`
}

const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const ymdParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Monterrey', year: 'numeric', month: '2-digit', day: '2-digit' })

function localYmd(v) {
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(ymdParts.formatToParts(d).map((x) => [x.type, x.value]))
  return { y: p.year, m: p.month, d: p.day }
}

// Agrupa el historial por mes (hora de Monterrey), del más reciente al más antiguo, con subtotales a costo.
export function groupHistoryByMonth(rows) {
  const map = new Map()
  for (const h of rows) {
    const p = localYmd(h.sent_at)
    const key = p ? `${p.y}-${p.m}` : 'sin-fecha'
    if (!map.has(key)) {
      map.set(key, {
        key,
        label: p ? `${MONTH_NAMES[Number(p.m) - 1]} ${p.y}` : 'Sin fecha',
        days: new Set(), rows: [], rct: 0, iss: 0, missingCost: 0,
      })
    }
    const g = map.get(key)
    if (p) g.days.add(Number(p.d))
    g.rows.push(h)
    const amount = histAmount(h)
    if (amount == null) { if (toInt(h.difference)) g.missingCost++; continue }
    if (amount > 0) g.rct += amount
    else g.iss -= amount
  }
  return [...map.values()]
    .sort((a, b) => (a.key < b.key ? 1 : -1))
    .map((g) => ({ ...g, days: [...g.days].sort((a, b) => a - b), net: g.rct - g.iss }))
}

export function sumGroups(groups) {
  const t = groups.reduce((a, g) => ({
    count: a.count + g.rows.length, rct: a.rct + g.rct, iss: a.iss + g.iss, missingCost: a.missingCost + g.missingCost,
  }), { count: 0, rct: 0, iss: 0, missingCost: 0 })
  return { ...t, net: t.rct - t.iss }
}
