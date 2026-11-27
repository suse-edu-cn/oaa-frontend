<script setup lang="ts">
import { ref, useId } from 'vue'
import { z } from 'zod'

import { Button, Checkbox, Dialog, FloatLabel, IconField, InputIcon, InputText, Message } from 'primevue'
import { Form } from '@primevue/forms'
import { zodResolver } from '@primevue/forms/resolvers/zod'

import { register } from '@/api/auth'
import { toastApiError } from '@/utils/apiError'
import { userAgreementUrl } from '@/utils/oss'
import setToast from '@/utils/setToast'

const emit = defineEmits<{ switchMode: [] }>()

const uid = useId()
const fieldId = (name: string) => `${uid}-${name}`

const initialValues = ref({
    student_id: '',
    grade: '',
    name: '',
    username: '',
    email: '',
    password: '',
})

const registerData = ref({
    student_id: '',
    grade: '',
    username: '',
    name: '',
    email: '',
    password: '',
})

// 用户协议勾选
const isAccepted = ref(false)

const registerSchema = z.object({
    student_id: z
        .string()
        .trim()
        .min(1, { message: '请填写学号' })
        // 注：本科 11 位学号，研究生 12 位学号且 3 开头
        .refine((value) => /^\d{11}$/.test(value) || /^3\d{11}$/.test(value), {
            message: '学号格式有误',
        }),
    grade: z
        .string()
        .trim()
        .min(1, { message: '请填写入学年份' })
        .regex(/^\d{4}$/, { message: '入学年份必须为 4 位数字' })
        .refine((value) => Number(value) >= 2003, { message: '入学年份有误' })
        .refine((value) => Number(value) <= new Date().getFullYear(), { message: '入学年份不得晚于当前年份' }),
    name: z.string().trim().min(1, { message: '请填写姓名' }),
    username: z.string().trim().min(1, { message: '请填写用户名' }),
    email: z
        .string()
        .trim()
        .pipe(z.email({ message: '邮箱格式不正确' })),
    password: z
        .string()
        .min(1, { message: '请填写密码' })
        .min(8, { message: '密码至少需要 8 位' })
        .regex(/^(?=.*[A-Za-z])(?=.*\d)/, { message: '密码必须同时包含字母和数字' }),
})
const validateRegister = zodResolver(registerSchema)
const registerResolver = () => validateRegister({ values: registerData.value })

// 自动填写入学年份
function fillGradeByStudentId() {
    const studentId = registerData.value.student_id.trim()

    // 本科学号
    if (/^\d{11}$/.test(studentId)) {
        registerData.value.grade = String(2000 + Number(studentId.slice(0, 2)))
    }
    // 研究生学号
    else if (/^3\d{11}$/.test(studentId)) {
        registerData.value.grade = String(2000 + Number(studentId.slice(1, 3)))
    }
}

const isSubmitting = ref(false)
const agreementDialogVisible = ref(false)

async function submitRegister() {
    if (isSubmitting.value) return
    const parsed = registerSchema.safeParse(registerData.value)
    if (!parsed.success) return

    isSubmitting.value = true
    try {
        const resp = await register({
            ...parsed.data,
            grade: Number(parsed.data.grade),
        })

        if (resp?.code == 200) {
            setToast('success', '注册成功', '使用你的通行证登录吧！')
            emit('switchMode')
        } else {
            toastApiError('注册失败', resp)
        }
    } finally {
        isSubmitting.value = false
    }
}

async function onRegister() {
    if (isSubmitting.value) return
    if (!registerSchema.safeParse(registerData.value).success) {
        return
    }
    if (!isAccepted.value) {
        agreementDialogVisible.value = true
        return
    }

    await submitRegister()
}

function onAgreeAndRegister() {
    isAccepted.value = true
    agreementDialogVisible.value = false
    void submitRegister()
}
</script>

<template>
    <Form
        v-slot="$form"
        :resolver="registerResolver"
        :initial-values="initialValues"
        class="wrapper"
        @submit="onRegister"
    >
        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-id-card" />
                    <InputText
                        :id="fieldId('student_id')"
                        v-model="registerData.student_id"
                        :aria-invalid="Boolean($form.student_id?.invalid)"
                        :aria-describedby="fieldId('student_id') + '-error'"
                        name="student_id"
                        inputmode="numeric"
                        maxlength="12"
                        size="large"
                        class="input-box"
                        @blur="fillGradeByStudentId"
                    />
                </IconField>
                <label :for="fieldId('student_id')">学号</label>
            </FloatLabel>
            <Message :id="fieldId('student_id') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.student_id?.invalid">{{ $form.student_id.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-calendar" />
                    <InputText
                        :id="fieldId('grade')"
                        v-model="registerData.grade"
                        :aria-invalid="Boolean($form.grade?.invalid)"
                        :aria-describedby="fieldId('grade') + '-error'"
                        name="grade"
                        inputmode="numeric"
                        maxlength="4"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('grade')">入学年份</label>
            </FloatLabel>
            <Message :id="fieldId('grade') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.grade?.invalid">{{ $form.grade.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-user" />
                    <InputText
                        :id="fieldId('name')"
                        v-model="registerData.name"
                        :aria-invalid="Boolean($form.name?.invalid)"
                        :aria-describedby="fieldId('name') + '-error'"
                        name="name"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('name')">姓名</label>
            </FloatLabel>
            <Message :id="fieldId('name') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.name?.invalid">{{ $form.name.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-users" />
                    <InputText
                        :id="fieldId('username')"
                        v-model="registerData.username"
                        :aria-invalid="Boolean($form.username?.invalid)"
                        :aria-describedby="fieldId('username') + '-error'"
                        name="username"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('username')">用户名</label>
            </FloatLabel>
            <Message :id="fieldId('username') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.username?.invalid">{{ $form.username.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-envelope" />
                    <InputText
                        :id="fieldId('email')"
                        v-model="registerData.email"
                        :aria-invalid="Boolean($form.email?.invalid)"
                        :aria-describedby="fieldId('email') + '-error'"
                        name="email"
                        size="large"
                        class="input-box"
                    />
                </IconField>
                <label :for="fieldId('email')">邮箱</label>
            </FloatLabel>
            <Message :id="fieldId('email') + '-error'" severity="error" size="small" variant="simple">
                <span v-if="$form.email?.invalid">{{ $form.email.error?.message }}</span
                >&nbsp;
            </Message>
        </div>

        <div class="input-box">
            <FloatLabel variant="on">
                <IconField>
                    <InputIcon class="pi pi-lock" />
                    <InputText
                        :id="fieldId('password')"
                        v-model="registerData.password"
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
            <Checkbox v-model="isAccepted" :input-id="fieldId('isAccepted')" name="isAccepted" binary />
            <label :for="fieldId('isAccepted')">&nbsp;&nbsp;我已阅读并同意</label
            ><a :href="userAgreementUrl" target="_blank" rel="noopener noreferrer">《用户协议》</a>
        </div>
        <br />
        <Button type="submit" label="LINK START !" class="input-box" :loading="isSubmitting" />
    </Form>

    <Dialog v-model:visible="agreementDialogVisible" header="注册青蟹通行证" modal :style="{ width: '24rem' }">
        <p>是否已阅读并同意<a :href="userAgreementUrl" target="_blank" rel="noopener noreferrer">《用户协议》</a>？</p>
        <template #footer>
            <Button label="不同意" severity="secondary" text @click="agreementDialogVisible = false" />
            <Button label="同意" @click="onAgreeAndRegister" />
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
}
</style>
