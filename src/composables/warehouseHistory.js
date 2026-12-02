import { num, fmtInt, fmtMoney, fmtPct } from '@/utils/warehouseDashboardHelpers'
import { fmtDmy } from '@/utils/warehouseWeek'

// Vista HISTÓRICO del Tablero de Almacén (hoja HISTORICO del Excel):
//   - pedidos por mes y área, año anterior contra el actual
//   - semanas registradas del mes
//   - registro semanal (últimas 12 semanas) y gráficas
// Un mes con semanas registradas usa la suma de esas semanas; si no tiene,
// usa lo importado del Excel (warehouse_kpi_months).

export const HISTORY_AREAS = [
  { key: 'foraneo', label: 'Foráneo', metric: 'orders_foreign' },
  { key: 'tienda', label: 'Tienda', metric: 'orders_store' },
  // Igual que el Excel: el histórico de Domicilio es sin Uriel Veloz.
  { key: 'domicilio', label: 'Domicilio', metric: 'orders_home_without_excluded' },
  { key: 'pagina', label: 'Página', metric: 'orders_web' },
  { key: 'mexico', label: 'México', metric: 'orders_mexico' },
]

const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
const PREV_COLOR = '#2563EB'
const CURRENT_COLOR = '#DC2626'
const WEEK_COLOR = '#D97706'

function monthValue(history, area, year, month) {
  const weeks = history.weeks.filter((w) => w.year === year && w.month === month)
  if (weeks.length) {
    const values = weeks.map((w) => w.metrics?.[area.metric]).filter((v) => v !== null && v !== undefined)
    return values.length ? values.reduce((s, v) => s + num(v), 0) : null
  }
  const imported = history.months.find((m) => m.year === year && m.month === month && m.area === area.key)
  return imported ? num(imported.orders) : null
}

const fmtOrEmpty = (v) => (v === null || v === undefined || v === '' ? '' : fmtInt(v))

