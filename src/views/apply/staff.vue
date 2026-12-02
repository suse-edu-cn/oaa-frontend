<!-- 面试官管理页 /apply/interview/staff -->
<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AutoComplete, Button, Column, DataTable, Dialog, Paginator, Select, Textarea } from 'primevue'

import {
    createInterviewStaff,
    deleteInterviewStaff,
    getInterviewStaffList,
    updateInterviewStaff,
} from '@/api/interview'
import { getUserList } from '@/api/user'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useOrgStore } from '@/stores/org'
import { useTermStore } from '@/stores/term'
import { toastApiError } from '@/utils/apiError'
import setToast from '@/utils/setToast'
import { useMediaQuery } from '@/utils/useMediaQuery'

import type { InterviewStaffItem, UserInfo } from '@/types'
import type { AutoCompleteCompleteEvent } from 'primevue/autocomplete'

const orgStore = useOrgStore()
const termStore = useTermStore()

const staff = ref<InterviewStaffItem[]>([])
const staffLoading = ref(true)
const loadFailed = ref(false)
let staffRequests = 0

// ================= 活动周期 =================
const terms = computed(() => termStore.terms)
const termsLoading = ref(!termStore.loaded)
const filterTermId = ref<number | null>(null)
const tableLoading = computed(() => termsLoading.value || staffLoading.value)

// 加载当前周期的面试官列表
async function loadStaff() {
    const seq = ++staffRequests
    if (!filterTermId.value) {
        staff.value = []
        loadFailed.value = false
        staffLoading.value = false
        return
    }

    staffLoading.value = true
    loadFailed.value = false
    try {
        const resp = await getInterviewStaffList({ term_id: filterTermId.value })
        if (seq !== staffRequests) return
        if (resp?.code == 200) {
            staff.value = resp.data ?? []
        } else {
            staff.value = []
            loadFailed.value = true
            toastApiError('获取面试官列表失败', resp)
        }
    } finally {
        if (seq === staffRequests) staffLoading.value = false
    }
}
// 周期变化（含载入后自动选中第一个）时重新拉取列表
watch(filterTermId, loadStaff)

// 移动端把表格换成卡片列表，单独分页
const isMobile = useMediaQuery('(max-width: 800px)')
const mobileRows = 20
const mobileFirst = ref(0)
const mobileStaff = computed(() => staff.value.slice(mobileFirst.value, mobileFirst.value + mobileRows))
watch(filterTermId, () => {
    mobileFirst.value = 0
})
watch(staff, () => {
    if (mobileFirst.value >= staff.value.length) mobileFirst.value = 0
})

// ================= 人员列表 =================
const users = ref<UserInfo[]>([])
const usersLoading = ref(false)
let userRequests = 0
// 展示学号避免重名
const userOptions = computed(() =>
    users.value.map((u) => ({ id: u.user_id, label: `${u.name ?? ''} (${u.student_id ?? ''})` }))
)
// AutoComplete 的候选人员
const userSuggestions = ref<{ id: number; label: string }[]>([])
function onUserComplete(event: AutoCompleteCompleteEvent) {
    const kw = event.query.trim().toLowerCase()
    userSuggestions.value = kw ? userOptions.value.filter((u) => u.label.toLowerCase().includes(kw)) : userOptions.value
}

// 按部门加载可供选择的人员列表
async function loadUsers() {
    const seq = ++userRequests
    usersLoading.value = true
    try {
        const resp = await getUserList(
            dialogFormDeptId.value ? { department_id: dialogFormDeptId.value } : { is_all: true }
        )
        if (seq !== userRequests) return
        if (resp?.code == 200) {
            users.value = resp.data?.list ?? []
        } else {
            users.value = []
            userSuggestions.value = []
            toastApiError('获取人员列表失败', resp)
        }
    } finally {
        if (seq === userRequests) usersLoading.value = false
    }
}

