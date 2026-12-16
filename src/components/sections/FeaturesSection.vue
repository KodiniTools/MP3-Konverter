<template>
  <section id="features" class="features">
    <div class="features-container">
      <div class="section-header">
        <span class="section-eyebrow">{{ $t('features.eyebrow') }}</span>
        <h2 class="section-title">{{ $t('features.title') }}</h2>
        <p class="section-subtitle">{{ $t('features.subtitle') }}</p>
      </div>

      <div class="features-grid">
        <div
          v-for="key in features"
          :key="key"
          class="feature-card glass-card"
        >
          <h3>{{ $t(`features.${key}.title`) }}</h3>
          <p>{{ $t(`features.${key}.desc`) }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
// Faktenkarten (Werte wie in den FAQ): Ausgabeformate, Bitraten, Metadaten, Stapelverarbeitung, Server und Löschfristen
const features = ['output', 'bitrates', 'metadata', 'batch', 'server']
</script>
