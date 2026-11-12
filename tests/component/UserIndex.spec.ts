import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/announcement', () => ({ getAnnouncementList: vi.fn() }))
vi.mock('@/utils/initAuthStore', () => ({ initAuthStore: vi.fn() }))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { getAnnouncementList } from '@/api/announcement'
import { useAuthStore } from '@/stores/auth'
import UserIndex from '@/views/user/index.vue'
import { setAuthCookies } from '../helpers/auth'
import { makeUser } from '../helpers/factories'
import { primevueStubs } from '../helpers/primevueStubs'

const listMock = vi.mocked(getAnnouncementList)
const FALLBACK_AVATAR = `${import.meta.env.BASE_URL}oaa.svg`

async function mountView(avatar: { uri: string; url: string }) {
    const pinia = createPinia()
    setActivePinia(pinia)
    setAuthCookies()
    const authStore = useAuthStore()
    authStore.hydrate()
    authStore.setUserInfo(makeUser({ avatar }))
    authStore.markReady()

    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/user', component: UserIndex },
            { path: '/user/edit', component: { template: '<div />' } },
            { path: '/announcement/list', component: { template: '<div />' } },
            { path: '/auth', component: { template: '<div />' } },
        ],
    })
    await router.push('/user')
    await router.isReady()

    const wrapper = mount(UserIndex, {
        global: { plugins: [pinia, router], stubs: primevueStubs },
    })
    await flushPromises()
    return wrapper
}

describe('views/user/index 头像回退', () => {
    beforeEach(() => {
        listMock.mockReset()
        listMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
    })

    it('头像为空时使用 oaa.svg', async () => {
        const wrapper = await mountView({ uri: '', url: '' })

        expect(wrapper.get('img[alt="用户头像"]').attributes('src')).toBe(FALLBACK_AVATAR)
    })

    it('头像加载失败时回退到 oaa.svg', async () => {
        const wrapper = await mountView({ uri: 'oss://avatar.png', url: 'https://example.com/avatar.png' })
        const img = wrapper.get('img[alt="用户头像"]')
        expect(img.attributes('src')).toBe('https://example.com/avatar.png')

        await img.trigger('error')

        expect(wrapper.get('img[alt="用户头像"]').attributes('src')).toBe(FALLBACK_AVATAR)
    })

    it('头像正常时使用头像地址', async () => {
        const wrapper = await mountView({ uri: 'oss://avatar.png', url: 'https://example.com/avatar.png' })

        expect(wrapper.get('img[alt="用户头像"]').attributes('src')).toBe('https://example.com/avatar.png')
    })
})
