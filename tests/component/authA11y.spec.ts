import { describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/auth', () => ({
    login: vi.fn(),
    register: vi.fn(),
    sendVerificationCode: vi.fn(),
    resetPassword: vi.fn(),
    changePassword: vi.fn(),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import AuthChangePass from '@/components/AuthChangePass.vue'
import AuthLogin from '@/components/AuthLogin.vue'
import AuthRegister from '@/components/AuthRegister.vue'
import AuthResetPass from '@/components/AuthResetPass.vue'

import { mountWithPrimeVue } from '../helpers/mount'

// AuthLogin 会 useRouter，装上内存路由避免注入告警
function makeRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/', component: { template: '<div />' } }],
    })
}

function mountAuth(component: Parameters<typeof mountWithPrimeVue>[0]) {
    return mountWithPrimeVue(component, {
        global: { plugins: [createPinia(), makeRouter()] },
    })
}

/** 每个 label 的 for 都必须指向当前组件里真实存在的控件 */
function expectLabelsResolve(wrapper: ReturnType<typeof mountAuth>, expected: number) {
    const labels = wrapper.findAll('label[for]')
    expect(labels).toHaveLength(expected)

    for (const label of labels) {
        const id = label.attributes('for')!
        expect(wrapper.find(`[id="${id}"]`).exists(), `label for="${id}" 缺少对应控件`).toBe(true)
    }
}

/** 每个非复选框输入框都必须通过 aria-describedby 指向存在的错误提示元素 */
function expectInputsDescribeError(wrapper: ReturnType<typeof mountAuth>, expected: number) {
    const inputs = wrapper.findAll('input:not([type="checkbox"])')
    expect(inputs).toHaveLength(expected)

    for (const input of inputs) {
        const describedBy = input.attributes('aria-describedby')
        expect(describedBy, `input[name="${input.attributes('name')}"] 缺少 aria-describedby`).toBeTruthy()
        expect(wrapper.find(`[id="${describedBy}"]`).exists(), `aria-describedby="${describedBy}" 无对应错误提示`).toBe(
            true
        )
        expect(input.attributes('aria-invalid')).toBeDefined()
    }
}

describe('认证表单的可访问性', () => {
    it('登录表单的 label、错误提示关联及按钮语义完整', () => {
        const wrapper = mountAuth(AuthLogin)
        expectLabelsResolve(wrapper, 3)
        expectInputsDescribeError(wrapper, 2)
        expect(wrapper.find('p.link').exists()).toBe(false)
        expect(wrapper.get('button.link').attributes('type')).toBe('button')
    })

    it('注册表单的 label 与全部输入框错误提示关联完整', () => {
        const wrapper = mountAuth(AuthRegister)
        expectLabelsResolve(wrapper, 7)
        expectInputsDescribeError(wrapper, 6)
    })

    it('重置密码表单的 label、错误提示关联及按钮语义完整', () => {
        const wrapper = mountAuth(AuthResetPass)
        expectLabelsResolve(wrapper, 4)
        expectInputsDescribeError(wrapper, 4)
        expect(wrapper.find('p.link').exists()).toBe(false)
        expect(wrapper.get('button.link').attributes('type')).toBe('button')
    })

    it('修改密码表单的 label、错误提示关联及按钮语义完整', () => {
        const wrapper = mountAuth(AuthChangePass)
        expectLabelsResolve(wrapper, 3)
        expectInputsDescribeError(wrapper, 3)
        expect(wrapper.find('p.link').exists()).toBe(false)
        expect(wrapper.get('button.link').attributes('type')).toBe('button')
    })
})
