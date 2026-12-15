import { computed, ref } from 'vue'
import { api } from '@/config/axios'
import { fmtTime, timeDiff } from '@/utils/reportTime'
import { businessMs } from '@/utils/businessHours'
import { MAESTRO_FIELDS } from '@/components/reporteMaestro/reportFields'
import { useCheckinReports } from './useCheckinReports'

const NA = 'N/A'

// Fila base: todo en "N/A" -- cada mapper solo sobreescribe las columnas que
// sí existen para su origen; lo que queda en NA es porque esa área no tiene
// ese concepto (no porque el dato venga vacío).
function naRow() {
  const row = {}
  Object.keys(MAESTRO_FIELDS).forEach((k) => { row[k] = NA })
  return row
}

function normCarrier(c) {
  return String(c || '').toLowerCase().trim().replace(/\s+/g, '_')
}

function ymdLocal(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d)
}

// Misma regla que ya separa el tablero de almacén en "menos/más de 20 piezas".
function clasificacionPor(qty) {
  return Number(qty) > 20 ? 'Mayoreo' : 'Menudeo'
}

function hmsToMs(hms) {
  const match = /^(-?\d+):(\d{1,2}):(\d{1,2})/.exec(String(hms || '').trim())
  if (!match) return 0
  const [, h, m, sec] = match.map(Number)
  return ((h * 60 + m) * 60 + sec) * 1000
}

function msToHms(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = String(Math.floor(total / 3600)).padStart(2, '0')
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const sec = String(total % 60).padStart(2, '0')
  return `${h}:${m}:${sec}`
}

// Tiempo Total sin el tiempo en pausa; vacío si el turno no se ha entregado.
function totalSinPausa(startAt, deliveredAt, pausedMs) {
  if (!startAt || !deliveredAt) return ''
  const ms = businessMs(startAt, deliveredAt)
  return Number.isNaN(ms) ? '' : msToHms(ms - pausedMs)
}

function mapTiendaRow(r) {
  const row = naRow()
  Object.assign(row, {
    area: 'Tienda',
    turn: r.turn ?? '',
    name: r.name || '',
    erp_order: r.erp_order_grouped || r.erp_order_id || '',
    erp_order_count: r.erp_order_count ?? '',
    quantity: r.quantity ?? '',
    asesor: r.asesor || '',
    tipo_pedidos: clasificacionPor(r.quantity) === 'Mayoreo' ? 'MAY' : 'MEN',
    status_label: r.status_label || '',
    // Respaldo del back de Node ("Tipo: causa"); attachIncidents lo reemplaza
    // por tipo / detalle separados cuando responde API-Base.
    incidencias: r.incidencias || '',
    incidencias_area: '',
    incidencias_detalle: '',
    incidencias_agentes: r.incidencias_agentes || '',
    llego: r.time_arrive_at || '',
    registro_turno: r.usr_arrive_name || '',
    atendio_piso: r.usr_name_creating_order || '',
    se_creo_pedido: r.time_order_created_at || '',
    atendio_cajas: r.usr_name_paying || '',
    envio_transferencia: r.time_transferencia_at || '',
    finalizo_pago: r.time_order_received_at || '',
    empezo_surtir: r.time_at_stock_at || '',
    se_surtio: r.time_stocked_at || '',
    surtidor: r.usr_name_at_stock || '',
    asigno_entrega: r.usr_name_at_deliver || '',
    se_entrego: r.time_delivered_at || '',
    // En checkin quien entrega al cliente es el despachador (mismo rol que
    // despachador_name en foráneos/página); "Lo Entregó" queda para foráneos.
    despachador: r.usr_name_delivered || '',
    se_cancelo: r.time_canceled_at || '',
    razon_cancelacion: r.cancel_comment || '',
    motivo_pausa: r.pause_reason_label || '',
    lo_pauso: r.usr_name_paused || '',
    tiempo_atencion_piso: r.diff_creating_order_at || '',
    tiempo_creacion_pedido: r.diff_order_created_at || '',
    tiempo_atencion_cajas: r.diff_paying_at || '',
    tiempo_transferencia: r.diff_transferencia_at || '',
    tiempo_pago: r.diff_payment_time || '',
    tiempo_recibir_pedido: r.diff_order_received_delay || '',
    tiempo_atencion_almacen: r.diff_at_stock_at || '',
    tiempo_surtir: r.diff_stocked_at || '',
    tiempo_entregar: r.diff_at_deliver_at || '',
    tiempo_entrega: r.diff_delivered_at || '',
    tiempo_piso: r.diff_sale_at || '',
    tiempo_cajas: r.diff_payed_at || '',
    tiempo_almacen: r.diff_warehouse_at || '',
    tiempo_tienda: r.diff_total_at || '',
    tiempo_pausado: r.diffpaused_at || '',
    tiempo_total: totalSinPausa(r.arrive_at, r.delivered_at, hmsToMs(r.diffpaused_at)),
    clasificacion: clasificacionPor(r.quantity),
    fecha: String(r.arrive_at || '').slice(0, 10),
  })
  // Datos crudos para recalcular el Tiempo Total al unir con un foráneo
  // (no enumerable: no se muestra ni se exporta como columna). Debe ser
  // writable/configurable: las filas viven en un ref() de Vue y el Proxy
  // reactivo lanza TypeError al leer una propiedad de solo lectura.
  Object.defineProperty(row, '_timing', {
    value: { deliveredAt: r.delivered_at, pausedMs: hmsToMs(r.diffpaused_at) },
    writable: true,
    configurable: true,
  })
  return row
}

