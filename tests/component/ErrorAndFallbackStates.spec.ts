import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/application', () => ({
    deleteApplication: vi.fn(),
    getMyApplications: vi.fn(),
    updateApplication: vi.fn(),
}))
vi.mock('@/api/announcement', () => ({
    getAnnouncementList: vi.fn(),
}))
vi.mock('@/api/oauth', () => ({
    getOAuthClientPublic: vi.fn(),
}))
vi.mock('@/api/user', () => ({
    updateCurrentUser: vi.fn(),
}))
vi.mock('@/utils/initAuthStore', () => ({
    initAuthStore: vi.fn(),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { getAnnouncementList } from '@/api/announcement'
import { getMyApplications } from '@/api/application'
import { getOAuthClientPublic } from '@/api/oauth'
import { useAuthStore } from '@/stores/auth'
import { initAuthStore } from '@/utils/initAuthStore'
import setToast from '@/utils/setToast'
import ApplyEdit from '@/views/apply/edit.vue'
import Error403 from '@/views/error/403.vue'
import UserEdit from '@/views/user/edit.vue'
import UserIndex from '@/views/user/index.vue'
import OAuthView from '@/views/user/oauth.vue'
import { setAuthCookies } from '../helpers/auth'
import { makeUser } from '../helpers/factories'
import { primevueStubs } from '../helpers/primevueStubs'

const getMyAppsMock = vi.mocked(getMyApplications)
const getAnnouncementsMock = vi.mocked(getAnnouncementList)
const getOAuthClientMock = vi.mocked(getOAuthClientPublic)
const initAuthMock = vi.mocked(initAuthStore)
const toastMock = vi.mocked(setToast)

function setupSessionWithoutUser() {
    const pinia = createPinia()
    setActivePinia(pinia)
    setAuthCookies()
    const authStore = useAuthStore()
    authStore.hydrate()
    authStore.markReady()
    return { pinia, authStore }
}

describe('P2-6 错误态区分与返回兜底', () => {
    beforeEach(() => {
        getMyAppsMock.mockReset()
        getAnnouncementsMock.mockReset()
        getOAuthClientMock.mockReset()
        initAuthMock.mockReset()
        toastMock.mockReset()
        getAnnouncementsMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('apply/edit 接口异常时展示加载失败与重试按钮，不误报未找到申请', async () => {
        getMyAppsMock
            .mockResolvedValueOnce({ code: 500, message: '服务器繁忙', data: null as never })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [] })

        const pinia = createPinia()
        setActivePinia(pinia)
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/apply/edit/:id', component: ApplyEdit },
                { path: '/apply', component: { template: '<div />' } },
            ],
        })
        await router.push('/apply/edit/12')
        await router.isReady()

        const wrapper = mount(ApplyEdit, {
            global: {
                plugins: [pinia, router],
                stubs: {
                    ...primevueStubs,
                    ApplicationForm: { template: '<div />' },
                    ConfirmDialog: { template: '<div />' },
                },
            },
        })
        await flushPromises()

        expect(wrapper.text()).toContain('获取申请信息失败，请稍后重试')
        expect(wrapper.text()).not.toContain('未找到该申请，可能已被删除')

        const retryBtn = wrapper.findAll('button').find((button) => button.text() === '重新加载')!
        await retryBtn.trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain('未找到该申请，可能已被删除')
    })

    it('user/edit 与 user/index 持有会话但 /user/me 失败时不误踢登录页，支持重试恢复', async () => {
        const { pinia, authStore } = setupSessionWithoutUser()
        initAuthMock.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => {
            authStore.setUserInfo(makeUser({ username: 'recovered' }))
        })

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/user/edit', component: UserEdit },
                { path: '/user', component: UserIndex },
                { path: '/auth', component: { template: '<div />' } },
                { path: '/announcement/list', component: { template: '<div />' } },
            ],
        })
        await router.push('/user/edit')
        await router.isReady()

        const editWrapper = mount(UserEdit, {
            global: {
                plugins: [pinia, router],
                stubs: {
                    ...primevueStubs,
                    AuthChangePass: { template: '<div />' },
                    ImageUploader: { template: '<div />' },
                },
            },
        })
        await flushPromises()

        expect(router.currentRoute.value.path).toBe('/user/edit')
        expect(toastMock).not.toHaveBeenCalledWith('error', '获取用户信息失败', '当前尚未登录！')
        expect(editWrapper.text()).toContain('获取用户信息失败，请稍后重试')

        const retryEdit = editWrapper.findAll('button').find((button) => button.text() === '重新加载')!
        await retryEdit.trigger('click')
        await flushPromises()
        expect(editWrapper.find<HTMLInputElement>('input[name="username"]').element.value).toBe('recovered')

        // 再验证 user/index
        authStore.userInfo = null
        initAuthMock.mockResolvedValueOnce(undefined)
        await router.push('/user')
        const indexWrapper = mount(UserIndex, {
            global: { plugins: [pinia, router], stubs: primevueStubs },
        })
        await flushPromises()

        expect(router.currentRoute.value.path).toBe('/user')
        expect(indexWrapper.text()).toContain('用户信息加载失败')
    })

    it('user/oauth 持有会话但 /user/me 失败时不踢回登录页，且新标签页无历史时返回兜底到 /user', async () => {
        const { pinia, authStore } = setupSessionWithoutUser()
        initAuthMock.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => {
            authStore.setUserInfo(makeUser({ username: 'tester' }))
        })
        getOAuthClientMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: { client_id: 'app1', client_name: '测试应用', scopes: [] },
        })

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/user/oauth', component: OAuthView },
                { path: '/user', component: { template: '<div />' } },
                { path: '/auth', component: { template: '<div />' } },
            ],
        })
        await router.push('/user/oauth?client_id=app1')
        await router.isReady()

        const wrapper = mount(OAuthView, {
            global: { plugins: [pinia, router], stubs: primevueStubs },
        })
        await flushPromises()

        expect(router.currentRoute.value.path).toBe('/user/oauth')
        expect(wrapper.get('[role="alert"]').text()).toContain('获取当前登录账号信息失败')

        // 点击重试后恢复并拉取应用信息
        const retryBtn = wrapper.findAll('button').find((button) => button.text() === '重试')!
        await retryBtn.trigger('click')
        await flushPromises()
        expect(getOAuthClientMock).toHaveBeenCalledWith('app1')
        expect(wrapper.text()).toContain('测试应用')

        // 模拟新标签页（history.length === 1），点击拒绝应兜底到 /user
        vi.spyOn(window.history, 'length', 'get').mockReturnValue(1)
        const rejectBtn = wrapper.findAll('button').find((button) => button.text() === '拒绝')!
        await rejectBtn.trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.path).toBe('/user')
    })

    it('403 页上一条历史为无权限路由时兜底回 /user，避免返回死循环', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        setAuthCookies()
        const authStore = useAuthStore()
        authStore.hydrate()
        authStore.setUserInfo(makeUser({ role_level: 20 }))
        authStore.markReady()

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                { path: '/user', component: { template: '<div />' } },
                { path: '/manage/users', component: { template: '<div />' }, meta: { level: 80 } },
                { path: '/403', component: Error403 },
            ],
        })
        await router.push('/403')
        await router.isReady()

        const backSpy = vi.spyOn(router, 'back')
        vi.spyOn(window.history, 'length', 'get').mockReturnValue(2)
        vi.spyOn(window.history, 'state', 'get').mockReturnValue({ back: '/manage/users' })

        const wrapper = mount(Error403, {
            global: { plugins: [pinia, router], stubs: primevueStubs },
        })
        const backBtn = wrapper.findAll('button').find((button) => button.text() === '返回上一页')!
        await backBtn.trigger('click')
        await flushPromises()

        expect(backSpy).not.toHaveBeenCalled()
        expect(router.currentRoute.value.path).toBe('/user')
    })
})
