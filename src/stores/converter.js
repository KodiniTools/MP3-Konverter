import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import i18n from '../i18n'

// Übersetzt eine Statusmeldung in der aktuell gewählten Sprache (DE/EN)
function t(key, params) {
  return i18n.global.t(key, params)
}

/** Höchstgröße pro Datei, die die App annimmt (Texte nennen denselben Wert). */
export const MAX_FILE_MB = 100
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024

/** Erkennung von Audiodateien (Typ oder Endung) – gleiche Regel für Auswahl, Drop und Einfügen. */
export function isAudioFile(file) {
  return (file.type || '').startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|wma)$/i.test(file.name || '')
}

/** Fehlercodes des Servers, für die es einen eigenen Text gibt (converter.errors.*). */
const KNOWN_ERRORS = new Set(['decode_failed', 'ffmpeg_timeout', 'file_too_large', 'network'])

/** Fehler mit Code (Server-Code oder 'network'/'generic'), Text entsteht erst in der Oberfläche. */
function conversionFailure(code) {
  const err = new Error(code)
  err.code = KNOWN_ERRORS.has(code) ? code : 'generic'
  return err
}

/** Nutzerfreundliche Meldung zu einem Fehlercode. */
export function errorMessage(code, name) {
  if (code === 'file_too_large') return t('converter.status.tooLarge', { name, max: MAX_FILE_MB })
  return t(`converter.errors.${KNOWN_ERRORS.has(code) ? code : 'generic'}`, { name })
}

