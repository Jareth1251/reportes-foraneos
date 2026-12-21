<script setup>
import { timeSince } from '@/utils/elapsedTime'
import { businessMs } from '@/utils/businessHours'
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter }        from 'vue-router'
import { useAuthStore }     from '@/stores/auth'
import { useForaneosStore } from '@/stores/foraneos'
import { api }              from '@/config/axios'

const router = useRouter()
if (!sessionStorage.getItem('foraneos_module_chosen')) {
  router.replace({ name: 'selector' })
}
import PrintOrderView       from '@/components/PrintOrderView.vue'
import PrintLabelView from '@/components/almacen/PrintLabelView.vue'
import OrderCard            from '@/components/almacen/OrderCard.vue'
import AgentPickerModal     from '@/components/almacen/AgentPickerModal.vue'
import ConfirmModal         from '@/components/almacen/ConfirmModal.vue'
import GuiaModal            from '@/components/almacen/GuiaModal.vue'
import IncidentModal        from '@/components/almacen/IncidentModal.vue'

import { setProductPacking, summarizeBoxes,isServiceProduct  } from '@/utils/packing'

const auth  = useAuthStore()
const store = useForaneosStore()

const printLabelRef = ref(null)
const THEME_KEY = 'foraneos_theme'
const isDark    = ref(false)

function applyTheme(dark) {
  const html = document.documentElement
  html.setAttribute('data-theme', dark ? 'dark' : 'light')
  localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light')
}

function toggleTheme() {
  isDark.value = !isDark.value
  applyTheme(isDark.value)
}

async function handleLabel(order) {
  if (!printLabelRef.value?.prepare) {
    console.error('[handleLabel] PrintLabelView no expone prepare()')
    return
  }
  const iframeReady = printLabelRef.value.prepare()

  const item = await store.getDetail(order.id)
  if (!item) { showToast('error', 'No se pudo obtener el detalle para la etiqueta'); return }

  const allDetails = item.all_order_details || []
  const normId = (v) => String(v ?? '').trim().toLowerCase()

  const groupList = (item.erp_group_list || []).filter(Boolean)
  const mainId = item.erp_order_id
  const isConsolidated =
    groupList.length > 0 &&
    !groupList.some(g => normId(g) === normId(mainId))

  const orderedIds = isConsolidated
    ? [mainId]
    : [mainId, ...groupList].filter(Boolean)


  const carrierRaw  = String(item.carrier ?? order.carrier ?? '').trim()
  const esDomicilio = carrierRaw.toLowerCase() === 'domicilio'
 

  const labels = orderedIds.map(erpId => {
    const snap = allDetails.find(d => normId(d.erp_order_id) === normId(erpId))
              || allDetails.find(d => normId(d.erp_order_id) === normId(mainId))
              || allDetails[0]
              || {}

    const rawDetails = Array.isArray(snap.order_detail) ? snap.order_detail : []

    const details = rawDetails.filter(d => !isServiceProduct({
      um:          d.um,
      price:       d.price,
      modelId:     d.modelId ?? d.model_id,
      productCode: d.productCode ?? d.product_code,
    }))

    setProductPacking(details.map(d => ({
      id:            d.productId ?? d.product_id ?? d.id,
      packagePieces: d.packagePieces ?? d.package_pieces,
      modelId:       d.modelId ?? d.model_id,
      modelName:     d.modelName ?? d.model_name,
      um:            d.um,
      price:         d.price,
      productCode:   d.productCode ?? d.product_code,
    })))

    // Sin snapshot (turnos viejos) no hay detalle; si el turno es de un solo pedido se usa el total del back.
    const fallbackPieces = orderedIds.length === 1 ? (item.quantity_total_turno || order.quantity_total || 0) : 0
    const totalPiezas = details.reduce(
      (s, d) => s + (Number(d.qtyOrd ?? d.qty_ord ?? d.quantity) || 0), 0
    ) || fallbackPieces
    const piezas = totalPiezas > 0 ? totalPiezas : '—'

    const summary = summarizeBoxes(details.map(d => ({
      productId: d.productId ?? d.product_id ?? d.id,
      quantity:  Number(d.qtyOrd ?? d.qty_ord ?? d.quantity) || 0,
    })))

    const piezasPorCajaRaw = (summary.boxes || [])
      .map(b => Number(b?.pieces))
      .filter(n => Number.isFinite(n) && n > 0)

    const totalCajas = piezasPorCajaRaw.length

    const sueltas = Number(summary.piecesWithoutPacking) || 0
    const totalBolsas = sueltas > 0 ? 1 : 0
    const piezasPorBolsa = sueltas > 0 ? [sueltas] : []

   
    const destino = esDomicilio
      ? (snap.order_address || item.order_address || '—')
      : (carrierRaw || '—')
    
    return {
      pedido:       erpId,
      fecha:        fmtFechaCorta(Date.now()),  
      cliente:      item.customer_name || order.customer_name || '—',
      destino,
      carrier:      carrierRaw,
      piezas,
      piezasTotal:  totalPiezas,
      cajas:        totalCajas > 0 ? totalCajas : '—',
      cajaActual:   1,
      cajaTotal:    totalCajas,
      piezasPorCaja: piezasPorCajaRaw,
      bolsas:       totalBolsas,
      piezasBolsa:  sueltas,
      piezasPorBolsa,
    }
  })

  if (!labels.length) { showToast('error', 'El pedido no tiene datos para imprimir'); return }

  await iframeReady
  await printLabelRef.value.printPrepared({ labels })
}

