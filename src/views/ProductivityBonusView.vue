<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import ExcelJS from 'exceljs'
import { useAuthStore } from '@/stores/auth'
import { SESSION_KEY } from '@/router'
import { useWarehouseDashboard } from '@/composables/useWarehouseDashboard'
import { fmtDmy, bonusWeekInfo } from '@/utils/warehouseWeek'
import { fmtInt, fmtPct } from '@/utils/warehouseDashboardHelpers'
import { REPORT_HEADER_FILL, REPORT_HEADER_FONT, downloadWorkbook } from '@/utils/excelExport'

// Bono de Productividad: los errores de surtido del Tablero de Almacén (MTY y
// CDMX) vistos por surtidor, para decidir quién califica al bono por cometer
// menos errores. Solo carga los Reportes Maestros (errorsOnly). La semana del
// bono va de jueves a miércoles; también se puede medir un rango libre.

const router = useRouter()
if (!sessionStorage.getItem(SESSION_KEY)) {
  router.replace({ name: 'selector' })
}
const auth = useAuthStore()

const { week, loading, failures, loadedAt, views, fetchAll, shiftWeek, setRange } = useWarehouseDashboard({ errorsOnly: true, weekOf: bonusWeekInfo })

const SITES = [
  { key: 'errores', label: 'Monterrey' },
  { key: 'erroresMx', label: 'CDMX' },
]
const site = ref('errores')
const siteLabel = computed(() => SITES.find((s) => s.key === site.value)?.label || '')
const activeView = computed(() => views.value[site.value])
const isCustomRange = computed(() => week.value.number == null)
const periodLabel = computed(() => (isCustomRange.value ? 'Rango libre' : `SEM ${week.value.number}`))
const weekTitle = computed(() => `${periodLabel.value} (del ${fmtDmy(week.value.start)} al ${fmtDmy(week.value.end)})`)

// Desde / Hasta: se llenan con el periodo cargado y se aplican con el botón.
const rangeFrom = ref(week.value.start)
const rangeTo = ref(week.value.end)
watch(week, (w) => { rangeFrom.value = w.start; rangeTo.value = w.end })
const rangeChanged = computed(() => rangeFrom.value !== week.value.start || rangeTo.value !== week.value.end)

// Criterio del bono: se ajusta en pantalla, no se guarda.
const maxErrors = ref(0)
const minOrders = ref(1)

function eligibilityRows(viewKey) {
  const perPicker = views.value[viewKey]?.tables?.[0]?.rows ?? []
  return perPicker
    .filter((r) => !r._total && r.key !== '(SIN AGENTE)')
    .map((r) => ({
      ...r,
      qualifies: r.pedidos >= Number(minOrders.value || 0) && r.errores <= Number(maxErrors.value || 0),
    }))
    .sort((a, b) => (b.qualifies - a.qualifies) || (a.errores - b.errores) || (a.pct - b.pct) || (b.pedidos - a.pedidos))
}

const eligibility = computed(() => eligibilityRows(site.value))
const qualifiedCount = computed(() => eligibility.value.filter((r) => r.qualifies).length)

function cellText(col, row) {
  const value = row[col.key]
  if (col.format) return col.format(value)
  return value ?? ''
}

function applyRange() {
  setRange(rangeFrom.value, rangeTo.value)
}

function addHeader(ws, labels) {
  ws.addRow(labels).eachCell((c) => { c.fill = REPORT_HEADER_FILL; c.font = REPORT_HEADER_FONT })
}

