import { dayLabel } from '@/utils/warehouseWeek'
import { norm, num, isWorked, fmtInt, groupBy, withTotal, table } from '@/utils/warehouseDashboardHelpers'
import { SURTIDO_TIME_CRITERIA, CUSTOMER_TIME_EXCLUDE_PAUSED, EXCLUDED_STAFF_NAMES } from '@/config/warehouseDashboard'

// Vistas de productividad del Tablero de Almacén: réplica del libro
// "Reporte_Productividad_AUTOMATICO" del encargado (SURTIDORES, EMPACADOR,
// DESPACHADOR, RESUMEN DE TIEMPOS y TIEMPO TOTAL CLIENTE). Todo sale de las
// filas del Reporte Maestro de Monterrey de la semana.

const PACKING_AREAS = ['Domicilio', 'Foráneo', 'Página']
const COUNTER_AREAS = ['Tienda', 'Cliente pasa']
const AREA_ORDER = ['Tienda', 'Cliente pasa', 'Foráneo', 'Domicilio', 'Página']

function staffName(value) {
  const name = String(value ?? '').trim().toUpperCase()
  if (!name || name === 'N/A' || EXCLUDED_STAFF_NAMES.includes(name)) return ''
  return name
}

// "hh:mm:ss" (puede pasar de 24 h o venir negativo si la etapa cruzó de día) → minutos.
function hmsMinutes(value) {
  const match = /^(-?)(\d+):(\d{1,2}):(\d{1,2})$/.exec(String(value ?? '').trim())
  if (!match) return null
  const [, sign, h, m, s] = match
  const minutes = Number(h) * 60 + Number(m) + Number(s) / 60
  return sign ? -minutes : minutes
}

const fmtMin = (v) => (v === null || v === undefined || v === '' ? '' : `${num(v).toFixed(1)} min`)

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

// Matriz persona × área (pedidos), con columnas solo de las áreas que aparecen.
function areaMatrix(title, firstLabel, rows, personOf) {
  const areas = AREA_ORDER.filter((a) => rows.some((r) => r.area === a))
  const map = new Map()
  for (const r of rows) {
    const person = personOf(r)
    if (!map.has(person)) map.set(person, { key: person, total: 0, ...Object.fromEntries(areas.map((a) => [a, 0])) })
    const bucket = map.get(person)
    bucket[r.area] += 1
    bucket.total += 1
  }
  const data = [...map.values()].sort((a, b) => b.total - a.total)
  return table(title, firstLabel, withTotal(data, ['total', ...areas]), [
    { key: 'key', label: '' },
    ...areas.map((a) => ({ key: a, label: a, format: (v) => (num(v) ? fmtInt(v) : '') })),
    { key: 'total', label: 'Total', format: fmtInt, bar: true },
  ])
}

function staffView(rows, personOf, { noun, title }) {
  const list = rows.filter((r) => personOf(r))
  const ranking = groupBy(list, personOf)
  const people = ranking.length
  const pedidos = list.length
  return {
    cards: [
      { label: `${noun} activos`, value: fmtInt(people), sub: 'con al menos un pedido' },
      { label: 'Pedidos', value: fmtInt(pedidos), sub: `${fmtInt(list.reduce((s, r) => s + num(r.quantity), 0))} piezas` },
      { label: `Promedio por ${noun.toLowerCase().replace(/es$/, '')}`, value: people ? (pedidos / people).toFixed(1) : '0', sub: 'pedidos en la semana' },
    ],
    tables: [
      table(title, noun.replace(/es$/, ''), withTotal(ranking, ['pedidos', 'piezas'])),
      areaMatrix(`${title} por área`, noun.replace(/es$/, ''), list, personOf),
    ],
  }
}

// --- RESUMEN DE TIEMPOS (surtido) -------------------------------------------

function classifySurtido(minutes, pieces) {
  const c = SURTIDO_TIME_CRITERIA
  if (minutes === null) return 'Sin cierre'
  if (minutes < 0 || minutes >= c.excludeMinutes) return 'Excluido'
  if (pieces <= c.maxPieces && minutes >= c.criticalMinutes) return 'Crítico'
  if (pieces <= c.maxPieces && minutes >= c.reviewMinutes) return 'A revisar'
  return 'Normal'
}

const COUNTED = new Set(['Normal', 'Crítico', 'A revisar'])

