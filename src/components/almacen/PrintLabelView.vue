<script setup>
import { ref } from 'vue'

const labelRef = ref(null)

/**

 *
 * @param {Array} labels - [{ pedido, fecha, cliente, destino, piezas, cajas, cajaActual, cajaTotal }]
 */
async function print({ labels }) {
  if (!labels?.length) return
  await new Promise(r => setTimeout(r, 50))

  
  const expanded = []
  for (const l of labels) {
    const total = Number(l.cajaTotal) || 1
    if (total > 1) {
      for (let i = 1; i <= total; i++) {
        expanded.push({ ...l, cajaActual: i, cajaTotal: total })
      }
    } else {
      expanded.push({ ...l, cajaActual: null, cajaTotal: null })
    }
  }

  const html = expanded.map((l, idx) => {
    const cajasTexto = (l.cajaActual != null && l.cajaTotal != null)
      ? `${l.cajaActual}/${l.cajaTotal}`
      : (l.cajas ?? '—')

    const pageBreak = idx < expanded.length - 1 ? ' page-break' : ''

    return `
    <div class="label${pageBreak}">
      <div class="row split">
        <div><span class="v big">${esc(l.pedido)}</span></div>
        <div><span class="v big">${esc(l.fecha)}</span></div>
      </div>

      <div class="spacer"></div>

      <div class="row col">
        <span class="k">CLIENTE:</span>
        <span class="v">${esc(l.cliente)}</span>
      </div>
      <div class="row col">
        <span class="k">DESTINO:</span>
        <span class="v">${esc(l.destino)}</span>
      </div>

      <div class="spacer"></div>

      <div class="row split">
        <div><span class="k">PIEZAS:</span><span class="v big">${esc(l.piezas)}</span></div>
        <div><span class="k">CAJAS:</span><span class="v big">${esc(cajasTexto)}</span></div>
      </div>
    </div>`
  }).join('')

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(`<!doctype html>
  <html><head><meta charset="utf-8"><title>Etiquetas Zebra</title>
  <style>
  
    @page {
      size: 150mm 100mm;
      margin: 0;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 150mm;
    }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000;
    }

    .label {
      width: 150mm;
      height: 100mm;
      padding: 6mm 8mm;
      border: 1.5px solid #000;
      border-radius: 3mm;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .page-break {
      page-break-after: always;
      break-after: page;
    }

    .spacer { flex: 1; }

    .row {
      display: flex;
      align-items: baseline;
      gap: 2mm;
    }
    .row.col {
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5mm;
    }
    .row.split {
      justify-content: space-between;
    }
    .row.split > div {
      display: flex;
      align-items: baseline;
      gap: 2mm;
    }

    .k {
      font-size: 10pt;
      font-weight: bold;
      color: #000;
      white-space: nowrap;
    }
    .v {
      font-size: 11pt;
      font-weight: 500;
      word-break: break-word;
    }
    .v.big {
      font-size: 18pt;
      font-weight: 900;
    }
  </style></head>
  <body>${html}</body></html>`)
  doc.close()

  iframe.onload = () => {
    try {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
    } catch (e) {
      console.error('Error al imprimir:', e)
    }
    setTimeout(() => iframe.remove(), 60_000)
  }
}

function esc(v) {
  return String(v ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

defineExpose({ print })
</script>

<template>
  <div ref="labelRef" style="display:none;"></div>
</template>