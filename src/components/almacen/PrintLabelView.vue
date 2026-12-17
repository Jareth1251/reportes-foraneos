<script setup>
import { ref } from 'vue'

const labelRef = ref(null)
let pendingIframe = null

/**
 * Crea el iframe de impresión de forma SÍNCRONA (llamar dentro del click).
 * Devuelve una promesa que resuelve cuando el iframe está listo.
 */
function prepare() {
  if (pendingIframe) {
    pendingIframe.remove()
    pendingIframe = null
  }
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.srcdoc = '<!doctype html><html><body></body></html>'
  document.body.appendChild(iframe)
  pendingIframe = iframe
  return new Promise(resolve => {
    iframe.addEventListener('load', () => resolve(iframe), { once: true })
    // red de seguridad
    setTimeout(() => resolve(iframe), 500)
  })
}

/**
 * Imprime en el iframe previamente preparado.
 */
async function printPrepared({ labels }) {
  console.log('[PrintLabel] printPrepared llamado con', labels?.length, 'labels')
  if (!labels?.length) return

  const iframe = pendingIframe
  if (!iframe) {
    console.error('[PrintLabel] printPrepared sin prepare() previo')
    return
  }

  const html = buildHtml(labels)
  if (!html) return

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(html)
  doc.close()

 
  await new Promise(r => setTimeout(r, 80))

  try {
    const win = iframe.contentWindow
    win.focus()
    win.print()
    console.log('[PrintLabel] print() invocado')
  } catch (e) {
    console.error('[PrintLabel] Error al imprimir:', e)
    fallbackPrint(html)
  }

  setTimeout(() => {
    if (pendingIframe === iframe) pendingIframe = null
    iframe.remove()
  }, 60_000)
}

/**
 * API antigua: prepare + print en una sola llamada (menos fiable con awaits).
 */
async function print({ labels }) {
  console.log('[PrintLabel] print() llamado con', labels?.length, 'labels')
  await prepare()
  await printPrepared({ labels })
}

function buildHtml(labels) {
  const expanded = []

  for (const l of labels) {
    const totalCajas  = Number(l.cajaTotal) || 0
    const totalBolsas = Number(l.bolsas) || 0
    const totalPiezas = Number(l.piezasTotal) || Number(l.piezas) || 0

    // ── Cajas ────────────────────────────────────────────────────────
    const piezasPorCaja = Array.isArray(l.piezasPorCaja) ? l.piezasPorCaja : []

    if (totalCajas > 0) {
      for (let i = 1; i <= totalCajas; i++) {
        const raw = piezasPorCaja[i - 1]
        const numPiezas = Number.isFinite(Number(raw)) && raw !== null && raw !== ''
          ? Number(raw)
          : 0

        if (raw === undefined || raw === null || raw === '') {
          console.warn(`[PrintLabel] Caja ${i}/${totalCajas} sin piezas definidas para pedido ${l.pedido}`)
        }

        expanded.push({
          ...l,
          cajaActual: i,
          cajaTotal:  totalCajas,
          tipo:       'caja',
          piezasMostrar: totalPiezas > 0
            ? `${numPiezas}/${totalPiezas}`
            : numPiezas,
        })
      }
    }

    // ── Bolsas ───────────────────────────────────────────────────────
    const piezasPorBolsa = Array.isArray(l.piezasPorBolsa)
      ? l.piezasPorBolsa
      : (totalBolsas > 0 ? [Number(l.piezasBolsa) || 0] : [])

    if (totalBolsas > 0) {
      const totalSueltas = piezasPorBolsa.reduce((s, n) => s + (Number(n) || 0), 0)
      const base = Math.floor(totalSueltas / totalBolsas)
      const rem  = totalSueltas % totalBolsas

      for (let i = 1; i <= totalBolsas; i++) {
        let numPiezas
        if (i - 1 < piezasPorBolsa.length) {
          const raw = piezasPorBolsa[i - 1]
          numPiezas = Number.isFinite(Number(raw)) && raw !== null && raw !== ''
            ? Number(raw)
            : 0
        } else {
          numPiezas = base + (i <= rem ? 1 : 0)
        }

        expanded.push({
          ...l,
          cajaActual: i,
          cajaTotal:  totalBolsas,
          tipo:       'bolsa',
          piezasMostrar: totalPiezas > 0
            ? `${numPiezas}/${totalPiezas}`
            : numPiezas,
        })
      }
    }
  }

  if (!expanded.length) return ''

  const html = expanded.map((l, idx) => {
    const esBolsa = l.tipo === 'bolsa'

    const cantidadTexto = l.cajaActual != null && l.cajaTotal != null
      ? `${l.cajaActual}/${l.cajaTotal}`
      : (esBolsa ? '1/1' : (l.cajas ?? '—'))

    const etiquetaCantidad = esBolsa ? 'BOLSA:' : 'CAJAS:'
    const piezasMostrar    = l.piezasMostrar ?? l.piezas ?? '—'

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
        <div><span class="k">PIEZAS:</span><span class="v big">${esc(piezasMostrar)}</span></div>
        <div><span class="k">${etiquetaCantidad}</span><span class="v big">${esc(cantidadTexto)}</span></div>
      </div>
    </div>`
  }).join('')

  return `<!doctype html>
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
  <body>${html}</body></html>`
}

function fallbackPrint(html) {
  try {
    const win = window.open('', '_blank', 'width=800,height=600')
    if (!win) {
      alert('El navegador bloqueó la ventana de impresión. Permite popups para este sitio.')
      return
    }
    win.document.open()
    win.document.write(html)
    win.document.close()
    win.onload = () => {
      win.focus()
      win.print()
    }
  } catch (e) {
    console.error('Error en fallbackPrint:', e)
  }
}

function esc(v) {
  return String(v ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

defineExpose({ print, prepare, printPrepared })
</script>

<template>
  <div ref="labelRef" style="display:none;"></div>
</template>