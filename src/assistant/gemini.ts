import type { CampusPlace, CampusSite, Origin } from '../types'

export const GEMINI_MODEL: string = (import.meta.env.VITE_GEMINI_MODEL ?? 'gemini-3.1-flash-lite').trim()
/** Ordered, de-duplicated models tried when the preferred one is overloaded or missing. */
export const GEMINI_MODEL_CANDIDATES: string[] = [...new Set([
  GEMINI_MODEL,
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
].map(model => model.trim()).filter(Boolean))]
export const GEMINI_API_KEY: string = (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim()

export type AssistantActionType = 'select_place' | 'route_to' | 'fly_to' | 'answer_only'

export interface AssistantAction {
  action: AssistantActionType
  /** Place id from the context list; used by select_place, route_to and fly_to. */
  place_id: string | null
  /** Campus site id; used by fly_to when the target is a whole campus. */
  site_id: string | null
  /** Short reply in Spanish shown in the chat and optionally spoken aloud. */
  message: string
}

export interface ChatTurn {
  role: 'user' | 'model'
  text: string
}

export interface AssistantContext {
  places: CampusPlace[]
  sites: CampusSite[]
  activeSite: CampusSite
  origin: Origin | null
}

/** Kinds sent to Gemini: offices, buildings and both service layers. */
const CONTEXT_KINDS = new Set<CampusPlace['kind']>(['oficina', 'edificio', 'servicio'])

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    action: { type: 'STRING', enum: ['select_place', 'route_to', 'fly_to', 'answer_only'] },
    place_id: { type: 'STRING', nullable: true },
    site_id: { type: 'STRING', nullable: true },
    message: { type: 'STRING' },
  },
  required: ['action', 'place_id', 'site_id', 'message'],
  propertyOrdering: ['action', 'place_id', 'site_id', 'message'],
}

const SYSTEM_INSTRUCTION = `Eres el asistente del mapa del campus de la UAGRM (Santa Cruz, Bolivia).
Responde siempre en español, en una o dos frases breves.
Usa solo los lugares y sedes del contexto; nunca inventes ids ni lugares.
Elige una acción:
- select_place: el usuario quiere ver o saber dónde está un lugar. place_id obligatorio.
- route_to: el usuario quiere llegar o ir caminando a un lugar. place_id obligatorio.
- fly_to: el usuario quiere ver una sede completa (site_id) o mover el mapa hacia un lugar (place_id).
- answer_only: preguntas generales o cuando no hay un lugar que coincida.
Pon null en los ids que no uses. Si hay varios candidatos, prioriza la sede activa.
El texto puede venir de dictado por voz con errores fonéticos, sobre todo en siglas: antes de decir que un lugar no existe, busca la sigla o nombre más parecido del contexto (por ejemplo "AFIP", "FIC" o "FICT" pueden ser "FICCT"; "DE A" puede ser "DEA").`

/** Compact, line-based snapshot of the loaded entities so the prompt stays small. */
export function buildContextText(context: AssistantContext): string {
  const clean = (value: unknown) => String(value ?? '').replace(/[|\n]/g, ' ').trim()
  const sites = context.sites.map(site => `${site.id}|${clean(site.name)}|${clean(site.province)}`).join('\n')
  const places = context.places
    .filter(place => CONTEXT_KINDS.has(place.kind))
    .map(place => [place.id, place.kind, clean(place.title), clean(place.badge), clean(place.subtitle), place.siteId].join('|'))
    .join('\n')
  const origin = context.origin
    ? `${clean(context.origin.label)} (${context.origin.kind}) en ${context.origin.coordinates.map(n => n.toFixed(5)).join(',')}`
    : 'sin definir'
  return [
    `Sede activa: ${context.activeSite.id} (${context.activeSite.name})`,
    `Origen de ruta actual: ${origin}`,
    `Sedes (id|nombre|provincia):\n${sites}`,
    `Lugares (id|tipo|nombre|sigla|detalle|sede):\n${places}`,
  ].join('\n\n')
}

function parseAction(raw: string | undefined): AssistantAction {
  const data = JSON.parse(raw ?? '{}') as Partial<AssistantAction>
  const allowed: AssistantActionType[] = ['select_place', 'route_to', 'fly_to', 'answer_only']
  return {
    action: allowed.includes(data.action as AssistantActionType) ? data.action as AssistantActionType : 'answer_only',
    place_id: typeof data.place_id === 'string' ? data.place_id : null,
    site_id: typeof data.site_id === 'string' ? data.site_id : null,
    message: typeof data.message === 'string' && data.message.trim() ? data.message.trim() : 'No pude interpretar la respuesta.',
  }
}

let clientPromise: Promise<import('@google/genai').GoogleGenAI> | null = null

/** The SDK is loaded on first use so the offline map never depends on it. */
function getClient() {
  clientPromise ??= import('@google/genai').then(({ GoogleGenAI }) => new GoogleGenAI({ apiKey: GEMINI_API_KEY }))
  clientPromise.catch(() => { clientPromise = null })
  return clientPromise
}

const RATE_LIMIT_MESSAGE = 'Límite temporal de consultas alcanzado. Espera unos segundos e intenta de nuevo.'

/** Last model that answered; tried first so later questions skip overloaded or missing ones. */
let workingModel: string | null = null

function isRateLimitError(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status
  const message = error instanceof Error ? error.message : String(error)
  return status === 429 || /429|RESOURCE_EXHAUSTED/.test(message)
}

/** Overloaded, rate-limited or missing model: move on to the next candidate. */
function isFallbackError(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status
  const message = error instanceof Error ? error.message : String(error)
  return isRateLimitError(error) || status === 503 || status === 404 || /(503|404)|UNAVAILABLE|NOT_FOUND/.test(message)
}

export async function askAssistant(question: string, history: ChatTurn[], context: AssistantContext): Promise<AssistantAction> {
  const ai = await getClient()
  const request = {
    contents: [
      ...history.map(turn => ({ role: turn.role, parts: [{ text: turn.text }] })),
      { role: 'user', parts: [{ text: question }] },
    ],
    config: {
      systemInstruction: `${SYSTEM_INSTRUCTION}

${buildContextText(context)}`,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA as import('@google/genai').Schema,
      temperature: 0.2,
      maxOutputTokens: 220,
    },
  }
  const models = workingModel
    ? [workingModel, ...GEMINI_MODEL_CANDIDATES.filter(model => model !== workingModel)]
    : GEMINI_MODEL_CANDIDATES

  let lastError: unknown
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({ model, ...request })
      workingModel = model
      return parseAction(response.text)
    } catch (error) {
      lastError = error
      if (!isFallbackError(error)) throw error
      if (model === workingModel) workingModel = null
    }
  }
  if (isRateLimitError(lastError)) {
    return { action: 'answer_only', place_id: null, site_id: null, message: RATE_LIMIT_MESSAGE }
  }
  throw lastError
}
