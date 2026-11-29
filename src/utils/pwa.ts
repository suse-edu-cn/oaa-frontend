import setToast from '@/utils/setToast'

/**
 * Service Worker 注册与更新检查
 * 注册后主动检查，发现新版本提示用户刷新
 */

export function registerServiceWorker(): () => void {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {}

    const sw = navigator.serviceWorker
    // 首次安装时 clientsClaim 也会触发 controllerchange，此时页面原本不受控不需要提示；
    // 接管后更新标记，保证同一标签页后续版本更新能正常提示刷新
    let hadController = Boolean(sw.controller)
    let notified = false
    let disposed = false
    let intervalId: number | null = null
    let visibilityListener: (() => void) | null = null

    const onControllerChange = () => {
        if (!hadController) {
            hadController = true
            return
        }
        if (notified) return
        notified = true
        setToast('info', '发现新版本', '刷新页面后即可使用新版本')
    }
    sw.addEventListener('controllerchange', onControllerChange)

    const onLoad = () => {
        void sw
            .register('/sw.js', { scope: '/' })
            .then((registration) => {
                if (disposed) return
                const check = () => {
                    void registration.update().catch(() => {
                        // 离线或服务端异常时忽略，下一次检查再试
                    })
                }

                check()
                intervalId = window.setInterval(check, 30 * 60 * 1000) // 每 30min 检查一次
                visibilityListener = () => {
                    if (document.visibilityState === 'visible') check()
                }
                document.addEventListener('visibilitychange', visibilityListener)
            })
            .catch(() => {
                // 注册失败不影响页面正常使用
            })
    }

    if (document.readyState === 'complete') {
        onLoad()
    } else {
        window.addEventListener('load', onLoad, { once: true })
    }

    return () => {
        disposed = true
        sw.removeEventListener?.('controllerchange', onControllerChange)
        window.removeEventListener('load', onLoad)
        if (intervalId !== null) {
            window.clearInterval(intervalId)
            intervalId = null
        }
        if (visibilityListener) {
            document.removeEventListener('visibilitychange', visibilityListener)
            visibilityListener = null
        }
    }
}
