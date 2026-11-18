import { afterEach, describe, expect, it, vi } from 'vitest'

import { isExcelBlob, sanitizeFilename, saveBlob } from '@/utils/download'

describe('utils/download', () => {
    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    describe('sanitizeFilename', () => {
        it('替换路径与非法字符并去除首尾空白', () => {
            expect(sanitizeFilename('  2026/春季:招新*结果?"<>|  ')).toBe('2026_春季_招新_结果_____')
        })

        it('保留合法中文与常见符号', () => {
            expect(sanitizeFilename('2026 秋季招新（第一轮）')).toBe('2026 秋季招新（第一轮）')
        })
    })

    describe('isExcelBlob', () => {
        it.each([
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet; charset=binary',
            'application/vnd.ms-excel',
            'application/octet-stream',
        ])('接受合法 Excel MIME 类型 %s', (type) => {
            const blob = new Blob(['fake-xlsx'], { type })
            expect(isExcelBlob(blob)).toBe(true)
        })

        it.each(['text/html', 'text/html; charset=utf-8', 'text/plain', 'application/json', 'application/xml', ''])(
            '拒绝非 Excel MIME 类型 %s',
            (type) => {
                const blob = new Blob(['<html>502</html>'], { type })
                expect(isExcelBlob(blob)).toBe(false)
            }
        )

        it('拒绝 0 字节空 Blob', () => {
            const blob = new Blob([], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            })
            expect(isExcelBlob(blob)).toBe(false)
        })
    })

    describe('saveBlob', () => {
        it('创建临时链接触发下载并延迟释放 ObjectURL', () => {
            vi.useFakeTimers()
            const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url')
            const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
            const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

            const blob = new Blob(['xlsx'], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            })
            saveBlob(blob, '面试结果.xlsx')

            expect(createObjectURL).toHaveBeenCalledWith(blob)
            expect(clickSpy).toHaveBeenCalledTimes(1)
            expect(revokeObjectURL).not.toHaveBeenCalled()

            vi.advanceTimersByTime(1000)
            expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
        })
    })
})