export const useConverterStore = defineStore('converter', () => {
  // State
  const files = ref([])
  const settings = ref({
    codec: 'libmp3lame',
    bitrate: '192k',
    format: 'mp3'
  })

  const isConverting = ref(false)
  const isProcessingFile = ref(false) // Für Shimmer-Animation während einzelner Datei
  const progress = ref(0)
  const showProgress = ref(false)
  const statusMessage = ref(t('converter.status.ready'))
  const statusType = ref('info')
  const showRetry = ref(false)
  const filesCompleted = ref(0)
  // True, sobald der Nutzer auf Abbrechen geklickt hat (bis der Lauf endet)
  const isCancelling = ref(false)

  // Fehlgeschlagene Dateien des letzten Laufs: File -> Fehlercode.
  // Schlüssel ist das File-Objekt, damit Entfernen/Umsortieren die Zuordnung nicht verschiebt.
  const fileErrors = ref(new Map())

  // Konvertierte Ergebnisse, die der Nutzer per Speichern-Dialog sichern kann.
  // Aufbau je Eintrag: { name, blob, size, serverFile, deleteToken }
  // serverFile/deleteToken stammen aus der Backend-Antwort und erlauben es,
  // die Datei nach dem Speichern serverseitig wieder zu löschen.
  const convertedFiles = ref([])

  // ===== Playlist / Player State =====
  // Index der aktuell im Sticky-Player geladenen Datei (null = keine)
  const currentTrackIndex = ref(null)
  // Ob die aktuelle Datei gerade abgespielt wird
  const isPlaying = ref(false)

  // Aktuell geladener Track (File-Objekt oder null)
  const currentTrack = computed(() => {
    if (currentTrackIndex.value === null) return null
    return files.value[currentTrackIndex.value] || null
  })

  // Audio Context für Erfolgston
  let audioContext = null

  // Steuert den Abbruch des laufenden Konvertierungslaufs
  let abortController = null

  // Timer, um kurzlebige Statusmeldungen (z. B. "abgebrochen") auszublenden
  let statusClearTimer = null

  // Erfolgston abspielen
  function playSuccessSound() {
    try {
      if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)()
      }

      const oscillator = audioContext.createOscillator()
      const gainNode = audioContext.createGain()

      oscillator.connect(gainNode)
      gainNode.connect(audioContext.destination)

      oscillator.frequency.setValueAtTime(800, audioContext.currentTime)
      oscillator.frequency.setValueAtTime(1000, audioContext.currentTime + 0.1)
      oscillator.frequency.setValueAtTime(1200, audioContext.currentTime + 0.2)

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.4)

      oscillator.start(audioContext.currentTime)
      oscillator.stop(audioContext.currentTime + 0.4)
    } catch (e) {
      console.log('Audio nicht verfügbar:', e)
    }
  }

  // Browser-Benachrichtigung anzeigen
  async function showNotification(title, body) {
    try {
      if ('Notification' in window) {
        if (Notification.permission === 'granted') {
          new Notification(title, { body, icon: '🎵' })
        } else if (Notification.permission !== 'denied') {
          const permission = await Notification.requestPermission()
          if (permission === 'granted') {
            new Notification(title, { body, icon: '🎵' })
          }
        }
      }
    } catch (e) {
      console.log('Benachrichtigungen nicht verfügbar:', e)
    }
  }

  // Backend API Base URL - KORRIGIERT für /mp3konverter/api/
  const API_BASE = '/mp3konverter/api'

  // Computed
  const outputFormat = computed(() => {
    const formatMap = {
      'libmp3lame': { format: 'MP3', codec: 'LAME MP3', ext: 'mp3' },
      // AAC im MP4-Container (.m4a): trägt Titel/Künstler, anders als rohes .aac
      'aac': { format: 'AAC', codec: 'AAC', ext: 'm4a' }
    }
    return formatMap[settings.value.codec] || formatMap['libmp3lame']
  })

  // Actions
  function addFiles(newFiles) {
    const audioFiles = newFiles.filter(isAudioFile)

    if (audioFiles.length === 0) {
      updateStatus(t('converter.status.invalidFiles'), 'warning')
      return
    }

    // Zu große Dateien gar nicht erst aufnehmen (der Upload würde am Ende scheitern)
    const tooLarge = audioFiles.filter((file) => file.size > MAX_FILE_BYTES)
    const accepted = audioFiles.filter((file) => file.size <= MAX_FILE_BYTES)

    files.value = [...files.value, ...accepted]

    if (tooLarge.length === 1) {
      updateStatus(t('converter.status.tooLarge', { name: tooLarge[0].name, max: MAX_FILE_MB }), 'warning')
    } else if (tooLarge.length > 1) {
      updateStatus(t('converter.status.tooLargeMany', { count: tooLarge.length, max: MAX_FILE_MB }), 'warning')
    } else {
      updateStatus(t('converter.status.filesCount', { count: files.value.length }), 'info')
    }
  }

  /** Fehlercode einer Datei aus dem letzten Lauf (oder undefined). */
  function fileError(file) {
    return fileErrors.value.get(file)
  }

  function removeFile(index) {
    const [removed] = files.value.splice(index, 1)
    if (removed) fileErrors.value.delete(removed)
    // Keine fehlgeschlagene Datei mehr in der Liste -> „Erneut versuchen“ hat nichts zu tun
    if (fileErrors.value.size === 0) showRetry.value = false

    // Player-Zustand an die veränderte Liste anpassen
    if (currentTrackIndex.value !== null) {
      if (index === currentTrackIndex.value) {
        // Der aktuell geladene Track wurde entfernt -> Player stoppen
        stopPlayback()
      } else if (index < currentTrackIndex.value) {
        // Ein Track vor dem aktuellen wurde entfernt -> Index nachziehen
        currentTrackIndex.value -= 1
      }
    }

    if (files.value.length === 0) {
      updateStatus(t('converter.status.noFiles'), 'info')
    } else {
      updateStatus(t('converter.status.filesCount', { count: files.value.length }), 'info')
    }
  }

  // ===== Playlist / Player Actions =====

  // Einen bestimmten Track laden und abspielen
  function playTrack(index) {
    if (index < 0 || index >= files.value.length) return
    currentTrackIndex.value = index
    isPlaying.value = true
  }

  // Play/Pause für den aktuell geladenen Track umschalten
  function togglePlay() {
    if (currentTrackIndex.value === null) {
      // Nichts geladen -> ersten Track starten
      if (files.value.length > 0) playTrack(0)
      return
    }
    isPlaying.value = !isPlaying.value
  }

  // Nächsten Track in der Playlist abspielen (mit Umbruch)
  function playNext() {
    if (files.value.length === 0) return
    const current = currentTrackIndex.value === null ? -1 : currentTrackIndex.value
    const next = (current + 1) % files.value.length
    playTrack(next)
  }

  // Vorherigen Track in der Playlist abspielen (mit Umbruch)
  function playPrevious() {
    if (files.value.length === 0) return
    const current = currentTrackIndex.value === null ? 0 : currentTrackIndex.value
    const prev = (current - 1 + files.value.length) % files.value.length
    playTrack(prev)
  }

  // Wiedergabe komplett beenden und Player ausblenden
  function stopPlayback() {
    currentTrackIndex.value = null
    isPlaying.value = false
  }

  // Vom <audio>-Element gemeldeten Play/Pause-Status übernehmen
  function setPlaying(value) {
    isPlaying.value = value
  }

  /**
   * Konvertiert die Playliste. Mit `onlyFailed` nur die Dateien, die im letzten Lauf
   * fehlgeschlagen sind; fertige Ergebnisse bleiben dann erhalten.
   * Eine fehlerhafte Datei stoppt den Lauf nicht: Sie wird markiert, die nächste folgt.
   */
  async function startConversion({ onlyFailed = false } = {}) {
    if (files.value.length === 0) {
      updateStatus(t('converter.status.noFilesToConvert'), 'warning')
      return
    }
    if (isConverting.value) return

    const queue = onlyFailed
      ? files.value.filter((file) => fileErrors.value.has(file))
      : [...files.value]
    if (queue.length === 0) return

    isConverting.value = true
    isCancelling.value = false
    showRetry.value = false
    filesCompleted.value = 0
    showProgress.value = true
    progress.value = 0
    if (onlyFailed) {
      for (const file of queue) fileErrors.value.delete(file)
    } else {
      fileErrors.value = new Map()
      // Ergebnisse eines vorherigen Laufs verwerfen (inkl. Server-Cleanup).
      // Bewusst ohne await: Die Liste ist sofort leer, das Löschen läuft
      // im Hintergrund und darf den Start der Konvertierung nicht verzögern.
      discardAllConvertedFiles()
    }
    // Frischen Abbruch-Controller für diesen Lauf
    abortController = new AbortController()
    const signal = abortController.signal

    const totalFiles = queue.length
    const failed = []

    try {
      for (let i = 0; i < totalFiles; i++) {
        // Vor jeder Datei prüfen, ob abgebrochen wurde
        if (signal.aborted) break

        const file = queue[i]
        progress.value = Math.round((i / totalFiles) * 100)
        updateStatus(t('converter.status.convertingFileProgress', { fileName: file.name }), 'info')

        // Shimmer-Animation während Backend-Verarbeitung
        isProcessingFile.value = true
        try {
          await convertFile(file, signal)
          filesCompleted.value++
        } catch (error) {
          if (signal.aborted || (error && error.name === 'AbortError')) throw error
          console.error(`❌ Fehler bei ${file.name}:`, error)
          fileErrors.value.set(file, error.code || 'generic')
          failed.push(file)
        } finally {
          isProcessingFile.value = false
        }

        progress.value = Math.round(((i + 1) / totalFiles) * 100)
      }

      if (signal.aborted) {
        // Sauberer Abbruch: hochgeladene Dateien bleiben erhalten
        handleCancelled()
      } else if (failed.length > 0) {
        progress.value = 100
        const message = totalFiles === 1
          ? errorMessage(fileErrors.value.get(failed[0]), failed[0].name)
          : t('converter.status.convertedWithErrors', {
            done: totalFiles - failed.length,
            total: totalFiles,
            failed: failed.length
          })
        updateStatus(message, 'error')
        showRetry.value = true
      } else {
        updateStatus(
          t('converter.status.convertedSaveNow', { count: totalFiles }),
          'success'
        )
        progress.value = 100

        // Erfolgston abspielen
        playSuccessSound()

        // Browser-Benachrichtigung
        showNotification(
          t('converter.status.notifyDoneTitle'),
          t('converter.status.notifyDoneBody', { count: totalFiles })
        )

        // Kein Auto-Download mehr: Der Nutzer speichert die Dateien selbst
        // über den Speichern-Dialog (Umbenennen + Speicherort).
      }

    } catch (error) {
      isProcessingFile.value = false
      // Abbruch (AbortError) ist kein Fehler, sondern gewollt
      if (signal.aborted || (error && error.name === 'AbortError')) {
        handleCancelled()
      } else {
        console.error('❌ Konvertierungsfehler:', error)
        updateStatus(t('converter.status.conversionError', { message: t('converter.status.unknownError') }), 'error')
        showRetry.value = true
      }
    } finally {
      isConverting.value = false
      isCancelling.value = false
      abortController = null
    }
  }

  // Gemeinsame Status-Behandlung nach einem Abbruch.
  // WICHTIG: Die hochgeladene Datei-Liste (files) wird NICHT verändert.
  function handleCancelled() {
    isProcessingFile.value = false
    showProgress.value = false
    progress.value = 0
    const done = filesCompleted.value
    const message = done > 0
      ? t('converter.status.cancelledPartial', { done, total: files.value.length })
      : t('converter.status.cancelled')
    updateStatus(message, 'info')
  }

  // Laufende Konvertierung sauber abbrechen (Nutzer-Aktion).
  function cancelConversion() {
    if (!isConverting.value) return
    isCancelling.value = true
    updateStatus(t('converter.status.cancelling'), 'info')
    if (abortController) abortController.abort()
  }

  /**
   * Lädt eine Datei hoch, lässt sie umwandeln und holt das Ergebnis.
   * Wirft bei Abbruch den AbortError, sonst einen Fehler mit `code`
   * (Server-Code wie 'decode_failed', 'network' oder 'generic').
   */
  async function convertFile(file, signal) {
    try {
      // Speichere originalen Basisnamen für Download-Dateiname
      const originalBaseName = file.name.replace(/\.[^/.]+$/, '')
      const expectedFilename = `${originalBaseName}.${outputFormat.value.ext}`

      // Erstelle FormData für Upload
      const formData = new FormData()
      formData.append('file', file)
      formData.append('format', outputFormat.value.ext)
      formData.append('bitrate', settings.value.bitrate)
      formData.append('samplerate', '44100')
      formData.append('channels', '2')

      // Sende zum Backend
      const response = await fetch(`${API_BASE}/convert`, {
        method: 'POST',
        body: formData,
        signal
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw conversionFailure(errorData.error || (response.status === 413 ? 'file_too_large' : 'generic'))
      }

      const result = await response.json().catch(() => ({}))

      if (!result.ok) {
        throw conversionFailure(result.error || 'generic')
      }

      // Verwende originalen Dateinamen mit neuer Erweiterung als Vorschlag
      // Falls Backend einen anderen Namen zurückgibt, bevorzuge den originalen Namen
      const downloadFilename = expectedFilename

      // Konvertierte Datei vom Backend holen und als Ergebnis ablegen.
      // Gespeichert wird erst später über den Speichern-Dialog des Nutzers.
      const blob = await fetchConvertedBlob(result.url, signal)
      convertedFiles.value.push({
        name: downloadFilename,
        blob,
        size: blob.size,
        serverFile: result.filename || null,
        deleteToken: result.deleteToken || null
      })

    } catch (error) {
      // Sauberen Abbruch unverändert durchreichen (kein Fehler-Status)
      if (error && error.name === 'AbortError') throw error
      if (error && error.code) throw error
      // fetch wirft TypeError, wenn der Server nicht erreichbar ist
      throw conversionFailure(error instanceof TypeError ? 'network' : 'generic')
    }
  }

  // Lädt das konvertierte Blob vom Backend (ohne es zu speichern)
  async function fetchConvertedBlob(url, signal) {
    // URL kommt als "/files/..." vom Backend, muss zu "/mp3konverter/files/..." werden
    const fullUrl = url.startsWith('/mp3konverter/') ? url : `/mp3konverter${url}`

    const response = await fetch(fullUrl, { signal })
    if (!response.ok) throw conversionFailure('generic')

    return await response.blob()
  }

  // Passende MIME-Typen als Fallback, falls das Blob keinen Typ mitbringt
  function mimeForExtension(ext) {
    const map = {
      mp3: 'audio/mpeg',
      aac: 'audio/aac',
      m4a: 'audio/mp4',
      wav: 'audio/wav',
      ogg: 'audio/ogg',
      flac: 'audio/flac'
    }
    return map[ext] || 'application/octet-stream'
  }

  // Ein konvertiertes Ergebnis speichern.
  // Moderne Browser (Chromium): Dialog mit Umbenennen + Speicherort-Auswahl.
  // Andere Browser (Firefox/Safari): klassischer Download als Fallback.
  // Nach erfolgreichem Speichern wird der Eintrag aus der Liste entfernt und
  // die zugehörige Datei auf dem Server gelöscht.
  async function saveConvertedFile(index) {
    const item = convertedFiles.value[index]
    if (!item) return

    const ext = item.name.includes('.') ? item.name.split('.').pop().toLowerCase() : ''
    const mime = item.blob.type || mimeForExtension(ext)

    // Bevorzugt: File System Access API (Speichern-unter-Dialog)
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const options = { suggestedName: item.name }
        if (ext) {
          options.types = [{
            description: 'Audiodatei',
            accept: { [mime]: [`.${ext}`] }
          }]
        }
        const handle = await window.showSaveFilePicker(options)
        const writable = await handle.createWritable()
        await writable.write(item.blob)
        await writable.close()

        updateStatus(t('converter.status.saved', { name: handle.name || item.name }), 'success')
        await discardConvertedFile(item)
        return
      } catch (error) {
        // Nutzer hat den Dialog abgebrochen -> kein Fehler, nichts tun
        if (error && error.name === 'AbortError') return
        // Andere Fehler (z. B. fehlende Nutzer-Geste): auf klassischen Download ausweichen
        console.warn('Speichern-Dialog nicht möglich, nutze Fallback-Download:', error)
      }
    }

    // Fallback: klassischer Download in den Standard-Download-Ordner
    fallbackDownload(item.blob, item.name)
    updateStatus(t('converter.status.downloaded', { name: item.name }), 'success')
    await discardConvertedFile(item)
  }

  function fallbackDownload(blob, filename) {
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 100)
  }

  // Löscht ein konvertiertes Ergebnis auf dem Server ("best effort").
  // Fehler werden nur geloggt: Das Ergebnis liegt bereits als Blob im Browser,
  // ein fehlgeschlagener Cleanup darf den Nutzerfluss nicht stören.
  // keepalive = true wird beim Verlassen der Seite benötigt, damit der
  // Request den Seitenwechsel überlebt.
  async function deleteServerFile(item, { keepalive = false } = {}) {
    if (!item || !item.serverFile || !item.deleteToken) return

    const url = `${API_BASE}/converted/${encodeURIComponent(item.serverFile)}`
      + `?token=${encodeURIComponent(item.deleteToken)}`

    // Verhindert doppelte Löschversuche für denselben Eintrag
    item.serverFile = null
    item.deleteToken = null

    try {
      await fetch(url, { method: 'DELETE', keepalive })
    } catch (error) {
      console.warn('Server-Cleanup fehlgeschlagen:', error)
    }
  }

  // Fortschrittsbalken ausblenden, sobald kein Ergebnis mehr offen ist.
  function hideProgressIfDone() {
    if (isConverting.value) return
    if (convertedFiles.value.length > 0) return
    showProgress.value = false
    progress.value = 0
  }

  // Einen Eintrag aus der Ergebnisliste nehmen und serverseitig löschen.
  // Die hochgeladene Quell-Datei in der Playliste bleibt unberührt.
  async function discardConvertedFile(item) {
    const index = convertedFiles.value.indexOf(item)
    if (index === -1) return
    convertedFiles.value.splice(index, 1)
    hideProgressIfDone()
    await deleteServerFile(item)
  }

  // Alle Ergebnisse verwerfen und serverseitig löschen.
  async function discardAllConvertedFiles(options) {
    const items = convertedFiles.value.splice(0, convertedFiles.value.length)
    hideProgressIfDone()
    await Promise.allSettled(items.map((item) => deleteServerFile(item, options)))
  }

  // Ein einzelnes konvertiertes Ergebnis per UI verwerfen (z. B. falsche Bitrate).
  function removeConvertedFile(index) {
    if (index < 0 || index >= convertedFiles.value.length) return
    discardConvertedFile(convertedFiles.value[index])
  }

  // Ergebnisliste leeren (z. B. für einen neuen Durchlauf)
  function clearConvertedFiles() {
    discardAllConvertedFiles()
  }

  // Beim Verlassen der Seite verbliebene Serverdateien aufräumen.
  function cleanupOnUnload() {
    discardAllConvertedFiles({ keepalive: true })
  }

  function resetAfterConversion() {
    files.value = []
    discardAllConvertedFiles()
    stopPlayback()
    showProgress.value = false
    progress.value = 0
    updateStatus(t('converter.status.readyForNext'), 'info')
  }

  // Nur die fehlgeschlagenen Dateien erneut umwandeln; fertige Ergebnisse bleiben
  function retryConversion() {
    showRetry.value = false
    startConversion({ onlyFailed: true })
  }

  // Vorhören nicht möglich (Format vom Browser nicht unterstützt)
  function reportPreviewError(name) {
    isPlaying.value = false
    updateStatus(t('converter.status.previewUnsupported', { name }), 'warning')
  }

  // Statusmeldung setzen. Info- und Erfolgsmeldungen werden nach 5 Sekunden
  // ausgeblendet; Fehler und Warnungen bleiben stehen, bis eine neue Meldung kommt.
  function updateStatus(message, type = 'info') {
    if (statusClearTimer) {
      clearTimeout(statusClearTimer)
      statusClearTimer = null
    }
    statusMessage.value = message
    statusType.value = type

    if (message && type !== 'error' && type !== 'warning') {
      statusClearTimer = setTimeout(() => {
        // Nur ausblenden, wenn die Meldung nicht zwischenzeitlich ersetzt wurde
        if (statusMessage.value === message) {
          statusMessage.value = ''
        }
        statusClearTimer = null
      }, 5000)
    }
  }

  function getOutputFormat() {
    return outputFormat.value
  }

  return {
    // State
    files,
    settings,
    isConverting,
    isProcessingFile,
    progress,
    showProgress,
    statusMessage,
    statusType,
    showRetry,
    filesCompleted,
    isCancelling,
    convertedFiles,
    fileErrors,
    currentTrackIndex,
    isPlaying,
    currentTrack,

    // Actions
    addFiles,
    fileError,
    reportPreviewError,
    removeFile,
    startConversion,
    cancelConversion,
    retryConversion,
    saveConvertedFile,
    removeConvertedFile,
    clearConvertedFiles,
    cleanupOnUnload,
    getOutputFormat,
    playTrack,
    togglePlay,
    playNext,
    playPrevious,
    stopPlayback,
    setPlaying
  }
})
