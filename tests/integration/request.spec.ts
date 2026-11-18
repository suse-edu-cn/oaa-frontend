import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { createPinia, setActivePinia } from 'pinia'
import Cookies from 'js-cookie'

const routerPush = vi.hoisted(() => vi.fn())
const currentRoute = vi.hoisted(() => ({
    value: {
        path: '/user',
        meta: {} as { requiresAuth?: boolean },
        matched: [{ meta: {} }] as { meta: { requiresAuth?: boolean } }[],
    },
}))
vi.mock('@/utils/setToast', () => ({ default: vi.fn() }))

import { useAuthStore } from '@/stores/auth'
import request, { configureRequestAuth, isTransientAuthFailure } from '@/utils/request'
import setToast from '@/utils/setToast'
import type { ApiResponse } from '@/types'
import { setAuthCookies } from '../helpers/auth'
import { deferred } from '../helpers/deferred'
import { makeUser } from '../helpers/factories'
import { makeJwtWithExp } from '../helpers/jwt'
import { useMsw } from '../helpers/msw'
import { server } from '../mocks/server'

const toastMock = vi.mocked(setToast)

useMsw()

beforeEach(() => {
    setActivePinia(createPinia())
    setAuthCookies({ token: 'old-token', refreshToken: 'old-refresh' })
    // 默认当前处于受保护页
    currentRoute.value = { path: '/user', meta: {}, matched: [{ meta: {} }] }
    routerPush.mockReset()
    configureRequestAuth({
        getCurrentRoute: () => currentRoute.value,
        redirectToAuth: () => routerPush('/auth'),
        notify: (summary, detail) => toastMock('error', summary, detail),
    })
})

function authStoreWithToken(token = 'old-token') {
    const store = useAuthStore()
    store.token = token
    store.refreshToken = 'old-refresh'
    store.userInfo = makeUser({ user_id: 1 })
    return store
}

function ok(data: unknown) {
    return HttpResponse.json({ code: 200, message: 'ok', data })
}

