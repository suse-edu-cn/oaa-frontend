import cookies from 'js-cookie'

/**
 * 登录态 cookie 的唯一读写入口
 *
 * 组件、store、请求层都不要直接操作 cookie，避免 cookie 选项在各处漂移。
 */

function getCookieOptions() {
    return {
        expires: 20,
        // 仅在 HTTPS 下启用 Secure
        secure: typeof window !== 'undefined' && window.location?.protocol === 'https:',
        sameSite: 'Lax' as const,
        path: '/',
    }
}

const SESSION_COOKIE_NAMES = ['token', 'refresh_token'] as const

export interface SessionSnapshot {
    token: string
    refreshToken: string
}

const EMPTY_SESSION: SessionSnapshot = {
    token: '',
    refreshToken: '',
}

// SSG 环境没有 document，读写 cookie 一律返回空 / 不执行
function canUseCookies(): boolean {
    return typeof document !== 'undefined'
}

export function readSession(): SessionSnapshot {
    if (!canUseCookies()) return { ...EMPTY_SESSION }

    return {
        token: cookies.get('token') ?? '',
        refreshToken: cookies.get('refresh_token') ?? '',
    }
}

export function saveTokens(tokens: { token: string; refreshToken: string }): void {
    if (!canUseCookies()) return

    const options = getCookieOptions()
    cookies.set('token', tokens.token, options)
    cookies.set('refresh_token', tokens.refreshToken, options)
}

export function clearSessionCookies(): void {
    if (!canUseCookies()) return

    for (const name of SESSION_COOKIE_NAMES) {
        cookies.remove(name, { path: '/' })
    }
}
