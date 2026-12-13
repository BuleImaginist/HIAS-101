import { test, expect, type Page } from '@playwright/test'
import type { AxeResults } from 'axe-core'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const planKey = 'hias-mock-schedule-v2:2026 秋'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('hias-community-intro-v1', '1'))
  // 直接加载生产构建，不启动服务器或向外部站点发送请求。
  const dist = resolve('docs/.vitepress/dist')
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://site.test' || !url.pathname.startsWith('/HIAS-101/')) return route.abort()
    const name = decodeURIComponent(url.pathname.slice('/HIAS-101/'.length))
    let path = resolve(dist, !name || name.endsWith('/') ? name + 'index.html' : name)
    if (!path.startsWith(dist + sep)) return route.abort()
    if (!existsSync(path)) path += '.html'
    if (!existsSync(path)) return route.fulfill({ status: 404 })
    return route.fulfill({ path })
  })
})

async function go(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'networkidle' })
}

test('换课程、恢复署名及自定义学期，复制失败提供文本', async ({ page }) => {
  const url = 'review.html?course=编译程序高级教程'
  await go(page, url)
  const text = '这是一段仅用于离线测试的课程学习建议。'
  const content = page.locator('#takeaways')
  await content.fill(text)
  await page.locator('input[type=checkbox]').first().check()
  await page.locator('#nickname').fill('示例署名')
  await page.getByRole('button', { name: '自定义', exact: true }).click()
  await page.locator('input[placeholder*="2029"]').fill('2025 春')
  await go(page, 'review.html?course=心理学与心理健康')
  await expect(content).toHaveValue('')
  await expect(page.locator('#nickname')).toHaveCount(0)
  await go(page, url)
  await expect(content).toHaveValue(text)
  await expect(page.locator('#nickname')).toHaveValue('示例署名')
  await expect(page.locator('input[placeholder*="2029"]')).toHaveValue('2025 春')
  await page.locator('input[type=checkbox]').last().check()
  await page.locator('#teacher-input').fill('中文姓名')
  await expect(page.locator('.validation-hint')).toContainText('首字母')
  await page.locator('#teacher-input').fill('ABC')
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.getByRole('button', { name: /复制文本卡片/ }).click()
  await expect(page.locator('textarea[readonly]').first()).toHaveValue(new RegExp(text))
})

test('指南新增与更新互相隔离，并拦截未来月份', async ({ page }) => {
  await go(page, 'life-submit.html?mode=new')
  await page.locator('#guide-title').fill('测试图书馆')
  await page.locator('#guide-details').fill('这是新增办事指南的离线测试内容。')
  await go(page, 'life-submit.html?mode=update&guide=杭高院大学生医保使用指南')
  await expect(page.locator('#guide-details')).toHaveValue('')
  await page.locator('#guide-verified').fill('2099-01')
  await expect(page.locator('.validation-hint')).toContainText('本月')
  await go(page, 'life-submit.html?mode=new')
  await expect(page.locator('#guide-details')).toHaveValue(/新增办事/)
})

test('失效班次不计入有效学分，撤销、焦点循环与日历导出', async ({ page }) => {
  await go(page, 'courses/')
  await page.locator('.plan-mini-btn').first().click()
  await page.evaluate(key => {
    const entries = JSON.parse(localStorage.getItem(key)!)
    entries[0].classCode = 'missing'
    localStorage.setItem(key, JSON.stringify(entries))
  }, planKey)
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.planner-fab').click()
  await expect(page.locator('.planner-sub')).toContainText('已选 0 门')
  await expect(page.locator('.export-trigger')).toBeDisabled()
  await expect(page.locator('.close-btn')).toBeFocused()
  await page.locator('.selected-course-chip select').selectOption({ index: 1 })
  await expect(page.locator('.export-trigger')).toBeEnabled()
  await page.getByRole('button', { name: '撤销' }).click()
  await expect(page.locator('.export-trigger')).toBeDisabled()
  await page.locator('.selected-course-chip select').selectOption({ index: 1 })
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('.planner-overlay'))).toBeTruthy()
  }
  await page.locator('.export-trigger').click()
  const download = page.waitForEvent('download')
  await page.locator('.export-item').filter({ hasText: /ICS/i }).click()
  const ics = await readFile(await (await download).path(), 'utf8')
  expect(ics).toMatch(/DTSTART:\d{8}T\d{6}Z/)
  expect(ics.split('\r\n').every(line => Buffer.byteLength(line) <= 75)).toBeTruthy()
  await page.keyboard.press('Escape')
  await expect(page.locator('.planner-fab')).toBeFocused()
})

