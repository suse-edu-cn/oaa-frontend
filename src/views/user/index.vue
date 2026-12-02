<!-- 个人信息页 /user -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'

import { Button, Skeleton } from 'primevue'

import { getAnnouncementList } from '@/api/announcement'
import { toastApiError } from '@/utils/apiError'
import { fromIso } from '@/utils/date'
import { initAuthStore } from '@/utils/initAuthStore'
import setToast from '@/utils/setToast'
import { useAuthStore } from '@/stores/auth'

import type { AnnouncementItem } from '@/types'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

// 头像为空或加载失败时 fallback 到青蟹图标
const defaultAvatar = import.meta.env.BASE_URL + 'oaa.svg'
const avatarSrc = ref(defaultAvatar)

watch(
    () => authStore.userInfo?.avatar?.url,
    (url) => {
        avatarSrc.value = (url ?? '').trim() || defaultAvatar
    },
    { immediate: true }
)

function onAvatarError() {
    if (avatarSrc.value !== defaultAvatar) avatarSrc.value = defaultAvatar
}

const announcements = ref<AnnouncementItem[]>([])
const visibleAnnouncements = computed(() => announcements.value.slice(0, 10))
const loading = ref(true)
const announcementsFailed = ref(false)
const userLoadFailed = ref(false)

async function loadAnnouncements() {
    loading.value = true
    announcementsFailed.value = false
    try {
        const resp = await getAnnouncementList({ status: 'active' })
        if (resp?.code == 200) {
            announcements.value = resp.data ?? []
        } else {
            announcements.value = []
            announcementsFailed.value = true
            toastApiError('获取公告失败', resp)
        }
    } finally {
        loading.value = false
    }
}

function formatPublishedAt(a: AnnouncementItem): string {
    if (a.published_at) return `发布于 ${fromIso(a.published_at) || '—'}`
    return `创建于 ${fromIso(a.created_at) || '—'}`
}

async function loadUserInfo() {
    userLoadFailed.value = false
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
        loading.value = false
        return
    }

    void loadAnnouncements()
}

onMounted(loadUserInfo)
</script>

<template>
    <!-- 登录状态正常就显示信息 banner -->
    <div class="e-banner" style="background-color: var(--e-accent-soft)" v-if="authStore.userInfo">
        <img :src="avatarSrc" alt="用户头像" @error="onAvatarError" />
        <div class="info">
            <div class="title">{{ authStore.userInfo.username }}</div>
            <div class="subtitle">
                <span class="left">
                    <div class="identity">
                        <span>
                            <i class="pi pi-building"></i>
                            {{ authStore.userInfo.department }}
                        </span>
                        <span>
                            <i class="pi pi-user"></i>
                            {{ authStore.userInfo.role }}
                        </span>
                    </div>
                    <div class="pi pi-users">&nbsp;{{ authStore.userInfo.student_id }}</div>
                </span>
                <span class="grow"></span>
                <Button
                    as="router-link"
                    to="/user/edit"
                    label="编辑个人信息"
                    icon="pi pi-pencil"
                    severity="secondary"
                />
            </div>
        </div>
    </div>
    <!-- 会话存在但用户信息拉取失败时提供重试，不误踢回登录页 -->
    <div class="e-banner" style="background-color: var(--e-accent-soft)" v-else-if="userLoadFailed">
        <div class="info">
            <div class="title">用户信息加载失败</div>
            <div class="subtitle">
                <span>请检查网络或稍后重试</span>
                <span class="grow"></span>
                <Button label="重新加载" icon="pi pi-refresh" severity="secondary" @click="loadUserInfo" />
            </div>
        </div>
    </div>
    <!-- 否则显示加载中骨架屏 -->
    <div class="e-banner" style="background-color: var(--e-accent-soft)" v-else>
        <Skeleton shape="circle" size="129px" />
        <!-- 8rem + border -->
        <div class="info">
            <Skeleton class="title" width="12rem" height="2.25rem" />
            <div class="subtitle skeleton">
                <Skeleton width="20rem" height="1.25rem" />
                <Skeleton width="20rem" height="1.25rem" />
            </div>
        </div>
    </div>

    <main>
        <div class="section-header">
            <h1 class="e-title">公告</h1>
            <router-link to="/announcement/list" class="more-link">
                查看更多
                <i class="pi pi-arrow-right"></i>
            </router-link>
        </div>

        <!-- 加载骨架屏 -->
        <div class="announcement-grid" v-if="loading">
            <Skeleton v-for="i in 3" :key="i" class="skeleton-card" height="9.5rem" />
        </div>

        <div class="announcement-grid" v-else-if="visibleAnnouncements.length">
            <router-link
                v-for="a in visibleAnnouncements"
                :key="a.announcement_id"
                :to="`/announcement/${a.announcement_id}`"
                class="e-card card"
            >
                <div class="title">{{ a.title }}</div>
                <div class="info">
                    <span>{{ a.publisher_name }}</span>
                    <span>{{ a.department_name }}</span>
                </div>
                <div class="date">{{ formatPublishedAt(a) }}</div>
            </router-link>
        </div>

        <div v-else-if="announcementsFailed" class="e-table-empty">
            <p>公告加载失败，请稍后重试</p>
            <Button label="重新加载" severity="secondary" size="small" @click="loadAnnouncements" />
        </div>

        <div v-else class="e-table-empty">暂无公告，享受美好的一天吧^^</div>
    </main>
