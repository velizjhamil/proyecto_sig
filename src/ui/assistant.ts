import { GEMINI_API_KEY, askAssistant, type AssistantAction, type AssistantContext, type ChatTurn } from '../assistant/gemini'
import { ICONS } from './icons'

interface AssistantHooks {
  getContext: () => AssistantContext
  runAction: (action: AssistantAction) => void
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
interface SpeechRecognitionResultLike extends ArrayLike<{ transcript: string }> {
  isFinal: boolean
}
interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

const MAX_HISTORY_TURNS = 2
const OFFLINE_NOTICE = 'Requiere conexión a internet'
const MISSING_KEY_NOTICE = 'Asistente no configurado: falta VITE_GEMINI_API_KEY'
const SUGGESTIONS = ['Oficina DEA', '¿Cómo llego a la biblioteca?', 'Servicios cercanos']

function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  const scope = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

/** Prefers Bolivian Spanish when the browser lists it, otherwise Spain Spanish. */
function speechLang(): string {
  const languages = navigator.languages ?? [navigator.language]
  return languages.some(lang => lang.toLowerCase() === 'es-bo') ? 'es-BO' : 'es-ES'
}

/** Picks a Spanish synthesis voice, preferring es-BO, then any es-*. */
function pickSpanishVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices()
  return voices.find(voice => voice.lang.toLowerCase().replace('_', '-') === 'es-bo')
    ?? voices.find(voice => voice.lang.toLowerCase().replace('_', '-').startsWith('es'))
    ?? null
}

/**
 * Floating chat + voice assistant. It is fully optional: when offline or without an API key it
 * disables itself and shows a notice, while the map, layers and routing keep working.
 */
