<!-- 申请表单：创建（/apply/new）与编辑（/apply/edit/:id）共用 -->
<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'

import { Button, Checkbox, DatePicker, InputText, Message, Select, Skeleton, Textarea, ToggleSwitch } from 'primevue'

import { getDepartmentsByRole, getRolesByDepartment } from '@/api/application'
import ImageUploader from '@/components/ImageUploader.vue'
import { useOrgStore } from '@/stores/org'
import { useTermStore } from '@/stores/term'
import { toastApiError } from '@/utils/apiError'
import { APPLICATION_FIELD_LIMITS, getApplicationFormErrors } from '@/utils/applicationFormValidation'
import { fromDate, toDate } from '@/utils/date'
import setToast from '@/utils/setToast'

import type { DepartmentItem, ApplicationFormPrefill, ApplicationFormData, RoleItem } from '@/types'

const props = withDefaults(
    defineProps<{
        /** 预填数据，编辑页由申请数据构造，创建页留空 */
        initial?: ApplicationFormPrefill
        /** 活动周期是否仅展示（编辑页不可修改） */
        termDisabled?: boolean
        submitLabel?: string
        submitIcon?: string
        /** 提交请求进行中，由页面的请求状态驱动 */
        submitting?: boolean
    }>(),
    {
        initial: () => ({}),
        termDisabled: false,
        submitLabel: '提交申请',
        submitIcon: 'pi pi-send',
        submitting: false,
    }
)

const emit = defineEmits<{ submit: [data: ApplicationFormData, termId: number | null] }>()

// 提交失败时用于把视图带回表单顶部
const formRoot = ref<HTMLElement | null>(null)

const orgStore = useOrgStore()
const termStore = useTermStore()
const LIMIT = APPLICATION_FIELD_LIMITS

// 预填即为基线，此后的改动才视为已交互
const p = props.initial
const formData = ref({
    termId: p.termId ?? null,
    college: p.college ?? '',
    major_class: p.major_class ?? '',
    gender: p.gender ?? '',
    phone: p.phone ?? '',
    qq: p.qq ?? '',
    political_status: p.political_status ?? '',
    avatar: p.avatar ?? '',
    firstDept: p.firstDept ?? null,
    firstRole: p.firstRole ?? null,
    secondDept: p.secondDept ?? null,
    secondRole: p.secondRole ?? null,
    allow_adjust: p.allow_adjust ?? false,
    resume: p.resume ?? '',
    reason: p.reason ?? '',
})
const birthDate = ref<Date | null>(toDate(p.birth_date))
// 信息属实确认
const confirmed = ref(false)
const uid = useId()
const confirmId = useId()
const fieldId = (name: string) => `${uid}-${name}`

// ================= 周期 =================
const terms = computed(() => termStore.terms)

const avatarUrl = ref(p.avatar_url ?? '')

function onAvatarUploaded() {
    setToast('success', '头像上传成功', '')
}

// ================= 志愿 =================
// 各志愿过滤后的可选项：null 表示未过滤（回退到全量列表），[] 表示当前条件下无可选条目
const firstRoles = ref<RoleItem[] | null>(null)
const secondRoles = ref<RoleItem[] | null>(null)
const firstDepts = ref<DepartmentItem[] | null>(null)
const secondDepts = ref<DepartmentItem[] | null>(null)
// 选项请求进行中时禁用对应下拉
const firstRolesLoading = ref(false)
const secondRolesLoading = ref(false)
const firstDeptsLoading = ref(false)
const secondDeptsLoading = ref(false)
// 递增序号，防止快速切换 A -> B -> A 时旧请求覆盖新结果或提前解除禁用
let firstRoleSeq = 0
let secondRoleSeq = 0
let firstDeptSeq = 0
let secondDeptSeq = 0

// 获取部门下可供申请的职位
// 返回 null 表示请求失败，避免把失败当成空列表处理
async function fetchRoles(departmentId: number | null): Promise<RoleItem[] | null> {
    if (!departmentId) return null
    const resp = await getRolesByDepartment(departmentId)
    if (resp?.code == 200) return resp.data ?? []
    toastApiError('获取职位列表失败', resp)
    return null
}

