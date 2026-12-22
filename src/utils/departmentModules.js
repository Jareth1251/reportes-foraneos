// Catálogo de módulos del selector y qué departamento ve cuál. Compartido entre
// ModuleSelectorView.vue (qué tarjetas mostrar) y router/index.js (qué rutas
// operativas — cajas/foraneos/almacen — puede entrar cada departamento).

export const MODULE_DEFS = {
  'cajas':                  { key: 'cajas',                  icon: '📦', label: 'Foráneos',                   desc: 'Gestionar llegadas, surtido, empaque y entrega de pedidos foráneos.',                     color: '#1565C0', bg: '#E3F2FD', border: '#90CAF9' },
  'foraneos':               { key: 'foraneos',               icon: '📦', label: 'Foráneos Cajas',             desc: 'Registrar llegadas, crear órdenes y gestionar el flujo de clientes foráneos.',            color: '#1565C0', bg: '#E3F2FD', border: '#90CAF9' },
  'almacen':                { key: 'almacen',                icon: '📦', label: 'Foráneos Almacén',           desc: 'Gestionar llegadas, surtido, empaque y entrega de pedidos foráneos.',                     color: '#1565C0', bg: '#E3F2FD', border: '#90CAF9' },
  'foraneos-reporte':       { key: 'foraneos-reporte',       icon: '📊', label: 'Reporte Foráneos',           desc: 'Consultar el estado de pedidos, entregas y estadísticas por paquetería.',                 color: '#2E7D32', bg: '#E8F5E9', border: '#A5D6A7' },
  'checkin-reporte':        { key: 'checkin-reporte',        icon: '🎫', label: 'Reporte de Turnos',          desc: 'Consultar turnos en espera, tiempos de atención y detalle por estatus.',                  color: '#B45309', bg: '#FEF3C7', border: '#FCD34D' },
  'pedidos-pagina-reporte': { key: 'pedidos-pagina-reporte', icon: '🧾', label: 'Reporte Pedidos de Página',  desc: 'Trazabilidad completa: tiempos por etapa, responsables y comprobante de pago.',           color: '#7C3AED', bg: '#EDE9FE', border: '#C4B5FD' },
  'reporte-maestro':        { key: 'reporte-maestro',        icon: '🗂️', label: 'Reporte Maestro',           desc: 'Une checkins, foráneos y página web en una sola tabla: área, error y clasificación por pedido.', color: '#334155', bg: '#F1F5F9', border: '#CBD5E1' },
  'tablero-almacen':        { key: 'tablero-almacen',        icon: '📊', label: 'Tablero de Almacén',         desc: 'Indicadores semanales: pedidos por área, cancelados, errores de surtido, México y transferencias.', color: '#B91C1C', bg: '#FEE2E2', border: '#FCA5A5' },
  'incidencias-clientes':   { key: 'incidencias-clientes',   icon: '⚠️', label: 'Incidencias con Clientes',  desc: 'Incidencias reportadas por clientes: acción, comentarios, responsable y quién surtió y despachó.', color: '#C2410C', bg: '#FFEDD5', border: '#FDBA74' },
  'indicadores-reporte':    { key: 'indicadores-reporte',    icon: '📈', label: 'Indicadores',                desc: 'Ventas por vendedor: clientes, presupuesto, potencial y desglose por línea de producto.', color: '#0F766E', bg: '#CCFBF1', border: '#5EEAD4' },
  'cajeras-sucursal':       { key: 'cajeras-sucursal',       icon: '🧑‍💼', label: 'Cajeras y Sucursal',      desc: 'Asignar cajeras a sucursales y paqueterías, y administrar cuáles aparecen en el selector.', color: '#9D174D', bg: '#FCE7F3', border: '#F9A8D4' },
  'inventario-conteo':      { key: 'inventario-conteo',      icon: '📦', label: 'Inventario (Conteo vs QAD)', desc: 'Consultar conteos por marca contra el stock de QAD, validar sesiones y enviar conteos cíclicos.', color: '#1E3A8A', bg: '#DBEAFE', border: '#93C5FD' },
  'videos-pantallas':       { key: 'videos-pantallas',       icon: '🎬', label: 'Videos de Pantallas',        desc: 'Subir, ordenar y activar los videos promocionales que se intercalan con los turnos en las pantallas.', color: '#C2410C', bg: '#FFEDD5', border: '#FDBA74' },
  'pantalla-comedor':       { key: 'pantalla-comedor',       icon: '📺', label: 'Pantalla Comedor',           desc: 'Armar la lista de comunicados, cumpleaños y videos de YouTube que se reproducen en la TV del comedor.', color: '#0E7490', bg: '#CFFAFE', border: '#67E8F9' },
  'devoluciones-tienda':    { key: 'devoluciones-tienda',    icon: '↩️', label: 'Devoluciones Tienda',        desc: 'Registrar devoluciones: captura el pedido y QAD trae vendedor, cliente, factura y productos.', color: '#B91C1C', bg: '#FEE2E2', border: '#FCA5A5' },
  'dias-no-laborables':     { key: 'dias-no-laborables',     icon: '📅', label: 'Días no laborables',         desc: 'Paros programados y puentes que aplican a la empresa: esos días no cuentan en los tiempos de turnos y foráneos.', color: '#4338CA', bg: '#E0E7FF', border: '#A5B4FC' },
  'bono-productividad':     { key: 'bono-productividad',     icon: '🏆', label: 'Bono de Productividad',      desc: 'Errores de surtido de MTY y CDMX por surtidor: quién califica al bono por cometer menos errores.', color: '#A16207', bg: '#FEF9C3', border: '#FDE047' },
  'agentes-almacen':        { key: 'agentes-almacen',        icon: '👤', label: 'Agentes de Almacén',         desc: 'Alta, edición y baja de agentes que surten y despachan pedidos foráneos.',                color: '#455A64', bg: '#ECEFF1', border: '#B0BEC5' },
}