function surtidoTimesView(rows, days) {
  const c = SURTIDO_TIME_CRITERIA
  const base = uniqueByOrder(rows.filter((r) => isWorked(r) && staffName(r.surtidor))).map((r) => {
    const minutes = hmsMinutes(r.tiempo_surtir)
    const pieces = num(r.quantity)
    return { row: r, surtidor: staffName(r.surtidor), minutes, pieces, clase: classifySurtido(minutes, pieces) }
  })
  const counted = base.filter((b) => COUNTED.has(b.clase))
  const countOf = (clase) => base.filter((b) => b.clase === clase).length

  const bySurtidor = new Map()
  for (const b of base) {
    if (!bySurtidor.has(b.surtidor)) {
      bySurtidor.set(b.surtidor, { key: b.surtidor, pedidos: 0, piezas: 0, minutos: [], piezasCont: 0, criticos: 0, revisar: 0 })
    }
    const s = bySurtidor.get(b.surtidor)
    s.pedidos += 1
    s.piezas += b.pieces
    if (COUNTED.has(b.clase)) {
      s.minutos.push(b.minutes)
      s.piezasCont += b.pieces
    }
    if (b.clase === 'Crítico') s.criticos += 1
    if (b.clase === 'A revisar') s.revisar += 1
  }
  const ranking = [...bySurtidor.values()]
    .map((s) => ({
      ...s,
      promedio: average(s.minutos),
      porPieza: s.piezasCont ? s.minutos.reduce((a, v) => a + v, 0) / s.piezasCont : null,
    }))
    .sort((a, b) => b.pedidos - a.pedidos || a.key.localeCompare(b.key))

  const perDay = days
    .map((d) => {
      const list = counted.filter((b) => b.row.fecha === d)
      return { key: dayLabel(d), pedidos: list.length, promedio: average(list.map((b) => b.minutes)), mediana: median(list.map((b) => b.minutes)) }
    })
    .filter((r, i) => i < 6 || r.pedidos > 0)

  const flagged = base
    .filter((b) => b.clase === 'Crítico' || b.clase === 'A revisar')
    .sort((a, b) => b.minutes - a.minutes)
    .map((b) => ({ pedido: b.row.erp_order, area: b.row.area, surtidor: b.surtidor, piezas: b.pieces, minutos: b.minutes, clase: b.clase, fecha: b.row.fecha }))

  return {
    cards: [
      { label: 'Pedidos surtidos', value: fmtInt(base.length), sub: 'un renglón por pedido' },
      { label: 'Tiempo promedio de surtido', value: fmtMin(average(counted.map((b) => b.minutes))), sub: `mediana ${fmtMin(median(counted.map((b) => b.minutes))) || '—'}` },
      { label: 'Pedidos críticos', value: fmtInt(countOf('Crítico')), sub: `≤ ${c.maxPieces} pzs y ≥ ${c.criticalMinutes} min` },
      { label: 'Pedidos a revisar', value: fmtInt(countOf('A revisar')), sub: `≤ ${c.maxPieces} pzs y ≥ ${c.reviewMinutes} min` },
      { label: 'Excluidos', value: fmtInt(countOf('Excluido')), sub: `cruzan de día o ≥ ${c.excludeMinutes / 60} h` },
      { label: 'Sin cierre', value: fmtInt(countOf('Sin cierre')), sub: 'sin hora de fin de surtido' },
    ],
    tables: [
      table('Ranking por surtidor', 'Surtidor', ranking, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
        { key: 'piezas', label: 'Piezas', format: fmtInt },
        { key: 'promedio', label: 'Promedio', format: fmtMin },
        { key: 'porPieza', label: 'Min / pieza', format: (v) => (v === null ? '' : num(v).toFixed(2)) },
        { key: 'criticos', label: 'Críticos', format: (v) => (num(v) ? fmtInt(v) : '') },
        { key: 'revisar', label: 'A revisar', format: (v) => (num(v) ? fmtInt(v) : '') },
      ]),
      table('Tiempo de surtido por día', 'Día', perDay, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
        { key: 'promedio', label: 'Promedio', format: fmtMin },
        { key: 'mediana', label: 'Mediana', format: fmtMin },
      ]),
      {
        title: 'Pedidos críticos y a revisar',
        columns: [
          { key: 'pedido', label: 'Pedido' },
          { key: 'fecha', label: 'Fecha' },
          { key: 'area', label: 'Área' },
          { key: 'surtidor', label: 'Surtidor' },
          { key: 'piezas', label: 'Piezas', format: fmtInt },
          { key: 'minutos', label: 'Tiempo', format: fmtMin },
          { key: 'clase', label: 'Clasificación' },
        ],
        rows: flagged,
      },
    ],
  }
}

// --- TIEMPO TOTAL CLIENTE (tienda) ------------------------------------------

const STAGES = [
  { key: 'tiempo_atencion_almacen', label: 'Atención por almacén' },
  { key: 'tiempo_surtir', label: 'Surtir' },
  { key: 'tiempo_entregar', label: 'Entregar' },
  { key: 'tiempo_entrega', label: 'De entrega' },
  { key: 'tiempo_almacen', label: 'En almacén' },
]

