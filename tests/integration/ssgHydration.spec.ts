import { createPinia } from 'pinia'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import PrimeVue from 'primevue/config'
import { Tooltip } from 'primevue'
import ToastService from 'primevue/toastservice'
import Aura from '@primeuix/themes/aura'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import HomeView from '@/views/home/index.vue'

function createHomeRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: HomeView, meta: { requiresAuth: false } },
            { path: '/auth', component: { template: '<div />' }, meta: { requiresAuth: false } },
        ],
    })
}

function setupApp(router: ReturnType<typeof createHomeRouter>) {
    const app = createSSRApp(App)
    app.use(createPinia())
    app.use(PrimeVue, { theme: { preset: Aura, options: { darkModeSelector: '.p-dark' } } })
    app.directive('tooltip', Tooltip)
    app.use(ToastService)
    app.use(router)
    return app
}

afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
})

describe('SSG 首页水合一致性', () => {
    it('未登录首页 SSR 产物可由 createSSRApp 无警告原地水合，且复用原有主节点', async () => {
        const ssrRouter = createHomeRouter()
        const ssrApp = setupApp(ssrRouter)
        await ssrRouter.push('/')
        await ssrRouter.isReady()
        const html = await renderToString(ssrApp)

        const container = document.createElement('div')
        container.id = 'app'
        container.innerHTML = html
        document.body.appendChild(container)

        const preRenderedMain = container.querySelector('main')
        expect(preRenderedMain).not.toBeNull()

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

        const clientRouter = createHomeRouter()
        const clientApp = setupApp(clientRouter)
        await clientRouter.push('/')
        await clientRouter.isReady()
        clientApp.mount(container)

        // 原地水合复用了服务端生成的 <main> 节点，且未产生 Vue hydration mismatch 警告
        expect(container.querySelector('main')).toBe(preRenderedMain)
        const hydrationWarnings = warnSpy.mock.calls.filter((args) =>
            args.some((arg) => typeof arg === 'string' && arg.toLowerCase().includes('hydrat'))
        )
        expect(hydrationWarnings).toEqual([])

        clientApp.unmount()
    })
})
