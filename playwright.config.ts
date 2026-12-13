import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  retries: 0,
  use: {
    baseURL: 'https://site.test/HIAS-101/',
    channel: process.env.CI ? undefined : 'chrome',
    locale: 'zh-CN',
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
})
