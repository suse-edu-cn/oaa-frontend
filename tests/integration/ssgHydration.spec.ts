import { createPinia } from 'pinia'
import { createSSRApp } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from '@/App.vue'
import { registerAppPlugins, shouldHydrateHome } from '@/appPlugins'
import { render } from '@/entry-ssg'
import { createAppRouter } from '@/router'

afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
})

describe('SSG 首页水合一致性', () => {
    it('真实 entry-ssg 产物可由 createSSRApp + 真实路由无警告原地水合，且复用原有主节点', async () => {
        const html = await render()

        const container = document.createElement('div')
        container.id = 'app'
        container.innerHTML = html
        document.body.appendChild(container)

        const preRenderedMain = container.querySelector('main')
        expect(preRenderedMain).not.toBeNull()

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

        const clientApp = createSSRApp(App)
        const clientRouter = createAppRouter(createMemoryHistory())
        clientApp.use(createPinia())
        registerAppPlugins(clientApp)
        clientApp.use(clientRouter)
        await clientRouter.push('/')
        await clientRouter.isReady()
        clientApp.mount(container)

        expect(container.querySelector('main')).toBe(preRenderedMain)
        const hydrationWarnings = warnSpy.mock.calls.filter((args) =>
            args.some((arg) => typeof arg === 'string' && arg.toLowerCase().includes('hydrat'))
        )
        expect(hydrationWarnings).toEqual([])

        clientApp.unmount()
    })

    it('仅在未登录访问 "/" 且 #app 有预渲染子节点时启用水合，/index.html 不触发水合且路由重定向至 "/"', async () => {
        const populated = document.createElement('div')
        populated.innerHTML = '<main></main>'
        const empty = document.createElement('div')

        expect(shouldHydrateHome('/', false, populated)).toBe(true)
        expect(shouldHydrateHome('/index.html', false, populated)).toBe(false)
        expect(shouldHydrateHome('/', true, populated)).toBe(false)
        expect(shouldHydrateHome('/', false, empty)).toBe(false)
        expect(shouldHydrateHome('/user', false, populated)).toBe(false)

        const router = createAppRouter(createMemoryHistory())
        createSSRApp(App).use(createPinia()).use(router)
        await router.push('/index.html')
        await router.isReady()
        expect(router.currentRoute.value.path).toBe('/')
    })
})
