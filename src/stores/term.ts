import { ref } from 'vue'
import { defineStore } from 'pinia'

import { getTermList } from '@/api/term'
import { toastApiError } from '@/utils/apiError'
import { fromDate } from '@/utils/date'
import type { TermInfo } from '@/types'

/**
 * 活动周期引用数据
 *
 * 周期列表在多个页面 / 组件中使用
 * 周期增删改后由调用方执行 refresh()，避免各页面各自拉取数据
 */
export const useTermStore = defineStore('term', () => {
    const terms = ref<TermInfo[]>([])
    const loaded = ref(false)
    const loading = ref(false)
    const isInTerm = ref(false)
    // 并发调用共享请求
    let inflight: Promise<boolean> | null = null
    // refresh() 递增序号发起新请求，避免复用变更前的在途请求
    let requestSeq = 0

    /**
     * 重新判定当前是否处于任一周期内
     * 周期区间取申请提交期开始 ~ 面试审核期结束，与首页进行中周期的判定一致
     */
    function refreshIsInTerm() {
        const today = fromDate(new Date())
        isInTerm.value = terms.value.some((t) => today >= t.edit_period.start_at && today <= t.query_period.end_at)
    }

    async function fetchTerms(seq: number): Promise<boolean> {
        loading.value = true
        try {
            const resp = await getTermList()
            if (seq !== requestSeq) return loaded.value
            if (resp?.code == 200) {
                terms.value = resp.data ?? []
                loaded.value = true
                refreshIsInTerm()
                return true
            }
            toastApiError('获取活动周期列表失败', resp)
            loaded.value = false
            return false
        } finally {
            if (seq === requestSeq) loading.value = false
        }
    }

    function run(force: boolean): Promise<boolean> {
        if (!force && loaded.value) return Promise.resolve(true)
        if (!force && inflight) return inflight

        const seq = ++requestSeq
        const promise = fetchTerms(seq).finally(() => {
            if (inflight === promise) inflight = null
        })
        inflight = promise
        return promise
    }

    function ensureLoaded(): Promise<boolean> {
        return run(false)
    }

    function refresh(): Promise<boolean> {
        return run(true)
    }

    return { terms, loaded, loading, isInTerm, ensureLoaded, refresh }
})