// Piezas del turno sin servicios (las usa la pestaña Entregado).
function piezasSinServicio(order) {
  const t = order.quantity_total_turno
  if (typeof t === 'number' && t >= 0) return t
  const t2 = order.quantity_total
  if (typeof t2 === 'number' && t2 >= 0) return t2
  return '—'
}

function fmtFechaCorta(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  if (isNaN(d.getTime())) return '—'
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}

const STALL_HOURS = 4
const STALL_MS    = STALL_HOURS * 60 * 60 * 1000

function isStalled(order) {
  if (!onlyDomicilio.value) return false

  const st = String(order?.status || '').toLowerCase()
  if (st === 'entregado' || st === 'cancelado') return false
  const start = getStatusStartTime(order)
  if (!start) return false
  // Solo horario laboral, igual que el reloj de las tarjetas (timeSince).
  return businessMs(start, nowTick.value) >= STALL_MS
}

function stalledMs(order) {
  const start = getStatusStartTime(order)
  if (!start) return 0
  const ms = businessMs(start, nowTick.value)
  return Number.isNaN(ms) ? 0 : Math.max(0, ms)
}

const stalledCount = computed(() =>
  store.orders.filter(isStalled).length
)

const stalledOrders = computed(() =>
  store.orders
    .filter(isStalled)
    .sort((a, b) => stalledMs(b) - stalledMs(a))
)

onMounted(() => {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'dark' || saved === 'light') {
    isDark.value = saved === 'dark'
  } else {
    isDark.value = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  }
  applyTheme(isDark.value)
})

if (typeof window !== 'undefined' && window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener?.('change', (e) => {
    if (!localStorage.getItem(THEME_KEY)) {
      isDark.value = e.matches
      applyTheme(isDark.value)
    }
  })
}

// ──  módulo ──────────────────────────────────────────────────

const isViewOnly = computed(() => {
  const deptId = String(auth.user?.departmentId ?? auth.user?.department_id ?? '').trim()
  return ['001', '002'].includes(deptId)
})

const searchText    = ref('')
const activeStatus  = ref('facturado')
const activeCarrier = ref(null)
const onlyDomicilio = ref(false)
const toast         = ref(null)
const printViewRef  = ref(null)
const showStalledOnly = ref(false)

// ──  modales ──────────────────────────────────────────────────
const surtidorModal    = ref(null)
const despachadorModal = ref(null)
const empacadorModal   = ref(null)
const envioModal       = ref(null)
const guiaInput        = ref('')
const guiaModal        = ref(null)
const deliverModal     = ref(null)
const returnModal      = ref(null)
const returnReason     = ref('')
const incidentOpen     = ref(false)

const warehouseAgents = ref([])
const agentsLoading   = ref(false)

onMounted(() => { store.fetchAlmacen(); fetchDelivered() })

// Botón Actualizar: pedidos activos y entregados del rango elegido.
function refreshAll() {
  store.fetchAlmacen()
  fetchDelivered()
}

// ── Helpers de tiempo ──────────────────────────────────────────────────
function ymdTZ(dateLike) {
  try {
    const parts = new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date(dateLike))
    return `${parts.find(p => p.type === 'year')?.value}-${parts.find(p => p.type === 'month')?.value}-${parts.find(p => p.type === 'day')?.value}`
  } catch { return null }
}

const todayYMD = computed(() => ymdTZ(Date.now()))

const turnoMap = computed(() => {
  const list = store.orders
    .filter(o => o?.created_at && String(o.status).toLowerCase() !== 'cancelado')
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const counters = {}, map = {}
  for (const o of list) {
    const day = ymdTZ(o.created_at)
    if (!day) continue
    counters[day] = (counters[day] || 0) + 1
    map[o.id] = counters[day]
  }
  return map
})

function getTurno(order)      { return turnoMap.value[order?.id] ?? '—' }
function fmtHora(ts)          { if (!ts) return '—'; return new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(ts)) }
function fmtFecha(ts)         { if (!ts) return 'No disponible'; return new Date(ts).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }
function getStatusStartTime(order) {
  const st = String(order?.status || '').toLowerCase()
  switch (st) {
    case 'facturado': return order.facturado_at
    case 'surtiendo': return order.surtidor_asignado_at || order.facturado_at
    case 'surtido':   return order.surtido_at || order.surtidor_asignado_at
    case 'empacando': return order.empacado_at || order.surtido_at
    case 'enviado':   return order.packed_at   || order.empacado_at
    case 'entregado': return order.delivered_at
    default:          return order.created_at
  }
}

function isPendiente(order) {
  if (!order?.created_at) return false
  const day = ymdTZ(order.created_at)
  const st  = String(order?.status || '').toLowerCase()
  return !!day && !!todayYMD.value && day < todayYMD.value && st !== 'entregado' && st !== 'cancelado'
}

