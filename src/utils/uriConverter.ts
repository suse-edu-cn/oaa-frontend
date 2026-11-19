// 保存公告正文前将图片桶下的公网 OSS 预签名图片链接还原为 oss:// uri
// 261206 注：读取时由后端统一签发预签名 HTTPS 链接，前端不做 uri -> url 拼接

const escapeRe = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const OSS_ORIGIN = (import.meta.env.VITE_OSS_ORIGIN || 'https://obj.suseoaa.com').replace(/\/+$/, '')
const OSS_IMG_BUCKET = (import.meta.env.VITE_OSS_IMG_BUCKET || 'oaa-img').replace(/^\/+|\/+$/g, '')
const BUCKET_PREFIX = `${OSS_IMG_BUCKET}/`
const OSS_URL_RE = new RegExp(
    `!\\[([^\\]]*)\\]\\((${escapeRe(OSS_ORIGIN)}\\/${escapeRe(OSS_IMG_BUCKET)}\\/[^)\\s]+)(?:\\s+['"][^'"]*['"])?\\)`,
    'g'
)

export function urlToUri(text: string): string {
    return text.replace(OSS_URL_RE, (match, alt: string, link: string) => {
        try {
            const path = new URL(link).pathname.replace(/^\//, '')
            if (!path.startsWith(BUCKET_PREFIX) || path.length <= BUCKET_PREFIX.length) {
                return match
            }
            return `![${alt}](oss://${path})`
        } catch {
            return match
        }
    })
}
