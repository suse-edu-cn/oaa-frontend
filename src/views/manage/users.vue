<!-- 用户管理页 /manage/users -->
<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { Button, Column, DataTable, IconField, InputIcon, InputText, Paginator, Select } from 'primevue'

import { batchUpdateUsers, deleteUser, getUserList } from '@/api/user'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useOrgStore } from '@/stores/org'
import { toastApiError } from '@/utils/apiError'
import { initAuthStore } from '@/utils/initAuthStore'
import setToast from '@/utils/setToast'
import { useMediaQuery } from '@/utils/useMediaQuery'
import type { UserBatchUpdateItem, UserInfo } from '@/types'

// 部门和职位的下拉菜单
const authStore = useAuthStore()
const orgStore = useOrgStore()

const users = ref<UserInfo[]>([])
const loading = ref(true)

const filterDepartment = ref<string | null>(null)
const filterRole = ref<string | null>(null)
const keyword = ref('')

// 条件筛选
const filteredUsers = computed(() => {
    const dept = filterDepartment.value
    const role = filterRole.value
    const kw = keyword.value.trim().toLowerCase()
    return users.value.filter((u) => {
        if (dept && u.department !== dept) return false
        if (role && u.role !== role) return false
        if (kw && ![u.name, u.username, u.student_id].some((v) => (v ?? '').toLowerCase().includes(kw))) return false
        return true
    })
})

// 移动端表格换成卡片列表
const isMobile = useMediaQuery('(max-width: 800px)')
const mobileRows = 20
const mobileFirst = ref(0)
const mobileUsers = computed(() => filteredUsers.value.slice(mobileFirst.value, mobileFirst.value + mobileRows))
watch([filterDepartment, filterRole, keyword], () => {
    mobileFirst.value = 0
})
watch(filteredUsers, () => {
    if (mobileFirst.value >= filteredUsers.value.length) mobileFirst.value = 0
})

// 删除用户
const deleteVisible = ref(false)
const deleteTarget = ref<UserInfo | null>(null)
const deleting = ref(false)

function openDelete(user: UserInfo) {
    deleteTarget.value = user
    deleteVisible.value = true
}

async function onDelete() {
    const target = deleteTarget.value
    if (!target || deleting.value) return

    deleting.value = true
    try {
        const resp = await deleteUser(target.user_id)

        if (resp?.code == 200) {
            // 前端同步移除该用户
            users.value = users.value.filter((u) => u.user_id !== target.user_id)
            delete drafts.value[target.user_id]
            setToast('success', '删除成功', `已删除用户 ${target.name}（${target.username}）`)
            deleteVisible.value = false
        } else {
            toastApiError('删除失败', resp)
        }
    } finally {
        deleting.value = false
    }
}

// 批量调整部门
const drafts = ref<Record<number, { department: string; role: string }>>({})
const savingBatch = ref(false)
// 与列表原始数据比对，找出有改动的用户
const changedUsers = computed(() =>
    users.value.filter((u) => {
        const d = drafts.value[u.user_id]
        return d && (d.department !== u.department || d.role !== u.role)
    })
)
// 重置已调整的数据
function resetDrafts() {
    const next: Record<number, { department: string; role: string }> = {}
    for (const u of users.value) {
        next[u.user_id] = { department: u.department, role: u.role }
    }
    drafts.value = next
}

async function reloadUsers() {
    const userResp = await getUserList({ is_all: true })
    if (userResp?.code == 200) {
        users.value = userResp.data?.list ?? []
        resetDrafts()
    } else {
        toastApiError('获取用户列表失败', userResp)
    }
}

