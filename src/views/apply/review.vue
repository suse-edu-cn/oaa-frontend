<!-- 申请表审核页 /apply/review -->
<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
    Button,
    Checkbox,
    Dialog,
    IconField,
    InputIcon,
    InputText,
    Select,
    Skeleton,
    Tab,
    TabList,
    Tabs,
    Tag,
    Textarea,
} from 'primevue'

import { getApplicationList, getRolesByDepartment } from '@/api/application'
import {
    createInterviewResult,
    exportInterviewResults,
    getInterviewExportFields,
    updateInterviewResult,
} from '@/api/interview'
import ApplicationCard from '@/components/ApplicationCard.vue'
import Lightbox from '@/components/ImageLightbox.vue'
import { useOrgStore } from '@/stores/org'
import { useTermStore } from '@/stores/term'
import { toastApiError } from '@/utils/apiError'
import { isExcelBlob, saveBlob, sanitizeFilename } from '@/utils/download'
import setToast from '@/utils/setToast'

import type {
    ApplicationItem,
    ApplicationListParams,
    ApiResult,
    InterviewExportField,
    InterviewResultSubmitData,
    RoleItem,
} from '@/types'

const orgStore = useOrgStore()
const termStore = useTermStore()

// ================= 周期 =================
const terms = computed(() => termStore.terms)
const termId = ref<number | null>(null)
const termsLoading = ref(!termStore.loaded)

// ================ 申请列表 ================
const tabs = [
    { value: 'all', label: '全部申请' },
    { value: 'unreviewed', label: '未审核' },
    { value: 'reviewed', label: '已审核' },
] as const
type TabValue = (typeof tabs)[number]['value']

const activeTab = ref<TabValue>('all')
const lists = ref<Record<TabValue, ApplicationItem[]>>({ all: [], unreviewed: [], reviewed: [] })
const loadFailed = ref<Record<TabValue, boolean>>({ all: false, unreviewed: false, reviewed: false })
const loading = ref(true)
// 请求序号，快速切换过滤项时丢弃旧响应
let listRequests = 0

const deptId = ref<number | null>(null)
// 周期未就绪时也算加载中，避免先闪空状态
const applicationsLoading = computed(() => termsLoading.value || loading.value)

// 搜索申请人
const searchInput = ref('')
const searchName = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null

watch(searchInput, (value) => {
    if (searchTimer) clearTimeout(searchTimer)
    const next = value.trim()
    searchTimer = setTimeout(() => {
        searchTimer = null
        searchName.value = next
    }, 300)
})

onBeforeUnmount(() => {
    if (searchTimer) clearTimeout(searchTimer)
    listRequests++
    resultRoleRequests++
})

function applyList(target: TabValue, resp: ApiResult<ApplicationItem[]> | undefined) {
    if (resp?.code == 200) {
        lists.value[target] = resp.data ?? []
        loadFailed.value[target] = false
    } else {
        lists.value[target] = []
        loadFailed.value[target] = true
    }
}

async function loadApplications() {
    const seq = ++listRequests
    if (!termId.value) {
        lists.value = { all: [], unreviewed: [], reviewed: [] }
        loadFailed.value = { all: false, unreviewed: false, reviewed: false }
        loading.value = false
        return
    }

    const params: ApplicationListParams = { term_id: termId.value }
    if (deptId.value) params.department_id = deptId.value
    if (searchName.value) params.name = searchName.value

    loading.value = true
    loadFailed.value = { all: false, unreviewed: false, reviewed: false }
    try {
        const [all, unreviewed, reviewed] = await Promise.all([
            getApplicationList(params),
            getApplicationList({ ...params, has_result: false }),
            getApplicationList({ ...params, has_result: true }),
        ])
        if (seq !== listRequests) return

        applyList('all', all)
        applyList('unreviewed', unreviewed)
        applyList('reviewed', reviewed)
        const failed = [all, unreviewed, reviewed].find((resp) => resp?.code != 200)
        if (failed) toastApiError('获取申请列表失败', failed)
    } finally {
        if (seq === listRequests) loading.value = false
    }
}
watch([termId, deptId, searchName], loadApplications)

// ================= 审核 =================
const decisionOptions = ['录取第一志愿', '录取第二志愿', '已调剂', '未通过', '待定']

