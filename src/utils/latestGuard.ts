import { getCurrentScope, onScopeDispose, type Ref } from 'vue'

/** 单次请求的最新态令牌，用于判断在途异步结果是否已过期 */
export interface LatestToken {
    /** 当前请求是否仍为最新且未作废 */
    isLatest(): boolean
}

export type LatestRunResult<T> = { stale: true } | { stale: false; value: T }

export interface LatestRunOptions {
    /** 绑定加载态，启动时 true，仍是最新请求结束时 false */
    loading?: Ref<boolean>
}

export interface LatestGuard {
    /** 开启新一轮请求并作废之前的在途请求 */
    next(): LatestToken
    /** 主动使所有在途请求失效（如清空筛选、关闭弹窗、卸载组件或交叉作废） */
    invalidate(): void
    /**
     * 执行带自动 loading 与过期丢弃的异步任务，
     * onLatest 仅在结果仍为最新时调用，且会在解除 loading 之前执行，避免视图先退出骨架屏再写入数据的闪烁。
     */
    run<T>(
        task: (token: LatestToken) => Promise<T>,
        onLatest: (value: T) => void | Promise<void>,
        options?: LatestRunOptions
    ): Promise<LatestRunResult<T>>
}

/**
 * 创建最新请求守卫
 */
export function createLatestGuard(): LatestGuard {
    let seq = 0

    function next(): LatestToken {
        const current = ++seq
        return {
            isLatest: () => current === seq,
        }
    }

    function invalidate(): void {
        seq++
    }

    async function run<T>(
        task: (token: LatestToken) => Promise<T>,
        onLatest: (value: T) => void | Promise<void>,
        options?: LatestRunOptions
    ): Promise<LatestRunResult<T>> {
        const token = next()
        if (options?.loading) options.loading.value = true
        try {
            const value = await task(token)
            if (!token.isLatest()) return { stale: true }
            const maybePromise = onLatest(value)
            if (maybePromise && typeof (maybePromise as PromiseLike<void>).then === 'function') {
                await maybePromise
            }
            return { stale: false, value }
        } finally {
            if (options?.loading && token.isLatest()) {
                options.loading.value = false
            }
        }
    }

    return { next, invalidate, run }
}

/**
 * Vue 组件 / effectScope 专用最新请求守卫
 * 作用域销毁（如组件卸载）时自动 invalidate，防止残留请求回写状态或弹出过期 Toast。
 */
export function useLatestGuard(): LatestGuard {
    const guard = createLatestGuard()
    if (getCurrentScope()) {
        onScopeDispose(() => guard.invalidate())
    }
    return guard
}
