<!--
    简易图片灯箱！
    其实是不想用 Fancybox 也用不了 Primevue v5 的 Gallery，所以让 AI 整出来的小东西（笑
-->
<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const visible = defineModel<boolean>()
const props = defineProps<{
    /** 图片地址 */
    src?: string
    alt?: string
}>()

const dialogRef = ref<HTMLElement | null>(null)
const closeBtnRef = ref<HTMLButtonElement | null>(null)

const scale = ref(1)
const offset = ref({ x: 0, y: 0 })
const transform = computed(() => `translate(${offset.value.x}px, ${offset.value.y}px) scale(${scale.value})`)
const dialogLabel = computed(() => (props.alt ? `图片预览：${props.alt}` : '图片预览'))

function reset() {
    scale.value = 1
    offset.value = { x: 0, y: 0 }
}

function close() {
    visible.value = false
}

// 缩放，以相对 viewport 中心的偏移为锚点，默认为 viewport 中心
function zoomAt(factor: number, cx = 0, cy = 0) {
    const next = Math.min(8, Math.max(0.2, scale.value * factor))
    if (next === scale.value) return
    // 缩放前后锚点须指向图片上的同一点：m = t + s·p，求 s' 下的 t'
    offset.value = {
        x: cx - (next * (cx - offset.value.x)) / scale.value,
        y: cy - (next * (cy - offset.value.y)) / scale.value,
    }
    scale.value = next
}

// 滚轮缩放，以鼠标位置为锚点
function onWheel(event: WheelEvent) {
    zoomAt(
        event.deltaY > 0 ? 1 / 1.2 : 1.2,
        event.clientX - window.innerWidth / 2,
        event.clientY - window.innerHeight / 2
    )
}

function zoomIn() {
    zoomAt(1.2)
}
function zoomOut() {
    zoomAt(1 / 1.2)
}
const displayScale = computed(() => `${Math.round(scale.value * 100)}%`)

// 拖拽平移（仅响应主键，避免从图片拖到遮罩松手时误触发关闭）
const dragging = ref(false)
let activePointerId: number | null = null
let dragStart = { x: 0, y: 0, ox: 0, oy: 0 }
let ignoreBackdropClick = false
let ignoreClickTimer: ReturnType<typeof setTimeout> | null = null

function clearIgnoreClickTimer() {
    if (ignoreClickTimer !== null) {
        clearTimeout(ignoreClickTimer)
        ignoreClickTimer = null
    }
}

function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || dragging.value) return
    clearIgnoreClickTimer()
    dragging.value = true
    activePointerId = event.pointerId
    ignoreBackdropClick = true
    dragStart = { x: event.clientX, y: event.clientY, ox: offset.value.x, oy: offset.value.y }
    try {
        ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    } catch {
        // 忽略合成事件或不支持 pointer capture 的环境
    }
}
function onPointerMove(event: PointerEvent) {
    if (!dragging.value || (activePointerId !== null && event.pointerId !== activePointerId)) return
    offset.value = {
        x: dragStart.ox + event.clientX - dragStart.x,
        y: dragStart.oy + event.clientY - dragStart.y,
    }
}
function onPointerUp(event: PointerEvent) {
    if (!dragging.value || (activePointerId !== null && event.pointerId !== activePointerId)) return
    dragging.value = false
    activePointerId = null
    clearIgnoreClickTimer()
    // 拖拽在遮罩区域松手后会紧跟一次冒泡到 .lightbox 的 click，延迟到下一宏任务清零
    ignoreClickTimer = setTimeout(() => {
        ignoreBackdropClick = false
        ignoreClickTimer = null
    }, 0)
}
function onImageClick() {
    clearIgnoreClickTimer()
    ignoreBackdropClick = false
}
function onBackdropClick() {
    if (ignoreBackdropClick) {
        clearIgnoreClickTimer()
        ignoreBackdropClick = false
        return
    }
    close()
}

// 键盘关闭与焦点陷阱
function getFocusableElements(): HTMLElement[] {
    if (!dialogRef.value) return []
    return Array.from(
        dialogRef.value.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
    )
}
function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
    }
    if (event.key !== 'Tab' || !dialogRef.value) return
    const focusables = getFocusableElements()
    if (!focusables.length) {
        event.preventDefault()
        dialogRef.value.focus()
        return
    }
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = document.activeElement
    if (event.shiftKey) {
        if (active === first || !dialogRef.value.contains(active)) {
            event.preventDefault()
            last.focus()
        }
    } else if (active === last || !dialogRef.value.contains(active)) {
        event.preventDefault()
        first.focus()
    }
}

