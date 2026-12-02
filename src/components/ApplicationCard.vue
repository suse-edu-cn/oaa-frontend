<!-- 更新换届申请信息卡片 -->
<script lang="ts" setup>
import { useId } from 'vue'
import { Button, Card, Tag } from 'primevue'

import { useOrgStore } from '@/stores/org'
import { useTermStore } from '@/stores/term'
import { fromIso } from '@/utils/date'
import type { ApplicationItem, OrgRef } from '@/types'

withDefaults(
    defineProps<{
        application: ApplicationItem
        /** 隐藏类型标签、修改入口和状态说明图标 */
        reviewMode?: boolean
    }>(),
    { reviewMode: false }
)

const emit = defineEmits<{
    preview: [url: string]
    /** 点击审核申请按钮 */
    review: [application: ApplicationItem]
}>()

const orgStore = useOrgStore()
const termStore = useTermStore()
const tooltipDescId = `${useId()}-status-tip`
const tooltip =
    '当前录取状态，“待定”意为当前录取工作尚未开始，请耐心等待。录取完成结果共有 4 种：录取第一志愿、录取第二志愿、已调剂、未通过。'

// PrimeVue v-tooltip.top 默认只监听 hover；键盘聚焦/失焦时桥接事件以兼顾键盘用户
function onTooltipFocus(event: FocusEvent) {
    event.currentTarget?.dispatchEvent(new MouseEvent('mouseenter'))
}
function onTooltipBlur(event: Event) {
    event.currentTarget?.dispatchEvent(new MouseEvent('mouseleave'))
}

// 部门 or 职位 id 反查名称
function getOrgText(ref: OrgRef | null) {
    if (!ref || (!ref.department_id && !ref.role_id)) return '—'
    const dept = orgStore.departments.find((d) => d.id === ref.department_id)?.name
    const role = orgStore.roles.find((r) => r.id === ref.role_id)?.name
    return [dept ?? `部门 #${ref.department_id}`, role ?? `职位 #${ref.role_id}`].join(' ')
}
// 获取申请状态对应的样式
function getDecisionClass(decision: string) {
    switch (decision) {
        case '录取第一志愿':
        case '录取第二志愿':
        case '已调剂':
            return 'active'
        case '未通过':
            return 'rejected'
        default:
            return 'pending'
    }
}
</script>

