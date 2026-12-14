import { dayLabel, fmtDmy } from '@/utils/warehouseWeek'
import { norm, num, filled, fmtInt, fmtPct, ratio, withTotal, table } from '@/utils/warehouseDashboardHelpers'
import {
  SURTIDO_TIME_CRITERIA, CUSTOMER_TIME_EXCLUDE_PAUSED, SURTIDORES_EXCLUDED_STATUSES, SURTIDORES_EXCLUDED_CURRENT_STATUSES,
  SURTIDORES_EXCLUDED_NAMES, EMPACADORES_EXCLUDED_NAMES, DESPACHADORES_FORANEOS_EXCLUDED_NAMES, PICKING_ERROR_TYPES,
} from '@/config/warehouseDashboard'

// Vistas de productividad del Tablero de Almacén: réplica del libro
// "Reporte_Productividad_AUTOMATICO" del encargado (SURTIDORES, EMPACADOR,
// DESPACHADOR, ERRORES, CAUSAS DE ERRORES, RESUMEN DE TIEMPOS y TIEMPO TOTAL
// CLIENTE), con las mismas reglas de sus tablas dinámicas y de la hoja
// BASE TIEMPOS. Todo sale de las filas del Reporte Maestro de la semana.

const PACKING_AREAS = ['Domicilio', 'Foráneo', 'Página']
const COUNTER_AREAS = ['Tienda', 'Cliente pasa']
const AREA_ORDER = ['Tienda', 'Cliente pasa', 'Foráneo', 'Domicilio', 'Página']

const upper = (value) => String(value ?? '').trim().toUpperCase()

// Persona válida: no vacía ni "N/A". Se agrupa en mayúsculas (la tabla
// dinámica de Excel no distingue mayúsculas).
function person(value) {
  const name = upper(value)
  return name && name !== 'N/A' ? name : ''
}

const inList = (list) => {
  const set = new Set(list.map(norm))
  return (value) => set.has(norm(value))
}

// "hh:mm:ss" (puede pasar de 24 h o venir negativo) → minutos; null si no se puede leer.
function hmsMinutes(value) {
  const match = /^(-?)(\d+):(\d{1,2}):(\d{1,2})$/.exec(String(value ?? '').trim())
  if (!match) return null
  const [, sign, h, m, s] = match
  const minutes = Number(h) * 60 + Number(m) + Number(s) / 60
  return sign ? -minutes : minutes
}

// Hora del día de "Se Empezó a surtir" / "Se Surtió" → minutos desde las 00:00.
function clockMinutes(value) {
  const match = /(\d{1,2}):(\d{2}):(\d{2})\s*$/.exec(String(value ?? '').trim())
  return match ? Number(match[1]) * 60 + Number(match[2]) + Number(match[3]) / 60 : null
}

