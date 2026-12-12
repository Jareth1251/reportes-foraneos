<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { normalize } from '@/utils/reportTime'
import { exportToExcel } from '@/utils/excelExport'
import { api } from '@/config/axios'

const props = defineProps({
  dateStart: { type: String, default: '' },
  dateEnd: { type: String, default: '' },
})

// Reporte armado en API-Base (TelemarketingReportService): parte del QAD para
// saber TODOS los pedidos que creó cada agente del dept 005 y los cruza con
// remote_orders para el estado real (entregado / facturado / creado sin facturar).
// El territorio de cada venta es el territorio actual del cliente del pedido.
const rows = ref([])
const agentsFailed = ref([])
const customersPending = ref(0)
const loading = ref(false)
const errored = ref(false)
const errorMessage = ref('')

async function fetchReport() {
  loading.value = true
  errored.value = false
  errorMessage.value = ''
  try {
    const { data } = await api.get('/foraneos/telemarketing-report', {
      params: { from: props.dateStart, to: props.dateEnd },
    })
    rows.value = Array.isArray(data?.rows) ? data.rows : []
    agentsFailed.value = Array.isArray(data?.agents_failed) ? data.agents_failed : []
    customersPending.value = Number(data?.customers_pending) || 0
  } catch (err) {
    console.error('[telemarketing-report]', err)
    rows.value = []
    customersPending.value = 0
    errored.value = true
    // 422: rango de más de 31 días (o fechas inválidas); el back manda el motivo.
    if (err?.response?.status === 422) errorMessage.value = err.response.data?.message || ''
  } finally {
    loading.value = false
  }
}

onMounted(fetchReport)
watch(() => [props.dateStart, props.dateEnd], fetchReport)

const NO_TERRITORY = '__none__'
// Solo los territorios que aparecen en el reporte, no todo el catálogo.
const territoryOptions = computed(() => {
  const set = new Set()
  let hasNone = false
  for (const r of rows.value) {
    if (r.territorio) set.add(r.territorio)
    else hasNone = true
  }
  const opts = [...set].sort((a, b) => a.localeCompare(b, 'es')).map((t) => ({ value: t, label: t }))
  if (hasNone) opts.push({ value: NO_TERRITORY, label: 'Sin territorio' })
  return opts
})

function territoryTitle(r) {
  const own = (r.agente_territorios || []).join(', ') || 'ninguno'
  if (!r.customer_id) return `Cliente aún no consultado en QAD (se actualiza cada 30 min). Territorios del agente: ${own}`
  if (!r.territorio) return `El cliente ${r.customer_id} no tiene territorio en QAD. Territorios del agente: ${own}`
  return r.territorio_del_agente
    ? `Cliente ${r.customer_id}`
    : `El cliente ${r.customer_id} no está en los territorios del agente (${own})`
}

// ── Filtro ────────────────────────────────────────────────────────────────
const agentFilter = ref('')
const territoryFilter = ref('')

const filteredRows = computed(() => {
  const q = normalize(agentFilter.value)
  const terr = territoryFilter.value
  return rows.value.filter((r) => {
    if (terr === NO_TERRITORY && r.territorio) return false
    if (terr && terr !== NO_TERRITORY && r.territorio !== terr) return false
    if (!q) return true
    return normalize(r.agente || '').includes(q) || normalize(r.agente_code || '').includes(q)
  })
})

// Se recalcula sobre las filas visibles, así responde a los filtros de agente y territorio.
const summary = computed(() => {
  const list = filteredRows.value
  return {
    total: list.length,
    facturados: list.filter((r) => r.facturado).length,
    entregados: list.filter((r) => r.entregado).length,
    sin_facturar: list.filter((r) => !r.facturado && !r.consolidated_into).length,
    consolidados: list.filter((r) => r.consolidated_into).length,
    en_flujo_foraneo: list.filter((r) => r.in_remote_orders).length,
    // Los consolidados ya van dentro del monto de su PC; sumarlos lo duplicaría.
    subtotal: list.reduce((n, r) => (r.consolidated_into ? n : n + (Number(r.subtotal) || 0)), 0),
  }
})

const moneyFmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
function formatMoney(v) {
  return v == null || v === '' ? '—' : moneyFmt.format(Number(v) || 0)
}

function estadoClass(estado) {
  if (String(estado || '').startsWith('Consolidado')) return 'text-base-content/50 italic'
  switch (estado) {
    case 'Entregado': return 'text-green-700 font-semibold'
    case 'Facturado': return 'text-blue-700'
    case 'En proceso': return 'text-amber-600'
    case 'Devuelto': return 'text-red-600'
    case 'Creado sin facturar': return 'text-base-content/60'
    default: return ''
  }
}

// ── Exportar ──────────────────────────────────────────────────────────────
const EXPORT_FIELDS = {
  customer_name: 'Cliente',
  erp_order_id: 'Pedido',
  agente: 'Agente Telemarketing',
  territorio: 'Territorio',
  agente_territorios_txt: 'Territorios del Agente',
  estado: 'Estado',
  subtotal: 'Monto sin IVA',
  invoice_id: 'Factura',
  carrier: 'Paquetería',
  fecha: 'Fecha',
}

