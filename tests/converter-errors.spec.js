import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import i18n from '../src/i18n'
import { useConverterStore, MAX_FILE_MB } from '../src/stores/converter'
import ConverterView from '../src/views/ConverterView.vue'

/** Audiodatei mit wählbarer Größe (ohne echten Inhalt in dieser Größe). */
function audio(name, size = 1000) {
  const f = new File(['x'], name, { type: 'audio/wav' })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

/** Fake-Backend: Dateien, deren Name in `fail` steht, scheitern mit dem angegebenen Code. */
function mockBackend(fail = {}) {
  const calls = []
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    if (url.endsWith('/api/convert')) {
      const file = opts.body.get('file')
      calls.push({ name: file.name, format: opts.body.get('format') })
      const code = fail[file.name]
      if (code === 'network') throw new TypeError('Failed to fetch')
      if (code) return { ok: false, status: 422, json: async () => ({ ok: false, error: code }) }
      return {
        ok: true,
        json: async () => ({ ok: true, url: `/files/${file.name}`, filename: `${file.name}-abcdef`, deleteToken: 't' })
      }
    }
    if (url.includes('/files/')) return { ok: true, blob: async () => new Blob(['mp3'], { type: 'audio/mpeg' }) }
    return { ok: true, json: async () => ({ ok: true }) } // DELETE
  })
  return calls
}

describe('Konvertierung mit Fehlern (B1, B2, B7)', () => {
  let store
  beforeEach(() => {
    i18n.global.locale.value = 'de'
    setActivePinia(createPinia())
    store = useConverterStore()
    window.Notification = undefined
  })
  afterEach(() => vi.useRealTimers())

  it('überspringt eine unlesbare Datei, markiert sie und wandelt die übrigen um', async () => {
    const calls = mockBackend({ 'b.wav': 'decode_failed' })
    const [a, b, c] = [audio('a.wav'), audio('b.wav'), audio('c.wav')]
    store.addFiles([a, b, c])

    await store.startConversion()

    expect(calls.map((x) => x.name)).toEqual(['a.wav', 'b.wav', 'c.wav'])
    expect(store.convertedFiles.map((f) => f.name)).toEqual(['a.mp3', 'c.mp3'])
    expect(store.fileError(b)).toBe('decode_failed')
    expect(store.fileError(a)).toBeUndefined()
    expect(store.statusMessage).toBe('2 von 3 Datei(en) konvertiert, 1 fehlgeschlagen')
    expect(store.statusType).toBe('error')
    expect(store.showRetry).toBe(true)
  })

  it('„Erneut versuchen“ wandelt nur die fehlgeschlagenen Dateien um und behält fertige Ergebnisse', async () => {
    mockBackend({ 'b.wav': 'decode_failed' })
    const b = audio('b.wav')
    store.addFiles([audio('a.wav'), b])
    await store.startConversion()

    const calls = mockBackend()
    store.retryConversion()
    await vi.waitFor(() => expect(store.isConverting).toBe(false))

    expect(calls.map((x) => x.name)).toEqual(['b.wav'])
    expect(store.convertedFiles.map((f) => f.name)).toEqual(['a.mp3', 'b.mp3'])
    expect(store.fileError(b)).toBeUndefined()
  })

  it('blendet „Erneut versuchen“ aus, wenn die fehlerhafte Datei entfernt wird', async () => {
    mockBackend({ 'b.wav': 'decode_failed' })
    store.addFiles([audio('a.wav'), audio('b.wav')])
    await store.startConversion()
    expect(store.showRetry).toBe(true)
    store.removeFile(1)
    expect(store.showRetry).toBe(false)
  })

  it('zeigt bei einer einzelnen Datei eine verständliche Meldung statt des Server-Protokolls', async () => {
    mockBackend({ 'x.wav': 'decode_failed' })
    store.addFiles([audio('x.wav')])
    await store.startConversion()
    expect(store.statusMessage).toBe('„x.wav“ konnte nicht gelesen werden. Ist es eine intakte Audiodatei?')
  })

  it('unbekannter Server-Text wird nicht angezeigt', async () => {
    mockBackend({ 'x.wav': 'ffmpeg version 6.1 configuration: --prefix=/usr' })
    store.addFiles([audio('x.wav')])
    await store.startConversion()
    expect(store.statusMessage).not.toMatch(/ffmpeg|prefix/)
    expect(store.fileError(store.files[0])).toBe('generic')
  })

  it('Englisch: ohne deutsche Satzteile, Netzwerkfehler erkannt', async () => {
    i18n.global.locale.value = 'en'
    mockBackend({ 'x.wav': 'network' })
    store.addFiles([audio('x.wav')])
    await store.startConversion()
    expect(store.statusMessage).toBe('No connection to the server. Please check your internet connection and try again.')
  })

  it('Fehlermeldungen bleiben stehen, Infos verschwinden nach 5 s', () => {
    vi.useFakeTimers()
    store.addFiles([audio('a.wav')])
    vi.advanceTimersByTime(5100)
    expect(store.statusMessage).toBe('')
    store.addFiles([audio('a.wav', (MAX_FILE_MB + 1) * 1024 * 1024)])
    vi.advanceTimersByTime(60000)
    expect(store.statusMessage).toContain('größer als 100 MB')
  })
})