const firstDeptOptions = computed(() => firstDepts.value ?? orgStore.departments)
const secondDeptOptions = computed(() => secondDepts.value ?? orgStore.departments)
const firstRoleOptions = computed(() => firstRoles.value ?? orgStore.roles)
const secondRoleOptions = computed(() => secondRoles.value ?? orgStore.roles)

// 获取职位可供申请的部门，null 语义同上
async function fetchDepts(roleId: number | null): Promise<DepartmentItem[] | null> {
    if (!roleId) return null
    const resp = await getDepartmentsByRole(roleId)
    if (resp?.code == 200) return resp.data ?? []
    toastApiError('获取部门列表失败', resp)
    return null
}

// 切换部门后刷新对应职位，并清空已选职位
async function onFirstDeptChange() {
    const deptId = formData.value.firstDept
    const seq = ++firstRoleSeq
    // 部门选项不再受职位约束，作废在途部门查询并恢复全量可选
    firstDeptSeq++
    firstDeptsLoading.value = false
    firstDepts.value = null
    formData.value.firstRole = null
    if (!deptId) {
        firstRoles.value = null
        firstRolesLoading.value = false
        return
    }
    firstRoles.value = []
    firstRolesLoading.value = true
    try {
        const roles = await fetchRoles(deptId)
        if (seq !== firstRoleSeq) return
        // 请求失败时返回 null，回退全量职位避免卡死；成功返回 [] 则保持空列表
        firstRoles.value = roles
    } finally {
        if (seq === firstRoleSeq) firstRolesLoading.value = false
    }
}
async function onSecondDeptChange() {
    const deptId = formData.value.secondDept
    const seq = ++secondRoleSeq
    secondDeptSeq++
    secondDeptsLoading.value = false
    secondDepts.value = null
    formData.value.secondRole = null
    if (!deptId) {
        secondRoles.value = null
        secondRolesLoading.value = false
        return
    }
    secondRoles.value = []
    secondRolesLoading.value = true
    try {
        const roles = await fetchRoles(deptId)
        if (seq !== secondRoleSeq) return
        secondRoles.value = roles
    } finally {
        if (seq === secondRoleSeq) secondRolesLoading.value = false
    }
}

// 切换职位后刷新可供申请的部门，过滤部门选项
async function onFirstRoleChange() {
    const roleId = formData.value.firstRole
    const seq = ++firstDeptSeq
    if (!roleId) {
        firstDepts.value = null
        firstDeptsLoading.value = false
        return
    }
    firstDeptsLoading.value = true
    try {
        const depts = await fetchDepts(roleId)
        if (seq !== firstDeptSeq) return
        // 请求失败时只解除职位对部门的过滤，保留用户已选的部门
        if (depts === null) {
            firstDepts.value = null
            return
        }
        firstDepts.value = depts
        // 当前部门已不可申请该职位时清空，职位选项随之恢复全量
        if (formData.value.firstDept && !depts.some((d) => d.id === formData.value.firstDept)) {
            formData.value.firstDept = null
            firstRoleSeq++
            firstRolesLoading.value = false
            firstRoles.value = null
        }
    } finally {
        if (seq === firstDeptSeq) firstDeptsLoading.value = false
    }
}
async function onSecondRoleChange() {
    const roleId = formData.value.secondRole
    const seq = ++secondDeptSeq
    if (!roleId) {
        secondDepts.value = null
        secondDeptsLoading.value = false
        return
    }
    secondDeptsLoading.value = true
    try {
        const depts = await fetchDepts(roleId)
        if (seq !== secondDeptSeq) return
        if (depts === null) {
            secondDepts.value = null
            return
        }
        secondDepts.value = depts
        if (formData.value.secondDept && !depts.some((d) => d.id === formData.value.secondDept)) {
            formData.value.secondDept = null
            secondRoleSeq++
            secondRolesLoading.value = false
            secondRoles.value = null
        }
    } finally {
        if (seq === secondDeptSeq) secondDeptsLoading.value = false
    }
}

