import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/announcement', () => ({
    deleteAnnouncement: vi.fn(),
    getAnnouncementList: vi.fn(),
}))
vi.mock('@/api/application', () => ({
    getApplicationList: vi.fn(),
    getRolesByDepartment: vi.fn(),
}))
vi.mock('@/api/interview', () => ({
    createInterviewResult: vi.fn(),
    createInterviewStaff: vi.fn(),
    deleteInterviewStaff: vi.fn(),
    exportInterviewResults: vi.fn(),
    getInterviewExportFields: vi.fn(),
    getInterviewStaffList: vi.fn(),
    updateInterviewResult: vi.fn(),
    updateInterviewStaff: vi.fn(),
}))
vi.mock('@/api/user', () => ({
    getUserList: vi.fn(),
}))
vi.mock('@/utils/initAuthStore', () => ({
    initAuthStore: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { getAnnouncementList } from '@/api/announcement'
import { getApplicationList } from '@/api/application'
import { createInterviewStaff, getInterviewStaffList } from '@/api/interview'
import { getUserList } from '@/api/user'
import { useAuthStore } from '@/stores/auth'
import { useOrgStore } from '@/stores/org'
import { useTermStore } from '@/stores/term'
import AnnouncementManage from '@/views/announcement/manage.vue'
import ApplyReview from '@/views/apply/review.vue'
import ApplyStaff from '@/views/apply/staff.vue'
import type { AnnouncementItem, ApplicationItem, InterviewStaffItem, UserInfo } from '@/types'
import { makeTerm, makeUser } from '../helpers/factories'
import { primevueStubs, SelectStub } from '../helpers/primevueStubs'

const getAnnouncementListMock = vi.mocked(getAnnouncementList)
const getApplicationListMock = vi.mocked(getApplicationList)
const createInterviewStaffMock = vi.mocked(createInterviewStaff)
const getInterviewStaffListMock = vi.mocked(getInterviewStaffList)
const getUserListMock = vi.mocked(getUserList)

const TabsStub = defineComponent({
    name: 'TabsStub',
    props: { value: String },
    emits: ['update:value'],
    setup(_, { slots }) {
        return () => h('div', { 'data-testid': 'tabs' }, slots.default ? slots.default() : [])
    },
})

const TabListStub = defineComponent({
    name: 'TabList',
    setup(_, { slots }) {
        return () => h('div', slots.default ? slots.default() : [])
    },
})

const TabStub = defineComponent({
    name: 'TabStub',
    props: { value: String },
    setup(props, { slots }) {
        return () => h('button', { type: 'button', 'data-tab': props.value }, slots.default ? slots.default() : [])
    },
})

const DataViewStub = defineComponent({
    name: 'DataView',
    props: { value: { type: Array, default: () => [] } },
    setup(props, { slots }) {
        return () =>
            h('div', { 'data-testid': 'dataview' }, [
                props.value.length ? slots.list?.({ items: props.value }) : slots.empty?.(),
            ])
    },
})

const DataTableStub = defineComponent({
    name: 'DataTable',
    props: { value: { type: Array, default: () => [] }, loading: Boolean },
    setup(props, { slots }) {
        return () =>
            h('div', { 'data-testid': 'datatable' }, [
                slots.header?.(),
                props.value.length
                    ? props.value.map((row) => h('div', { class: 'row-item' }, JSON.stringify(row)))
                    : slots.empty?.(),
            ])
    },
})

const ColumnStub = defineComponent({
    name: 'TableColumn',
    setup() {
        return () => null
    },
})

function makeAnnouncement(id: number, title: string, isActive = true): AnnouncementItem {
    return {
        announcement_id: id,
        title,
        content: '正文',
        is_active: isActive,
        department_name: '项目实践部',
        publisher_id: 1,
        publisher_name: '会长',
        publisher_role: '会长',
        published_at: isActive ? '2026-09-01T10:00:00+08:00' : null,
        created_at: '2026-09-01T10:00:00+08:00',
        updated_at: '2026-09-01T10:00:00+08:00',
    }
}

function makeApplication(id: number, name: string): ApplicationItem {
    return {
        id,
        term_id: 1,
        term_title: '2026 秋季招新',
        type: '招新',
        user_id: id,
        name,
        student_id: `2026000${id}`,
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

function makeStaff(id: number, name: string): InterviewStaffItem {
    return {
        id,
        year: 2026,
        term_type: '招新',
        name,
        role: '部长',
        department_name: '项目实践部',
        remark: '负责人',
    }
}

describe('筛选与切 Tab 失败时不残留旧数据', () => {
    beforeEach(() => {
        getAnnouncementListMock.mockReset()
        getApplicationListMock.mockReset()
        createInterviewStaffMock.mockReset()
        getInterviewStaffListMock.mockReset()
        getUserListMock.mockReset()
    })

    it('announcement/manage 切换 Tab 请求失败时清空旧列表并支持重新加载', async () => {
        getAnnouncementListMock
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [makeAnnouncement(1, '已发布公告A')] })
            .mockResolvedValueOnce({ code: 500, message: 'server error', data: null as unknown as AnnouncementItem[] })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [makeAnnouncement(2, '草稿公告B', false)] })

        const pinia = createPinia()
        setActivePinia(pinia)
        const authStore = useAuthStore()
        authStore.setUserInfo(makeUser({ role_level: 50 }))
        authStore.markReady()
        const orgStore = useOrgStore()
        orgStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/announcement/list', component: AnnouncementManage },
                { path: '/announcement/:id', component: { template: '<div />' } },
                { path: '/announcement/new', component: { template: '<div />' } },
            ],
        })
        await router.push('/announcement/list')
        await router.isReady()

        const wrapper = mount(AnnouncementManage, {
            global: {
                plugins: [pinia, router],
                stubs: {
                    ...primevueStubs,
                    Tabs: TabsStub,
                    TabList: TabListStub,
                    Tab: TabStub,
                    DataView: DataViewStub,
                },
            },
        })
        await flushPromises()
        expect(wrapper.text()).toContain('已发布公告A')

        // 切到“草稿”且请求失败：旧公告不得残留，显示失败态与重试按钮
        wrapper.findComponent(TabsStub).vm.$emit('update:value', 'draft')
        await flushPromises()
        expect(wrapper.text()).not.toContain('已发布公告A')
        expect(wrapper.text()).toContain('公告列表加载失败，请稍后重试')

        const retryBtn = wrapper.findAll('button').find((button) => button.text() === '重新加载')!
        await retryBtn.trigger('click')
        await flushPromises()
        expect(wrapper.text()).toContain('草稿公告B')
    })

    it('apply/review 切换周期请求失败时清空旧列表并支持重新加载', async () => {
        const appA = makeApplication(1, '张三')
        const appB = makeApplication(2, '李四')
        getApplicationListMock
            // 初次加载 3 个 Tab
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [appA] })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [appA] })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [] })
            // 切换周期后全部失败
            .mockResolvedValueOnce({ code: 500, message: 'err', data: null as unknown as ApplicationItem[] })
            .mockResolvedValueOnce({ code: 500, message: 'err', data: null as unknown as ApplicationItem[] })
            .mockResolvedValueOnce({ code: 500, message: 'err', data: null as unknown as ApplicationItem[] })
            // 重新加载成功
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [appB] })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [appB] })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [] })

        const pinia = createPinia()
        setActivePinia(pinia)
        const orgStore = useOrgStore()
        orgStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)
        const termStore = useTermStore()
        termStore.terms = [makeTerm({ id: 1, title: '2026 春' }), makeTerm({ id: 2, title: '2026 秋' })]
        termStore.loaded = true
        termStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)

        const ApplicationCardStub = defineComponent({
            name: 'ApplicationCard',
            props: { application: { type: Object, required: true } },
            setup(props) {
                return () => h('div', { class: 'app-card-stub' }, (props.application as ApplicationItem).name)
            },
        })

        const wrapper = mount(ApplyReview, {
            global: {
                plugins: [pinia],
                stubs: {
                    ...primevueStubs,
                    Tabs: TabsStub,
                    TabList: TabListStub,
                    Tab: TabStub,
                    ApplicationCard: ApplicationCardStub,
                    Lightbox: { template: '<div />' },
                },
            },
        })
        await flushPromises()
        expect(wrapper.text()).toContain('张三')

        await wrapper.get('#review-term').setValue('2')
        await flushPromises()
        expect(wrapper.text()).not.toContain('张三')
        expect(wrapper.text()).toContain('申请列表加载失败，请稍后重试')

        const retryBtn = wrapper.findAll('button').find((button) => button.text() === '重新加载')!
        await retryBtn.trigger('click')
        await flushPromises()
        expect(wrapper.text()).toContain('李四')
    })

    it('apply/staff 切换周期请求失败时清空旧列表并支持重新加载', async () => {
        getInterviewStaffListMock
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [makeStaff(1, '面试官甲')] })
            .mockResolvedValueOnce({ code: 500, message: 'err', data: null as unknown as InterviewStaffItem[] })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: [makeStaff(2, '面试官乙')] })

        const pinia = createPinia()
        setActivePinia(pinia)
        const orgStore = useOrgStore()
        orgStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)
        const termStore = useTermStore()
        termStore.terms = [makeTerm({ id: 1, title: '2026 春' }), makeTerm({ id: 2, title: '2026 秋' })]
        termStore.loaded = true
        termStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)

        const wrapper = mount(ApplyStaff, {
            global: {
                plugins: [pinia],
                stubs: {
                    ...primevueStubs,
                    DataTable: DataTableStub,
                    Column: ColumnStub,
                    AutoComplete: { template: '<input />' },
                    Paginator: { template: '<div />' },
                    ConfirmDialog: { template: '<div />' },
                },
            },
        })
        await flushPromises()
        expect(wrapper.text()).toContain('面试官甲')

        await wrapper.get('#staff-term-filter').setValue('2')
        await flushPromises()
        expect(wrapper.text()).not.toContain('面试官甲')
        expect(wrapper.text()).toContain('面试官列表加载失败，请稍后重试')

        const retryBtn = wrapper.findAll('button').find((button) => button.text() === '重新加载')!
        await retryBtn.trigger('click')
        await flushPromises()
        expect(wrapper.text()).toContain('面试官乙')
    })

    it('apply/staff 新建弹窗部门筛选支持清除，且缺省简介对空部门/职位做空值兜底', async () => {
        getInterviewStaffListMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
        getUserListMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: {
                list: [
                    makeUser({
                        user_id: 9,
                        name: '无部门成员',
                        department: null as unknown as string,
                        role: '干事',
                    }) as UserInfo,
                ],
                total: 1,
            },
        })
        createInterviewStaffMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const pinia = createPinia()
        setActivePinia(pinia)
        const orgStore = useOrgStore()
        orgStore.departments = [{ id: 1, name: '项目实践部', is_active: true }]
        orgStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)
        const termStore = useTermStore()
        termStore.terms = [makeTerm({ id: 1, title: '2026 春' })]
        termStore.loaded = true
        termStore.ensureLoaded = vi.fn().mockResolvedValue(undefined)

        const AutoCompleteStub = defineComponent({
            name: 'AutoCompleteStub',
            props: { modelValue: [Object, String] },
            emits: ['update:modelValue', 'complete'],
            setup() {
                return () => h('input', { 'data-testid': 'autocomplete' })
            },
        })

        const wrapper = mount(ApplyStaff, {
            global: {
                plugins: [pinia],
                stubs: {
                    ...primevueStubs,
                    DataTable: DataTableStub,
                    Column: ColumnStub,
                    AutoComplete: AutoCompleteStub,
                    Paginator: { template: '<div />' },
                    ConfirmDialog: { template: '<div />' },
                },
            },
        })
        await flushPromises()

        const addBtn = wrapper.findAll('button').find((button) => button.text() === '添加面试官')!
        await addBtn.trigger('click')
        await flushPromises()

        const deptSelect = wrapper
            .findAllComponents(SelectStub)
            .find((select) => select.props('placeholder') === '请选择部门')!
        expect(deptSelect.props('showClear')).toBe(true)

        wrapper.findComponent(AutoCompleteStub).vm.$emit('update:modelValue', { id: 9, label: '无部门成员 (20260001)' })
        await flushPromises()

        const saveBtn = wrapper.findAll('button').find((button) => button.text() === '保存')!
        await saveBtn.trigger('click')
        await flushPromises()

        expect(createInterviewStaffMock).toHaveBeenCalledWith({
            term_id: 1,
            interviewers: [{ user_id: 9, remark: '干事' }],
        })
    })
})
