export function renderResultCards(container, adsHTML, ads) {
    if (typeof adsHTML !== 'string') {
        throw new TypeError('El marcado de resultados debe ser un string.');
    }

    container.innerHTML = ads.length ? adsHTML : '';
}