const reviewVisible = ref(false)
const dialogType = ref<'create' | 'edit'>('create')
const reviewTarget = ref<ApplicationItem | null>(null)
const dialogTitle = computed(() => (dialogType.value === 'create' ? '审核申请' : '修改审核'))
const reviewForm = ref({
    decision: '',
    deptId: null as number | null,
    roleId: null as number | null,
    remark: '',
})

const resultRoles = ref<RoleItem[]>([])
const rolesLoading = ref(false)
let resultRoleRequests = 0
async function loadResultRoles(departmentId: number) {
    const seq = ++resultRoleRequests
    rolesLoading.value = true
    try {
        const resp = await getRolesByDepartment(departmentId)
        if (seq !== resultRoleRequests) return
        if (resp?.code == 200) {
            resultRoles.value = resp.data ?? []
        } else {
            resultRoles.value = []
            toastApiError('获取职位列表失败', resp)
        }
    } finally {
        if (seq === resultRoleRequests) rolesLoading.value = false
    }
}

function onResultDeptChange() {
    reviewForm.value.roleId = null
    resultRoles.value = []
    if (reviewForm.value.deptId) {
        loadResultRoles(reviewForm.value.deptId)
    } else {
        resultRoleRequests++
        rolesLoading.value = false
    }
}

function isReviewed(a: ApplicationItem) {
    return activeTab.value === 'reviewed' || Boolean(a.operator_user_id) || Boolean(a.decision && a.decision !== '待定')
}

function openReview(a: ApplicationItem) {
    dialogType.value = isReviewed(a) ? 'edit' : 'create'
    reviewTarget.value = a
    reviewForm.value = {
        decision: a.decision || '',
        deptId: a.result?.department_id || null,
        roleId: a.result?.role_id || null,
        remark: a.decision_remark || '',
    }
    resultRoles.value = []
    // 预填了部门时拉取对应职位，否则作废在途请求避免覆盖
    if (reviewForm.value.deptId) {
        loadResultRoles(reviewForm.value.deptId)
    } else {
        resultRoleRequests++
        rolesLoading.value = false
    }
    reviewVisible.value = true
}

const reviewCanSave = computed(() => {
    if (!reviewForm.value.decision) return false
    if (reviewForm.value.decision === '已调剂') {
        return reviewForm.value.deptId !== null && reviewForm.value.roleId !== null
    }
    return true
})
const reviewSaving = ref(false)

async function onReviewConfirm() {
    if (reviewSaving.value || !reviewCanSave.value) return
    const app = reviewTarget.value
    const decision = reviewForm.value.decision
    if (!app || !decision) return

    const isEdit = dialogType.value === 'edit'
    const data: InterviewResultSubmitData = {
        application_id: app.id,
        decision,
        remark: reviewForm.value.remark.trim(),
    }
    // 录取按对应志愿的部门 / 职位提交，已调剂按表单选择提交
    if (decision === '已调剂') {
        data.result_department_id = reviewForm.value.deptId
        data.result_role_id = reviewForm.value.roleId
    } else if (decision === '录取第一志愿' || decision === '录取第二志愿') {
        const choice = decision === '录取第一志愿' ? app.first_choice : app.second_choice
        if (!choice?.department_id || !choice?.role_id) {
            const label = decision === '录取第一志愿' ? '第一' : '第二'
            setToast('error', '无法提交审核', `该申请缺少${label}志愿的部门或职位`)
            return
        }
        data.result_department_id = choice.department_id
        data.result_role_id = choice.role_id
    }

    reviewSaving.value = true
    try {
        const resp = isEdit ? await updateInterviewResult(data) : await createInterviewResult(data)
        if (resp?.code == 200) {
            setToast('success', isEdit ? '审核已更新' : '审核已提交')
            reviewVisible.value = false
            // 三个 Tab 一起刷新，保证审核结果在各 Tab 间一致
            await loadApplications()
        } else {
            toastApiError(isEdit ? '更新审核失败' : '提交审核失败', resp)
        }
    } finally {
        reviewSaving.value = false
    }
}

