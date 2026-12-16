import { visualMatchLabel } from './visual-search-utils.js';

export function renderResultCards(container, adsHTML, ads) {
    if (typeof adsHTML !== 'string') {
        throw new TypeError('El marcado de resultados debe ser un string.');
    }

    container.innerHTML = ads.length ? adsHTML : '';
    if (!ads.length) return;

    const visualLabels = new Map(ads
        .filter(ad => ad._visualMatch)
        .map(ad => [String(ad.id), {
            label: visualMatchLabel(ad._visualMatch),
            match: ad._visualMatch
        }]));
    container.querySelectorAll('.mc-card[data-ad-id]').forEach(card => {
        const visualMatch = visualLabels.get(card.dataset.adId);
        if (!visualMatch?.label) return;
        const badge = document.createElement('span');
        badge.className = 'visual-match-badge';
        badge.dataset.match = visualMatch.match;
        badge.textContent = visualMatch.label;
        card.querySelector('.mc-card-cuerpo')?.prepend(badge);
    });
}
