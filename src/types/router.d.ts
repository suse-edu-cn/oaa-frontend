import 'vue-router'

declare module 'vue-router' {
    interface RouteMeta {
        /** 浏览器标签页标题 */
        title?: string
        /** 是否需要登录后访问 */
        requiresAuth?: boolean
        /** 访问该路由所需的最低权限等级 */
        level?: number
        /** 是否仅面试官可访问 */
        requiresInterviewer?: boolean
    }
}
