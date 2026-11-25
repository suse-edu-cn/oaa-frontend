<script setup lang="ts">
import { onUnmounted, ref, useId } from 'vue'
import { z } from 'zod'
import { Button, FloatLabel, IconField, InputIcon, InputText, Message } from 'primevue'
import { Form } from '@primevue/forms'
import { zodResolver } from '@primevue/forms/resolvers/zod'

import { changePassword } from '@/api/auth'
import AuthResetPass from '@/components/AuthResetPass.vue'
import { toastApiError } from '@/utils/apiError'
import setToast from '@/utils/setToast'

const emit = defineEmits<{ success: [] }>()

const uid = useId()
const fieldId = (name: string) => `${uid}-${name}`

// change 为修改密码表单，reset 为忘记原密码时的重置流程
const mode = ref('change')

const initialValues = ref({
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
})

const changeData = ref({
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
})

const changeSchema = z
    .object({
        oldPassword: z.string().min(1, { message: '请填写旧密码' }),
        newPassword: z
            .string()
            .min(1, { message: '请填写新密码' })
            .min(8, { message: '密码至少需要 8 位' })
            .regex(/^(?=.*[A-Za-z])(?=.*\d)/, { message: '密码必须同时包含字母和数字' }),
        confirmPassword: z.string().min(1, { message: '请再次输入新密码' }),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
        message: '两次输入的新密码不一致',
        path: ['confirmPassword'],
    })
const changeResolver = zodResolver(changeSchema)

const isSubmitting = ref(false)
let unmounted = false

onUnmounted(() => {
    unmounted = true
})

function onResetSuccess() {
    mode.value = 'change'
    emit('success')
}

async function onChangePass() {
    if (isSubmitting.value) return
    if (!changeSchema.safeParse(changeData.value).success) {
        return
    }

    isSubmitting.value = true
    try {
        const resp = await changePassword({
            old_password: changeData.value.oldPassword,
            new_password: changeData.value.newPassword,
        })
        if (unmounted) return

        if (resp?.code == 200) {
            setToast('success', '密码修改成功', '请使用新密码重新登录')
            emit('success')
        } else {
            toastApiError('修改失败', resp)
        }
    } finally {
        isSubmitting.value = false
    }
}
</script>

<template>
    <!-- 忘记原密码时切换到重置流程 -->
    <AuthResetPass v-if="mode === 'reset'" :scene="1" @switch-mode="mode = 'change'" @success="onResetSuccess" />

    <Form
        v-else
        v-slot="$form"
        :resolver="changeResolver"
        :initial-values="initialValues"
        class="wrapper"
        @submit="onChangePass"
    >
        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-lock" />
                    <InputText
                        :id="fieldId('oldPassword')"
                        v-model="changeData.oldPassword"
                        :aria-invalid="Boolean($form.oldPassword?.invalid)"
                        :aria-describedby="fieldId('oldPassword') + '-error'"
                        name="oldPassword"
                        type="password"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('oldPassword')">旧密码</label>
            </FloatLabel>
            <Message :id="fieldId('oldPassword') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.oldPassword?.invalid">{{ $form.oldPassword.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-key" />
                    <InputText
                        :id="fieldId('newPassword')"
                        v-model="changeData.newPassword"
                        :aria-invalid="Boolean($form.newPassword?.invalid)"
                        :aria-describedby="fieldId('newPassword') + '-error'"
                        name="newPassword"
                        type="password"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('newPassword')">新密码</label>
            </FloatLabel>
            <Message :id="fieldId('newPassword') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.newPassword?.invalid">{{ $form.newPassword.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-shield" />
                    <InputText
                        :id="fieldId('confirmPassword')"
                        v-model="changeData.confirmPassword"
                        :aria-invalid="Boolean($form.confirmPassword?.invalid)"
                        :aria-describedby="fieldId('confirmPassword') + '-error'"
                        name="confirmPassword"
                        type="password"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('confirmPassword')">确认新密码</label>
            </FloatLabel>
            <Message :id="fieldId('confirmPassword') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.confirmPassword?.invalid">{{ $form.confirmPassword.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <br />
        <Button type="submit" label="修改密码" class="input-box" :loading="isSubmitting" />

        <button type="button" class="link" @click="mode = 'reset'">忘记原密码？重置密码</button>
    </Form>
</template>

<style lang="less" scoped>
.wrapper {
    display: flex;
    width: 100%;
    flex-direction: column;
    gap: 4px;
    justify-content: center;
    align-items: center;

    .input-box {
        width: 100%;
    }

    .link {
        margin: 1em 0;
        padding: 0;
        border: none;
        background: transparent;
        font: inherit;
        color: var(--e-color-theme);
        cursor: pointer;

        &:focus-visible {
            outline: 2px solid var(--e-color-theme);
            outline-offset: 2px;
            border-radius: 4px;
        }
    }
}
</style>
