import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/api/term', () => ({ getTermList: vi.fn() }))
vi.mock('@/api/org', () => ({ getDepartmentList: vi.fn(), getRoleList: vi.fn() }))
vi.mock('@/api/application', () => ({ getApplicationList: vi.fn(), getRolesByDepartment: vi.fn() }))
vi.mock('@/api/interview', () => ({
    createInterviewResult: vi.fn(),
    updateInterviewResult: vi.fn(),
    getInterviewExportFields: vi.fn(),
    exportInterviewResults: vi.fn(),
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))
vi.mock('@/utils/download', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/utils/download')>()
    return {
        ...actual,
        saveBlob: vi.fn(),
    }
})

import { getApplicationList } from '@/api/application'
import { exportInterviewResults, getInterviewExportFields } from '@/api/interview'
import { getDepartmentList, getRoleList } from '@/api/org'
import { getTermList } from '@/api/term'
import { saveBlob } from '@/utils/download'
import setToast from '@/utils/setToast'
import ReviewView from '@/views/apply/review.vue'
import { makeTerm } from '../helpers/factories'
import { primevueStubs } from '../helpers/primevueStubs'

const getTermListMock = vi.mocked(getTermList)
const getDepartmentListMock = vi.mocked(getDepartmentList)
const getRoleListMock = vi.mocked(getRoleList)
const getApplicationListMock = vi.mocked(getApplicationList)
const getExportFieldsMock = vi.mocked(getInterviewExportFields)
const exportResultsMock = vi.mocked(exportInterviewResults)
const saveBlobMock = vi.mocked(saveBlob)
const toastMock = vi.mocked(setToast)

async function mountReviewWithExportDialog() {
    const pinia = createPinia()
    setActivePinia(pinia)

    const wrapper = mount(ReviewView, {
        global: {
            plugins: [pinia],
            stubs: {
                ...primevueStubs,
                Tabs: { template: '<div><slot /></div>' },
                TabList: { template: '<div><slot /></div>' },
                Tab: { template: '<button type="button"><slot /></button>' },
                InputIcon: { template: '<i />' },
                ApplicationCard: { template: '<div />' },
                Lightbox: { template: '<div />' },
            },
        },
    })
    await flushPromises()

    const openBtn = wrapper.findAll('button').find((b) => b.text() === '导出申请表')!
    await openBtn.trigger('click')
    await flushPromises()
    return wrapper
}

function findExportSubmitButton(wrapper: Awaited<ReturnType<typeof mountReviewWithExportDialog>>) {
    return wrapper.findAll('button').find((b) => b.text() === '导出')!
}

describe('views/apply/review 导出申请表校验', () => {
    beforeEach(() => {
        getTermListMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: [makeTerm({ id: 7, title: '2026 秋季招新' })],
        })
        getDepartmentListMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
        getRoleListMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
        getApplicationListMock.mockResolvedValue({ code: 200, message: 'ok', data: [] })
        getExportFieldsMock.mockResolvedValue({
            code: 200,
            message: 'ok',
            data: {
                total_fields: 1,
                all_bits: '1',
                fields: [{ index: 0, label: '姓名' }],
            },
        })
        exportResultsMock.mockReset()
        saveBlobMock.mockReset()
        toastMock.mockReset()
    })

    it('返回合法 Excel Blob 时保存文件并提示导出成功', async () => {
        const xlsx = new Blob(['fake-xlsx'], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })
        exportResultsMock.mockResolvedValue(xlsx)

        const wrapper = await mountReviewWithExportDialog()
        await findExportSubmitButton(wrapper).trigger('click')
        await flushPromises()

        expect(saveBlobMock).toHaveBeenCalledWith(xlsx, '2026 秋季招新_面试结果.xlsx')
        expect(toastMock).toHaveBeenCalledWith('success', '导出成功', '文件已开始下载')
    })

    it('返回非 Excel Blob（如 200 HTML 错误页）时不保存文件并弹出错误提示', async () => {
        const htmlBlob = new Blob(['<html><body>502 Bad Gateway</body></html>'], { type: 'text/html' })
        exportResultsMock.mockResolvedValue(htmlBlob)

        const wrapper = await mountReviewWithExportDialog()
        await findExportSubmitButton(wrapper).trigger('click')
        await flushPromises()

        expect(saveBlobMock).not.toHaveBeenCalled()
        expect(toastMock).toHaveBeenCalledWith('error', '导出申请表失败', expect.any(String))
        expect(toastMock).not.toHaveBeenCalledWith('success', expect.anything(), expect.anything())
    })

    it('返回解包后的 JSON 错误响应时不保存文件并展示后端错误信息', async () => {
        exportResultsMock.mockResolvedValue({ code: 400, message: '该周期暂无申请记录', data: null })

        const wrapper = await mountReviewWithExportDialog()
        await findExportSubmitButton(wrapper).trigger('click')
        await flushPromises()

        expect(saveBlobMock).not.toHaveBeenCalled()
        expect(toastMock).toHaveBeenCalledWith('error', '导出申请表失败', '该周期暂无申请记录')
    })

    it('返回 undefined（如网关 502 被请求层拦截）时不保存文件并提示失败', async () => {
        exportResultsMock.mockResolvedValue(undefined)

        const wrapper = await mountReviewWithExportDialog()
        await findExportSubmitButton(wrapper).trigger('click')
        await flushPromises()

        expect(saveBlobMock).not.toHaveBeenCalled()
        expect(toastMock).toHaveBeenCalledWith('error', '导出申请表失败', expect.any(String))
    })
})