// 预填了志愿时，拉取对应的可选项
async function loadPrefillOptions() {
    const { firstDept, secondDept, firstRole, secondRole } = formData.value
    const r1Seq = ++firstRoleSeq
    const r2Seq = ++secondRoleSeq
    const d1Seq = ++firstDeptSeq
    const d2Seq = ++secondDeptSeq
    const [firstRoleOpts, secondRoleOpts, firstDeptOpts, secondDeptOpts] = await Promise.all([
        fetchRoles(firstDept),
        fetchRoles(secondDept),
        fetchDepts(firstRole),
        fetchDepts(secondRole),
    ])
    // 期间用户已改动时丢弃过期结果，请求失败保留未过滤状态
    if (r1Seq === firstRoleSeq && firstRoleOpts !== null) firstRoles.value = firstRoleOpts
    if (r2Seq === secondRoleSeq && secondRoleOpts !== null) secondRoles.value = secondRoleOpts
    if (d1Seq === firstDeptSeq && firstDeptOpts !== null) firstDepts.value = firstDeptOpts
    if (d2Seq === secondDeptSeq && secondDeptOpts !== null) secondDepts.value = secondDeptOpts
}

// ================= 校验 =================
const maxBirthDate = new Date()
maxBirthDate.setHours(0, 0, 0, 0)

const touched = reactive(new Set<string>()) // 已交互过的字段
const submitted = ref(false) // 是否点过提交
const baseline = { ...formData.value }
const baselineBirthDate = fromDate(birthDate.value)
// 边填边显示其格式错误
watch(
    [formData, birthDate],
    () => {
        for (const key of Object.keys(formData.value) as (keyof typeof baseline)[]) {
            if (formData.value[key] !== baseline[key]) touched.add(key)
        }
        if (fromDate(birthDate.value) !== baselineBirthDate) touched.add('birth_date')
    },
    { deep: true }
)

// 校验各字段
const allErrors = computed<Record<string, string>>(() =>
    getApplicationFormErrors(
        { ...formData.value, birth_date: fromDate(birthDate.value) },
        { termDisabled: props.termDisabled }
    )
)

// 页面显示错误
const errors = computed(() =>
    Object.fromEntries(Object.entries(allErrors.value).filter(([field]) => submitted.value || touched.has(field)))
)

// ================= 提交 =================
function onSubmit() {
    if (props.submitting) return

    // 提交时把校验结果整体交给用户
    submitted.value = true
    const missing = Object.values(allErrors.value)
    if (missing.length) {
        setToast('warn', '请完善申请信息', missing[0])
        void nextTick(() => formRoot.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }))
        return
    }

    // 此处用于收窄类型
    const { firstDept, firstRole, secondDept, secondRole } = formData.value
    if (!firstDept || !firstRole || !secondDept || !secondRole) return

    emit(
        'submit',
        {
            college: formData.value.college.trim(),
            major_class: formData.value.major_class.trim(),
            gender: formData.value.gender,
            phone: formData.value.phone.trim(),
            qq: formData.value.qq.trim(),
            political_status: formData.value.political_status.trim(),
            birth_date: fromDate(birthDate.value),
            avatar: formData.value.avatar,
            first_choice: { department_id: firstDept, role_id: firstRole },
            second_choice: { department_id: secondDept, role_id: secondRole },
            allow_adjust: formData.value.allow_adjust,
            resume: formData.value.resume.trim(),
            reason: formData.value.reason.trim(),
        },
        formData.value.termId
    )
}

// PrimeVue Select / DatePicker 透传 ARIA 到实际可聚焦内部控件，保持外层样式不变
function selectA11yPt(field: string) {
    return {
        label: {
            'aria-invalid': Boolean(errors.value[field]),
            'aria-describedby': `${fieldId(field)}-error`,
        },
    }
}

function datePickerA11yPt(field: string) {
    return {
        pcInputText: {
            root: {
                'aria-invalid': Boolean(errors.value[field]),
                'aria-describedby': `${fieldId(field)}-error`,
            },
        },
    }
}

// 下拉选项（周期 / 部门 / 职位）加载完成前用骨架占位
const optionsLoading = ref(true)

onMounted(async () => {
    try {
        await Promise.all([orgStore.ensureLoaded(), termStore.ensureLoaded(), loadPrefillOptions()])
    } finally {
        optionsLoading.value = false
    }
})

onBeforeUnmount(() => {
    firstRoleSeq++
    secondRoleSeq++
    firstDeptSeq++
    secondDeptSeq++
})
</script>

