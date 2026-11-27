// 公共 OSS 静态页面与前端资源地址

const origin = (import.meta.env.VITE_OSS_ORIGIN || 'https://obj.suseoaa.com').replace(/\/+$/, '')
const bucket = (import.meta.env.VITE_OSS_BUCKET_FE || 'oaa-fe').replace(/^\/+|\/+$/g, '')

export const userAgreementUrl = `${origin}/${bucket}/user-agreement/index.html`
