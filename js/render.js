/* ---------- validation ---------- */
function checkDate(v, f, qv){
  if (!v) return null;
  if (!/^[\d-]{2}\/[\d-]{2}\/[\d-]{4}$/.test(v)) return {lvl:'err', msg:'Enter the year, and the month and day if the file gives them. Use - for a digit you can\'t read.'};
  const [mm,dd,yy]=v.split('/');
  const none=x=>/^-+$/.test(x);
  if (/^\d\d$/.test(mm) && (+mm<1 || +mm>12)) return {lvl:'err', msg:'Month must be 01–12.'};
  if (/^\d\d$/.test(dd) && (+dd<1 || +dd>31)) return {lvl:'err', msg:'Day must be 01–31.'};
  if (/^\d\d$/.test(mm) && /^\d\d$/.test(dd) && /^\d{4}$/.test(yy) && +dd>new Date(+yy,+mm,0).getDate()) return {lvl:'err', msg:`That month has only ${new Date(+yy,+mm,0).getDate()} days in ${yy}.`};
  const msgs=[];
  if (none(yy)) msgs.push('The year is missing.');
  else {
    if (!none(dd) && none(mm)) msgs.push('A day needs a month.');
    if (v.includes('-') && f.q && !qv) msgs.push('Incomplete date: add a quality code.');
  }
  if (/^\d{4}$/.test(yy) && f.min && (+yy<f.min || +yy>f.max)) msgs.push(`Year ${yy} is outside the expected ${f.min}–${f.max}. Check it, or explain in Remarks.`);
  return msgs.length ? {lvl:'warn', msg:msgs.join(' ')} : null;
}
function checkField(f, v, row){
  if (f.t==='date') return checkDate(v, f, row ? row[f.k+'_q'] : '');
  if (f.t==='url'){
    if (v==null || String(v).trim()==='') return null;
    if (!/^https?:\/\/\S+$/i.test(v)) return {lvl:'err', msg:'Paste the full web address, starting with https://'};
    if (!/^https?:\/\/([\w-]+\.)*fold3\.com(\/|$)/i.test(v)) return {lvl:'warn', msg:'That is not a Fold3 address. Use the Fold3 page URL if you can.'};
    return null;
  }
  if (v==null || String(v).trim()==='') return (f.req ? {lvl:'err', msg:f.l+' is required.'} : null);
  if (f.t==='code' && f.multi){
    const odd=multiParts(v).filter(p=>!(p in CODES[f.list]));
    return odd.length ? {lvl:'note', msg:`"${odd.join('", "')}" ${odd.length>1?'are':'is'} not in the list, so ${odd.length>1?'they are':'it is'} saved as typed.`} : null;
  }
  if (f.t==='appref' && !appRefs().includes(v)) return {lvl:'warn', msg:`"${v}" is not listed in File & tracking any more. Pick a file from the list, or add it there.`};
  if (f.t==='code' && f.list==='QC' && !(v in CODES.QC)) return {lvl:'warn', msg:`"${v}" is not a listed quality code.`};
  if (f.t==='code' && f.list!=='QC' && !(String(v).trim() in CODES[f.list])) return {lvl:'note', msg:`"${v}" is not in the list, so it is saved as typed. Use this for a value the list lacks; the PIs can add common ones to the list.`};
  if (f.t==='num'){ const n=Number(v); if (isNaN(n)) return {lvl:'err', msg:'Numbers only.'}; if (n<f.min||n>f.max) return {lvl:'warn', msg:`Expected ${f.min}–${f.max}.`}; if (!f.dec && !Number.isInteger(n)) return {lvl:'warn', msg:'Whole number expected.'}; }
  if (f.nameRule && !v.includes(',')) return {lvl:'warn', msg:'Name rule: LAST NAME, FIRST NAME M (e.g. JOHNSON, HENRY). Last name only → JOHNSON,'};
  return null;
}
function allChecks(r){
  const out=[];
  const walk=(fields,obj,base,sec,gtitle)=>{ for (const f of fields){ if (f.t==='br' || f.hide) continue;
      if (f.t==='sub'){ (obj[f.k]||[]).forEach((sr,j)=>walk(f.fields,sr,`${base}.${f.k}.${j}`,sec,gtitle)); continue; }
      const res=checkField(f,obj[f.k],obj); if (res && res.lvl!=='note') out.push({...res, path:`${base}.${f.k}`, sec, where:`${gtitle} · ${f.l}`}); } };
  for (const s of visSections()) for (const g of visGroups(s)){
    const v=r[s.id][g.id];
    if (g.repeat) v.forEach((row,i)=>{ if (!rowBlank(g,row)) walk(g.fields,row,`${s.id}.${g.id}.${i}`,s.id,`${g.title} ${i+1}`); });
    else walk(g.fields,v,`${s.id}.${g.id}`,s.id,g.title);
  }
  if (isBlank(r.personal.names)) out.push({lvl:'err', msg:'Enter the sailor\'s name.', path:'personal.names.0.name', sec:'personal', where:'Names'});
  if (r.meta.appfiles.every(row=>!String(row.number||'').trim())) out.push({lvl:'warn', msg:'No application or certificate number yet. It is needed to re-request the file.', path:'meta.appfiles.0.number', sec:'meta', where:'Applications & certificates'});
  // "never married" / "no children" must agree with the lists below them, and need the page that says so
  const hasSrc=b=>String(b.src||'').trim() || (b.srcs||[]).some(e=>String(e.url||'').trim());
  for (const [blk,list,what] of [['nomarr','spouses','he never married'],['nochild','children','he had no children']]){
    const b=r.family[blk]; if (!b || b.stated!=='X') continue;
    const title=secById('family').groups.find(g=>g.id===blk).title;
    if (!isBlank(r.family[list])) out.push({lvl:'warn', msg:`You ticked that ${what}, but ${list} are entered. Untick it or remove them.`, path:`family.${blk}.stated`, sec:'family', where:title});
    if (!hasSrc(b)) out.push({lvl:'warn', msg:`Add the Fold3 page that says ${what}.`, path:`family.${blk}.src`, sec:'family', where:title});
  }
  if (isBlank(r.socio.finance)) out.push({lvl:'warn', msg:'Poverty/Dependency should always have a row (UNKNOWN is fine).', path:'socio.finance.0.state', sec:'socio', where:'Poverty/Dependency'});
  return out;
}

