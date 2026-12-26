<template>
  <section class="hero hero--landing" aria-labelledby="hero-title">
    <div class="hero-container hero-grid">
      <div class="hero-copy">
        <div class="hero-eyebrow"><span class="hero-status-dot" aria-hidden="true"></span>{{ $t('hero.eyebrow') }}</div>
        <h1 id="hero-title">
          <span class="hero-title-lead">{{ $t('hero.titleLead') }}</span>
          {{ ' ' }}
          <span class="hero-title-accent">{{ $t('hero.titleAccent') }}</span>
        </h1>
        <p class="hero-lead">{{ $t('hero.lead') }}</p>
        <p>{{ $t('hero.subtitle') }}</p>
        <div class="hero-actions">
          <RouterLink class="hero-cta" :to="{ name: 'app' }">
            {{ $t('hero.cta') }}
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
          </RouterLink>
          <a class="hero-secondary" href="#features">{{ $t('hero.learnMore') }}</a>
        </div>

        <div class="trust-badges">
          <span
            v-for="badge in trustBadges"
            :key="badge"
            class="trust-badge"
          >{{ $t(badge) }}</span>
        </div>
      </div>

      <!-- Video der Landingpage im Format 16:9 (ohne Ton, Schleife); das bisherige Bild dient als Vorschaubild und Fallback -->
      <figure class="hero-media">
        <video
          ref="heroVideo"
          :poster="heroImage1536"
          width="1536"
          height="864"
          :autoplay="!reducedMotion"
          :controls="reducedMotion"
          muted
          loop
          playsinline
          preload="metadata"
          :aria-label="$t('hero.videoLabel')"
        >
          <source :src="HERO_VIDEO_URL" type="video/mp4" />
        </video>
      </figure>
    </div>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import heroImage1536 from '../../assets/images/landing-hero-1536.webp'

/** Liegt auf dem Webserver unter /var/www/kodinitools.com/videos/ (nicht im Repo, nicht im Build). */
const HERO_VIDEO_URL = 'https://kodinitools.com/videos/wav-zu-mp3-verwandlung-kurz-ohne-ton.mp4'

// Bei „Bewegung reduzieren“ startet das Video nicht von selbst; Steuerelemente erlauben den Start per Klick
const reducedMotion =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false

const heroVideo = ref(null)

onMounted(() => {
  const video = heroVideo.value
  if (!video) return
  // Vue setzt `muted` nur als Property; Autoplay-Regeln der Browser verlangen es vor play()
  video.muted = true
  if (!reducedMotion) {
    const playing = video.play()
    // Abgelehnt (z. B. Energiesparmodus) oder Video nicht erreichbar: das Vorschaubild bleibt stehen
    if (playing && typeof playing.catch === 'function') playing.catch(() => {})
  }
})

// Fakten-Badges als reiner Text, ohne Icons
const trustBadges = ['hero.trustBadge1', 'hero.trustBadge2', 'hero.trustBadge3', 'hero.trustBadge4']
</script>
