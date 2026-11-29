import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }))

vi.mock('@/utils/setToast', () => ({ default: toast }))

import { registerServiceWorker } from '@/utils/pwa'

/** 更新检查间隔 */
const UPDATE_CHECK_INTERVAL = 30 * 60 * 1000

type Listener = (event: Event) => void

/** 构造可控的 navigator.serviceWorker 并挂载 */
function stubServiceWorker({
    controlled = false,
    readyState = 'loading',
}: { controlled?: boolean; readyState?: DocumentReadyState } = {}) {
    Object.defineProperty(document, 'readyState', { value: readyState, configurable: true })
    const listeners = new Map<string, Set<Listener>>()
    const update = vi.fn(() => Promise.resolve() as Promise<never>)
    const registration = { update } as unknown as ServiceWorkerRegistration

    const container = {
        controller: controlled ? ({} as ServiceWorker) : null,
        register: vi.fn(() => Promise.resolve(registration)),
        addEventListener(type: string, listener: Listener) {
            const set = listeners.get(type) ?? new Set<Listener>()
            set.add(listener)
            listeners.set(type, set)
        },
        removeEventListener(type: string, listener: Listener) {
            listeners.get(type)?.delete(listener)
        },
        /** 模拟浏览器派发 SW 事件 */
        emit(type: string) {
            for (const listener of listeners.get(type) ?? []) listener(new Event(type))
        },
    }

    Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true })

    return { container, update }
}

/** 等待 promise 链完成 */
function flushPromises(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0))
}

const cleanups: (() => void)[] = []

function registerTracked() {
    const cleanup = registerServiceWorker()
    cleanups.push(cleanup)
    return cleanup
}

beforeEach(() => {
    vi.useRealTimers()
})

afterEach(() => {
    while (cleanups.length) cleanups.pop()?.()
    Reflect.deleteProperty(navigator, 'serviceWorker')
    Reflect.deleteProperty(document, 'visibilityState')
    Reflect.deleteProperty(document, 'readyState')
})

describe('utils/pwa', () => {
    it('环境不支持 Service Worker 时直接返回', () => {
        expect('serviceWorker' in navigator).toBe(false)
        expect(() => registerServiceWorker()).not.toThrow()
    })

    it('页面 load 之后才注册，注册后立即检查一次更新', async () => {
        const { container, update } = stubServiceWorker()

        registerTracked()
        expect(container.register).not.toHaveBeenCalled()

        window.dispatchEvent(new Event('load'))
        await flushPromises()

        expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
        expect(update).toHaveBeenCalledTimes(1)
    })

    it('按固定间隔检查更新', async () => {
        vi.useFakeTimers()
        const { update } = stubServiceWorker()

        registerTracked()
        window.dispatchEvent(new Event('load'))
        await vi.advanceTimersByTimeAsync(0)
        expect(update).toHaveBeenCalledTimes(1)

        await vi.advanceTimersByTimeAsync(UPDATE_CHECK_INTERVAL)
        expect(update).toHaveBeenCalledTimes(2)

        await vi.advanceTimersByTimeAsync(UPDATE_CHECK_INTERVAL)
        expect(update).toHaveBeenCalledTimes(3)
    })

    it('回到前台时检查更新，停留在后台时不检查', async () => {
        const { update } = stubServiceWorker()

        registerTracked()
        window.dispatchEvent(new Event('load'))
        await flushPromises()
        expect(update).toHaveBeenCalledTimes(1)

        document.dispatchEvent(new Event('visibilitychange'))
        expect(update).toHaveBeenCalledTimes(2)

        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
        document.dispatchEvent(new Event('visibilitychange'))
        expect(update).toHaveBeenCalledTimes(2)
    })

    it('检查更新失败时忽略，后续检查照常进行', async () => {
        vi.useFakeTimers()
        const { update } = stubServiceWorker()
        update.mockRejectedValueOnce(new Error('offline'))

        registerTracked()
        window.dispatchEvent(new Event('load'))
        await vi.advanceTimersByTimeAsync(0)
        expect(update).toHaveBeenCalledTimes(1)

        await vi.advanceTimersByTimeAsync(UPDATE_CHECK_INTERVAL)
        expect(update).toHaveBeenCalledTimes(2)
    })

    it('注册失败时不抛异常', async () => {
        const { container } = stubServiceWorker()
        container.register.mockRejectedValueOnce(new Error('insecure context'))

        registerTracked()

        expect(() => window.dispatchEvent(new Event('load'))).not.toThrow()
        await flushPromises()
    })

    it('新版本接管时提示刷新，且只提示一次', () => {
        const { container } = stubServiceWorker({ controlled: true })

        registerTracked()

        container.emit('controllerchange')
        expect(toast).toHaveBeenCalledTimes(1)
        expect(toast).toHaveBeenCalledWith('info', '发现新版本', '刷新页面后即可使用新版本')

        container.emit('controllerchange')
        expect(toast).toHaveBeenCalledTimes(1)
    })

    it('首次安装不提示刷新，但同一标签页后续版本接管时正常提示', () => {
        const { container } = stubServiceWorker({ controlled: false })

        registerTracked()
        // 首次安装触发的 controllerchange 不弹提示，但标记为已受控
        container.emit('controllerchange')
        expect(toast).not.toHaveBeenCalled()

        // 后续新版本接管时提示一次刷新
        container.emit('controllerchange')
        expect(toast).toHaveBeenCalledTimes(1)
        expect(toast).toHaveBeenCalledWith('info', '发现新版本', '刷新页面后即可使用新版本')
    })

    it('页面已 complete 时直接注册，无需再等待 load 事件', async () => {
        const { container, update } = stubServiceWorker({ readyState: 'complete' })

        registerTracked()
        await flushPromises()

        expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
        expect(update).toHaveBeenCalledTimes(1)
    })

    it('调用返回的清理句柄会移除监听并清理定时检查', async () => {
        vi.useFakeTimers()
        const { container, update } = stubServiceWorker({ controlled: true })

        const dispose = registerTracked()
        window.dispatchEvent(new Event('load'))
        await vi.advanceTimersByTimeAsync(0)
        expect(update).toHaveBeenCalledTimes(1)
        expect(vi.getTimerCount()).toBe(1)

        dispose()
        expect(vi.getTimerCount()).toBe(0)

        document.dispatchEvent(new Event('visibilitychange'))
        expect(update).toHaveBeenCalledTimes(1)

        container.emit('controllerchange')
        expect(toast).not.toHaveBeenCalled()
    })
})