/* ---------- rendering ---------- */
function dateParts(v){
  const m=String(v||'').match(/^([\d-]{2})\/([\d-]{2})\/([\d-]{4})$/); const blank=x=>/^-*$/.test(x)?'':x;
  return m ? {y:blank(m[3]), m:blank(m[1]), d:blank(m[2])} : {y:String(v||''), m:'', d:''};
}
/* stored form stays MM/DD/YYYY with dashes for what the file doesn't give: 1865 -> --/--/1865, April 1865 -> 04/--/1865 */
function composeDate(m,d,y){
  const pad=(x,n)=> !x ? '-'.repeat(n) : x.length>=n ? x : /^\d+$/.test(x) ? x.padStart(n,'0') : x.padStart(n,'-');
  return (!m && !d && !y) ? '' : pad(m,2)+'/'+pad(d,2)+'/'+pad(y,4);
}
/* the application / certificate numbers entered in File & tracking, as drop-down labels ("Application number 12345") */
function appRefs(){
  const out=[];
  for (const r of ((cur && cur.meta && cur.meta.appfiles) || [])){
    const n=String(r.number||'').trim(); if (!n) continue;
    const lab=`${r.kind||'File number'} ${n}`;
    if (!out.includes(lab)) out.push(lab);
  }
  return out;
}
/* ---------- sources: page labels, the drop-down of sources used in this record, per-field source panels ---------- */
/* which per-field source panels are open: kept against the row object itself, so the state follows the row when rows
   are sorted, and disappears with it when the row is deleted or the record is reloaded */