<template>
    <div ref="formRoot">
        <div class="form-body">
            <div class="form-main">
                <!-- 周期 -->
                <div class="form-section">
                    <h2>申请周期</h2>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('termId')">活动周期</label>
                            <Skeleton v-if="optionsLoading" height="32px" width="100%" />
                            <Select
                                :input-id="fieldId('termId')"
                                :pt="termDisabled ? undefined : selectA11yPt('termId')"
                                v-else
                                v-model="formData.termId"
                                :options="terms"
                                option-label="title"
                                option-value="id"
                                placeholder="请选择要申请的活动周期"
                                :disabled="termDisabled"
                            />
                            <Message v-if="termDisabled" variant="simple" />
                            <Message
                                v-else
                                :id="fieldId('termId') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.termId }}
                            </Message>
                        </div>
                    </div>
                </div>

                <!-- 个人信息 -->
                <div class="form-section">
                    <h2>个人信息</h2>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('name')">姓名</label>
                            <InputText :id="fieldId('name')" :model-value="props.initial?.name || '—'" disabled />
                            <Message variant="simple" />
                        </div>
                        <div class="form-item">
                            <label :for="fieldId('student_id')">学号</label>
                            <InputText
                                :id="fieldId('student_id')"
                                :model-value="props.initial?.student_id || '—'"
                                disabled
                            />
                            <Message variant="simple" />
                        </div>
                    </div>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('college')">学院</label>
                            <InputText
                                :id="fieldId('college')"
                                :aria-invalid="Boolean(errors.college)"
                                :aria-describedby="fieldId('college') + '-error'"
                                v-model="formData.college"
                                placeholder="请输入学院"
                                :maxlength="LIMIT.college"
                            />
                            <Message :id="fieldId('college') + '-error'" severity="error" size="small" variant="simple">
                                {{ errors.college }}
                            </Message>
                        </div>
                        <div class="form-item">
                            <label :for="fieldId('major_class')">班级</label>
                            <InputText
                                :id="fieldId('major_class')"
                                :aria-invalid="Boolean(errors.major_class)"
                                :aria-describedby="fieldId('major_class') + '-error'"
                                v-model="formData.major_class"
                                placeholder="如：计科241"
                                :maxlength="LIMIT.major_class"
                            />
                            <Message
                                :id="fieldId('major_class') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.major_class }}
                            </Message>
                        </div>
                    </div>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('gender')">性别</label>
                            <Select
                                :input-id="fieldId('gender')"
                                :pt="selectA11yPt('gender')"
                                v-model="formData.gender"
                                :options="['男', '女']"
                                placeholder="请选择"
                            />
                            <Message :id="fieldId('gender') + '-error'" severity="error" size="small" variant="simple">
                                {{ errors.gender }}
                            </Message>
                        </div>
                        <div class="form-item">
                            <label :for="fieldId('birth_date')">出生日期</label>
                            <DatePicker
                                :input-id="fieldId('birth_date')"
                                :pt="datePickerA11yPt('birth_date')"
                                v-model="birthDate"
                                date-format="yy-mm-dd"
                                placeholder="请选择出生日期"
                                :max-date="maxBirthDate"
                            />
                            <Message
                                :id="fieldId('birth_date') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.birth_date }}
                            </Message>
                        </div>
                    </div>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('phone')">手机号</label>
                            <InputText
                                :id="fieldId('phone')"
                                :aria-invalid="Boolean(errors.phone)"
                                :aria-describedby="fieldId('phone') + '-error'"
                                v-model="formData.phone"
                                placeholder="请输入手机号"
                            />
                            <Message :id="fieldId('phone') + '-error'" severity="error" size="small" variant="simple">
                                {{ errors.phone }}
                            </Message>
                        </div>
                        <div class="form-item">
                            <label :for="fieldId('qq')">QQ</label>
                            <InputText
                                :id="fieldId('qq')"
                                :aria-invalid="Boolean(errors.qq)"
                                :aria-describedby="fieldId('qq') + '-error'"
                                v-model="formData.qq"
                                placeholder="请输入 QQ 号"
                            />
                            <Message :id="fieldId('qq') + '-error'" severity="error" size="small" variant="simple">
                                {{ errors.qq }}
                            </Message>
                        </div>
                    </div>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('political_status')">政治面貌</label>
                            <InputText
                                :id="fieldId('political_status')"
                                :aria-invalid="Boolean(errors.political_status)"
                                :aria-describedby="fieldId('political_status') + '-error'"
                                v-model="formData.political_status"
                                placeholder="请输入政治面貌"
                                :maxlength="LIMIT.political_status"
                            />
                            <Message
                                :id="fieldId('political_status') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.political_status }}
                            </Message>
                        </div>
                    </div>
                </div>

                <!-- 志愿 -->
                <div class="form-section">
                    <h2>志愿</h2>

                    <h3>第一志愿</h3>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('firstDept')">部门</label>
                            <Skeleton v-if="optionsLoading" height="2.5rem" width="100%" />
                            <Select
                                :input-id="fieldId('firstDept')"
                                :pt="selectA11yPt('firstDept')"
                                v-else
                                v-model="formData.firstDept"
                                :options="firstDeptOptions"
                                option-label="name"
                                option-value="id"
                                placeholder="请选择部门"
                                :disabled="firstDeptsLoading"
                                @change="onFirstDeptChange"
                            />
                            <Message
                                :id="fieldId('firstDept') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.firstDept }}
                            </Message>
                        </div>
                        <div class="form-item">
                            <label :for="fieldId('firstRole')">职位</label>
                            <Skeleton v-if="optionsLoading" height="2.5rem" width="100%" />
                            <Select
                                :input-id="fieldId('firstRole')"
                                :pt="selectA11yPt('firstRole')"
                                v-else
                                v-model="formData.firstRole"
                                :options="firstRoleOptions"
                                option-label="name"
                                option-value="id"
                                placeholder="请选择职位"
                                :disabled="firstRolesLoading"
                                @change="onFirstRoleChange"
                            />
                            <Message
                                :id="fieldId('firstRole') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.firstRole }}
                            </Message>
                        </div>
                    </div>

                    <h3>第二志愿</h3>
                    <div class="form-grid">
                        <div class="form-item">
                            <label :for="fieldId('secondDept')">部门</label>
                            <Skeleton v-if="optionsLoading" height="2.5rem" width="100%" />
                            <Select
                                :input-id="fieldId('secondDept')"
                                :pt="selectA11yPt('secondDept')"
                                v-else
                                v-model="formData.secondDept"
                                :options="secondDeptOptions"
                                option-label="name"
                                option-value="id"
                                placeholder="请选择部门"
                                :disabled="secondDeptsLoading"
                                @change="onSecondDeptChange"
                            />
                            <Message
                                :id="fieldId('secondDept') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.secondDept }}
                            </Message>
                        </div>
                        <div class="form-item">
                            <label :for="fieldId('secondRole')">职位</label>
                            <Skeleton v-if="optionsLoading" height="2.5rem" width="100%" />
                            <Select
                                :input-id="fieldId('secondRole')"
                                :pt="selectA11yPt('secondRole')"
                                v-else
                                v-model="formData.secondRole"
                                :options="secondRoleOptions"
                                option-label="name"
                                option-value="id"
                                placeholder="请选择职位"
                                :disabled="secondRolesLoading"
                                @change="onSecondRoleChange"
                            />
                            <Message
                                :id="fieldId('secondRole') + '-error'"
                                severity="error"
                                size="small"
                                variant="simple"
                            >
                                {{ errors.secondRole }}
                            </Message>
                        </div>
                    </div>
                    <div class="form-item">
                        <label :for="fieldId('allow_adjust')">是否服从调剂</label>
                        <ToggleSwitch :input-id="fieldId('allow_adjust')" v-model="formData.allow_adjust" />
                    </div>
                </div>

                <!-- 材料 -->
                <div class="form-section">
                    <h2>申请材料</h2>
                    <div class="form-item">
                        <label :for="fieldId('resume')">简历</label>
                        <Textarea
                            :id="fieldId('resume')"
                            :aria-invalid="Boolean(errors.resume)"
                            :aria-describedby="fieldId('resume') + '-error'"
                            v-model="formData.resume"
                            rows="5"
                            placeholder="个人经历、项目经历等"
                            :maxlength="LIMIT.resume"
                        />
                        <div class="char-count">{{ formData.resume.length }} / {{ LIMIT.resume }}</div>
                        <Message :id="fieldId('resume') + '-error'" severity="error" size="small" variant="simple">
                            {{ errors.resume }}
                        </Message>
                    </div>
                    <div class="form-item">
                        <label :for="fieldId('reason')">申请理由</label>
                        <Textarea
                            :id="fieldId('reason')"
                            :aria-invalid="Boolean(errors.reason)"
                            :aria-describedby="fieldId('reason') + '-error'"
                            v-model="formData.reason"
                            rows="5"
                            placeholder="希望加入的理由"
                            :maxlength="LIMIT.reason"
                        />
                        <div class="char-count">{{ formData.reason.length }} / {{ LIMIT.reason }}</div>
                        <Message :id="fieldId('reason') + '-error'" severity="error" size="small" variant="simple">
                            {{ errors.reason }}
                        </Message>
                    </div>
                </div>
            </div>

            <!-- 照片 -->
            <div class="form-image">
                <ImageUploader
                    v-model:uri="formData.avatar"
                    v-model:url="avatarUrl"
                    scene="application"
                    width="var(--photo-width, 160px)"
                    height="var(--photo-height, 180px)"
                    alt="照片"
                    aria-label="上传本人真实照片"
                    :aria-invalid="Boolean(errors.avatar)"
                    :aria-describedby="fieldId('avatar') + '-error'"
                    @uploaded="onAvatarUploaded"
                />
                <div class="tip">上传本人真实照片，大小不得超过 4MB</div>
                <Message :id="fieldId('avatar') + '-error'" severity="error" size="small" variant="simple">
                    {{ errors.avatar }}
                </Message>
            </div>
        </div>

        <div class="confirm-row">
            <Checkbox v-model="confirmed" :input-id="confirmId" binary />
            <label :for="confirmId">我确认以上填写信息均属实</label>
        </div>

        <Button
            :label="submitLabel"
            :icon="submitIcon"
            :disabled="!confirmed || submitting"
            :loading="submitting"
            @click="onSubmit"
        />&nbsp;
        <slot />
    </div>
