<!-- 图片裁剪弹窗 -->
<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { Button, Dialog } from 'primevue'
import Cropper from 'cropperjs'
import 'cropperjs/dist/cropper.css'

import { useLatestGuard } from '@/utils/latestGuard'
import setToast from '@/utils/setToast'

const props = withDefaults(
    defineProps<{
        /** 裁剪框宽高比，默认 1:1 */
        aspect?: number
        /** 输出图片的长边尺寸，另一边按 aspect 计算 */
        outputSize?: number
        /** 调用方正在上传 */
        uploading?: boolean
    }>(),
    {
        aspect: 1,
        outputSize: 512,
        uploading: false,
    }
)

const emit = defineEmits<{ cropped: [blob: Blob] }>()

// 非法比例 / 尺寸回落到默认值，避免 canvas 尺寸为 0
const safeAspect = computed(() => (Number.isFinite(props.aspect) && props.aspect > 0 ? props.aspect : 1))
const safeOutputSize = computed(() =>
    Number.isFinite(props.outputSize) && props.outputSize > 0 ? Math.round(props.outputSize) : 512
)

const fileInput = ref<HTMLInputElement | null>(null)
const cropVisible = ref(false)
const cropSrc = ref('')
const cropImgEl = ref<HTMLImageElement | null>(null)
const encoding = ref(false)
const busy = computed(() => props.uploading || encoding.value)
let cropper: Cropper | null = null
let cropFile: File | null = null
const cropGuard = useLatestGuard()

function open() {
    fileInput.value?.click()
}

function close() {
    cropVisible.value = false
}
defineExpose({ open, close })

function onFileChange(event: Event) {
    const target = event.target as HTMLInputElement
    const file = target.files?.[0]
    // 保证同一文件可重复选择
    target.value = ''
    if (!file) return

    // 再次选图时作废前一次编码并释放上一张临时图片
    cropGuard.invalidate()
    encoding.value = false
    if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
    cropFile = file
    cropSrc.value = URL.createObjectURL(file)
    cropVisible.value = true
}

// 初始化cropper
function initCropper() {
    if (!cropImgEl.value) return
    cropper?.destroy()
    cropper = new Cropper(cropImgEl.value, {
        aspectRatio: safeAspect.value,
        viewMode: 1,
        dragMode: 'move',
        autoCropArea: 1,
        background: false,
    })
}

// 选中损坏或无法解析的图片
function onImageError() {
    if (!cropSrc.value) return
    setToast('error', '图片加载失败', '无法解析所选图片，请重新选择')
    close()
}

async function onCropConfirm() {
    if (!cropper || !cropFile || busy.value) return

    // outputSize 作为长边，另一边按裁剪比例计算
    const width = safeAspect.value >= 1 ? safeOutputSize.value : Math.round(safeOutputSize.value * safeAspect.value)
    const height = safeAspect.value >= 1 ? Math.round(safeOutputSize.value / safeAspect.value) : safeOutputSize.value
    const canvas = cropper.getCroppedCanvas({ width, height })
    if (!canvas) {
        setToast('error', '图片上传失败', '裁剪生成图片失败，请重试')
        return
    }

    await cropGuard.run(
        () => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9)),
        (blob) => {
            // 避免误上传已取消的图片
            if (!cropVisible.value) return
            if (!blob) {
                setToast('error', '图片上传失败', '裁剪生成图片失败，请重试')
                return
            }

            emit('cropped', blob)
        },
        { loading: encoding }
    )
}

// 释放 cropper 与临时图片
function releaseResources() {
    cropGuard.invalidate()
    encoding.value = false
    cropper?.destroy()
    cropper = null
    if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
    cropSrc.value = ''
    cropFile = null
}

// 弹窗关闭后，销毁 cropper，释放临时图片
watch(cropVisible, (visible) => {
    if (!visible) releaseResources()
})

// 弹窗打开时直接卸载（路由跳转 / 父组件销毁）也要清理
onBeforeUnmount(releaseResources)
</script>

<template>
    <input
        ref="fileInput"
        type="file"
        accept=".jpg,.jpeg,.png,.gif,.webp,.avif"
        style="display: none"
        @change="onFileChange"
    />

    <Dialog
        v-model:visible="cropVisible"
        header="裁剪图片"
        modal
        :closable="!uploading"
        :close-on-escape="!uploading"
        class="dialog-cropper"
    >
        <img
            v-if="cropSrc"
            ref="cropImgEl"
            :src="cropSrc"
            class="crop-img"
            alt="待裁剪图片"
            @load="initCropper"
            @error="onImageError"
        />
        <template #footer>
            <Button label="取消" severity="secondary" text :disabled="uploading" @click="close" />
            <Button label="确认并上传" icon="pi pi-upload" :loading="busy" @click="onCropConfirm" />
        </template>
    </Dialog>
</template>

<style lang="less">
.dialog-cropper {
    .p-dialog-content {
        max-width: 60vw;
        max-height: 55vh;
        padding: 0;
    }

    .cropper-container {
        max-width: calc(60vw - 48px);
        max-height: calc(55vh - 18px);
        margin: 0 24px 18px 24px;
    }
}

@media screen and (max-width: 800px) {
    .dialog-cropper {
        .p-dialog-content {
            max-width: 100%;
            max-height: 60vh;
        }

        .cropper-container {
            max-width: calc(100vw - 48px);
            max-height: calc(60vh - 18px);
        }
    }
}
</style>
