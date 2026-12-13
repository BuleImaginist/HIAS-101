import { ref } from 'vue'

export function useStudioDraft() {
  const storageWarning = ref('')
  const copyStatus = ref('')
  const manualCopy = ref('')
  const drafts = new Map<string, string>()
  function read(key: string) {
    try {
      const raw = drafts.get(key) ?? localStorage.getItem(key)
      return raw ? JSON.parse(raw) : null
    } catch {
      storageWarning.value = '草稿读取失败，请复制文本备份。'
      return null
    }
  }
  function write(key: string, value: unknown) {
    const raw = JSON.stringify(value)
    drafts.set(key, raw)
    try {
      localStorage.setItem(key, raw)
    } catch {
      storageWarning.value = '浏览器未保存草稿，刷新或离开页面前请复制备份。'
    }
  }
  async function copyText(text: string, label: string) {
    manualCopy.value = ''
    copyStatus.value = ''
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      manualCopy.value = text
      return false
    }
    copyStatus.value = label
    return true
  }
  return { storageWarning, read, write, copyStatus, manualCopy, copyText }
}
