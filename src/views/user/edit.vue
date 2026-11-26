<!-- 编辑个人信息页 /user/edit -->
<script setup lang="ts">
import { ref, onMounted, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { z } from 'zod'

import { Button, Dialog, IconField, InputIcon, InputText, Message, Skeleton } from 'primevue'
import { Form } from '@primevue/forms'

import { updateCurrentUser } from '@/api/user'
import AuthChangePass from '@/components/AuthChangePass.vue'
import ImageUploader from '@/components/ImageUploader.vue'

import { useAuthStore } from '@/stores/auth'
import { toastApiError } from '@/utils/apiError'
import { initAuthStore } from '@/utils/initAuthStore'
import setToast from '@/utils/setToast'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const uid = useId()
const fieldId = (name: string) => uid + '-' + name

const infoSchema = z.object({
    username: z.string().min(1, { message: '请填写用户名' }),
    email: z.email({ message: '请填写有效的邮箱' }),
    avatar: z.string().min(1, { message: '请上传有效的头像' }),
})
const updateData = ref({
    student_id: '',
    name: '',
    username: '',
    email: '',
    avatar: '',
})
const errors = ref<Record<string, string>>({})
const showChangePass = ref(false)
// 用户信息就绪前不渲染表单，避免空白表单被回填覆盖
const loading = ref(true)
const userLoadFailed = ref(false)
const saving = ref(false)

async function onUpdateData() {
    if (saving.value) return
    // 校验与提交共用同一份 trim 后的值
    const values = {
        username: updateData.value.username.trim(),
        email: updateData.value.email.trim(),
        avatar: updateData.value.avatar.trim(),
    }

    const parsed = infoSchema.safeParse(values)
    if (!parsed.success) {
        const next: Record<string, string> = {}
        for (const issue of parsed.error.issues) {
            const field = String(issue.path[0])
            if (!next[field]) next[field] = issue.message
        }
        errors.value = next
        setToast('warn', '请完善个人信息', parsed.error.issues[0]?.message ?? '')
        return
    }
    errors.value = {}

    saving.value = true
    try {
        const resp = await updateCurrentUser(values)
        if (resp?.code == 200) {
            setToast('success', '修改成功', '个人信息已更新！')
            await initAuthStore()
            router.push('/user')
        } else {
            toastApiError('修改失败', resp)
        }
    } finally {
        saving.value = false
    }
}

const avatar = ref('')

// 软导航进入时 userInfo 已就绪，硬刷新时其初始化晚于本组件 setup，故用 watch 响应式回填
watch(
    () => authStore.userInfo,
    (info) => {
        if (!info) return
        updateData.value = {
            student_id: info.student_id ?? '',
            name: info.name ?? '',
            username: info.username ?? '',
            email: info.email ?? '',
            avatar: info.avatar?.uri ?? '',
        }
        avatar.value = info.avatar?.url || ''
    },
    { immediate: true }
)

// 头像上传成功后提示；uri / url 已由 ImageUploader 双向绑定回填
function onAvatarUploaded() {
    setToast('success', '头像更新成功', '')
}

async function loadUserInfo() {
    loading.value = true
    userLoadFailed.value = false
    try {
        // 未初始化，或持有效会话但上次拉取时网络错误/5xx
        if (!authStore.isReady || (authStore.hasSession && !authStore.userInfo)) {
            await initAuthStore()
        }

        if (!authStore.hasSession) {
            setToast('error', '获取用户信息失败', '当前尚未登录！')
            router.push({ path: '/auth', query: { redirect: route.fullPath } })
            return
        }

        if (!authStore.userInfo) {
            userLoadFailed.value = true
        }
    } finally {
        loading.value = false
    }
}

onMounted(loadUserInfo)
</script>

<template>
    <main>
        <h1 class="e-title">编辑个人资料</h1>

        <!-- 加载中骨架屏，结构与编辑表单一致 -->
        <div v-if="loading" class="skeleton-form">
            <div class="s-avatar">
                <Skeleton shape="circle" size="8rem" />
                <div class="tip">头像支持 JPG、PNG、GIF、WEBP、AVIF 格式，大小不得超过 4MB</div>
            </div>
            <div class="s-info">
                <div v-for="i in 4" :key="i" class="s-row">
                    <Skeleton class="s-label" width="3rem" height="14px" />
                    <Skeleton class="s-input" height="38px" />
                </div>
                <div class="s-actions">
                    <Skeleton width="8rem" height="38px" />
                    <Skeleton width="8rem" height="38px" />
                </div>
            </div>
        </div>

        <!-- 会话存在但用户信息加载失败 -->
        <div v-else-if="userLoadFailed" class="e-empty">
            <i class="pi pi-times-circle icon"></i>
            <p>获取用户信息失败，请稍后重试</p>
            <Button label="重新加载" severity="secondary" size="small" @click="loadUserInfo" />
        </div>

        <Form v-else @submit="onUpdateData">
            <!-- 头像 -->
            <div class="avatar">
                <div>设置头像</div>
                <br />
                <ImageUploader
                    v-model:uri="updateData.avatar"
                    v-model:url="avatar"
                    scene="avatar"
                    cropper
                    round
                    width="8rem"
                    height="8rem"
                    alt="用户头像"
                    :aria-invalid="Boolean(errors.avatar)"
                    :aria-describedby="errors.avatar ? fieldId('avatar-error') : undefined"
                    placeholder-size="3rem"
                    @uploaded="onAvatarUploaded"
                />
                <div class="tip">头像支持 JPG、PNG、GIF、WEBP、AVIF 格式，大小不得超过 4MB</div>
                <Message
                    v-if="errors.avatar"
                    :id="fieldId('avatar-error')"
                    severity="error"
                    size="small"
                    variant="simple"
                >
                    {{ errors.avatar }}
                </Message>
            </div>

            <!-- 表单 -->
            <div class="info">
                <div>
                    <label :for="fieldId('student_id')">学号</label>
                    <IconField>
                        <InputIcon class="pi pi-id-card" />
                        <InputText
                            :id="fieldId('student_id')"
                            name="student_id"
                            v-model="updateData.student_id"
                            disabled
                        />
                    </IconField>
                    <Message severity="error" size="small" variant="simple">&nbsp;</Message>
                </div>
                <div>
                    <label :for="fieldId('name')">姓名</label>
                    <IconField>
                        <InputIcon class="pi pi-user" />
                        <InputText :id="fieldId('name')" name="name" v-model="updateData.name" disabled />
                    </IconField>
                    <Message severity="error" size="small" variant="simple">&nbsp;</Message>
                </div>
                <div>
                    <label :for="fieldId('username')">用户名</label>
                    <IconField>
                        <InputIcon class="pi pi-users" />
                        <InputText
                            :id="fieldId('username')"
                            name="username"
                            v-model="updateData.username"
                            :aria-invalid="Boolean(errors.username)"
                            :aria-describedby="errors.username ? fieldId('username-error') : undefined"
                        />
                    </IconField>
                    <Message :id="fieldId('username-error')" severity="error" size="small" variant="simple">
                        <span v-if="errors.username">{{ errors.username }}</span
                        >&nbsp;
                    </Message>
                </div>
                <div>
                    <label :for="fieldId('email')">邮箱</label>
                    <IconField>
                        <InputIcon class="pi pi-envelope" />
                        <InputText
                            :id="fieldId('email')"
                            name="email"
                            v-model="updateData.email"
                            :aria-invalid="Boolean(errors.email)"
                            :aria-describedby="errors.email ? fieldId('email-error') : undefined"
                        />
                    </IconField>
                    <Message :id="fieldId('email-error')" severity="error" size="small" variant="simple">
                        <span v-if="errors.email">{{ errors.email }}</span
                        >&nbsp;
                    </Message>
                </div>

                <div class="button-group">
                    <Button type="submit" label="保存修改" icon="pi pi-save" :loading="saving" :disabled="saving" />
                    <Button
                        type="button"
                        label="修改密码"
                        icon="pi pi-lock"
                        severity="secondary"
                        :disabled="saving"
                        @click="showChangePass = true"
                    />
                </div>
            </div>
        </Form>

        <!-- 修改密码 -->
        <Dialog v-model:visible="showChangePass" header="修改密码" modal class="reset-dialog">
            <br />
            <AuthChangePass @success="showChangePass = false" />
        </Dialog>
    </main>
</template>

<style lang="less" scoped>
form {
    display: flex;
    width: 100%;
    flex-direction: var(--container-direction);
    gap: var(--container-gap);

    .avatar {
        flex: 1;

        .tip {
            margin-top: 1rem;
            font-size: 14px;
            color: var(--p-text-muted-color);
        }
    }

    label {
        display: var(--label-display);
        width: 3rem;
        text-align: var(--label-align);
        margin-bottom: 0.5rem;
        margin-right: 1rem;
        font-weight: 500;
    }

    .p-iconfield {
        display: var(--label-display);
    }

    .p-inputtext {
        width: var(--label-width);
        min-width: 15rem;
        max-width: 30rem;
    }

    .p-message {
        margin: 3px 4rem;
    }

    .button-group {
        display: flex;
        gap: 1rem;
        margin: 1rem 0 3rem var(--button-margin);
    }

    --container-direction: row-reverse;
    --container-gap: 5vw;
    --label-align: right;
    --label-display: inline-block;
    --label-width: 25vw;
    --button-margin: 4rem;
}

.skeleton-form {
    display: flex;
    flex-direction: row-reverse;
    gap: 5vw;
    width: 100%;

    .s-avatar {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .tip {
        margin-top: 1rem;
        font-size: 14px;
        color: var(--p-text-muted-color);
    }

    .s-info {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .s-row {
        display: flex;
        align-items: center;
        gap: 1rem;

        .s-label {
            flex-shrink: 0;
        }

        .s-input {
            flex: 1;
            min-width: 15rem;
            max-width: 30rem;
        }
    }

    .s-actions {
        display: flex;
        gap: 1rem;
        margin-top: 0.5rem;
    }
}

@media screen and (max-width: 800px) {
    form {
        --container-direction: column;
        --container-gap: 2rem;
        --label-align: left;
        --label-display: block;
        --label-width: 90%;
        --button-margin: 0;
    }

    .skeleton-form {
        flex-direction: column-reverse;
        gap: 2rem;

        .s-row {
            flex-direction: column;
            align-items: flex-start;
            gap: 0.5rem;

            .s-input {
                width: 100%;
                min-width: 0;
                max-width: none;
            }
        }
    }
}
</style>

<style lang="less">
.reset-dialog {
    width: 24rem;
    max-width: 90vw;
}
</style>
