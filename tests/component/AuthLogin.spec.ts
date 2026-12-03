import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/auth', () => ({ login: vi.fn() }))
vi.mock('@/utils/initAuthStore', () => ({ initAuthStore: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { login } from '@/api/auth'
import AuthLogin from '@/components/AuthLogin.vue'
import { useAuthStore } from '@/stores/auth'
import { initAuthStore } from '@/utils/initAuthStore'
import setToast from '@/utils/setToast'
import { mountWithPrimeVue } from '../helpers/mount'

const loginMock = vi.mocked(login)
const initAuthMock = vi.mocked(initAuthStore)
const toastMock = vi.mocked(setToast)

async function mountLogin(path = '/auth') {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/auth', component: { template: '<div />' } },
            { path: '/user', component: { template: '<div />' } },
            { path: '/apply', component: { template: '<div />' } },
        ],
    })
    await router.push(path)
    await router.isReady()

    const wrapper = mountWithPrimeVue(AuthLogin, {
        global: { plugins: [pinia, router] },
    })
    return { wrapper, router }
}

function dialogButton(wrapper: Awaited<ReturnType<typeof mountLogin>>['wrapper'], label: string) {
    return wrapper
        .get('[data-testid="dialog"]')
        .findAll('button')
        .find((button) => button.text() === label)!
}

describe('components/AuthLogin', () => {
    beforeEach(() => {
        loginMock.mockReset()
        initAuthMock.mockClear()
        toastMock.mockReset()
    })

    it('未勾选用户协议时弹出确认弹窗，点“不同意”仅关闭弹窗不登录', async () => {
        const { wrapper } = await mountLogin()

        await wrapper.get('input[name="account"]').setValue('tester')
        await wrapper.get('input[name="password"]').setValue('secret123')
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(loginMock).not.toHaveBeenCalled()
        expect(wrapper.find('[data-testid="dialog"]').exists()).toBe(true)
        expect(wrapper.get('[data-testid="dialog"]').text()).toContain('是否已阅读并同意《用户协议》？')

        await dialogButton(wrapper, '不同意').trigger('click')
        await flushPromises()

        expect(wrapper.find('[data-testid="dialog"]').exists()).toBe(false)
        expect((wrapper.get('input[name="isAccepted"]').element as HTMLInputElement).checked).toBe(false)
        expect(loginMock).not.toHaveBeenCalled()
    })

    it('弹窗点击“同意”后自动勾选协议、关闭弹窗并开始登录流程', async () => {
        loginMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: { token: 'new-token', refresh_token: 'new-refresh' },
        })
        const { wrapper, router } = await mountLogin('/auth?redirect=%2Fapply')
        const replaceSpy = vi.spyOn(router, 'replace')

        await wrapper.get('input[name="account"]').setValue('tester')
        await wrapper.get('input[name="password"]').setValue('secret123')
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        await dialogButton(wrapper, '同意').trigger('click')
        await flushPromises()

        expect(wrapper.find('[data-testid="dialog"]').exists()).toBe(false)
        expect((wrapper.get('input[name="isAccepted"]').element as HTMLInputElement).checked).toBe(true)
        expect(loginMock).toHaveBeenCalledTimes(1)
        expect(useAuthStore().token).toBe('new-token')
        expect(replaceSpy).toHaveBeenCalledWith('/apply')
        expect(router.currentRoute.value.fullPath).toBe('/apply')
    })

    it('账号或密码为空时不弹出用户协议确认弹窗', async () => {
        const { wrapper } = await mountLogin()

        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(wrapper.find('[data-testid="dialog"]').exists()).toBe(false)
        expect(loginMock).not.toHaveBeenCalled()
    })

    it('已勾选协议时直接登录并忽略外部开放重定向参数', async () => {
        loginMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: { token: 'new-token', refresh_token: 'new-refresh' },
        })
        const { wrapper, router } = await mountLogin('/auth?redirect=https%3A%2F%2Fevil.example')

        await wrapper.get('input[name="account"]').setValue('tester')
        await wrapper.get('input[name="password"]').setValue('secret123')
        await wrapper.get('input[name="isAccepted"]').setValue(true)
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(wrapper.find('[data-testid="dialog"]').exists()).toBe(false)
        expect(router.currentRoute.value.fullPath).toBe('/user')
    })

    it('登录失败时弹出错误 Toast 且不跳转', async () => {
        loginMock.mockResolvedValue({ code: 401, message: '账号或密码错误', data: null as never })
        const { wrapper, router } = await mountLogin('/auth')

        await wrapper.get('input[name="account"]').setValue('tester')
        await wrapper.get('input[name="password"]').setValue('wrong')
        await wrapper.get('input[name="isAccepted"]').setValue(true)
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(toastMock).toHaveBeenCalledWith('error', '登录失败', '账号或密码错误')
        expect(router.currentRoute.value.path).toBe('/auth')
    })

    it('账号纯空格拦截提交，首尾空白在提交前 trim 且保留密码空格；协议链接指向 OSS 新标签页', async () => {
        loginMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: { token: 'new-token', refresh_token: 'new-refresh' },
        })
        const { wrapper } = await mountLogin('/auth')

        const link = wrapper.get('a')
        expect(link.attributes('href')).toBe('https://obj.suseoaa.com/oaa-fe/user-agreement/index.html')
        expect(link.attributes('target')).toBe('_blank')
        expect(link.attributes('rel')).toBe('noopener noreferrer')
        expect(link.element.closest('label')).toBeNull()

        await wrapper.get('input[name="account"]').setValue('   ')
        await wrapper.get('input[name="password"]').setValue(' secret ')
        await wrapper.get('input[name="isAccepted"]').setValue(true)
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(loginMock).not.toHaveBeenCalled()

        await wrapper.get('input[name="account"]').setValue('  tester  ')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(loginMock).toHaveBeenCalledWith(
            expect.objectContaining({
                account: 'tester',
                password: ' secret ',
            })
        )
    })
})
