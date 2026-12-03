<!-- 组织管理页 /manage/org -->
<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { Button, Column, DataTable, Dialog, InputNumber, InputText, ToggleSwitch } from 'primevue'

import { createDepartment, createRole, updateDepartment, updateRole } from '@/api/org'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useOrgStore } from '@/stores/org'
import { toastApiError } from '@/utils/apiError'
import setToast from '@/utils/setToast'
import type { DepartmentItem, RoleItem } from '@/types'

const orgStore = useOrgStore()

// 首次进入时部门 / 职位列表尚未加载，表格显示加载 spinner
const loading = ref(true)

/** =========== 部门管理 BEGIN =========== */
const deptDialogVisible = ref(false)
const deptDialogMode = ref<'create' | 'edit'>('create')
const deptTargetId = ref<number | null>(null)
const deptFormName = ref('')
const deptFormActive = ref(true)
// 停用二次确认
const confirmDeptVisible = ref(false)
let deptDeactivateConfirmed = false
const deptSaving = ref(false)

const deptDialogTitle = computed(() => `${deptDialogMode.value === 'create' ? '新建' : '更新'}部门`)
const deptCanSave = computed(() => deptFormName.value.trim() !== '')

function openDeptCreate() {
    deptDialogMode.value = 'create'
    deptTargetId.value = null
    deptFormName.value = ''
    deptFormActive.value = true
    deptDeactivateConfirmed = false
    confirmDeptVisible.value = false
    deptDialogVisible.value = true
}

function openDeptEdit(item: DepartmentItem) {
    deptDialogMode.value = 'edit'
    deptTargetId.value = item.id
    deptFormName.value = item.name
    deptFormActive.value = item.is_active
    deptDeactivateConfirmed = false
    confirmDeptVisible.value = false
    deptDialogVisible.value = true
}

// 编辑已有部门时，关闭启用开关需二次确认
function onDeptActiveChange(value: boolean) {
    if (deptDialogMode.value === 'edit' && !value) {
        deptDeactivateConfirmed = false
        confirmDeptVisible.value = true
    }
}
// 确认停用部门
function confirmDept() {
    deptDeactivateConfirmed = true
    deptFormActive.value = false
    confirmDeptVisible.value = false
}
watch(confirmDeptVisible, (visible) => {
    if (!visible && !deptDeactivateConfirmed) {
        deptFormActive.value = true
    }
})

async function onDeptConfirm() {
    if (deptSaving.value) return
    const name = deptFormName.value.trim()
    if (!name) return
    // 不允许重名
    if (orgStore.departments.some((i) => i.name === name && i.id !== deptTargetId.value)) {
        setToast('error', `${deptDialogTitle.value}失败`, `名称 “${name}” 已存在`)
        return
    }

    deptSaving.value = true
    try {
        const resp =
            deptDialogMode.value === 'create'
                ? await createDepartment({ name, type: '部门' })
                : await updateDepartment({
                      department_id: deptTargetId.value!,
                      name,
                      type: '部门',
                      is_active: deptFormActive.value,
                  })

        if (resp?.code == 200) {
            setToast('success', deptDialogMode.value === 'create' ? `${name}部门已新建` : `${name}部门已更新`)
            deptDialogVisible.value = false
            // 刷新 org 缓存
            await orgStore.refresh()
        } else {
            toastApiError(`${deptDialogTitle.value}失败`, resp)
        }
    } finally {
        deptSaving.value = false
    }
}
/** ============ 部门管理 END ============ */

/** =========== 职位管理 BEGIN =========== */
const roleDialogVisible = ref(false)
const roleDialogMode = ref<'create' | 'edit'>('create')
const roleTargetId = ref<number | null>(null)
const roleFormName = ref('')
const roleFormLevel = ref<number | null>(null)
const roleFormActive = ref(true)
// 停用二次确认
const confirmRoleVisible = ref(false)
let roleDeactivateConfirmed = false
const roleSaving = ref(false)

const roleDialogTitle = computed(() => `${roleDialogMode.value === 'create' ? '新建' : '更新'}职位`)
const roleCanSave = computed(() => roleFormName.value.trim() !== '' && roleFormLevel.value !== null)

