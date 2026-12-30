import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db=new PGlite();
await db.exec('CREATE TABLE public.anuncios (id int PRIMARY KEY, precio numeric, precio_original numeric, titulo text);');
await db.exec(fs.readFileSync(new URL('./precio-rebajado.sql', import.meta.url),'utf8'));
async function check(sql, expected) {
 await db.exec(sql);
 const {rows}=await db.query('SELECT precio::text, precio_original::text FROM public.anuncios WHERE id=1');
 assert.deepEqual(rows[0], {precio:expected[0],precio_original:expected[1]});
 console.log('OK',expected);
}
await check("INSERT INTO anuncios VALUES (1,1000,4000,'A')",['1000',null]);
await check("UPDATE anuncios SET precio=800,precio_original=9000 WHERE id=1",['800','1000']);
await check("UPDATE anuncios SET titulo='B',precio_original=95000 WHERE id=1",['800','1000']);
await check("UPDATE anuncios SET precio=750 WHERE id=1",['750','800']);
await check("UPDATE anuncios SET precio=790 WHERE id=1",['790',null]);
await check("UPDATE anuncios SET precio=0 WHERE id=1",['0',null]);
await check("UPDATE anuncios SET precio=NULL WHERE id=1",[null,null]);
await check("UPDATE anuncios SET precio=100 WHERE id=1",['100',null]);
await check("UPDATE anuncios SET precio='NaN' WHERE id=1",['NaN',null]);
await check("UPDATE anuncios SET precio=90 WHERE id=1",['90',null]);
await db.close();