// ================= 导出申请表 =================
const exportVisible = ref(false)
const exportFields = ref<InterviewExportField[]>([])
const exportChecked = ref<boolean[]>([])
const exportTotalFields = ref(0)
const exportFieldsLoading = ref(false)
const exportSaving = ref(false)
const exportTermId = ref<number | null>(null)
const exportDeptId = ref<number | null>(null)
const exportStatus = ref<'all' | 'reviewed' | 'unreviewed'>('all')
const exportStatusOptions: { label: string; value: 'all' | 'reviewed' | 'unreviewed' }[] = [
    { label: '所有', value: 'all' },
    { label: '已审核', value: 'reviewed' },
    { label: '未审核', value: 'unreviewed' },
]
let exportFieldRequests = 0

async function loadExportFields() {
    const seq = ++exportFieldRequests
    exportFieldsLoading.value = true
    try {
        const resp = await getInterviewExportFields()
        if (seq !== exportFieldRequests) return
        if (resp?.code == 200) {
            const fields = [...(resp.data?.fields ?? [])].sort((a, b) => a.index - b.index)
            exportFields.value = fields
            // 以后端 total_fields 为准
            exportTotalFields.value = Math.max(resp.data?.total_fields ?? 0, ...fields.map((f) => f.index + 1), 0)
            const allBits = resp.data?.all_bits ?? ''
            // 位状态以 all_bits 为准，默认全选
            exportChecked.value = fields.map((field) => allBits[field.index] !== '0')
        } else {
            toastApiError('获取导出字段失败', resp)
        }
    } finally {
        if (seq === exportFieldRequests) exportFieldsLoading.value = false
    }
}

function openExport() {
    exportTermId.value = termId.value
    exportDeptId.value = null
    exportStatus.value = 'all'
    exportFields.value = []
    exportChecked.value = []
    exportTotalFields.value = 0
    exportVisible.value = true
    loadExportFields()
}

// 清空字段勾选
function resetExportFields() {
    exportChecked.value = exportFields.value.map(() => false)
}

// 按字段下标拼 01 位状态串
// e.g. index 0 未选、1 选中、2 未选 => 010...
const exportFieldsBits = computed(() => {
    const bits = Array.from({ length: exportTotalFields.value }, () => '0')
    exportFields.value.forEach((field, i) => {
        if (exportChecked.value[i]) bits[field.index] = '1'
    })
    return bits.join('')
})

const exportCanSubmit = computed(
    () =>
        !exportFieldsLoading.value &&
        !exportSaving.value &&
        Boolean(exportTermId.value) &&
        exportChecked.value.some(Boolean)
)

async function onExport() {
    if (!exportTermId.value || exportSaving.value) return

    const term = terms.value.find((item) => item.id === exportTermId.value)
    exportSaving.value = true
    try {
        const resp = await exportInterviewResults({
            term_id: exportTermId.value,
            fields: exportFieldsBits.value,
            ...(exportDeptId.value ? { department_id: exportDeptId.value } : {}),
            ...(exportStatus.value === 'all' ? {} : { has_result: exportStatus.value === 'reviewed' }),
        })
        if (resp instanceof Blob && isExcelBlob(resp)) {
            saveBlob(resp, `${sanitizeFilename(term?.title || '面试结果')}_面试结果.xlsx`)
            exportVisible.value = false
            setToast('success', '导出成功', '文件已开始下载')
            return
        }
        toastApiError('导出申请表失败', resp instanceof Blob ? undefined : resp)
    } finally {
        exportSaving.value = false
    }
}

// ================= 展示辅助 =================
// 图片预览 lightbox
const previewVisible = ref(false)
const previewUrl = ref('')
function previewAvatar(url: string) {
    previewUrl.value = url
    previewVisible.value = true
}

onMounted(async () => {
    // 用于把志愿里的部门 / 职位 id 显示为名称
    orgStore.ensureLoaded()
    try {
        // 打开页面时默认选中第一个活动周期，由 watch 触发申请列表加载
        await termStore.ensureLoaded()
        termId.value = termStore.terms[0]?.id ?? null
    } finally {
        termsLoading.value = false
    }
    if (!termId.value) {
        loading.value = false
    }
})
</script>

