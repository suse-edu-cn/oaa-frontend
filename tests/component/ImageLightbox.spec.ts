import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import ImageLightbox from '@/components/ImageLightbox.vue'

describe('components/ImageLightbox', () => {
    afterEach(() => {
        document.body.style.overflow = ''
        document.body.innerHTML = ''
        vi.useRealTimers()
    })

    it('打开时具备 Dialog ARIA、聚焦关闭按钮，关闭时恢复焦点', async () => {
        const trigger = document.createElement('button')
        document.body.appendChild(trigger)
        trigger.focus()

        const wrapper = mount(ImageLightbox, {
            props: {
                modelValue: false,
                src: 'https://obj.suseoaa.com/oaa-img/a.png',
                alt: '用户头像',
            },
            attachTo: document.body,
        })

        await wrapper.setProps({ modelValue: true })
        await nextTick()

        const dialog = document.body.querySelector<HTMLElement>('.lightbox')
        expect(dialog).not.toBeNull()
        expect(dialog?.getAttribute('role')).toBe('dialog')
        expect(dialog?.getAttribute('aria-modal')).toBe('true')
        expect(dialog?.getAttribute('aria-label')).toBe('图片预览：用户头像')

        const closeBtn = dialog?.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')
        expect(document.activeElement).toBe(closeBtn)

        await wrapper.setProps({ modelValue: false })
        await nextTick()
        expect(document.activeElement).toBe(trigger)

        wrapper.unmount()
    })

    it('Tab / Shift+Tab 限制焦点在弹窗内循环，Escape 关闭灯箱', async () => {
        const wrapper = mount(ImageLightbox, {
            props: {
                modelValue: true,
                src: 'https://obj.suseoaa.com/oaa-img/a.png',
            },
            attachTo: document.body,
        })
        await nextTick()

        const dialog = document.body.querySelector<HTMLElement>('.lightbox')!
        const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button'))
        expect(buttons).toHaveLength(3)

        // 首按钮按 Shift+Tab 回到尾按钮
        buttons[0]!.focus()
        const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true })
        window.dispatchEvent(shiftTab)
        expect(shiftTab.defaultPrevented).toBe(true)
        expect(document.activeElement).toBe(buttons[2])

        // 尾按钮按 Tab 回到首按钮
        const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })
        window.dispatchEvent(tab)
        expect(tab.defaultPrevented).toBe(true)
        expect(document.activeElement).toBe(buttons[0])

        // Escape 触发关闭
        const esc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
        window.dispatchEvent(esc)
        expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])

        wrapper.unmount()
    })

    it('从图片拖拽到遮罩松手不误关闭，之后点击遮罩可正常关闭；非左键不触发拖拽', async () => {
        vi.useFakeTimers()
        const wrapper = mount(ImageLightbox, {
            props: {
                modelValue: true,
                src: 'https://obj.suseoaa.com/oaa-img/a.png',
            },
            attachTo: document.body,
        })
        await nextTick()

        const dialog = document.body.querySelector<HTMLElement>('.lightbox')!
        const img = dialog.querySelector<HTMLImageElement>('img')!

        // 右键按下不应触发拖拽平移
        img.dispatchEvent(new MouseEvent('pointerdown', { button: 2, clientX: 10, clientY: 10, bubbles: true }))
        img.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 70, bubbles: true }))
        expect(img.style.transform).toContain('translate(0px, 0px)')

        // 左键拖拽图片并松手，紧跟的遮罩 click 应被吞掉不关闭
        img.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, bubbles: true }))
        img.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 40, bubbles: true }))
        await nextTick()
        expect(img.style.transform).toContain('translate(50px, 30px)')

        img.dispatchEvent(new MouseEvent('pointerup', { button: 0, clientX: 60, clientY: 40, bubbles: true }))
        dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        expect(wrapper.emitted('update:modelValue')).toBeUndefined()

        // 之后的独立遮罩点击正常关闭
        vi.runAllTimers()
        dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        expect(wrapper.emitted('update:modelValue')).toEqual([[false]])

        wrapper.unmount()
    })

    it('锁定并还原 body 与 .e-view 滚动，未打开实例卸载不破坏外层弹窗滚动锁', async () => {
        const viewEl = document.createElement('div')
        viewEl.className = 'e-view'
        viewEl.style.overflow = 'auto'
        document.body.appendChild(viewEl)
        document.body.style.overflow = 'hidden'

        // 未打开的灯箱卸载不得清掉外层已有滚动锁
        const closedWrapper = mount(ImageLightbox, {
            props: { modelValue: false, src: 'https://obj.suseoaa.com/oaa-img/a.png' },
            attachTo: document.body,
        })
        closedWrapper.unmount()
        expect(document.body.style.overflow).toBe('hidden')
        expect(viewEl.style.overflow).toBe('auto')

        // 正常打开时锁定 .e-view 与 body，关闭时按原值恢复
        document.body.style.overflow = ''
        const openWrapper = mount(ImageLightbox, {
            props: { modelValue: true, src: 'https://obj.suseoaa.com/oaa-img/a.png' },
            attachTo: document.body,
        })
        await nextTick()
        expect(document.body.style.overflow).toBe('hidden')
        expect(viewEl.style.overflow).toBe('hidden')

        await openWrapper.setProps({ modelValue: false })
        await nextTick()
        expect(document.body.style.overflow).toBe('')
        expect(viewEl.style.overflow).toBe('auto')

        openWrapper.unmount()
    })

    it('支持缩放按钮与双击复位', async () => {
        const wrapper = mount(ImageLightbox, {
            props: {
                modelValue: true,
                src: 'https://obj.suseoaa.com/oaa-img/a.png',
            },
            attachTo: document.body,
        })
        await nextTick()

        const dialog = document.body.querySelector<HTMLElement>('.lightbox')!
        const img = dialog.querySelector<HTMLImageElement>('img')!
        const zoomInBtn = dialog.querySelector<HTMLButtonElement>('button[aria-label="放大"]')!
        const scaleText = () => dialog.querySelector('.scale')?.textContent

        expect(scaleText()).toBe('100%')
        zoomInBtn.click()
        await nextTick()
        expect(scaleText()).toBe('120%')

        img.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
        await nextTick()
        expect(scaleText()).toBe('100%')

        wrapper.unmount()
    })
})