// ── Entregados por rango ───────────────────────────────────────────────
// La lista general solo trae los 300 enviados/entregados más recientes, así
// que la pestaña Entregado pide los suyos aparte por fecha de entrega.
const DELIVERED_RANGES = [
  { key: 'hoy',  label: 'Hoy' },
  { key: 'ayer', label: 'Ayer' },
  { key: '7',    label: 'Últimos 7 días' },
  { key: 'mes',  label: 'Este mes' },
]

function ymdLocal(d = new Date()) {
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const deliveredRange   = ref('hoy')   // hoy | ayer | 7 | mes | custom
const deliveredFrom    = ref(ymdLocal())
const deliveredTo      = ref(ymdLocal())
const deliveredOrders  = ref([])
const deliveredLoading = ref(false)
const deliveredError   = ref(null)
let deliveredRequestId = 0

// Recalcula las fechas del rango rápido con el día de hoy (la pantalla puede
// quedarse abierta de un día para otro).
function applyQuickRange(key) {
  const today = new Date()
  if (key === 'hoy') {
    deliveredFrom.value = deliveredTo.value = ymdLocal(today)
  } else if (key === 'ayer') {
    const y = new Date(today); y.setDate(y.getDate() - 1)
    deliveredFrom.value = deliveredTo.value = ymdLocal(y)
  } else if (key === '7') {
    const start = new Date(today); start.setDate(start.getDate() - 6)
    deliveredFrom.value = ymdLocal(start)
    deliveredTo.value   = ymdLocal(today)
  } else if (key === 'mes') {
    deliveredFrom.value = ymdLocal(new Date(today.getFullYear(), today.getMonth(), 1))
    deliveredTo.value   = ymdLocal(today)
  }
}

function setDeliveredRange(key) {
  deliveredRange.value = key
  fetchDelivered()
}

function onDeliveredDateChange() {
  deliveredRange.value = 'custom'
  fetchDelivered()
}

async function fetchDelivered() {
  if (deliveredRange.value !== 'custom') applyQuickRange(deliveredRange.value)
  if (!deliveredFrom.value || !deliveredTo.value) return
  if (deliveredFrom.value > deliveredTo.value) {
    [deliveredFrom.value, deliveredTo.value] = [deliveredTo.value, deliveredFrom.value]
  }

  const requestId = ++deliveredRequestId
  deliveredLoading.value = true
  deliveredError.value   = null
  try {
    const { data } = await api.get('/almacen2/orders/delivered', {
      params: { from: deliveredFrom.value, to: deliveredTo.value },
    })
    if (requestId === deliveredRequestId) deliveredOrders.value = Array.isArray(data) ? data : []
  } catch (e) {
    if (requestId === deliveredRequestId) deliveredError.value = e.response?.data?.message ?? 'Error al cargar entregados'
  } finally {
    if (requestId === deliveredRequestId) deliveredLoading.value = false
  }
}

function fmtDia(ymd) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
}

const deliveredRangeLabel = computed(() => {
  const preset = DELIVERED_RANGES.find(r => r.key === deliveredRange.value)
  if (preset) return preset.label
  if (deliveredFrom.value === deliveredTo.value) return fmtDia(deliveredFrom.value)
  return `${fmtDia(deliveredFrom.value)} – ${fmtDia(deliveredTo.value)}`
})

function hasDespachador(o) {
  return !!(o?.despachador_id ||
    (o?.despachador_name && String(o.despachador_name).trim() !== '') ||
    (o?.dispatcher_name  && String(o.dispatcher_name).trim()  !== ''))
}

function norm(s) { return (s ?? '').toString().trim().toLowerCase() }
function isCarrierDomicilio(o) { return norm(o?.carrier) === 'domicilio' }

function parseGuias(raw) {
  if (!raw) return []
  return raw.split(/[\n,]+/).map(s => s.trim().toUpperCase()).filter(Boolean)
}

function guiaLabel(order) {
  const list = parseGuias(order.guia)
  if (!list.length) return 'Guía'
  if (list.length === 1) return list[0]
  return `${list.length} guías`
}

// ── Filtros ────────────────────────────────────────────────────────────
// Domicilio/foráneos + buscador (aplica igual a activos y a entregados).
function matchesViewFilters(o) {
  if (onlyDomicilio.value ? !isCarrierDomicilio(o) : isCarrierDomicilio(o)) return false
  const q = searchText.value.trim().toLowerCase()
  if (!q) return true
  return (o.customer_name ?? '').toLowerCase().includes(q) ||
    (o.erp_order_id  ?? '').toLowerCase().includes(q) ||
    (o.carrier       ?? '').toLowerCase().includes(q)
}

function matchesActiveCarrier(o) {
  return !activeCarrier.value || norm(o.carrier) === norm(activeCarrier.value)
}

const filteredBase = computed(() => store.orders.filter(matchesViewFilters))
const filtered     = computed(() => filteredBase.value.filter(matchesActiveCarrier))

const filteredDelivered = computed(() =>
  deliveredOrders.value.filter(o => matchesViewFilters(o) && matchesActiveCarrier(o))
)

// Base para los botones de paquetería: solo pedidos en buckets activos (sin entregados ni
// históricos), así la suma por paquetería cuadra con la suma de las tabs — igual que POS.
const ACTIVE_STATUSES = new Set(['facturado', 'surtiendo', 'surtido', 'empacando', 'enviado'])
const carrierCountBase = computed(() => filteredBase.value.filter(o => ACTIVE_STATUSES.has(norm(o.status))))

