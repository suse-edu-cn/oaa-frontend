<script setup lang="ts">
import { ref, useId } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { z } from 'zod'

import { Button, Checkbox, Dialog, FloatLabel, IconField, InputIcon, InputText, Message } from 'primevue'
import { Form } from '@primevue/forms'
import { zodResolver } from '@primevue/forms/resolvers/zod'

import { login } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'
import { toastApiError } from '@/utils/apiError'
import { initAuthStore } from '@/utils/initAuthStore'
import { userAgreementUrl } from '@/utils/oss'
import { resolveRedirect } from '@/utils/redirect'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const emit = defineEmits<{ forgot: [] }>()

const uid = useId()
const fieldId = (name: string) => `${uid}-${name}`

const initialValues = ref({
    account: '',
    password: '',
    isAccepted: false,
})

const loginData = ref({
    account: '',
    password: '',
    device: import.meta.env.DEV ? 'web-dev' : 'web',
    isAccepted: false,
})

const loginSchema = z.object({
    account: z.string().trim().min(1, { message: '请填写用户名' }),
    password: z.string().min(1, { message: '请填写密码' }),
})
const validateLogin = zodResolver(loginSchema)
const loginResolver = () => validateLogin({ values: loginData.value })

const isSubmitting = ref(false)
const agreementDialogVisible = ref(false)

async function submitLogin() {
    if (isSubmitting.value) return
    const parsed = loginSchema.safeParse(loginData.value)
    if (!parsed.success) return

    isSubmitting.value = true
    try {
        if (!authStore.isReady) await initAuthStore()

        const resp = await login({
            ...loginData.value,
            account: parsed.data.account,
            password: parsed.data.password,
        })

        if (resp?.code == 200) {
            authStore.beginLogin({ token: resp.data.token, refreshToken: resp.data.refresh_token })
            await initAuthStore()
            router.replace(resolveRedirect(route.query.redirect) || '/user')
        } else {
            toastApiError('登录失败', resp)
        }
    } finally {
        isSubmitting.value = false
    }
}

async function onLogin() {
    if (isSubmitting.value) return
    if (!loginSchema.safeParse(loginData.value).success) {
        return
    }
    if (!loginData.value.isAccepted) {
        agreementDialogVisible.value = true
        return
    }

    await submitLogin()
}

function onAgreeAndLogin() {
    loginData.value.isAccepted = true
    agreementDialogVisible.value = false
    void submitLogin()
}
</script>

<template>
    <Form v-slot="$form" :resolver="loginResolver" :initial-values="initialValues" class="wrapper" @submit="onLogin">
        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-users" />
                    <InputText
                        :id="fieldId('account')"
                        v-model="loginData.account"
                        :aria-invalid="Boolean($form.account?.invalid)"
                        :aria-describedby="fieldId('account') + '-error'"
                        name="account"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('account')">用户名 / 邮箱 / 学号</label>
            </FloatLabel>
            <Message :id="fieldId('account') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.account?.invalid">{{ $form.account.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-lock" />
                    <InputText
                        :id="fieldId('password')"
                        v-model="loginData.password"
                        :aria-invalid="Boolean($form.password?.invalid)"
                        :aria-describedby="fieldId('password') + '-error'"
                        name="password"
                        type="password"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('password')">密码</label>
            </FloatLabel>
            <Message :id="fieldId('password') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.password?.invalid">{{ $form.password.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <Checkbox v-model="loginData.isAccepted" :input-id="fieldId('isAccepted')" name="isAccepted" binary />
            <label :for="fieldId('isAccepted')">&nbsp;&nbsp;我已阅读并同意</label
            ><a :href="userAgreementUrl" target="_blank" rel="noopener noreferrer">《用户协议》</a>
        </div>

        <br />
        <Button type="submit" label="登录" class="input-box" :loading="isSubmitting" />

        <button type="button" class="link" @click="emit('forgot')">忘记密码？</button>
    </Form>

    <Dialog v-model:visible="agreementDialogVisible" header="登录青蟹通行证" modal :style="{ width: '24rem' }">
        <p>是否已阅读并同意<a :href="userAgreementUrl" target="_blank" rel="noopener noreferrer">《用户协议》</a>？</p>
        <template #footer>
            <Button label="不同意" severity="secondary" text @click="agreementDialogVisible = false" />
            <Button label="同意" @click="onAgreeAndLogin" />
        </template>
    </Dialog>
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
