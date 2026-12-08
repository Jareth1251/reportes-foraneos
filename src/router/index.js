import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { getWarehouseManagerScope } from '@/utils/warehouseManagerScope'
import { isModuleAllowedForUser } from '@/utils/departmentModules'

const DEPT_ROUTES = {
  '004': 'selector',
  '007': 'selector',
  '001': 'selector',
  '002': 'selector',
  '003': 'selector',
  '005': 'selector',
  '006': 'selector',
}

const SESSION_KEY = 'foraneos_module_chosen'

function defaultRouteForUser(user) {
  const deptId = String(user?.departmentId ?? user?.department_id ?? '').trim()
  return DEPT_ROUTES[deptId] ?? 'selector'
}

function guardModuleRoute(routeName) {
  return () => {
    if (!sessionStorage.getItem(SESSION_KEY)) return { name: 'selector' }

    const auth = useAuthStore()
    if (!isModuleAllowedForUser(auth.user, routeName)) return { name: 'selector' }
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { guest: true },
    },
    {
      path: '/',
      name: 'home',
      component: { render: () => null },
      meta: { requiresAuth: true },
    },
    {
      path: '/cajas',
      name: 'cajas',
      component: () => import('@/views/CajasView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('cajas'),
    },
    {
      path: '/selector',
      name: 'selector',
      component: () => import('@/views/ModuleSelectorView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/almacen',
      name: 'almacen',
      component: () => import('@/views/AlmacenView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('almacen'),
    },
    {
      path: '/foraneos',
      name: 'foraneos',
      component: () => import('@/views/ForaneosView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('foraneos'),
    },
    {
      path: '/foraneos-reporte',
      name: 'foraneos-reporte',
      component: () => import('@/views/ForaneosRepView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('foraneos-reporte'),
    },
    {
      path: '/checkin-reporte',
      name: 'checkin-reporte',
      component: () => import('@/views/CheckinRepView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('checkin-reporte'),
    },
    {
      path: '/pedidos-pagina-reporte',
      name: 'pedidos-pagina-reporte',
      component: () => import('@/views/PedidosPaginaRepView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('pedidos-pagina-reporte'),
    },
    {
      path: '/reporte-maestro',
      name: 'reporte-maestro',
      component: () => import('@/views/ReporteMaestroView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('reporte-maestro'),
    },
    {
      path: '/tablero-almacen',
      name: 'tablero-almacen',
      component: () => import('@/views/WarehouseDashboardView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('tablero-almacen'),
    },
    {
      path: '/bono-productividad',
      name: 'bono-productividad',
      component: () => import('@/views/ProductivityBonusView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('bono-productividad'),
    },
    {
      path: '/incidencias-clientes',
      name: 'incidencias-clientes',
      component: () => import('@/views/CustomerIncidentsView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('incidencias-clientes'),
    },
    {
      path: '/indicadores-reporte',
      name: 'indicadores-reporte',
      component: () => import('@/views/IndicadoresRepView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('indicadores-reporte'),
    },
    {
      path: '/cajeras-sucursal',
      name: 'cajeras-sucursal',
      component: () => import('@/views/CajerasSucursalView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('cajeras-sucursal'),
    },
    {
      path: '/inventario-conteo',
      name: 'inventario-conteo',
      component: () => import('@/views/InventoryLookupView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('inventario-conteo'),
    },
    {
      path: '/videos-pantallas',
      name: 'videos-pantallas',
      component: () => import('@/views/ScreenVideosView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('videos-pantallas'),
    },
    {
      path: '/pantalla-comedor',
      name: 'pantalla-comedor',
      component: () => import('@/views/LoungeScreenView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('pantalla-comedor'),
    },
    {
      path: '/dias-no-laborables',
      name: 'dias-no-laborables',
      component: () => import('@/views/BusinessCalendarView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('dias-no-laborables'),
    },
    {
      path: '/devoluciones-tienda',
      name: 'devoluciones-tienda',
      component: () => import('@/views/StoreReturnsView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: guardModuleRoute('devoluciones-tienda'),
    },
    {
      path: '/agentes-almacen',
      name: 'agentes-almacen',
      component: () => import('@/views/WarehouseAgentsView.vue'),
      meta: { requiresAuth: true },
      beforeEnter: () => {
        if (!sessionStorage.getItem(SESSION_KEY)) return { name: 'selector' }
        const auth = useAuthStore()
        if (!getWarehouseManagerScope(auth.user)) return { name: 'selector' }
      },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (auth.isAuthenticated && !auth.user) {
    try {
      await auth.fetchUser()
    } catch {
      auth.logout()
      return { name: 'login' }
    }
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login' }
  }

  if (to.meta.guest && auth.isAuthenticated) {
    return { name: defaultRouteForUser(auth.user) }
  }

  if (to.name === 'home' && auth.user) {
    return { name: defaultRouteForUser(auth.user) }
  }
})

export { SESSION_KEY }
export default router
