import { ref } from 'vue'
import { defineStore } from 'pinia'

import { getDepartmentList, getRoleList } from '@/api/org'
import { toastApiError } from '@/utils/apiError'
import { createLatestGuard } from '@/utils/latestGuard'
import type { DepartmentItem, RoleItem } from '@/types'

/** 部门 & 职位架构引用数据 */
export const useOrgStore = defineStore('org', () => {
    const departments = ref<DepartmentItem[]>([])
    const roles = ref<RoleItem[]>([])
    const loaded = ref(false)

    let inflight: Promise<boolean> | null = null
    const requestGuard = createLatestGuard()

    async function fetchAll(): Promise<boolean> {
        await requestGuard.run(
            () => Promise.all([getDepartmentList(), getRoleList()]),
            ([deptResp, roleResp]) => {
                if (deptResp?.code == 200) {
                    departments.value = deptResp.data ?? []
                } else {
                    toastApiError('获取部门列表失败', deptResp)
                }

                if (roleResp?.code == 200) {
                    roles.value = roleResp.data ?? []
                } else {
                    toastApiError('获取职位列表失败', roleResp)
                }

                // 两项都成功才算加载完成，失败时下次进入页面仍会重试
                loaded.value = deptResp?.code == 200 && roleResp?.code == 200
            }
        )
        return loaded.value
    }

    function run(force: boolean): Promise<boolean> {
        if (!force && loaded.value) return Promise.resolve(true)
        if (!force && inflight) return inflight

        const task = fetchAll().finally(() => {
            if (inflight === task) inflight = null
        })
        inflight = task
        return task
    }

    /** 首次调用时请求，并发调用合并为一次，之后直接复用缓存 */
    async function ensureLoaded() {
        await run(false)
    }
    async function refresh() {
        await run(true)
    }

    return { departments, roles, loaded, ensureLoaded, refresh }
})
