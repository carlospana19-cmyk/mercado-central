// Shared wire format from Android AdMediaDraft. Keep media out of technical specs.
export const MEDIA_KEYS = ['attr-recorrido_360', 'fotos_360', 'modelo_3d'];
export function attributesObject(raw) {
    try {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch { return {}; }
}
export function mediaUrl(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value.trim());
        return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null;
    } catch { return null; }
}
export function parseImmersive(raw) {
    const attrs = attributesObject(raw);
    const tour = Array.isArray(attrs[MEDIA_KEYS[0]]) ? attrs[MEDIA_KEYS[0]].slice(0,12).flatMap(point => {
        const url = mediaUrl(point?.url);
        const name = point?.nombre;
        return url && typeof name === 'string' && name.trim() && name.length <= 96
            ? [{name:name.trim(), url}] : [];
    }) : [];
    const spin = Array.isArray(attrs.fotos_360)
        ? attrs.fotos_360.slice(0,24).map(mediaUrl).filter(Boolean) : [];
    let model = mediaUrl(attrs.modelo_3d);
    if (model && !new URL(model).pathname.toLowerCase().endsWith('.glb')) model = null;
    return {tour, spin:spin.length >= 2 ? spin : [], model};
}
// If the web only edits ordinary attributes, preserve Android media verbatim.
export function preserveImmersive(previous, next) {
    const merged = {...next};
    const old = attributesObject(previous);
    for (const key of MEDIA_KEYS) if (Object.hasOwn(old,key)) merged[key] = old[key];
    return merged;
}
export function sceneConfig(points, index, width, height) {
    // A legacy horizontal panorama is not a complete sphere. Don't invent poles.
    const full = width / height <= 2.02;
    const vfov = full ? 180 : Math.min(180, 360 * height / width);
    // Only controlled labels are rendered as text outside the canvas.
    return {type:'equirectangular', panorama:points[index].url, autoLoad:true,
        compass:false, showFullscreenCtrl:true, showZoomCtrl:true, ignoreGPanoXMP:true,
        haov:360, vaov:vfov, minPitch:-vfov/2, maxPitch:vfov/2,
        hfov:90, minHfov:30, maxHfov:110, crossOrigin:'anonymous'};
}
