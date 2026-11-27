import { expect, makeOAuthClient, makeUser, test } from './fixtures'

test.describe('登录与登出', () => {
    test('登录成功进入个人中心，登出后无法访问受保护页', async ({ page, api }) => {
        const user = makeUser({ username: '青蟹测试员', name: '测试用户', role_level: 30 })
        api.scenario = { user, login: 'success', announcements: [] }

        await page.goto('/auth')
        await expect(page.getByRole('heading', { name: '欢迎使用青蟹' })).toBeVisible()

        // 登录 / 重置密码共用面板，需限定在登录 Tab 内
        const loginPanel = page.getByRole('tabpanel', { name: '登录' })
        await loginPanel.locator('input[name="account"]').fill('tester')
        await loginPanel.locator('input[name="password"]').fill('correct-password')
        await loginPanel.locator('input[name="isAccepted"]').check({ force: true })
        await expect(loginPanel.locator('input[name="isAccepted"]')).toBeChecked()

        await loginPanel.getByRole('button', { name: '登录' }).click()

        // 登录后
        await expect(page).toHaveURL(/\/user$/)
        await expect(page.locator('header .user')).toContainText('青蟹测试员')
        // E2E 跑在开发服务器上，登录设备应为独立标识
        expect(api.lastBody('POST', '/auth/login')).toMatchObject({ account: 'tester', device: 'web-dev' })

        // 用户菜单现在是按钮，键盘可聚焦、可回车打开
        const userMenuButton = page.getByRole('button', { name: /青蟹测试员/ })
        await expect(userMenuButton).toBeVisible()
        await expect(userMenuButton).toHaveAttribute('aria-expanded', 'false')

        await userMenuButton.focus()
        await userMenuButton.press('Enter')
        await expect(page.getByRole('menuitem', { name: '登出' })).toBeVisible()
        // 菜单顶部展示当前用户的昵称、姓名与邮箱
        const userCard = page.getByRole('group', { name: '当前用户信息' })
        await expect(userCard).toContainText('青蟹测试员')
        await expect(userCard).toContainText('测试用户')
        await expect(userCard).toContainText('tester@example.com')
        await page.getByRole('menuitem', { name: '登出' }).click()

        await expect(page).toHaveURL(/\/auth$/)
        await expect(page.getByText('已登出')).toBeVisible()
        expect(api.lastBody('POST', '/auth/logout')).toEqual({ device: 'web-dev' })

        // 登出后
        await page.goto('/user')
        await expect(page).toHaveURL(/\/auth\?redirect=/)
        await expect(page.getByText('请先登录以访问该页面')).toBeVisible()
    })

    test('未登录访问 OAuth 授权页，登录后回到授权页', async ({ page, api }) => {
        api.scenario = { user: makeUser(), oauthClient: makeOAuthClient() }

        await page.goto('/user/oauth?client_id=hydro_oj&scope=openid%20profile&state=abc')

        // 守卫跳登录页，并带上原地址
        await expect(page).toHaveURL(/\/auth\?redirect=/)
        await expect(page.getByRole('heading', { name: '欢迎使用青蟹' })).toBeVisible()

        const loginPanel = page.getByRole('tabpanel', { name: '登录' })
        await loginPanel.locator('input[name="account"]').fill('tester')
        await loginPanel.locator('input[name="password"]').fill('correct-password')
        await loginPanel.locator('input[name="isAccepted"]').check({ force: true })
        await loginPanel.getByRole('button', { name: '登录' }).click()

        // 登录成功后回到授权页，且 OAuth 参数仍在
        await expect(page).toHaveURL(/\/user\/oauth\?client_id=hydro_oj/)
        await expect(page.getByRole('heading', { name: '授权登录' })).toBeVisible()
        await expect(page.getByText('OJ 平台')).toBeVisible()
    })

    test('登录失败留在登录页并提示错误信息', async ({ page, api }) => {
        api.scenario = { login: 'fail' }

        await page.goto('/auth')
        const loginPanel = page.getByRole('tabpanel', { name: '登录' })
        await loginPanel.locator('input[name="account"]').fill('tester')
        await loginPanel.locator('input[name="password"]').fill('wrong-password')
        await loginPanel.locator('input[name="isAccepted"]').check({ force: true })
        await loginPanel.getByRole('button', { name: '登录' }).click()

        await expect(page.getByText('用户名或密码错误')).toBeVisible()
        await expect(page).toHaveURL(/\/auth$/)
    })

    test('登录后拦截外部开放重定向参数并回退到个人中心', async ({ page, api }) => {
        api.scenario = { user: makeUser(), login: 'success', announcements: [] }

        await page.goto('/auth?redirect=https%3A%2F%2Fevil.example%2Fphish')
        const loginPanel = page.getByRole('tabpanel', { name: '登录' })
        await loginPanel.locator('input[name="account"]').fill('tester')
        await loginPanel.locator('input[name="password"]').fill('correct-password')
        await loginPanel.locator('input[name="isAccepted"]').check({ force: true })
        await loginPanel.getByRole('button', { name: '登录' }).click()

        await expect(page).toHaveURL(/\/user$/)
    })
})
