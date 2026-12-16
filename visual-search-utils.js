export function normalizeVisualValue(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}

export function visualAttribute(ad, key) {
    let attributes = ad.atributos_clave;
    if (typeof attributes === 'string') {
        try {
            attributes = JSON.parse(attributes);
        } catch {
            return '';
        }
    }
    return attributes && typeof attributes === 'object'
        ? String(attributes[key] ?? '').trim()
        : '';
}

export function visualModelNearMatch(left, right) {
    const a = normalizeVisualValue(left).replace(/\s/g, '');
    const b = normalizeVisualValue(right).replace(/\s/g, '');
    if (!a || !b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    let j = 0;
    let differences = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            i++;
            j++;
        } else if (++differences > 1) {
            return false;
        } else if (a.length > b.length) {
            i++;
        } else if (b.length > a.length) {
            j++;
        } else {
            i++;
            j++;
        }
    }
    return differences + (i < a.length || j < b.length ? 1 : 0) <= 1;
}

export function visualPatterns(value) {
    const raw = String(value || '').trim().replace(/[^\p{L}\p{N}]+/gu, ' ');
    const normalized = normalizeVisualValue(value);
    return [...new Set([raw, normalized]
        .filter(Boolean)
        .map(part => `%${part.replace(/[^\p{L}\p{N}]+/gu, '%').replace(/^%+|%+$/g, '')}%`))];
}

export function visualMatchLabel(match) {
    if (match === 'exact') return 'Coincidencia exacta de atributos';
    if (match === 'candidate') return 'Candidato, identidad no confirmada';
    if (match === 'related') return 'Relacionado';
    return '';
}

export function sortVisualAds(ads, sortMode = 'recent') {
    const rank = { exact: 0, candidate: 1, related: 2 };
    return [...ads].sort((left, right) => {
        const leftRank = rank[left._visualMatch] ?? 2;
        const rightRank = rank[right._visualMatch] ?? 2;
        if (leftRank !== rightRank) return leftRank - rightRank;

        if (sortMode === 'price-asc' || sortMode === 'price-desc') {
            const leftPrice = Number(left.precio) || 0;
            const rightPrice = Number(right.precio) || 0;
            return sortMode === 'price-asc'
                ? leftPrice - rightPrice
                : rightPrice - leftPrice;
        }
        return 0;
    });
}

export function appendVisualSearchParams(params, query, visualSearch) {
    if (!visualSearch || normalizeVisualValue(query) !== normalizeVisualValue(visualSearch.texto_busqueda)) return;

    params.set('visual', '1');
    for (const [key, value] of [
        ['visual_type', visualSearch.tipo_producto],
        ['visual_brand', visualSearch.marca],
        ['visual_model', visualSearch.modelo],
        ['visual_confidence', visualSearch.nivel_confianza]
    ]) {
        const cleaned = String(value || '').trim().slice(0, 80);
        if (cleaned) params.set(key, cleaned);
    }

    if (visualSearch.categoria) {
        params.set('visual_category', String(visualSearch.categoria).trim().slice(0, 60));
    }
}
