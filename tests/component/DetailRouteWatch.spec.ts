import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/announcement', () => ({ getAnnouncement: vi.fn() }))
vi.mock('@/api/application', () => ({
    getMyApplications: vi.fn(),
    updateApplication: vi.fn(),
    deleteApplication: vi.fn(),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { getAnnouncement } from '@/api/announcement'
import { getMyApplications } from '@/api/application'
import AnnouncementView from '@/views/announcement/view.vue'
import ApplyEditView from '@/views/apply/edit.vue'
import type { AnnouncementDetail, ApiResponse, ApplicationItem } from '@/types'
import { deferred } from '../helpers/deferred'
import { primevueStubs } from '../helpers/primevueStubs'

const getAnnouncementMock = vi.mocked(getAnnouncement)
const getMyApplicationsMock = vi.mocked(getMyApplications)

function makeAnnouncement(id: number, title: string): AnnouncementDetail {
    return {
        announcement_id: id,
        title,
        content: `正文 ${id}`,
        is_active: true,
        department_name: '项目实践部',
        publisher_id: 1,
        publisher_name: '会长',
        publisher_role: '会长',
        published_at: '2026-09-01T10:00:00+08:00',
        created_at: '2026-09-01T09:00:00+08:00',
        updated_at: '2026-09-01T10:00:00+08:00',
    }
}

function makeApplication(id: number, college: string): ApplicationItem {
    return {
        id,
        term_id: 1,
        term_title: '2026 秋季招新',
        type: '招新',
        user_id: 1,
        name: '张三',
        student_id: '24001010101',
        college,
        major_class: '计科 2401',
        gender: '男',
        phone: '13800138000',
        qq: '123456',
        political_status: '共青团员',
        birth_date: '2006-05-01',
        avatar: { uri: 'avatar/a.webp', url: 'https://obj.suseoaa.com/avatar/a.webp' },
        first_choice: { department_id: 1, role_id: 2 },
        second_choice: { department_id: 2, role_id: 3 },
        allow_adjust: true,
        resume: '简历',
        reason: '理由',
        decision: '待定',
        decision_remark: '',
        operator_user_id: 0,
        result: { department_id: 0, role_id: 0 },
        created_at: '2026-09-01T10:00:00+08:00',
        updated_at: '2026-09-01T10:00:00+08:00',
    }
}

describe('详情与编辑页路由参数响应与卸载保护', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        getAnnouncementMock.mockReset()
        getMyApplicationsMock.mockReset()
        document.title = '青蟹'
    })

    it('announcement/view 页内切换 id 时重新拉取并更新标题与正文', async () => {
        getAnnouncementMock
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: makeAnnouncement(1, '第一篇公告') })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: makeAnnouncement(2, '第二篇公告') })

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/announcement/:id', component: AnnouncementView },
                { path: '/404', component: { template: '<div>404</div>' } },
            ],
        })
        await router.push('/announcement/1')
        await router.isReady()

        const wrapper = mount(AnnouncementView, {
            global: {
                plugins: [router],
                stubs: {
                    ...primevueStubs,
                    MarkdownPreview: { props: ['content'], template: '<div class="md">{{ content }}</div>' },
                },
            },
        })
        await flushPromises()

        expect(wrapper.text()).toContain('第一篇公告')
        expect(document.title).toBe('第一篇公告 - 公告详情 - 青蟹')

        await router.push('/announcement/2')
        await flushPromises()

        expect(getAnnouncementMock).toHaveBeenNthCalledWith(2, '2')
        expect(wrapper.text()).toContain('第二篇公告')
        expect(wrapper.text()).toContain('正文 2')
        expect(document.title).toBe('第二篇公告 - 公告详情 - 青蟹')
    })

    it('announcement/view 卸载后晚到的 200 / 404 响应不篡改标题也不劫持跳转', async () => {
        const gate = deferred<ApiResponse<AnnouncementDetail>>()
        getAnnouncementMock.mockReturnValueOnce(gate.promise)

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/announcement/:id', component: AnnouncementView },
                { path: '/404', component: { template: '<div>404</div>' } },
            ],
        })
        const replaceSpy = vi.spyOn(router, 'replace')
        await router.push('/announcement/99')
        await router.isReady()

        const wrapper = mount(AnnouncementView, {
            global: {
                plugins: [router],
                stubs: {
                    ...primevueStubs,
                    MarkdownPreview: { props: ['content'], template: '<div />' },
                },
            },
        })

        // 离开页面并卸载组件
        document.title = '个人中心 - 青蟹'
        wrapper.unmount()

        gate.resolve({ code: 404, message: 'not found', data: null as never })
        await flushPromises()

        expect(document.title).toBe('个人中心 - 青蟹')
        expect(replaceSpy).not.toHaveBeenCalled()
    })

    it('apply/edit 遇到非法 id 直接显示未找到且不请求接口', async () => {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/apply/edit/:id', component: ApplyEditView }],
        })
        await router.push('/apply/edit/invalid')
        await router.isReady()

        const wrapper = mount(ApplyEditView, {
            global: {
                plugins: [router],
                stubs: {
                    ...primevueStubs,
                    ApplicationForm: { props: ['initial'], template: '<div class="form" />' },
                    ConfirmDialog: { template: '<div />' },
                },
            },
        })
        await flushPromises()

        expect(getMyApplicationsMock).not.toHaveBeenCalled()
        expect(wrapper.text()).toContain('未找到该申请')
    })

    it('apply/edit 页内切换 id 时重新加载对应申请数据', async () => {
        getMyApplicationsMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: [makeApplication(1, '计算机学院'), makeApplication(2, '自动化学院')],
        })

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/apply/edit/:id', component: ApplyEditView }],
        })
        await router.push('/apply/edit/1')
        await router.isReady()

        const wrapper = mount(ApplyEditView, {
            global: {
                plugins: [router],
                stubs: {
                    ...primevueStubs,
                    ApplicationForm: {
                        props: ['initial'],
                        template: '<div class="form">{{ initial.college }}</div>',
                    },
                    ConfirmDialog: { template: '<div />' },
                },
            },
        })
        await flushPromises()

        expect(wrapper.get('.form').text()).toBe('计算机学院')

        await router.push('/apply/edit/2')
        await flushPromises()

        expect(wrapper.get('.form').text()).toBe('自动化学院')
    })
})
