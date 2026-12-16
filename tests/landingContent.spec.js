import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import i18n from '../src/i18n'
import de from '../src/locales/de.json'
import en from '../src/locales/en.json'
import FeaturesSection from '../src/components/sections/FeaturesSection.vue'
import FAQSection from '../src/components/sections/FAQSection.vue'
import OtherToolsSection from '../src/components/sections/OtherToolsSection.vue'

const SRC = join(__dirname, '..', 'src')
const read = (path) => readFileSync(join(SRC, path), 'utf8')

/** Alle Zeichenketten eines Sprachpakets, flach. */
function strings(node) {
  return typeof node === 'string' ? [node] : Object.values(node).flatMap(strings)
}

const EMOJI = /\p{Extended_Pictographic}/u

describe('Landingpage-Texte', () => {
  it('Deutsch durchgehend in Du-Form (kein Sie/Ihr/Ihnen)', () => {
    const formal = strings(de).filter((text) => /\b(Sie|Ihre?[nmrs]?|Ihnen)\b/.test(text))
    expect(formal).toEqual([])
  })

  it('keine Emojis in Sprachpaketen und Quellcode der Oberfläche', () => {
    for (const text of [...strings(de), ...strings(en)]) expect(text).not.toMatch(EMOJI)
    const files = ['main.js', 'stores/converter.js', 'views/LandingView.vue', 'components/layout/HeroSection.vue']
      .concat(readdirSync(join(SRC, 'components/sections')).map((name) => `components/sections/${name}`))
    for (const file of files) expect(read(file), file).not.toMatch(EMOJI)
  })

  it('Faktenkarten, Ablauf und Hero-Badges kommen ohne Icons aus', () => {
    for (const file of ['FeaturesSection.vue', 'HowItWorksSection.vue']) {
      expect(read(`components/sections/${file}`)).not.toContain('<svg')
    }
    // Im Hero bleibt nur der Pfeil im Button
    expect(read('components/layout/HeroSection.vue').match(/<svg/g)).toHaveLength(1)
    const wrapper = mount(FeaturesSection, { global: { plugins: [i18n] } })
    expect(wrapper.findAll('.feature-card')).toHaveLength(5)
    expect(wrapper.text()).toContain('320 kbps')
    expect(wrapper.text()).toContain('60 Minuten')
  })

  it('FAQ: Ablauf und Löschfristen in einer Frage, keine fehlenden Schlüssel', () => {
    const wrapper = mount(FAQSection, { global: { plugins: [i18n] } })
    const questions = wrapper.findAll('.faq-question').map((item) => item.text())
    expect(questions).toHaveLength(7)
    expect(questions[0]).toBe(de.faq.q1.question)
    expect(questions.filter((q) => /gelöscht|gespeichert\?/.test(q))).toHaveLength(1)
    for (const locale of [de, en]) {
      for (let i = 1; i <= 7; i++) expect(locale.faq[`q${i}`].answer).toBeTruthy()
      expect(locale.faq.q8).toBeUndefined()
    }
  })

  it('Reihenfolge: FAQ direkt nach dem Ablauf, passende Audio-Tools ganz am Ende', () => {
    const view = read('views/LandingView.vue')
    expect(view).toMatch(/<HowItWorksSection \/>\s*<FAQSection \/>[\s\S]*<OtherToolsSection \/>\s*<\/main>/)
    const wrapper = mount(OtherToolsSection, { global: { plugins: [i18n] } })
    expect(wrapper.findAll('a.tool-card').map((a) => a.attributes('href'))).toEqual([
      'https://kodinitools.com/audionormalisierer/',
      'https://kodinitools.com/audio-cutter/',
      'https://kodinitools.com/playlist_generator/'
    ])
    expect(wrapper.text()).not.toContain('Bild')
  })
})