// Minutos → "h:mm:ss", como el formato de tiempo del Excel.
function fmtHms(minutes) {
  if (minutes === null || minutes === undefined) return '—'
  const total = Math.round(Math.abs(minutes) * 60)
  const h = Math.floor(total / 3600)
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${minutes < 0 ? '-' : ''}${h}:${m}:${s}`
}

const fmtMin = (v) => (v === null || v === undefined ? '—' : `${num(v).toFixed(1)} min`)
const fmtCount = (v) => (num(v) ? fmtInt(v) : '')
const pieces = (r) => {
  const n = Number(r.quantity)
  return String(r.quantity ?? '').trim() !== '' && Number.isFinite(n) ? n : null
}

function average(values) {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null
}

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// Un renglón por pedido: el mismo pedido puede repetirse (turnos con varias
// órdenes, agregados); se queda la primera aparición de la semana.
function uniqueByOrder(rows) {
  const sorted = [...rows].sort((a, b) =>
    `${a.fecha} ${a.empezo_surtir || a.llego || ''}`.localeCompare(`${b.fecha} ${b.empezo_surtir || b.llego || ''}`)
  )
  const seen = new Set()
  return sorted.filter((r, i) => {
    const key = norm(r.erp_order) || `#${i}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// --- tablas dinámicas: SURTIDORES / EMPACADOR / DESPACHADOR -------------------

// Como la tabla dinámica: PEDIDOS cuenta las celdas llenas de "Conteo de
// pedidos" y PIEZAS suma "Cantidad" de todos los renglones de la persona.
function pivotByPerson(rows, personOf) {
  const map = new Map()
  for (const r of rows) {
    const key = personOf(r)
    if (!key) continue
    if (!map.has(key)) map.set(key, { key, pedidos: 0, piezas: 0 })
    const bucket = map.get(key)
    if (filled(r.erp_order_count)) bucket.pedidos += 1
    bucket.piezas += num(r.quantity)
  }
  return [...map.values()].sort((a, b) => b.pedidos - a.pedidos || a.key.localeCompare(b.key))
}

// Matriz persona × área (pedidos), con columnas solo de las áreas que aparecen.
function areaMatrix(title, firstLabel, rows, personOf) {
  const list = rows.filter((r) => personOf(r) && filled(r.erp_order_count))
  const areas = AREA_ORDER.filter((a) => list.some((r) => r.area === a))
  const map = new Map()
  for (const r of list) {
    const key = personOf(r)
    if (!map.has(key)) map.set(key, { key, total: 0, ...Object.fromEntries(areas.map((a) => [a, 0])) })
    const bucket = map.get(key)
    bucket[r.area] += 1
    bucket.total += 1
  }
  const data = [...map.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
  return table(title, firstLabel, withTotal(data, ['total', ...areas]), [
    { key: 'key', label: '' },
    ...areas.map((a) => ({ key: a, label: a, format: fmtCount })),
    { key: 'total', label: 'Total', format: fmtInt, bar: true },
  ])
}

function staffCards(ranking, noun) {
  const people = ranking.length
  const pedidos = ranking.reduce((s, r) => s + r.pedidos, 0)
  return [
    { label: `${noun} activos`, value: fmtInt(people), sub: 'con al menos un pedido' },
    { label: 'Pedidos', value: fmtInt(pedidos), sub: `${fmtInt(ranking.reduce((s, r) => s + r.piezas, 0))} piezas` },
    { label: `Promedio por ${noun.toLowerCase().replace(/es$/, '')}`, value: people ? (pedidos / people).toFixed(1) : '0', sub: 'pedidos en la semana' },
  ]
}

// SURTIDORES: Estado Final sin cancelados ni turnos sin surtir, Estatus Actual
// "N/A" (deja fuera Página) y sin las personas que el Excel ocultaba.
function surtidoresView(rows) {
  const badStatus = inList(SURTIDORES_EXCLUDED_STATUSES)
  const badCurrent = inList(SURTIDORES_EXCLUDED_CURRENT_STATUSES)
  const badName = inList(SURTIDORES_EXCLUDED_NAMES)
  const list = rows.filter((r) => !badStatus(r.status_label) && !badCurrent(r.current_status))
  const personOf = (r) => (badName(r.surtidor) ? '' : person(r.surtidor))
  const ranking = pivotByPerson(list, personOf)
  return {
    cards: staffCards(ranking, 'Surtidores'),
    tables: [
      table('Pedidos por surtidor', 'Surtidor', withTotal(ranking, ['pedidos', 'piezas'])),
      areaMatrix('Pedidos surtidos por área', 'Surtidor', list, personOf),
    ],
    note: 'Igual que la tabla dinámica del Excel: sin cancelados ni turnos sin surtir, solo Estatus Actual "N/A" (por eso Página no aparece) y sin las personas que no son surtidores.',
  }
}

// EMPACADOR FORÁNEOS: Página, Foráneo y Domicilio, cualquier Estado Final.
function empacadoresView(rows) {
  const badName = inList(EMPACADORES_EXCLUDED_NAMES)
  const list = rows.filter((r) => PACKING_AREAS.includes(r.area))
  const personOf = (r) => (badName(r.empacador) ? '' : person(r.empacador))
  const ranking = pivotByPerson(list, personOf)
  return {
    cards: staffCards(ranking, 'Empacadores'),
    tables: [
      table('Empacador foráneos', 'Empacador', withTotal(ranking, ['pedidos', 'piezas'])),
      areaMatrix('Empacador foráneos por área', 'Empacador', list, personOf),
    ],
  }
}

// Despacho mostrador (fórmula del Excel): Tienda y Cliente pasa sin cancelados;
// persona = "Lo Entregó" o, si viene vacío / N/A / GUIA / paquetería,
// "Despachador". Pedidos = renglones con "Conteo de pedidos".
function counterDispatcher(r) {
  const usable = (value) => {
    const name = person(value)
    return name && name !== 'GUIA' && !norm(name).startsWith('paqueteria') ? name : ''
  }
  return usable(r.lo_entrego) || usable(r.despachador)
}

function despachadoresView(rows) {
  const counter = rows.filter((r) => COUNTER_AREAS.includes(r.area) && norm(r.status_label) !== 'cancelado')
  const mostrador = []
  const byName = new Map()
  for (const r of counter) {
    const key = counterDispatcher(r)
    if (!key) continue
    if (!byName.has(key)) byName.set(key, { key, pedidos: 0, piezas: 0 })
    const bucket = byName.get(key)
    if (String(r.erp_order_count ?? '').trim() !== '') bucket.pedidos += 1
    bucket.piezas += num(r.quantity)
  }
  mostrador.push(...[...byName.values()].sort((a, b) => b.pedidos - a.pedidos || a.key.localeCompare(b.key)))

  const badName = inList(DESPACHADORES_FORANEOS_EXCLUDED_NAMES)
  const foraneos = pivotByPerson(
    rows.filter((r) => PACKING_AREAS.includes(r.area)),
    (r) => (badName(r.despachador) ? '' : person(r.despachador))
  )
  const sum = (list) => list.reduce((s, r) => s + r.pedidos, 0)
  return {
    cards: [
      { label: 'Despacho mostrador', value: fmtInt(sum(mostrador)), sub: `${fmtInt(mostrador.length)} despachadores · Tienda / Cliente pasa` },
      { label: 'Despacho foráneos', value: fmtInt(sum(foraneos)), sub: `${fmtInt(foraneos.length)} despachadores · Foráneo / Domicilio / Página` },
    ],
    tables: [
      table('Despachador mostrador', 'Despachador', withTotal(mostrador, ['pedidos', 'piezas'])),
      table('Despachador foráneos', 'Despachador', withTotal(foraneos, ['pedidos', 'piezas'])),
    ],
    note: 'Mostrador: Tienda y Cliente pasa sin cancelados; persona = "Lo Entregó" o, si viene N/A, "Despachador".',
  }
}

// --- BASE TIEMPOS: base limpia de surtido -------------------------------------
// "En base" = SI: no cancelado, con surtidor, y un renglón por pedido (el que
// empezó a surtirse primero). Cada renglón lleva su clasificación de tiempo.

const CLASS_LABELS = { critical: 'CRÍTICO', review: 'REVISAR', excluded: 'Excluido', open: 'Sin cierre', normal: 'Normal' }

export function pickingBase(rows) {
  const c = SURTIDO_TIME_CRITERIA
  const valid = rows
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => norm(row.status_label) !== 'cancelado' && person(row.surtidor))
  const startOf = ({ row }) => clockMinutes(row.empezo_surtir) ?? 1439.99
  const first = new Map()
  for (const item of [...valid].sort((a, b) => String(a.row.fecha).localeCompare(String(b.row.fecha)) || startOf(a) - startOf(b) || a.idx - b.idx)) {
    const key = upper(item.row.erp_order)
    if (key && !first.has(key)) first.set(key, item.idx)
  }
  return valid
    .filter(({ row, idx }) => !upper(row.erp_order) || first.get(upper(row.erp_order)) === idx)
    .map(({ row }) => {
      const raw = String(row.tiempo_surtir ?? '').trim()
      const minutes = hmsMinutes(raw)
      const start = clockMinutes(row.empezo_surtir)
      const end = clockMinutes(row.se_surtio)
      // Cruza de día (terminó a una hora menor a la que empezó) o 8 h o más.
      // Un tiempo ilegible o negativo es un dato malo: tampoco entra.
      const excluded = (start !== null && end !== null && end < start) || (minutes !== null && (minutes < 0 || minutes >= c.excludeMinutes)) || (raw !== '' && minutes === null)
      const pzs = pieces(row)
      let clase = 'normal'
      if (raw === '') clase = 'open'
      else if (excluded) clase = 'excluded'
      else if (pzs !== null && pzs <= c.maxPieces && minutes >= c.criticalMinutes) clase = 'critical'
      else if (pzs !== null && pzs <= c.maxPieces && minutes >= c.reviewMinutes) clase = 'review'
      // raw: tiempo leído aunque esté excluido (la mediana del Excel sí los toma).
      return { row, surtidor: person(row.surtidor), minutes: clase === 'open' || clase === 'excluded' ? null : minutes, raw: minutes !== null && minutes >= 0 ? minutes : null, pieces: pzs ?? 0, clase }
    })
}

// --- RESUMEN DE TIEMPOS ---------------------------------------------------------

function surtidoTimesView(base, days) {
  const c = SURTIDO_TIME_CRITERIA
  const timed = base.filter((b) => b.minutes !== null)
  const countOf = (clase) => base.filter((b) => b.clase === clase).length

  const bySurtidor = new Map()
  for (const b of base) {
    if (!bySurtidor.has(b.surtidor)) bySurtidor.set(b.surtidor, { key: b.surtidor, pedidos: 0, piezas: 0, minutos: [], criticos: 0, revisar: 0 })
    const s = bySurtidor.get(b.surtidor)
    s.pedidos += 1
    s.piezas += b.pieces
    if (b.minutes !== null) s.minutos.push(b.minutes)
    if (b.clase === 'critical') s.criticos += 1
    if (b.clase === 'review') s.revisar += 1
  }
  const ranking = [...bySurtidor.values()]
    .map((s) => ({ ...s, promedio: average(s.minutos) }))
    .sort((a, b) => b.pedidos - a.pedidos || a.key.localeCompare(b.key))
  if (ranking.length) {
    ranking.push({
      key: 'Total general', _total: true,
      pedidos: base.length,
      piezas: base.reduce((s, b) => s + b.pieces, 0),
      promedio: average(timed.map((b) => b.minutes)),
      criticos: countOf('critical'),
      revisar: countOf('review'),
    })
  }

  const perDay = days
    .map((d) => {
      const list = timed.filter((b) => b.row.fecha === d)
      return { key: dayLabel(d), pedidos: list.length, promedio: average(list.map((b) => b.minutes)), mediana: median(list.map((b) => b.minutes)) }
    })
    .filter((r, i) => i < 6 || r.pedidos > 0)

  // Críticos primero y luego a revisar, cada grupo de mayor a menor tiempo.
  const flagged = base
    .filter((b) => b.clase === 'critical' || b.clase === 'review')
    .sort((a, b) => (a.clase === b.clase ? 0 : a.clase === 'critical' ? -1 : 1) || b.minutes - a.minutes)
    .map((b) => ({
      clase: CLASS_LABELS[b.clase],
      fecha: fmtDmy(b.row.fecha),
      pedido: b.row.erp_order,
      area: b.row.area,
      surtidor: b.surtidor,
      piezas: b.pieces,
      inicio: b.row.empezo_surtir,
      fin: b.row.se_surtio,
      minutos: b.minutes,
    }))

  return {
    cards: [
      { label: 'Pedidos surtidos analizados', value: fmtInt(base.length), sub: 'un renglón por pedido' },
      { label: 'Tiempo promedio de surtido', value: fmtHms(average(timed.map((b) => b.minutes))), sub: 'sin los que cruzan de día o pasan de 8 h' },
      { label: 'Mediana de tiempo', value: fmtMin(median(base.map((b) => b.raw).filter((v) => v !== null))), sub: 'minutos' },
      { label: 'Pedidos críticos', value: fmtInt(countOf('critical')), sub: `≤ ${c.maxPieces} pzs y ≥ ${c.criticalMinutes} min` },
      { label: 'Pedidos a revisar', value: fmtInt(countOf('review')), sub: `≤ ${c.maxPieces} pzs y ≥ ${c.reviewMinutes} min` },
      { label: 'Excluidos', value: fmtInt(countOf('excluded')), sub: `cruzan de día, ≥ ${c.excludeMinutes / 60} h o tiempo inválido` },
      { label: 'Sin cierre de surtido', value: fmtInt(countOf('open')), sub: 'sin tiempo de surtido' },
    ],
    tables: [
      table('Tiempo promedio de surtido por surtidor', 'Surtidor', ranking, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos surtidos', format: fmtInt, bar: true },
        { key: 'piezas', label: 'Piezas', format: fmtInt },
        { key: 'promedio', label: 'Promedio de tiempo', format: fmtHms, time: true },
        { key: 'criticos', label: 'Críticos', format: fmtCount },
        { key: 'revisar', label: 'A revisar', format: fmtCount },
      ]),
      table('Tiempo de surtido por día', 'Día', perDay, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
        { key: 'promedio', label: 'Promedio', format: fmtHms, time: true },
        { key: 'mediana', label: 'Mediana', format: fmtHms, time: true },
      ]),
      {
        title: 'Pedidos con pocas piezas y alto tiempo de surtido (mayor a menor tiempo)',
        columns: [
          { key: 'clase', label: 'Clasif.' },
          { key: 'fecha', label: 'Fecha' },
          { key: 'pedido', label: 'Pedido' },
          { key: 'area', label: 'Área' },
          { key: 'surtidor', label: 'Surtidor' },
          { key: 'piezas', label: 'Piezas', format: fmtInt },
          { key: 'inicio', label: 'Inicio' },
          { key: 'fin', label: 'Fin' },
          { key: 'minutos', label: 'Tiempo', format: fmtHms, time: true },
        ],
        rows: flagged,
      },
    ],
  }
}

