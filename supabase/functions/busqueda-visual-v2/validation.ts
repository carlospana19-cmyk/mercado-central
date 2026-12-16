export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_REQUEST_BYTES = 7 * 1024 * 1024;
const DEFAULT_BODY_TIMEOUT_MS = 10_000;

export const CATEGORIAS_CANONICAS = [
  "Vehículos",
  "Inmuebles",
  "Electrónica",
  "Hogar y Muebles",
  "Moda y Belleza",
  "Deportes y Hobbies",
  "Mascotas",
  "Servicios",
  "Negocios",
  "Comunidad",
];

const MAX_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
const DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export class VisualInputError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export class InvalidProviderResponseError extends Error {}
class BodyReadTimeoutError extends Error {}

type VisualSuggestion = {
  texto_busqueda: string;
  categoria: string;
  tipo_producto?: string | null;
  marca?: string | null;
  modelo?: string | null;
  nivel_confianza?: "alta" | "media" | "baja";
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateImageDataUrl(image: string): string {
  const match = DATA_URL_PATTERN.exec(image);
  if (!match) {
    throw new VisualInputError("La imagen debe ser JPEG, PNG o WebP en formato base64.");
  }

  const mimeType = match[1];
  const base64 = match[2];
  const hasPadding = base64.includes("=");
  if (base64.length > MAX_BASE64_CHARS) {
    throw new VisualInputError("La imagen supera el tamaño máximo de 5 MB.", 413);
  }
  if (base64.length % 4 === 1 || (hasPadding && base64.length % 4 !== 0)) {
    throw new VisualInputError("La imagen contiene datos base64 inválidos.");
  }

  let decoded: string;
  try {
    decoded = atob(base64);
  } catch {
    throw new VisualInputError("La imagen contiene datos base64 inválidos.");
  }
  if (!decoded.length) {
    throw new VisualInputError("La imagen está vacía.");
  }
  if (decoded.length > MAX_IMAGE_BYTES) {
    throw new VisualInputError("La imagen supera el tamaño máximo de 5 MB.", 413);
  }
  const signatureMatches = mimeType === "jpeg"
    ? decoded.length >= 4 &&
      decoded.charCodeAt(0) === 0xff &&
      decoded.charCodeAt(1) === 0xd8 &&
      decoded.charCodeAt(2) === 0xff &&
      decoded.charCodeAt(decoded.length - 2) === 0xff &&
      decoded.charCodeAt(decoded.length - 1) === 0xd9
    : mimeType === "png"
    ? decoded.startsWith("\x89PNG\r\n\x1a\n")
    : decoded.startsWith("RIFF") && decoded.slice(8, 12) === "WEBP";
  if (!signatureMatches) {
    throw new VisualInputError("El contenido no coincide con el tipo de imagen indicado.");
  }
  return image;
}

export async function readVisualRequest(
  req: Request,
  bodyTimeoutMs = DEFAULT_BODY_TIMEOUT_MS,
): Promise<{ image: string }> {
  const contentType = req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new VisualInputError("El cuerpo debe enviarse como JSON.", 415);
  }

  const contentLength = req.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new VisualInputError("El tamaño del cuerpo no es válido.");
    }
    if (Number(contentLength) > MAX_REQUEST_BYTES) {
      throw new VisualInputError("La solicitud supera el tamaño máximo permitido.", 413);
    }
  }
  if (!req.body) throw new VisualInputError("El cuerpo de la solicitud está vacío.");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const reading = async () => {
      while (true) {
        let part: ReadableStreamReadResult<Uint8Array>;
        try {
          part = await reader.read();
        } catch {
          if (req.signal.aborted) throw new VisualInputError("La solicitud fue cancelada.", 400);
          throw new VisualInputError("No se pudo leer el cuerpo de la solicitud.");
        }
        if (part.done) break;
        totalBytes += part.value.byteLength;
        if (totalBytes > MAX_REQUEST_BYTES) {
          try {
            await reader.cancel();
          } catch {
            console.error("Visual search request stream cancellation failed");
          }
          throw new VisualInputError("La solicitud supera el tamaño máximo permitido.", 413);
        }
        chunks.push(part.value);
      }
      const bytes = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return bytes;
    };

    let bytes: Uint8Array;
    try {
      bytes = await Promise.race([
        reading(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new BodyReadTimeoutError()), bodyTimeoutMs);
        }),
      ]);
    } catch (error) {
      if (error instanceof BodyReadTimeoutError) {
        try {
          await reader.cancel();
        } catch {
          console.error("Visual search request stream cancellation failed");
        }
        throw new VisualInputError("Se agotó el tiempo de lectura de la solicitud.", 408);
      }
      throw error;
    }

    const rawBody = decodeRequestBody(bytes);
    const payload = parseRequestPayload(rawBody);
    return { image: validateRequestPayload(payload) };
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
    reader.releaseLock();
  }
}