function exportReport() {
  const data = filteredRows.value.map((r) => ({
    ...r,
    territorio: r.territorio || '',
    agente_territorios_txt: (r.agente_territorios || []).join(', '),
    invoice_id: r.invoice_id || '',
    carrier: r.carrier || '',
    subtotal: r.subtotal ?? '',
  }))
  exportToExcel(data, EXPORT_FIELDS, `ReporteTelemarketing_${props.dateStart}_a_${props.dateEnd}.xlsx`)
}
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap gap-3 items-center">
      <div class="flex items-center gap-1">
        <input
          v-model="agentFilter"
          type="text"
          placeholder="Filtrar por Agente de Telemarketing..."
          class="input input-bordered input-sm w-64"
        />
        <button v-if="agentFilter" class="btn btn-sm btn-ghost" @click="agentFilter = ''">✕</button>
      </div>
      <select v-model="territoryFilter" class="select select-bordered select-sm w-56">
        <option value="">Todos los territorios</option>
        <option v-for="t in territoryOptions" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
      <div class="ml-auto flex gap-2">
        <button class="btn btn-sm" @click="fetchReport">↻ Actualizar</button>
        <button class="btn btn-sm btn-success" :disabled="filteredRows.length === 0" @click="exportReport">
          ⬇ Exportar Excel
        </button>
      </div>
    </div>

    <div v-if="!loading && !errored" class="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <span><b>{{ summary.total }}</b> creados</span>
      <span class="text-blue-700"><b>{{ summary.facturados }}</b> facturados</span>
      <span class="text-green-700"><b>{{ summary.entregados }}</b> entregados</span>
      <span class="text-base-content/60"><b>{{ summary.sin_facturar }}</b> sin facturar</span>
      <span v-if="summary.consolidados" class="text-base-content/50 italic"><b>{{ summary.consolidados }}</b> consolidados en PC</span>
      <span class="text-base-content/50">{{ summary.en_flujo_foraneo }} en flujo foráneo</span>
      <span><b>{{ formatMoney(summary.subtotal) }}</b> sin IVA</span>
    </div>

    <div v-if="agentsFailed.length" class="mb-3 text-xs text-amber-600">
      ⚠ No se pudo consultar QAD para: {{ agentsFailed.join(', ') }}
    </div>

    <div v-if="!loading && customersPending" class="mb-3 text-xs text-base-content/60">
      {{ customersPending }} pedido(s) aún sin territorio: el cliente de los pedidos nuevos se consulta en QAD
      cada 30 minutos.
    </div>

    <div v-if="loading" class="flex justify-center py-16">
      <span class="loading loading-spinner loading-lg text-primary"></span>
    </div>

    <div v-else-if="errored" class="text-error py-6">
      {{ errorMessage || 'No se pudo generar el reporte. Revisa la conexión con QAD e intenta de nuevo.' }}
    </div>

    <div v-else class="card bg-base-100 shadow overflow-hidden">
      <div class="overflow-x-auto">
        <table class="table table-sm w-full">
          <thead class="sticky top-0 bg-base-200 z-10 text-sm font-bold">
            <tr>
              <th>Cliente</th><th>Pedido</th><th>Agente Telemarketing</th><th>Territorio</th>
              <th>Estado</th><th class="text-right">Monto sin IVA</th><th>Factura</th><th>Paquetería</th><th>Fecha</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filteredRows.length === 0">
              <td colspan="9" class="text-center text-base-content/40">Sin registros.</td>
            </tr>
            <tr v-for="r in filteredRows" :key="r.erp_order_id" class="text-sm">
              <td>{{ r.customer_name || '—' }}</td>
              <td class="tabular-nums whitespace-nowrap">{{ r.erp_order_id || '—' }}</td>
              <td class="whitespace-nowrap">{{ r.agente || '—' }}</td>
              <td class="whitespace-nowrap" :title="territoryTitle(r)">
                <span v-if="!r.territorio" class="text-base-content/40">—</span>
                <span v-else :class="r.territorio_del_agente ? '' : 'text-amber-700'">
                  {{ r.territorio }}<span v-if="!r.territorio_del_agente" class="ml-1 text-xs">(fuera de sus territorios)</span>
                </span>
              </td>
              <td class="whitespace-nowrap" :class="estadoClass(r.estado)">{{ r.estado }}</td>
              <td
                class="tabular-nums whitespace-nowrap text-right"
                :class="r.consolidated_into ? 'line-through text-base-content/40' : ''"
                :title="r.consolidated_into ? `Ya incluido en ${r.consolidated_into}` : ''"
              >{{ formatMoney(r.subtotal) }}</td>
              <td class="tabular-nums whitespace-nowrap">{{ r.invoice_id || '—' }}</td>
              <td class="whitespace-nowrap">{{ r.carrier || '—' }}</td>
              <td class="tabular-nums whitespace-nowrap">{{ r.fecha || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