function openRoleCreate() {
    roleDialogMode.value = 'create'
    roleTargetId.value = null
    roleFormName.value = ''
    roleFormLevel.value = null
    roleFormActive.value = true
    roleDeactivateConfirmed = false
    confirmRoleVisible.value = false
    roleDialogVisible.value = true
}

function openRoleEdit(item: RoleItem) {
    roleDialogMode.value = 'edit'
    roleTargetId.value = item.id
    roleFormName.value = item.name
    roleFormLevel.value = item.level
    roleFormActive.value = item.is_active
    roleDeactivateConfirmed = false
    confirmRoleVisible.value = false
    roleDialogVisible.value = true
}

// 编辑已有职位
function onRoleActiveChange(value: boolean) {
    if (roleDialogMode.value === 'edit' && !value) {
        roleDeactivateConfirmed = false
        confirmRoleVisible.value = true
    }
}
// 确认停用职位
function confirmRole() {
    roleDeactivateConfirmed = true
    roleFormActive.value = false
    confirmRoleVisible.value = false
}
watch(confirmRoleVisible, (visible) => {
    if (!visible && !roleDeactivateConfirmed) {
        roleFormActive.value = true
    }
})

async function onRoleConfirm() {
    if (roleSaving.value) return
    const name = roleFormName.value.trim()
    if (!name) return
    if (roleFormLevel.value === null) return
    const level = roleFormLevel.value

    // 不允许重名
    if (orgStore.roles.some((i) => i.name === name && i.id !== roleTargetId.value)) {
        setToast('error', `${roleDialogTitle.value}失败`, `名称「${name}」已存在`)
        return
    }

    roleSaving.value = true
    try {
        const resp =
            roleDialogMode.value === 'create'
                ? await createRole({ name, level, type: '部门' })
                : await updateRole({
                      role_id: roleTargetId.value!,
                      name,
                      level,
                      type: '部门',
                      is_active: roleFormActive.value,
                  })

        if (resp?.code == 200) {
            setToast('success', roleDialogMode.value === 'create' ? `${name}职位已创建` : `${name}职位已更新`)
            roleDialogVisible.value = false
            // 刷新组织架构缓存
            await orgStore.refresh()
        } else {
            toastApiError(`${roleDialogTitle.value}失败`, resp)
        }
    } finally {
        roleSaving.value = false
    }
}
/** ============ 职位管理 END ============ */

onMounted(async () => {
    await orgStore.ensureLoaded()
    loading.value = false
})
</script>

