<template>
  <section class="other-tools-section">
    <div class="other-tools-container">
      <div class="section-header">
        <span class="section-eyebrow">{{ $t('tools.eyebrow') }}</span>
        <h2 class="section-title">{{ $t('tools.title') }}</h2>
        <p class="section-subtitle">{{ $t('tools.subtitle') }}</p>
      </div>

      <div class="tools-grid">
        <a
          v-for="tool in tools"
          :key="tool.key"
          :href="tool.url"
          target="_blank"
          rel="noopener noreferrer"
          class="tool-card glass-card"
        >
          <div class="tool-body">
            <h3>{{ $t(`tools.${tool.key}.title`) }}</h3>
            <p>{{ $t(`tools.${tool.key}.desc`) }}</p>
          </div>
          <svg class="tool-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </a>
      </div>
    </div>
  </section>
</template>

<script setup>
// Audio-Werkzeuge, die an eine fertige MP3 anschließen: Lautheit angleichen, zuschneiden, Wiedergabeliste
const tools = [
  { key: 'normalizer', url: 'https://kodinitools.com/audionormalisierer/' },
  { key: 'cutter', url: 'https://kodinitools.com/audio-cutter/' },
  { key: 'playlist', url: 'https://kodinitools.com/playlist_generator/' }
]
</script>