async function onSaveBatch() {
    if (savingBatch.value || !changedUsers.value.length) return

    const payload: UserBatchUpdateItem[] = []
    for (const u of changedUsers.value) {
        const d = drafts.value[u.user_id]
        if (!d) continue
        payload.push({
            user_id: u.user_id,
            // name 反查 id，反查不到说明部门 / 职位缓存与数据不符
            department_id: orgStore.departments.find((dep) => dep.name === d.department)?.id ?? 0,
            role_id: orgStore.roles.find((r) => r.name === d.role)?.id ?? 0,
        })
    }
    if (payload.some((p) => !p.department_id || !p.role_id)) {
        setToast('error', '保存失败', '存在无法匹配的部门或职位，请刷新页面后重试')
        return
    }

    const updatedSelf = payload.some((p) => p.user_id === authStore.userInfo?.user_id)

    savingBatch.value = true
    try {
        const resp = await batchUpdateUsers(payload)

        if (resp?.code == 200) {
            // 本地同步改动，无需重新拉取列表
            for (const u of users.value) {
                const d = drafts.value[u.user_id]
                if (d) {
                    u.department = d.department
                    u.role = d.role
                }
            }
            setToast('success', '保存成功', `已更新 ${payload.length} 个用户的部门 / 职位`)
            if (updatedSelf) await initAuthStore()
        } else if (resp?.code == 400 && Array.isArray(resp.data)) {
            const detail = resp.data.map((item) => `${item.name}：${item.error_message}`).join('\n')
            setToast('error', '部分用户更新失败', detail)
            // 部分成功时重拉列表与草稿对齐后端真实状态，避免重试重复提交已更新行
            await reloadUsers()
            if (updatedSelf) await initAuthStore()
        } else {
            toastApiError('保存失败', resp)
        }
    } finally {
        savingBatch.value = false
    }
}

onMounted(async () => {
    try {
        await Promise.all([reloadUsers(), orgStore.ensureLoaded()])
    } finally {
        loading.value = false
    }
})
</script>