// --- ERRORES y CAUSAS DE ERRORES ------------------------------------------------
// Error = renglón del maestro con "Agente con Incidencia" (hasta 3 personas
// separadas por coma). Mismo pedido + mismos agentes + misma incidencia cuenta
// una vez. Solo cuenta si alguno de los agentes surtió en la semana. El tipo
// sale de cómo empieza la columna "Incidencias".

function errorType(text) {
  const value = upper(text)
  return PICKING_ERROR_TYPES.find((t) => value.startsWith(t.toUpperCase())) || 'Otro'
}

export function pickingErrors(rows, base) {
  const pickers = new Set(base.map((b) => b.surtidor))
  const seen = new Set()
  const errors = []
  for (const r of rows) {
    const agentes = person(r.incidencias_agentes)
    if (!agentes) continue
    const key = `${upper(r.erp_order)}|${agentes}|${upper(r.incidencias)}`
    if (seen.has(key)) continue
    seen.add(key)
    const agents = String(r.incidencias_agentes).split(',').map((a) => upper(a)).filter(Boolean).slice(0, 3)
    const solucion = String(r.solucion_aplicada ?? '').trim()
    errors.push({
      fecha: fmtDmy(r.fecha),
      pedido: r.erp_order,
      area: r.area,
      agentes,
      agents,
      persona: String(r.incidencias_agentes).trim(),
      tipo: errorType(r.incidencias),
      incidencia: String(r.incidencias ?? '').trim(),
      detalle: String(r.incidencias_detalle ?? '').trim(),
      solucion: !solucion || upper(solucion) === 'N/A' ? '–' : solucion,
      cuenta: agents.some((a) => pickers.has(a)),
    })
  }
  return errors.sort((a, b) => a.agentes.localeCompare(b.agentes))
}

