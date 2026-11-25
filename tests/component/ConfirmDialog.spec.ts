import { describe, expect, it } from 'vitest'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { mountWithPrimeVue } from '../helpers/mount'

function mountDialog(props: { modelValue?: boolean; loading?: boolean } = {}) {
    return mountWithPrimeVue(ConfirmDialog, {
        props: { modelValue: true, ...props },
    })
}

function findButton(wrapper: ReturnType<typeof mountDialog>, label: string) {
    return wrapper.findAll('button').find((button) => button.text() === label)!
}

function findConfirmButton(wrapper: ReturnType<typeof mountDialog>) {
    return findButton(wrapper, '确认')
}

describe('components/ConfirmDialog', () => {
    it('未勾选确认时按钮不可用', () => {
        const wrapper = mountDialog()

        expect(findConfirmButton(wrapper).attributes('disabled')).toBeDefined()
    })

    it('勾选后点击确认触发 confirm 事件', async () => {
        const wrapper = mountDialog()

        await wrapper.find('input[type="checkbox"]').setValue(true)
        await wrapper.vm.$nextTick()

        const confirm = findConfirmButton(wrapper)
        expect(confirm.attributes('disabled')).toBeUndefined()
        await confirm.trigger('click')

        expect(wrapper.emitted('confirm')).toHaveLength(1)
    })

    it('关闭再打开会重置勾选状态', async () => {
        const wrapper = mountDialog()
        await wrapper.find('input[type="checkbox"]').setValue(true)

        await wrapper.setProps({ modelValue: false })
        await wrapper.setProps({ modelValue: true })

        const checkbox = wrapper.find('input[type="checkbox"]')
        expect((checkbox.element as HTMLInputElement).checked).toBe(false)
        expect(findConfirmButton(wrapper).attributes('disabled')).toBeDefined()
    })

    it('loading 时锁定关闭、取消、勾选框与确认提交', async () => {
        const wrapper = mountDialog({ loading: false })
        await wrapper.find('input[type="checkbox"]').setValue(true)
        await wrapper.setProps({ loading: true })

        const dialog = wrapper.findComponent({ name: 'Dialog' })
        expect(dialog.props('closable')).toBe(false)
        expect(dialog.props('closeOnEscape')).toBe(false)

        const checkbox = wrapper.find('input[type="checkbox"]')
        expect(checkbox.attributes('disabled')).toBeDefined()

        const cancel = findButton(wrapper, '取消')
        expect(cancel.attributes('disabled')).toBeDefined()
        await cancel.trigger('click')
        expect(wrapper.emitted('update:modelValue')).toBeUndefined()

        const confirm = findConfirmButton(wrapper)
        expect(confirm.attributes('data-loading')).toBe('true')
        expect(confirm.attributes('disabled')).toBeDefined()
        await confirm.trigger('click')
        expect(wrapper.emitted('confirm')).toBeUndefined()
    })
})
