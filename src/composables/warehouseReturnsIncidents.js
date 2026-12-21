import { num, fmtInt, groupBy, withTotal, table } from '@/utils/warehouseDashboardHelpers'
import { RESPONSIBLE_AREAS } from '@/services/incidents'

// Vistas INCIDENCIAS y DEVOLUCIONES del Tablero de Almacén. En el Excel del
// encargado venían de archivos semanales de otras áreas; aquí salen de los
// módulos que ya los capturan:
//   - Incidencias con clientes (/incidencias-clientes, API-Base customer-report)
//   - Devoluciones Tienda (/devoluciones-tienda, API-Base store-returns)

const areaLabel = (value) => RESPONSIBLE_AREAS.find((a) => a.value === value)?.label || '(sin área)'
const text = (value, fallback = '(sin dato)') => String(value ?? '').trim() || fallback

const COLS_COUNT = (label) => [
  { key: 'key', label: '' },
  { key: 'pedidos', label, format: fmtInt, bar: true },
]

export function incidentsView(incidents) {
  const byArea = groupBy(incidents, (i) => areaLabel(i.responsible_area))
  const byType = groupBy(incidents, (i) => text(i.incident_type_name, '(sin tipo)'))
  const byAction = groupBy(incidents, (i) => text(i.action, '(sin acción)'))
  const ordersCount = new Set(incidents.map((i) => i.erp_order_id).filter(Boolean)).size

  return {
    cards: [
      { label: 'Incidencias', value: fmtInt(incidents.length), sub: `${fmtInt(ordersCount)} pedidos con incidencia`, view: 'incidencias' },
      ...RESPONSIBLE_AREAS.map((a) => ({
        label: a.label,
        value: fmtInt(incidents.filter((i) => i.responsible_area === a.value).length),
        sub: 'incidencias',
      })),
    ],
    tables: [
      table('Incidencias por área responsable', 'Área', withTotal(byArea, ['pedidos']), COLS_COUNT('Incidencias')),
      table('Incidencias por tipo', 'Tipo', withTotal(byType, ['pedidos']), COLS_COUNT('Incidencias')),
      table('Acción tomada', 'Acción', withTotal(byAction, ['pedidos']), COLS_COUNT('Incidencias')),
      {
        title: 'Detalle de incidencias',
        columns: [
          { key: 'fecha', label: 'Fecha' },
          { key: 'pedido', label: 'Pedido' },
          { key: 'cliente', label: 'Cliente' },
          { key: 'area', label: 'Área' },
          { key: 'tipo', label: 'Tipo' },
          { key: 'accion', label: 'Acción' },
          { key: 'asesor', label: 'Asesor' },
          { key: 'surtidor', label: 'Surtidor' },
          { key: 'despachador', label: 'Despachador' },
          { key: 'comentario', label: 'Comentario', wrap: true },
        ],
        rows: incidents.map((i) => ({
          fecha: String(i.created_at || '').slice(0, 10),
          pedido: i.erp_order_id || '',
          cliente: i.customer_name || '',
          area: areaLabel(i.responsible_area),
          tipo: i.incident_type_name || '',
          accion: i.action || '',
          asesor: i.sales_person || '',
          surtidor: i.surtidor_name || '',
          despachador: i.despachador_name || '',
          comentario: [i.cause, i.comment].map((t) => String(t || '').trim()).filter(Boolean).join(' — '),
        })),
      },
    ],
  }
}

export function returnsView(returns) {
  // Una partida = una línea devuelta (así cuenta el Excel de devoluciones).
  const lines = returns.flatMap((r) =>
    (r.items || []).map((item) => ({
      reason: r.reason_label || r.reason,
      salesPerson: text(r.sales_person_name, '(sin asesor)'),
      customer: text(r.customer_name, '(sin cliente)'),
      quantity: num(item.quantity),
    }))
  )
  const pieces = (l) => l.quantity
  const totalPieces = lines.reduce((s, l) => s + l.quantity, 0)
  const COLS = [
    { key: 'key', label: '' },
    { key: 'pedidos', label: 'Partidas', format: fmtInt, bar: true },
    { key: 'piezas', label: 'Piezas', format: fmtInt },
  ]

  return {
    cards: [
      { label: 'Devoluciones', value: fmtInt(lines.length), sub: `${fmtInt(totalPieces)} piezas · ${fmtInt(returns.length)} pedidos`, view: 'devoluciones' },
      ...groupBy(lines, (l) => l.reason, pieces).map((g) => ({ label: g.key, value: fmtInt(g.pedidos), sub: `${fmtInt(g.piezas)} piezas` })),
    ],
    tables: [
      table('Partidas por motivo de devolución', 'Motivo', withTotal(groupBy(lines, (l) => l.reason, pieces), ['pedidos', 'piezas']), COLS),
      table('Partidas por asesor', 'Asesor', withTotal(groupBy(lines, (l) => l.salesPerson, pieces), ['pedidos', 'piezas']), COLS),
      table('Piezas devueltas por cliente', 'Cliente', withTotal(
        groupBy(lines, (l) => l.customer, pieces).sort((a, b) => b.piezas - a.piezas), ['pedidos', 'piezas']
      ), [{ key: 'key', label: '' }, { key: 'piezas', label: 'Piezas', format: fmtInt, bar: true }, { key: 'pedidos', label: 'Partidas', format: fmtInt }]),
      {
        title: 'Detalle de devoluciones',
        columns: [
          { key: 'arrival_date', label: 'Llegó' },
          { key: 'sales_order_id', label: 'Pedido' },
          { key: 'invoice_id', label: 'Factura' },
          { key: 'customer_name', label: 'Cliente' },
          { key: 'sales_person_name', label: 'Asesor' },
          { key: 'reason_label', label: 'Motivo' },
          { key: 'partidas', label: 'Partidas', format: fmtInt },
          { key: 'piezas', label: 'Piezas', format: fmtInt },
          { key: 'notes', label: 'Notas', wrap: true },
        ],
        rows: returns.map((r) => ({
          ...r,
          partidas: (r.items || []).length,
          piezas: (r.items || []).reduce((s, i) => s + num(i.quantity), 0),
        })),
      },
    ],
  }
}