export function errorsView(base, errors) {
  const types = [...PICKING_ERROR_TYPES, 'Otro']
  const counted = errors.filter((e) => e.cuenta)

  const bySurtidor = new Map()
  for (const b of base) {
    if (!bySurtidor.has(b.surtidor)) bySurtidor.set(b.surtidor, { key: b.surtidor, pedidos: 0, piezas: 0, errores: 0, ...Object.fromEntries(types.map((t) => [t, 0])) })
    const s = bySurtidor.get(b.surtidor)
    s.pedidos += 1
    s.piezas += b.pieces
  }
  for (const e of errors) {
    for (const agent of e.agents) {
      const s = bySurtidor.get(agent)
      if (!s) continue
      s.errores += 1
      s[e.tipo] += 1
    }
  }
  const surtidorRows = [...bySurtidor.values()]
    .map((r) => ({ ...r, pct: ratio(r.errores, r.pedidos) }))
    .sort((a, b) => b.pedidos - a.pedidos || a.key.localeCompare(b.key))
  const totalRow = withTotal(surtidorRows, ['pedidos', 'piezas', 'errores', ...types])
  if (totalRow.length) totalRow[totalRow.length - 1].pct = ratio(totalRow[totalRow.length - 1].errores, base.length)

  const byType = types.map((t) => {
    const n = counted.filter((e) => e.tipo === t).length
    return { key: t, errores: n, pct: ratio(n, counted.length) }
  })

  return {
    cards: [
      { label: 'Errores de surtido', value: fmtInt(counted.length), sub: `${fmtPct(ratio(counted.length, base.length), 2)} de ${fmtInt(base.length)} pedidos surtidos` },
      { label: 'Incidencias registradas', value: fmtInt(errors.length), sub: 'con agente, en la semana' },
      { label: 'No cuentan', value: fmtInt(errors.length - counted.length), sub: 'la persona no surtió en la semana' },
      { label: 'Surtidores con error', value: fmtInt(surtidorRows.filter((r) => r.errores).length), sub: `de ${fmtInt(surtidorRows.length)} que surtieron` },
    ],
    tables: [
      table('Errores de surtido por surtidor', 'Surtidor', totalRow, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos surtidos', format: fmtInt },
        { key: 'errores', label: 'Pedidos con error', format: fmtInt, bar: true },
        { key: 'pct', label: '% error', format: (v) => (v === undefined ? '' : fmtPct(v, 2)) },
        ...types.map((t) => ({ key: t, label: t, format: fmtCount })),
      ]),
      table('Errores por tipo', 'Tipo de error', withTotal(byType, ['errores']).map((r) => (r._total ? { ...r, pct: counted.length ? 1 : 0 } : r)), [
        { key: 'key', label: '' },
        { key: 'errores', label: 'Errores', format: fmtInt, bar: true },
        { key: 'pct', label: '%', format: (v) => fmtPct(v, 1) },
      ]),
      {
        title: 'Desglose de incidencias y sus causas por persona',
        columns: [
          { key: 'n', label: '#' },
          { key: 'fecha', label: 'Fecha' },
          { key: 'pedido', label: 'Pedido' },
          { key: 'area', label: 'Área' },
          { key: 'persona', label: 'Persona (agente)' },
          { key: 'incidencia', label: 'Tipo de error' },
          { key: 'detalle', label: 'Detalle de la incidencia (causa)', wrap: true },
          { key: 'solucion', label: 'Solución aplicada', wrap: true },
          { key: 'cuentaLabel', label: '¿Cuenta?' },
        ],
        rows: errors.map((e, i) => ({ ...e, n: i + 1, cuentaLabel: e.cuenta ? 'SI' : 'NO' })),
      },
    ],
    note: 'Error = persona en "Agente con Incidencia" que surtió en la semana. Tipo = columna "Incidencias". Si el mismo pedido viene repetido con la misma incidencia se cuenta una vez.',
  }
}