const openFsrc = new WeakMap();
const fsrcIsOpen = (row,k) => !!(row && openFsrc.has(row) && openFsrc.get(row).has(k));
function fsrcSet(row,k,on){ if (!row) return; let s=openFsrc.get(row); if (!s){ s=new Set(); openFsrc.set(row,s); } if (on) s.add(k); else s.delete(k); }
const SRC_ICON='<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 013.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 014.5 9l1-1"/></svg>';
const FSRC_TYPES=new Set(['text','name','code','date','num','area']);
/* "p. 10" from a Fold3 address that carries a page number in its slug (…/image/259904703/byard-henry-page-10-us-civil-war-…); '' if there is none, so the person types one */
function srcLabel(u){ try { const m=new URL(String(u).trim()).pathname.match(/(?:^|[-\/])page-(\d+)(?=$|[-\/])/i); return m ? 'p. '+m[1] : ''; } catch(e){ return ''; } }
function srcShort(u){ const m=String(u).match(/fold3\.com\/(?:image|file|record|title)\/(\d{5,})/i); return m ? 'Fold3 '+m[1] : ''; }
function canFsrc(f,row){ return !!(row && Array.isArray(row.srcs)) && FSRC_TYPES.has(f.t) && f.list!=='QC' && f.k!=='src' && f.k!=='src_note' && f.k!=='field'; }
/* every source URL used anywhere in the open record, with its label and where it was first used */
function recordSources(){
  const out=new Map(); if (!cur) return [];
  const add=(url,note,where)=>{ url=String(url||'').trim(); if (!/^https?:\/\//i.test(url)) return; const e=out.get(url); if (!e) out.set(url,{url,note:(note||'').trim(),where}); else if (!e.note && note) e.note=String(note).trim(); };
  for (const s of visSections()) for (const g of visGroups(s)){
    (g.repeat ? cur[s.id][g.id] : [cur[s.id][g.id]]).forEach((row,i)=>{ const where=`${s.title} › ${g.title}${g.repeat?' '+(i+1):''}`;
      add(row.src,row.src_note,where); add(row.url,'',where); add(row.contraband_src,'',where);
      for (const e of (row.srcs||[])) add(e.url,e.note,where); }); }
  return [...out.values()];
}
function refreshSrcList(){
  const dl=document.getElementById('dl-SRCS'); if (!dl) return;
  dl.innerHTML=recordSources().map(x=>`<option value="${esc(x.url)}" label="${esc((x.note||srcLabel(x.url)||srcShort(x.url)||'Source')+' · '+x.where)}"></option>`).join('');
}
const idOf = path => 'f-'+path.replace(/\./g,'-');
function srcEntryHTML(p,e){
  const ck=checkField({t:'url'},e.url); const cls=ck?(ck.lvl==='err'?' bad':' warn'):''; const ok=/^https?:\/\//i.test(e.url||'');
  return `<div class="urlrow srcent"><input class="in mono${cls}" data-path="${p}.url" id="${idOf(p+'.url')}" list="dl-SRCS" value="${esc(e.url)}" autocomplete="off" spellcheck="false" placeholder="https://www.fold3.com/…" aria-label="Source URL"><input class="in lbl" data-path="${p}.note" id="${idOf(p+'.note')}" value="${esc(e.note)}" maxlength="40" autocomplete="off" placeholder="page / label" aria-label="Page or label"><a class="srclink" href="${ok?esc(e.url):'#'}" target="_blank" rel="noopener noreferrer"${ok?'':' hidden'}>Open ↗</a><button type="button" class="linkbtn" data-act="delsrc" data-path="${p}" aria-label="Remove this source" title="Remove this source">×</button></div>`;
}
/* the main source box of a block (src + its page label), the further sources that apply to the whole entry, and the add button */
function sourcesHTML(obj, base){
  const ck=checkField({t:'url'},obj.src); const cls=ck?(ck.lvl==='err'?' bad':' warn'):''; const ok=/^https?:\/\//i.test(obj.src||'');
  let h=`<div class="f wide srcblock"><label for="${idOf(base+'.src')}" title="Source (Fold3 page URL)">Source (Fold3 page URL)</label><div class="urlrow"><input class="in mono${cls}" data-path="${base}.src" id="${idOf(base+'.src')}" list="dl-SRCS" value="${esc(obj.src)}" autocomplete="off" spellcheck="false" placeholder="https://www.fold3.com/…"><input class="in lbl" data-path="${base}.src_note" id="${idOf(base+'.src_note')}" value="${esc(obj.src_note)}" maxlength="40" autocomplete="off" placeholder="page / label" aria-label="Page or label for the main source"><a class="srclink" href="${ok?esc(obj.src):'#'}" target="_blank" rel="noopener noreferrer"${ok?'':' hidden'}>Open ↗</a></div>`;
  (obj.srcs||[]).forEach((e,i)=>{ if (e.field==='') h+=srcEntryHTML(`${base}.srcs.${i}`,e); });
  return h+`<div><button type="button" class="linkbtn" data-act="addsrc" data-path="${base}" data-field="">+ Add another source</button></div></div>`;
}
function fsrcPanelHTML(base,f,row){
  let h=`<div class="fsrc" data-for="${base}|${f.k}"><div class="slab">Source for ${esc(f.l)}</div>`;
  row.srcs.forEach((e,i)=>{ if (e.field===f.k) h+=srcEntryHTML(`${base}.srcs.${i}`,e); });
  return h+`<button type="button" class="linkbtn" data-act="addsrc" data-path="${base}" data-field="${f.k}">+ Add another source for ${esc(f.l)}</button></div>`;
}
function fieldHTML(f, val, path, row){
  const h=fieldHTML0(f,val,path,row); if (f.t==='br') return h;
  const base=path.slice(0,path.lastIndexOf('.'));
  return canFsrc(f,row) && fsrcIsOpen(row,f.k) ? h+fsrcPanelHTML(base,f,row) : h;
}
function fieldHTML0(f, val, path, row){
  if (f.t==='br') return '<span class="fbreak"></span>';
  const id='f-'+path.replace(/\./g,'-');
  const w=`style="--w:${f.t==='date'?10:Math.min(f.w||12,48)}"`;
  const chk=checkField(f,val,row); const cls=chk?(chk.lvl==='err'?' bad':chk.lvl==='note'?' custom':' warn'):'';
  const da=`data-path="${path}" id="${id}"`;
  let lab=`<label for="${id}" title="${esc(f.l)}">${esc(f.l)}</label>`;
  if (canFsrc(f,row)){
    const base=path.slice(0,path.lastIndexOf('.')); const n=row.srcs.filter(e=>e.field===f.k && !isBlank(e.url)).length;
    lab=`<div class="lr">${lab}<button type="button" class="srcbtn${n?' has':''}" data-act="fsrc" data-path="${base}" data-fkey="${f.k}" title="${n?n+' source'+(n>1?'s':'')+' for this field. Click to show.':'Add a source for this field'}" aria-label="Source for ${esc(f.l)}" aria-expanded="${openFsrc.has(base+'|'+f.k)}">${SRC_ICON}${n?`<b>${n}</b>`:''}</button></div>`;
  }
  if (f.t==='area') return `<div class="f wide">${lab}<textarea class="in${cls}" ${da} rows="3">${esc(val)}</textarea></div>`;
  if (f.t==='x') return `<div class="f"><span class="lab">${esc(f.l)}</span><span class="xbox"><input type="checkbox" ${da} ${val==='X'?'checked':''} aria-label="${esc(f.l)}"></span></div>`;
  if (f.t==='date'){
    const qv=row?row[f.k+'_q']:''; const qid=id+'_q'; const p=dateParts(val);
    const box=(part,name,ph,len,v,idAttr)=>`<input class="in mono dp${cls}" data-path="${path}" data-dpart="${part}" ${idAttr} style="--w:${len}" value="${esc(v)}" maxlength="${len}" placeholder="${ph}" inputmode="numeric" autocomplete="off" aria-label="${esc(f.l)}: ${name}">`;
    const q = f.q ? `<input class="in mono q" data-path="${path}_q" id="${qid}" value="${esc(qv)}" maxlength="1" list="dl-QC" aria-label="Quality code for ${esc(f.l)}" title="Quality code for ${esc(f.l)}" placeholder="Quality">` : '';
    return `<div class="f">${lab}<div class="dq">${box('y','year','YYYY',4,p.y,`id="${id}"`)}${box('m','month','MM',2,p.m,'')}${box('d','day','DD',2,p.d,'')}${q}</div></div>`;
  }
  if (f.t==='url'){
    const ok=/^https?:\/\//i.test(val||'');
    return `<div class="f wide">${lab}<div class="urlrow"><input class="in mono${cls}" ${da} list="dl-SRCS" value="${esc(val)}" autocomplete="off" spellcheck="false" placeholder="https://www.fold3.com/…"><a class="srclink" href="${ok?esc(val):'#'}" target="_blank" rel="noopener noreferrer"${ok?'':' hidden'}>Open ↗</a></div></div>`;
  }
  if (f.t==='appref'){
    const L=appRefs(); const odd = val && !L.includes(val) ? `<option value="${esc(val)}" selected>${esc(val)} (not in list)</option>` : '';
    const none = L.length ? '' : '<span class="fnote">Enter the application / certificate numbers in File &amp; tracking first.</span>';
    return `<div class="f">${lab}<select class="in${cls}" ${da} style="--w:${Math.max(f.w||30, ...L.map(x=>x.length))}"><option value=""></option>${L.map(x=>`<option value="${esc(x)}"${x===val?' selected':''}>${esc(x)}</option>`).join('')}${odd}</select>${none}</div>`;
  }
  if (f.t==='code' && f.multi){ // tick all that apply; a typed value outside the list is shown as its own ticked box so it is not lost
    const L=Object.keys(CODES[f.list]), have=multiParts(val), extra=have.filter(p=>!L.includes(p));
    const box=(o,first,odd)=>`<label class="mopt"><input type="checkbox" data-path="${path}" data-multi="${esc(o)}"${first?` id="${id}"`:''}${have.includes(o)?' checked':''}>${esc(o)}${odd?' <span class="fnote">(not in list)</span>':''}</label>`;
    const slab=lab.replace(`<label for="${id}"`,'<span class="lab"').replace('</label>','</span>');
    return `<div class="f">${slab}<div class="multi${cls}" role="group" aria-label="${esc(f.l)}">${L.map((o,i)=>box(o,i===0,false)).join('')}${extra.map(o=>box(o,false,true)).join('')}</div></div>`;
  }
  if (f.t==='code' && f.sel){
    const L=CODES[f.list]; const odd = val && !(val in L) ? `<option value="${esc(val)}" selected>${esc(val)} (not in list)</option>` : '';
    return `<div class="f">${lab}<select class="in${cls}" ${da} style="--w:${Math.max(...Object.values(L).map(x=>x.length))}"><option value=""></option>${Object.entries(L).map(([k,m])=>`<option value="${esc(k)}"${k===val?' selected':''}>${esc(m)}</option>`).join('')}${odd}</select></div>`;
  }
  if (f.t==='code' && f.list!=='QC'){ // full-text value: pick from the list or type something else
    return `<div class="f">${lab}<input class="in txtplain${cls}" ${da} style="--w:${f.w+3}" value="${esc(val)}" list="dl-${f.list}" autocomplete="off" title="Choose from the list or type another value"></div>`;
  }
  if (f.t==='code'){
    const m = val && CODES[f.list][val] ? CODES[f.list][val] : '';
    return `<div class="f">${lab}<input class="in mono${cls}" ${da} style="--w:${Math.max(f.w,2)+3}" value="${esc(val)}" maxlength="${f.w}" list="dl-${f.list}" autocomplete="off"><span class="meaning">${esc(m)}</span></div>`;
  }
  const mono = f.t==='num' ? ' mono' : f.nocase ? ' txtplain' : ' txt';
  const list = f.list ? ` list="dl-${f.list}"` : '';
  return `<div class="f">${lab}<input class="in${mono}${cls}" ${da} ${w} value="${esc(val)}" autocomplete="off"${list}${f.t==='num'?' inputmode="decimal"':''}></div>`;
}
function fieldsHTML(fields, obj, base){
  let h='';
  for (const f of visFields(fields)){
    if (f.t==='sub' && f.k==='srcs') continue;          // drawn with the main source box and the per-field icons
    if (f.k==='src_note' && Array.isArray(obj.srcs)) continue;
    if (f.k==='src' && Array.isArray(obj.srcs)){ h+=sourcesHTML(obj, base); continue; }
    if (f.t==='sub'){
      const rows=obj[f.k]||[];
      h+=`<div class="sub"><div class="slab">${esc(f.l)} <button type="button" class="linkbtn" data-act="addsub" data-path="${base}.${f.k}">+ Add claim</button></div>`;
      rows.forEach((sr,j)=>{ h+=`<div class="srow"><span class="si">${String.fromCharCode(65+j%26)}</span>${fieldsHTML(f.fields, sr, `${base}.${f.k}.${j}`)}<button type="button" class="linkbtn" data-act="delsub" data-path="${base}.${f.k}.${j}" aria-label="Remove claim">×</button></div>`; });
      h+='</div>';
      continue;
    }
    h+=fieldHTML(f, obj[f.k], `${base}.${f.k}`, obj);
  }
  return h;
}
function groupHTML(s, g){
  const v=cur[s.id][g.id]; const path=`${s.id}.${g.id}`;
  const tags = [...new Set(g.fields.filter(f=>f.tag).map(f=>f.tag))];
  let h=`<section class="group" id="g-${s.id}-${g.id}"><div class="ghead"><h2>${esc(g.title)}</h2>`;
  if (g.repeat) h+=`<span class="cnt">${v.filter(r=>!rowBlank(g,r)).length} entered</span>`;
  if (g.hint) h+=`<span class="hint">${esc(g.hint)}</span>`;
  h+='</div><div class="rows">';
  if (g.repeat){
    v.forEach((row,i)=>{ h+=`<div class="row"><div class="ri">${i+1}</div><div class="fields">${fieldsHTML(g.fields,row,`${path}.${i}`)}</div><div class="ract"><button type="button" data-act="del" data-path="${path}.${i}" title="Remove this row">Remove</button></div></div>`; });
  } else {
    h+=`<div class="row single"><div class="fields">${fieldsHTML(g.fields,v,path)}</div></div>`;
  }
  h+='</div>';
  if (g.repeat) h+=`<div class="addrow"><button type="button" class="linkbtn" data-act="add" data-path="${path}">+ Add row</button>${g.sortBy?`<button type="button" class="linkbtn" data-act="sort" data-path="${path}" data-key="${g.sortBy}">Sort by date</button>`:''}</div>`;
  return h+'</section>';
}
function renderGuide(f, path){
  let h='';
  if (!cur){ $('#guide').innerHTML='<div class="gcard"><div class="eyebrow">Field guide</div><h3>Open a record</h3><p>Click into any field to see the coding instructions from the old Union Army manual, adapted for Navy pension files.</p></div>'; return; }
  if (f){
    const help = f.help || HELP[f.ua] || '';
    h+=`<div class="gcard"><div class="eyebrow">Field guide${f.tag==='navy'?' · adapted for Navy':f.tag==='project'?' · added for this project':''}</div><h3>${esc(f.l)}</h3><div class="var">${f.ua?'Old variable: '+esc(f.ua):'New field'}${path?' · '+esc(path):''}</div>`;
    if (f.t==='date') h+=`<p><b>Year, month, day</b> go in separate boxes. If the file gives only the year, or the year and month, leave the other boxes empty (1865 → --/--/1865; April 1865 → 04/--/1865). Type <kbd>-</kbd> for a single digit you can't read. An incomplete date needs a quality code.</p>`;
    if (f.t==='url') h+=`<p>Paste the page address from the Fold3 browser bar. <b>Open ↗</b> beside the box opens it.</p>`;
    if (f.t==='appref' && !appRefs().length) h+=`<p><b>No application or certificate numbers are entered yet.</b> Add them in 0. File &amp; tracking and they will appear in this list.</p>`;
    if (f.cty) h+=`<p>Choosing a US state fills Country with United States.</p>`;
    if (help) h+=`<p>${esc(help)}</p>`;
    if (f.t==='code' && f.list==='QC'){ const L=CODES[f.list]; h+=`<div class="ctabwrap"><table class="ctab">${Object.entries(L).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>`; }
    else if (f.t==='code'){ h+= f.multi ? `<p>Tick every one that applies. They are saved together in one value, separated by <b>; </b>.</p>` : `<p>Choose from the list or type another value (it is saved as typed). Typing an old short code, such as <b>M</b>, turns into the full text when you leave the box.</p>`; h+=`<div class="ctabwrap"><table class="ctab">${Object.values(CODES[f.list]).map(v=>`<tr><td class="full">${esc(v)}</td></tr>`).join('')}</table></div>`; }
    if (f.t==='date' && f.q) h+=`<div class="src">Quality codes: ${Object.entries(CODES.QC).map(([k,v])=>`<b>${k}</b> ${esc(v)}`).join(' · ')}</div>`;
    h+='</div>';
  } else {
    h+=`<div class="gcard"><div class="eyebrow">Field guide</div><h3>${esc(secById(curSec)?.title||'')}</h3><p>Click into any field to see its coding instructions and code list here.</p><div class="src">General rules: no abbreviations except the approved ones; MSR-type official records beat self-reported ones; overflow goes in Remarks, labeled by field (e.g. CAUSE OF DEATH: …; separate remarks with semicolons).</div></div>`;
  }
  const checks=allChecks(cur);
  h+=`<div class="checks"><h4>To check (${checks.length})</h4>`;
  if (!checks.length) h+='<div class="chk" style="border-left-color:var(--ok)">No problems found.</div>';
  for (const c of checks.slice(0,40)) h+=`<button type="button" class="chk ${c.lvl}" data-act="goto" data-path="${c.path}" data-secid="${c.sec}">${esc(c.msg)}<small>${esc(secById(c.sec).title)} · ${esc(c.where)}</small></button>`;
  if (checks.length>40) h+=`<div class="src">…and ${checks.length-40} more.</div>`;
  $('#guide').innerHTML=h+'</div>';
}

/* datalists for codes and ratings */
/* options an admin promoted from typed values (table list_options) join the built-in lists; run again after a change */
const addedOptions=[];
function applyOptions(rows){
  for (const o of addedOptions) delete CODES[o.list][o.value];
  addedOptions.length=0;
  for (const o of rows||[]){ const L=CODES[o.list]; if (!L || o.list==='QC' || (o.value in L)) continue; L[o.value]=o.value; addedOptions.push({list:o.list,value:o.value}); }
  buildDatalists();
}
function buildDatalists(){
  let h=''; for (const [k,L] of Object.entries(CODES)) h+=`<datalist id="dl-${k}">${Object.entries(L).map(([c,m])=>k==='QC'?`<option value="${esc(c)}" label="${esc(m)}"></option>`:`<option value="${esc(c)}"></option>`).join('')}</datalist>`;
  h+='<datalist id="dl-SRCS"></datalist>';
  h+=`<datalist id="dl-RATINGS">${RATINGS.map(r=>`<option value="${esc(r)}"></option>`).join('')}</datalist>`;
  const old=document.getElementById('dlbox'); if (old) old.remove();
  const d=document.createElement('div'); d.id='dlbox'; d.hidden=true; d.innerHTML=h; document.body.appendChild(d);
  if (cur && typeof refreshSrcList==='function') refreshSrcList();
}

/* ---------- field lookup by path ---------- */
function fieldForPath(path){
  const ks=path.split('.'); const s=secById(ks[0]); if (!s) return null; const g=s.groups.find(g=>g.id===ks[1]); if (!g) return null;
  let rest=ks.slice(2); if (g.repeat) rest=rest.slice(1);
  let fields=g.fields; let key=rest[0];
  const sub=fields.find(f=>f.t==='sub'&&f.k===key); if (sub){ fields=sub.fields; key=rest[2]; }
  if (!key) return null;
  if (key.endsWith('_q')){ const base=fields.find(f=>f.k===key.slice(0,-2) && f.t==='date'); if (base) return {k:key,l:'Quality code — '+base.l,t:'code',list:'QC',w:1,ua:base.uaq}; }
  return fields.find(f=>f.k===key) || null;
}