// ============ 新建 / 编辑面试官 ============
const dialogVisible = ref(false)
const dialogMode = ref<'create' | 'edit'>('create')
const dialogTargetId = ref<number | null>(null)
const dialogFormTermId = ref<number | null>(null)
const dialogFormDeptId = ref<number | null>(null)
const dialogFormUser = ref<{ id: number; label: string } | string | null>(null) // 注：AutoComplete 输入过程中为文本，选中后为人员对象
const dialogFormRemark = ref('')
const dialogFormUserId = computed(() =>
    dialogFormUser.value && typeof dialogFormUser.value === 'object' ? dialogFormUser.value.id : null
)

const editTarget = computed(() => staff.value.find((s) => s.id === dialogTargetId.value))
const dialogCanSave = computed(() => {
    if (dialogMode.value !== 'create') return true
    return dialogFormTermId.value !== null && dialogFormUserId.value !== null
})

function openCreate() {
    //初始化
    dialogMode.value = 'create'
    dialogTargetId.value = null
    dialogFormTermId.value = filterTermId.value
    dialogFormDeptId.value = null
    dialogFormUser.value = null
    userSuggestions.value = []
    // 未选择状态下，先预载全部人员
    loadUsers()
    dialogFormRemark.value = ''
    dialogVisible.value = true
}
function onDialogDeptChange() {
    dialogFormUser.value = null
    userSuggestions.value = []
    loadUsers()
}
function openEdit(item: InterviewStaffItem) {
    dialogMode.value = 'edit'
    dialogTargetId.value = item.id
    dialogFormRemark.value = item.remark
    dialogVisible.value = true
}
const dialogSaving = ref(false)

async function onDialogConfirm() {
    if (dialogSaving.value || !dialogCanSave.value) return
    if (dialogMode.value === 'create') {
        const termId = dialogFormTermId.value
        const userId = dialogFormUserId.value
        if (termId === null || userId === null) return
        const user = users.value.find((u) => u.user_id === userId)
        if (!user) return

        // 简介留空时默认用部门 + 职位
        const remark = dialogFormRemark.value.trim() || `${user.department ?? ''}${user.role ?? ''}`

        dialogSaving.value = true
        try {
            const resp = await createInterviewStaff({
                term_id: termId,
                interviewers: [{ user_id: userId, remark }],
            })
            if (resp?.code == 200) {
                setToast('success', '添加面试官成功')
                dialogVisible.value = false
                await loadStaff()
            } else {
                toastApiError('添加面试官失败', resp)
            }
        } finally {
            dialogSaving.value = false
        }
        return
    }

    const target = staff.value.find((s) => s.id === dialogTargetId.value)
    if (!target) return

    dialogSaving.value = true
    try {
        const resp = await updateInterviewStaff({
            interviewer_id: target.id,
            remark: dialogFormRemark.value.trim(),
        })
        if (resp?.code == 200) {
            target.remark = dialogFormRemark.value.trim()
            setToast('success', '更新面试官成功')
            dialogVisible.value = false
        } else {
            toastApiError('更新面试官失败', resp)
        }
    } finally {
        dialogSaving.value = false
    }
}

// ================= 删除面试官 =================
const deleteVisible = ref(false)
const deleteTarget = ref<InterviewStaffItem | null>(null)

function openDelete(item: InterviewStaffItem) {
    deleteTarget.value = item
    deleteVisible.value = true
}

const deleting = ref(false)
async function onDelete() {
    const target = deleteTarget.value
    if (!target || deleting.value) return

    deleting.value = true
    try {
        const resp = await deleteInterviewStaff(target.id)
        if (resp?.code == 200) {
            staff.value = staff.value.filter((s) => s.id !== target.id)
            setToast('success', `已移除面试官 ${target.name}`)
            deleteVisible.value = false
        } else {
            toastApiError('删除面试官失败', resp)
        }
    } finally {
        deleting.value = false
    }
}

