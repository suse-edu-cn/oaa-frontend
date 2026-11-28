<!-- 公告详情 /announcement/:id -->
<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { Skeleton, Tag } from 'primevue'

import { getAnnouncement } from '@/api/announcement'
import MarkdownPreview from '@/components/MarkdownPreview.vue'
import { toastApiError } from '@/utils/apiError'
import { fromIso } from '@/utils/date'

import type { AnnouncementDetail } from '@/types'

const route = useRoute()
const router = useRouter()

const announcement = ref<AnnouncementDetail | null>(null)
const loading = ref(true)
const loadFailed = ref(false)

// 请求序号，切换公告或卸载组件时丢弃过期响应
let loadRequests = 0

async function loadAnnouncement(id: string) {
    const seq = ++loadRequests
    loading.value = true
    loadFailed.value = false
    announcement.value = null

    try {
        const resp = await getAnnouncement(id)
        if (seq !== loadRequests) return
        if (resp?.code == 200) {
            announcement.value = resp.data ?? null
            const title = announcement.value?.title?.trim()
            document.title = title ? `${title} - 公告详情 - 青蟹` : '公告详情 - 青蟹'
        } else if (resp?.code == 404) {
            router.replace('/404')
        } else {
            loadFailed.value = true
            toastApiError('获取公告详情失败', resp)
        }
    } finally {
        if (seq === loadRequests) loading.value = false
    }
}

watch(() => String(route.params.id ?? ''), loadAnnouncement, { immediate: true })

onBeforeUnmount(() => {
    loadRequests++
})
</script>

<template>
    <main :aria-busy="loading">
        <!-- 骨架屏 -->
        <template v-if="loading">
            <Skeleton class="title-skeleton" width="55%" height="2.25rem" />
            <div class="description" aria-hidden="true">
                <Skeleton width="6rem" height="14px" />
                <Skeleton width="4.5rem" height="14px" />
                <Skeleton width="9rem" height="14px" />
            </div>
            <div class="skeleton-content" aria-hidden="true">
                <div v-for="i in 4" :key="i" class="s-para">
                    <Skeleton width="100%" height="16px" />
                    <Skeleton :width="`${70 + (i % 3) * 9}%`" height="16px" />
                    <Skeleton width="45%" height="16px" />
                </div>
            </div>
            <Skeleton class="update-skeleton" width="12rem" height="14px" />
        </template>

        <template v-else>
            <h1 class="e-title title">{{ announcement?.title || '公告详情' }}</h1>
            <template v-if="announcement">
                <div class="description">
                    <Tag v-if="!announcement.is_active" value="草稿" severity="warn" />
                    <span>{{ announcement.department_name }}</span>
                    <span>{{ announcement.publisher_name }}</span>
                    <span>{{
                        announcement.published_at
                            ? '发布于 ' + fromIso(announcement.published_at)
                            : '创建于 ' + fromIso(announcement.created_at)
                    }}</span>
                </div>
                <MarkdownPreview :content="announcement.content" />
                <div class="update">最近更新时间：{{ fromIso(announcement.updated_at) }}</div>
            </template>
            <div v-else class="e-table-empty">
                {{ loadFailed ? '公告加载失败，请稍后重试' : '公告不存在或已被删除' }}
            </div>
        </template>
    </main>
</template>

<style lang="less" scoped>
.title {
    margin-bottom: 1em;
}

.title-skeleton {
    display: block;
    margin: 2em 0;
}

.description {
    display: flex;
    align-items: center;
    gap: 1em;
    font-size: 14px;
    color: var(--p-text-muted-color);
    padding-bottom: 1em;
    border-bottom: 1px solid var(--p-content-border-color);
    margin-bottom: 1em;
}

// 骨架屏
.skeleton-content {
    display: flex;
    flex-direction: column;
    gap: 10px;

    .s-para {
        display: flex;
        flex-direction: column;
        gap: 10px;

        & + .s-para {
            margin-top: 1em;
        }
    }
}

.update {
    margin-top: 1em;
    font-size: 14px;
    color: var(--p-text-muted-color);
}

.update-skeleton {
    display: block;
    margin-top: 1em;
}

@media screen and (max-width: 800px) {
    .description {
        flex-wrap: wrap;
        gap: 6px 12px;
        font-size: 13px;
    }

    // 正文里的宽表格 / 代码块单独横向滚动
    :deep(.md-editor-preview) {
        overflow-x: auto;
    }
}
</style>
