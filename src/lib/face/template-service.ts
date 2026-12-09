import { MODEL_VERSION } from './constants';

export interface PhotoResult {
  ok: boolean;
  reason?: string;
  template?: string; // base64 float32[128]
}

export class TemplateServiceError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

/**
 * Turns photos into face templates by calling the small Python template service
 * (template_service/ in the Connector repo), so the HRMS and the Connector always use the same model.
 * Photos are sent for conversion only and are not stored anywhere.
 */
export async function buildTemplates(images: string[]): Promise<PhotoResult[]> {
  const url = process.env.FACE_TEMPLATE_SERVICE_URL;
  const key = process.env.FACE_TEMPLATE_SERVICE_KEY;
  if (!url || !key) {
    throw new TemplateServiceError('Face enrollment is not set up yet: FACE_TEMPLATE_SERVICE_URL / FACE_TEMPLATE_SERVICE_KEY are missing.', 503);
  }
  let res: Response;
  try {
    res = await fetch(`${url.replace(/\/$/, '')}/templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Service-Key': key },
      body: JSON.stringify({ images }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new TemplateServiceError('The face template service could not be reached. Try again in a moment.', 503);
  }
  if (!res.ok) throw new TemplateServiceError(`The face template service answered ${res.status}.`, 502);
  const body = await res.json();
  if (body.model_version !== MODEL_VERSION) {
    throw new TemplateServiceError(`The template service uses model ${body.model_version}, expected ${MODEL_VERSION}.`, 502);
  }
  if (!Array.isArray(body.results) || body.results.length !== images.length) {
    throw new TemplateServiceError('The face template service sent an unexpected answer.', 502);
  }
  return body.results as PhotoResult[];
}
