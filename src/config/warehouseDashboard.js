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

// Nombres que no son personas de almacén y aparecen en las columnas de
// empacador / despachador (el Excel los ocultaba a mano en las tablas).
export const EXCLUDED_STAFF_NAMES = ['GUIA', 'CDMX']