describe('utils/request', () => {
    it('200 返回 data', async () => {
        server.use(http.get('*/v2/user/me', () => ok({ user_id: 1 })))

        const resp = await request<ApiResponse<{ user_id: number }>>({ url: '/user/me' })

        expect(resp).toEqual({ code: 200, message: 'ok', data: { user_id: 1 } })
    })

    it('HTTP 错误时返回后端响应体，不抛出异常', async () => {
        server.use(
            http.get('*/v2/user/me', () =>
                HttpResponse.json({ code: 500, message: '服务异常', data: null }, { status: 500 })
            )
        )

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp).toEqual({ code: 500, message: '服务异常', data: null })
    })

    it('网络错误返回 undefined', async () => {
        server.use(http.get('*/v2/user/me', () => HttpResponse.error()))

        await expect(request({ url: '/user/me' })).resolves.toBeUndefined()
    })

    it('使用 store 中的 token', async () => {
        let authorization = ''
        server.use(
            http.get('*/v2/user/me', ({ request: req }) => {
                authorization = req.headers.get('Authorization') ?? ''
                return ok({})
            })
        )
        authStoreWithToken('store-token')

        await request({ url: '/user/me' })

        expect(authorization).toBe('Bearer store-token')
    })

    it('显式传入的 token 优先于 store', async () => {
        let authorization = ''
        server.use(
            http.get('*/v2/user/me', ({ request: req }) => {
                authorization = req.headers.get('Authorization') ?? ''
                return ok({})
            })
        )
        authStoreWithToken('store-token')

        await request({ url: '/user/me', token: 'explicit-token' })

        expect(authorization).toBe('Bearer explicit-token')
    })

    it('token 已过期时先刷新再用新 token 请求', async () => {
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        let refreshCalls = 0
        let authorization = ''
        server.use(
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            }),
            http.get('*/v2/user/me', ({ request: req }) => {
                authorization = req.headers.get('Authorization') ?? ''
                return ok({})
            })
        )
        const store = authStoreWithToken(makeJwtWithExp(Math.floor(Date.now() / 1000) - 60))

        await request({ url: '/user/me' })

        expect(refreshCalls).toBe(1)
        expect(authorization).toBe(`Bearer ${freshToken}`)
        expect(store.token).toBe(freshToken)
        expect(Cookies.get('token')).toBe(freshToken)
    })

    it('业务 401 时刷新并重试一次', async () => {
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        let meCalls = 0
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', () => {
                meCalls += 1
                if (meCalls === 1) {
                    return HttpResponse.json({ code: 401, message: 'expired', data: null })
                }
                return ok({ user_id: 1 })
            }),
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            })
        )
        const store = authStoreWithToken()

        const resp = await request<ApiResponse<{ user_id: number }>>({ url: '/user/me' })

        expect(resp?.code).toBe(200)
        expect(meCalls).toBe(2)
        expect(refreshCalls).toBe(1)
        expect(store.token).toBe(freshToken)
    })

    it('HTTP 401 时同样刷新并重试一次', async () => {
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        let meCalls = 0
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', () => {
                meCalls += 1
                if (meCalls === 1) {
                    return HttpResponse.json({ code: 401, message: 'expired', data: null }, { status: 401 })
                }
                return ok({ user_id: 1 })
            }),
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            })
        )
        authStoreWithToken()

        const resp = await request<ApiResponse<{ user_id: number }>>({ url: '/user/me' })

        expect(resp?.code).toBe(200)
        expect(meCalls).toBe(2)
        expect(refreshCalls).toBe(1)
    })

    it('重试后仍是 401 不再递归刷新', async () => {
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        let meCalls = 0
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', () => {
                meCalls += 1
                return HttpResponse.json({ code: 401, message: 'expired', data: null })
            }),
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            })
        )
        authStoreWithToken()

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(meCalls).toBe(2)
        expect(refreshCalls).toBe(1)
    })

    it('缺少 refresh_token 时不发起刷新，直接清理登录态', async () => {
        Cookies.remove('refresh_token', { path: '/' })
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: 'new', refresh_token: 'new-refresh' })
            })
        )
        const store = useAuthStore()
        store.token = 'old-token'
        store.refreshToken = ''
        store.userInfo = null

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(refreshCalls).toBe(0)
        expect(store.token).toBe('')
        expect(routerPush).toHaveBeenCalledWith('/auth')
    })

    it('并发 401 共享同一次刷新', async () => {
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        const responsesGate = deferred<void>()
        const refreshGate = deferred<void>()
        let meCalls = 0
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', async () => {
                meCalls += 1
                if (meCalls <= 2) {
                    await responsesGate.promise
                    return HttpResponse.json({ code: 401, message: 'expired', data: null })
                }
                return ok({ user_id: 1 })
            }),
            http.post('*/v2/auth/refresh', async () => {
                refreshCalls += 1
                await refreshGate.promise
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            })
        )
        authStoreWithToken()

        const first = request<ApiResponse<{ user_id: number }>>({ url: '/user/me' })
        const second = request<ApiResponse<{ user_id: number }>>({ url: '/user/me' })
        await vi.waitFor(() => expect(meCalls).toBe(2))

        responsesGate.resolve(undefined)
        await vi.waitFor(() => expect(refreshCalls).toBe(1))
        refreshGate.resolve(undefined)

        const [firstResp, secondResp] = await Promise.all([first, second])

        expect(firstResp?.code).toBe(200)
        expect(secondResp?.code).toBe(200)
        expect(refreshCalls).toBe(1)
    })

    it('刷新业务失败时清理登录态并跳转', async () => {
        let meCalls = 0
        server.use(
            http.get('*/v2/user/me', () => {
                meCalls += 1
                return HttpResponse.json({ code: 401, message: 'expired', data: null })
            }),
            http.post('*/v2/auth/refresh', () =>
                HttpResponse.json({ code: 401, message: 'refresh expired', data: null })
            )
        )
        const store = authStoreWithToken()

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(meCalls).toBe(1)
        expect(Cookies.get('token')).toBeUndefined()
        expect(Cookies.get('refresh_token')).toBeUndefined()
        expect(store.token).toBe('')
        expect(store.refreshToken).toBe('')
        expect(store.isAuthed).toBe(false)
        expect(store.userInfo).toBeNull()
        expect(toastMock).toHaveBeenCalledWith('error', '登录已过期', '请重新登录')
        expect(routerPush).toHaveBeenCalledTimes(1)
        expect(routerPush).toHaveBeenCalledWith('/auth')
    })

    it('公开页刷新失败时只清理登录态，不强制跳转', async () => {
        currentRoute.value = {
            path: '/',
            meta: { requiresAuth: false },
            matched: [{ meta: { requiresAuth: false } }],
        }
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', () =>
                HttpResponse.json({ code: 401, message: 'refresh expired', data: null })
            )
        )
        const store = authStoreWithToken()

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(store.token).toBe('')
        expect(Cookies.get('token')).toBeUndefined()
        expect(routerPush).not.toHaveBeenCalled()
        expect(toastMock).not.toHaveBeenCalled()
    })

    it('首次导航尚未完成时不抢跳登录页', async () => {
        currentRoute.value = { path: '/', meta: {}, matched: [] }
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', () =>
                HttpResponse.json({ code: 401, message: 'refresh expired', data: null })
            )
        )
        const store = authStoreWithToken()

        await request<ApiResponse<null>>({ url: '/user/me' })

        expect(store.token).toBe('')
        expect(routerPush).not.toHaveBeenCalled()
        expect(toastMock).not.toHaveBeenCalled()
    })

    it('刷新网络失败时保留登录态，等下次请求重试', async () => {
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', () => HttpResponse.error())
        )
        const store = authStoreWithToken()

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(Cookies.get('token')).toBe('old-token')
        expect(store.token).toBe('old-token')
        expect(toastMock).not.toHaveBeenCalled()
        expect(routerPush).not.toHaveBeenCalled()
    })

    it('刷新返回 5xx 时同样保留登录态', async () => {
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', () =>
                HttpResponse.json({ code: 500, message: '服务异常', data: null }, { status: 500 })
            )
        )
        const store = authStoreWithToken()

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(store.token).toBe('old-token')
        expect(Cookies.get('token')).toBe('old-token')
        expect(routerPush).not.toHaveBeenCalled()
    })

    it('登录后旧请求的刷新失败不会清空新 token', async () => {
        const gate = deferred<void>()
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', async () => {
                refreshCalls += 1
                await gate.promise
                return HttpResponse.json({ code: 401, message: 'refresh expired', data: null })
            })
        )
        const store = authStoreWithToken('old-token')

        const pending = request({ url: '/user/me' })
        await vi.waitFor(() => expect(refreshCalls).toBe(1))

        // 刷新还没返回，用户已经登录成功
        store.beginLogin({ token: 'new-token', refreshToken: 'new-refresh' })
        gate.resolve(undefined)
        await pending

        expect(refreshCalls).toBe(1)
        expect(store.token).toBe('new-token')
        expect(store.refreshToken).toBe('new-refresh')
        expect(Cookies.get('token')).toBe('new-token')
        expect(routerPush).not.toHaveBeenCalled()
    })

    it('迟到的旧刷新成功不会覆盖新会话的 token', async () => {
        const gate = deferred<void>()
        let refreshCalls = 0
        server.use(
            http.get('*/v2/user/me', () => HttpResponse.json({ code: 401, message: 'expired', data: null })),
            http.post('*/v2/auth/refresh', async () => {
                refreshCalls += 1
                await gate.promise
                return ok({ token: 'old-session-rotated', refresh_token: 'old-session-refresh' })
            })
        )
        const store = authStoreWithToken('old-token')

        const pending = request({ url: '/user/me' })
        await vi.waitFor(() => expect(refreshCalls).toBe(1))

        store.beginLogin({ token: 'new-token', refreshToken: 'new-refresh' })
        gate.resolve(undefined)
        await pending

        expect(store.token).toBe('new-token')
        expect(store.refreshToken).toBe('new-refresh')
        expect(Cookies.get('token')).toBe('new-token')
    })

    it('会话已更换时用当前 token 重放旧请求', async () => {
        const gate = deferred<void>()
        const authorizations: string[] = []
        server.use(
            http.get('*/v2/user/me', async ({ request: req }) => {
                authorizations.push(req.headers.get('Authorization') ?? '')
                if (authorizations.length === 1) {
                    await gate.promise
                    return HttpResponse.json({ code: 401, message: 'expired', data: null })
                }
                return ok({ user_id: 1 })
            })
        )
        const store = authStoreWithToken('old-token')

        const pending = request<ApiResponse<{ user_id: number }>>({ url: '/user/me' })
        await vi.waitFor(() => expect(authorizations).toHaveLength(1))

        store.beginLogin({ token: 'new-token', refreshToken: 'new-refresh' })
        gate.resolve(undefined)

        const resp = await pending

        expect(resp?.code).toBe(200)
        expect(authorizations[1]).toBe('Bearer new-token')
        expect(Cookies.get('token')).toBe('new-token')
    })

    it('登录前发出的匿名请求 401 后不会清空新会话', async () => {
        Cookies.remove('token', { path: '/' })
        Cookies.remove('refresh_token', { path: '/' })
        const gate = deferred<void>()
        const authorizations: string[] = []
        server.use(
            http.get('*/v2/announcement/list', async ({ request: req }) => {
                authorizations.push(req.headers.get('Authorization') ?? '')
                if (authorizations.length === 1) {
                    await gate.promise
                    return HttpResponse.json({ code: 401, message: 'anonymous', data: null })
                }
                return ok([])
            })
        )
        const store = useAuthStore()

        const pending = request({ url: '/announcement/list' })
        await vi.waitFor(() => expect(authorizations).toHaveLength(1))

        store.beginLogin({ token: 'new-token', refreshToken: 'new-refresh' })
        gate.resolve(undefined)
        await pending

        expect(authorizations[0]).toBe('')
        expect(authorizations[1]).toBe('Bearer new-token')
        expect(store.token).toBe('new-token')
        expect(routerPush).not.toHaveBeenCalled()
    })

    it('/auth/* 的 401 不触发刷新', async () => {
        let refreshCalls = 0
        server.use(
            http.post('*/v2/auth/login', () => HttpResponse.json({ code: 401, message: '账号或密码错误', data: null })),
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: 'new', refresh_token: 'new-refresh' })
            })
        )

        const resp = await request<ApiResponse<null>>({
            url: '/auth/login',
            method: 'POST',
            data: { account: 'tester', password: 'wrong' },
        })

        expect(resp?.code).toBe(401)
        expect(refreshCalls).toBe(0)
    })

    it.each(['/auth/login', '/auth/register', '/auth/send', '/auth/password/reset'])(
        '持有过期 token 且刷新失效时，公开认证接口 %s 不触发主动刷新且正常发出',
        async (url) => {
            const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60)
            let refreshCalls = 0
            let authCalls = 0
            let receivedAuth = 'unexpected'

            setAuthCookies({ token: expiredToken, refreshToken: 'revoked-refresh' })
            server.use(
                http.post('*/v2/auth/refresh', () => {
                    refreshCalls += 1
                    return HttpResponse.json({ code: 401, message: 'refresh expired', data: null }, { status: 401 })
                }),
                http.post(`*/v2${url}`, ({ request: req }) => {
                    authCalls += 1
                    receivedAuth = req.headers.get('Authorization') ?? ''
                    return ok({ ok: true })
                })
            )

            const resp = await request<ApiResponse<{ ok: boolean }>>({
                url,
                method: 'POST',
                data: { account: 'tester' },
            })

            expect(resp).toEqual({ code: 200, message: 'ok', data: { ok: true } })
            expect(authCalls).toBe(1)
            expect(refreshCalls).toBe(0)
            expect(receivedAuth).toBe('')
            expect(routerPush).not.toHaveBeenCalled()
            expect(toastMock).not.toHaveBeenCalled()
        }
    )

    it('持有过期 token 且 refresh_token 有效时，/auth/login 不预先刷新旧会话', async () => {
        const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60)
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        let refreshCalls = 0
        let receivedAuth = 'unexpected'

        authStoreWithToken(expiredToken)
        server.use(
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            }),
            http.post('*/v2/auth/login', ({ request: req }) => {
                receivedAuth = req.headers.get('Authorization') ?? ''
                return ok({ token: 'login-token', refresh_token: 'login-refresh' })
            })
        )

        const resp = await request<ApiResponse<{ token: string }>>({
            url: '/auth/login',
            method: 'POST',
            data: { account: 'tester', password: 'secret' },
        })

        expect(resp?.code).toBe(200)
        expect(refreshCalls).toBe(0)
        expect(receivedAuth).toBe('')
    })

    it.each(['/auth/logout', '/auth/password/update'])(
        '需登录的认证接口 %s 仍附带 Authorization 请求头',
        async (url) => {
            let receivedAuth = ''
            authStoreWithToken('valid-token')
            server.use(
                http.post(`*/v2${url}`, ({ request: req }) => {
                    receivedAuth = req.headers.get('Authorization') ?? ''
                    return ok(null)
                })
            )

            const resp = await request<ApiResponse<null>>({ url, method: 'POST', data: {} })

            expect(resp?.code).toBe(200)
            expect(receivedAuth).toBe('Bearer valid-token')
        }
    )

    it('主动刷新期间登出（stale）时中止请求，不携带已登出用户的旧 token', async () => {
        const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60)
        const gate = deferred<void>()
        let refreshCalls = 0
        let meCalls = 0

        server.use(
            http.post('*/v2/auth/refresh', async () => {
                refreshCalls += 1
                await gate.promise
                return ok({ token: 'late-token', refresh_token: 'late-refresh' })
            }),
            http.get('*/v2/user/me', () => {
                meCalls += 1
                return ok({ user_id: 1 })
            })
        )
        const store = authStoreWithToken(expiredToken)

        const pending = request({ url: '/user/me' })
        await vi.waitFor(() => expect(refreshCalls).toBe(1))

        store.clearSession()
        gate.resolve(undefined)

        await expect(pending).resolves.toBeUndefined()
        expect(meCalls).toBe(0)
        expect(store.token).toBe('')
    })

    it('主动刷新期间切换账号（stale）时中止写操作 POST，不以新用户身份提交', async () => {
        const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60)
        const gate = deferred<void>()
        let refreshCalls = 0
        let updateCalls = 0

        server.use(
            http.post('*/v2/auth/refresh', async () => {
                refreshCalls += 1
                await gate.promise
                return ok({ token: 'late-a-token', refresh_token: 'late-a-refresh' })
            }),
            http.post('*/v2/user/me/update', () => {
                updateCalls += 1
                return ok(null)
            })
        )
        const store = authStoreWithToken(expiredToken)

        const pending = request({ url: '/user/me/update', method: 'POST', data: { username: 'userA' } })
        await vi.waitFor(() => expect(refreshCalls).toBe(1))

        store.beginLogin({ token: 'user-b-token', refreshToken: 'user-b-refresh' })
        gate.resolve(undefined)

        await expect(pending).resolves.toBeUndefined()
        expect(updateCalls).toBe(0)
    })

    it('主动刷新遇 5xx 失败时不再于响应拦截器二次刷新，并标记临时鉴权失败', async () => {
        const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60)
        let refreshCalls = 0
        let meCalls = 0

        server.use(
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return HttpResponse.json({ code: 500, message: '服务异常', data: null }, { status: 500 })
            }),
            http.get('*/v2/user/me', () => {
                meCalls += 1
                return HttpResponse.json({ code: 401, message: 'expired', data: null })
            })
        )
        const store = authStoreWithToken(expiredToken)

        const resp = await request<ApiResponse<null>>({ url: '/user/me' })

        expect(resp?.code).toBe(401)
        expect(isTransientAuthFailure(resp)).toBe(true)
        expect(refreshCalls).toBe(1)
        expect(meCalls).toBe(1)
        expect(store.token).toBe(expiredToken)
    })

    it('跨会话切换后禁止以新用户身份重放旧用户的写操作 POST（请求在途）', async () => {
        const gate = deferred<void>()
        const authorizations: string[] = []
        server.use(
            http.post('*/v2/user/me/update', async ({ request: req }) => {
                authorizations.push(req.headers.get('Authorization') ?? '')
                await gate.promise
                return HttpResponse.json({ code: 401, message: 'expired', data: null })
            })
        )
        const store = authStoreWithToken('user-a-token')

        const pending = request<ApiResponse<null>>({
            url: '/user/me/update',
            method: 'POST',
            data: { username: 'userA' },
        })
        await vi.waitFor(() => expect(authorizations).toHaveLength(1))

        store.beginLogin({ token: 'user-b-token', refreshToken: 'user-b-refresh' })
        gate.resolve(undefined)

        const resp = await pending
        expect(resp?.code).toBe(401)
        expect(authorizations).toEqual(['Bearer user-a-token'])
    })

    it('跨会话切换后禁止以新用户身份重放旧用户的写操作 POST（刷新在途）', async () => {
        const refreshGate = deferred<void>()
        const authorizations: string[] = []
        let refreshCalls = 0
        server.use(
            http.post('*/v2/user/me/update', ({ request: req }) => {
                authorizations.push(req.headers.get('Authorization') ?? '')
                return HttpResponse.json({ code: 401, message: 'expired', data: null })
            }),
            http.post('*/v2/auth/refresh', async () => {
                refreshCalls += 1
                await refreshGate.promise
                return ok({ token: 'user-a-rotated', refresh_token: 'user-a-refresh' })
            })
        )
        const store = authStoreWithToken('user-a-token')

        const pending = request<ApiResponse<null>>({
            url: '/user/me/update',
            method: 'POST',
            data: { username: 'userA' },
        })
        await vi.waitFor(() => expect(refreshCalls).toBe(1))

        store.beginLogin({ token: 'user-b-token', refreshToken: 'user-b-refresh' })
        refreshGate.resolve(undefined)

        const resp = await pending
        expect(resp?.code).toBe(401)
        expect(authorizations).toEqual(['Bearer user-a-token'])
    })

    it('同一会话并发刷新后，写操作 POST 仍会使用新 token 重放', async () => {
        const postGate = deferred<void>()
        const authorizations: string[] = []
        server.use(
            http.post('*/v2/user/me/update', async ({ request: req }) => {
                authorizations.push(req.headers.get('Authorization') ?? '')
                if (authorizations.length === 1) {
                    await postGate.promise
                    return HttpResponse.json({ code: 401, message: 'expired', data: null })
                }
                return ok(null)
            })
        )
        const store = authStoreWithToken('user-a-token-1')

        const pending = request<ApiResponse<null>>({
            url: '/user/me/update',
            method: 'POST',
            data: { username: 'userA' },
        })
        await vi.waitFor(() => expect(authorizations).toHaveLength(1))

        // 同一用户并发刷新只更新 token，不递增 epoch
        store.applyTokens({ token: 'user-a-token-2', refreshToken: 'user-a-refresh-2' })
        postGate.resolve(undefined)

        const resp = await pending
        expect(resp?.code).toBe(200)
        expect(authorizations).toEqual(['Bearer user-a-token-1', 'Bearer user-a-token-2'])
    })

    it('responseType 为 blob 时，业务 401 会自动刷新并重试返回文件 Blob', async () => {
        const freshToken = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600)
        let exportCalls = 0
        let refreshCalls = 0
        server.use(
            http.get('*/v2/interviewer/result/export', ({ request: req }) => {
                exportCalls += 1
                if (exportCalls === 1) {
                    return HttpResponse.json({ code: 401, message: 'expired', data: null })
                }
                expect(req.headers.get('Authorization')).toBe(`Bearer ${freshToken}`)
                return new HttpResponse(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
                    status: 200,
                    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
                })
            }),
            http.post('*/v2/auth/refresh', () => {
                refreshCalls += 1
                return ok({ token: freshToken, refresh_token: 'new-refresh' })
            })
        )
        authStoreWithToken()

        const resp = await request<Blob | ApiResponse<unknown>>({
            url: '/interviewer/result/export',
            responseType: 'blob',
        })

        expect(resp).toBeInstanceOf(Blob)
        expect(exportCalls).toBe(2)
        expect(refreshCalls).toBe(1)
    })

    it('responseType 为 blob 时，HTTP 200 与 HTTP 4xx JSON 错误均解包为 ApiResponse', async () => {
        server.use(
            http.get('*/v2/interviewer/result/export', ({ request: req }) => {
                const mode = new URL(req.url).searchParams.get('mode')
                if (mode === '200') {
                    return HttpResponse.json({ code: 400, message: '该周期暂无申请', data: null })
                }
                return HttpResponse.json({ code: 403, message: '无权导出', data: null }, { status: 403 })
            })
        )
        authStoreWithToken()

        const resp200 = await request<Blob | ApiResponse<unknown>>({
            url: '/interviewer/result/export',
            params: { mode: '200' },
            responseType: 'blob',
        })
        const resp403 = await request<Blob | ApiResponse<unknown>>({
            url: '/interviewer/result/export',
            params: { mode: '403' },
            responseType: 'blob',
        })

        expect(resp200).toEqual({ code: 400, message: '该周期暂无申请', data: null })
        expect(resp403).toEqual({ code: 403, message: '无权导出', data: null })
    })

    it('responseType 为 blob 时，网关 502 HTML 错误返回 undefined 而非 Blob', async () => {
        server.use(
            http.get(
                '*/v2/interviewer/result/export',
                () =>
                    new HttpResponse('<html><body>502 Bad Gateway</body></html>', {
                        status: 502,
                        headers: { 'Content-Type': 'text/html' },
                    })
            )
        )
        authStoreWithToken()

        const resp = await request<Blob | ApiResponse<unknown>>({
            url: '/interviewer/result/export',
            responseType: 'blob',
        })

        expect(resp).toBeUndefined()
    })
})
