import { afterEach } from 'vitest'

import { clearAuthCookies } from './helpers/auth'

afterEach(() => {
    if (typeof window !== 'undefined') {
        document.body.innerHTML = ''
        localStorage.clear()
        sessionStorage.clear()
        clearAuthCookies()
    }
})