const uniqueCarriers = computed(() => {
  const seen = new Set()
  for (const o of carrierCountBase.value) {
    const c = (o.carrier || '').trim()
    if (c) seen.add(c)
  }
  return [...seen].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
})

function getCarrierCount(carrier) {
  if (!carrier) return carrierCountBase.value.length
  return carrierCountBase.value.filter(o => norm(o.carrier) === norm(carrier)).length
}

// ── estados ─────────────────────────────────────────────────────
const STATUS_TABS = computed(() => [
  { bucket: 'facturado',           label: 'Asignar Surtidor',   color: '#00897B', icon: '🧑‍🏭', textColor: '#fff' },
  { bucket: 'surtiendo',           label: 'Surtiendo',           color: '#FFD700', icon: '🛠️',  textColor: '#000' },
  { bucket: 'surtido-despachador', label: 'Asignar Despachador', color: '#8E24AA', icon: '🚚',  textColor: '#fff' },
  ...(!onlyDomicilio.value ? [{ bucket: 'surtido', label: 'Asignar Empacador', color: '#9C27B0', icon: '🧑‍🔧', textColor: '#fff' }] : []),
  { bucket: 'empacando',           label: 'Empacado',            color: '#0288D1', icon: '📦',  textColor: '#fff' },
  { bucket: 'enviado',             label: 'Entregando',          color: '#F57C00', icon: '🚚',  textColor: '#fff' },
  { bucket: 'entregado',           label: 'Entregado',           color: '#616161', icon: '✅',  textColor: '#fff' },
])

function getOrdersForBucket(bucket) {
  if (bucket === 'surtido-despachador') return filtered.value.filter(o => norm(o.status) === 'surtido' && !hasDespachador(o))
  if (bucket === 'surtido')             return filtered.value.filter(o => norm(o.status) === 'surtido' && hasDespachador(o))
  if (bucket === 'entregado')           return filteredDelivered.value
  if (bucket === 'empacando' && onlyDomicilio.value)
    return filtered.value.filter(o =>
      norm(o.status) === 'empacando' ||
      (norm(o.status) === 'surtido' && hasDespachador(o) && isCarrierDomicilio(o))
    )
  return filtered.value.filter(o => norm(o.status) === bucket)
}

const activeTab      = computed(() => STATUS_TABS.value.find(t => t.bucket === activeStatus.value))
const visibleOrders = computed(() => {
  if (!activeStatus.value) return []
  let list = [...getOrdersForBucket(activeStatus.value)]
  // Entregados: el más reciente primero.
  if (activeStatus.value === 'entregado') {
    return list.sort((a, b) => new Date(b.delivered_at) - new Date(a.delivered_at))
  }
  if (showStalledOnly.value) list = list.filter(isStalled)
  return list.sort((a, b) => {
    const pa = isPendiente(a) ? 0 : 1, pb = isPendiente(b) ? 0 : 1
    if (pa !== pb) return pa - pb
    const sa = isStalled(a) ? 0 : 1, sb = isStalled(b) ? 0 : 1
    if (sa !== sb) return sa - sb
    return new Date(a.created_at) - new Date(b.created_at)
  })
})

const nowTick = ref(Date.now())
let tickId
onMounted(() => {
  tickId = setInterval(() => (nowTick.value = Date.now()), 60_000)
})
onUnmounted(() => clearInterval(tickId))

// ── Agentes ────────────────────────────────────────────────────────────
async function loadAgents() {
  agentsLoading.value = true
  warehouseAgents.value = await store.fetchWarehouseAgents(auth.user?.site ?? '')
  agentsLoading.value = false
}

// ── Toast ──────────────────────────────────────────────────────────────
function showToast(type, message) {
  toast.value = { type, message }
  setTimeout(() => (toast.value = null), 3500)
}

