<!-- 创建申请页 /apply/new -->
<script lang="ts" setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'

import { Button } from 'primevue'

import { createApplication } from '@/api/application'
import ApplicationForm from '@/components/ApplicationForm.vue'
import { useAuthStore } from '@/stores/auth'
import { toastApiError } from '@/utils/apiError'
import setToast from '@/utils/setToast'

import type { ApplicationFormData } from '@/types'

const router = useRouter()
const authStore = useAuthStore()
const submitting = ref(false)

async function onSubmit(data: ApplicationFormData, termId: number | null) {
    if (submitting.value || !termId) return

    submitting.value = true
    try {
        const resp = await createApplication({ ...data, term_id: termId })
        if (resp?.code == 200) {
            setToast('success', '申请提交成功，请等待审核')
            router.push('/apply')
        } else {
            toastApiError('申请提交失败', resp)
        }
    } finally {
        submitting.value = false
    }
}
</script>

<template>
    <main>
        <h1 class="e-title">添加新申请</h1>

        <ApplicationForm
            :initial="{
                name: authStore.userInfo?.name ?? '',
                student_id: authStore.userInfo?.student_id ?? '',
            }"
            :submitting="submitting"
            @submit="onSubmit"
        >
            <Button label="取消" severity="secondary" :disabled="submitting" @click="router.back()" />
        </ApplicationForm>
    </main>
</template>
