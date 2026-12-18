import assert from 'node:assert/strict'
import {COLUMNAS_DETALLE,publicGallery,galleryMarkup} from '../detail-public.js'
assert.doesNotMatch(COLUMNAS_DETALLE,/telefono|direccion_exacta|email|latitud|longitud/)
const origin = 'https://example.org'
assert.deepEqual(publicGallery({},origin),[])
assert.deepEqual(publicGallery({url_portada:'https://example.org/a.jpg'},origin),[origin+'/a.jpg'])
const ad = {titulo:'<texto>',url_galeria:['a b.jpg','https://example.org/b.jpg']}
const photos = publicGallery(ad,origin)
assert.equal(photos[0],origin+'/storage/v1/object/public/imagenes_anuncios/a%20b.jpg')
const html = galleryMarkup(ad,photos)
assert.equal((html.match(/class="thumbnail /g)||[]).length,2)
assert.ok(!html.includes('<texto>'))
assert.ok(!galleryMarkup(ad,photos.slice(0,1)).includes('gallery-thumbnails'))
console.log('OK detalle: columnas públicas, portada, galería y escape')
