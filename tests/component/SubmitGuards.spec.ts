import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/application', () => ({
    createApplication: vi.fn(),
    deleteApplication: vi.fn(),
    getMyApplications: vi.fn(),
    updateApplication: vi.fn(),
}))
vi.mock('@/api/announcement', () => ({
    createAnnouncement: vi.fn(),
    publishAnnouncement: vi.fn(),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { createAnnouncement } from '@/api/announcement'
import { createApplication, deleteApplication, getMyApplications, updateApplication } from '@/api/application'
import { useOrgStore } from '@/stores/org'
import AnnouncementNew from '@/views/announcement/new.vue'
import ApplyEdit from '@/views/apply/edit.vue'
import ApplyNew from '@/views/apply/new.vue'
import type { ApplicationFormData, ApplicationItem } from '@/types'
import { primevueStubs } from '../helpers/primevueStubs'

function makeApplication(id: number): ApplicationItem {
    return {
        id,
        term_id: 1,
        term_title: '2026 秋季招新',
        type: '招新',
        user_id: 1,
        name: '测试同学',
        student_id: '20260001',
        college: '计算机学院',
        major_class: '计科261',
        gender: '男',
        phone: '13800138000',
        qq: '123456',
        political_status: '共青团员',
        birth_date: '2006-01-01',
        avatar: { uri: 'oss://oaa-img/a.png', url: 'https://obj.suseoaa.com/oaa-img/a.png' },
        first_choice: { department_id: 1, role_id: 1 },
        second_choice: { department_id: 2, role_id: 1 },
        allow_adjust: true,
        resume: '简历',
        reason: '理由',
        decision: '',
        decision_remark: '',
        operator_user_id: 0,
        result: { department_id: 0, role_id: 0 },
        created_at: '2026-09-01T00:00:00Z',
        updated_at: '2026-09-01T00:00:00Z',
    }
}

const createAppMock = vi.mocked(createApplication)
const updateAppMock = vi.mocked(updateApplication)
const deleteAppMock = vi.mocked(deleteApplication)
const getMyAppsMock = vi.mocked(getMyApplications)
const createAnnouncementMock = vi.mocked(createAnnouncement)

const SAMPLE_FORM_DATA: ApplicationFormData = {
    college: '计算机学院',
    major_class: '计科261',
    gender: '男',
    phone: '13800138000',
    qq: '123456',
    political_status: '共青团员',
    birth_date: '2006-01-01',
    avatar: 'oss://oaa-img/a.png',
    first_choice: { department_id: 1, role_id: 1 },
    second_choice: { department_id: 2, role_id: 1 },
    allow_adjust: true,
    resume: '简历',
    reason: '理由',
}

const ApplicationFormStub = defineComponent({
    name: 'ApplicationForm',
    props: { submitting: Boolean },
    emits: ['submit'],
    setup(props, { slots }) {
        return () =>
            h('div', { 'data-testid': 'app-form', 'data-submitting': String(props.submitting) }, [
                slots.default ? slots.default() : null,
            ])
    },
})

const ConfirmDialogStub = defineComponent({
    name: 'ConfirmDialog',
    props: { modelValue: Boolean, loading: Boolean },
    emits: ['update:modelValue', 'confirm'],
    setup(props, { emit }) {
        return () =>
            h('button', {
                'data-testid': 'confirm-delete',
                'data-loading': String(props.loading),
                onClick: () => emit('confirm'),
            })
    },
})

describe('写操作防重复提交与互斥守卫', () => {
    beforeEach(() => {
        createAppMock.mockReset()
        updateAppMock.mockReset()
        deleteAppMock.mockReset()
        getMyAppsMock.mockReset()
        createAnnouncementMock.mockReset()
    })

    it('apply/edit 保存与删除互斥且禁止重复触发', async () => {
        let resolveUpdate!: (value: { code: number; message: string; data: null }) => void
        getMyAppsMock.mockResolvedValue({ code: 200, message: 'ok', data: [makeApplication(7)] })
        updateAppMock.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveUpdate = resolve
                })
        )
        deleteAppMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const pinia = createPinia()
        setActivePinia(pinia)
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/apply', component: { template: '<div />' } },
                { path: '/apply/edit/:id', component: ApplyEdit },
            ],
        })
        await router.push('/apply/edit/7')
        await router.isReady()

        const wrapper = mount(ApplyEdit, {
            global: {
                plugins: [pinia, router],
                stubs: {
                    ...primevueStubs,
                    ApplicationForm: ApplicationFormStub,
                    ConfirmDialog: ConfirmDialogStub,
                },
            },
        })
        await flushPromises()

        const form = wrapper.findComponent(ApplicationFormStub)
        form.vm.$emit('submit', SAMPLE_FORM_DATA)
        form.vm.$emit('submit', SAMPLE_FORM_DATA)
        await flushPromises()

        expect(updateAppMock).toHaveBeenCalledTimes(1)
        const deleteBtn = wrapper.findAll('button').find((button) => button.text() === '删除申请')!
        expect(deleteBtn.attributes('disabled')).toBeDefined()

        // 保存进行中即使误触发删除确认也应被拦截
        await wrapper.get('[data-testid="confirm-delete"]').trigger('click')
        expect(deleteAppMock).not.toHaveBeenCalled()

        resolveUpdate({ code: 500, message: 'fail', data: null })
        await flushPromises()
        expect(deleteBtn.attributes('disabled')).toBeUndefined()
    })

    it('apply/new 提交进行中防重入，异常时也能通过 try/finally 复位状态', async () => {
        let rejectCreate!: (reason?: unknown) => void
        createAppMock.mockImplementation(
            () =>
                new Promise((_, reject) => {
                    rejectCreate = reject
                })
        )

        const pinia = createPinia()
        setActivePinia(pinia)
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/apply', component: { template: '<div />' } },
                { path: '/apply/new', component: ApplyNew },
            ],
        })
        await router.push('/apply/new')
        await router.isReady()

        const wrapper = mount(ApplyNew, {
            global: {
                plugins: [pinia, router],
                config: { errorHandler: () => {} },
                stubs: {
                    ...primevueStubs,
                    ApplicationForm: ApplicationFormStub,
                },
            },
        })

        const form = wrapper.findComponent(ApplicationFormStub)
        form.vm.$emit('submit', SAMPLE_FORM_DATA, 1)
        form.vm.$emit('submit', SAMPLE_FORM_DATA, 1)
        await flushPromises()

        expect(createAppMock).toHaveBeenCalledTimes(1)
        expect(wrapper.get('[data-testid="app-form"]').attributes('data-submitting')).toBe('true')

        rejectCreate(new Error('network'))
        await flushPromises()
        expect(wrapper.get('[data-testid="app-form"]').attributes('data-submitting')).toBe('false')
    })

    it('announcement/new 发布进行中点击多次只发送一次创建请求', async () => {
        let resolveCreate!: (value: { code: number; message: string; data: { announcement_id: number } }) => void
        createAnnouncementMock.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveCreate = resolve
                })
        )

        const pinia = createPinia()
        setActivePinia(pinia)
        const orgStore = useOrgStore()
        orgStore.departments = [{ id: 1, name: '项目实践部', is_active: true }]
        orgStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/announcement/new', component: AnnouncementNew },
                { path: '/announcement/list', component: { template: '<div />' } },
            ],
        })
        await router.push('/announcement/new')
        await router.isReady()

        const MarkdownEditorStub = defineComponent({
            name: 'MarkdownEditor',
            props: { modelValue: String },
            emits: ['update:modelValue'],
            setup(props, { emit }) {
                return () =>
                    h('textarea', {
                        'data-testid': 'md-editor',
                        value: props.modelValue,
                        onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value),
                    })
            },
        })

        const wrapper = mount(AnnouncementNew, {
            global: {
                plugins: [pinia, router],
                stubs: {
                    ...primevueStubs,
                    MarkdownEditor: MarkdownEditorStub,
                    ConfirmDialog: ConfirmDialogStub,
                },
            },
        })
        await flushPromises()

        await wrapper.get('select').setValue('1')
        await wrapper.get('#announcement-title').setValue('测试公告')
        await wrapper.get('[data-testid="md-editor"]').setValue('正文内容')

        const publishBtn = wrapper.findAll('button').find((button) => button.text() === '保存草稿')!
        await publishBtn.trigger('click')
        await publishBtn.trigger('click')
        expect(createAnnouncementMock).toHaveBeenCalledTimes(1)
        expect(publishBtn.attributes('disabled')).toBeDefined()

        resolveCreate({ code: 500, message: 'err', data: { announcement_id: 0 } })
        await flushPromises()
        expect(publishBtn.attributes('disabled')).toBeUndefined()

        // 勾选立即公开发布后，按钮文案切换为“创建并发布”
        await wrapper.get('#publish-now').setValue(true)
        expect(publishBtn.text()).toBe('创建并发布')
    })
})
