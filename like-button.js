export function generateLikeButtonHTML(anuncioId, likesCount, userLiked) {
    const heartClass = userLiked ? 'fas fa-heart' : 'far fa-heart';
    const buttonClass = userLiked ? 'like-btn liked' : 'like-btn';

    return `
        <button class="${buttonClass}"
                data-anuncio-id="${anuncioId}"
                data-liked="${userLiked}"
                title="${userLiked ? 'Quitar me gusta' : 'Dar me gusta'}">
            <i class="${heartClass}"></i>
            <span class="likes-count">${likesCount}</span>
        </button>
    `;
}