async function exportExcel() {
  const wb = new ExcelJS.Workbook()
  for (const s of SITES) {
    const ws = wb.addWorksheet(`Bono ${s.label}`)
    ws.addRow([`Bono de Productividad ${s.label} · ${weekTitle.value}`]).font = { bold: true, size: 13 }
    ws.addRow([`Califica: mínimo ${minOrders.value} pedidos y máximo ${maxErrors.value} errores`])
    ws.addRow([])
    addHeader(ws, ['Surtidor', 'Pedidos', 'Piezas', 'Errores', '% error', 'Califica'])
    for (const r of eligibilityRows(s.key)) {
      ws.addRow([r.key, r.pedidos, r.piezas, r.errores, Number((r.pct * 100).toFixed(2)), r.qualifies ? 'Sí' : 'No'])
    }
    ws.addRow([])
    const detail = views.value[s.key].tables[2]
    ws.addRow([detail.title]).font = { bold: true }
    addHeader(ws, detail.columns.map((c) => c.label))
    for (const row of detail.rows) ws.addRow(detail.columns.map((c) => row[c.key] ?? ''))
    ws.columns.forEach((col, i) => { col.width = i === 0 ? 34 : 16 })
  }
  await downloadWorkbook(wb, isCustomRange.value
    ? `BonoProductividad_${week.value.start}_al_${week.value.end}.xlsx`
    : `BonoProductividad_SEM${week.value.number}_${week.value.start}.xlsx`)
}

onMounted(() => fetchAll())
</script>

