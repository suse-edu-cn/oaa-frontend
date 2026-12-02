import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/announcement', () => ({
    getAnnouncementList: vi.fn().mockResolvedValue({ code: 200, message: 'ok', data: [] }),
}))
vi.mock('@/api/application', () => ({
    getMyApplications: vi.fn().mockResolvedValue({ code: 200, message: 'ok', data: [] }),
}))
vi.mock('@/api/org', () => ({
    getDepartmentList: vi.fn().mockResolvedValue({ code: 200, message: 'ok', data: [] }),
    getRoleList: vi.fn().mockResolvedValue({ code: 200, message: 'ok', data: [] }),
}))
vi.mock('@/api/term', () => ({ getTermList: vi.fn().mockResolvedValue({ code: 200, message: 'ok', data: [] }) }))
vi.mock('@/utils/initAuthStore', () => ({ initAuthStore: vi.fn() }))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import ApplicationCard from '@/components/ApplicationCard.vue'
import Drawer from '@/layouts/Drawer.vue'
import { useAuthStore } from '@/stores/auth'
import ApplyIndex from '@/views/apply/index.vue'
import HomeView from '@/views/home/index.vue'
import UserIndex from '@/views/user/index.vue'
import { setAuthCookies } from '../helpers/auth'
import { makeUser } from '../helpers/factories'
import { mountWithPrimeVue } from '../helpers/mount'
import { primevueStubs } from '../helpers/primevueStubs'
import type { ApplicationItem } from '@/types'

const MenuStub = defineComponent({
    name: 'DrawerMenuStub',
    props: { model: Array },
    setup(_, { slots }) {
        return () =>
            h('div', { class: 'p-menu drawer' }, [
                slots.start ? slots.start() : null,
                h('ul', { class: 'p-menu-list' }),
            ])
    },
})

function makeApplication(): ApplicationItem {
    return {
        id: 1,
        term_id: 1,
        term_title: '2026 秋季招新',
        type: '招新',
        user_id: 1,
        name: '测试用户',
        gender: '男',
        avatar: { uri: '', url: '' },
        student_id: '20260001',
        college: '计算机学院',
        major_class: '计科241',
        political_status: '共青团员',
        birth_date: '2006-01-05',
        qq: '123456789',
        phone: '13800138000',
        first_choice: { department_id: 1, role_id: 1 },
        second_choice: { department_id: 2, role_id: 2 },
        allow_adjust: true,
        resume: '简历',
        reason: '理由',
        decision: '待定',
        result: { department_id: 0, role_id: 0 },
        operator_user_id: 0,
        decision_remark: '',
        created_at: '2026-09-10T10:00:00+08:00',
        updated_at: '2026-09-10T10:00:00+08:00',
    }
}

afterEach(() => {
    document.body.innerHTML = ''
})

describe('P3-1 次要可访问性与 HTML 语义', () => {
    it('首页仅包含一个 h1 标题，且完整包含 Let’s Build Here', () => {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: HomeView },
                { path: '/auth', component: { template: '<div />' } },
            ],
        })
        const wrapper = mount(HomeView, { global: { plugins: [router] } })

        const headings = wrapper.findAll('h1')
        expect(headings).toHaveLength(1)
        expect(headings[0].text()).toContain("Let's")
        expect(headings[0].text()).toContain('Build')
        expect(headings[0].text()).toContain('Here')
    })

    it('user/index 与 apply/index 不存在 <a><button> 非法嵌套', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        setAuthCookies()
        const authStore = useAuthStore()
        authStore.hydrate()
        authStore.setUserInfo(makeUser())
        authStore.markReady()

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/user', component: UserIndex },
                { path: '/user/edit', component: { template: '<div />' } },
                { path: '/announcement/list', component: { template: '<div />' } },
                { path: '/apply', component: ApplyIndex },
                { path: '/apply/new', component: { template: '<div />' } },
            ],
        })
        await router.push('/user')
        await router.isReady()

        const userWrapper = mount(UserIndex, { global: { plugins: [pinia, router], stubs: primevueStubs } })
        await flushPromises()
        expect(userWrapper.findAll('a button')).toHaveLength(0)
        expect(userWrapper.find('a[href="/user/edit"]').exists()).toBe(true)

        await router.push('/apply')
        const applyWrapper = mount(ApplyIndex, { global: { plugins: [pinia, router], stubs: primevueStubs } })
        await flushPromises()
        expect(applyWrapper.findAll('a button')).toHaveLength(0)
        expect(applyWrapper.find('a[href="/apply/new"]').exists()).toBe(true)
    })

    it('ApplicationCard 状态说明按钮支持键盘 focus/blur 触发 tooltip 并关联描述文本', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)

        const wrapper = mountWithPrimeVue(ApplicationCard, {
            props: { application: makeApplication(), reviewMode: false },
            global: {
                plugins: [pinia],
                stubs: { ...primevueStubs, 'router-link': true },
                directives: { tooltip: () => {} },
            },
        })

        const infoBtn = wrapper.get('button.status-info')
        expect(infoBtn.attributes('aria-label')).toBe('录取状态说明')
        const descId = infoBtn.attributes('aria-describedby')
        expect(descId).toBeTruthy()
        expect(wrapper.get(`#${descId}`).text()).toContain('待定')

        const events: string[] = []
        infoBtn.element.addEventListener('mouseenter', () => events.push('mouseenter'))
        infoBtn.element.addEventListener('mouseleave', () => events.push('mouseleave'))

        await infoBtn.trigger('focus')
        await infoBtn.trigger('blur')
        expect(events).toEqual(['mouseenter', 'mouseleave'])
    })

    it('Drawer 移动端展开时聚焦关闭按钮、按 Esc 关闭并恢复原焦点', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/user', component: { template: '<div />' } },
                { path: '/user/edit', component: { template: '<div />' } },
                { path: '/announcement/list', component: { template: '<div />' } },
                { path: '/manage/users', component: { template: '<div />' } },
                { path: '/manage/org', component: { template: '<div />' } },
                { path: '/manage/term', component: { template: '<div />' } },
                { path: '/manage/app', component: { template: '<div />' } },
                { path: '/apply', component: { template: '<div />' } },
                { path: '/apply/review', component: { template: '<div />' } },
                { path: '/apply/staff', component: { template: '<div />' } },
                { path: '/settings', component: { template: '<div />' } },
            ],
        })
        await router.push('/user')
        await router.isReady()

        const trigger = document.createElement('button')
        trigger.textContent = '打开菜单'
        document.body.appendChild(trigger)
        trigger.focus()

        const wrapper = mount(Drawer, {
            attachTo: document.body,
            props: { mobileOpen: false },
            global: {
                plugins: [pinia, router],
                stubs: { Menu: MenuStub },
            },
        })

        await wrapper.setProps({ mobileOpen: true })
        await nextTick()
        const closeBtn = wrapper.get('button.close').element
        expect(document.activeElement).toBe(closeBtn)

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(wrapper.emitted('close')).toHaveLength(1)

        await wrapper.setProps({ mobileOpen: false })
        await nextTick()
        expect(document.activeElement).toBe(trigger)

        wrapper.unmount()
    })
})
