export function crmAlerts(rows,today){
 const end=new Date(today+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+7);const limit=end.toISOString().slice(0,10);
 return rows.flatMap(r=>[['followup',r.followup_date],['expiration',r.expiration_date]].filter(([kind,date])=>date&&date<=limit&&(kind==='expiration'||!['won','lost'].includes(r.stage))&&!(kind==='expiration'&&r.stage==='lost')).map(([kind,date])=>({id:r.id,name:r.name,kind,date}))).sort((a,b)=>a.date.localeCompare(b.date));
}
export function crmStats(rows,alerts){return {total:rows.length,negotiating:rows.filter(r=>r.stage==='negotiating').length,alerts:alerts.length,won:rows.filter(r=>r.stage==='won').length}}
export function crmPayload(d){const s=k=>String(d.get(k)??'').trim();const name=s('name');if(!name)throw Error('name');return {name,phone:s('phone'),email:s('email'),interest:s('interest'),budget:s('budget')?Number(s('budget')):null,stage:s('stage'),followup_date:s('followup_date')||null,expiration_date:s('expiration_date')||null,notes:s('notes')}}

export function setPasswordVisibility(input,button,visible,en=false){
 input.type=visible?'text':'password';
 button.setAttribute('aria-pressed',String(visible));
 const label=visible?(en?'Hide password':'Ocultar contraseña'):(en?'Show password':'Mostrar contraseña');
 button.setAttribute('aria-label',label);
 button.title=label;
}