const RANGES = [
  { key: 'Menos de 15 min', max: 15 },
  { key: '15 a 30 min', max: 30 },
  { key: '30 a 60 min', max: 60 },
  { key: '1 a 2 h', max: 120 },
  { key: 'Más de 2 h', max: Infinity },
]

function customerTimeView(rows, days) {
  const base = uniqueByOrder(
    rows.filter((r) => r.area === 'Tienda' && norm(r.status_label) === 'entregado')
  )
    .filter((r) => !CUSTOMER_TIME_EXCLUDE_PAUSED || !(hmsMinutes(r.tiempo_pausado) > 0))
    .map((r) => ({ row: r, minutes: hmsMinutes(r.tiempo_tienda) }))
    .filter((b) => b.minutes !== null && b.minutes >= 0)

  const avgOf = (list) => average(list.map((b) => b.minutes))
  const isMayoreo = (b) => b.row.clasificacion === 'Mayoreo'

  const stageAvg = (key) => average(base.map((b) => hmsMinutes(b.row[key])).filter((v) => v !== null && v >= 0))

  const perDay = days
    .map((d) => {
      const list = base.filter((b) => b.row.fecha === d)
      return {
        key: dayLabel(d),
        pedidos: list.length,
        promedio: avgOf(list),
        menudeo: avgOf(list.filter((b) => !isMayoreo(b))),
        mayoreo: avgOf(list.filter(isMayoreo)),
      }
    })
    .filter((r, i) => i < 6 || r.pedidos > 0)
  perDay.push({
    key: 'Semana',
    _total: true,
    pedidos: base.length,
    promedio: avgOf(base),
    menudeo: avgOf(base.filter((b) => !isMayoreo(b))),
    mayoreo: avgOf(base.filter(isMayoreo)),
  })

  let prev = 0
  const distribution = RANGES.map((range) => {
    const count = base.filter((b) => b.minutes >= prev && b.minutes < range.max).length
    prev = range.max
    return { key: range.key, pedidos: count, pct: base.length ? count / base.length : 0 }
  })

  return {
    cards: [
      { label: 'Tiempo total cliente', value: fmtMin(avgOf(base)), sub: `promedio de ${fmtInt(base.length)} pedidos entregados` },
      ...STAGES.map((s) => ({ label: s.label, value: fmtMin(stageAvg(s.key)) || '—', sub: 'promedio' })),
    ],
    tables: [
      table('Tiempo en tienda por día (llegó → se entregó)', 'Día', perDay, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
        { key: 'promedio', label: 'Promedio', format: fmtMin },
        { key: 'menudeo', label: 'Menudeo', format: fmtMin },
        { key: 'mayoreo', label: 'Mayoreo', format: fmtMin },
      ]),
      table('Distribución del tiempo en tienda', 'Rango', distribution, [
        { key: 'key', label: '' },
        { key: 'pedidos', label: 'Pedidos', format: fmtInt, bar: true },
        { key: 'pct', label: '%', format: (v) => `${(num(v) * 100).toFixed(1)}%` },
      ]),
    ],
  }
}

// --- entrada ----------------------------------------------------------------

export function productivityViews(rows, days) {
  const worked = rows.filter(isWorked)
  const packing = worked.filter((r) => PACKING_AREAS.includes(r.area))
  const counter = worked.filter((r) => COUNTER_AREAS.includes(r.area))

  const despachoCounter = counter.filter((r) => staffName(r.despachador))
  const despachoPacking = packing.filter((r) => staffName(r.despachador))
  const despachador = (r) => staffName(r.despachador)

  return {
    surtidores: staffView(worked, (r) => staffName(r.surtidor), { noun: 'Surtidores', title: 'Pedidos por surtidor' }),
    empacadores: staffView(packing, (r) => staffName(r.empacador), { noun: 'Empacadores', title: 'Pedidos por empacador' }),
    despachadores: {
      cards: [
        { label: 'Despacho mostrador', value: fmtInt(despachoCounter.length), sub: `${fmtInt(groupBy(despachoCounter, despachador).length)} despachadores · Tienda / Cliente pasa` },
        { label: 'Despacho foráneos', value: fmtInt(despachoPacking.length), sub: `${fmtInt(groupBy(despachoPacking, despachador).length)} despachadores · Foráneo / Domicilio / Página` },
      ],
      tables: [
        table('Despachador mostrador', 'Despachador', withTotal(groupBy(despachoCounter, despachador), ['pedidos', 'piezas'])),
        table('Despachador foráneos', 'Despachador', withTotal(groupBy(despachoPacking, despachador), ['pedidos', 'piezas'])),
      ],
    },
    tiemposSurtido: surtidoTimesView(rows, days),
    tiempoCliente: customerTimeView(rows, days),
  }
}

