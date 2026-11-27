<script setup lang="ts">
import { Button } from 'primevue'
import { useRoute, useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

function goBack() {
    const fallback = authStore.hasSession ? '/user' : '/'
    const back = window.history.state?.back
    if (typeof back === 'string' && back !== route.fullPath && window.history.length > 1) {
        const resolved = router.resolve(back)
        const requiredLevel = resolved.meta.level
        const requiresInterviewer = resolved.meta.requiresInterviewer === true
        const level = authStore.userInfo?.role_level
        const forbiddenByLevel = typeof level === 'number' && typeof requiredLevel === 'number' && level < requiredLevel
        const forbiddenByInterviewer =
            requiresInterviewer && !(authStore.isInterviewer || (typeof level === 'number' && level >= 80))
        // 上一页同样是当前用户无权访问的页面
        if (!forbiddenByLevel && !forbiddenByInterviewer) {
            router.back()
            return
        }
    }
    void router.replace(fallback)
}
</script>

<template>
    <main>
        <p class="code">403</p>
        <h1 class="e-title">无访问权限</h1>
        <p class="desc">你当前的权限等级不足以访问此页面</p>
        <div class="actions">
            <Button label="返回首页" icon="pi pi-home" @click="router.push('/')" />
            <Button label="返回上一页" icon="pi pi-arrow-left" outlined @click="goBack" />
        </div>
    </main>
</template>

<style lang="less" scoped>
main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 10vh 0;
    text-align: center;

    .code {
        font-size: 96px;
        font-weight: 700;
        line-height: 1.1;
        color: var(--e-color-theme);
    }

    .e-title {
        margin: 12px 0;
    }

    .desc {
        color: var(--p-text-muted-color);
    }

    .actions {
        display: flex;
        gap: 12px;
    }
}

@media screen and (max-width: 800px) {
    main {
        padding: 6vh 0;
    }

    .code {
        font-size: 72px;
    }

    .actions {
        width: 100%;
        flex-direction: column;

        .p-button {
            width: 100%;
            justify-content: center;
        }
    }
}
</style>
