import axios, { type AxiosRequestConfig, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'

import { useAuthStore } from '@/stores/auth'
import { clearSessionCookies, readSession } from './session'
import type { RouteMeta } from 'vue-router'
import type { ApiResponse } from '@/types'

const instance = axios.create({
    baseURL: import.meta.env.VITE_API_URL,
    timeout: 5000,
})

/** 挂在 axios config 上的鉴权元信息，用于判断 401 是否仍属于当前会话 */
interface AuthMeta {
    _retry?: boolean
    _token?: string
    _epoch?: number
    _refreshFailed?: boolean
}

type RetryableConfig = InternalAxiosRequestConfig & AuthMeta

/** ok 刷新成功，stale 会话已变，rejected 后端 401 拒绝，failed 暂时由网络或 5xx 失败 */
type RefreshResult = 'ok' | 'stale' | 'rejected' | 'failed'

// 记录因刷新遇网络或 5xx 而透传的 401
// 注：供调用方区分永久失效与临时故障
const transientAuthFailures = new WeakSet<object>()

function markTransientAuthFailure(data: unknown): void {
    if (typeof data === 'object' && data !== null) {
        transientAuthFailures.add(data)
    }
}

export function isTransientAuthFailure(resp: unknown): boolean {
    return typeof resp === 'object' && resp !== null && transientAuthFailures.has(resp)
}

function isBlob(value: unknown): value is Blob {
    return typeof Blob !== 'undefined' && value instanceof Blob
}

function isJsonBlob(data: unknown, contentType?: unknown): data is Blob {
    if (!isBlob(data)) return false
    const ct = typeof contentType === 'string' ? contentType : ''
    return data.type.toLowerCase().includes('json') || ct.toLowerCase().includes('json')
}

function readBlobText(blob: Blob): Promise<string> {
    if (typeof blob.text === 'function') return blob.text()
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
        reader.onerror = () => reject(reader.error)
        reader.readAsText(blob)
    })
}

async function parseJsonBlob(blob: Blob): Promise<ApiResponse<unknown> | undefined> {
    try {
        const parsed: unknown = JSON.parse(await readBlobText(blob))
        if (parsed && typeof parsed === 'object' && 'code' in parsed) {
            return parsed as ApiResponse<unknown>
        }
        return undefined
    } catch {
        return undefined
    }
}

/** 跨 epoch 仅允许重放只读请求，避免以新用户身份重放旧用户的写操作 */
function isSafeToReplayAcrossSession(config: { method?: string }): boolean {
    const method = (config.method || 'GET').toUpperCase()
    return method === 'GET' || method === 'HEAD'
}

export interface RequestAuthConfig {
    /** 当前路由，用于判断是否在公开页 / 登录页 */
    getCurrentRoute: () => { path: string; meta: RouteMeta; matched: readonly unknown[] }
    redirectToAuth: () => void
    notify: (summary: string, detail: string) => void
}

let authConfig: RequestAuthConfig | null = null

export function configureRequestAuth(config: RequestAuthConfig | null): void {
    authConfig = config
}

// 校验 token 是否过期
function isTokenExpired(token: string): boolean {
    let exp: number | null
    try {
        const b64 = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
        const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))))
        exp = typeof payload.exp === 'number' ? payload.exp : null
    } catch {
        exp = null
    }
    return exp !== null && Date.now() / 1000 >= exp
}

// 按 epoch 隔离同一次会话的并发 401 共享刷新
let refreshTask: { epoch: number; promise: Promise<RefreshResult> } | null = null

function ensureFreshToken(epoch: number): Promise<RefreshResult> {
    if (refreshTask?.epoch === epoch) return refreshTask.promise

    const promise = doRefresh(epoch).finally(() => {
        if (refreshTask?.epoch === epoch) refreshTask = null
    })
    refreshTask = { epoch, promise }
    return promise
}

async function doRefresh(epoch: number): Promise<RefreshResult> {
    const authStore = useAuthStore()

    const refreshToken = authStore.refreshToken || readSession().refreshToken
    if (!refreshToken) return 'rejected'

    try {
        const resp = await instance.request<ApiResponse<{ token: string; refresh_token: string }>>({
            url: '/auth/refresh',
            method: 'POST',
            data: { refresh_token: refreshToken },
        })

        if (authStore.epoch !== epoch) return 'stale'
        if (resp.data?.code == 200) {
            const { token, refresh_token } = resp.data.data ?? {}
            if (typeof token === 'string' && token && typeof refresh_token === 'string' && refresh_token) {
                authStore.applyTokens({ token, refreshToken: refresh_token })
                return 'ok'
            }
            return 'failed'
        }
        return resp.data?.code === 401 || resp.data?.code === 403 ? 'rejected' : 'failed'
    } catch (error) {
        if (authStore.epoch !== epoch) return 'stale'
        const status = axios.isAxiosError(error) ? error.response?.status : undefined
        return status === 401 || status === 403 ? 'rejected' : 'failed'
    }
}

function clearAuth(): void {
    try {
        useAuthStore().clearSession()
    } catch {
        // pinia 尚未就绪时至少把 cookie 清掉
        clearSessionCookies()
    }
}

// 只在需要登录且刷新 token 失败才跳转 /auth
function handleAuthExpired(): void {
    if (!authConfig) return

    const current = authConfig.getCurrentRoute()
    if (!current.matched.length) return
    if (current.meta.requiresAuth === false) return
    if (current.path === '/auth') return

    authConfig.notify('登录已过期', '请重新登录')
    authConfig.redirectToAuth()
}

/** 会话失效，仅限仍处于发起时的 epoch */
function expireSession(epoch: number): void {
    if (useAuthStore().epoch !== epoch) return
    clearAuth()
    handleAuthExpired()
}