function decodeRequestBody(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new VisualInputError("El cuerpo de la solicitud no es texto UTF-8 válido.");
  }
}

function parseRequestPayload(rawBody: string): Record<string, unknown> {
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new VisualInputError("El cuerpo de la solicitud no contiene JSON válido.");
  }
  if (!isRecord(payload)) {
    throw new VisualInputError("El cuerpo de la solicitud debe ser un objeto JSON.");
  }
  return payload;
}

function validateRequestPayload(payload: Record<string, unknown>): string {
  if (payload.categorias !== undefined) {
    if (
      !Array.isArray(payload.categorias) ||
      payload.categorias.length > 50 ||
      payload.categorias.some((category) =>
        typeof category !== "string" || category.length > 60
      )
    ) {
      throw new VisualInputError("La lista de categorías no es válida.");
    }
  }
  if (typeof payload.imagen !== "string") {
    throw new VisualInputError("Falta el campo imagen en la solicitud.");
  }
  return validateImageDataUrl(payload.imagen);
}

function optionalText(
  value: unknown,
  field: string,
  maxLength: number,
  allowNull = false,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (allowNull && value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) {
    throw new InvalidProviderResponseError(`Invalid ${field}`);
  }
  const trimmed = value.trim();
  return trimmed || (allowNull ? null : "");
}

export function parseProviderSuggestion(content: string): VisualSuggestion {
  const cleaned = content.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  let value: unknown;
  try {
    value = JSON.parse(cleaned);
  } catch {
    throw new InvalidProviderResponseError("Invalid JSON");
  }
  if (!isRecord(value)) throw new InvalidProviderResponseError("Invalid object");

  const text = optionalText(value.texto_busqueda, "texto_busqueda", 80);
  if (typeof text !== "string" || !text) {
    throw new InvalidProviderResponseError("Missing search text");
  }

  const rawCategory = optionalText(value.categoria, "categoria", 60);
  const category = rawCategory && CATEGORIAS_CANONICAS.includes(rawCategory)
    ? rawCategory
    : "";
  const suggestion: VisualSuggestion = {
    texto_busqueda: text,
    categoria: category,
  };

  const productType = optionalText(value.tipo_producto, "tipo_producto", 60, true);
  const brand = optionalText(value.marca, "marca", 60, true);
  const model = optionalText(value.modelo, "modelo", 80, true);
  if (productType !== undefined) suggestion.tipo_producto = productType;
  if (brand !== undefined) suggestion.marca = brand;
  if (model !== undefined) suggestion.modelo = model;

  if (value.nivel_confianza !== undefined) {
    if (
      value.nivel_confianza !== "alta" &&
      value.nivel_confianza !== "media" &&
      value.nivel_confianza !== "baja"
    ) {
      throw new InvalidProviderResponseError("Invalid confidence");
    }
    suggestion.nivel_confianza = value.nivel_confianza;
  }

  return suggestion;
}
