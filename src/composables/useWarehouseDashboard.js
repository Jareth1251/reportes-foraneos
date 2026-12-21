import { computed, ref } from 'vue'
import { api } from '@/config/axios'
import { useReporteMaestro } from './useReporteMaestro'
import { weekInfo, weekDays, toYmd, addDays } from '@/utils/warehouseWeek'
import {
  norm, num, filled, isWorked, isCanceled, isTiendaArea, isExcludedCarrier, isExcludedDriver, prettyLabel, fmtInt, fmtMoney, fmtPct, ratio, totals, byDay, groupBy, withTotal, table,
} from '@/utils/warehouseDashboardHelpers'
import { productivityViews, pickingBase, pickingErrors, errorsView } from './warehouseProductivity'
import { incidentsView, returnsView } from './warehouseReturnsIncidents'
import { historyView } from './warehouseHistory'
import { inventoryView, inventoryMetrics, creditNotesView, creditNoteMetrics } from './warehouseInventoryNc'
import { fetchCustomerIncidentReport } from '@/services/incidents'
import { listStoreReturns } from '@/services/storeReturns'

// Tablero de Indicadores de Almacén: réplica web del Excel semanal del
// encargado de almacén (TABLERO_INDICADORES_ALMACEN). Todo se calcula al vuelo
// para la semana elegida (lunes a domingo) desde:
//   - Reporte Maestro Monterrey (tienda, foráneo, página, errores MTY)
//   - Reporte Maestro CDMX (tienda México, errores CDMX)
//   - Última Milla (API-Base /warehouse-dashboard/deliveries)
//   - Transferencias (POS back /transfer-report)
// Cada vista se describe como { cards, tables } para que la pantalla y el
// Excel exportado salgan de la misma definición.

// --- composable -------------------------------------------------------------

