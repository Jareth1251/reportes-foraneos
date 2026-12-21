// Listas que en el Excel del encargado de almacén se capturaban a mano en los
// filtros de las tablas dinámicas. Por ahora viven aquí; si cambian seguido,
// pasarlas a un catálogo editable.

// Paqueterías que no cuentan como envío foráneo ni de página (el cliente
// recoge o es entrega local). Se comparan normalizadas: minúsculas, sin
// espacios ni guiones.
export const EXCLUDED_CARRIERS = ['cliente', 'clientepasa', 'domicilio', 'spatmailzona1', 'inbox1']

// Choferes que no cuentan en "Domicilio sin externos" (Uriel Veloz hace rutas
// que no son de Monterrey). Se compara cambiando Y por I.
export const EXCLUDED_DRIVERS = [['URIEL', 'VELOZ']]

// Estados que no cuentan como pedido trabajado.
export const EXCLUDED_STATUSES = ['cancelado', 'por surtir']

// Criterios de RESUMEN DE TIEMPOS (Reporte de Productividad): un pedido chico
// (hasta maxPieces piezas) es CRÍTICO si tardó criticalMinutes o más en
// surtirse y "a revisar" si tardó reviewMinutes o más. Los que pasan de
// excludeMinutes (o cruzan de día) no entran al promedio.
export const SURTIDO_TIME_CRITERIA = {
  maxPieces: 10,
  criticalMinutes: 30,
  reviewMinutes: 20,
  excludeMinutes: 480,
}

// TIEMPO TOTAL CLIENTE: no contar turnos que estuvieron en pausa.
export const CUSTOMER_TIME_EXCLUDE_PAUSED = true

// --- Reporte de Productividad: filtros de sus tablas dinámicas ---------------
// Copiados del Reporte_Productividad_AUTOMATICO (SEM 49). Los nombres se
// comparan normalizados (sin acentos ni mayúsculas). Si entra alguien nuevo que
// no es de ese rol, agregarlo aquí igual que el encargado lo ocultaba en Excel.

// SURTIDORES: estados que la tabla no cuenta (Estado Final) y estatus de
// foráneo que oculta (Estatus Actual: solo deja "N/A", por eso Página no sale).
export const SURTIDORES_EXCLUDED_STATUSES = [
  'cancelado', 'creando pedido', 'por surtir', 'por entregar', 'entregando', 'recibido',
  'transferencia', 'sin pedido', 'pagando', 'por pagar', 'pago pendiente',
]
export const SURTIDORES_EXCLUDED_CURRENT_STATUSES = [
  'despachado', 'entregado', 'facturado', 'incompleto', 'pendiente', 'empacado', 'surtiendo',
]
export const SURTIDORES_EXCLUDED_NAMES = [
  'CDMX', 'FERNANDA VAZQUEZ', 'ANGEL ORTEGA', 'WENDY AZUARA', 'NATALIA GARCIA AGUILAR', 'NAYELI QUINTERO',
  'FERNANDA IGNACIO', 'CRISTIAN CORONADO', 'YAMILETH LOPEZ', 'RAFAEL HERNANDEZ', 'LIZBETH NAYELI LORETO QUINTERO',
]

// EMPACADOR FORÁNEOS (Página, Foráneo y Domicilio): gente de mostrador o
// externos que el Excel ocultaba.
export const EMPACADORES_EXCLUDED_NAMES = [
  'LAURA LOA', 'SISLEYDY GONZALEZ', 'EDEN OVIEDO', 'JOSELYN RODRIGUEZ', 'JOSE ALAMILLO', 'LIZBETH TORRES',
  'RAFAEL HERNANDEZ', 'INOCENCIA GARCIA', 'ARATZY RODRIGUEZ', 'ANDRES ROAN', 'JOSUE MORALES', 'NAYELI QUINTERO',
  'CDMX', 'JUAN ELIZONDO', 'CONFIEXPRESS', 'OUTLET', 'ELIAS RAMOS', 'ANGEL GUILLEN',
]

// DESPACHADOR FORÁNEOS (Página, Foráneo y Domicilio).
export const DESPACHADORES_FORANEOS_EXCLUDED_NAMES = [
  'GUIA', 'LAURA LOA', 'SISLEYDY GONZALEZ', 'EDEN OVIEDO', 'JOSELYN RODRIGUEZ', 'JOSE ALAMILLO', 'LIZBETH TORRES',
  'RAFAEL HERNANDEZ', 'ARATZY RODRIGUEZ', 'JOSUE MORALES', 'NAYELI QUINTERO', 'EDER RODRIGUEZ', 'ALEJANDRA SOLIS',
  'YAMILETH IBARRA', 'JORGE CASTRO', 'NATALIA GARCIA', 'NATALIA GARCIA AGUILAR', 'MARIA RODRIGUEZ', 'PEDRO PECINA',
  'ILSE CISNEROS', 'BENJAMIN RODRIGUEZ', 'RAFAEL VALLADARES', 'RIGO CABRERA', 'DEMIAN VARGAS', 'SOSIMO CHAVEZ',
  'OMAR SALAZAR', 'JARETH LOPEZ', 'CDMX', 'PABLO DANIEL', 'JUAN ELIZONDO', 'JOSE MATA', 'JESUS PALACIOS',
  'VALERIA MARTINEZ', 'JULIA HERNANDEZ', 'EMILIO ARRATIA', 'ELIAS RAMOS', 'ELISEO LEAL', 'OUTLET', 'CONFIEXPRESS',
  'JOSE LUIS ISAAK DOMINGUEZ', 'ANGEL GUILLEN', 'EVELYN RUBIO', 'LUCIA GARCIA',
]

// ERRORES: tipo según cómo empieza la columna "Incidencias"; lo demás es "Otro".
export const PICKING_ERROR_TYPES = [
  'Pieza equivocada', 'Modelo equivocado', 'Talla equivocada', 'Color equivocado', 'Faltante', 'Sobrante',
]

// INVENTARIOS: ubicaciones que muestran las tablas del Excel (las demás, incluidas
// las mal capturadas en QAD como "MTYTM´P", se guardan pero no se muestran).
export const INVENTORY_LOCATIONS = [
  { site: '3000', label: 'MTY (3000)', locations: ['CONSIGNA', 'MTY', 'MTYREC', 'MTYTMP', 'MTYTR', 'YELOS'] },
  { site: '3100', label: 'MEX (3100)', locations: ['MEX', 'MEXBO', 'MEXTEMP', 'MEXTR'] },
]
