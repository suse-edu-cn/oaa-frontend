import { createApp, createSSRApp } from 'vue'
import { createPinia } from 'pinia'
import router from '@/router'
import { registerAppPlugins, shouldHydrateHome } from '@/appPlugins'
import { initAuthStore } from '@/utils/initAuthStore'
import { registerServiceWorker } from '@/utils/pwa'
import { configureRequestAuth } from '@/utils/request'
import { readSession } from '@/utils/session'
import setToast from '@/utils/setToast'
import { useSettingsStore } from '@/stores/settings'

import App from './App.vue'

const mountTarget = document.getElementById('app')
const shouldHydrate = shouldHydrateHome(window.location.pathname, Boolean(readSession().token), mountTarget)

const app = shouldHydrate ? createSSRApp(App) : createApp(App)
const pinia = createPinia()

// 请求层不直接依赖 router，由入口注入跳转与提示，避免模块循环
configureRequestAuth({
    getCurrentRoute: () => router.currentRoute.value,
    redirectToAuth: () => {
        const current = router.currentRoute.value
        // 保留当前地址，登录后回到原页面（如 OAuth 授权页）
        const location = current.path === '/auth' ? '/auth' : { path: '/auth', query: { redirect: current.fullPath } }
        void router.push(location)
    },
    notify: (summary, detail) => setToast('error', summary, detail),
})

app.use(pinia)
app.use(router)
registerAppPlugins(app)

useSettingsStore(pinia)
initAuthStore()

if (import.meta.env.PROD) registerServiceWorker()

if (shouldHydrate) {
    // 等待路由就绪后再水合，确保 <RouterView> 与预渲染首页节点树一致
    void router.isReady().then(() => {
        app.mount('#app')
    })
} else {
    app.mount('#app')
}

console.log(
    `%coaa-frontend%cv${__BUILD_INFO__.version}`,
    'background-color: #10b981; color: #fff; padding: 5px 9px; margin: 4px 0; border-radius: 4px 0 0 4px; font-size: 14px; font-family: "JetBrains Mono", monospace;',
    'background-color: #607d8b; color: #fff; padding: 5px 9px; margin: 4px 0; border-radius: 0 4px 4px 0; font-size: 14px; font-family: "JetBrains Mono", monospace;'
)
console.log('人心中每个微小的改变，都足以在一生的尺度上产生巨浪。')