<template>
    <main>
        <h1 class="e-title">审核申请</h1>

        <div class="filter-bar">
            <label for="review-term">活动周期</label>
            <Select
                v-model="termId"
                input-id="review-term"
                :options="terms"
                option-label="title"
                option-value="id"
                placeholder="请选择活动周期"
                :loading="termsLoading"
            />
            <label for="review-dept">部门</label>
            <Select
                v-model="deptId"
                input-id="review-dept"
                :options="orgStore.departments"
                option-label="name"
                option-value="id"
                placeholder="全部部门"
                show-clear
            />
            <Button label="导出申请表" icon="pi pi-download" class="export-button" @click="openExport" />
        </div>

        <div class="list-toolbar">
            <Tabs v-model:value="activeTab" class="status-tabs">
                <TabList>
                    <Tab v-for="tab in tabs" :key="tab.value" :value="tab.value">
                        {{ tab.label }}
                        <Tag :value="lists[tab.value].length" class="tab-count" severity="secondary" />
                    </Tab>
                </TabList>
            </Tabs>
            <IconField class="search-field">
                <InputIcon class="pi pi-search" />
                <InputText v-model="searchInput" placeholder="搜索申请人" aria-label="搜索申请人" fluid />
            </IconField>
        </div>

        <!-- 加载中骨架屏，结构与申请卡片一致 -->
        <div v-if="applicationsLoading" class="skeleton-list">
            <div v-for="i in 3" :key="i" class="e-skeleton-card">
                <Skeleton class="s-head" :width="`${42 + (i % 3) * 9}%`" height="22px" />
                <div class="s-fields">
                    <Skeleton
                        v-for="j in 4"
                        :key="j"
                        height="15px"
                        :width="j === 4 ? '40%' : `${50 + ((i + j) % 3) * 14}%`"
                    />
                </div>
            </div>
        </div>

        <div v-else-if="loadFailed[activeTab]" class="e-empty">
            <i class="pi pi-times-circle icon"></i>
            <p>申请列表加载失败，请稍后重试</p>
            <Button label="重新加载" severity="secondary" size="small" @click="loadApplications" />
        </div>

        <div v-else-if="!lists[activeTab].length" class="e-empty">
            <i class="pi pi-times-circle icon"></i>
            <p>暂无符合条件的申请</p>
        </div>

        <template v-else>
            <ApplicationCard
                v-for="a in lists[activeTab]"
                :key="a.id"
                :application="a"
                review-mode
                @preview="previewAvatar"
                @review="openReview"
            />
        </template>

        <!-- 头像灯箱预览 -->
        <Lightbox v-model="previewVisible" :src="previewUrl" alt="用户头像" />

        <!-- 审核申请 -->
        <Dialog
            v-model:visible="reviewVisible"
            modal
            :closable="!reviewSaving"
            :close-on-escape="!reviewSaving"
            :header="dialogTitle"
            :style="{ width: '24rem' }"
        >
            <div class="e-dialog-fields">
                <div>审核结果</div>
                <Select v-model="reviewForm.decision" :options="decisionOptions" placeholder="请选择审核结果" fluid />
                <template v-if="reviewForm.decision === '已调剂'">
                    <div>部门</div>
                    <Select
                        v-model="reviewForm.deptId"
                        :options="orgStore.departments"
                        option-label="name"
                        option-value="id"
                        placeholder="请选择部门"
                        fluid
                        @update:model-value="onResultDeptChange"
                    />
                    <div>职位</div>
                    <Select
                        v-model="reviewForm.roleId"
                        :options="resultRoles"
                        option-label="name"
                        option-value="id"
                        placeholder="请选择职位"
                        fluid
                        :loading="rolesLoading"
                        :disabled="!reviewForm.deptId"
                    />
                </template>
                <div>备注</div>
                <Textarea v-model="reviewForm.remark" placeholder="请输入审核备注" fluid rows="3" auto-resize />
            </div>
            <template #footer>
                <Button label="取消" severity="secondary" :disabled="reviewSaving" @click="reviewVisible = false" />
                <Button
                    label="提交"
                    :disabled="!reviewCanSave || reviewSaving"
                    :loading="reviewSaving"
                    @click="onReviewConfirm"
                />
            </template>
        </Dialog>

        <!-- 导出申请表 -->
        <Dialog
            v-model:visible="exportVisible"
            modal
            :closable="!exportSaving"
            :close-on-escape="!exportSaving"
            header="导出申请表"
            :style="{ width: '34rem' }"
        >
            <div class="e-dialog-fields export-dialog">
                <label for="export-term">招新/换届周期</label>
                <Select
                    v-model="exportTermId"
                    input-id="export-term"
                    :options="terms"
                    option-label="title"
                    option-value="id"
                    placeholder="请选择活动周期"
                    fluid
                />
                <label for="export-dept">部门</label>
                <Select
                    v-model="exportDeptId"
                    input-id="export-dept"
                    :options="orgStore.departments"
                    option-label="name"
                    option-value="id"
                    placeholder="全部部门"
                    show-clear
                    fluid
                />
                <label for="export-status">审核状态</label>
                <Select
                    v-model="exportStatus"
                    input-id="export-status"
                    :options="exportStatusOptions"
                    option-label="label"
                    option-value="value"
                    fluid
                />

                <div class="export-fields-title">导出字段</div>
                <!-- 字段数据加载骨架 -->
                <div v-if="exportFieldsLoading" class="export-skeleton">
                    <Skeleton v-for="i in 10" :key="i" height="18px" :width="`${55 + (i % 3) * 15}%`" />
                </div>
                <div v-else-if="!exportFields.length" class="e-empty export-empty">
                    <p>暂无可导出字段</p>
                    <Button label="重新加载" size="small" severity="secondary" @click="loadExportFields" />
                </div>
                <div v-else class="export-fields">
                    <div v-for="(field, i) in exportFields" :key="field.index" class="export-field">
                        <Checkbox v-model="exportChecked[i]" :input-id="`export-field-${field.index}`" binary />
                        <label :for="`export-field-${field.index}`">{{ field.label }}</label>
                    </div>
                </div>
            </div>
            <template #footer>
                <Button
                    label="重置"
                    severity="secondary"
                    class="export-reset-button"
                    :disabled="exportFieldsLoading || exportSaving || !exportChecked.some(Boolean)"
                    @click="resetExportFields"
                />
                <Button label="取消" severity="secondary" :disabled="exportSaving" @click="exportVisible = false" />
                <Button
                    label="导出"
                    icon="pi pi-download"
                    :disabled="!exportCanSubmit"
                    :loading="exportSaving"
                    @click="onExport"
                />
            </template>
        </Dialog>
    </main>
