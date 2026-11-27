<script setup lang="ts">
import { onUnmounted, ref, useId } from 'vue'
import { z } from 'zod'
import { Button, FloatLabel, IconField, InputIcon, InputText, Message } from 'primevue'
import { Form } from '@primevue/forms'
import { zodResolver } from '@primevue/forms/resolvers/zod'

import { resetPassword, sendVerificationCode } from '@/api/auth'
import { toastApiError } from '@/utils/apiError'
import setToast from '@/utils/setToast'

withDefaults(
    defineProps<{
        // 0: AuthView 登录页
        // 1: 用户编辑页弹窗内
        scene?: number
    }>(),
    { scene: 0 }
)

const emit = defineEmits<{
    switchMode: []
    success: []
}>()

const uid = useId()
const fieldId = (name: string) => `${uid}-${name}`

const initialValues = ref({
    account: '',
    code: '',
    password: '',
    confirmPassword: '',
})

const resetData = ref({
    account: '',
    code: '',
    password: '',
    confirmPassword: '',
})

const resetSchema = z
    .object({
        account: z.string().trim().min(1, { message: '请填写用户名、学号或邮箱' }),
        code: z
            .string()
            .trim()
            .regex(/^\d{6}$/, { message: '验证码格式错误' }),
        password: z
            .string()
            .min(1, { message: '请填写新密码' })
            .min(8, { message: '密码至少需要 8 位' })
            .regex(/^(?=.*[A-Za-z])(?=.*\d)/, { message: '密码必须同时包含字母和数字' }),
        confirmPassword: z.string().min(1, { message: '请再次输入新密码' }),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: '两次输入的新密码不一致',
        path: ['confirmPassword'],
    })
const resetResolver = zodResolver(resetSchema)

// 发送验证码
const countdown = ref(0)
let countdownTimer: ReturnType<typeof setInterval> | null = null
let unmounted = false

function clearCountdownTimer() {
    if (countdownTimer !== null) {
        clearInterval(countdownTimer)
        countdownTimer = null
    }
}

const isSending = ref(false)

async function sendCode() {
    if (isSending.value || countdown.value > 0) {
        return
    }

    const parsedAccount = resetSchema.shape.account.safeParse(resetData.value.account)
    if (!parsedAccount.success) {
        setToast('warn', '无法发送验证码', '请先填写用户名、学号或邮箱')
        return
    }

    isSending.value = true
    try {
        const resp = await sendVerificationCode({
            account: parsedAccount.data,
            scene: 'reset_password',
        })
        if (unmounted) return

        if (resp?.code == 200) {
            setToast('success', '验证码已发送', '请前往账号绑定的邮箱查收')
            countdown.value = 60
            clearCountdownTimer()
            countdownTimer = setInterval(() => {
                countdown.value--
                if (countdown.value <= 0) {
                    clearCountdownTimer()
                }
            }, 1000)
        } else {
            toastApiError('发送失败', resp)
        }
    } finally {
        isSending.value = false
    }
}

onUnmounted(() => {
    unmounted = true
    clearCountdownTimer()
})

const isSubmitting = ref(false)

async function onReset() {
    if (isSubmitting.value) return
    const parsed = resetSchema.safeParse(resetData.value)
    if (!parsed.success) {
        return
    }

    isSubmitting.value = true
    try {
        const resp = await resetPassword({
            account: parsed.data.account,
            code: parsed.data.code,
            password: parsed.data.password,
        })
        if (unmounted) return

        if (resp?.code == 200) {
            setToast('success', '重置成功', '请使用新密码登录')
            emit('success')
        } else {
            toastApiError('重置失败', resp)
        }
    } finally {
        isSubmitting.value = false
    }
}
</script>

<template>
    <Form v-slot="$form" :resolver="resetResolver" :initial-values="initialValues" class="wrapper" @submit="onReset">
        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-user" />
                    <InputText
                        :id="fieldId('account')"
                        v-model="resetData.account"
                        :aria-invalid="Boolean($form.account?.invalid)"
                        :aria-describedby="fieldId('account') + '-error'"
                        name="account"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('account')">用户名 / 学号 / 邮箱</label>
            </FloatLabel>
            <Message :id="fieldId('account') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.account?.invalid">{{ $form.account.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <div class="code-row">
                <FloatLabel variant="on" class="code-field">
                    <IconField>
                        <InputIcon class="pi pi-unlock" />
                        <InputText
                            :id="fieldId('code')"
                            v-model="resetData.code"
                            :aria-invalid="Boolean($form.code?.invalid)"
                            :aria-describedby="fieldId('code') + '-error'"
                            name="code"
                            size="large"
                            class="code-input"
                        />
                    </IconField>
                    <label :for="fieldId('code')">验证码</label>
                </FloatLabel>
                <Button
                    type="button"
                    class="send-btn"
                    :label="countdown > 0 ? `${countdown}s 后重发` : '发送验证码'"
                    :disabled="countdown > 0"
                    :loading="isSending"
                    @click="sendCode"
                />
            </div>
            <Message :id="fieldId('code') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.code?.invalid">{{ $form.code.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-key" />
                    <InputText
                        :id="fieldId('password')"
                        v-model="resetData.password"
                        :aria-invalid="Boolean($form.password?.invalid)"
                        :aria-describedby="fieldId('password') + '-error'"
                        name="password"
                        type="password"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('password')">新密码</label>
            </FloatLabel>
            <Message :id="fieldId('password') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.password?.invalid">{{ $form.password.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-shield" />
                    <InputText
                        :id="fieldId('confirmPassword')"
                        v-model="resetData.confirmPassword"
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
        <Button type="submit" label="重置密码" class="input-box" :loading="isSubmitting" />

        <button type="button" class="link" @click="emit('switchMode')">
            {{ scene === 0 ? '返回登录' : '返回修改密码' }}
        </button>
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

    .code-row {
        display: flex;
        gap: 8px;
        align-items: center;

        .code-field {
            flex: 1;

            .code-input {
                width: 100%;
            }
        }

        .send-btn {
            flex-shrink: 0;
        }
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
