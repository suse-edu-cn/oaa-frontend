import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'

import SettingItem from '@/components/SettingItem.vue'
import { THEME_STORAGE_KEY } from '@/utils/theme'
import SettingsView from '@/views/settings/index.vue'
import { mountWithPrimeVue } from '../helpers/mount'

function mountSettings() {
    return mountWithPrimeVue(SettingsView)
}

function themeTrigger(wrapper: ReturnType<typeof mountSettings>) {
    return wrapper.get('button.section.clickable')
}

function menuItem(wrapper: ReturnType<typeof mountSettings>, label: string) {
    return wrapper.findAll('[data-testid="menu-item"]').find((item) => item.text() === label)
}

describe('views/settings 主题', () => {
    beforeEach(() => {
        window.localStorage.clear()
    })

    it('主题行是整行可点的按钮，显示当前主题文字', () => {
        const trigger = themeTrigger(mountSettings())

        expect(trigger.attributes('type')).toBe('button')
        expect(trigger.attributes('aria-haspopup')).toBe('menu')
        expect(trigger.attributes('aria-expanded')).toBe('false')
        expect(trigger.text()).toContain('跟随系统')
    })

    it('点击整行弹出菜单，选中后收起并更新文字', async () => {
        const wrapper = mountSettings()
        const trigger = themeTrigger(wrapper)

        await trigger.trigger('click')
        expect(trigger.attributes('aria-expanded')).toBe('true')
        expect(wrapper.find('[data-testid="menu"]').exists()).toBe(true)

        await menuItem(wrapper, '深色')!.trigger('click')

        expect(wrapper.find('[data-testid="menu"]').exists()).toBe(false)
        expect(trigger.attributes('aria-expanded')).toBe('false')
        expect(trigger.text()).toContain('深色')
        expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    })

    it('再次点击整行收起菜单', async () => {
        const wrapper = mountSettings()
        const trigger = themeTrigger(wrapper)

        await trigger.trigger('click')
        await trigger.trigger('click')

        expect(trigger.attributes('aria-expanded')).toBe('false')
        expect(wrapper.find('[data-testid="menu"]').exists()).toBe(false)
    })

    it('多个下拉 SettingItem 各自拥有独立菜单类名，不互相干扰定位', async () => {
        const Host = defineComponent({
            name: 'SettingItemPair',
            setup() {
                const options = [{ label: '选项A', value: 'a' }]
                return () =>
                    h('div', [
                        h(SettingItem, {
                            icon: 'pi pi-sun',
                            label: '第一项',
                            variant: 'dropdown',
                            options,
                            modelValue: 'a',
                        }),
                        h(SettingItem, {
                            icon: 'pi pi-cog',
                            label: '第二项',
                            variant: 'dropdown',
                            options,
                            modelValue: 'a',
                        }),
                    ])
            },
        })
        const wrapper = mountWithPrimeVue(Host)
        const triggers = wrapper.findAll('button.section.clickable')
        await triggers[0]!.trigger('click')
        await triggers[1]!.trigger('click')

        const menus = wrapper.findAll('[data-testid="menu"]')
        expect(menus).toHaveLength(2)
        const cls0 = menus[0]!.attributes('class') ?? ''
        const cls1 = menus[1]!.attributes('class') ?? ''
        expect(cls0).toContain('setting-item-menu')
        expect(cls1).toContain('setting-item-menu')
        expect(cls0).not.toBe(cls1)
    })
})