// Mismos campos que usa la tab "Reporte Detalle" de ForaneosRepView.vue,
// replicados aquí (esa vista no los expone como composable reusable).
// turno_seq es un folio por día calculado al vuelo, no viene de la BD.
function mapForaneoRow(order, seq, area) {
  const createdAt = order.created_at || null
  const facturadoAt = order.facturado_at || null
  const surtiendoAt = order.surtiendo_at || order.surtidor_asignado_at || null
  const surtidoAt = order.surtido_at || null
  const empacadoAt = order.empacado_at || order.packed_at || null
  const deliveredAt = order.delivered_at || null

  const groupList = order.erp_group_list ?? order.group_list ?? order.groups ?? []
  const agregados = Array.isArray(groupList) && groupList.length
    ? groupList.join(', ')
    : (order.erp_group_count > 0 ? `+${order.erp_group_count}` : '')

  const guias = Array.isArray(order.guia)
    ? order.guia.join(', ')
    : String(order.guia || '').split(/[,\s;|]+/).map((s) => s.trim()).filter(Boolean).join(', ')

  const row = naRow()
  Object.assign(row, {
    area,
    turn: seq,
    name: order.customer_name || '',
    erp_order: order.erp_order_id || '',
    agregados,
    quantity: order.quantity ?? order.quantity_total ?? '',
    asesor: order.sales_person || '',
    tipo_pedidos: clasificacionPor(order.quantity ?? order.quantity_total) === 'Mayoreo' ? 'MAY' : 'MEN',
    status_label: order.status || '',
    paqueteria: order.carrier || 'Sin paquetería',
    guia: guias,
    factura: Number(order.invoice_required) === 1 ? (order.invoice_id ? String(order.invoice_id) : 'Requiere') : 'No requiere',
    regimen: Number(order.invoice_required) === 1 ? (order.tax_regimen || '—') : '—',
    uso_cfdi: Number(order.invoice_required) === 1 ? (order.cfdi_use || '—') : '—',
    facturado_por: order.facturado_por_name || order.assigned_to_name || order.sales_person || '',
    comentarios: order.advisor_comment || '',
    llego: fmtTime(createdAt),
    empezo_surtir: fmtTime(surtiendoAt),
    se_surtio: fmtTime(surtidoAt),
    surtidor: order.surtidor_name || '',
    empacador: order.packed_by_name || '',
    se_empaco: fmtTime(empacadoAt),
    despachador: order.despachador_name || '',
    se_entrego: fmtTime(deliveredAt),
    lo_entrego: order.delivered_by_name || '',
    tiempo_surtir: timeDiff(surtiendoAt, surtidoAt),
    tiempo_empacar: timeDiff(surtidoAt, empacadoAt),
    tiempo_entregar: timeDiff(empacadoAt, deliveredAt),
    tiempo_facturar: timeDiff(createdAt, facturadoAt),
    tiempo_total: timeDiff(createdAt, deliveredAt),
    clasificacion: clasificacionPor(order.quantity ?? order.quantity_total),
    fecha: createdAt ? String(createdAt).slice(0, 10) : '',
  })
  return row
}

