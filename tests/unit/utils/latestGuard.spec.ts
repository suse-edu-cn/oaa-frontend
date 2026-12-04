// @vitest-environment node
import { effectScope, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { createLatestGuard, useLatestGuard } from '@/utils/latestGuard'
import { deferred } from '../../helpers/deferred'

describe('utils/latestGuard', () => {
    it('next() 递增令牌，仅有最后一次调用保持 isLatest() === true', () => {
        const guard = createLatestGuard()
        const first = guard.next()
        expect(first.isLatest()).toBe(true)

        const second = guard.next()
        expect(first.isLatest()).toBe(false)
        expect(second.isLatest()).toBe(true)

        guard.invalidate()
        expect(second.isLatest()).toBe(false)
    })

    it('run() 在乱序返回时丢弃旧响应，且仅在最新请求完成时关闭 loading', async () => {
        const guard = createLatestGuard()
        const loading = ref(false)
        const applied: string[] = []
        const firstGate = deferred<string>()
        const secondGate = deferred<string>()

        const p1 = guard.run(
            () => firstGate.promise,
            (value) => {
                applied.push(value)
            },
            { loading }
        )
        expect(loading.value).toBe(true)

        const p2 = guard.run(
            () => secondGate.promise,
            (value) => {
                // onLatest 必须在解除 loading 之前执行，避免先退出骨架屏再写数据
                expect(loading.value).toBe(true)
                applied.push(value)
            },
            { loading }
        )
        expect(loading.value).toBe(true)

        // 旧请求先返回：标记为 stale，不调用 onLatest，也不提前把 loading 置 false
        firstGate.resolve('old')
        expect(await p1).toEqual({ stale: true })
        expect(applied).toEqual([])
        expect(loading.value).toBe(true)

        // 新请求返回：执行 onLatest 并复位 loading
        secondGate.resolve('new')
        expect(await p2).toEqual({ stale: false, value: 'new' })
        expect(applied).toEqual(['new'])
        expect(loading.value).toBe(false)
    })

    it('run() 中最新请求先于旧请求返回时同样丢弃旧请求', async () => {
        const guard = createLatestGuard()
        const loading = ref(false)
        const onLatest = vi.fn()
        const firstGate = deferred<string>()
        const secondGate = deferred<string>()

        const p1 = guard.run(() => firstGate.promise, onLatest, { loading })
        const p2 = guard.run(() => secondGate.promise, onLatest, { loading })

        secondGate.resolve('new')
        expect(await p2).toEqual({ stale: false, value: 'new' })
        expect(onLatest).toHaveBeenCalledTimes(1)
        expect(onLatest).toHaveBeenCalledWith('new')
        expect(loading.value).toBe(false)

        firstGate.resolve('old')
        expect(await p1).toEqual({ stale: true })
        expect(onLatest).toHaveBeenCalledTimes(1)
        expect(loading.value).toBe(false)
    })

    it('run() 支持异步 onLatest，等待完成后才解除 loading', async () => {
        const guard = createLatestGuard()
        const loading = ref(false)
        const postGate = deferred<void>()

        const p = guard.run(
            async () => 'payload',
            async () => {
                await postGate.promise
            },
            { loading }
        )

        // 等待 task 完成后、onLatest 尚未完成前，loading 仍为 true
        await Promise.resolve()
        expect(loading.value).toBe(true)

        postGate.resolve()
        expect(await p).toEqual({ stale: false, value: 'payload' })
        expect(loading.value).toBe(false)
    })

    it('run() 抛出异常时，仅最新请求复位 loading', async () => {
        const guard = createLatestGuard()
        const loading = ref(false)
        const onLatest = vi.fn()
        const firstGate = deferred<string>()
        const secondGate = deferred<string>()

        const p1 = guard.run(() => firstGate.promise, onLatest, { loading })
        const p2 = guard.run(() => secondGate.promise, onLatest, { loading })

        firstGate.reject(new Error('old boom'))
        await expect(p1).rejects.toThrow('old boom')
        expect(loading.value).toBe(true)

        secondGate.reject(new Error('new boom'))
        await expect(p2).rejects.toThrow('new boom')
        expect(loading.value).toBe(false)
        expect(onLatest).not.toHaveBeenCalled()
    })

    it('invalidate() 主动使在途 run() 失效', async () => {
        const guard = createLatestGuard()
        const onLatest = vi.fn()
        const gate = deferred<string>()

        const p = guard.run(() => gate.promise, onLatest)
        guard.invalidate()
        gate.resolve('late')

        expect(await p).toEqual({ stale: true })
        expect(onLatest).not.toHaveBeenCalled()
    })

    it('useLatestGuard() 在 effectScope 销毁时自动作废在途请求', async () => {
        const scope = effectScope()
        const onLatest = vi.fn()
        const gate = deferred<string>()
        let promise!: Promise<{ stale: true } | { stale: false; value: string }>

        scope.run(() => {
            const guard = useLatestGuard()
            promise = guard.run(() => gate.promise, onLatest)
        })

        scope.stop()
        gate.resolve('after-unmount')

        expect(await promise).toEqual({ stale: true })
        expect(onLatest).not.toHaveBeenCalled()
    })

    it('useLatestGuard() 在无响应式作用域外调用也能正常工作', async () => {
        const guard = useLatestGuard()
        let captured = 0
        const res = await guard.run(
            async () => 42,
            (val) => {
                captured = val
            }
        )
        expect(res).toEqual({ stale: false, value: 42 })
        expect(captured).toBe(42)
    })
})
