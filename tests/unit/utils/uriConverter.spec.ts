// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { urlToUri } from '@/utils/uriConverter'

const OSS_ORIGIN = 'https://obj.suseoaa.com'
const OSS_IMG_BUCKET = 'oaa-img'

describe('utils/uriConverter', () => {
    it('从 .env 读取 OSS 域名与图片桶', () => {
        expect(import.meta.env.VITE_OSS_ORIGIN).toBe(OSS_ORIGIN)
        expect(import.meta.env.VITE_OSS_BUCKET_IMG).toBe(OSS_IMG_BUCKET)
    })

    describe('urlToUri', () => {
        it('图片桶下的 OSS 图片转为 oss://', () => {
            expect(urlToUri('![图](https://obj.suseoaa.com/oaa-img/2026/01.png)')).toBe(
                '![图](oss://oaa-img/2026/01.png)'
            )
        })

        it('剥离 S3 预签名 query 参数并保留对象路径', () => {
            expect(
                urlToUri(
                    '![海报](https://obj.suseoaa.com/oaa-img/announcement/a.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc)'
                )
            ).toBe('![海报](oss://oaa-img/announcement/a.webp)')
        })

        it('保留 alt、丢弃 title', () => {
            expect(urlToUri('![照片](https://obj.suseoaa.com/oaa-img/a.png "标题")')).toBe(
                '![照片](oss://oaa-img/a.png)'
            )
        })

        it('同域名非图片桶与近似桶名原样返回', () => {
            const otherBucket = '![图标](https://obj.suseoaa.com/oaa-fe/v1.2.0/oaa.svg)'
            const similarBucket = '![图](https://obj.suseoaa.com/oaa-img-public/a.png)'
            const traversal = '![越界](https://obj.suseoaa.com/oaa-img/../oaa-fe/a.png)'
            const emptyObject = '![空对象](https://obj.suseoaa.com/oaa-img/?X-Amz-Signature=abc)'

            expect(urlToUri(otherBucket)).toBe(otherBucket)
            expect(urlToUri(similarBucket)).toBe(similarBucket)
            expect(urlToUri(traversal)).toBe(traversal)
            expect(urlToUri(emptyObject)).toBe(emptyObject)
        })

        it('第三方图床图片原样返回', () => {
            const text = '![图](https://example.com/oaa-img/a.png)'
            expect(urlToUri(text)).toBe(text)
        })

        it('普通链接与畸形链接原样返回', () => {
            const text = '[链接](https://obj.suseoaa.com/oaa-img/a) ![图](not-a-url)'
            expect(urlToUri(text)).toBe(text)
        })

        it('只替换图片桶内的图片，不影响正文与其他链接', () => {
            const text =
                '正文 ![一](https://obj.suseoaa.com/oaa-img/a.png) 中间 ![外链](https://obj.suseoaa.com/oaa-fe/logo.svg) 结尾 ![二](https://obj.suseoaa.com/oaa-img/b.png)'
            expect(urlToUri(text)).toBe(
                '正文 ![一](oss://oaa-img/a.png) 中间 ![外链](https://obj.suseoaa.com/oaa-fe/logo.svg) 结尾 ![二](oss://oaa-img/b.png)'
            )
        })
    })
})
