import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/api/term', () => ({ getTermList: vi.fn() }))

import { getTermList } from '@/api/term'
import OngoingTermCard from '@/components/OngoingTermCard.vue'
import { makeTerm } from '../helpers/factories'
import { primevueStubs } from '../helpers/primevueStubs'

const getTermListMock = vi.mocked(getTermList)

describe('components/OngoingTermCard', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-09-15T12:00:00+08:00'))
        setActivePinia(createPinia())
        getTermListMock.mockReset()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('首项为未来周期时仍能命中列表中正在进行的活动周期', async () => {
        const futureTerm = makeTerm({
            id: 2,
            year: 2027,
            type: '换届',
            title: '2027 春季换届',
            edit_period: { start_at: '2027-03-01', end_at: '2027-03-10' },
            query_period: { start_at: '2027-03-15', end_at: '2027-03-25' },
        })
        const activeTerm = makeTerm({
            id: 1,
            year: 2026,
            type: '招新',
            title: '2026 秋季招新',
            edit_period: { start_at: '2026-09-01', end_at: '2026-09-20' },
            query_period: { start_at: '2026-09-25', end_at: '2026-10-05' },
        })
        getTermListMock.mockResolvedValue({ code: 200, message: 'ok', data: [futureTerm, activeTerm] })

        const wrapper = mount(OngoingTermCard, {
            global: { stubs: primevueStubs },
        })
        await flushPromises()

        expect(wrapper.text()).toContain('2026 秋季招新')
        expect(wrapper.text()).toContain('申请提交期')
        expect(wrapper.text()).not.toContain('当前暂无招新 / 换届活动')
    })

    it('首项为已结束周期时仍能命中后续正在进行的面试审核期活动', async () => {
        const expiredTerm = makeTerm({
            id: 1,
            year: 2025,
            type: '招新',
            title: '2025 秋季招新',
            edit_period: { start_at: '2025-09-01', end_at: '2025-09-10' },
            query_period: { start_at: '2025-09-15', end_at: '2025-09-25' },
        })
        const activeTerm = makeTerm({
            id: 2,
            year: 2026,
            type: '招新',
            title: '2026 秋季招新',
            edit_period: { start_at: '2026-09-01', end_at: '2026-09-10' },
            query_period: { start_at: '2026-09-12', end_at: '2026-09-20' },
        })
        getTermListMock.mockResolvedValue({ code: 200, message: 'ok', data: [expiredTerm, activeTerm] })

        const wrapper = mount(OngoingTermCard, {
            global: { stubs: primevueStubs },
        })
        await flushPromises()

        expect(wrapper.text()).toContain('2026 秋季招新')
        expect(wrapper.text()).toContain('面试审核期')
    })

    it('无进行中活动周期时展示空状态文案', async () => {
        const futureTerm = makeTerm({
            id: 3,
            year: 2027,
            title: '2027 春季换届',
            edit_period: { start_at: '2027-03-01', end_at: '2027-03-10' },
            query_period: { start_at: '2027-03-15', end_at: '2027-03-25' },
        })
        getTermListMock.mockResolvedValue({ code: 200, message: 'ok', data: [futureTerm] })

        const wrapper = mount(OngoingTermCard, {
            global: { stubs: primevueStubs },
        })
        await flushPromises()

        expect(wrapper.text()).toContain('当前暂无招新 / 换届活动')
    })
})