test('存储写入失败不给出已排课提示', async ({ page }) => {
  await go(page, 'courses/')
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('QuotaExceeded') } })
  await page.locator('.plan-mini-btn').first().click()
  await expect(page.locator('.storage-toast')).toContainText('未生效')
  await expect(page.locator('.plan-mini-btn').first()).toContainText('+ 课表')
})

test('校区提示可搜索，手机无页面横向溢出', async ({ page }) => {
  await go(page, 'life/')
  await page.locator('input').first().fill('双浦')
  await expect(page.getByText(/杭高院大学生医保使用指南/).first()).toBeVisible()
  await page.getByText(/杭高院大学生医保使用指南/).first().click()
  await expect(page.locator('.fact-date')).toContainText('双浦')
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('课程编码定位班次，周视图及跨标签同步', async ({ page }) => {
  await go(page, 'courses/')
  await page.locator('.search-input').fill('280216120500PB002-01')
  await expect(page.locator('.course-card')).toHaveCount(1)
  await expect(page.locator('.card-picker')).toHaveValue('280216120500PB002-01')
  await page.locator('.plan-mini-btn').click()
  await page.locator('.planner-fab').click()
  await expect(page.locator('.selected-course-chip select')).toHaveValue('280216120500PB002-01')
  await page.locator('.planner-head select').selectOption({ index: 1 })
  await expect(page.locator('.tt-slot-card').first()).toBeVisible()
  await page.evaluate(key => {
    localStorage.setItem(key, '[]')
    window.dispatchEvent(new StorageEvent('storage', { key }))
  }, planKey)
  await expect(page.locator('.planner-empty')).toBeVisible()
})

test('15 门课有冲突时仍能查看和操作课程', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await go(page, 'courses/')
  const add = page.locator('.plan-mini-btn')
  for (let n = 0; n < 15; n++) await add.nth(n).click()
  await page.locator('.planner-fab').click()
  await expect(page.locator('.selected-course-chip')).toHaveCount(15)
  await page.locator('.conflict-title').click()
  expect((await page.locator('.planner-body').boundingBox())!.height).toBeGreaterThan(250)
  await page.locator('.selected-course-chip button').last().click()
  await expect(page.locator('.selected-course-chip')).toHaveCount(14)
})

test('从榜单打开署名正文，低样本不参加打分排名', async ({ page }) => {
  await go(page, 'leaderboard.html')
  await expect(page.locator('.lb-list').first()).toBeVisible()
  await page.getByRole('button', { name: '综合口碑榜' }).click()
  if (await page.locator('.lb-empty').count()) {
    await expect(page.locator('.lb-empty')).toContainText('3 份')
  } else {
    const labels = await page.locator('.course-sub-meta').allTextContents()
    expect(labels.length).toBeGreaterThan(0)
    for (const text of labels) expect(Number(text.match(/(\d+) 条打分/)?.[1])).toBeGreaterThanOrEqual(3)
  }
  await go(page, 'leaderboard.html?tab=users')
  await page.locator('.lb-user-link').first().click()
  await expect(page.locator('.review-item-card .rev-body').first()).toBeVisible()
})

test('课程页首屏可识别，笔记写入失败保留输入', async ({ page }) => {
  await go(page, 'courses/01-智能科学与技术学院/编译程序高级教程.html')
  const heading = page.locator('.course-heading')
  await expect(heading).toContainText('编译程序高级教程')
  expect((await heading.boundingBox())!.y).toBeLessThan(500)
  await page.getByRole('button', { name: /本机笔记/ }).first().click()
  const note = page.locator('.composer-input').first()
  await note.fill('保存失败仍应保留这份测试笔记')
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('quota') } })
  await page.locator('.send-btn').first().click()
  await expect(page.locator('.composer-err').first()).toContainText('保存失败')
  await expect(note).toHaveValue(/测试笔记/)
})