</template>

<style lang="less" scoped>
.filter-bar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 1.5em;

    label {
        font-size: 14px;
        color: var(--p-text-muted-color);
    }

    .p-select {
        width: 240px;
    }

    .export-button {
        margin-left: auto;
    }
}

.export-dialog {
    width: 100%;
}

.export-fields-title {
    font-size: 14px;
    color: var(--p-text-muted-color);
}

.export-skeleton,
.export-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 18px;
    width: 100%;
}

.export-field {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;

    label {
        font-size: 14px;
        cursor: pointer;
    }
}

.export-empty {
    width: 100%;
    padding: 1em 0;
}

// 重置放在弹窗左下角，取消 / 导出保持右侧
.export-reset-button {
    margin-right: auto;
}

.list-toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 1.5em;
}

.status-tabs {
    flex: 1;
    min-width: 0;

    .tab-count {
        margin-left: 6px;
    }
}

.search-field {
    flex: 0 1 260px;
    width: 260px;
}

@media screen and (max-width: 800px) {
    .filter-bar {
        flex-wrap: wrap;
        align-items: stretch;
        gap: 6px;
        margin-bottom: 1.25em;

        label {
            width: 100%;
            font-size: 13px;
            line-height: 1.6;

            & + .p-select {
                margin-bottom: 4px;
            }
        }

        .p-select {
            width: 100%;
        }

        .export-button {
            width: 100%;
            margin-left: 0;
        }
    }

    .export-skeleton,
    .export-fields {
        grid-template-columns: 1fr;
    }

    .list-toolbar {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;
        margin-bottom: 1.25em;
    }

    .search-field {
        flex: 1 1 auto;
        width: 100%;
    }

    .status-tabs {
        :deep(.p-tablist),
        :deep(.p-tablist-tab-list) {
            width: 100%;
        }

        :deep(.p-tab) {
            flex: 1;
            justify-content: center;
            padding: 10px 4px;
            font-size: 14px;
        }
    }

    .pagination {
        justify-content: center;
        flex-wrap: wrap;
    }
}
</style>