// --- TIEMPO TOTAL CLIENTE (tienda) ------------------------------------------
// Réplica de la hoja "TIEMPO TOTAL CLIENTE" del Reporte de Productividad:
// solo Área = Tienda y Estado Final = Entregado; sin los que estuvieron en
// pausa (CUSTOMER_TIME_EXCLUDE_PAUSED, el "SI" del Excel); un renglón por
// número de pedido. Tiempo total cliente = "Tiempo en Tienda" (llegó → se
// entregó); las demás columnas son el promedio de cada etapa del maestro.

const CUSTOMER_STAGES = [
  { key: 'tiempo_tienda', label: 'Tiempo total cliente (en tienda)' },
  { key: 'tiempo_atencion_almacen', label: 'Tiempo para atención por almacén' },
  { key: 'tiempo_surtir', label: 'Tiempo para surtir' },
  { key: 'tiempo_entregar', label: 'Tiempo para entregar' },
  { key: 'tiempo_entrega', label: 'Tiempo de entrega' },
  { key: 'tiempo_almacen', label: 'Tiempo en almacén' },
  { key: 'tiempo_total', label: 'Tiempo total' },
]

const RANGES = [
  { key: 'Menos de 15 min', max: 15 },
  { key: '15 a 30 min', max: 30 },
  { key: '30 a 60 min', max: 60 },
  { key: '1 a 2 h', max: 120 },
  { key: 'Más de 2 h', max: Infinity },
]