// ── Acciones ───────────────────────────────────────────────────────────
async function confirmSurtidor({ id, name }) {
  const { order } = surtidorModal.value
  const res = await store.almacenAssignSurtidor(order.id, id, name)
  surtidorModal.value = null
  if (res.ok) { showToast('success', 'Surtidor asignado'); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

async function confirmMarkSurtido(order) {
  const res = await store.almacenUpdateStatus(order.id, 'surtido')
  if (res.ok) { showToast('success', 'Marcado como SURTIDO'); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

async function confirmDespachador({ id, name }) {
  const { order } = despachadorModal.value
  const res = await store.almacenAssignDespachador(order.id, id, name)
  despachadorModal.value = null
  // Domicilio no pasa por Empacador: igual que POS, al asignar despachador queda
  // empacado para que Última Milla lo vea en pendientes de asignar.
  if (res.ok && isCarrierDomicilio(order)) {
    const packRes = await store.almacenPack(order.id, String(id), name)
    if (packRes.ok) { showToast('success', 'Despachador asignado y pedido empacado'); await store.fetchAlmacen() }
    else { showToast('error', packRes.message); await store.fetchAlmacen() }
    return
  }
  if (res.ok) { showToast('success', 'Despachador asignado'); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

async function confirmEmpacador({ id, name }) {
  const { order } = empacadorModal.value
  const res = await store.almacenPack(order.id, id, name)
  empacadorModal.value = null
  if (res.ok) { showToast('success', 'Pedido empacado'); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

async function confirmEnvio() {
  const { order } = envioModal.value
  const res = await store.almacenMarkAsSent(order.id, guiaInput.value.trim(), order.carrier)
  envioModal.value = null
  guiaInput.value  = ''
  if (res.ok) { showToast('success', 'Pedido enviado'); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

// Al entregar se puede elegir un chofer o la paquetería del pedido (como en POS).
const CARRIER_PREFIX = 'carrier:'
const deliverOptions = computed(() => {
  const carrier = (deliverModal.value?.order?.carrier || '').trim()
  const carrierOption = carrier ? [{ id: `${CARRIER_PREFIX}${carrier}`, name: `Paquetería: ${carrier}` }] : []
  return [...carrierOption, ...warehouseAgents.value]
})

async function confirmDeliver({ id, name }) {
  const { order } = deliverModal.value
  const isCarrier = String(id).startsWith(CARRIER_PREFIX)
  const payload = isCarrier
    ? { isCarrier: true,  carrier: String(id).slice(CARRIER_PREFIX.length), agentId: null, agentName: name, deliveredVia: 'carrier' }
    : { isCarrier: false, carrier: null, agentId: id, agentName: name, deliveredVia: 'driver' }
  const res = await store.deliver(order.id, payload)
  deliverModal.value = null
  if (res.ok) { showToast('success', 'Pedido entregado'); await Promise.all([store.fetchAlmacen(), fetchDelivered()]) }
  else showToast('error', res.message)
}

async function confirmReturn() {
  const { order } = returnModal.value
  const res = await store.returnToAdvisor(order.id, returnReason.value || 'Sin motivo')
  returnModal.value = null
  if (res.ok) { showToast('success', 'Turno regresado al asesor'); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

async function confirmGuia(raw) {
  const { order } = guiaModal.value
  const guias = parseGuias(raw)
  const res = await store.updateGuia(order.id, raw)
  guiaModal.value = null
  if (res.ok) { showToast('success', guias.length === 1 ? 'Guía guardada' : `${guias.length} guías guardadas`); await store.fetchAlmacen() }
  else showToast('error', res.message)
}

function openSurtidor(order)    { surtidorModal.value    = { order }; loadAgents() }
function openDespachador(order) { despachadorModal.value = { order }; loadAgents() }
function openEmpacador(order)   { empacadorModal.value   = { order }; loadAgents() }
function openEnviar(order)      { envioModal.value = { order }; guiaInput.value = '' }
function openDeliver(order)     { deliverModal.value = { order }; loadAgents() }
function openReturn(order)      { returnModal.value = { order }; returnReason.value = '' }
function openIncident()         { incidentOpen.value = true; loadAgents() }


function buildPrintOrders(item, turn) {
  const allDetails = item.all_order_details || []
  const orderedIds = [item.erp_order_id, ...(item.erp_group_list || [])]
  return orderedIds.map(erpId => {
    const snap = allDetails.find(d => d.erp_order_id === erpId) || {}
    return {
      numeroPedido: erpId,
      remision:     item.remision || '',
      cliente:      item.customer_name,
      vendedor:     item.sales_person || snap.order_salesperson || '',
      comentarios:  item.advisor_comment || snap.order_remarks || '',
      direccion:    snap.order_address || '',
      fecha:        fmtFecha(item.created_at),
      status:       item.status,
      subtotal:     snap.snapshot_subtotal || '',
      iva:          snap.snapshot_iva      || '',
      total:        snap.snapshot_total    || '',
      invoice:      item.invoice_id        || '',
      turn,
      articulos:    Array.isArray(snap.order_detail) ? snap.order_detail : [],
    }
  })
}

async function handlePrint(order) {
  const item = await store.getDetail(order.id)
  if (!item) { showToast('error', 'No se pudo obtener el detalle para imprimir'); return }
  await printViewRef.value.print({ orders: buildPrintOrders(item, getTurno(order)) })
}
</script>

<template>
  <div class="min-h-screen bg-base-200" style="font-family:sans-serif;">

    <div class="navbar bg-base-100 shadow-sm px-3 sticky top-0 z-30 gap-2 flex-wrap">

      <div class="flex items-center gap-2 flex-shrink-0">
        <button @click="router.push({ name: 'selector' })"
                class="btn btn-sm gap-1"
                style="background-color:#1565C0;color:#fff;border:none;font-weight:700;">
          Módulos
        </button>

        <span class="px-3 py-1 rounded-lg font-bold text-lg leading-tight"
              style="color:#E65100;background:#FFE0B2;">
          {{ onlyDomicilio ? 'Pedidos Domicilio' : 'Pedidos Foráneos' }}
        </span>
      </div>

      <div class="flex-1 flex justify-center min-w-[180px] order-3 lg:order-2 w-full lg:w-auto">
        <input
          v-model="searchText"
          type="search"
          placeholder="Buscar cliente, pedido o paquetería..."
          class="input input-bordered input-sm w-full max-w-md"
        />
      </div>

      <div class="flex items-center gap-2 flex-shrink-0 order-2 lg:order-3 ml-auto lg:ml-0">

        <div class="flex items-center gap-1.5 flex-wrap">

          <button
            :disabled="store.loading || deliveredLoading"
            @click="refreshAll()"
            class="btn btn-sm gap-1"
            style="background-color:#FFA000;color:#fff;border:none;"
            title="Actualizar datos"
          >
            <span v-if="store.loading || deliveredLoading" class="loading loading-spinner loading-xs"></span>
            <span v-else>🔄</span>
            <span class="hidden md:inline">Actualizar</span>
          </button>

          <span v-if="store.lastFetch" class="text-xs text-base-content/50 hidden xl:inline whitespace-nowrap">
            {{ fmtHora(store.lastFetch) }}
          </span>

          <button
            @click="onlyDomicilio = !onlyDomicilio; activeStatus = 'facturado'; activeCarrier = null"
            class="btn btn-sm gap-1"
            :style="{ backgroundColor: onlyDomicilio ? '#9C27B0' : '#000', color: '#fff', border: 'none' }"
          >
            {{ onlyDomicilio ? 'Ver Foráneos' : 'Ver Domicilio' }}
          </button>

          <button
            v-if="!isViewOnly"
            @click="openIncident"
            class="btn btn-sm gap-1"
            style="background-color:#EF6C00;color:#fff;border:none;"
          >
            ⚠️ <span class="hidden md:inline">Registrar incidencia</span>
          </button>

          <button
            @click="toggleTheme"
            class="btn btn-sm btn-ghost"
            :title="isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
            aria-label="Cambiar tema"
          >
            <span v-if="isDark" style="font-size:1.1rem;">☀️</span>
            <span v-else style="font-size:1.1rem;">🌙</span>
          </button>
        </div>

        <div class="dropdown dropdown-end">
          <div tabindex="0" role="button" class="avatar placeholder cursor-pointer">
            <div class="bg-primary text-primary-content rounded-full w-9">
              <span class="text-xs font-bold">{{ (auth.user?.name ?? '?')[0]?.toUpperCase() }}</span>
            </div>
          </div>
          <ul tabindex="0" class="menu menu-sm dropdown-content bg-base-100 rounded-box z-50 mt-3 w-44 p-2 shadow border border-base-300">
            <li class="menu-title text-xs px-2">{{ auth.user?.name }}</li>
            <li><a @click="auth.logout()" class="text-error">Cerrar sesión</a></li>
          </ul>
        </div>
      </div>
    </div>

    <div class="p-4">

      <div
        v-if="stalledCount > 0"
        role="alert"
        class="alert mb-4 text-sm"
        style="background:#FFF3E0;border:1px solid #FFB74D;color:#E65100;"
      >
        <span>⚠️ <strong>{{ stalledCount }}</strong> pedido(s) llevan más de {{ STALL_HOURS }} h sin avanzar.</span>
        <button
          v-if="onlyDomicilio"
          class="btn btn-ghost btn-xs ml-auto"
          @click="showStalledOnly = !showStalledOnly"
        >
          {{ showStalledOnly ? 'Ver todos' : 'Ver solo estancados' }}
        </button>
      </div>

      <div v-if="store.error" role="alert" class="alert alert-error mb-4 text-sm">
        <span>{{ store.error }}</span>
        <button class="btn btn-ghost btn-xs ml-auto" @click="store.clearError()">✕</button>
      </div>

      <!-- Filtro de paqueterías -->
      <div v-if="uniqueCarriers.length" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <button @click="activeCarrier = null"
                style="padding:6px 10px;border-radius:4px;border:none;cursor:pointer;font-size:0.85rem;color:#fff;"
                :style="{ backgroundColor: activeCarrier === null ? '#455A64' : '#000' }">
          Todas las paqueterías ({{ getCarrierCount(null) }})
        </button>
        <button v-for="carrier in uniqueCarriers" :key="carrier"
                @click="activeCarrier = activeCarrier === carrier ? null : carrier"
                style="padding:6px 10px;border-radius:4px;border:none;cursor:pointer;font-size:0.85rem;color:#fff;"
                :style="{ backgroundColor: activeCarrier === carrier ? '#1E88E5' : '#000' }">
          {{ carrier }} ({{ getCarrierCount(carrier) }})
        </button>
      </div>

      <div style="display:flex;justify-content:space-around;margin-bottom:20px;gap:10px;flex-wrap:wrap;">
        <button v-for="tab in STATUS_TABS" :key="tab.bucket"
                @click="activeStatus = activeStatus === tab.bucket ? null : tab.bucket"
                style="flex:1;min-width:100px;padding:10px;font-weight:bold;border:none;border-radius:6px;cursor:pointer;transition:opacity 0.2s;"
                :style="{
                  backgroundColor: tab.color,
                  color: tab.textColor,
                  opacity: activeStatus === null || activeStatus === tab.bucket ? 1 : 0.5,
                }">
          {{ tab.icon }} {{ tab.label }} ({{ getOrdersForBucket(tab.bucket).length }})
        </button>
      </div>

      <div v-if="store.loading && store.orders.length === 0"
           style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;">
        <div v-for="n in 4" :key="n" class="animate-pulse"
             style="background:#f0f0f0;border-radius:8px;height:250px;"></div>
      </div>

      <div v-else-if="activeStatus && activeStatus !== 'entregado'"
           style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;">
        <OrderCard
            v-for="order in visibleOrders"
            :key="order.id"
            :order="order"
            :bucket="activeStatus"
            :badge-color="activeTab?.color ?? '#00897B'"
            :badge-text-color="activeTab?.textColor ?? '#fff'"
            :pendiente="isPendiente(order)"
            :turno="getTurno(order)"
            :elapsed="timeSince(getStatusStartTime(order))"
            :stalled="isStalled(order)"
            :stalled-hours="STALL_HOURS"
            :action-loading="store.actionLoading === order.id"
            :guia-label="guiaLabel(order)"
            :read-only="isViewOnly"
            :es-domicilio="onlyDomicilio"
            @assign-surtidor="openSurtidor"
            @mark-surtido="confirmMarkSurtido"
            @assign-despachador="openDespachador"
            @assign-empacador="openEmpacador"
            @enviar="openEnviar"
            @deliver="openDeliver"
            @open-guia="order => guiaModal = { order }"
            @return="openReturn"
            @print="handlePrint"
            @label="handleLabel"
          />
        <div v-if="visibleOrders.length === 0 && !store.loading"
             style="grid-column:1/-1;text-align:center;color:#aaa;padding:40px 0;font-style:italic;">
          Sin pedidos en este estatus
        </div>
      </div>

      <div v-else-if="activeStatus === 'entregado'">
        <div class="flex flex-wrap items-end gap-3 mb-3">
          <h4 style="font-weight:bold;font-size:1rem;margin:0;">Entregados — {{ deliveredRangeLabel }}</h4>
          <div class="flex gap-1">
            <button v-for="r in DELIVERED_RANGES" :key="r.key"
                    class="btn btn-xs"
                    :class="deliveredRange === r.key ? 'btn-neutral' : ''"
                    @click="setDeliveredRange(r.key)">
              {{ r.label }}
            </button>
          </div>
          <div class="flex gap-2 items-end">
            <div class="flex flex-col gap-0.5">
              <label class="text-[10px] text-base-content/50 leading-none">Desde</label>
              <input type="date" v-model="deliveredFrom" :max="deliveredTo"
                     class="input input-bordered input-xs w-36" @change="onDeliveredDateChange" />
            </div>
            <div class="flex flex-col gap-0.5">
              <label class="text-[10px] text-base-content/50 leading-none">Hasta</label>
              <input type="date" v-model="deliveredTo" :min="deliveredFrom"
                     class="input input-bordered input-xs w-36" @change="onDeliveredDateChange" />
            </div>
          </div>
          <span v-if="deliveredLoading" class="loading loading-spinner loading-xs"></span>
        </div>
        <div v-if="deliveredError" role="alert" class="alert alert-error mb-3 text-sm">
          <span>{{ deliveredError }}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:15px;">
          <div v-for="order in visibleOrders" :key="order.id"
               style="border-left:6px solid #4CAF50;border-radius:10px;padding:1rem;background-color:#E8F5E9;font-size:0.9rem;box-shadow:0 2px 6px rgba(0,0,0,0.1);min-height:210px;">
            <p style="margin:0;"><strong>Cliente:</strong> {{ order.customer_name }}</p>
            <p style="margin:4px 0;"><strong>Pedido:</strong> {{ order.erp_order_id }}</p>
            <p style="margin:4px 0;">📦 <b>Piezas:</b> {{ piezasSinServicio(order) }}</p>
            <p style="margin:4px 0;"><strong>Vendedor:</strong> {{ order.sales_person || 'No disponible' }}</p>
            <p style="margin:4px 0;"><strong>Paquetería:</strong> {{ order.carrier || '—' }}</p>
            <p style="margin:4px 0;"><strong>Factura:</strong> {{ order.invoice_id || '—' }}</p>
            <div v-if="order.advisor_comment?.trim()" class="comment-box">
              <strong>Comentario:</strong><div class="comment-text">{{ order.advisor_comment }}</div>
            </div>
            <p style="margin:4px 0;">📦 <strong>Empacado por:</strong> {{ order.packed_by_name || 'No disponible' }}</p>
            <p style="margin:4px 0;">✔️ <strong>Entregado por:</strong> {{ order.ultima_milla?.driver_name || 'No disponible' }}</p>
            <p style="margin:4px 0;">✔️ <strong>Recibido por:</strong> {{ order.delivered_by_name || 'No disponible' }}</p>
            <p style="margin:4px 0;">🕒 <strong>Entregado el:</strong> {{ fmtFecha(order.delivered_at) }}</p>
          </div>
          <p v-if="visibleOrders.length === 0 && !deliveredLoading" style="color:#888;font-style:italic;">Sin entregados en este rango.</p>
        </div>
      </div>

      <div v-else-if="!store.loading" style="text-align:center;color:#aaa;padding:60px 0;">
        Selecciona un estatus para ver los pedidos
      </div>

    </div>

    
    <div class="toast toast-end z-50" v-if="toast">
      <div class="alert text-sm" :class="toast.type === 'error' ? 'alert-error' : 'alert-success'">
        <span>{{ toast.message }}</span>
      </div>
    </div>

    <AgentPickerModal
      :open="!!surtidorModal" :order="surtidorModal?.order"
      title="Asignar Surtidor" icon="👷"
      gradient="linear-gradient(135deg,#00897B,#004D40)"
      highlight-bg="#E8F5E9" highlight-color="#00796B"
      confirm-label="Confirmar Surtidor"
      :agents="warehouseAgents" :agents-loading="agentsLoading"
      :action-loading="!!store.actionLoading"
      @close="surtidorModal = null"
      @confirm="confirmSurtidor"
    />

    <AgentPickerModal
      :open="!!despachadorModal" :order="despachadorModal?.order"
      title="Asignar Despachador" icon="🚚"
      gradient="linear-gradient(135deg,#8E24AA,#4A148C)"
      highlight-bg="#F3E5F5" highlight-color="#8E24AA"
      confirm-label="Confirmar Despachador"
      :agents="warehouseAgents" :agents-loading="agentsLoading"
      :action-loading="!!store.actionLoading"
      @close="despachadorModal = null"
      @confirm="confirmDespachador"
    />

    <AgentPickerModal
      :open="!!empacadorModal" :order="empacadorModal?.order"
      title="Registrar Empaque" icon="📦"
      gradient="linear-gradient(135deg,#E65100,#BF360C)"
      highlight-bg="#FFF3E0" highlight-color="#E65100"
      confirm-label="Empacar"
      :agents="warehouseAgents" :agents-loading="agentsLoading"
      :action-loading="!!store.actionLoading"
      @close="empacadorModal = null"
      @confirm="confirmEmpacador"
    />

    <!-- Modal: Enviar -->
    <ConfirmModal
      :open="!!envioModal" :order="envioModal?.order"
      title="¿Marcar como enviado?" subtitle="El pedido pasará a estatus Entregando"
      icon="🚚" confirm-icon="✓" confirm-label="Sí, enviar"
      gradient="linear-gradient(135deg,#0288D1,#01579B)"
      info-bg="#E3F2FD" info-border="#90CAF9" info-accent="#0288D1"
      :loading="!!store.actionLoading"
      @close="envioModal = null"
      @confirm="confirmEnvio"
    >
      <label style="display:block;">
        <span style="font-size:0.8rem;color:#555;font-weight:600;display:block;margin-bottom:4px;">
          Número de guía <span style="font-weight:400;color:#aaa;">(opcional)</span>
        </span>
        <input v-model="guiaInput" type="text" placeholder="Ej: 123456789012"
               class="input input-bordered input-sm w-full" style="text-transform:uppercase;"
               @input="guiaInput = guiaInput.toUpperCase()" />
      </label>
    </ConfirmModal>

    <!-- Modal: Entregado (chofer o paquetería) -->
    <AgentPickerModal
      :open="!!deliverModal" :order="deliverModal?.order"
      title="Seleccionar chofer o paquetería" icon="✅"
      gradient="linear-gradient(135deg,#388E3C,#1B5E20)"
      highlight-bg="#E8F5E9" highlight-color="#388E3C"
      confirm-label="Confirmar entrega"
      :agents="deliverOptions" :agents-loading="agentsLoading"
      :action-loading="!!store.actionLoading"
      @close="deliverModal = null"
      @confirm="confirmDeliver"
    />

    <!-- Modal: Regresar al asesor -->
    <ConfirmModal
      :open="!!returnModal" :order="returnModal?.order"
      title="Regresar al asesor" subtitle="El turno volverá a manos del asesor"
      icon="↩️" confirm-icon="↩️" confirm-label="Regresar"
      gradient="linear-gradient(135deg,#F57C00,#E65100)"
      info-bg="#FFF8F0" info-border="#FFCC80" info-accent="#F57C00"
      :show-carrier="false"
      :loading="store.actionLoading !== null"
      @close="returnModal = null"
      @confirm="confirmReturn"
    >
      <label style="display:block;">
        <span style="font-size:0.8rem;color:#555;font-weight:600;display:block;margin-bottom:4px;">Motivo (opcional)</span>
        <input v-model="returnReason" type="text" placeholder="Ej: Comprobante no coincide"
               class="input input-bordered input-sm w-full" />
      </label>
    </ConfirmModal>

    <GuiaModal
      :open="!!guiaModal" :order="guiaModal?.order"
      :action-loading="!!store.actionLoading"
      @close="guiaModal = null"
      @confirm="confirmGuia"
    />

    <IncidentModal
      :open="incidentOpen"
      :orders="store.orders"
      :user="auth.user"
      @close="incidentOpen = false"
      @saved="showToast('success', 'Incidencia registrada')"
      @error="msg => showToast('error', msg)"
    />

    <PrintOrderView ref="printViewRef" />
    <PrintLabelView ref="printLabelRef" />

  </div>
</template>

<style scoped>
.comment-box  { margin-top: 8px; background: #fff; border: 1px dashed #90caf9; border-radius: 8px; padding: 8px 10px; line-height: 1.3; font-size: 0.85rem; }
.comment-text { white-space: pre-wrap; margin-top: 4px; max-height: 80px; overflow-y: auto; word-break: break-word; }
</style>