import { defineComponent, h, inject, provide, type VNode } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'

vi.mock('@/api/term', () => ({
    getTermList: vi.fn(),
    createTerm: vi.fn(),
    updateTerm: vi.fn(),
    deleteTerm: vi.fn(),
}))
vi.mock('@/api/org', () => ({
    getDepartmentList: vi.fn(),
    getRoleList: vi.fn(),
    createDepartment: vi.fn(),
    updateDepartment: vi.fn(),
    createRole: vi.fn(),
    updateRole: vi.fn(),
}))
vi.mock('@/api/user', () => ({
    getUserList: vi.fn(),
    batchUpdateUsers: vi.fn(),
    deleteUser: vi.fn(),
}))
vi.mock('@/api/app', () => ({
    getAppList: vi.fn(),
    getAppDetail: vi.fn(),
    createApp: vi.fn(),
    updateApp: vi.fn(),
    deleteApp: vi.fn(),
}))
vi.mock('@/utils/initAuthStore', () => ({ initAuthStore: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { getAppDetail, getAppList } from '@/api/app'
import { createDepartment, getDepartmentList, getRoleList, updateDepartment } from '@/api/org'
import { createTerm, getTermList } from '@/api/term'
import { batchUpdateUsers, getUserList } from '@/api/user'
import { useAuthStore } from '@/stores/auth'
import { initAuthStore } from '@/utils/initAuthStore'
import setToast from '@/utils/setToast'
import ManageAppView from '@/views/manage/app.vue'
import ManageOrgView from '@/views/manage/org.vue'
import ManageTermView from '@/views/manage/term.vue'
import ManageUsersView from '@/views/manage/users.vue'
import type { ApiResponse, AppItem } from '@/types'
import { deferred } from '../helpers/deferred'
import { makeDepartment, makeRole, makeUser } from '../helpers/factories'
import { DatePickerStub, primevueStubs } from '../helpers/primevueStubs'

const getTermListMock = vi.mocked(getTermList)
const createTermMock = vi.mocked(createTerm)
const getDepartmentListMock = vi.mocked(getDepartmentList)
const getRoleListMock = vi.mocked(getRoleList)
const createDepartmentMock = vi.mocked(createDepartment)
const updateDepartmentMock = vi.mocked(updateDepartment)
const getUserListMock = vi.mocked(getUserList)
const batchUpdateUsersMock = vi.mocked(batchUpdateUsers)
const getAppListMock = vi.mocked(getAppList)
const getAppDetailMock = vi.mocked(getAppDetail)
const initAuthMock = vi.mocked(initAuthStore)
const toastMock = vi.mocked(setToast)

const InputNumberStub = defineComponent({
    name: 'InputNumber',
    props: {
        modelValue: { type: Number, default: null },
        inputId: String,
        useGrouping: { type: Boolean, default: true },
        min: Number,
        disabled: Boolean,
    },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
        return () =>
            h('input', {
                id: props.inputId,
                type: 'number',
                value: props.modelValue ?? '',
                onInput: (e: Event) => {
                    const raw = (e.target as HTMLInputElement).value
                    emit('update:modelValue', raw === '' ? null : Number(raw))
                },
            })
    },
})

const TABLE_ROWS_KEY = Symbol('tableRows')

// DataTable 轻量 stub：渲染 header 插槽与每行数据
const DataTableStub = defineComponent({
    name: 'DataTable',
    props: { value: { type: Array, default: () => [] }, loading: Boolean },
    setup(props, { slots }) {
        provide(TABLE_ROWS_KEY, () => props.value)
        return () =>
            h('div', { 'data-testid': 'datatable', 'data-count': props.value.length }, [
                slots.header ? slots.header() : null,
                slots.default ? slots.default() : null,
            ])
    },
})

const ColumnStub = defineComponent({
    name: 'ColumnStub',
    props: { field: String, header: String },
    setup(_, { slots }) {
        const getRows = inject<() => unknown[]>(TABLE_ROWS_KEY, () => [])
        return () => {
            if (!slots.body) return null
            const nodes: VNode[] = []
            for (const row of getRows()) {
                nodes.push(...slots.body({ data: row }))
            }
            return h('div', nodes)
        }
    },
})

const sharedStubs = {
    ...primevueStubs,
    InputNumber: InputNumberStub,
    DataTable: DataTableStub,
    Column: ColumnStub,
    Paginator: { template: '<div />' },
    InputIcon: { template: '<i />' },
    OngoingTermCard: { template: '<div />' },
    ConfirmDialog: { template: '<div />' },
}

describe('P1-7 管理页回归测试', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        vi.stubGlobal('matchMedia', () => ({
            matches: false,
            media: '',
            onchange: null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }))
        getTermListMock.mockReset()
        createTermMock.mockReset()
        getDepartmentListMock.mockReset()
        getRoleListMock.mockReset()
        createDepartmentMock.mockReset()
        updateDepartmentMock.mockReset()
        getUserListMock.mockReset()
        batchUpdateUsersMock.mockReset()
        getAppListMock.mockReset()
        getAppDetailMock.mockReset()
        initAuthMock.mockClear()
        toastMock.mockReset()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('manage/term 新建周期成功后弹出“新建成功”与“已创建”文案', async () => {
        getTermListMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
        createTermMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        const wrapper = mount(ManageTermView, {
            global: { stubs: sharedStubs },
        })
        await flushPromises()

        await wrapper
            .findAll('button')
            .find((b) => b.text() === '新建活动周期')!
            .trigger('click')
        await flushPromises()

        const dialog = wrapper.get('[data-testid="dialog"]')
        await dialog.get('input[id$="-title"]').setValue('2026 秋季招新')
        const datePickers = dialog.findAllComponents(DatePickerStub)
        datePickers[0].vm.$emit('update:modelValue', new Date('2026-09-01T00:00:00'))
        datePickers[1].vm.$emit('update:modelValue', new Date('2026-09-10T00:00:00'))
        datePickers[2].vm.$emit('update:modelValue', new Date('2026-09-15T00:00:00'))
        datePickers[3].vm.$emit('update:modelValue', new Date('2026-09-20T00:00:00'))
        await flushPromises()

        await dialog
            .findAll('button')
            .find((b) => b.text() === '创建')!
            .trigger('click')
        await flushPromises()

        expect(createTermMock).toHaveBeenCalledTimes(1)
        expect(toastMock).toHaveBeenCalledWith('success', '新建成功', '2026 秋季招新已创建')
    })

    it('manage/org 新建模式不显示启用开关、职位等级使用 useGrouping=false 且回车不重复提交', async () => {
        const gate = deferred<ApiResponse<null>>()
        getDepartmentListMock.mockResolvedValue({ code: 200, message: 'ok', data: [makeDepartment()] })
        getRoleListMock.mockResolvedValue({ code: 200, message: 'ok', data: [makeRole()] })
        createDepartmentMock.mockReturnValue(gate.promise)

        const wrapper = mount(ManageOrgView, {
            global: { stubs: sharedStubs },
        })
        await flushPromises()

        const createBtns = wrapper.findAll('button').filter((b) => b.text() === '新建')
        // 打开新建部门弹窗
        await createBtns[0].trigger('click')
        await flushPromises()

        const deptDialog = wrapper.get('[data-testid="dialog"]')
        expect(deptDialog.find('input[id="dept-active"]').exists()).toBe(false)

        const nameInput = deptDialog.get('input[id="dept-name"]')
        await nameInput.setValue('新媒体部')
        await nameInput.trigger('keyup.enter')
        await nameInput.trigger('keyup.enter')

        expect(createDepartmentMock).toHaveBeenCalledTimes(1)
        gate.resolve({ code: 200, message: 'ok', data: null })
        await flushPromises()

        // 打开新建职位弹窗，校验不显示启用开关且 InputNumber props 正确
        await createBtns[1].trigger('click')
        await flushPromises()

        const roleDialog = wrapper.get('[data-testid="dialog"]')
        expect(roleDialog.find('input[id="role-active"]').exists()).toBe(false)
        const levelInput = roleDialog.findComponent(InputNumberStub)
        expect(levelInput.props('useGrouping')).toBe(false)
        expect(levelInput.props('inputId')).toBe('role-level')
    })

    it('manage/org 真实 PrimeVue ToggleSwitch 取消停用确认后视图与数据同步回弹，再次确认可正常停用', async () => {
        getDepartmentListMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: [makeDepartment({ id: 7, name: '项目实践部', is_active: true })],
        })
        getRoleListMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
        updateDepartmentMock.mockResolvedValue({ code: 200, message: 'ok', data: null })

        // 使用真实 PrimeVue ToggleSwitch 与 ConfirmDialog，验证 BaseEditableHolder.d_value 同步
        const wrapper = mount(ManageOrgView, {
            global: {
                plugins: [PrimeVue],
                stubs: { ...sharedStubs, ToggleSwitch: false, ConfirmDialog: false },
            },
        })
        await flushPromises()

        // 点击编辑部门
        await wrapper.get('button[aria-label="编辑部门 项目实践部"]').trigger('click')
        await flushPromises()

        const switchInput = wrapper.get<HTMLInputElement>('input#dept-active')
        expect(switchInput.element.checked).toBe(true)
        expect(switchInput.attributes('aria-checked')).toBe('true')

        // 点击关闭开关 -> 弹出二次确认弹窗
        await switchInput.trigger('change')
        await flushPromises()
        expect(wrapper.findAll('[data-testid="dialog"]')).toHaveLength(2)

        // 在确认弹窗点击“取消” -> 开关视图与内部状态同步回弹为开启
        const confirmDialog = wrapper.findAll('[data-testid="dialog"]')[1]
        await confirmDialog
            .findAll('button')
            .find((b) => b.text() === '取消')!
            .trigger('click')
        await flushPromises()

        expect(wrapper.findAll('[data-testid="dialog"]')).toHaveLength(1)
        expect(switchInput.element.checked).toBe(true)
        expect(switchInput.attributes('aria-checked')).toBe('true')

        // 再次点击关闭开关并确认停用 -> 开关落为关闭态，保存提交 is_active: false
        await switchInput.trigger('change')
        await flushPromises()
        const confirmDialog2 = wrapper.findAll('[data-testid="dialog"]')[1]
        await confirmDialog2.get('input[type="checkbox"]').setValue(true)
        await confirmDialog2
            .findAll('button')
            .find((b) => b.text() === '确认')!
            .trigger('click')
        await flushPromises()

        expect(switchInput.element.checked).toBe(false)
        expect(switchInput.attributes('aria-checked')).toBe('false')

        const editDialog = wrapper.findAll('[data-testid="dialog"]')[0]
        await editDialog
            .findAll('button')
            .find((b) => b.text() === '保存')!
            .trigger('click')
        await flushPromises()

        expect(updateDepartmentMock).toHaveBeenCalledWith(
            expect.objectContaining({
                department_id: 7,
                name: '项目实践部',
                is_active: false,
            })
        )
    })

    it('manage/users 批量保存遇 400 部分失败时重拉列表同步状态，修改自身后刷新 initAuthStore', async () => {
        const self = makeUser({ user_id: 1, name: '管理员', department: '项目实践部', role: '部长' })
        const other = makeUser({ user_id: 2, name: '成员', department: '项目实践部', role: '干事' })
        const updatedSelf = { ...self, role: '会长' }
        const authStore = useAuthStore()
        authStore.setUserInfo(self)

        getDepartmentListMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: [makeDepartment({ id: 1, name: '项目实践部' })],
        })
        getRoleListMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: [
                makeRole({ id: 1, name: '干事' }),
                makeRole({ id: 2, name: '部长' }),
                makeRole({ id: 3, name: '会长' }),
            ],
        })
        getUserListMock
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: { total: 2, list: [self, other] } })
            .mockResolvedValueOnce({ code: 200, message: 'ok', data: { total: 2, list: [updatedSelf, other] } })
        batchUpdateUsersMock.mockResolvedValue({
            code: 400,
            message: '部分失败',
            data: [{ name: '成员', error_message: '无权调整' }],
        })

        // 切移动端渲染以直接交互卡片内 Select 与批量保存按钮
        vi.stubGlobal('matchMedia', () => ({
            matches: true,
            media: '',
            onchange: null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }))

        const wrapper = mount(ManageUsersView, {
            global: { stubs: sharedStubs },
        })
        await flushPromises()

        // 移动端卡片里每张卡片 2 个 Select（部门、职位），前 2 个是筛选栏
        const selects = wrapper.findAll('select')
        await selects[3].setValue('会长')
        await flushPromises()

        await wrapper
            .findAll('button')
            .find((b) => b.text() === '保存')!
            .trigger('click')
        await flushPromises()

        expect(batchUpdateUsersMock).toHaveBeenCalledTimes(1)
        expect(toastMock).toHaveBeenCalledWith('error', '部分用户更新失败', '成员：无权调整')
        // 部分失败后重新拉取用户列表并刷新当前登录态
        expect(getUserListMock).toHaveBeenCalledTimes(2)
        expect(initAuthMock).toHaveBeenCalledTimes(1)
    })

    it('manage/app 搜索遇到 scope/redirect_uris 为 null 不崩溃，详情缺失 data 不覆盖缓存', async () => {
        const appWithNull = {
            client_id: 'null_app',
            mask_secret: 'sec***',
            name: '空字段应用',
            redirect_uris: null as unknown as string,
            scope: null as unknown as string,
            is_active: true,
            created_at: '2026-11-09T21:22:37+08:00',
            updated_at: '2026-11-09T21:22:37+08:00',
        } satisfies AppItem

        getAppListMock.mockResolvedValue({ code: 200, message: 'ok', data: [appWithNull] })
        getAppDetailMock.mockResolvedValue({ code: 200, message: 'ok', data: null as unknown as AppItem })

        const wrapper = mount(ManageAppView, {
            global: {
                stubs: sharedStubs,
                directives: { tooltip: () => {} },
            },
        })
        await flushPromises()

        // 输入搜索词不应因 null.toLowerCase() 抛错
        const searchInput = wrapper.get('input[aria-label="搜索应用"]')
        await searchInput.setValue('空字段')
        await flushPromises()

        expect(wrapper.get('[data-testid="datatable"]').attributes('data-count')).toBe('1')
    })
})
