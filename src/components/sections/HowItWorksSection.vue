<template>
  <section id="how-it-works" class="how-it-works-section">
    <div class="how-it-works-container">
      <div class="section-header">
        <span class="section-eyebrow">{{ $t('howItWorks.eyebrow') }}</span>
        <h2 class="section-title">{{ $t('howItWorks.title') }}</h2>
        <p class="section-subtitle">{{ $t('howItWorks.subtitle') }}</p>
      </div>

      <ol class="steps-grid">
        <li v-for="(key, index) in steps" :key="key" class="step-card glass-card">
          <span class="step-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          <h3>{{ $t(`howItWorks.${key}.title`) }}</h3>
          <p>{{ $t(`howItWorks.${key}.desc`) }}</p>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup>
// Drei Schritte wie im Konverter: Dateien wählen, Ausgabe einstellen, Ergebnis speichern
const steps = ['select', 'configure', 'download']
</script>