<template>
    <main>
        <h1 class="e-title">用户管理</h1>

        <!-- 移动端卡片 BEGIN -->
        <template v-if="isMobile">
            <div class="filter-bar mobile-filter">
                <Select
                    v-model="filterDepartment"
                    :options="orgStore.departments"
                    option-label="name"
                    option-value="name"
                    placeholder="全部部门"
                    show-clear
                />
                <Select
                    v-model="filterRole"
                    :options="orgStore.roles"
                    option-label="name"
                    option-value="name"
                    placeholder="全部职位"
                    show-clear
                />
                <IconField class="search">
                    <InputIcon class="pi pi-search" />
                    <InputText v-model="keyword" placeholder="搜索姓名 / 昵称 / 学号" fluid />
                </IconField>
                <Button
                    icon="pi pi-save"
                    label="保存"
                    :disabled="!changedUsers.length"
                    :loading="savingBatch"
                    @click="onSaveBatch"
                />
            </div>

            <div v-if="loading" class="e-table-empty">加载中......</div>
            <div v-else class="e-mobile-list">
                <div v-for="u in mobileUsers" :key="u.user_id" class="e-mobile-card">
                    <div class="user-head">
                        <div class="info">
                            <span class="name">{{ u.name }}</span>
                            <span class="sub">昵称：{{ u.username }}</span>
                            <span class="sub">学号：{{ u.student_id }}</span>
                        </div>
                        <Button
                            icon="pi pi-trash"
                            severity="danger"
                            text
                            :aria-label="`删除用户 ${u.name}`"
                            @click="openDelete(u)"
                        />
                    </div>
                    <div class="user-field">
                        <label :for="`dept-${u.user_id}`">部门</label>
                        <Select
                            v-model="drafts[u.user_id].department"
                            :input-id="`dept-${u.user_id}`"
                            :options="orgStore.departments"
                            option-label="name"
                            option-value="name"
                            fluid
                        />
                    </div>
                    <div class="user-field">
                        <label :for="`role-${u.user_id}`">职位</label>
                        <Select
                            v-model="drafts[u.user_id].role"
                            :input-id="`role-${u.user_id}`"
                            :options="orgStore.roles"
                            option-label="name"
                            option-value="name"
                            fluid
                        />
                    </div>
                </div>
                <div v-if="!filteredUsers.length" class="e-table-empty">
                    {{ users.length ? '没有符合条件的用户' : '暂无用户数据' }}
                </div>
            </div>

            <Paginator
                v-if="filteredUsers.length > mobileRows"
                v-model:first="mobileFirst"
                :rows="mobileRows"
                :total-records="filteredUsers.length"
                template="PrevPageLink CurrentPageReport NextPageLink"
                current-page-report-template="{currentPage} / {totalPages}"
                class="pagination"
            />
        </template>
        <!-- 移动端卡片 END -->

        <DataTable
            v-else
            :value="filteredUsers"
            :loading="loading"
            data-key="user_id"
            striped-rows
            paginator
            :rows="20"
            :rows-per-page-options="[20, 50]"
            class="user-manage-table"
        >
            <template #header>
                <!-- 顶部筛选栏 -->
                <div class="filter-bar">
                    <Select
                        v-model="filterDepartment"
                        :options="orgStore.departments"
                        option-label="name"
                        option-value="name"
                        placeholder="全部部门"
                        show-clear
                    />
                    <Select
                        v-model="filterRole"
                        :options="orgStore.roles"
                        option-label="name"
                        option-value="name"
                        placeholder="全部职位"
                        show-clear
                    />
                    <IconField class="search">
                        <InputIcon class="pi pi-search" />
                        <InputText v-model="keyword" placeholder="搜索姓名 / 昵称 / 学号" fluid />
                    </IconField>
                    <Button
                        icon="pi pi-save"
                        label="保存"
                        :disabled="!changedUsers.length"
                        :loading="savingBatch"
                        @click="onSaveBatch"
                    />
                </div>
            </template>
            <template #empty>
                <div class="e-table-empty">
                    {{ users.length ? '没有符合条件的用户' : '暂无用户数据' }}
                </div>
            </template>
            <Column field="user_id" header="序号" sortable />
            <Column field="name" header="姓名" sortable />
            <Column field="username" header="昵称" />
            <Column field="student_id" header="学号" sortable />
            <Column field="department" header="部门">
                <template #body="{ data }">
                    <Select
                        v-model="drafts[data.user_id].department"
                        :options="orgStore.departments"
                        option-label="name"
                        option-value="name"
                        fluid
                    />
                </template>
            </Column>
            <Column field="role" header="职位">
                <template #body="{ data }">
                    <Select
                        v-model="drafts[data.user_id].role"
                        :options="orgStore.roles"
                        option-label="name"
                        option-value="name"
                        fluid
                    />
                </template>
            </Column>
            <Column header="">
                <template #body="{ data }">
                    <Button
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        :aria-label="`删除用户 ${(data as UserInfo).name}`"
                        @click="openDelete(data as UserInfo)"
                    />
                </template>
            </Column>
        </DataTable>

        <!-- 删除用户对话框 -->
        <ConfirmDialog v-model="deleteVisible" :loading="deleting" @confirm="onDelete">
            <!-- <p> -->
            是否删除用户 <b>{{ deleteTarget?.name }}</b
            >（{{ deleteTarget?.username }}）？
            <!-- </p> -->
        </ConfirmDialog>
    </main>
</template>

<style lang="less" scoped>
.filter-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;

    .search {
        flex: 1;
        min-width: 14rem;
    }
}

@media screen and (max-width: 800px) {
    .filter-bar {
        display: grid;
        grid-template-columns: 1fr;
        gap: 8px;

        .search {
            min-width: 0;
        }

        .p-button {
            width: 100%;
            justify-content: center;
        }
    }

    .mobile-filter {
        margin-bottom: 12px;
    }

    .user-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;

        .info {
            display: flex;
            flex-direction: column;
            min-width: 0;
            gap: 2px;
        }

        .name {
            font-size: 16px;
            font-weight: 600;
            margin-bottom: 0.5em;
        }

        .sub {
            font-size: 13px;
            color: var(--p-text-muted-color);
            word-break: break-all;
        }
    }

    .user-field {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 8px;

        label {
            flex: 0 0 3em;
            font-size: 13px;
            color: var(--p-text-muted-color);
        }

        .p-select {
            flex: 1;
            min-width: 0;
        }
    }

    .pagination {
        margin-top: 4px;
        justify-content: center;
        flex-wrap: wrap;
    }
}
</style>