// Pedido foráneo que el cliente recoge en tienda: nace en remote_orders y
// termina su flujo como checkin (send-to-checkin / pickup-and-send), así que
// aparece en ambas fuentes con el mismo número de pedido.
function isClientePasa(order) {
  const c = normCarrier(order?.carrier)
  return c === 'cliente' || c === 'cliente_pasa' || c === 'cliente-pasa' ||
    String(order?.order_status || '').toUpperCase() === 'PASA_TIENDA'
}

function erpKeys(value) {
  return String(value || '').split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)
}

// Columnas que identifican la fila de tienda y no se toman del foráneo.
const MERGE_SKIP = new Set(['area', 'turn', 'name', 'erp_order', 'fecha'])

// Une cada foráneo "cliente pasa" con su(s) turno(s) de tienda: la fila de
// tienda conserva su trazabilidad (piso/cajas/almacén) y el foráneo completa lo
// que tienda no tiene (asesor, paquetería, factura, facturado por...). El
// foráneo deja de salir por separado solo si encontró al menos un turno; si el
// turno cae fuera del rango de fechas, se sigue viendo la fila del foráneo.
function mergeClientePasa(tiendaRows, foraneos) {
  const tiendaByErp = new Map()
  for (const row of tiendaRows) {
    for (const key of erpKeys(row.erp_order)) {
      if (!tiendaByErp.has(key)) tiendaByErp.set(key, [])
      tiendaByErp.get(key).push(row)
    }
  }

  const mergedIds = new Set()
  for (const { order, row: foraneoRow } of foraneos) {
    if (!isClientePasa(order)) continue
    const keys = erpKeys([order.erp_order_id, ...(order.erp_group_list || [])].join(','))
    const matches = new Set(keys.flatMap((k) => tiendaByErp.get(k) || []))
    if (!matches.size) continue

    for (const tiendaRow of matches) {
      tiendaRow.area = 'Cliente pasa'
      for (const [field, value] of Object.entries(foraneoRow)) {
        if (MERGE_SKIP.has(field)) continue
        const current = tiendaRow[field]
        if ((current === NA || current === '' || current == null) && value !== NA && value !== '' && value != null) {
          tiendaRow[field] = value
        }
      }
      // Todo el recorrido: desde que se capturó el foráneo hasta la entrega en tienda.
      const { deliveredAt, pausedMs } = tiendaRow._timing || {}
      tiendaRow.tiempo_total = totalSinPausa(order.created_at, deliveredAt, pausedMs || 0)
    }
    mergedIds.add(order.id)
  }
  return mergedIds
}

function parsePaidAt(value) {
  if (!value) return null
  const [datePart, timePart] = String(value).split(' ')
  const [day, month, year] = (datePart || '').split('/').map(Number)
  if (!day || !month || !year) return null
  const [hours, minutes] = (timePart || '').split(':').map(Number)
  return new Date(year, month - 1, day, hours || 0, minutes || 0)
}

