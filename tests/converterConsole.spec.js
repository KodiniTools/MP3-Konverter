/**
 * Konsolen-Look des Interaktiven Equalizers auf /app/.
 *
 * converter-console.css ist die einzige Stelle, an der Verläufe und eigene Schatten erlaubt
 * sind (main.scss bleibt flach, siehe designTokens.spec.js). Diese Tests halten die Ausnahme
 * eng: jede Regel ist auf .converter-page.eq-look begrenzt, Kontrast-Themes bleiben flach,
 * und die neuen Bedienelemente liefern dieselben Werte wie die bisherigen Selects.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '../src/i18n'
import ConversionOptions from '../src/components/converter/ConversionOptions.vue'
import ConverterView from '../src/views/ConverterView.vue'
import { parseBlock } from './design-system/tokenTestUtils'

const SRC = join(__dirname, '..', 'src')
const css = readFileSync(join(SRC, 'assets/styles/converter-console.css'), 'utf8')
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Teilt eine Selektorliste nur an Kommas der obersten Ebene (nicht in :is(…)). */
function splitTopLevel(list) {
  const parts = []
  let depth = 0
  let current = ''
  for (const char of list) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  return [...parts, current].map((part) => part.trim()).filter(Boolean)
}

/** Alle Selektoren außerhalb von @media-Köpfen, einzeln. */
function selectors() {
  return [...cssNoComments.matchAll(/([^{}]+)\{/g)]
    .map((m) => m[1].trim())
    .filter((sel) => !sel.startsWith('@'))
    .flatMap(splitTopLevel)
}

describe('converter-console.css', () => {
  it('begrenzt jede Regel auf .converter-page.eq-look', () => {
    const unscoped = selectors().filter((sel) => !sel.includes('.converter-page.eq-look'))
    expect(unscoped).toEqual([])
  })

  it('setzt keine eigene Schrift', () => {
    expect(cssNoComments).not.toMatch(/font-family/)
  })

  it('wird nach main.scss geladen', () => {
    const main = readFileSync(join(SRC, 'main.js'), 'utf8')
    const scss = main.indexOf("import './assets/styles/main.scss'")
    const consoleCss = main.indexOf("import './assets/styles/converter-console.css'")
    expect(scss).toBeGreaterThan(-1)
    expect(consoleCss).toBeGreaterThan(scss)
  })

  it('Kontrast-Themes: alle Flächen-Variablen ohne Verlauf', () => {
    const base = parseBlock(css, '.converter-page.eq-look', 'converter-console.css')
    const contrast = parseBlock(
      css,
      ":root[data-theme='contrast-dark'] .converter-page.eq-look,\n:root[data-theme='contrast-light'] .converter-page.eq-look",
      'converter-console.css'
    )
    const withGradient = Object.keys(base).filter((name) => /gradient\(/.test(base[name]))
    expect(withGradient.length).toBeGreaterThan(3)
    for (const name of withGradient) {
      expect(contrast[name], name).toBeDefined()
      expect(contrast[name], name).not.toMatch(/gradient\(/)
    }
  })
})

describe('ConversionOptions im Konsolen-Look', () => {
  function mountOptions(props = {}) {
    return mount(ConversionOptions, {
      props: { codec: 'libmp3lame', bitrate: '192k', outputFormat: { format: 'MP3' }, ...props },
      global: { plugins: [i18n] }
    })
  }

  it('Fader steht auf der aktuellen Bitrate und meldet die Stufe als bisherigen Wert', async () => {
    const wrapper = mountOptions()
    const fader = wrapper.find('#bitrateSelect')
    expect(fader.attributes('type')).toBe('range')
    expect(fader.element.value).toBe('1')
    expect(fader.attributes('aria-valuetext')).toBe('192 kbps')
    await fader.setValue('3')
    expect(wrapper.emitted('update:bitrate')).toEqual([['320k']])
  })

  it('Codec-Umschalter melden dieselben Werte wie das frühere Select', async () => {
    const wrapper = mountOptions()
    const radios = wrapper.findAll('input[type="radio"][name="codec"]')
    expect(radios.map((r) => r.element.value)).toEqual(['libmp3lame', 'aac'])
    expect(radios[0].element.checked).toBe(true)
    await radios[1].setValue(true)
    expect(wrapper.emitted('update:codec')).toEqual([['aac']])
  })

  it('unbekannte Bitrate: Fader in sicherer Mittelstellung, ohne selbst etwas zu melden', () => {
    const wrapper = mountOptions({ bitrate: '999k' })
    expect(wrapper.find('#bitrateSelect').element.value).toBe('1')
    expect(wrapper.emitted('update:bitrate')).toBeUndefined()
  })
})

describe('ConverterView-Titel', () => {
  it('teilt den Titel in Gold- und Blauteil, in beiden Sprachen', async () => {
    setActivePinia(createPinia())
    for (const [locale, lead, accent] of [
      ['de', 'MP3', 'Konverter'],
      ['en', 'MP3', 'Converter']
    ]) {
      i18n.global.locale.value = locale
      const wrapper = mount(ConverterView, { global: { plugins: [i18n] } })
      expect(wrapper.find('.eq-title-lead').text()).toBe(lead)
      expect(wrapper.find('.eq-title-accent').text()).toBe(accent)
      expect(wrapper.find('.eq-empty').exists()).toBe(true)
      expect(wrapper.find('.converter-intro p').exists()).toBe(false)
      wrapper.unmount()
    }
    i18n.global.locale.value = 'de'
  })
})
