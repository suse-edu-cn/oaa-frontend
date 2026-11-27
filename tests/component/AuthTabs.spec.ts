import { describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import PrimeVue from 'primevue/config'

vi.mock('@/utils/initAuthStore', () => ({ initAuthStore: vi.fn() }))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import AuthView from '@/views/user/auth.vue'

// jsdom 没有 ResizeObserver，PrimeVue TabList 需要
function installResizeObserver() {
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    } as unknown as typeof ResizeObserver
}

async function mountAuthView() {
    installResizeObserver()

    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/auth', component: AuthView }],
    })
    await router.push('/auth')
    await router.isReady()

    const wrapper = mount(AuthView, {
        attachTo: document.body,
        global: { plugins: [createPinia(), router, PrimeVue] },
    })
    await flushPromises()
    return wrapper
}

describe('views/user/auth 登录/注册 Tab', () => {
    it('协议复选框的 id 唯一，label 指向各自面板的控件', async () => {
        const wrapper = await mountAuthView()

        const inputs = wrapper.findAll('input[name="isAccepted"]')
        expect(inputs).toHaveLength(2)

        const ids = inputs.map((input) => input.attributes('id'))
        expect(new Set(ids).size).toBe(2)

        const labels = wrapper.findAll('label[for]').filter((label) => label.text().includes('我已阅读并同意'))
        expect(labels).toHaveLength(2)
        expect(labels[0].attributes('for')).toBe(ids[0])
        expect(labels[1].attributes('for')).toBe(ids[1])
        // 用户协议链接不在 label 内，避免点击查看协议时误勾选复选框
        expect(labels[0].find('a').exists()).toBe(false)
        expect(labels[1].find('a').exists()).toBe(false)

        // 点击注册面板的协议文字，只应勾选注册面板的复选框
        const loginBox = inputs[0].element as HTMLInputElement
        const registerBox = inputs[1].element as HTMLInputElement
        await labels[1].trigger('click')

        expect(registerBox.checked).toBe(true)
        expect(loginBox.checked).toBe(false)
    })
})
