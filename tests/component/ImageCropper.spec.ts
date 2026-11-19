import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

type FakeCanvas = {
    toBlob: (callback: (blob: Blob | null) => void, type?: string, quality?: number) => void
}

type BlobCall = { type?: string; quality?: number }
type CropOptions = { width?: number; height?: number }

// jsdom 没有 canvas 实现，直接模拟 cropper 的输出
const cropperState = vi.hoisted(() => ({
    instances: [] as { destroyed: boolean; getCroppedCanvas: (options: CropOptions) => FakeCanvas | null }[],
    blobCalls: [] as BlobCall[],
    cropOptions: [] as CropOptions[],
}))

vi.mock('cropperjs', () => ({
    default: class {
        destroyed = false

        constructor() {
            cropperState.instances.push(this)
        }

        destroy() {
            this.destroyed = true
        }

        getCroppedCanvas(options: CropOptions) {
            cropperState.cropOptions.push(options)
            return {
                toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number) {
                    cropperState.blobCalls.push({ type, quality })
                    callback(new Blob(['cropped'], { type: type ?? 'image/png' }))
                },
            }
        }
    },
}))

import setToast from '@/utils/setToast'
import ImageCropper from '@/components/ImageCropper.vue'

import { mountWithPrimeVue } from '../helpers/mount'
import { ButtonStub, DialogStub } from '../helpers/primevueStubs'

const toastMock = vi.mocked(setToast)
const revokeSpy = vi.fn()

beforeEach(() => {
    toastMock.mockReset()
    revokeSpy.mockReset()
    cropperState.instances.length = 0
    cropperState.blobCalls.length = 0
    cropperState.cropOptions.length = 0

    // jsdom 未实现 object URL
    Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:mock', configurable: true, writable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeSpy, configurable: true, writable: true })
})

type Wrapper = ReturnType<typeof mountWithPrimeVue>

async function selectFile(wrapper: Wrapper, file: File) {
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
}

async function openCrop(wrapper: Wrapper) {
    await wrapper.get('img').trigger('load')
    await flushPromises()
}

function findButton(wrapper: Wrapper, label: string) {
    const button = wrapper.findAll('button').find((item) => item.text() === label)
    expect(button).toBeDefined()
    return button!
}

async function confirmCrop(wrapper: Wrapper) {
    await findButton(wrapper, '确认并上传').trigger('click')
    await flushPromises()
}