// 无需登录态的公开认证接口
const PUBLIC_AUTH_PATHS = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/send',
    '/auth/password/reset',
    '/auth/refresh',
])

function isPublicAuthUrl(url?: string): boolean {
    if (!url) return false
    const path = url.split('?')[0]
    return PUBLIC_AUTH_PATHS.has(path)
}

// /auth/* 以及已经重试过的请求不再触发刷新
function shouldRefresh(config?: InternalAxiosRequestConfig): boolean {
    if (!config) return false
    if (config.url?.startsWith('/auth/')) return false
    return !(config as RetryableConfig)._retry
}

/** 用当前会话的 token 重放一次 */
function replayWithCurrentToken(config: RetryableConfig): Promise<AxiosResponse> {
    const authStore = useAuthStore()
    config._retry = true
    config._refreshFailed = false
    config._token = authStore.token
    config._epoch = authStore.epoch
    config.headers.Authorization = `Bearer ${authStore.token}`
    return instance.request(config)
}

async function refreshAndRetry(config: RetryableConfig): Promise<AxiosResponse | null> {
    const authStore = useAuthStore()
    const requestToken = config._token ?? ''
    const sameEpoch = config._epoch === authStore.epoch

    // 如果请求发出后 token 已变化
    if (requestToken !== authStore.token) {
        if (!authStore.token) return null
        if (!sameEpoch && !isSafeToReplayAcrossSession(config)) return null
        return replayWithCurrentToken(config)
    }
    // 匿名请求的 401 与任何会话无关
    if (!requestToken) return null

    const epoch = authStore.epoch
    const result = await ensureFreshToken(epoch)

    if (result === 'stale') {
        if (!authStore.token) return null
        if (!isSafeToReplayAcrossSession(config)) return null
        return replayWithCurrentToken(config)
    }
    if (result === 'ok') {
        return replayWithCurrentToken(config)
    }
    if (result === 'rejected') {
        expireSession(epoch)
    }
    if (result === 'failed') {
        config._refreshFailed = true
    }
    // rejected / failed
    return null
}

instance.interceptors.response.use(
    // 检测 401 与下载类请求的 JSON 业务错误
    async (response) => {
        if (isJsonBlob(response.data, response.headers?.['content-type'])) {
            response.data = await parseJsonBlob(response.data)
        }
        if (response.data?.code === 401) {
            const config = response.config as RetryableConfig
            if (shouldRefresh(config)) {
                const replayed = await refreshAndRetry(config)
                if (replayed) return replayed
            }
            if (config._refreshFailed) {
                markTransientAuthFailure(response.data)
            }
        }
        return response
    },
    async (error) => {
        const { config, response } = error
        if (response && isJsonBlob(response.data, response.headers?.['content-type'])) {
            response.data = await parseJsonBlob(response.data)
        }
        const expired = response?.status === 401 || response?.data?.code === 401
        if (!expired) {
            return Promise.reject(error)
        }
        const retryConfig = config as RetryableConfig | undefined
        if (retryConfig && shouldRefresh(retryConfig)) {
            const replayed = await refreshAndRetry(retryConfig)
            if (replayed) return replayed
        }
        if (retryConfig?._refreshFailed) {
            markTransientAuthFailure(response?.data)
        }
        return Promise.reject(error)
    }
)

/**
 * 统一 API 请求入口
 *
 * 网络 / 超时失败时返回 undefined，调用方需自行判空
 * 失败提示交给 utils/apiError.ts 的 toastApiError
 */
const request = async function <T = any>(config: {
    url: string
    method?: 'GET' | 'POST'
    data?: any
    params?: any
    token?: string
    timeout?: number
    responseType?: 'json' | 'blob'
}): Promise<T | undefined> {
    try {
        // 优先使用调用时提供的 token；公开认证接口跳过登录态读取与主动刷新
        let token = config.token || ''
        let epoch = 0
        let skipRetry = false
        let refreshFailed = false
        if (!token && !isPublicAuthUrl(config.url)) {
            try {
                const authStore = useAuthStore()
                if (!authStore.token) authStore.hydrate()
                token = authStore.token
                // token 过期时静默刷新
                if (token && isTokenExpired(token)) {
                    const expireEpoch = authStore.epoch
                    const result = await ensureFreshToken(expireEpoch)
                    if (result === 'rejected') {
                        expireSession(expireEpoch)
                        return undefined
                    }
                    if (result === 'stale') {
                        // 刷新期间已登出，或跨会话切换且为写请求时
                        if (!authStore.token || !isSafeToReplayAcrossSession(config)) {
                            return undefined
                        }
                        token = authStore.token
                    } else if (result === 'failed') {
                        // 临时刷新失败时避免响应拦截器立刻二次刷新
                        token = authStore.token
                        skipRetry = true
                        refreshFailed = true
                    } else {
                        token = authStore.token
                    }
                }
                epoch = authStore.epoch
            } catch (e) {
                console.warn(e)
            }
        }
        const axiosConfig: AxiosRequestConfig & AuthMeta = {
            url: config.url,
            method: config.method || 'GET',
            data: config.data || {},
            params: config.params || {},
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            timeout: config.timeout,
            responseType: config.responseType,
            _retry: skipRetry || undefined,
            _refreshFailed: refreshFailed || undefined,
            _token: token,
            _epoch: epoch,
        }
        const response = await instance.request<T>(axiosConfig)
        return response.data
    } catch (error: unknown) {
        if (!axios.isAxiosError(error)) return undefined
        const data = error.response?.data
        // 非 JSON 的 HTTP 错误时不返回 Blob，避免调用方误作文件保存
        if (isBlob(data)) return undefined
        // HTTP 错误仍把后端响应体交给调用方
        return data as T | undefined
    }
}

export default request