export function createAssistant(container: HTMLElement, hooks: AssistantHooks) {
  const root = document.createElement('div')
  root.className = 'assistant'
  root.innerHTML = `
    <button class="fab assistant-fab" type="button" aria-expanded="false" aria-controls="assistant-panel" title="Asistente">${ICONS.chat}</button>
    <div class="assistant-backdrop" hidden></div>
    <section id="assistant-panel" class="assistant-panel" role="dialog" aria-labelledby="assistant-title" hidden>
      <header class="assistant-head">
        <h2 id="assistant-title" class="assistant-title">Asistente del campus</h2>
        <button class="assistant-icon-btn assistant-voice" type="button" aria-pressed="false" title="Leer respuestas en voz alta">${ICONS.volumeOff}</button>
        <button class="assistant-icon-btn assistant-close" type="button" title="Cerrar asistente">${ICONS.close}</button>
      </header>
      <p class="assistant-status" role="status" hidden>${ICONS.offline}<span></span></p>
      <div class="assistant-body">
        <div class="assistant-empty">
          <p>Pregunta por una oficina, un edificio o pide una ruta a pie.</p>
          <div class="assistant-chips"></div>
        </div>
        <ol class="assistant-log" aria-live="polite"></ol>
      </div>
      <form class="assistant-form">
        <label class="sr-only" for="assistant-input">Pregunta al asistente</label>
        <input id="assistant-input" class="assistant-input" type="text" placeholder="Pregunta o pide una ruta…" autocomplete="off" enterkeyhint="send" />
        <button class="assistant-icon-btn assistant-mic" type="button" title="Hablar" aria-pressed="false">${ICONS.mic}</button>
        <button class="assistant-icon-btn assistant-send" type="submit" title="Enviar">${ICONS.send}</button>
      </form>
    </section>`
  container.appendChild(root)

  const q = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const fab = q<HTMLButtonElement>('.assistant-fab')
  const backdrop = q<HTMLElement>('.assistant-backdrop')
  const panel = q<HTMLElement>('.assistant-panel')
  const status = q<HTMLElement>('.assistant-status')
  const body = q<HTMLElement>('.assistant-body')
  const empty = q<HTMLElement>('.assistant-empty')
  const chips = q<HTMLElement>('.assistant-chips')
  const log = q<HTMLOListElement>('.assistant-log')
  const form = q<HTMLFormElement>('.assistant-form')
  const input = q<HTMLInputElement>('.assistant-input')
  const mic = q<HTMLButtonElement>('.assistant-mic')
  const send = q<HTMLButtonElement>('.assistant-send')
  const voice = q<HTMLButtonElement>('.assistant-voice')

  const history: ChatTurn[] = []
  const Recognition = speechRecognitionCtor()
  const canSpeak = 'speechSynthesis' in window
  let recognition: SpeechRecognitionLike | null = null
  let thinking: HTMLLIElement | null = null
  let speakReplies = false
  let busy = false
  let discardPending = false
  let available = false
  let spanishVoice: SpeechSynthesisVoice | null = null

  if (!Recognition) mic.hidden = true
  if (!canSpeak) voice.hidden = true
  if (canSpeak) {
    spanishVoice = pickSpanishVoice()
    // Voices load asynchronously in several browsers.
    speechSynthesis.addEventListener('voiceschanged', () => { spanishVoice = pickSpanishVoice() })
  }

  for (const text of SUGGESTIONS) {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'assistant-chip'
    chip.textContent = text
    chip.addEventListener('click', () => void submit(text))
    chips.appendChild(chip)
  }

  function scrollToEnd() {
    body.scrollTo({ top: body.scrollHeight, behavior: 'smooth' })
  }

  function appendMessage(role: 'user' | 'model' | 'error', text: string) {
    empty.hidden = true
    const item = document.createElement('li')
    item.className = `assistant-msg is-${role}`
    item.textContent = text
    log.insertBefore(item, thinking)
    scrollToEnd()
  }

  function setThinking(active: boolean) {
    if (active && !thinking) {
      thinking = document.createElement('li')
      thinking.className = 'assistant-msg is-model is-thinking'
      thinking.innerHTML = '<span class="sr-only">Pensando…</span><i></i><i></i><i></i>'
      log.appendChild(thinking)
      scrollToEnd()
    } else if (!active && thinking) {
      thinking.remove()
      thinking = null
    }
  }

  function speak(text: string) {
    if (!canSpeak || !speakReplies) return
    speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = spanishVoice?.lang ?? speechLang()
    if (spanishVoice) utterance.voice = spanishVoice
    speechSynthesis.speak(utterance)
  }

  function refreshAvailability() {
    const reason = !navigator.onLine ? OFFLINE_NOTICE : !GEMINI_API_KEY ? MISSING_KEY_NOTICE : null
    available = reason === null
    status.hidden = available
    status.querySelector('span')!.textContent = reason ?? ''
    if (!available) {
      stopListening(true)
      if (canSpeak) speechSynthesis.cancel()
    }
    input.disabled = !available
    mic.disabled = !available || busy
    send.disabled = !available || busy
    chips.querySelectorAll('button').forEach(chip => { chip.disabled = !available || busy })
    fab.classList.toggle('is-unavailable', !available)
    fab.title = available ? 'Asistente' : `Asistente · ${reason}`
  }

  function setBusy(next: boolean) {
    busy = next
    setThinking(next)
    refreshAvailability()
  }

  function setOpen(open: boolean) {
    panel.hidden = !open
    backdrop.hidden = !open
    root.classList.toggle('is-open', open)
    fab.setAttribute('aria-expanded', String(open))
    if (open && available) input.focus()
    if (!open) {
      stopListening(true)
      if (canSpeak) speechSynthesis.cancel()
      fab.focus()
    }
  }

  async function submit(question: string) {
    const text = question.trim()
    if (!text || busy || !available) return
    appendMessage('user', text)
    input.value = ''
    setBusy(true)
    try {
      const result = await askAssistant(text, history.slice(-MAX_HISTORY_TURNS), hooks.getContext())
      history.push({ role: 'user', text }, { role: 'model', text: result.message })
      setThinking(false)
      appendMessage('model', result.message)
      speak(result.message)
      hooks.runAction(result)
    } catch (error) {
      console.error(error)
      setThinking(false)
      appendMessage('error', navigator.onLine ? 'No se pudo contactar al asistente. Intenta de nuevo.' : OFFLINE_NOTICE)
    } finally {
      setBusy(false)
      if (!panel.hidden) input.focus()
    }
  }

  /** Aborts the active dictation. With `discard`, any pending transcript is dropped instead of submitted. */
  function stopListening(discard: boolean) {
    if (!recognition) return
    discardPending = discard
    try {
      if (discard) recognition.abort()
      else recognition.stop()
    } catch {
      resetListeningUi()
    }
  }

  function resetListeningUi() {
    recognition = null
    mic.classList.remove('is-listening')
    mic.setAttribute('aria-pressed', 'false')
    mic.title = 'Hablar'
  }

  function toggleListening() {
    if (!Recognition || !available) return
    if (recognition) {
      stopListening(false)
      return
    }
    const session = new Recognition()
    let finalText = ''
    let interimText = ''
    let submitted = false
    discardPending = false
    const submitOnce = (text: string) => {
      // Ignore very short dictation (e.g. a stray "me") to avoid accidental requests.
      if (submitted || text.trim().length < 3) return
      submitted = true
      void submit(text)
    }
    session.lang = speechLang()
    session.continuous = false
    session.interimResults = true
    session.maxAlternatives = 1
    session.onresult = event => {
      interimText = ''
      let sawFinal = false
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        const transcript = result[0]?.transcript ?? ''
        if (result.isFinal) {
          finalText += transcript
          sawFinal = true
        } else {
          interimText += transcript
        }
      }
      if (recognition !== session) return
      input.value = (finalText + interimText).trim()
      if (sawFinal && !interimText) submitOnce(finalText)
    }
    session.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') appendMessage('error', 'Permiso de micrófono denegado.')
      else if (event.error === 'network') appendMessage('error', OFFLINE_NOTICE)
      else if (event.error === 'audio-capture') appendMessage('error', 'No se detectó micrófono.')
      else if (event.error !== 'no-speech' && event.error !== 'aborted') appendMessage('error', `Error de voz: ${event.error}`)
      if (recognition === session) resetListeningUi()
    }
    session.onend = () => {
      const wasActive = recognition === session
      if (wasActive) resetListeningUi()
      const pending = (finalText || interimText).trim()
      if (wasActive && !discardPending && !submitted && pending) submitOnce(pending)
      else if (!submitted && (discardPending || !pending)) input.value = ''
    }
    recognition = session
    mic.classList.add('is-listening')
    mic.setAttribute('aria-pressed', 'true')
    mic.title = 'Detener dictado'
    try {
      session.start()
    } catch (error) {
      console.error(error)
      resetListeningUi()
      appendMessage('error', 'No se pudo iniciar el micrófono.')
    }
  }

  fab.addEventListener('click', () => setOpen(!root.classList.contains('is-open')))
  q<HTMLButtonElement>('.assistant-close').addEventListener('click', () => setOpen(false))
  backdrop.addEventListener('click', () => setOpen(false))
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false) })
  voice.addEventListener('click', () => {
    speakReplies = !speakReplies
    if (!speakReplies) speechSynthesis.cancel()
    voice.setAttribute('aria-pressed', String(speakReplies))
    voice.innerHTML = speakReplies ? ICONS.volume : ICONS.volumeOff
    voice.title = speakReplies ? 'No leer respuestas' : 'Leer respuestas en voz alta'
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    void submit(input.value)
  })
  mic.addEventListener('click', toggleListening)
  window.addEventListener('online', refreshAvailability)
  window.addEventListener('offline', refreshAvailability)
  refreshAvailability()
}