<template>
    <main>
        <h1 class="e-title">组织管理</h1>

        <div class="section-header">
            <h2>部门管理</h2>
            <Button icon="pi pi-plus" label="新建" @click="openDeptCreate" />
        </div>
        <DataTable :value="orgStore.departments" :loading="loading" data-key="id" striped-rows>
            <template #empty>
                <div class="e-table-empty">暂无数据</div>
            </template>
            <Column field="id" header="序号" />
            <Column field="name" header="名称" />
            <Column header="启用">
                <template #body="{ data }">
                    <span class="status" :class="data.is_active ? 'active' : 'inactive'">
                        <span class="dot"></span>{{ data.is_active ? '是' : '否' }}
                    </span>
                </template>
            </Column>
            <Column header="操作">
                <template #body="{ data }">
                    <Button
                        icon="pi pi-pencil"
                        severity="secondary"
                        text
                        :aria-label="`编辑部门 ${data.name}`"
                        @click="openDeptEdit(data)"
                    />
                </template>
            </Column>
        </DataTable>

        <br />

        <div class="section-header">
            <h2>职位管理</h2>
            <Button icon="pi pi-plus" label="新建" @click="openRoleCreate" />
        </div>
        <DataTable :value="orgStore.roles" :loading="loading" data-key="id" striped-rows>
            <template #empty>
                <div class="e-table-empty">暂无数据</div>
            </template>
            <Column field="id" header="序号" />
            <Column field="name" header="名称" />
            <Column field="level" header="权限等级" />
            <Column header="启用">
                <template #body="{ data }">
                    <span class="status" :class="data.is_active ? 'active' : 'inactive'">
                        <span class="dot"></span>{{ data.is_active ? '是' : '否' }}
                    </span>
                </template>
            </Column>
            <Column header="操作">
                <template #body="{ data }">
                    <Button
                        icon="pi pi-pencil"
                        severity="secondary"
                        text
                        :aria-label="`编辑职位 ${data.name}`"
                        @click="openRoleEdit(data)"
                    />
                </template>
            </Column>
        </DataTable>

        <!-- 部门新建 / 更新 -->
        <Dialog
            v-model:visible="deptDialogVisible"
            modal
            :closable="!deptSaving"
            :close-on-escape="!deptSaving"
            :header="deptDialogTitle"
            :style="{ width: '24rem' }"
        >
            <div class="e-dialog-fields">
                <div>名称</div>
                <InputText
                    id="dept-name"
                    v-model="deptFormName"
                    placeholder="输入名称"
                    fluid
                    @keyup.enter="onDeptConfirm"
                />
                <template v-if="deptDialogMode === 'edit'">
                    <div>启用</div>
                    <ToggleSwitch
                        v-model="deptFormActive"
                        input-id="dept-active"
                        @update:model-value="onDeptActiveChange"
                    />
                </template>
            </div>
            <template #footer>
                <Button
                    label="取消"
                    severity="secondary"
                    text
                    :disabled="deptSaving"
                    @click="deptDialogVisible = false"
                />
                <Button
                    label="保存"
                    :disabled="!deptCanSave || deptSaving"
                    :loading="deptSaving"
                    @click="onDeptConfirm"
                />
            </template>
        </Dialog>

        <ConfirmDialog v-model="confirmDeptVisible" @confirm="confirmDept">
            是否停用部门 <b>{{ deptFormName }}</b
            >？
        </ConfirmDialog>

        <!-- 职位新建 / 更新 -->
        <Dialog
            v-model:visible="roleDialogVisible"
            modal
            :closable="!roleSaving"
            :close-on-escape="!roleSaving"
            :header="roleDialogTitle"
            :style="{ width: '24rem' }"
        >
            <div class="e-dialog-fields">
                <div>名称</div>
                <InputText
                    id="role-name"
                    v-model="roleFormName"
                    placeholder="输入名称"
                    fluid
                    @keyup.enter="onRoleConfirm"
                />
                <div>权限等级</div>
                <InputNumber
                    v-model="roleFormLevel"
                    input-id="role-level"
                    :min="0"
                    :use-grouping="false"
                    fluid
                    @keyup.enter="onRoleConfirm"
                />
                <template v-if="roleDialogMode === 'edit'">
                    <div>启用</div>
                    <ToggleSwitch
                        v-model="roleFormActive"
                        input-id="role-active"
                        @update:model-value="onRoleActiveChange"
                    />
                </template>
            </div>
            <template #footer>
                <Button
                    label="取消"
                    severity="secondary"
                    text
                    :disabled="roleSaving"
                    @click="roleDialogVisible = false"
                />
                <Button
                    label="保存"
                    :disabled="!roleCanSave || roleSaving"
                    :loading="roleSaving"
                    @click="onRoleConfirm"
                />
            </template>
        </Dialog>

        <ConfirmDialog v-model="confirmRoleVisible" @confirm="confirmRole">
            是否停用职位 <b>{{ roleFormName }}</b
            >？
        </ConfirmDialog>
    </main>
</template>

<style lang="less" scoped>
.section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    h2 {
        margin-bottom: 16px;
        font-size: 20px;
    }
}

// 启用状态圆点
.status {
    display: inline-flex;
    align-items: center;
    gap: 6px;

    .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
    }

    &.active .dot {
        background-color: var(--p-emerald-500);
    }

    &.inactive .dot {
        background-color: var(--p-gray-400);
    }
}

@media screen and (max-width: 800px) {
    .section-header {
        h2 {
            font-size: 18px;
            margin-bottom: 10px;
        }

        .p-button {
            flex-shrink: 0;
        }
    }

    :deep(.p-datatable-tbody > tr > td),
    :deep(.p-datatable-thead > tr > th) {
        padding: 8px;
    }
}
</style>
