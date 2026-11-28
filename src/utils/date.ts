/** Date -> 'YYYY-MM-DD' */
export function fromDate(d: Date | null): string {
    // 非法日期返回空串
    if (!d || Number.isNaN(d.getTime())) return ''
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${d.getFullYear()}-${m}-${day}`
}

/** 'YYYY-MM-DD' -> Date */
export function toDate(s: string | null | undefined): Date | null {
    if (!s) return null
    // 格式不匹配
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
    if (!match) return null
    // 不存在的日期
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(year, month - 1, day)
    if (
        Number.isNaN(date.getTime()) ||
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null
    }
    return date
}

/** ISO 时间串 -> 'YYYY-MM-DD HH:mm' */
export function fromIso(s: string | null | undefined): string {
    if (!s) return ''
    const d = new Date(s)
    if (Number.isNaN(d.getTime())) return ''
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const h = String(d.getHours()).padStart(2, '0')
    const min = String(d.getMinutes()).padStart(2, '0')
    return `${d.getFullYear()}-${m}-${day} ${h}:${min}`
}