// Reportes operativos: los ve cualquier departamento con módulos.
const OPERATIONAL_REPORTS = ['foraneos-reporte', 'checkin-reporte', 'pedidos-pagina-reporte']

// Indicadores (ventas por vendedor, presupuesto, potencial) e Inventario (Conteo
// vs QAD) son sensibles: no van a los departamentos operativos (almacén 007,
// cajas 004). Conteo en almacén solo para sus encargados (AGENT_EXTRA_MODULE_KEYS).
// agentes-almacen queda fuera de esta tabla a propósito: se rige por
// warehouseManagerScope (login), no por departamento — así lo autoriza el
// backend (WarehouseAgentController::MANAGER_SCOPES).
const DEPT_MODULE_KEYS = {
  '001': ['foraneos', 'almacen', ...OPERATIONAL_REPORTS, 'indicadores-reporte', 'incidencias-clientes', 'cajeras-sucursal', 'inventario-conteo', 'videos-pantallas', 'pantalla-comedor'],
  '002': ['foraneos', 'almacen', ...OPERATIONAL_REPORTS, 'indicadores-reporte', 'incidencias-clientes', 'cajeras-sucursal', 'inventario-conteo', 'videos-pantallas', 'pantalla-comedor', 'dias-no-laborables'],
  '003': [...OPERATIONAL_REPORTS, 'indicadores-reporte'],
  '004': ['cajas', ...OPERATIONAL_REPORTS],
  '005': [...OPERATIONAL_REPORTS, 'indicadores-reporte'],
  '006': [...OPERATIONAL_REPORTS, 'indicadores-reporte'],
  '007': ['almacen', ...OPERATIONAL_REPORTS, 'reporte-maestro', 'tablero-almacen', 'devoluciones-tienda', 'incidencias-clientes'],
  '008': ['videos-pantallas', 'pantalla-comedor'],
}

// Excepciones por usuario (campo `agent`): pisan la tabla de su departamento.
// dprado es de telemarketing pero está en el depto 008; conserva los reportes
// que veía antes de que 008 tuviera módulos propios.
// gleija (cajera 004) además revisa el Bono de Productividad.
const AGENT_MODULE_KEYS = {
  'dprado': ['foraneos', ...OPERATIONAL_REPORTS, 'indicadores-reporte'],
  'gleija': [...DEPT_MODULE_KEYS['004'], 'bono-productividad'],
}

// Módulos que se suman a los de su departamento: encargados de almacén con Conteo.
const AGENT_EXTRA_MODULE_KEYS = {
  'jdomingu': ['inventario-conteo'],
  'esanchez': ['inventario-conteo'],
}

function normalizeDepartment(user) {
  const dept = String(user?.departmentId ?? user?.department_id ?? '').trim()
  return /^\d+$/.test(dept) ? dept.padStart(3, '0') : dept
}

// Un departamento que no está en la tabla no ve ningún módulo (antes veía
// Foráneos y todos los reportes por omisión).
export function getModuleKeysForUser(user) {
  const agent = String(user?.agent ?? '').trim().toLowerCase()
  const base = AGENT_MODULE_KEYS[agent] ?? DEPT_MODULE_KEYS[normalizeDepartment(user)] ?? []
  const extra = (AGENT_EXTRA_MODULE_KEYS[agent] ?? []).filter(k => !base.includes(k))
  return [...base, ...extra]
}

export function isModuleAllowedForUser(user, key) {
  return getModuleKeysForUser(user).includes(key)
}
