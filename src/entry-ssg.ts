// SSG Prerender 入口
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'

import App from './App.vue'
import { registerAppPlugins } from './appPlugins'
import { createAppRouter } from './router'

export async function render(): Promise<string> {
    const app = createSSRApp(App)
    const router = createAppRouter(createMemoryHistory())

    app.use(createPinia())
    registerAppPlugins(app)
    app.use(router)

    // 预渲染首页
    await router.push('/')
    await router.isReady()

    return renderToString(app)
}