// errorsOnly: solo carga los Reportes Maestros (MTY y CDMX), que es todo lo que
// necesitan las vistas de errores; lo usa el módulo Bono de Productividad para
// no pedir Última Milla, transferencias, histórico, etc.
// weekOf: cómo se arma la semana a partir de un día (por omisión lunes a
// domingo; el Bono usa jueves a miércoles).
export function useWarehouseDashboard({ errorsOnly = false, weekOf = weekInfo } = {}) {
  const week = ref(weekOf(toYmd(new Date())))
  const mty = useReporteMaestro(ref('3000'), { withAmounts: false })
  const cdmx = useReporteMaestro(ref('3100'), { tiendaOnly: true, withAmounts: false })
  const deliveries = ref([])
  const transfers = ref([])
  const customerIncidents = ref([])
  const storeReturns = ref([])
  const history = ref({ weeks: [], months: [] })
  const inventory = ref({ weeks: [], rows: [], latest: null })
  const creditNotes = ref({ items: [], lines: [] })
  const registering = ref(false)
  const loading = ref(false)
  const failures = ref([])
  const loadedAt = ref(null)

  async function fetchDeliveries(from, to) {
    const { data } = await api.get('/warehouse-dashboard/deliveries', { params: { from, to } })
    return Array.isArray(data?.data) ? data.data : []
  }

  async function fetchTransfers(from, to) {
    const res = await fetch(`/node-api/transfer-report?${new URLSearchParams({ from, to })}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    return Array.isArray(json?.data) ? json.data : []
  }

  async function fetchInventory(weekStart) {
    const { data } = await api.get('/warehouse-dashboard/inventory', { params: { week_start: weekStart } })
    return { weeks: data?.data?.weeks ?? [], rows: data?.data?.rows ?? [], latest: data?.data?.latest ?? null }
  }

  async function fetchCreditNotes(from, to) {
    const { data } = await api.get('/warehouse-dashboard/credit-note-shortages', { params: { from, to } })
    return { items: data?.data?.items ?? [], lines: data?.data?.lines ?? [] }
  }

  async function fetchHistory(fromYear) {
    const { data } = await api.get('/warehouse-dashboard/history', { params: { from_year: fromYear } })
    return { weeks: data?.data?.weeks ?? [], months: data?.data?.months ?? [] }
  }

  async function fetchAll() {
    const { start, end } = week.value
    loading.value = true
    failures.value = []
    for (const rm of [mty, cdmx]) {
      rm.dateStart.value = start
      rm.dateEnd.value = end
    }
    const guard = (label, promise, target, empty = []) =>
      promise
        .then((value) => { if (target) target.value = value })
        .catch((err) => {
          console.error(`[useWarehouseDashboard] ${label}`, err)
          failures.value.push(label)
          if (target) target.value = empty
        })
    const maestros = [
      guard('Reporte Maestro Monterrey', mty.fetchAll({ force: true })),
      guard('Reporte Maestro CDMX', cdmx.fetchAll({ force: true })),
    ]
    if (errorsOnly) {
      await Promise.all(maestros)
      loadedAt.value = new Date()
      loading.value = false
      return
    }
    await Promise.all([
      ...maestros,
      guard('Última Milla', fetchDeliveries(start, end), deliveries),
      guard('Transferencias', fetchTransfers(start, end), transfers),
      guard('Incidencias con clientes', fetchCustomerIncidentReport({ from: start, to: end }), customerIncidents),
      guard('Histórico', fetchHistory(week.value.year - 1), history, { weeks: [], months: [] }),
      guard('Inventarios', fetchInventory(start), inventory, { weeks: [], rows: [], latest: null }),
      guard('NC x faltantes', fetchCreditNotes(start, end), creditNotes, { items: [], lines: [] }),
      guard('Devoluciones', listStoreReturns({ from: start, to: end }).then((d) => (Array.isArray(d) ? d : d?.data ?? [])), storeReturns),
    ])
    loadedAt.value = new Date()
    loading.value = false
  }

  function shiftWeek(delta) {
    week.value = weekOf(addDays(week.value.start, delta * 7))
    fetchAll()
  }

  function setWeekFromDate(ymd) {
    if (!ymd) return
    week.value = weekOf(ymd)
    fetchAll()
  }

  // Rango libre (sin número de semana): solo tiene sentido con errorsOnly, las
  // vistas por día del Tablero suponen 7 días.
  function setRange(start, end) {
    if (!start || !end) return
    const [from, to] = start <= end ? [start, end] : [end, start]
    week.value = { ...weekOf(from), start: from, end: to, number: null }
    fetchAll()
  }

  const inWeek = (ymd) => ymd >= week.value.start && ymd <= week.value.end
  const days = computed(() => weekDays(week.value.start))

  const mtyRows = computed(() => mty.allRows.value.filter((r) => inWeek(String(r.fecha))))
  const cdmxRows = computed(() => cdmx.allRows.value.filter((r) => inWeek(String(r.fecha))))

  // --- Tienda (Monterrey) ---
  const tiendaAll = computed(() => mtyRows.value.filter(isTiendaArea))
  const tienda = computed(() => tiendaAll.value.filter((r) => isWorked(r) && filled(r.erp_order_count)))
  const tiendaCanceled = computed(() => tiendaAll.value.filter(isCanceled))

  // --- Foráneo ---
  const foraneo = computed(() =>
    mtyRows.value.filter((r) => r.area === 'Foráneo' && isWorked(r) && !isExcludedCarrier(r.paqueteria))
  )

  // --- Página ---
  const pagina = computed(() =>
    mtyRows.value.filter((r) => r.area === 'Página' && isWorked(r) && filled(r.pedido_web) && r.pedido_web !== 'N/A')
  )

  // --- Domicilio (Última Milla): solo pedidos entregados ---
  const domicilioAll = computed(() =>
    deliveries.value.filter((d) => d.trip_type !== 'extraordinario' && String(d.erp_order_id || '').trim())
  )
  const domicilio = computed(() => domicilioAll.value.filter((d) => norm(d.status_label) === 'entregado'))
  const domicilioPending = computed(() => domicilioAll.value.length - domicilio.value.length)
  const domicilioSinExcluidos = computed(() => domicilio.value.filter((d) => !isExcludedDriver(d.driver_name)))
  const deliveryPieces = (d) => num(d.pieces)

  // --- México (tienda CDMX) ---
  const mexicoAll = computed(() => cdmxRows.value.filter(isTiendaArea))
  const mexico = computed(() => mexicoAll.value.filter((r) => norm(r.status_label) === 'entregado' && filled(r.erp_order_count)))
  const mexicoCanceled = computed(() => mexicoAll.value.filter(isCanceled))

  // --- Errores ---
  // Errores como la hoja ERRORES del Reporte de Productividad: base limpia de
  // surtido + incidencias cuyo agente surtió en la semana.
  const pickingMty = computed(() => {
    const base = pickingBase(mtyRows.value)
    return { base, errors: pickingErrors(mtyRows.value, base) }
  })
  const pickingCdmx = computed(() => {
    const base = pickingBase(mexicoAll.value)
    return { base, errors: pickingErrors(mexicoAll.value, base) }
  })
  const errorsMty = computed(() => pickingMty.value.errors.filter((e) => e.cuenta))
  const errorsCdmx = computed(() => pickingCdmx.value.errors.filter((e) => e.cuenta))

  // --- Transferencias ---
  const transferData = computed(() => {
    const active = transfers.value.filter((t) => !['pending', 'canceled'].includes(t.status))
    const notCanceled = transfers.value.filter((t) => t.status !== 'canceled')
    const pending = transfers.value.filter((t) => t.status === 'pending')
    const sumItems = (list, field) => list.reduce((s, t) => s + t.items.reduce((a, i) => a + num(i[field]), 0), 0)
    const bySite = (site) => {
      const list = active.filter((t) => String(t.origin).toUpperCase() === site)
      return {
        list,
        count: list.length,
        piezas: sumItems(list, 'quantity_requested'),
        costo: list.reduce((s, t) => s + num(t.shipping_cost), 0),
      }
    }
    return {
      mty: bySite('MTY'),
      cdmx: bySite('CDMX'),
      pendingItems: pending.reduce((s, t) => s + t.items.length, 0),
      pendingPiezas: sumItems(pending, 'quantity_requested'),
      enviado: sumItems(notCanceled, 'quantity_sent'),
      recibido: sumItems(notCanceled, 'quantity_received'),
    }
  })

  function transferTables(site, label) {
    const { list } = transferData.value[site]
    const perTransfer = list
      .map((t) => ({
        key: `#${t.id}`,
        estatus: t.status === 'received' ? 'Recibida' : t.status === 'transit' ? 'En tránsito' : t.status,
        solicito: t.requested_by_name || t.requested_by || '',
        piezas: t.items.reduce((a, i) => a + num(i.quantity_requested), 0),
        costo: num(t.shipping_cost),
      }))
      .sort((a, b) => b.piezas - a.piezas)
    const byModel = new Map()
    for (const t of list) {
      for (const i of t.items) {
        const k = i.model || i.item || '(sin modelo)'
        byModel.set(k, (byModel.get(k) || 0) + num(i.quantity_requested))
      }
    }
    const modelRows = [...byModel.entries()].map(([key, piezas]) => ({ key, piezas })).sort((a, b) => b.piezas - a.piezas)
    return [
      table(`Solicitadas por ${label}`, 'Transferencia', withTotal(perTransfer, ['piezas', 'costo']), [
        { key: 'key', label: '' },
        { key: 'solicito', label: 'Solicitó' },
        { key: 'estatus', label: 'Estatus' },
        { key: 'piezas', label: 'Piezas', format: fmtInt, bar: true },
        { key: 'costo', label: 'Costo envío', format: fmtMoney },
      ]),
      table(`Piezas por modelo · ${label}`, 'Modelo', withTotal(modelRows, ['piezas']), [
        { key: 'key', label: '' },
        { key: 'piezas', label: 'Piezas', format: fmtInt, bar: true },
      ]),
    ]
  }

  // --- Indicadores crudos de la semana (lo que guarda "Registrar semana") ---
  const weekMetrics = computed(() => {
    const t = totals(tienda.value)
    const f = totals(foraneo.value)
    const d = totals(domicilio.value, deliveryPieces)
    const p = totals(pagina.value)
    const mx = totals(mexico.value)
    const tr = transferData.value
    const returnItems = storeReturns.value.flatMap((r) => r.items || [])
    return {
      orders_store: t.pedidos,
      pieces_store: t.piezas,
      orders_foreign: f.pedidos,
      pieces_foreign: f.piezas,
      orders_home: d.pedidos,
      pieces_home: d.piezas,
      orders_home_without_excluded: domicilioSinExcluidos.value.length,
      orders_web: p.pedidos,
      pieces_web: p.piezas,
      orders_total: t.pedidos + f.pedidos + d.pedidos + p.pedidos,
      pieces_total: t.piezas + f.piezas + d.piezas + p.piezas,
      canceled_store: tiendaCanceled.value.length,
      picking_errors: errorsMty.value.length,
      picking_errors_mexico: errorsCdmx.value.length,
      incidents: customerIncidents.value.length,
      returns_lines: returnItems.length,
      returns_pieces: returnItems.reduce((s, i) => s + num(i.quantity), 0),
      orders_mexico: mx.pedidos,
      pieces_mexico: mx.piezas,
      canceled_mexico: mexicoCanceled.value.length,
      transfers_mty_count: tr.mty.count,
      transfers_mty_pieces: tr.mty.piezas,
      transfers_cdmx_count: tr.cdmx.count,
      transfers_cdmx_pieces: tr.cdmx.piezas,
      transfers_cost: tr.mty.costo + tr.cdmx.costo,
      ...inventoryMetrics(inventory.value),
      ...creditNoteMetrics(creditNotes.value),
    }
  })

  async function registerWeek() {
    const { year, number, month, start, end } = week.value
    registering.value = true
    try {
      await api.put(`/warehouse-dashboard/history/weeks/${year}/${number}`, {
        month,
        week_start: start,
        week_end: end,
        metrics: weekMetrics.value,
      })
      history.value = await fetchHistory(year - 1)
    } finally {
      registering.value = false
    }
  }

  // --- Vistas ---
  const views = computed(() => {
    const t = totals(tienda.value)
    const f = totals(foraneo.value)
    const d = totals(domicilio.value, deliveryPieces)
    const p = totals(pagina.value)
    const total = { pedidos: t.pedidos + f.pedidos + d.pedidos + p.pedidos, piezas: t.piezas + f.piezas + d.piezas + p.piezas }
    const mx = totals(mexico.value)
    const tr = transferData.value
    const fecha = (r) => String(r.fecha)
    const incidencias = incidentsView(customerIncidents.value)
    const devoluciones = returnsView(storeReturns.value)
    const inventarios = inventoryView(inventory.value)
    const ncFaltantes = creditNotesView(creditNotes.value)

    const general = {
      cards: [
        { label: 'Tienda', value: fmtInt(t.pedidos), sub: `${fmtInt(t.piezas)} piezas`, view: 'tienda' },
        { label: 'Foráneo', value: fmtInt(f.pedidos), sub: `${fmtInt(f.piezas)} piezas`, view: 'foraneo' },
        { label: 'Domicilio', value: fmtInt(d.pedidos), sub: `${fmtInt(d.piezas)} piezas`, view: 'domicilio' },
        { label: 'Página', value: fmtInt(p.pedidos), sub: `${fmtInt(p.piezas)} piezas`, view: 'pagina' },
        { label: 'Total pedidos', value: fmtInt(total.pedidos), sub: `${fmtInt(total.piezas)} piezas` },
        { label: 'Piezas por pedido', value: ratio(total.piezas, total.pedidos).toFixed(1), sub: 'promedio de la semana' },
        { label: 'Turnos cancelados', value: fmtInt(tiendaCanceled.value.length), sub: 'Tienda / Cliente pasa', view: 'tienda' },
        { label: 'Errores de surtido', value: fmtInt(errorsMty.value.length), sub: `${fmtPct(ratio(errorsMty.value.length, pickingMty.value.base.length), 2)} de los pedidos surtidos`, view: 'errores' },
        incidencias.cards[0],
        devoluciones.cards[0],
        ncFaltantes.cards[0],
        inventarios.cards[0],
        inventarios.cards[2],
        { label: 'México · entregados', value: fmtInt(mx.pedidos), sub: `${fmtInt(mx.piezas)} piezas`, view: 'mexico' },
        { label: 'México · cancelados', value: fmtInt(mexicoCanceled.value.length), sub: `${fmtPct(ratio(mexicoCanceled.value.length, mexicoCanceled.value.length + mx.pedidos))} de los turnos`, view: 'mexico' },
        { label: 'Transf. solicitadas MTY', value: fmtInt(tr.mty.count), sub: `${fmtInt(tr.mty.piezas)} piezas`, view: 'transferencias' },
        { label: 'Transf. solicitadas CDMX', value: fmtInt(tr.cdmx.count), sub: `${fmtInt(tr.cdmx.piezas)} piezas`, view: 'transferencias' },
        { label: 'Costo de envío', value: fmtMoney(tr.mty.costo + tr.cdmx.costo), sub: `MTY ${fmtMoney(tr.mty.costo)} · CDMX ${fmtMoney(tr.cdmx.costo)}`, view: 'transferencias' },
        { label: 'Pendientes de envío', value: fmtInt(tr.pendingItems), sub: `${fmtInt(tr.pendingPiezas)} piezas por enviar`, view: 'transferencias' },
        { label: '% recibido (transf.)', value: fmtPct(ratio(tr.recibido, tr.enviado)), sub: `${fmtInt(tr.recibido)} de ${fmtInt(tr.enviado)} piezas`, view: 'transferencias' },
      // Sin inventarios cargados (el Bono pide solo errores, o falló la carga)
      // inventarios.cards viene vacío: se quitan los huecos para no tronar.
      ].filter(Boolean),
      tables: [],
    }

    const mayMen = groupBy(tienda.value, (r) => (r.tipo_pedidos === 'MAY' ? 'Mayoreo' : 'Menudeo'))

    return {
      general,
      tienda: {
        cards: general.cards.filter((c) => ['Tienda', 'Turnos cancelados'].includes(c.label)),
        tables: [
          table('Pedidos por día', 'Día', byDay(tienda.value, days.value, fecha)),
          table('Mayoreo / Menudeo (más de 20 piezas = mayoreo)', 'Tipo', withTotal(mayMen, ['pedidos', 'piezas'])),
          table('Turnos cancelados por motivo', 'Motivo', withTotal(
            groupBy(tiendaCanceled.value, (r) => String(r.razon_cancelacion || '').trim() || '(sin motivo)'), ['pedidos']
          ), [{ key: 'key', label: '' }, { key: 'pedidos', label: 'Turnos', format: fmtInt, bar: true }]),
        ],
      },
      foraneo: {
        cards: general.cards.filter((c) => c.label === 'Foráneo'),
        tables: [
          table('Pedidos por día', 'Día', byDay(foraneo.value, days.value, fecha)),
          table('Envíos por paquetería', 'Paquetería', withTotal(groupBy(foraneo.value, (r) => prettyLabel(r.paqueteria)), ['pedidos', 'piezas'])),
        ],
      },
      domicilio: {
        cards: [
          ...general.cards.filter((c) => c.label === 'Domicilio'),
          { label: 'Sin Uriel Veloz', value: fmtInt(domicilioSinExcluidos.value.length), sub: `${fmtInt(totals(domicilioSinExcluidos.value, deliveryPieces).piezas)} piezas` },
          { label: 'Aún sin entregar', value: fmtInt(domicilioPending.value), sub: 'asignados / en camino (no cuentan)' },
        ],
        tables: [
          table('Pedidos entregados por día', 'Día', byDay(domicilio.value, days.value, (r) => r.route_date, deliveryPieces)),
          table('Pedidos entregados por chofer', 'Chofer', withTotal(groupBy(domicilio.value, (r) => r.driver_name || '(sin chofer)', deliveryPieces), ['pedidos', 'piezas'])),
          table('Pedidos entregados por ruta', 'Ruta', withTotal(groupBy(domicilio.value, (r) => r.route_code || '(sin ruta)', deliveryPieces), ['pedidos', 'piezas'])),
        ],
      },
      pagina: {
        cards: general.cards.filter((c) => c.label === 'Página'),
        tables: [
          table('Pedidos por día', 'Día', byDay(pagina.value, days.value, fecha)),
          table('Pedidos por tipo de envío', 'Tipo de envío', withTotal(groupBy(pagina.value, (r) => prettyLabel(r.paqueteria)), ['pedidos', 'piezas'])),
        ],
      },
      mexico: {
        cards: general.cards.filter((c) => c.label.startsWith('México')),
        tables: [
          table('Pedidos entregados por día', 'Día', byDay(mexico.value, days.value, fecha)),
          table('Cancelaciones por motivo', 'Motivo', withTotal(
            groupBy(mexicoCanceled.value, (r) => String(r.razon_cancelacion || '').trim() || '(sin motivo)'), ['pedidos']
          ), [{ key: 'key', label: '' }, { key: 'pedidos', label: 'Turnos', format: fmtInt, bar: true }]),
          table('Turnos y piezas por surtidor', 'Surtidor', withTotal(
            groupBy(mexico.value.filter((r) => filled(r.surtidor) && r.surtidor !== 'N/A'), (r) => String(r.surtidor).toUpperCase()), ['pedidos', 'piezas']
          )),
        ],
      },
      errores: errorsView(pickingMty.value.base, pickingMty.value.errors),
      erroresMx: errorsView(pickingCdmx.value.base, pickingCdmx.value.errors),
      transferencias: {
        cards: general.cards.filter((c) => c.view === 'transferencias'),
        tables: [...transferTables('mty', 'MTY (envía CDMX)'), ...transferTables('cdmx', 'CDMX (envía MTY)')],
      },      incidencias,
      devoluciones,
      inventarios,
      ncFaltantes,
      historico: historyView(history.value, week.value),
      ...productivityViews(mtyRows.value, days.value, week.value),
    }
  })

  return { week, days, loading, failures, loadedAt, views, fetchAll, shiftWeek, setWeekFromDate, setRange, registerWeek, registering }
}
