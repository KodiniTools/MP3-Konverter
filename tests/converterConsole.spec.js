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

describe('Heller Modus: helle Konsole mit WCAG-AA-Kontrasten', () => {
  const light = parseBlock(css, ":root[data-theme='light'] .converter-page.eq-look", 'converter-console.css')

  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }
  /** Alle Hex-Farben eines Variablenwerts (bei Verläufen jeder Stopp). */
  const stops = (name) => light[name].match(/#[0-9a-f]{6}\b/gi) ?? []
  /** Schlechtester Kontrast einer Farbe gegen alle Stopps der Flächen. */
  const worst = (fg, ...surfaces) => Math.min(...surfaces.flatMap(stops).map((bg) => contrast(fg, bg)))

  it('alle Flächen sind hell', () => {
    for (const name of ['--eq-console-bg', '--eq-console-btn', '--eq-console-btn-hover', '--eq-screen-bg', '--eq-lcd-bg', '--eq-metal-plate']) {
      expect(stops(name).length, name).toBeGreaterThan(0)
      for (const stop of stops(name)) expect(luminance(stop), `${name} ${stop}`).toBeGreaterThan(0.6)
    }
  })

  it.each([
    ['--eq-console-text', ['--eq-console-bg', '--eq-console-btn', '--eq-console-btn-hover', '--eq-screen-bg', '--eq-lcd-bg']],
    ['--eq-console-muted', ['--eq-console-bg', '--eq-screen-bg', '--eq-lcd-bg']],
    ['--eq-console-gold', ['--eq-console-bg', '--eq-console-btn', '--eq-screen-bg', '--eq-lcd-bg']],
    ['--eq-plate-text', ['--eq-metal-plate']]
  ])('Text %s erreicht 4,5:1 auf seinen Flächen', (text, surfaces) => {
    expect(worst(light[text], ...surfaces)).toBeGreaterThanOrEqual(4.5)
  })

  it('Konvertieren und Player-Play nutzen die Hellgold-Tokens, nicht den Reglerknopf', () => {
    expect(cssNoComments).toMatch(/\.eq-console \.convert-btn\.action-btn \{[^}]*background-image: var\(--btn-gold-bg\);[^}]*color: var\(--btn-gold-text\);[^}]*text-shadow: var\(--btn-gold-contour\);/)
    expect(cssNoComments).toMatch(/\.player-btn--primary \{[^}]*background-image: var\(--btn-gold-bg\);[^}]*color: var\(--btn-gold-text\);/)
    expect(cssNoComments).not.toMatch(/--eq-on-knob/)
  })

  it.each([
    ['--eq-console-btn-border', ['--eq-console-bg', '--eq-lcd-bg', '--eq-screen-bg']],
    ['--eq-rail-dark', ['--eq-metal-plate']],
    ['--eq-rail-blue', ['--eq-metal-plate', '--eq-lcd-bg']],
    ['--eq-knob-border', ['--eq-metal-plate']],
    ['--eq-focus', ['--eq-console-bg', '--eq-metal-plate', '--eq-lcd-bg']]
  ])('Bedienelement %s erreicht 3:1 gegen seine Umgebung', (color, surfaces) => {
    expect(worst(light[color], ...surfaces)).toBeGreaterThanOrEqual(3)
  })

  it('Zustände sind nicht nur über Farbe erkennbar (Haken beim Codec, Unterstrich bei der Bitrate)', () => {
    expect(cssNoComments).toMatch(/\.eq-seg-btn\.is-active::before \{\s*content: '✓';/)
    expect(cssNoComments).toMatch(/\.eq-plate-scale span\.is-active \{[^}]*font-weight: 700;[^}]*text-decoration: underline;/)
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