</template>

<style lang="less" scoped>
// 表单主体：左侧为各项字段，右侧为本人照片
.form-body {
    display: flex;
    align-items: flex-start;
    gap: 48px;

    .form-main {
        // 表单左侧，各项输入字段
        flex: 1;
        min-width: 0;
    }

    .form-section {
        // 表单分组
        padding-bottom: 16px;
        margin-bottom: 24px;
        border-bottom: 1px solid var(--e-border-subtle);

        &:last-of-type {
            border-bottom: none;
            margin-bottom: 0;
        }

        h2 {
            margin: 0 0 1em;
            font-size: 20px;
        }

        h3 {
            margin: 0 0 0.75em;
            font-size: 17px;
        }
    }

    .form-grid {
        // 表单双栏布局
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
    }

    .form-item {
        // 表单项
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;

        label {
            font-size: 14px;
            color: var(--p-text-muted-color);
        }

        .p-select,
        .p-inputtext,
        .p-datepicker,
        .p-textarea {
            width: 100%;
        }

        // 校验提示固定占一行，出错时表单不跳动
        .p-message {
            min-height: 1.25em;
        }

        // 字数提示靠右贴住输入框，不额外占一行
        .char-count {
            align-self: flex-end;
            font-size: 12px;
            line-height: 1.4;
            color: var(--p-text-muted-color);
        }
    }
}

// 照片
.form-image {
    --photo-width: 160px;
    --photo-height: 180px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    width: var(--photo-width);

    .tip {
        font-size: 14px;
        line-height: 1.5;
        text-align: center;
        color: var(--p-text-muted-color);
    }

    .p-message {
        min-height: 1.25em;
    }
}

.confirm-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1.5rem;
    font-size: 14px;

    label {
        cursor: pointer;
    }
}

@media screen and (max-width: 800px) {
    .form-body .form-grid {
        grid-template-columns: 1fr;
    }

    // 窄屏时照片移到表单上方
    .form-body {
        flex-direction: column-reverse;
        align-items: center;
        gap: 24px;
    }

    .form-main {
        width: 100%;
    }

    .form-image {
        --photo-width: 140px;
        --photo-height: 160px;
    }
}
</style>
