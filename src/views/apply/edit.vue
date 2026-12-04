<!-- 编辑申请页 /apply/edit/:id -->
<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { Button, Skeleton } from 'primevue'

import { deleteApplication, getMyApplications, updateApplication } from '@/api/application'
import ApplicationForm from '@/components/ApplicationForm.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { toastApiError } from '@/utils/apiError'
import { useLatestGuard } from '@/utils/latestGuard'
import setToast from '@/utils/setToast'

import type { ApplicationFormPrefill, ApplicationFormData } from '@/types'

const route = useRoute()
const router = useRouter()
const loadGuard = useLatestGuard()

// 待编辑申请的 id
const routeId = computed(() => Number(route.params.id))
const submitting = ref(false)

// ================= 加载 =================
const loading = ref(true)
const notFound = ref(false)
const loadFailed = ref(false)
// 预填数据，载入成功后传给表单组件
const prefill = ref<ApplicationFormPrefill>({})

// 查找 id 对应的申请并预填表单
async function loadApplication(id: number) {
    notFound.value = false
    loadFailed.value = false
    prefill.value = {}
    deleteVisible.value = false

    if (!Number.isInteger(id) || id <= 0) {
        loadGuard.invalidate()
        loading.value = false
        notFound.value = true
        return
    }

    await loadGuard.run(
        () => getMyApplications(),
        (resp) => {
            if (resp?.code != 200) {
                toastApiError('获取申请信息失败', resp)
                loadFailed.value = true
                return
            }

            const item = (resp.data ?? []).find((a) => a.id === id)
            if (!item) {
                notFound.value = true
                return
            }

            prefill.value = {
                name: item.name,
                student_id: item.student_id,
                termId: item.term_id,
                college: item.college,
                major_class: item.major_class,
                gender: item.gender,
                phone: item.phone,
                qq: item.qq,
                political_status: item.political_status,
                birth_date: item.birth_date,
                avatar: item.avatar?.uri || '',
                avatar_url: item.avatar?.url || '',
                firstDept: item.first_choice?.department_id ?? null,
                firstRole: item.first_choice?.role_id ?? null,
                secondDept: item.second_choice?.department_id ?? null,
                secondRole: item.second_choice?.role_id ?? null,
                allow_adjust: item.allow_adjust,
                resume: item.resume,
                reason: item.reason,
            }
        },
        { loading }
    )
}

// ================= 提交 =================
async function onSave(data: ApplicationFormData) {
    if (submitting.value || deleting.value) return
    // 周期仅展示不可编辑，data 中不含周期
    submitting.value = true
    try {
        const resp = await updateApplication({ ...data, application_id: routeId.value })
        if (resp?.code == 200) {
            setToast('success', '申请更新成功')
            router.push('/apply')
        } else {
            toastApiError('申请更新失败', resp)
        }
    } finally {
        submitting.value = false
    }
}

// ================= 删除 =================
const deleteVisible = ref(false)
const deleting = ref(false)
async function onDelete() {
    if (deleting.value || submitting.value) return
    deleting.value = true
    try {
        const resp = await deleteApplication(routeId.value)
        if (resp?.code == 200) {
            deleteVisible.value = false
            setToast('success', '申请删除成功')
            router.push('/apply')
        } else {
            toastApiError('申请删除失败', resp)
        }
    } finally {
        deleting.value = false
    }
}

watch(routeId, loadApplication, { immediate: true })
</script>

<template>
    <main>
        <h1 class="e-title">编辑申请</h1>

        <!-- 骨架屏 -->
        <div v-if="loading" class="skeleton-form">
            <div v-for="i in 3" :key="i" class="s-row">
                <Skeleton height="14px" :width="`${14 + (i % 2) * 6}%`" />
                <Skeleton height="34px" :width="i === 3 ? '45%' : '100%'" />
            </div>
            <Skeleton height="220px" width="100%" />
        </div>

        <!-- 加载失败 -->
        <div v-else-if="loadFailed" class="e-empty">
            <i class="pi pi-times-circle icon"></i>
            <p>获取申请信息失败，请稍后重试</p>
            <Button label="重新加载" severity="secondary" size="small" @click="loadApplication(routeId)" />
        </div>

        <!-- 未找到 -->
        <div v-else-if="notFound" class="e-empty">
            <i class="pi pi-times-circle icon"></i>
            <p>未找到该申请，可能已被删除</p>
        </div>

        <ApplicationForm
            v-else
            :key="routeId"
            :initial="prefill"
            term-disabled
            submit-label="保存修改"
            submit-icon="pi pi-save"
            :submitting="submitting"
            @submit="onSave"
        >
            <Button label="取消" severity="secondary" :disabled="submitting || deleting" @click="router.back()" />&nbsp;
            <Button
                label="删除申请"
                severity="danger"
                :disabled="submitting || deleting"
                :loading="deleting"
                @click="deleteVisible = true"
            />
        </ApplicationForm>

        <!-- 删除申请确认 -->
        <ConfirmDialog v-model="deleteVisible" :loading="deleting" @confirm="onDelete">
            是否删除该申请？以上所有内容将无法恢复！
        </ConfirmDialog>
    </main>
</template>

<style lang="less" scoped>
// 加载中骨架屏
.skeleton-form {
    display: flex;
    flex-direction: column;
    gap: 18px;

    .s-row {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }
}
</style>