const FULL_DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

function customerTimeView(rows, days, week) {
  const tiendaRows = rows.filter((r) => r.area === 'Tienda')
  const base = uniqueByOrder(
    tiendaRows
      .filter((r) => norm(r.status_label) === 'entregado')
      .filter((r) => !CUSTOMER_TIME_EXCLUDE_PAUSED || !(hmsMinutes(r.tiempo_pausado) > 0))
  ).filter((r) => hmsMinutes(r.tiempo_tienda) !== null)

  const avgOf = (list, key = 'tiempo_tienda') => average(list.map((r) => hmsMinutes(r[key])).filter((v) => v !== null))
  const stageAverages = (list) => Object.fromEntries(CUSTOMER_STAGES.map((s) => [s.key, avgOf(list, s.key)]))
  const isMayoreo = (r) => r.clasificacion === 'Mayoreo'
  const menudeo = base.filter((r) => !isMayoreo(r))
  const mayoreo = base.filter(isMayoreo)
  const weekAvg = stageAverages(base)

  const perDay = days
    .map((d) => {
      const list = base.filter((r) => r.fecha === d)
      return { key: fmtDmy(d), dia: FULL_DAY_NAMES[(new Date(`${d}T12:00:00`).getDay() + 6) % 7], pedidos: list.length, ...stageAverages(list) }
    })
    .filter((r, i) => i < 6 || r.pedidos > 0)
  if (base.length) perDay.push({ key: 'Total general', dia: '', _total: true, pedidos: base.length, ...weekAvg })

  let prev = 0
  const distribution = RANGES.map((range) => {
    const count = base.filter((r) => {
      const m = hmsMinutes(r.tiempo_tienda)
      return m >= prev && m < range.max
    }).length
    prev = range.max
    return { key: range.key, pedidos: count, pct: base.length ? count / base.length : 0 }
  })

  const countStatus = (status) => tiendaRows.filter((r) => norm(r.status_label) === status).length

  return {
    cards: [
      { label: 'Pedidos considerados', value: fmtInt(base.length), sub: 'tienda entregados, sin pausa' },
      ...CUSTOMER_STAGES.map((s) => ({ label: s.label, value: fmtHms(weekAvg[s.key]), sub: 'promedio' })),
      { label: 'Tiempo total mediana', value: fmtHms(median(base.map((r) => hmsMinutes(r.tiempo_tienda)))), sub: 'tiempo en tienda' },
      { label: 'Promedio menudeo', value: fmtHms(avgOf(menudeo)), sub: `${fmtInt(menudeo.length)} pedidos` },
      { label: 'Promedio mayoreo', value: fmtHms(avgOf(mayoreo)), sub: `${fmtInt(mayoreo.length)} pedidos (más de 20 piezas)` },
      { label: 'Tienda cancelados', value: fmtInt(countStatus('cancelado')), sub: 'no se cuentan' },
      { label: 'Tienda pausados', value: fmtInt(countStatus('pausado')), sub: 'no se cuentan' },
    ],
    tables: [
      table('Indicadores de tiempo total cliente por día', 'Fecha', perDay, [
        { key: 'key', label: '' },
        { key: 'dia', label: 'Día' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt },
        ...CUSTOMER_STAGES.map((s) => ({ key: s.key, label: s.label, format: fmtHms, time: true })),
      ]),
      table('Tiempo total cliente promedio por semana', 'Semana', base.length ? [{
        key: week?.number ? `SEM ${week.number}` : 'Rango',
        del: fmtDmy(days[0]),
        al: fmtDmy(days[days.length - 1]),
        pedidos: base.length,
        promedio: weekAvg.tiempo_tienda,
        menudeo: avgOf(menudeo),
        mayoreo: avgOf(mayoreo),
      }] : [], [
        { key: 'key', label: '' },
        { key: 'del', label: 'Del' },
        { key: 'al', label: 'Al' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt },
        { key: 'promedio', label: 'Tiempo promedio', format: fmtHms, time: true },
        { key: 'menudeo', label: 'Prom. menudeo', format: fmtHms, time: true },
        { key: 'mayoreo', label: 'Prom. mayoreo', format: fmtHms, time: true },
      ]),
      table('Distribución del tiempo en tienda', 'Rango', distribution, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
        { key: 'pct', label: '%', format: (v) => `${(num(v) * 100).toFixed(1)}%` },
      ]),
    ],
    note: 'Solo Área = Tienda y Estado Final = Entregado (no cuenta cancelados, pausados ni pedidos sin entregar). Pedidos repetidos se cuentan una sola vez. Tiempo total cliente = "Tiempo en Tienda" del maestro (de "Llegó" a "Se Entregó").',
  }
}

// --- entrada ----------------------------------------------------------------

export function productivityViews(rows, days, week) {
  const base = pickingBase(rows)
  return {
    surtidores: surtidoresView(rows),
    empacadores: empacadoresView(rows),
    despachadores: despachadoresView(rows),
    tiemposSurtido: surtidoTimesView(base, days),
    tiempoCliente: customerTimeView(rows, days, week),
  }
}
