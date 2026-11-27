import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

vi.mock('@/api/auth', () => ({
    changePassword: vi.fn(),
    resetPassword: vi.fn(),
    sendVerificationCode: vi.fn(),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { changePassword, resetPassword, sendVerificationCode } from '@/api/auth'
import AuthChangePass from '@/components/AuthChangePass.vue'
import AuthResetPass from '@/components/AuthResetPass.vue'
import setToast from '@/utils/setToast'
import { mountWithPrimeVue } from '../helpers/mount'

const changePasswordMock = vi.mocked(changePassword)
const resetPasswordMock = vi.mocked(resetPassword)
const sendCodeMock = vi.mocked(sendVerificationCode)
const toastMock = vi.mocked(setToast)

describe('components/AuthResetPass & AuthChangePass', () => {
    beforeEach(() => {
        changePasswordMock.mockReset()
        resetPasswordMock.mockReset()
        sendCodeMock.mockReset()
        toastMock.mockReset()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('发送验证码请求返回前组件卸载，不泄漏倒计时定时器也不弹 Toast', async () => {
        vi.useFakeTimers()
        let resolveSend!: (value: { code: number; message: string; data: null }) => void
        sendCodeMock.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveSend = resolve
                })
        )

        const wrapper = mountWithPrimeVue(AuthResetPass, { props: { scene: 0 } })
        await wrapper.get('input[name="account"]').setValue('tester@example.com')
        await wrapper.get('button.send-btn').trigger('click')

        // 请求未返回时卸载组件
        wrapper.unmount()
        resolveSend({ code: 200, message: 'ok', data: null })
        await flushPromises()

        expect(vi.getTimerCount()).toBe(0)
        expect(toastMock).not.toHaveBeenCalled()
    })

    it('发送验证码成功后开启 60s 倒计时，并在组件卸载时清理定时器', async () => {
        vi.useFakeTimers()
        sendCodeMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const wrapper = mountWithPrimeVue(AuthResetPass, { props: { scene: 0 } })
        await wrapper.get('input[name="account"]').setValue('tester@example.com')
        await wrapper.get('button.send-btn').trigger('click')
        await flushPromises()

        expect(toastMock).toHaveBeenCalledWith('success', '验证码已发送', '请前往账号绑定的邮箱查收')
        expect(wrapper.get('button.send-btn').text()).toBe('60s 后重发')
        expect(vi.getTimerCount()).toBe(1)

        vi.advanceTimersByTime(1000)
        await flushPromises()
        expect(wrapper.get('button.send-btn').text()).toBe('59s 后重发')

        wrapper.unmount()
        expect(vi.getTimerCount()).toBe(0)
    })

    it('AuthResetPass 区分 switchMode（点击返回）与 success（重置成功）事件', async () => {
        resetPasswordMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const wrapper = mountWithPrimeVue(AuthResetPass, { props: { scene: 0 } })

        await wrapper.get('button.link').trigger('click')
        expect(wrapper.emitted('switchMode')).toHaveLength(1)
        expect(wrapper.emitted('success')).toBeUndefined()

        await wrapper.get('input[name="account"]').setValue('tester')
        await wrapper.get('input[name="code"]').setValue('123456')
        await wrapper.get('input[name="password"]').setValue('Pass1234')
        await wrapper.get('input[name="confirmPassword"]').setValue('Pass1234')
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(resetPasswordMock).toHaveBeenCalledWith({
            account: 'tester',
            code: '123456',
            password: 'Pass1234',
        })
        expect(wrapper.emitted('success')).toHaveLength(1)
        expect(wrapper.emitted('switchMode')).toHaveLength(1)
    })

    it('AuthChangePass 弹窗内切换重置密码：点返回切回修改表单，重置成功则发出 success 关闭弹窗', async () => {
        resetPasswordMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const wrapper = mountWithPrimeVue(AuthChangePass)

        // 切到重置密码流程
        await wrapper.get('button.link').trigger('click')
        expect(wrapper.find('input[name="code"]').exists()).toBe(true)

        // 点“返回修改密码”仅切回修改表单，不触发外层关闭
        await wrapper.get('button.link').trigger('click')
        expect(wrapper.find('input[name="oldPassword"]').exists()).toBe(true)
        expect(wrapper.emitted('success')).toBeUndefined()

        // 再次切到重置密码并提交成功，应发出 success 关闭外层弹窗并复位回修改模式
        await wrapper.get('button.link').trigger('click')
        await wrapper.get('input[name="account"]').setValue('tester')
        await wrapper.get('input[name="code"]').setValue('654321')
        await wrapper.get('input[name="password"]').setValue('NewPass123')
        await wrapper.get('input[name="confirmPassword"]').setValue('NewPass123')
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(wrapper.emitted('success')).toHaveLength(1)
        expect(wrapper.find('input[name="oldPassword"]').exists()).toBe(true)
    })

    it('发码与重置密码前对账号和验证码做 trim，纯空格账号拒绝发码', async () => {
        sendCodeMock.mockResolvedValue({ code: 200, message: 'ok', data: null })
        resetPasswordMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const wrapper = mountWithPrimeVue(AuthResetPass, { props: { scene: 0 } })
        await wrapper.get('input[name="account"]').setValue('   ')
        await wrapper.get('button.send-btn').trigger('click')
        await flushPromises()
        expect(sendCodeMock).not.toHaveBeenCalled()

        await wrapper.get('input[name="account"]').setValue('  tester@example.com  ')
        await wrapper.get('button.send-btn').trigger('click')
        await flushPromises()
        expect(sendCodeMock).toHaveBeenCalledWith({ account: 'tester@example.com', scene: 'reset_password' })

        await wrapper.get('input[name="code"]').setValue(' 123456 ')
        await wrapper.get('input[name="password"]').setValue(' Pass1234 ')
        await wrapper.get('input[name="confirmPassword"]').setValue(' Pass1234 ')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(resetPasswordMock).toHaveBeenCalledWith({
            account: 'tester@example.com',
            code: '123456',
            password: ' Pass1234 ',
        })
    })

    it('AuthChangePass 修改密码成功发出 success，失败提示错误且不关闭弹窗', async () => {
        changePasswordMock
            .mockResolvedValueOnce({ code: 400, message: '原密码错误', data: null })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: null })

        const wrapper = mountWithPrimeVue(AuthChangePass)
        await wrapper.get('input[name="oldPassword"]').setValue('WrongOld1')
        await wrapper.get('input[name="newPassword"]').setValue('NewPass123')
        await wrapper.get('input[name="confirmPassword"]').setValue('NewPass123')
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(changePasswordMock).toHaveBeenCalledWith({
            old_password: 'WrongOld1',
            new_password: 'NewPass123',
        })
        expect(toastMock).toHaveBeenCalledWith('error', '修改失败', '原密码错误')
        expect(wrapper.emitted('success')).toBeUndefined()

        await wrapper.get('input[name="oldPassword"]').setValue('RightOld1')
        await wrapper.get('form').trigger('submit')
        await flushPromises()

        expect(toastMock).toHaveBeenCalledWith('success', '密码修改成功', '请使用新密码重新登录')
        expect(wrapper.emitted('success')).toHaveLength(1)
    })
})
