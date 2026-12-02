<script setup>
import { computed } from 'vue'

// Gráfica de líneas en SVG para el Tablero de Almacén (histórico semanal y
// mensual). Valores null = sin dato: la línea se corta en ese punto.
const props = defineProps({
  labels: { type: Array, required: true },
  series: { type: Array, required: true }, // [{ name, values, color }]
})

const W = 720
const H = 230
// inset: margen entre el eje Y y el primer / último punto, para que las
// etiquetas de los puntos no choquen con los números del eje.
const PAD = { top: 30, right: 24, bottom: 40, left: 48, inset: 22 }
const innerW = W - PAD.left - PAD.right - PAD.inset * 2
const innerH = H - PAD.top - PAD.bottom

function niceMax(value) {
  if (value <= 0) return 10
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((s) => value <= s * magnitude) * magnitude
  return step
}

const maxY = computed(() => {
  const values = props.series.flatMap((s) => s.values).filter((v) => v !== null && v !== undefined)
  return niceMax(Math.max(0, ...values) * 1.1)
})

const ticks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => maxY.value * f))

const xOf = (i) => PAD.left + PAD.inset + (props.labels.length <= 1 ? innerW / 2 : (i * innerW) / (props.labels.length - 1))
const yOf = (v) => PAD.top + innerH - (v / maxY.value) * innerH

// Un path por tramo continuo (se corta donde no hay dato).
function pathOf(values) {
  let d = ''
  let open = false
  values.forEach((v, i) => {
    if (v === null || v === undefined) {
      open = false
      return
    }
    d += `${open ? 'L' : 'M'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)} `
    open = true
  })
  return d
}

const fmt = (v) => Math.round(v).toLocaleString('es-MX')
const rotateLabels = computed(() => props.labels.length > 12 || props.labels.some((l) => String(l).length > 7))

// Con dos series, la etiqueta va arriba del punto de la serie que va más
// alta en ese mes y abajo de la otra, para que no se encimen.
function labelY(seriesIndex, i, v) {
  if (props.series.length < 2) return yOf(v) - 8
  const other = props.series[1 - seriesIndex]?.values[i]
  const above = other === null || other === undefined ? seriesIndex === 1 : v >= other
  return above ? yOf(v) - 8 : yOf(v) + 15
}
</script>

<template>
  <svg :viewBox="`0 0 ${W} ${H}`" class="w-full h-auto" role="img">
    <g v-for="t in ticks" :key="t">
      <line :x1="PAD.left" :x2="W - PAD.right" :y1="yOf(t)" :y2="yOf(t)" stroke="currentColor" stroke-opacity="0.1" />
      <text :x="PAD.left - 6" :y="yOf(t) + 3" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.55">{{ fmt(t) }}</text>
    </g>
    <text
      v-for="(label, i) in labels"
      :key="label + i"
      :x="xOf(i)"
      :y="H - PAD.bottom + 16"
      :text-anchor="rotateLabels ? 'end' : 'middle'"
      font-size="10"
      fill="currentColor"
      fill-opacity="0.6"
      :transform="rotateLabels ? `rotate(-30 ${xOf(i)} ${H - PAD.bottom + 16})` : undefined"
    >{{ label }}</text>

    <g v-for="(s, si) in series" :key="s.name">
      <path :d="pathOf(s.values)" fill="none" :stroke="s.color" stroke-width="2.5" stroke-linejoin="round" />
      <template v-for="(v, i) in s.values" :key="i">
        <template v-if="v !== null && v !== undefined">
          <circle :cx="xOf(i)" :cy="yOf(v)" r="3.5" :fill="s.color">
            <title>{{ s.name }} · {{ labels[i] }}: {{ fmt(v) }}</title>
          </circle>
          <text :x="xOf(i)" :y="labelY(si, i, v)" text-anchor="middle" font-size="10" font-weight="600" :fill="s.color" paint-order="stroke" stroke="white" stroke-width="3">{{ fmt(v) }}</text>
        </template>
      </template>
    </g>

    <g v-if="series.length > 1">
      <g v-for="(s, i) in series" :key="'legend' + s.name" :transform="`translate(${W - PAD.right - (series.length - i) * 70}, 12)`">
        <rect width="14" height="4" y="-3" :fill="s.color" rx="2" />
        <text x="18" y="2" font-size="10" fill="currentColor">{{ s.name }}</text>
      </g>
    </g>
  </svg>
</template>
