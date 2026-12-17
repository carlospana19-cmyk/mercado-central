import assert from 'node:assert/strict'
import {PAGE_SIZE,publicFields,validSeller,displayName,countText,since} from '../seller-public.js'
assert.equal(PAGE_SIZE,24)
assert.equal(validSeller('bad'),false)
assert.ok(validSeller('12345678-abcd-1234-abcd-123456789012'))
assert.equal(displayName({nombre_negocio:'Tienda',nombre_completo:'Persona'}),'Tienda')
assert.equal(countText(1),'1 anuncio activo')
assert.equal(countText(0),'0 anuncios activos')
assert.doesNotMatch(publicFields,/telefono|direccion|correo|email/)
assert.equal(since(null),'')
console.log('OK perfil: datos públicos, vendedor, cantidad y tamaño de página')