<template>
  <div class="flex flex-col h-screen bg-base-200 overflow-hidden">

    <div class="flex-none bg-gradient-to-r from-slate-800 to-slate-900 px-4 py-2 flex items-center justify-between shadow-md">
      <div class="flex items-center gap-3">
        <button class="btn btn-sm bg-white text-slate-900 hover:bg-slate-50 border-0 font-bold" @click="router.push({ name: 'selector' })">← Módulos</button>
        <span class="text-white font-bold text-sm">🏆 Bono de Productividad · Errores de surtido</span>
      </div>
      <button class="btn btn-xs bg-white/10 border-white/20 text-white/70 hover:bg-white/20" @click="auth.logout().then(() => router.push('/login'))">Salir</button>
    </div>

    <div class="flex-none bg-base-100 border-b border-base-300 px-4 py-2 flex flex-wrap gap-3 items-center shadow-sm">
      <div class="flex items-center gap-1">
        <button class="btn btn-sm btn-ghost px-2" :disabled="loading" title="Semana anterior" @click="shiftWeek(-1)">◄</button>
        <div class="text-center min-w-56">
          <div class="text-sm font-bold text-amber-700 leading-tight">{{ periodLabel }}</div>
          <div class="text-[11px] text-base-content/60 leading-tight">del {{ fmtDmy(week.start) }} al {{ fmtDmy(week.end) }}</div>
        </div>
        <button class="btn btn-sm btn-ghost px-2" :disabled="loading" title="Semana siguiente" @click="shiftWeek(1)">►</button>
      </div>
      <div class="flex items-center gap-1 text-[11px] text-base-content/60">
        Desde
        <input v-model="rangeFrom" type="date" class="input input-bordered input-xs w-36" :disabled="loading" />
        hasta
        <input v-model="rangeTo" type="date" class="input input-bordered input-xs w-36" :disabled="loading" />
        <button class="btn btn-xs btn-outline" :disabled="loading || !rangeFrom || !rangeTo || !rangeChanged" @click="applyRange">Aplicar</button>
      </div>

      <div class="join">
        <button
          v-for="s in SITES"
          :key="s.key"
          class="btn btn-xs join-item"
          :class="site === s.key ? 'bg-slate-900 text-white hover:bg-slate-800' : 'btn-ghost border-base-300'"
          @click="site = s.key"
        >{{ s.label }}</button>
      </div>

      <div class="ml-auto flex items-center gap-3">
        <span v-if="loadedAt && !loading" class="text-[11px] text-base-content/50">
          Actualizado {{ loadedAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) }}
        </span>
        <button class="btn btn-xs btn-primary" :disabled="loading" @click="fetchAll()">
          <span v-if="!loading">↻ Actualizar</span>
          <span v-else>Cargando…</span>
        </button>
        <button class="btn btn-xs btn-success" :disabled="loading" @click="exportExcel">⬇ Exportar Excel</button>
      </div>
    </div>

    <main class="flex-1 overflow-auto p-4">
      <div v-if="failures.length" class="alert alert-warning text-xs mb-3 py-2">
        No se pudo cargar: {{ failures.join(', ') }}. Los indicadores de esa fuente salen en cero.
      </div>

      <div class="flex items-baseline gap-3 mb-3">
        <h1 class="text-lg font-bold text-slate-800 uppercase">Errores {{ siteLabel }}</h1>
        <span class="text-xs text-base-content/60">{{ weekTitle }}</span>
      </div>

      <div v-if="loading" class="flex justify-center py-16">
        <span class="loading loading-spinner loading-lg text-primary"></span>
      </div>

      <template v-else>
        <div v-if="activeView.cards.length" class="grid gap-3 mb-5 grid-cols-2 md:grid-cols-4">
          <div v-for="card in activeView.cards" :key="card.label" class="bg-base-100 rounded-lg shadow-sm border-t-4 border-red-600 px-3 py-3 text-center">
            <div class="text-[11px] font-bold uppercase text-slate-600 tracking-wide">{{ card.label }}</div>
            <div class="text-2xl font-extrabold text-slate-900 my-1">{{ card.value }}</div>
            <div class="text-[11px] text-base-content/60">{{ card.sub }}</div>
          </div>
        </div>

        <section class="bg-base-100 rounded-lg shadow-sm overflow-hidden mb-4">
          <div class="px-3 py-2 bg-amber-600 text-white flex flex-wrap items-center gap-4">
            <h2 class="text-xs font-bold uppercase">Quién califica al bono · {{ qualifiedCount }} de {{ eligibility.length }}</h2>
            <label class="flex items-center gap-1 text-[11px] ml-auto">
              Mínimo de pedidos
              <input v-model.number="minOrders" type="number" min="0" class="input input-xs w-16 text-slate-900" />
            </label>
            <label class="flex items-center gap-1 text-[11px]">
              Máximo de errores
              <input v-model.number="maxErrors" type="number" min="0" class="input input-xs w-16 text-slate-900" />
            </label>
          </div>
          <div v-if="!eligibility.length" class="px-3 py-6 text-center text-xs text-base-content/50">Sin surtidores en el periodo</div>
          <div v-else class="overflow-x-auto max-h-[28rem]">
            <table class="table table-xs table-pin-rows">
              <thead>
                <tr>
                  <th>Surtidor</th>
                  <th class="text-right">Pedidos</th>
                  <th class="text-right">Piezas</th>
                  <th class="text-right">Errores</th>
                  <th class="text-right">% error</th>
                  <th class="text-center">Califica</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in eligibility" :key="r.key" :class="r.qualifies ? '' : 'text-base-content/50'">
                  <td class="whitespace-nowrap">{{ r.key }}</td>
                  <td class="text-right tabular-nums">{{ fmtInt(r.pedidos) }}</td>
                  <td class="text-right tabular-nums">{{ fmtInt(r.piezas) }}</td>
                  <td class="text-right tabular-nums">{{ fmtInt(r.errores) }}</td>
                  <td class="text-right tabular-nums">{{ fmtPct(r.pct, 2) }}</td>
                  <td class="text-center">
                    <span v-if="r.qualifies" class="badge badge-sm badge-success text-white">Sí</span>
                    <span v-else class="badge badge-sm badge-ghost">No</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div class="grid gap-4 xl:grid-cols-2">
          <section v-for="tbl in activeView.tables.slice(1)" :key="tbl.title" class="bg-base-100 rounded-lg shadow-sm overflow-hidden xl:col-span-2">
            <h2 class="px-3 py-2 text-xs font-bold uppercase text-white bg-slate-800">{{ tbl.title }}</h2>
            <div v-if="!tbl.rows.length" class="px-3 py-6 text-center text-xs text-base-content/50">Sin errores en el periodo</div>
            <div v-else class="overflow-x-auto max-h-[28rem]">
              <table class="table table-xs table-pin-rows">
                <thead>
                  <tr>
                    <th v-for="col in tbl.columns" :key="col.key" :class="col.format ? 'text-right' : ''">{{ col.label }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, i) in tbl.rows" :key="i" :class="row._total ? 'font-bold bg-base-200' : ''">
                    <td
                      v-for="col in tbl.columns"
                      :key="col.key"
                      :class="[col.format ? 'text-right tabular-nums' : '', col.wrap ? 'whitespace-normal min-w-64' : 'whitespace-nowrap']"
                    >{{ cellText(col, row) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </template>
    </main>
  </div>
</template>