test('首评直达正确课程并兼容旧稿', async ({ page }) => {
  await go(page, 'courses/')
  await page.locator('.filter-toggle-btn').click()
  await page.getByLabel('评价收录情况').selectOption('empty')
  const card = page.locator('.course-card').first()
  const title = await card.locator('.card-title').innerText()
  await card.locator('.first-review').click()
  await expect(page.locator('.selected-meta')).toContainText(title)
  await go(page, 'review.html?course=编译程序高级教程')
  const college = await page.locator('.selected-meta span').first().innerText()
  await page.evaluate(c => localStorage.setItem('hias-course-review-draft-v5', JSON.stringify({
    courseTitle: '编译程序高级教程', college: c, takeawaysAndTips: '应当保留的旧版文字',
    scores: { overall: 4, grading: 4, workload: 4, gain: 4 }, nickname: '旧昵称',
    gradeBand: '95+', includeInLeaderboard: true,
  })), college)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('#takeaways')).toHaveValue('应当保留的旧版文字')
  await expect(page.locator('.star-btn[aria-pressed="true"]')).toHaveCount(0)
  await expect(page.locator('#nickname')).toHaveCount(0)
  await page.getByRole('button', { name: /清空草稿/ }).click()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('#takeaways')).toHaveValue('')
})

test('作息不能重叠，自定义值可保留并反映到日历', async ({ page }) => {
  await go(page, 'courses/')
  await page.locator('.search-input').fill('编译程序高级教程')
  await page.locator('.plan-mini-btn').first().click()
  await page.locator('.planner-fab').click()
  await page.locator('.export-trigger').click()
  await page.locator('.calendar-base summary').click()
  const start = page.getByLabel('第3节开始时间', { exact: true })
  const ics = page.locator('.export-item').filter({ hasText: /ics/i })
  await start.fill('08:00')
  await expect(ics).toBeDisabled()
  await start.fill('10:32')
  await expect(ics).toBeEnabled()
  await page.getByRole('button', { name: '本机记住本学期设置' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.planner-fab').click()
  await page.locator('.export-trigger').click()
  await page.locator('.calendar-base summary').click()
  await expect(start).toHaveValue('10:32')
  const download = page.waitForEvent('download')
  await ics.click()
  expect(await readFile(await (await download).path(), 'utf8')).toMatch(/DTSTART:\d{8}T023200Z/)
})

test('本机数据只删除确认的类别，保留其他站点数据', async ({ page }) => {
  await go(page, 'rules.html')
  await page.evaluate(() => {
    localStorage.setItem('hias-course-review-draft-v5', '{}')
    localStorage.setItem('hias-course-review-draft-v7:2026 秋:c-123', '{}')
    localStorage.setItem('hias-review-comments-v1', '{}')
    localStorage.setItem('another-project', 'keep')
  })
  await page.reload({ waitUntil: 'networkidle' })
  const clear = page.getByRole('button', { name: '清除投稿草稿和上次选择' })
  await clear.click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await clear.click()
  await page.getByRole('button', { name: '确认删除' }).click()
  const keys = await page.evaluate(() => Object.keys(localStorage))
  expect(keys.some(k => k.startsWith('hias-course-review-draft-'))).toBe(false)
  expect(keys).toEqual(expect.arrayContaining(['another-project', 'hias-review-comments-v1']))
})

test('核心页面明暗主题无障碍自动检查', async ({ page }) => {
  test.setTimeout(120000)
  const routes = ['', 'courses/', 'courses/01-智能科学与技术学院/编译程序高级教程.html', 'life/杭高院大学生医保使用指南.html',
    'review.html', 'life-submit.html', 'leaderboard.html', 'life/', 'rules.html']
  for (const route of routes) {
    await go(page, route)
    await page.addScriptTag({ path: resolve('node_modules/axe-core/axe.min.js') })
    for (const dark of [false, true]) {
      await page.evaluate(value => document.documentElement.classList.toggle('dark', value), dark)
      await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {}))))
      const issues = await page.evaluate(async () => {
        const axe = (window as unknown as { axe: { run: (options: unknown) => Promise<AxeResults> } }).axe
        const results = await axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
        return results.violations.map(v => [v.id, v.nodes[0].target, v.nodes[0].failureSummary])
      })
      expect.soft(issues, route + (dark ? ' dark' : ' light')).toEqual([])
    }
  }
})