onMounted(async () => {
    orgStore.ensureLoaded()
    try {
        // 打开页面时默认选中第一个活动周期
        await termStore.ensureLoaded()
        filterTermId.value = termStore.terms[0]?.id ?? null
    } finally {
        termsLoading.value = false
    }
    // 没有可选周期时不会触发面试官列表请求，直接结束加载
    if (!filterTermId.value) staffLoading.value = false
})
onBeforeUnmount(() => {
    staffRequests++
    userRequests++
})
</script>

<template>
    <main>
        <h1 class="e-title">面试官管理</h1>

        <!-- 移动端筛选栏 -->
        <div v-if="isMobile" class="filter-bar mobile-filter">
            <label for="staff-term-filter-mobile">活动周期</label>
            <Select
                v-model="filterTermId"
                input-id="staff-term-filter-mobile"
                :options="terms"
                option-label="title"
                option-value="id"
                placeholder="请选择活动周期"
                :loading="termsLoading"
            />
            <Button class="add" icon="pi pi-plus" label="添加面试官" @click="openCreate" />
        </div>

        <!-- 移动端卡片列表 -->
        <div v-if="isMobile" class="e-mobile-list">
            <div v-if="tableLoading" class="e-table-empty">加载中…</div>
            <template v-else>
                <div v-for="s in mobileStaff" :key="s.id" class="e-mobile-card">
                    <div class="staff-head">
                        <span class="name">{{ s.name }}</span>
                        <span class="dept">{{ s.department_name }}</span>
                    </div>
                    <p v-if="s.remark" class="remark">{{ s.remark }}</p>
                    <div class="e-mobile-card-actions">
                        <Button icon="pi pi-pencil" label="编辑" severity="secondary" text @click="openEdit(s)" />
                        <Button icon="pi pi-trash" label="删除" severity="danger" text @click="openDelete(s)" />
                    </div>
                </div>
                <div v-if="loadFailed" class="e-table-empty">
                    <p>面试官列表加载失败，请稍后重试</p>
                    <Button label="重新加载" severity="secondary" size="small" @click="loadStaff" />
                </div>
                <div v-else-if="!staff.length" class="e-table-empty">暂无面试官数据</div>
            </template>
            <Paginator
                v-if="staff.length > mobileRows"
                v-model:first="mobileFirst"
                :rows="mobileRows"
                :total-records="staff.length"
                template="PrevPageLink CurrentPageReport NextPageLink"
                current-page-report-template="{currentPage} / {totalPages}"
                class="pagination"
            />
        </div>

        <!-- PC 端表格 -->
        <DataTable v-else :value="staff" :loading="tableLoading" data-key="id" striped-rows paginator :rows="20">
            <template #header>
                <div class="filter-bar">
                    <label for="staff-term-filter">活动周期</label>
                    <Select
                        v-model="filterTermId"
                        input-id="staff-term-filter"
                        :options="terms"
                        option-label="title"
                        option-value="id"
                        placeholder="请选择活动周期"
                        :loading="termsLoading"
                    />
                    <Button class="add" icon="pi pi-plus" label="添加面试官" @click="openCreate" />
                </div>
            </template>
            <template #empty>
                <div v-if="!tableLoading" class="e-table-empty">
                    <template v-if="loadFailed">
                        <p>面试官列表加载失败，请稍后重试</p>
                        <Button label="重新加载" severity="secondary" size="small" @click="loadStaff" />
                    </template>
                    <template v-else>暂无面试官数据</template>
                </div>
            </template>
            <Column field="id" header="序号" />
            <Column field="name" header="姓名" />
            <Column field="department_name" header="部门" />
            <Column field="remark" header="简介" />
            <Column header="">
                <template #body="{ data }">
                    <div class="row-actions">
                        <Button
                            icon="pi pi-pencil"
                            severity="secondary"
                            text
                            :aria-label="`编辑面试官 ${(data as InterviewStaffItem).name}`"
                            @click="openEdit(data as InterviewStaffItem)"
                        />
                        <Button
                            icon="pi pi-trash"
                            severity="danger"
                            text
                            :aria-label="`删除面试官 ${(data as InterviewStaffItem).name}`"
                            @click="openDelete(data as InterviewStaffItem)"
                        />
                    </div>
                </template>
            </Column>
        </DataTable>

        <!-- 新建 / 编辑面试官 -->
        <Dialog
            v-model:visible="dialogVisible"
            modal
            :closable="!dialogSaving"
            :close-on-escape="!dialogSaving"
            :header="dialogMode === 'create' ? '新建面试官' : '更新面试官'"
            :style="{ width: '24rem' }"
        >
            <div class="e-dialog-fields">
                <template v-if="dialogMode === 'create'">
                    <div>周期</div>
                    <Select
                        v-model="dialogFormTermId"
                        :options="terms"
                        option-label="title"
                        option-value="id"
                        placeholder="请选择周期"
                        fluid
                    />
                    <div>部门</div>
                    <Select
                        v-model="dialogFormDeptId"
                        :options="orgStore.departments"
                        option-label="name"
                        option-value="id"
                        placeholder="请选择部门"
                        show-clear
                        fluid
                        @update:model-value="onDialogDeptChange"
                    />
                    <div>人员</div>
                    <AutoComplete
                        v-model="dialogFormUser"
                        :suggestions="userSuggestions"
                        option-label="label"
                        placeholder="请输入面试官"
                        force-selection
                        fluid
                        dropdown
                        :loading="usersLoading"
                        @complete="onUserComplete"
                    />
                </template>
                <template v-else>
                    <div>人员</div>
                    <div class="dialog-static">{{ editTarget?.name }}</div>
                </template>
                <div>简介</div>
                <Textarea
                    id="staff-remark"
                    v-model="dialogFormRemark"
                    placeholder="请输入简介"
                    fluid
                    rows="3"
                    auto-resize
                />
            </div>
            <template #footer>
                <Button label="取消" severity="secondary" :disabled="dialogSaving" @click="dialogVisible = false" />
                <Button
                    label="保存"
                    :disabled="!dialogCanSave || dialogSaving"
                    :loading="dialogSaving"
                    @click="onDialogConfirm"
                />
            </template>
        </Dialog>

        <!-- 删除面试官 -->
        <ConfirmDialog v-model="deleteVisible" :loading="deleting" @confirm="onDelete">
            是否移除面试官 <b>{{ deleteTarget?.name }}</b
            >？
        </ConfirmDialog>
    </main>