</template>

<style lang="less" scoped>
.e-banner {
    flex-direction: var(--banner-direction);
    gap: 2rem;

    img {
        width: 8rem;
        height: 8rem;
        border-radius: 50%;
        padding: 1px;
        border: 1px solid var(--e-border-color);
        background-color: var(--e-surface);
    }

    .info {
        flex: 1;
        text-align: var(--banner-info-align);

        .title {
            font-size: 32px;
            font-weight: bold;
            margin: 8px var(--banner-h-margin) 16px;
        }

        .subtitle {
            display: flex;
            flex-direction: var(--banner-direction);
            gap: 8px;
            align-items: center;
            line-height: 2;
            color: var(--p-text-muted-color);

            .pi {
                font-family: 'primeicons', 'Inter';
            }

            .grow {
                flex-grow: 1;
            }

            .p-button {
                border: 1px solid var(--p-content-border-color) !important;
            }
        }

        .identity {
            display: flex;
            gap: 24px;
        }

        .subtitle.skeleton {
            display: flex;
            flex-direction: column;
            gap: 8px;
            align-items: start;
        }
    }

    --banner-direction: row;
    --banner-info-align: left;
    --banner-h-margin: 0;
}

main {
    display: flex;
    flex-direction: column;
}

.section-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;

    .e-title {
        margin-bottom: 1.5rem;
    }

    .more-link {
        font-size: 14px;
        color: var(--p-text-muted-color);

        &:hover {
            color: var(--e-color-theme);
        }
    }
}

.announcement-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
    gap: 16px;

    .skeleton-card {
        border-radius: var(--e-border-radius);
    }

    .card {
        min-height: 120px;
        gap: 12px;

        .title {
            display: -webkit-box;
            overflow: hidden;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
            font-size: 17px;
            font-weight: 600;
            line-height: 1.45;
        }

        .info {
            display: flex;
            flex-wrap: wrap;
            gap: 0.25em 1em;
            margin-top: auto;
            font-size: 13px;
            color: var(--p-text-muted-color);
        }

        .date {
            font-size: 13px;
            color: var(--p-text-muted-color);
        }
    }
}

@media screen and (max-width: 800px) {
    .e-banner {
        --banner-direction: column;
        --banner-info-align: center;
        --banner-h-margin: auto;

        gap: 1rem;

        img {
            width: 6rem;
            height: 6rem;
        }

        .info .title {
            font-size: 26px;
            margin: 4px auto 8px;
        }

        .subtitle {
            gap: 10px;
        }

        .subtitle .identity {
            flex-wrap: wrap;
            justify-content: center;
            gap: 2px 16px;
        }

        .subtitle .p-button {
            width: 100%;
        }
    }

    .section-header {
        align-items: center;
    }

    .announcement-grid {
        grid-template-columns: 1fr;
    }
}
</style>