describe('Größengrenze und Ausgabeformat (B3, B9)', () => {
  let store
  beforeEach(() => {
    i18n.global.locale.value = 'de'
    setActivePinia(createPinia())
    store = useConverterStore()
  })

  it('weist Dateien über 100 MB beim Hinzufügen ab und nennt sie', () => {
    const big = audio('gross.wav', MAX_FILE_MB * 1024 * 1024 + 1)
    const ok = audio('klein.wav', MAX_FILE_MB * 1024 * 1024)
    store.addFiles([big, ok])
    expect(store.files).toEqual([ok])
    expect(store.statusMessage).toBe('„gross.wav“ ist größer als 100 MB und wurde nicht hinzugefügt.')
    store.addFiles([big, audio('g2.wav', 200 * 1024 * 1024)])
    expect(store.statusMessage).toBe('2 Dateien sind größer als 100 MB und wurden nicht hinzugefügt.')
  })

  it('AAC wird als .m4a angefordert und benannt', async () => {
    window.Notification = undefined
    const calls = mockBackend()
    store.settings.codec = 'aac'
    store.addFiles([audio('Interview.wav')])
    await store.startConversion()
    expect(calls[0].format).toBe('m4a')
    expect(store.convertedFiles[0].name).toBe('Interview.m4a')
  })
})

describe('Tastenkürzel (B4) und Rückfrage (B6)', () => {
  let wrapper, store
  beforeEach(() => {
    i18n.global.locale.value = 'de'
    const pinia = createPinia()
    setActivePinia(pinia)
    store = useConverterStore()
    wrapper = mount(ConverterView, { global: { plugins: [pinia, i18n] }, attachTo: document.body })
  })
  afterEach(() => wrapper.unmount())

  it('Enter auf einem Knopf startet keine Konvertierung', async () => {
    const spy = vi.spyOn(store, 'startConversion')
    store.addFiles([audio('a.wav')])
    await wrapper.vm.$nextTick()
    const btn = wrapper.find('.remove-file-btn').element
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('Esc im Bitrate-Feld leert die Playliste nicht, Esc auf der Seite schon', async () => {
    store.addFiles([audio('a.wav')])
    await wrapper.vm.$nextTick()
    wrapper.find('#bitrateSelect').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(store.files).toHaveLength(1)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(store.files).toHaveLength(0)
  })

  it('fragt vor einem neuen Lauf, wenn Ergebnisse nicht gespeichert sind', async () => {
    const spy = vi.spyOn(store, 'startConversion').mockResolvedValue()
    store.addFiles([audio('a.wav')])
    store.convertedFiles.push({ name: 'a.mp3', blob: new Blob(['x']), size: 1 })
    window.confirm = vi.fn(() => false)
    await wrapper.vm.$nextTick()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(window.confirm).toHaveBeenCalledWith('1 konvertierte Datei(en) sind noch nicht gespeichert. Trotzdem neu konvertieren?')
    expect(spy).not.toHaveBeenCalled()
  })
})
