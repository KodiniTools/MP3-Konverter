<template>
  <section class="options-section" aria-labelledby="options-heading">
    <h2 id="options-heading" class="section-heading">
      {{ $t('converter.options.heading') }}
    </h2>
    
    <form class="conversion-form" @submit.prevent>
      <!-- Codec: zwei Konsolen-Umschalter (native Radios, Pfeiltasten wechseln) -->
      <fieldset class="eq-codec">
        <legend class="option-label">{{ $t('converter.options.codecLabel') }}</legend>
        <label
          v-for="option in CODECS"
          :key="option.value"
          class="eq-seg-btn"
          :class="{ 'is-active': codec === option.value }"
        >
          <input
            type="radio"
            name="codec"
            class="visually-hidden"
            :value="option.value"
            :checked="codec === option.value"
            @change="$emit('update:codec', option.value)"
          >
          {{ option.label }}
        </label>
      </fieldset>

      <!-- Bitrate: Fader auf der Metallplatte, vier Raststufen -->
      <div class="eq-plate">
        <div class="eq-plate-top">
          <label for="bitrateSelect" class="option-label">
            {{ $t('converter.options.bitrateLabel') }}
          </label>
          <span class="eq-plate-value" aria-hidden="true">{{ formatBitrate(bitrate) }}</span>
        </div>
        <div class="eq-fader-wrap">
          <span class="eq-fader-ticks" aria-hidden="true">
            <i v-for="option in BITRATES" :key="option"></i>
          </span>
          <input
            id="bitrateSelect"
            class="eq-fader"
            type="range"
            min="0"
            :max="BITRATES.length - 1"
            step="1"
            :value="bitrateIndex"
            :aria-valuetext="formatBitrate(bitrate)"
            :style="{ '--fill': fillPercent }"
            @input="$emit('update:bitrate', BITRATES[Number($event.target.value)])"
          >
        </div>
        <div class="eq-plate-scale" aria-hidden="true">
          <span
            v-for="option in BITRATES"
            :key="option"
            :class="{ 'is-active': option === bitrate }"
          >{{ formatBitrate(option) }}</span>
        </div>
      </div>
    </form>
    
    <div class="options-footer">
      <span class="format-chip" role="status" aria-live="polite">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
        </svg>
        {{ $t('converter.options.outputChip', { format: outputFormat.format, bitrate: formatBitrate(bitrate) }) }}
      </span>
      <span class="keyboard-hint">
        <span class="keyboard-hint-item"><kbd class="kbd">Enter</kbd>{{ $t('converter.options.keyboardHintConvert') }}</span>
        <span class="keyboard-hint-item"><kbd class="kbd">Esc</kbd>{{ $t('converter.options.keyboardHintClear') }}</span>
      </span>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { formatBitrate } from '../../utils/format'

/** Auswählbare Codecs; die Werte gehen unverändert an den Server (wie zuvor im Select). */
const CODECS = [
  { value: 'libmp3lame', label: 'MP3 (LAME)' },
  { value: 'aac', label: 'AAC' }
]

/** Raststufen des Bitrate-Faders, aufsteigend. */
const BITRATES = ['128k', '192k', '256k', '320k']

const props = defineProps({
  codec: {
    type: String,
    required: true
  },
  bitrate: {
    type: String,
    required: true
  },
  outputFormat: {
    type: Object,
    required: true
  }
})

defineEmits(['update:codec', 'update:bitrate'])

// Unbekannter Wert (sollte nicht vorkommen): Fader auf 192 kbps, gesendet wird weiter der Store-Wert
const bitrateIndex = computed(() => {
  const index = BITRATES.indexOf(props.bitrate)
  return index >= 0 ? index : 1
})
const fillPercent = computed(() => `${(bitrateIndex.value / (BITRATES.length - 1)) * 100}%`)
</script>
