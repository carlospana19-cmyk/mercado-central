// Preserve saved Android media while the camera and viewer are still in review.
export const EXISTING_MEDIA_KEYS = ['attr-recorrido_360','fotos_360','modelo_3d'];
export function preserveExistingMedia(previous,next) {
    const result = {...next};
    let old;
    try { old = typeof previous === 'string' ? JSON.parse(previous) : previous; } catch { return result; }
    if (old && typeof old === 'object' && !Array.isArray(old)) {
        for (const key of EXISTING_MEDIA_KEYS) if (Object.hasOwn(old,key)) result[key] = old[key];
    }
    return result;
}