describe('components/ImageCropper', () => {
    it('选择文件后打开弹窗，确认时以 WebP 0.9 编码并抛出 blob', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.jpg', { type: 'image/jpeg' }))
        expect(wrapper.findComponent(DialogStub).props('visible')).toBe(true)

        await openCrop(wrapper)
        await confirmCrop(wrapper)

        // 编码 WebP + 0.9
        expect(cropperState.blobCalls).toEqual([{ type: 'image/webp', quality: 0.9 }])
        // 默认 1:1，输出 512x512
        expect(cropperState.cropOptions[0]).toEqual({ width: 512, height: 512 })

        const [blob] = wrapper.emitted('cropped')![0] as [Blob]
        expect(blob).toBeInstanceOf(Blob)
        expect(blob.type).toBe('image/webp')

        // 只抛事件
        expect(wrapper.findComponent(DialogStub).props('visible')).toBe(true)
    })

    it('裁剪生成图片失败时提示重试且不抛事件', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)

        const cropper = cropperState.instances[0]
        expect(cropper).toBeDefined()
        cropper.getCroppedCanvas = () => ({ toBlob: (callback) => callback(null) })

        await confirmCrop(wrapper)

        expect(wrapper.emitted('cropped')).toBeUndefined()
        expect(toastMock).toHaveBeenCalledWith('error', '图片上传失败', '裁剪生成图片失败，请重试')
    })

    it('getCroppedCanvas 返回 null 时不崩溃，提示重试且不抛事件', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)

        const cropper = cropperState.instances[0]
        expect(cropper).toBeDefined()
        cropper.getCroppedCanvas = () => null

        await confirmCrop(wrapper)

        expect(wrapper.emitted('cropped')).toBeUndefined()
        expect(toastMock).toHaveBeenCalledWith('error', '图片上传失败', '裁剪生成图片失败，请重试')
    })

    it('图片加载失败（损坏或非图片文件）时提示错误、关闭弹窗并释放 objectURL', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['broken'], 'broken.png', { type: 'image/png' }))
        expect(wrapper.findComponent(DialogStub).props('visible')).toBe(true)

        await wrapper.get('img').trigger('error')
        await flushPromises()

        expect(toastMock).toHaveBeenCalledWith('error', '图片加载失败', '无法解析所选图片，请重新选择')
        expect(wrapper.findComponent(DialogStub).props('visible')).toBe(false)
        expect(revokeSpy).toHaveBeenCalledWith('blob:mock')
        expect(wrapper.emitted('cropped')).toBeUndefined()
    })

    it('toBlob 异步编码期间取消关闭弹窗，晚到的编码结果不会抛出 cropped 事件', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)

        let finishBlob: ((blob: Blob | null) => void) | null = null
        cropperState.instances[0].getCroppedCanvas = () => ({
            toBlob(callback) {
                finishBlob = callback
            },
        })

        await findButton(wrapper, '确认并上传').trigger('click')
        expect(finishBlob).not.toBeNull()

        // 编码未完成前点击取消关闭弹窗
        await findButton(wrapper, '取消').trigger('click')
        await flushPromises()

        finishBlob!(new Blob(['late'], { type: 'image/webp' }))
        await flushPromises()

        expect(wrapper.emitted('cropped')).toBeUndefined()
        expect(toastMock).not.toHaveBeenCalled()
    })

    it('toBlob 异步编码期间连续点击确认不会重复触发编码', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)

        const callbacks: ((blob: Blob | null) => void)[] = []
        cropperState.instances[0].getCroppedCanvas = () => ({
            toBlob(callback) {
                callbacks.push(callback)
            },
        })

        const confirmBtn = findButton(wrapper, '确认并上传')
        await confirmBtn.trigger('click')
        await confirmBtn.trigger('click')

        expect(callbacks).toHaveLength(1)

        callbacks[0](new Blob(['ok'], { type: 'image/webp' }))
        await flushPromises()

        expect(wrapper.emitted('cropped')).toHaveLength(1)
    })

    it('上传中禁用取消与关闭，确认不会重复触发', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper, { props: { uploading: true } })

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)

        expect(wrapper.findComponent(DialogStub).props('closable')).toBe(false)
        expect(findButton(wrapper, '取消').attributes('disabled')).toBeDefined()

        const confirmButton = wrapper.findAllComponents(ButtonStub).find((item) => item.props('label') === '确认并上传')
        expect(confirmButton?.props('loading')).toBe(true)

        await confirmCrop(wrapper)
        expect(wrapper.emitted('cropped')).toBeUndefined()
    })

    it('close() 关闭弹窗并销毁 cropper，同时释放 objectURL', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)

        ;(wrapper.vm as unknown as { close: () => void }).close()
        await flushPromises()

        expect(wrapper.findComponent(DialogStub).props('visible')).toBe(false)
        expect(cropperState.instances[0].destroyed).toBe(true)
        expect(revokeSpy).toHaveBeenCalledWith('blob:mock')
    })

    it('弹窗打开时卸载会销毁 cropper 并释放 objectURL', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)
        expect(cropperState.instances).toHaveLength(1)

        wrapper.unmount()

        expect(cropperState.instances[0].destroyed).toBe(true)
        expect(revokeSpy).toHaveBeenCalledWith('blob:mock')
    })

    it('再次选图时释放上一张 objectURL', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper)

        await selectFile(wrapper, new File(['one'], 'one.png', { type: 'image/png' }))
        expect(revokeSpy).not.toHaveBeenCalled()

        await selectFile(wrapper, new File(['two'], 'two.png', { type: 'image/png' }))

        expect(revokeSpy).toHaveBeenCalledWith('blob:mock')
    })

    it('按 aspect 计算输出尺寸，outputSize 作为长边', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper, { props: { aspect: 16 / 9 } })

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)
        await confirmCrop(wrapper)

        expect(cropperState.cropOptions[0]).toEqual({ width: 512, height: 288 })
    })

    it('纵向比例时高度为长边', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper, { props: { aspect: 9 / 16 } })

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)
        await confirmCrop(wrapper)

        expect(cropperState.cropOptions[0]).toEqual({ width: 288, height: 512 })
    })

    it('非法 aspect 回落到 1:1', async () => {
        const wrapper = mountWithPrimeVue(ImageCropper, { props: { aspect: 0 } })

        await selectFile(wrapper, new File(['raw'], 'avatar.png', { type: 'image/png' }))
        await openCrop(wrapper)
        await confirmCrop(wrapper)

        expect(cropperState.cropOptions[0]).toEqual({ width: 512, height: 512 })
    })
})
