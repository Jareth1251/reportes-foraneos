<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { fmtDate, fmtMoney, groupHistoryByMonth, histAmount, shortName, sumGroups, toInt } from '@/utils/inventoryLookupHelpers'

const props = defineProps({
  site: { type: String, required: true },
  histFrom: { type: String, required: true },
  histTo: { type: String, required: true },
  histRows: { type: Array, default: () => [] },
  histLoading: { type: Boolean, default: false },
  histError: { type: String, default: '' },
})

const emit = defineEmits(['update:site', 'update:hist-from', 'update:hist-to', 'refresh', 'export'])

const groups = computed(() => groupHistoryByMonth(props.histRows))
const totals = computed(() => sumGroups(groups.value))

// Solo el mes más reciente abierto al cargar.
const expanded = ref(new Set())
watch(groups, (gs) => { expanded.value = new Set(gs.length ? [gs[0].key] : []) }, { immediate: true })

const allExpanded = computed(() => groups.value.length > 0 && groups.value.every((g) => expanded.value.has(g.key)))

function toggleMonth(key) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}

function toggleAll() {
  expanded.value = allExpanded.value ? new Set() : new Set(groups.value.map((g) => g.key))
}

async function goToMonth(key) {
  if (!expanded.value.has(key)) toggleMonth(key)
  await nextTick()
  document.getElementById(`hist-month-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const daysLabel = (days) => (days.length ? `Día${days.length > 1 ? 's' : ''} ${days.join(', ')}` : '')
const netClass = (n) => (n < 0 ? 'text-error' : n > 0 ? 'text-success' : 'text-base-content/50')
const netLabel = (n) => (n < 0 ? 'Faltante' : n > 0 ? 'Sobrante' : 'Sin diferencia')
const diffBadge = (d) => (d < 0 ? 'badge-error badge-outline' : d > 0 ? 'badge-success badge-outline' : 'badge-ghost')
const movementLabel = (d) => (d < 0 ? 'Salida' : d > 0 ? 'Entrada' : 'Sin diferencia')
</script>

<template>
  <div class="flex-1 flex flex-col overflow-hidden">
    <div class="flex items-end gap-3 px-4 py-2.5 bg-base-200 border-b border-base-300 flex-shrink-0">
      <div>
        <label class="block text-xs font-black text-base-content/60 mb-1.5">Sucursal</label>
        <select
          class="select select-sm w-40"
          :value="props.site"
          @change="emit('update:site', $event.target.value)"
        >
          <option value="3000">MTY (3000)</option>
          <option value="3100">CDMX (3100)</option>
        </select>
      </div>
      <div>
        <label class="block text-xs font-black text-base-content/60 mb-1.5">Desde</label>
        <input
          type="date"
          class="input input-sm"
          :value="props.histFrom"
          :max="props.histTo"
          @change="emit('update:hist-from', $event.target.value)"
        />
      </div>
      <div>
        <label class="block text-xs font-black text-base-content/60 mb-1.5">Hasta</label>
        <input
          type="date"
          class="input input-sm"
          :value="props.histTo"
          :min="props.histFrom"
          @change="emit('update:hist-to', $event.target.value)"
        />
      </div>
      <button class="btn btn-sm btn-primary" :disabled="props.histLoading" @click="emit('refresh')">
        {{ props.histLoading ? 'CARGANDO…' : 'ACTUALIZAR' }}
      </button>
      <button class="btn btn-sm btn-success" :disabled="!props.histRows.length" @click="emit('export')">
        ↓ Excel
      </button>
      <span class="text-xs text-base-content/50">{{ props.histRows.length }} registros</span>
      <div v-if="props.histRows.length" class="ml-auto flex items-center gap-2 text-sm">
        <span class="badge badge-success badge-outline font-bold">Entradas {{ fmtMoney(totals.rct) }}</span>
        <span class="badge badge-error badge-outline font-bold">Salidas {{ fmtMoney(totals.iss) }}</span>
        <span
          class="badge font-bold"
          :class="totals.net < 0 ? 'badge-error' : totals.net > 0 ? 'badge-success' : 'badge-ghost'"
          :title="`${netLabel(totals.net)} acumulado de los ajustes enviados a QAD en el periodo`"
        >
          Neto {{ fmtMoney(Math.abs(totals.net)) }}
        </span>
        <span v-if="totals.missingCost" class="text-xs text-base-content/50">{{ totals.missingCost }} sin costo</span>
        <span v-if="groups.length > 1" class="text-xs text-base-content/50" title="Acumulado de ajustes enviados a QAD en todo el periodo">(global)</span>
      </div>
    </div>

    <div v-if="props.histError" class="px-4 py-2 bg-red-500/10 border-b border-red-500/25 text-red-800 font-bold text-sm">
      {{ props.histError }}
    </div>

    <div v-if="groups.length > 1" class="flex gap-2 px-4 py-2 overflow-x-auto border-b border-base-300 flex-shrink-0">
      <button
        v-for="g in groups"
        :key="g.key"
        type="button"
        class="flex-shrink-0 text-left rounded-lg border px-3 py-2 min-w-48 transition hover:shadow"
        :class="expanded.has(g.key) ? 'border-primary bg-primary/5' : 'border-base-300 bg-base-100'"
        @click="goToMonth(g.key)"
      >
        <div class="flex items-baseline justify-between gap-3">
          <span class="font-black text-sm">{{ g.label }}</span>
          <span class="text-xs text-base-content/50">{{ g.rows.length }} art.</span>
        </div>
        <div class="text-xs text-base-content/60 mb-1">{{ daysLabel(g.days) }}</div>
        <div class="grid grid-cols-[auto_1fr] gap-x-3 text-xs">
          <span class="text-base-content/60">Entradas</span><span class="text-right text-success font-bold">{{ fmtMoney(g.rct) }}</span>
          <span class="text-base-content/60">Salidas</span><span class="text-right text-error font-bold">{{ fmtMoney(g.iss) }}</span>
          <span class="text-base-content/60">Neto</span>
          <span class="text-right font-black" :class="netClass(g.net)" :title="netLabel(g.net)">{{ fmtMoney(Math.abs(g.net)) }}</span>
        </div>
      </button>
    </div>

    <div class="flex-1 overflow-auto p-2">
      <table class="table table-sm table-pin-rows">
        <thead>
          <tr>
            <th>Hora</th>
            <th>product_id</th>
            <th>Artículo</th>
            <th>Marca</th>
            <th>Color</th>
            <th>Talla</th>
            <th class="text-right">Contado</th>
            <th class="text-right">QAD antes</th>
            <th class="text-right">Diferencia</th>
            <th class="text-right">QAD final</th>
            <th class="text-right">Costo u.</th>
            <th class="text-right">Monto</th>
            <th>Usuario</th>
            <th>
              <button v-if="groups.length > 1" type="button" class="btn btn-ghost btn-xs" @click="toggleAll">
                {{ allExpanded ? 'Contraer todo' : 'Expandir todo' }}
              </button>
              <span v-else>Estado</span>
            </th>
          </tr>
        </thead>
        <tbody v-if="!groups.length">
          <tr>
            <td colspan="14" class="text-center text-base-content/40 py-5">
              {{ props.histLoading ? 'Cargando…' : 'Sin registros en este rango de fechas.' }}
            </td>
          </tr>
        </tbody>
        <tbody v-for="g in groups" v-else :key="g.key">
          <tr
            :id="`hist-month-${g.key}`"
            class="cursor-pointer bg-base-200 hover:bg-base-300 scroll-mt-10"
            @click="toggleMonth(g.key)"
          >
            <td colspan="14" class="py-2">
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span class="font-black text-base">
                  <span class="inline-block w-4 text-base-content/50">{{ expanded.has(g.key) ? '▾' : '▸' }}</span>
                  {{ g.label }}
                </span>
                <span class="text-xs text-base-content/60">{{ daysLabel(g.days) }} · {{ g.rows.length }} artículos</span>
                <span class="ml-auto flex flex-wrap items-center gap-2 text-sm">
                  <span class="badge badge-success badge-outline font-bold">Entradas {{ fmtMoney(g.rct) }}</span>
                  <span class="badge badge-error badge-outline font-bold">Salidas {{ fmtMoney(g.iss) }}</span>
                  <span class="badge font-bold" :class="g.net < 0 ? 'badge-error' : g.net > 0 ? 'badge-success' : 'badge-ghost'" :title="netLabel(g.net)">
                    Neto {{ fmtMoney(Math.abs(g.net)) }}
                  </span>
                  <span v-if="g.missingCost" class="text-xs text-base-content/50">{{ g.missingCost }} sin costo</span>
                </span>
              </div>
            </td>
          </tr>
          <template v-if="expanded.has(g.key)">
            <tr v-for="h in g.rows" :key="h.id">
              <td class="whitespace-nowrap">{{ fmtDate(h.sent_at) }}</td>
              <td>{{ h.product_id }}</td>
              <td>{{ h.article || '—' }}</td>
              <td>{{ h.brand_name || '—' }}</td>
              <td>{{ h.color_label || '—' }}</td>
              <td>{{ h.size_label || '—' }}</td>
              <td class="text-right font-bold">{{ toInt(h.counted_qty) }}</td>
              <td class="text-right">
                <span v-if="h.qad_qty != null">{{ toInt(h.qad_qty) }}</span>
                <span v-else class="text-base-content/40">—</span>
              </td>
              <td class="text-right">
                <span
                  v-if="h.difference != null"
                  class="badge"
                  :class="diffBadge(toInt(h.difference))"
                  :title="movementLabel(toInt(h.difference))"
                >{{ Math.abs(toInt(h.difference)) }}</span>
                <span v-else class="text-base-content/40">—</span>
              </td>
              <td class="text-right">
                <span v-if="String(h.api_status || '').toUpperCase() === 'OK'" class="badge badge-success">{{ toInt(h.counted_qty) }}</span>
                <span v-else class="text-base-content/40">—</span>
              </td>
              <td class="text-right whitespace-nowrap">
                <span v-if="h.unit_cost != null">{{ fmtMoney(h.unit_cost) }}</span>
                <span v-else class="text-base-content/40">—</span>
              </td>
              <td class="text-right whitespace-nowrap">
                <span v-if="histAmount(h) != null" class="badge" :class="diffBadge(toInt(h.difference))">{{ fmtMoney(Math.abs(histAmount(h))) }}</span>
                <span v-else class="text-base-content/40">—</span>
              </td>
              <td>{{ shortName(h.user_name) || h.user_id || '—' }}</td>
              <td>
                <span class="badge badge-sm" :class="String(h.api_status || '').toUpperCase() === 'OK' ? 'badge-success' : 'badge-error'">
                  {{ String(h.api_status || '').toUpperCase() === 'OK' ? 'OK' : (h.api_desc || h.api_status || 'ERROR') }}
                </span>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
