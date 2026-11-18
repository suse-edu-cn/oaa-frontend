/**
 * 触发浏览器下载已获取的文件流
 *
 * 由于本项目的所有导出接口要求 Bearer Token，无法直接在新标签页中打开，故需先请求文件流再交给浏览器下载。
 */
export function saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()

    // 立即 revoke 在部分浏览器会中断还没开始的下载
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 去掉文件名中 Windows / POSIX 不允许的字符 */
export function sanitizeFilename(name: string): string {
    return name.replace(/[\\/:*?"<>|]/g, '_').trim()
}

const EXCEL_MIME_TYPES = new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/octet-stream',
])

/**
 * 校验下载响应 Blob 是否为预期的 Excel 文件流
 * 拦截网关 / 代理误返回的 200 HTML、纯文本、JSON 或空流，避免误保存为损坏的 .xlsx
 */
export function isExcelBlob(blob: Blob): boolean {
    if (blob.size === 0) return false
    const mime = blob.type.split(';')[0].trim().toLowerCase()
    return EXCEL_MIME_TYPES.has(mime)
}