// 仅在当前实例加锁时恢复滚动，避免卸载或关闭误伤其他弹窗
let scrollLocked = false
let prevBodyOverflow = ''
let prevViewOverflow = ''
let lockedViewEl: HTMLElement | null = null
let keydownBound = false
let previousActiveEl: HTMLElement | null = null

function lockScroll() {
    if (scrollLocked) return
    prevBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const viewEl = document.querySelector<HTMLElement>('.e-view')
    if (viewEl) {
        prevViewOverflow = viewEl.style.overflow
        viewEl.style.overflow = 'hidden'
        lockedViewEl = viewEl
    }
    scrollLocked = true
}

function unlockScroll() {
    if (!scrollLocked) return
    document.body.style.overflow = prevBodyOverflow
    if (lockedViewEl) {
        lockedViewEl.style.overflow = prevViewOverflow
        lockedViewEl = null
    }
    scrollLocked = false
}

function activate() {
    reset()
    dragging.value = false
    activePointerId = null
    ignoreBackdropClick = false
    clearIgnoreClickTimer()
    if (import.meta.env.SSR) return
    if (!previousActiveEl && document.activeElement instanceof HTMLElement) {
        previousActiveEl = document.activeElement
    }
    lockScroll()
    if (!keydownBound) {
        window.addEventListener('keydown', onKeydown)
        keydownBound = true
    }
    void nextTick(() => {
        if (!visible.value) return
        ;(closeBtnRef.value ?? dialogRef.value)?.focus({ preventScroll: true })
    })
}

function deactivate() {
    dragging.value = false
    activePointerId = null
    ignoreBackdropClick = false
    clearIgnoreClickTimer()
    if (import.meta.env.SSR) return
    unlockScroll()
    if (keydownBound) {
        window.removeEventListener('keydown', onKeydown)
        keydownBound = false
    }
    if (previousActiveEl?.isConnected) {
        previousActiveEl.focus({ preventScroll: true })
    }
    previousActiveEl = null
}

// 打开时锁背景滚动、管理焦点并监听键盘
watch(
    visible,
    (value) => {
        if (value) activate()
        else deactivate()
    },
    { immediate: true }
)
onBeforeUnmount(() => {
    deactivate()
})
</script>

<template>
    <Teleport to="body">
        <Transition name="fade">
            <div
                v-if="visible"
                ref="dialogRef"
                class="lightbox"
                role="dialog"
                aria-modal="true"
                :aria-label="dialogLabel"
                tabindex="-1"
                @click.self="onBackdropClick"
                @wheel.prevent="onWheel"
            >
                <img
                    :src="props.src"
                    :alt="props.alt ?? ''"
                    :class="{ dragging }"
                    :style="{ transform }"
                    draggable="false"
                    @dblclick="reset"
                    @pointerdown="onPointerDown"
                    @pointermove="onPointerMove"
                    @pointerup="onPointerUp"
                    @pointercancel="onPointerUp"
                    @click.stop="onImageClick"
                />
                <button ref="closeBtnRef" class="circle-btn close" type="button" aria-label="关闭" @click="close">
                    <i class="pi pi-times" aria-hidden="true"></i>
                </button>
                <div class="controls" @click.stop>
                    <button class="circle-btn" type="button" aria-label="放大" @click="zoomIn">
                        <i class="pi pi-plus" aria-hidden="true"></i>
                    </button>
                    <span class="scale">{{ displayScale }}</span>
                    <button class="circle-btn" type="button" aria-label="缩小" @click="zoomOut">
                        <i class="pi pi-minus" aria-hidden="true"></i>
                    </button>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style lang="less" scoped>
.lightbox {
    position: fixed;
    inset: 0;
    z-index: calc(var(--e-mobile-overlay-z) + 200);
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: rgba(0, 0, 0, 0.8);
    touch-action: none;

    &:focus {
        outline: none;
    }

    img {
        max-width: 90vw;
        max-height: 90vh;
        user-select: none;
        touch-action: none;
        cursor: grab;

        &:active,
        &.dragging {
            cursor: grabbing;
        }
    }

    .circle-btn {
        width: 40px;
        height: 40px;
        border: none;
        border-radius: 50%;
        background-color: rgba(255, 255, 255, 0.15);
        color: #fff;
        font-size: 16px;
        cursor: pointer;
        transition: background-color 0.2s;

        &:hover {
            background-color: rgba(255, 255, 255, 0.3);
        }

        &:focus-visible {
            outline: 2px solid #fff;
            outline-offset: 2px;
        }
    }

    .close {
        position: absolute;
        top: 16px;
        right: 16px;
    }

    .controls {
        position: absolute;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: 12px;

        .scale {
            min-width: 72px;
            text-align: center;
            font-size: 18px;
            color: #fff;
            user-select: none;
        }
    }
}

.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}
</style>