export function historyView(history, week) {
  const year = week.year
  const years = [year - 1, year]
  const sorted = [...history.weeks].sort((a, b) => a.year - b.year || a.week - b.week)
  const last12 = sorted.filter((w) => w.year < year || (w.year === year && w.week <= week.number)).slice(-12)
  const latest = sorted[sorted.length - 1]
  const current = sorted.find((w) => w.year === year && w.week === week.number)

  // --- tabla mensual: una fila por área y año ---
  const monthlyRows = HISTORY_AREAS.flatMap((area) =>
    years.map((y) => {
      const row = { key: `${area.label} ${y}` }
      let total = 0
      let any = false
      MONTHS.forEach((_, i) => {
        const v = monthValue(history, area, y, i + 1)
        row[`m${i + 1}`] = v
        if (v !== null) {
          total += v
          any = true
        }
      })
      row.total = any ? total : null
      return row
    })
  ).filter((r) => r.total !== null)

  // --- semanas registradas del mes de la semana en pantalla ---
  const monthWeeks = sorted.filter((w) => w.year === year && w.month === week.month)
  const monthWeekRows = monthWeeks.map((w) => {
    const row = { key: `SEM ${w.week}` }
    let total = 0
    for (const area of HISTORY_AREAS) {
      row[area.key] = w.metrics?.[area.metric] ?? null
      total += num(row[area.key])
    }
    row.total = total
    return row
  })
  if (monthWeekRows.length) {
    const totalRow = { key: 'Total del mes', _total: true, total: 0 }
    for (const area of HISTORY_AREAS) totalRow[area.key] = monthWeekRows.reduce((s, r) => s + num(r[area.key]), 0)
    totalRow.total = monthWeekRows.reduce((s, r) => s + r.total, 0)
    monthWeekRows.push(totalRow)
  }

  // --- registro semanal ---
  const registryRows = [...last12].reverse().map((w) => {
    const m = w.metrics || {}
    return {
      key: `SEM ${w.week} · ${fmtDmy(w.week_start)}`,
      tienda: m.orders_store,
      foraneo: m.orders_foreign,
      domicilio: m.orders_home_without_excluded ?? m.orders_home,
      pagina: m.orders_web,
      total: m.orders_total,
      cancelados: m.canceled_store,
      errores: m.picking_errors,
      incidencias: m.incidents,
      devoluciones: m.returns_pieces,
      mexico: m.orders_mexico,
      ncMonto: m.credit_note_amount,
      invMty: m.inventory_mty_amount,
      asistencia: m.attendance_rate,
      registro: [w.registered_by_name, w.registered_at ? new Date(w.registered_at).toLocaleDateString('es-MX') : ''].filter(Boolean).join(' · '),
    }
  })

  const weekLabels = last12.map((w) => `SEM ${w.week}`)
  const charts = HISTORY_AREAS.flatMap((area) => [
    {
      title: `${area.label} · pedidos por semana`,
      labels: weekLabels,
      series: [{ name: 'Pedidos', color: WEEK_COLOR, values: last12.map((w) => w.metrics?.[area.metric] ?? null) }],
    },
    {
      title: `${area.label} · pedidos por mes`,
      labels: MONTHS,
      series: years
        .map((y, i) => ({
          name: String(y),
          color: i ? CURRENT_COLOR : PREV_COLOR,
          values: MONTHS.map((_, m) => monthValue(history, area, y, m + 1)),
        }))
        .filter((s) => s.values.some((v) => v !== null)),
    },
  ])

  return {
    cards: [
      { label: 'Semanas registradas', value: fmtInt(sorted.filter((w) => w.year === year).length), sub: `en ${year}` },
      {
        label: 'Última registrada',
        value: latest ? `SEM ${latest.week}` : '—',
        sub: latest ? `${latest.registered_by_name || ''} ${latest.registered_at ? new Date(latest.registered_at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : ''}`.trim() : 'sin registros',
      },
      {
        label: `SEM ${week.number} en pantalla`,
        value: current ? 'Registrada' : 'Sin registrar',
        sub: current ? 'Registrar de nuevo la reemplaza' : 'Usa "Registrar semana" al cerrarla',
      },
    ],
    charts,
    tables: [
      {
        title: `Pedidos por mes · ${years.join(' vs ')}`,
        columns: [
          { key: 'key', label: 'Área' },
          ...MONTHS.map((m, i) => ({ key: `m${i + 1}`, label: m, format: fmtOrEmpty })),
          { key: 'total', label: 'Total', format: fmtOrEmpty },
        ],
        rows: monthlyRows,
      },
      {
        title: `Semanas registradas de ${MONTHS[week.month - 1]} ${year}`,
        columns: [
          { key: 'key', label: 'Semana' },
          ...HISTORY_AREAS.map((a) => ({ key: a.key, label: a.label, format: fmtOrEmpty })),
          { key: 'total', label: 'Total', format: fmtOrEmpty, bar: true },
        ],
        rows: monthWeekRows,
      },
      {
        title: 'Registro semanal (últimas 12 semanas)',
        columns: [
          { key: 'key', label: 'Semana' },
          { key: 'tienda', label: 'Tienda', format: fmtOrEmpty },
          { key: 'foraneo', label: 'Foráneo', format: fmtOrEmpty },
          { key: 'domicilio', label: 'Domicilio*', format: fmtOrEmpty },
          { key: 'pagina', label: 'Página', format: fmtOrEmpty },
          { key: 'total', label: 'Total', format: fmtOrEmpty },
          { key: 'cancelados', label: 'Cancelados', format: fmtOrEmpty },
          { key: 'errores', label: 'Errores', format: fmtOrEmpty },
          { key: 'incidencias', label: 'Incidencias', format: fmtOrEmpty },
          { key: 'devoluciones', label: 'Devol. pzs', format: fmtOrEmpty },
          { key: 'mexico', label: 'México', format: fmtOrEmpty },
          { key: 'ncMonto', label: 'NC faltantes', format: (v) => (v === null || v === undefined ? '' : fmtMoney(v)) },
          { key: 'invMty', label: 'Inv. MTY', format: (v) => (v === null || v === undefined ? '' : fmtMoney(v)) },
          { key: 'asistencia', label: 'Asistencia', format: (v) => (v === null || v === undefined ? '' : fmtPct(v)) },
          { key: 'registro', label: 'Registró' },
        ],
        rows: registryRows,
      },
    ],
    note: '* Domicilio en el histórico es sin Uriel Veloz, igual que en el Excel. NC, inventario y asistencia solo vienen en las semanas importadas del Excel hasta que se conecten QAD y RH.',
  }
}