<template>
    <Card :style="{ marginBottom: '18px' }">
        <!-- 申请人 -->
        <template #header>
            <div class="card-header" v-if="reviewMode">
                <div class="title">
                    {{ application.name || '—' }}
                </div>
                <Tag
                    v-if="reviewMode"
                    :value="application.decision"
                    :class="['apply-tag', getDecisionClass(application.decision)]"
                />
            </div>
            <div class="card-header" v-if="!reviewMode">
                <div class="title">
                    {{ application.term_title || '—' }}
                </div>
                <Tag v-if="!reviewMode" class="apply-tag" :value="application.type" />
                <router-link v-if="!reviewMode" :to="'/apply/edit/' + application.id" class="link">
                    <i class="pi pi-pencil"></i>
                    修改
                </router-link>
            </div>
        </template>

        <!-- 基本信息 -->
        <template #content>
            <div class="card-table">
                <div class="info">
                    <div class="card-grid">
                        <div class="field" v-if="!reviewMode">
                            <span class="field-label">姓名</span><span>{{ application.name || '—' }}</span>
                        </div>
                        <div class="field" v-if="!reviewMode">
                            <span class="field-label">状态</span>
                            <span :class="['status', getDecisionClass(application.decision)]">
                                {{ application.decision || '—' }}
                            </span>
                            <button
                                v-if="!reviewMode"
                                type="button"
                                class="status-info"
                                aria-label="录取状态说明"
                                :aria-describedby="tooltipDescId"
                                v-tooltip.top="{ value: tooltip, class: 'apply-tooltip' }"
                                @focus="onTooltipFocus"
                                @blur="onTooltipBlur"
                                @keydown.esc="onTooltipBlur"
                            >
                                <i class="pi pi-info-circle" aria-hidden="true"></i>
                            </button>
                            <span v-if="!reviewMode" :id="tooltipDescId" class="sr-only">{{ tooltip }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">班级</span><span>{{ application.major_class || '—' }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">学院</span><span>{{ application.college || '—' }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">政治面貌</span
                            ><span>{{ application.political_status || '—' }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">生日</span><span>{{ application.birth_date || '—' }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">QQ</span><span>{{ application.qq || '—' }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">手机号</span><span>{{ application.phone || '—' }}</span>
                        </div>
                    </div>

                    <!-- 志愿 -->
                    <div class="card-grid">
                        <div class="field">
                            <span class="field-label">第一志愿</span
                            ><span>{{ getOrgText(application.first_choice) }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">第二志愿</span
                            ><span>{{ getOrgText(application.second_choice) }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">服从调剂</span
                            ><span>{{ application.allow_adjust ? '是' : '否' }}</span>
                        </div>
                        <div class="field">
                            <span class="field-label">最终结果</span><span>{{ getOrgText(application.result) }}</span>
                        </div>
                    </div>
                </div>

                <button
                    v-if="application.avatar?.url"
                    type="button"
                    class="avatar"
                    aria-label="查看头像"
                    @click="emit('preview', application.avatar.url)"
                >
                    <img :src="application.avatar.url" alt="用户头像" class="img" />
                </button>
            </div>

            <!-- 文字内容 -->
            <div class="card-block">
                <div class="title">简历</div>
                <p>{{ application.resume || '—' }}</p>
            </div>
            <div class="card-block">
                <div class="title">申请理由</div>
                <p>{{ application.reason || '—' }}</p>
            </div>
            <div class="card-block" v-if="application.decision_remark">
                <div class="title">审核备注</div>
                <p>{{ application.decision_remark }}</p>
            </div>
        </template>

        <template #footer>
            <!--  -->
            <div :class="['card-footer', reviewMode ? 'review' : '']">
                <div class="info">提交时间：{{ fromIso(application.created_at) }}</div>
                <Button
                    v-if="reviewMode && (termStore.isInTerm || getDecisionClass(application.decision) === 'pending')"
                    :label="getDecisionClass(application.decision) !== 'pending' ? '修改审核' : '审核申请'"
                    @click="emit('review', application)"
                />
            </div>
        </template>
    </Card>
</template>

<style lang="less" scoped>
// 卡片header
.card-header {
    display: flex;
    align-items: center;
    background-color: var(--e-surface-subtle);
    border-radius: var(--p-card-border-radius) var(--p-card-border-radius) 0 0;
    gap: 6px;
    padding: calc(var(--p-card-body-padding) * 0.66) var(--p-card-body-padding);
    border-bottom: 1px solid var(--e-border-subtle);

    .title {
        line-height: 1.6;
        font-size: 18px;
        font-weight: 600;
    }

    .link {
        margin-left: auto;
        padding: 6px 8px;
        border-radius: var(--e-border-radius);
        font-size: 15px;
        color: var(--p-text-muted-color);
        transition: background-color 0.2s ease;

        &:hover {
            background-color: var(--e-surface-hover);
        }
    }
}

// 卡片内容
.card-table {
    display: flex;
    align-items: flex-start;
    gap: 24px;

    .info {
        flex: 1;
        min-width: 0;

        // 卡片信息表格
        .card-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px 24px;
            padding-bottom: 1.5em;

            .field {
                display: flex;
                gap: 8px;
                font-size: 15px;
                line-height: 1.8;

                .field-label {
                    flex-shrink: 0;
                    width: 5em;
                    color: var(--p-text-muted-color);
                }

                .status-info {
                    display: inline-flex;
                    align-items: center;
                    padding: 0;
                    border: none;
                    background: none;
                    color: inherit;
                    font: inherit;
                    cursor: pointer;

                    &:focus-visible {
                        outline: 2px solid var(--e-color-theme);
                        outline-offset: 2px;
                        border-radius: 50%;
                    }
                }

                .sr-only {
                    position: absolute;
                    width: 1px;
                    height: 1px;
                    padding: 0;
                    margin: -1px;
                    overflow: hidden;
                    clip-path: inset(50%);
                    white-space: nowrap;
                    border: 0;
                }
            }
        }

        // 申请状态
        .status {
            font-weight: 600;

            &.pending {
                color: var(--e-warning-color);
            }

            &.active {
                color: var(--e-accent-color);
            }

            &.rejected {
                color: var(--e-danger-color);
            }
        }
    }

    .avatar {
        position: relative;
        flex-shrink: 0;
        width: 160px;
        height: 180px;
        border: 1px solid var(--e-border-subtle);
        border-radius: var(--e-border-radius);
        overflow: hidden;
        padding: 0;
        background: none;
        font: inherit;
        cursor: pointer;

        &:focus-visible {
            outline: 2px solid var(--e-color-theme);
            outline-offset: 2px;
        }

        // hover 遮罩
        &::after {
            content: '';
            position: absolute;
            inset: 0;
            background-color: var(--e-mask-hover);
            opacity: 0;
            transition: opacity 0.2s ease;
        }

        &:hover::after {
            opacity: 1;
        }

        .img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: cover;
        }
    }
}

// 简历&理由
.card-block {
    margin: 0 0 16px;

    .title {
        margin: 0 0 6px;
        font-weight: 600;
    }

    p {
        margin: 0;
        font-size: 15px;
        line-height: 1.8;
        white-space: pre-line;
    }
}

.card-footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;

    &.review {
        margin-top: -14px;
    }

    .info {
        font-size: 14px;
        color: var(--p-text-muted-color);
    }
}

@media screen and (max-width: 800px) {
    .card-header {
        flex-wrap: wrap;
        gap: 4px 8px;
        padding: 12px 16px;

        .title {
            flex: 1;
            min-width: 0;
            font-size: 16px;
            word-break: break-word;
        }

        .link {
            margin-left: 0;
        }
    }

    .card-table {
        flex-direction: column;
        gap: 16px;

        .avatar {
            align-self: center;
            width: 140px;
            height: 160px;
        }

        .info .card-grid {
            grid-template-columns: 1fr;
            gap: 4px;
            padding-bottom: 1em;

            .field {
                font-size: 14px;
                line-height: 1.8;

                span {
                    min-width: 0;
                    word-break: break-word;
                }
            }
        }
    }

    :deep(.p-card-body) {
        padding: 14px 16px;
    }

    .card-block p {
        font-size: 14px;
    }

    .card-footer {
        flex-direction: column;
        align-items: stretch;
        gap: 10px;

        &.review {
            margin-top: 0;
        }

        .p-button {
            width: 100%;
        }
    }
}
</style>

<style lang="less">
.apply-tag {
    padding: 5px 8px !important;
    border-radius: 14px !important;
}

// tooltip 挂载到 body 须为全局样式
.apply-tooltip {
    padding: 6px 8px;
    font-size: 14px;
    line-height: 1.6;
}

.apply-tag {
    &.pending {
        background-color: var(--e-warning-soft);
        color: var(--e-warning-color);
    }

    &.active {
        background-color: var(--e-accent-soft-strong);
        color: var(--e-accent-color);
    }

    &.rejected {
        background-color: var(--e-danger-soft);
        color: var(--e-danger-color);
    }
}
</style>
