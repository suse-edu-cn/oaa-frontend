import PrimeVue from 'primevue/config'
import { Tooltip } from 'primevue'
import Aura from '@primeuix/themes/aura'
import ToastService from 'primevue/toastservice'

import { primevueZhCN } from '@/utils/primevueLocale'

import type { App } from 'vue'

/**
 * main.ts 与 SSG 共用的全局插件注册，
 * 避免两端新增 PrimeVue 插件、指令或主题配置时出现漂移。
 */
export function registerAppPlugins(app: App): void {
    app.use(PrimeVue, {
        locale: primevueZhCN,
        theme: {
            preset: Aura,
            options: {
                // 由 html.p-dark 控制深色，便于在跟随系统之外支持手动切换
                darkModeSelector: '.p-dark',
            },
        },
    })
    app.directive('tooltip', Tooltip)
    app.use(ToastService)
}

/**
 * 仅在未登录访问预渲染首页 '/' 且 #app 存在预渲染 DOM 时原地水合
 * /index.html 等非 '/' 路径与已登录首页均走客户端重建，避免水合错配
 */
export function shouldHydrateHome(pathname: string, hasStoredSession: boolean, mountTarget: Element | null): boolean {
    return Boolean(pathname === '/' && !hasStoredSession && mountTarget?.hasChildNodes())
}