</template>

<style lang="less" scoped>
.filter-bar {
    display: flex;
    align-items: center;
    gap: 0.75rem;

    label {
        font-size: 14px;
        color: var(--p-text-muted-color);
    }

    .add {
        margin-left: auto;
    }
}

.row-actions {
    display: flex;
    gap: 4px;
}

.dialog-static {
    margin: 0;
    line-height: 1.5;
    font-size: 15px;
}

@media screen and (max-width: 800px) {
    .filter-bar {
        flex-wrap: wrap;
        align-items: stretch;
        gap: 6px;

        label {
            width: 100%;
            font-size: 13px;
        }

        .p-select {
            width: 100%;
            margin-bottom: 4px;
        }

        .add {
            width: 100%;
            margin-left: 0;
            justify-content: center;
        }
    }

    .mobile-filter {
        margin-bottom: 12px;
    }

    .staff-head {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 4px 10px;

        .name {
            font-size: 16px;
            font-weight: 600;
        }

        .dept {
            font-size: 13px;
            color: var(--p-text-muted-color);
        }
    }

    .remark {
        margin: 8px 0 0;
        font-size: 13px;
        line-height: 1.7;
        color: var(--p-text-muted-color);
        word-break: break-word;
    }

    .pagination {
        justify-content: center;
        flex-wrap: wrap;
    }
}
</style>