function formatCarrier(value) {
  if (!value) return ''
  return String(value)
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

// Mismos campos que usa PedidosPaginaRepView.vue, replicados aquí por la
// misma razón (no está expuesto como composable reusable).
function mapPaginaRow(order) {
  const paidAt = order.paid_at || order.added_manually_at || null
  const paidDate = parsePaidAt(order.paid_at) || parsePaidAt(order.added_manually_at)

  const row = naRow()
  Object.assign(row, {
    area: 'Página',
    name: order.customer || '',
    pedido_web: order.id ?? '',
    erp_order: order.erp_order_id || '',
    quantity: order.quantity_total ?? '',
    tipo_pedidos: clasificacionPor(order.quantity_total) === 'Mayoreo' ? 'MAY' : 'MEN',
    status_label: order.status_final || '',
    current_status: order.current_status || '',
    paqueteria: formatCarrier(order.carrier),
    guia: Array.isArray(order.tracking_codes) ? order.tracking_codes.join(', ') : '',
    facturado_por: order.Facturador || '',
    comprobante_pago: order.comprobante_pago_path ? 'Sí' : 'Sin comprobante',
    incidencias: order.incomplete_reason || '',
    incidencias_area: '',
    incidencias_detalle: '',
    solucion_aplicada: order.solution || '',
    llego: fmtTime(paidAt),
    empezo_surtir: fmtTime(order.surtido_start),
    se_surtio: fmtTime(order.surtido_end),
    surtidor: order.surtidor || '',
    empacador: order.empacador || '',
    se_empaco: fmtTime(order.empacado_at),
    despachador: order.despachador || '',
    se_entrego: fmtTime(order.entregado_at),
    lo_entrego: order.entregador || '',
    tiempo_surtir: timeDiff(order.surtido_start, order.surtido_end),
    tiempo_empacar: timeDiff(order.despachado_at, order.empacado_at),
    tiempo_entregar: timeDiff(order.surtido_end, order.despachado_at),
    tiempo_cajas: timeDiff(order.empacado_at, order.facturado_at),
    tiempo_entrega: timeDiff(order.facturado_at, order.entregado_at),
    tiempo_total: paidDate ? timeDiff(paidDate.toISOString(), order.entregado_at || order.facturado_at) : '',
    clasificacion: clasificacionPor(order.quantity_total),
    fecha: paidDate ? ymdLocal(paidDate) : '',
  })
  return row
}

// Incidencias (surtido / piso / cajas) por número de pedido o por turno.
// Foráneos y página no tienen checkin_id, así que se buscan por erp_order_id
// (incluidos los agregados); las de tienda también por checkin_id.
// "Incidencias" lleva solo el tipo y "Detalle de incidencia" la causa y el
// comentario, en el mismo orden.
// Área elegida al registrar la incidencia (campo `department` en API-Base).
const INCIDENT_AREA_LABELS = {
  surtido: 'Surtido',
  piso: 'Piso Ventas',
  cajas: 'Cajas',
  cliente: 'Cliente',
}

async function attachIncidents(entries) {
  const erps = [...new Set(entries.flatMap(({ keys }) => keys))]
  const checkinIds = [...new Set(entries.map(({ checkinId }) => checkinId).filter(Boolean))]
  if (!erps.length && !checkinIds.length) return
  let incidents = []
  try {
    const { data } = await api.post('/surtido/incidents/lookup', {
      erp_order_ids: erps,
      checkin_ids: checkinIds,
    })
    incidents = Array.isArray(data?.data) ? data.data : []
  } catch (err) {
    console.error('[useReporteMaestro] error incidencias', err)
    return
  }

  const byErp = new Map()
  const byCheckin = new Map()
  for (const inc of incidents) {
    const erp = String(inc.erp_order_id || '').toUpperCase()
    if (!byErp.has(erp)) byErp.set(erp, [])
    byErp.get(erp).push(inc)
    if (inc.checkin_id) {
      if (!byCheckin.has(inc.checkin_id)) byCheckin.set(inc.checkin_id, [])
      byCheckin.get(inc.checkin_id).push(inc)
    }
  }

  for (const { row, keys, checkinId, base } of entries) {
    const found = new Map()
    for (const inc of [...keys.flatMap((k) => byErp.get(k) || []), ...(byCheckin.get(checkinId) || [])]) {
      found.set(inc.id, inc)
    }
    const list = [...found.values()].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    row.incidencias = [base, ...list.map((i) => i.incident_type_name)].filter(Boolean).join('; ')
    row.incidencias_area = list.map((i) => INCIDENT_AREA_LABELS[i.department] || i.department || '').join('; ')
    row.incidencias_detalle = list
      .map((i) => [i.cause, i.comment].map((t) => String(t || '').trim()).filter(Boolean).join(' — '))
      .filter(Boolean)
      .join('; ')
    row.incidencias_agentes = [...new Set(list.map((i) => i.agent_name).filter(Boolean))].join(', ')
    // Lista cruda (no enumerable: no se muestra ni se exporta) para el
    // Tablero de Almacén, que cuenta errores de surtido por tipo y agente.
    Object.defineProperty(row, '_incidents', { value: list, writable: true, configurable: true })
  }
}

function erpKeysOf(...values) {
  return values
    .flat()
    .map((e) => String(e || '').trim().toUpperCase())
    .filter(Boolean)
}

// Opciones (las usa el Tablero de Almacén):
//   - tiendaOnly: solo trae tienda (checkins); /foraneos y /admin/orders/paid no
//     filtran por sucursal, así que una segunda instancia los pediría repetidos.
//   - withAmounts: false omite la consulta de montos.
export function useReporteMaestro(site, { tiendaOnly = false, withAmounts = true } = {}) {
  const loading = ref(false)
  const dateStart = ref(ymdLocal())
  const dateEnd = ref(ymdLocal())

  const tiendaRows = ref([])
  const foraneoAndPaginaRows = ref([])

  const checkinReports = useCheckinReports(site, { withAmounts })
  const PAGE_SIZE = 10
  const currentPage = ref(1)

  const allRows = computed(() =>
    [...tiendaRows.value, ...foraneoAndPaginaRows.value]
      .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  )
    const totalPages = computed(() =>
    Math.max(1, Math.ceil(allRows.value.length / PAGE_SIZE))
  )
  const rows = computed(() => {
    const page = Math.min(Math.max(1, currentPage.value), totalPages.value)
    const start = (page - 1) * PAGE_SIZE
    return allRows.value.slice(start, start + PAGE_SIZE)
  })

  function setPage(page) {
    currentPage.value = Math.min(Math.max(1, Number(page) || 1), totalPages.value)
  }

  function nextPage() { setPage(currentPage.value + 1) }
  function prevPage() { setPage(currentPage.value - 1) }

 

  async function fetchAll({ force = false } = {}) {
    loading.value = true
    try {
      checkinReports.dateStart.value = dateStart.value
      checkinReports.dateEnd.value = dateEnd.value

      const [, foraneosData, paginaData] = await Promise.all([
        checkinReports.fetchDetail({ force: true }),
        tiendaOnly ? [] : api.get('/foraneos', {
          params: { include_returned: 1, include_pasa: 1, from: dateStart.value, to: dateEnd.value },
        }).then((r) => r.data).catch((err) => {
          console.error('[useReporteMaestro] error foraneos', err)
          return []
        }),
        tiendaOnly ? [] : api.get('/admin/orders/paid', {
          params: { date_from: dateStart.value, date_to: dateEnd.value, strict_date: 1 },
        }).then((r) => r.data?.data || []).catch((err) => {
          console.error('[useReporteMaestro] error pagina', err)
          return []
        }),
      ])

      const tiendaEntries = checkinReports.detail.value.map((r) => {
        const row = mapTiendaRow(r)
        return { row, checkinId: r.id, base: '' }
      })
      tiendaRows.value = tiendaEntries.map(({ row }) => row)

      const foraneosSorted = (Array.isArray(foraneosData) ? foraneosData : [])
        .slice()
        .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))

      const perDay = {}
      const foraneos = foraneosSorted.map((o) => {
        const dateKey = o.created_at ? String(o.created_at).slice(0, 10) : '—'
        perDay[dateKey] = (perDay[dateKey] || 0) + 1
        const area = normCarrier(o.carrier) === 'domicilio' ? 'Domicilio' : 'Foráneo'
        return { order: o, row: mapForaneoRow(o, perDay[dateKey], area) }
      })

      const mergedIds = mergeClientePasa(tiendaRows.value, foraneos)
      const foraneoEntries = foraneos
        .filter(({ order }) => !mergedIds.has(order.id))
        .map(({ order, row }) => {
          const groupList = order.erp_group_list ?? order.group_list ?? order.groups ?? []
          return { row, keys: erpKeysOf(order.erp_order_id, Array.isArray(groupList) ? groupList : []), base: '' }
        })

      const paginaEntries = (paginaData || []).map((order) => {
        const row = mapPaginaRow(order)
        return { row, keys: erpKeysOf(order.erp_order_id), base: order.incomplete_reason || '' }
      })

      // Las llaves de tienda se toman después del merge "cliente pasa".
      tiendaEntries.forEach((e) => { e.keys = erpKeys(e.row.erp_order) })
      await attachIncidents([...tiendaEntries, ...foraneoEntries, ...paginaEntries])

      const foraneoRows = foraneoEntries.map(({ row }) => row)
      const paginaRows = paginaEntries.map(({ row }) => row)

      foraneoAndPaginaRows.value = [...foraneoRows, ...paginaRows]
       currentPage.value = 1
    } catch (err) {
      console.error('[useReporteMaestro] error', err)
    } finally {
      loading.value = false
    }
  }

  function shiftDay(delta) {
    const d = new Date(dateStart.value + 'T12:00:00')
    d.setDate(d.getDate() + delta)
    const next = ymdLocal(d)
    dateStart.value = next
    dateEnd.value = next
    fetchAll({ force: true })
  }

  return {
    loading, dateStart, dateEnd, rows, allRows,
    currentPage, totalPages, setPage, nextPage, prevPage,
    fetchAll, shiftDay,
  }
}
