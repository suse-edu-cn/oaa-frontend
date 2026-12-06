import { mount } from '@vue/test-utils'
import { DatePicker } from 'primevue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { registerAppPlugins } from '@/appPlugins'

describe('PrimeVue 中文 locale（DatePicker）', () => {
    beforeEach(() => {
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            configurable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: false,
                media: query,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                addListener: vi.fn(),
                removeListener: vi.fn(),
            })),
        })
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('按周日起始与一月～十二月渲染中文日历与月份面板', async () => {
        const wrapper = mount(DatePicker, {
            props: {
                inline: true,
                modelValue: new Date(2026, 11, 7),
            },
            global: {
                plugins: [{ install: registerAppPlugins }],
            },
        })

        // 年份在前、月份在后，且使用中文与中文 ARIA 标签
        const titleButtons = wrapper.findAll('.p-datepicker-title button')
        expect(titleButtons.map((btn) => btn.text())).toEqual(['2026', '十二月'])
        expect(titleButtons[0]?.attributes('aria-label')).toBe('选择年份')
        expect(titleButtons[1]?.attributes('aria-label')).toBe('选择月份')

        // 星期表头从周日开始
        const weekdays = wrapper.findAll('.p-datepicker-weekday').map((el) => el.text())
        expect(weekdays).toEqual(['日', '一', '二', '三', '四', '五', '六'])

        // 点击月份切换到月份选择视图，展示一月～十二月（忽略选中态内嵌的 .p-hidden-accessible）
        await titleButtons[1]!.trigger('click')
        const months = wrapper
            .findAll('.p-datepicker-month')
            .map((el) => el.element.firstChild?.textContent?.trim() ?? '')
        expect(months).toEqual([
            '一月',
            '二月',
            '三月',
            '四月',
            '五月',
            '六月',
            '七月',
            '八月',
            '九月',
            '十月',
            '十一月',
            '十二月',
        ])

        wrapper.unmount()
    })
})
