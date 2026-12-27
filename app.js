import{initializeApp}from'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import*as A from'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import*as F from'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import{firebaseConfig}from'./config.js';

const fb=initializeApp(firebaseConfig),auth=A.getAuth(fb),db=F.getFirestore(fb);
auth.languageCode='es';
if(location.hostname==='localhost'&&location.search==='?emu'){A.connectAuthEmulator(auth,'http://localhost:9099',{disableWarnings:true});F.connectFirestoreEmulator(db,'localhost',8080)}

// Horario de apertura en Ciudad de México (UTC-6 todo el año); firestore.rules lo repite.
const DAY=7,NIGHT=19;
// Máximo de palabras para publicar; firestore.rules repite estos números.
const LIMIT={Corto:3000,Largo:7000};
const PAGE=30;

// ---------- utilidades
const app=document.getElementById('app'),prog=document.getElementById('prog');
// Crea un elemento; los textos siempre entran como texto, nunca como HTML.
const h=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(props)){if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k in e)e[k]=v;else e.setAttribute(k,v)}e.append(...kids.flat(Infinity).filter(x=>x!=null&&x!==false));return e};
const svg=s=>{const t=document.createElement('template');t.innerHTML=s;return t.content};
const words=s=>(s.match(/[\p{L}\p{N}]+/gu)||[]).length;
const mins=n=>Math.max(1,Math.round(n/220))+' min';
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const day=t=>new Date(t).toLocaleDateString('es',{day:'numeric',month:'long',year:'numeric'});
const ms=t=>t?.toMillis?.()??(+t||Date.now());
const ls={get(k,d){try{return JSON.parse(localStorage.getItem('psintar-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('psintar-'+k,JSON.stringify(v))}catch{}}};
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
const phase=()=>{const n=(new Date().getUTCHours()+18)%24;return n>=DAY&&n<NIGHT?'dia':'noche'};
const isOpen=t=>t.when===phase()||t.uid===S.uid;
const whenText={dia:`De día, de ${DAY}:00 a ${NIGHT}:00, hora de CDMX`,noche:`De noche, de ${NIGHT}:00 a ${DAY}:00, hora de CDMX`};
const opens=t=>(t.when==='dia'?DAY:NIGHT)+':00';
const KINDS={sol:['sol','soles','suns'],luna:['luna','lunas','moons']};
const unit=(k,n)=>KINDS[k][n===1?0:1];
const why=e=>e?.code==='permission-denied'?'No tienes permiso para hacer esto.':e?.code==='resource-exhausted'?'La app ha llegado a su límite de hoy. Vuelve mañana.':'No se pudo conectar. Inténtalo de nuevo.';

const S={user:null,uid:null,me:null,admin:false,fresh:null};
const trusted=()=>!!S.user?.emailVerified;

// ---------- datos
const ref=(...p)=>F.doc(db,...p),col=(...p)=>F.collection(db,...p);
const list=async q=>(await F.getDocs(q)).docs.map(d=>({...d.data(),id:d.id}));
const story=async id=>{const s=await F.getDoc(ref('stories',id));return s.exists()?{...s.data(),id}:null};
const storiesOf=async uid=>(await list(F.query(col('stories'),F.where('uid','==',uid)))).sort((a,b)=>ms(b.at)-ms(a.at));
async function savedOf(uid){
  const l=(await list(col('users',uid,'saved'))).sort((a,b)=>b.at-a.at).slice(0,60).map(x=>x.id);
  const got=(await Promise.all(chunks(l,30).map(c=>list(F.query(col('stories'),F.where(F.documentId(),'in',c)))))).flat();
  return l.map(id=>got.find(t=>t.id===id)).filter(Boolean);
}
async function inBatches(docs,f){for(const c of chunks(docs,10)){const b=F.writeBatch(db);c.forEach(d=>f(b,d));await b.commit()}}
async function saveProfile(name,priv){
  const key=name.toLowerCase().replaceAll(' ','_'),was=S.me;
  await F.runTransaction(db,async t=>{
    const n=await t.get(ref('names',key));
    if(n.exists()&&n.data().uid!==S.uid)throw{taken:true};
    if(!n.exists())t.set(ref('names',key),{uid:S.uid});
    if(was&&was.key!==key)t.delete(ref('names',was.key));
    t.set(ref('users',S.uid),{name,key,private:priv});
  });
  S.me={name,key,private:priv};
  // El nombre va copiado en relatos y comentarios para no gastar una lectura por autor.
  if(was&&was.name!==name&&trusted())for(const c of['stories','comments'])
    await inBatches((await F.getDocs(F.query(col(c),F.where('uid','==',S.uid)))).docs,(b,d)=>b.update(d.ref,{name}));
}
async function publish(d){
  const live=d.story&&await story(d.story),id=live?d.story:newId(),b=F.writeBatch(db);
  const data={name:S.me.name,title:d.title.trim(),syn:d.syn.trim(),tag:d.tag,when:d.when,words:words(d.body)};
  live?b.update(ref('stories',id),data):b.set(ref('stories',id),{...data,uid:S.uid,at:F.serverTimestamp(),suns:0,moons:0});
  b.set(ref('texts',id),{uid:S.uid,body:d.body});await b.commit();return id;
}
async function unpublish(id){
  if(!await story(id))return;
  // Primero el relato: sus comentarios solo se pueden limpiar cuando ya no existe.
  const b=F.writeBatch(db);b.delete(ref('stories',id));b.delete(ref('texts',id));await b.commit();
  await inBatches((await F.getDocs(F.query(col('comments'),F.where('on','==',id)))).docs,(b,d)=>b.delete(d.ref));
}
async function toggleLike(id,k){
  return F.runTransaction(db,async t=>{
    const r=ref('stories',id,'likes',S.uid),s=await t.get(r),l=s.exists()?s.data():{sol:false,luna:false},n={...l,[k]:!l[k]};
    t.set(r,n);t.update(ref('stories',id),{[KINDS[k][2]]:F.increment(n[k]?1:-1)});return n;
  });
}
async function deleteAccount(){
  for(const t of await storiesOf(S.uid))await unpublish(t.id);
  await inBatches((await F.getDocs(F.query(col('comments'),F.where('uid','==',S.uid)))).docs,(b,d)=>b.delete(d.ref));
  for(const c of['drafts','saved'])await inBatches((await F.getDocs(col('users',S.uid,c))).docs,(b,d)=>b.delete(d.ref));
  if(S.me){const b=F.writeBatch(db);b.delete(ref('names',S.me.key));b.delete(ref('users',S.uid));await b.commit()}
  await A.deleteUser(S.user);
}

// ---------- piezas
const icon=k=>svg(`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${k==='sol'?'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>':'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>'}</svg>`);
const badge=(k,n)=>h('span',{className:'n',role:'img','aria-label':n+' '+unit(k,n)},icon(k),String(n));
const row=(title,text,href,meta,shut,extra=[])=>h('li',{className:'row'+(shut?' shut':'')},h('a',{href},h('b',{},title.trim()||'Sin título'),text&&h('p',{},text),h('small',{},meta,extra)));
const readRow=t=>{const p=ls.get('pos',{})[t.id]||0,open=isOpen(t);return row(t.title,t.syn,'#t-'+t.id,[t.name,t.tag,mins(t.words),open?(t.when==='dia'?'De día':'De noche'):'Se abre a las '+opens(t),p>.03&&p<.95&&Math.round(p*100)+' % leído'].filter(Boolean).join(' · '),!open,['sol','luna'].map(k=>[k,t[KINDS[k][2]]]).filter(x=>x[1]>0).map(x=>badge(...x)))};
const newDraft=()=>{const id=newId();S.fresh={id,title:'',syn:'',body:'',tag:'',when:'',at:Date.now()};go('d-'+id)};
const empty=(text,btn,f=newDraft)=>h('div',{className:'empty'},text,btn&&h('br'),btn&&h('button',{className:'main',onclick:f},btn));
const choice=(name,label,opts,value,onchange)=>h('fieldset',{className:'set','aria-label':label},opts.map(([v,l])=>h('label',{},h('input',{type:'radio',name,id:name+'-'+(v||'todos'),value:v,checked:v===value,onchange:()=>onchange(v)}),l)));
const go=x=>{location.hash=x};
const head=(title,...rest)=>h('div',{className:'top'},h('h1',{},title),...rest);
// Pide lo que falte antes de participar y dice si se puede seguir.
const gate=()=>!S.user?'Entra para participar.':!trusted()?'Confirma tu correo para participar.':!S.me?'Elige tu nombre de usuario para participar.':'';
const gateLink=()=>h('p',{className:'meta'},h('a',{href:'#perfil'},gate()));
// Notas adhesivas con dibujos torpes a crayola; el filtro #crayola da el grano y el temblor.
const doodles={
dia:`<path d="M71 97C69 78 86 66 104 69C126 71 137 87 133 107C130 127 113 137 95 133C77 130 67 115 72 94C74 84 80 77 89 73"/>
<path d="M101 56L98 27M128 66L149 40M145 92L178 84M143 117L174 133M122 141L134 171M96 146L88 176M71 133L45 157M61 108L24 111M66 82L37 62M80 64L70 42"/>
<path d="M89 92L90 99M113 90L113 98M84 110C92 122 109 123 119 108"/>`,
noche:`<path d="M118 32C78 30 47 61 50 101C53 143 89 169 131 157C141 154 148 149 153 142C124 145 101 127 97 99C94 73 104 50 124 36L113 31"/>
<path d="M88 50L66 74L92 64L58 95L89 85L57 114L92 105L64 131L100 122L77 146L113 136L97 156L131 146" stroke-width="5"/>
<path d="M150 56L158 82L136 65L164 63L141 83L151 54M172 104L175 118M166 113L182 109M140 108L141 116M135 113L146 111" stroke-width="5"/>`};
function paper(which,cls=''){
  const t=document.createElement('template');
  t.innerHTML=`<svg class="note ${cls}" viewBox="0 0 200 200" aria-hidden="true"><path d="M2 3L198 1C197 60 198 120 199 170C188 180 178 190 168 199C110 196 60 198 3 199C4 130 1 70 2 3Z" fill="#f8f7f4"/><path d="M2 3L198 1L198 24L2 26Z" fill="#ebe9e4"/><path d="M199 170C188 170 178 171 170 168C172 178 171 189 168 199C178 190 188 180 199 170Z" fill="#cfccc5"/><g fill="none" stroke="#17161a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" filter="url(#crayola)">${doodles[which]}</g></svg>`;
  return t.content;
}
function sky(){
  const d=phase()==='dia';
  return h('section',{className:'sky'},h('div',{className:'notes'},paper(d?'noche':'dia','back'),paper(d?'dia':'noche')),h('h1',{},d?'Relatos de día':'Relatos de noche'),h('p',{},`Abiertos hasta las ${d?NIGHT:DAY}:00, hora de CDMX`));
}

// ---------- vistas: cada una recibe alive(), que dice si sigue en pantalla
async function listView(alive){
  const top=h('div',{},sky()),box=h('div',{},empty('Cargando…')),more=h('button',{onclick:()=>load()},'Ver más relatos'),foot=h('div',{className:'more',hidden:true},more);let tag='',when='',all=[],last=null;
  const q=h('input',{id:'q',type:'search',placeholder:'Buscar relatos o autores','aria-label':'Buscar',oninput:()=>draw()});
  const tools=h('div',{hidden:true},q,h('div',{className:'filters'},choice('ftag','Extensión',[['','Todos'],['Corto','Corto'],['Largo','Largo']],'',v=>{tag=v;draw()}),choice('fwhen','Disponibilidad',[['','Día y noche'],['dia','Día'],['noche','Noche']],'',v=>{when=v;draw()})));
  app.replaceChildren(top,tools,box,foot);
  const draw=()=>{
    const n=fold(q.value.trim());tools.hidden=!all.length;
    if(!all.length)return box.replaceChildren(empty('Todavía no hay relatos. El primero puede ser tuyo.','Escribir un relato'));
    const hit=all.filter(t=>(!tag||t.tag===tag)&&(!when||t.when===when)&&(!n||fold([t.title,t.name,t.syn].join(' ')).includes(n)));
    const a=hit.filter(isOpen),b=hit.filter(t=>!isOpen(t));
    box.replaceChildren(...a.length?[h('ul',{},a.map(readRow))]:[],...b.length?[h('h2',{},phase()==='dia'?'Esta noche':'Por la mañana'),h('ul',{},b.map(readRow))]:[],...hit.length?[]:[empty(foot.hidden?'Ningún relato coincide.':'Ningún relato coincide entre los que se han cargado.')]);
  };
  const load=async()=>{more.disabled=true;
    try{const s=await F.getDocs(F.query(col('stories'),F.orderBy('at','desc'),...(last?[F.startAfter(last)]:[]),F.limit(PAGE)));
      if(!alive())return;last=s.docs.at(-1)||last;all.push(...s.docs.map(d=>({...d.data(),id:d.id})));foot.hidden=s.size<PAGE;draw()}
    catch(e){if(alive()&&!all.length)box.replaceChildren(empty(why(e)));else more.textContent='Reintentar'}more.disabled=false};
  await load();return{tick(){top.replaceChildren(sky());if(all.length)draw()}};
}
async function topsView(alive){
  const box=h('div',{},empty('Cargando…'));app.replaceChildren(head('Destacados'),box);
  const got=await Promise.all(['suns','moons'].map(f=>list(F.query(col('stories'),F.where(f,'>',0),F.orderBy(f,'desc'),F.limit(10)))));
  if(!alive())return;
  const draw=()=>box.replaceChildren(h('div',{className:'tops'},[['sol','Más soleados'],['luna','Más luneados']].map(([k,name],i)=>h('section',{},h('h2',{},icon(k),name),
    got[i].length?h('ul',{},got[i].map(t=>{const n=t[KINDS[k][2]];return h('li',{},h('a',{href:'#t-'+t.id},h('b',{},t.title),h('i',{'aria-label':n+' '+unit(k,n)},String(n)),h('small',{},[t.name,t.tag,!isOpen(t)&&'Se abre a las '+opens(t)].filter(Boolean).join(' · '))))})):h('p',{className:'empty'},k==='sol'?'Ningún relato tiene soles todavía.':'Ningún relato tiene lunas todavía.')))));
  draw();return{tick:draw};
}

const authErr=e=>({'auth/invalid-credential':'El correo o la contraseña no coinciden.','auth/email-already-in-use':'Ese correo ya tiene cuenta. Prueba a entrar.','auth/weak-password':'Usa una contraseña de al menos 6 caracteres.','auth/password-does-not-meet-requirements':'La contraseña no cumple los requisitos. Hazla más larga y variada.','auth/invalid-email':'Ese correo no parece válido.','auth/too-many-requests':'Demasiados intentos. Espera unos minutos.','auth/popup-blocked':'El navegador bloqueó la ventana de Google. Permítela y vuelve a intentarlo.','auth/popup-closed-by-user':'','auth/cancelled-popup-request':'','auth/unauthorized-domain':'Falta autorizar esta dirección en Firebase, en Authentication, Configuración, Dominios autorizados.','auth/operation-not-allowed':'Este modo de entrar no está activado en Firebase.'})[e?.code]??'No se pudo entrar. Inténtalo de nuevo.';
function loginView(title='Entrar'){
  let up=false;
  const say=h('p',{className:'meta',role:'status'}),email=h('input',{id:'email',type:'email',autocomplete:'email',required:true}),pass=h('input',{id:'pass',type:'password',autocomplete:'current-password',required:true,minLength:6});
  const ok=h('button',{className:'main',type:'submit'}),flip=h('button',{type:'button',onclick:()=>{up=!up;mark()}}),h1=h('h1',{});
  const mark=()=>{h1.textContent=up?'Crear cuenta':title;ok.textContent=up?'Crear cuenta':'Entrar';flip.textContent=up?'Ya tengo cuenta':'Crear una cuenta';pass.autocomplete=up?'new-password':'current-password'};mark();
  const run=async f=>{ok.disabled=true;say.textContent='';try{await f()}catch(e){say.textContent=authErr(e)}ok.disabled=false};
  app.replaceChildren(h('div',{className:'auth'},h1,h('p',{className:'meta'},'Para leer no hace falta cuenta. Para escribir, comentar, guardar y dar soles y lunas, sí.'),
    h('button',{className:'alt',onclick:()=>run(()=>A.signInWithPopup(auth,new A.GoogleAuthProvider()))},'Continuar con Google'),
    h('form',{onsubmit:e=>{e.preventDefault();run(async()=>{if(up){const c=await A.createUserWithEmailAndPassword(auth,email.value,pass.value);await A.sendEmailVerification(c.user)}else await A.signInWithEmailAndPassword(auth,email.value,pass.value)})}},
      h('label',{htmlFor:'email'},'Correo'),email,h('label',{htmlFor:'pass'},'Contraseña'),pass,ok),
    h('div',{className:'bar',style:'margin-top:8px'},flip,h('button',{type:'button',onclick:()=>email.value?run(async()=>{await A.sendPasswordResetEmail(auth,email.value);say.textContent='Si ese correo tiene cuenta, recibirás un enlace para cambiar la contraseña.'}):say.textContent='Escribe tu correo primero.'},'Olvidé mi contraseña')),say,
    h('p',{className:'meta'},'Al crear una cuenta aceptas las ',h('a',{href:'#normas'},'normas'),' y la ',h('a',{href:'#privacidad'},'política de privacidad'),'.')));
}
function verifyNotice(){
  const t=h('span',{role:'status'},'Confirma tu correo para publicar, comentar y dar soles y lunas. Mira también en spam.');
  return h('div',{className:'notice'},t,h('button',{onclick:async()=>{try{await S.user.reload();S.user=auth.currentUser;if(trusted()){await S.user.getIdToken(true);route()}else t.textContent='Todavía no aparece confirmado.'}catch{t.textContent='No se pudo comprobar.'}}},'Ya lo confirmé'),
    h('button',{onclick:async()=>{try{await A.sendEmailVerification(S.user);t.textContent='Te hemos enviado otro correo.'}catch(e){t.textContent=authErr(e)}}},'Reenviar'));
}
function profileForm(done){
  let priv=S.me?.private??false;
  const name=h('input',{id:'pname',value:S.me?.name||'',maxLength:40,minLength:2,required:true,autocomplete:'off',placeholder:'Tu nombre de autor'}),say=h('span',{className:'meta',role:'status'}),hint=h('p',{className:'meta'});
  const tell=()=>hint.textContent=priv?'Nadie más verá tus escritos, tus guardados ni tus soles y lunas en tu perfil. Tus relatos publicados siguen en Leer y Destacados.':'Cualquiera puede ver en tu perfil tus escritos, tus guardados y tus soles y lunas.';tell();
  const save=h('button',{className:'main',type:'submit'},'Guardar cambios');
  return h('form',{className:'form',onsubmit:async e=>{e.preventDefault();const n=name.value.replace(/\s+/g,' ').trim();
      if(!/^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ][A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ ._-]+$/.test(n)){say.textContent='Usa letras, números, espacios, puntos o guiones.';return}
      save.disabled=true;say.textContent='Guardando…';try{await saveProfile(n,priv);done()}catch(x){say.textContent=x.taken?'Ese nombre ya está en uso.':why(x);save.disabled=false}}},
    h('label',{htmlFor:'pname'},'Nombre de usuario'),name,h('p',{className:'meta'},'Con este nombre apareces como autor y en tus comentarios.'),
    h('label',{},'Perfil'),choice('vis','Visibilidad del perfil',[['publico','Público'],['privado','Privado']],priv?'privado':'publico',v=>{priv=v==='privado';tell()}),hint,
    h('div',{className:'bar'},save,S.me&&h('button',{type:'button',onclick:done},'Cancelar'),say));
}
async function profileView(alive,uid){
  if(!uid&&!S.user)return loginView();
  const own=!uid||uid===S.uid;uid||=S.uid;
  app.replaceChildren(empty('Cargando…'));
  const s=own?null:await F.getDoc(ref('users',uid)),who=own?S.me:s.exists()?s.data():null;
  if(!alive())return;
  if(!own&&!who)return app.replaceChildren(empty('Este perfil no existe.'));
  if(!own&&who.private)return app.replaceChildren(head(who.name),empty('Este perfil es privado.'));
  const notice=own&&!trusted()?verifyNotice():'';
  const out=own&&h('button',{onclick:()=>A.signOut(auth)},'Cerrar sesión');
  if(!who)return app.replaceChildren(head('Elige tu nombre',out),notice,profileForm(route));
  const[wrote,kept]=await Promise.all([storiesOf(uid),savedOf(uid)]);if(!alive())return;
  const slot=h('div'),edit=own&&h('button',{onclick:()=>{edit.hidden=true;slot.replaceChildren(profileForm(route));document.getElementById('pname').focus()}},'Editar perfil');
  const draw=()=>app.replaceChildren(head(who.name,own&&h('div',{},edit,out)),notice,slot,
    wrote.length?h('div',{className:'sums'},['sol','luna'].map(k=>{const n=wrote.reduce((a,t)=>a+t[KINDS[k][2]],0);return h('span',{className:'n'},icon(k),h('b',{},String(n)),unit(k,n))})):'',
    own&&who.private?h('p',{className:'meta'},'Perfil privado: esto solo lo ves tú.'):'',
    h('h2',{style:'margin-top:0'},'Escritos'),wrote.length?h('ul',{},wrote.map(readRow)):empty(own?'Aún no has publicado ningún relato.':'Aún no ha publicado ningún relato.',own&&'Escribir un relato'),
    h('h2',{},'Guardados'),own&&!who.private?h('p',{className:'meta'},'Quien visite tu perfil también ve esta lista.'):'',kept.length?h('ul',{},kept.map(readRow)):empty(own?'Guarda un relato mientras lo lees y aparecerá aquí.':'Aún no ha guardado ningún relato.'),
    own?danger():'');
  draw();
}
function danger(){
  let sure=false;const say=h('p',{className:'meta',role:'status'}),b=h('button',{onclick:async()=>{
    if(Date.now()-new Date(S.user.metadata.lastSignInTime)>4*60e3){say.textContent='Por seguridad, cierra sesión, vuelve a entrar y bórrala en los primeros minutos.';return}
    if(!sure){sure=true;b.textContent='Borrar todo para siempre';say.textContent='Se borrarán tus relatos, borradores, comentarios, guardados y tu cuenta. No se puede deshacer.';return}
    b.disabled=true;say.textContent='Borrando…';try{await deleteAccount()}catch(e){say.textContent=why(e);b.disabled=false}}},'Borrar mi cuenta');
  return h('div',{className:'danger'},S.admin&&h('p',{},h('a',{href:'#moderar'},'Revisar denuncias')),b,say);
}

async function draftsView(alive){
  if(!S.user)return loginView();
  const box=h('div',{},empty('Cargando…'));app.replaceChildren(head('Escribir',h('button',{className:'main',onclick:newDraft},'Nuevo relato')),box);
  const l=(await list(col('users',S.uid,'drafts'))).sort((a,b)=>b.at-a.at);if(!alive())return;
  box.replaceChildren(l.length?h('ul',{},l.map(d=>row(d.title,d.syn,'#d-'+d.id,[d.story?'Publicado':'Borrador',d.tag,words(d.body)+' palabras',day(d.at)].filter(Boolean).join(' · ')))):empty('Tus borradores aparecerán aquí. Solo los ves tú hasta que los publiques.'));
}
function inline(s){return s.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/).map(x=>/^\*\*.+\*\*$/.test(x)?h('strong',{},x.slice(2,-2)):/^\*[^*]+\*$/.test(x)?h('em',{},x.slice(1,-1)):x)}
const lines=s=>s.split('\n').flatMap((l,i)=>i?[h('br'),...inline(l)]:inline(l));
const format=s=>s.trim().split(/\n\s*\n/).filter(Boolean).map(b=>/^---+$/.test(b.trim())?h('hr'):/^#+ [^\n]+$/.test(b)?h('h2',{},inline(b.replace(/^#+ /,''))):/^>/.test(b)?h('blockquote',{},lines(b.replace(/^> ?/gm,''))):h('p',{},lines(b)));

function report(storyId,comment=''){
  const b=h('button',{onclick:()=>{
    if(!S.user)return go('perfil');
    const t=h('textarea',{'aria-label':'Motivo de la denuncia',placeholder:'¿Qué ocurre?',maxLength:500,required:true}),say=h('span',{className:'meta',role:'status'});
    const f=h('form',{className:'ask form',onsubmit:async e=>{e.preventDefault();try{await F.setDoc(ref('reports',newId()),{story:storyId,comment,uid:S.uid,why:t.value.trim(),at:F.serverTimestamp()});f.replaceWith(h('p',{className:'meta'},'Gracias. Revisaremos la denuncia.'))}catch(x){say.textContent=why(x)}}},t,h('div',{className:'bar'},h('button',{className:'main'},'Enviar denuncia'),h('button',{type:'button',onclick:()=>{f.remove();b.hidden=false}},'Cancelar'),say));
    b.hidden=true;(b.closest('li')||b.parentElement).append(f);t.focus()}},'Denunciar');
  return b;
}
function give(t,like){
  const own=t.uid===S.uid,no=gate(),say=h('p',{className:'meta',role:'status'},own?'Soles y lunas que ha recibido tu relato.':no?h('a',{href:'#perfil'},no):'');
  const bs=['sol','luna'].map(k=>{const b=h('button',{disabled:own||!!no,onclick:async()=>{bs.forEach(x=>x[1].disabled=true);say.textContent='';
    try{const n=await toggleLike(t.id,k);t[KINDS[k][2]]+=n[k]?1:-1;like=n}catch(e){say.textContent=why(e)}bs.forEach(x=>x[1].disabled=false);draw()}});return[k,b]});
  const draw=()=>bs.forEach(([k,b])=>{const n=t[KINDS[k][2]],on=!!like?.[k];b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',(own?'':(on?'Quitar ':'Dar ')+(k==='sol'?'un sol, ':'una luna, '))+n+' '+unit(k,n));b.replaceChildren(icon(k),String(n))});
  draw();return h('section',{className:'give','aria-label':'Soles y lunas'},bs.map(x=>x[1]),say);
}
function talk(t,items){
  const ul=h('ul'),title=h('h2'),say=h('span',{className:'meta',role:'status'});
  const box=h('textarea',{id:'comment',placeholder:'Escribe un comentario','aria-label':'Tu comentario',maxLength:1000,oninput:()=>send.disabled=!box.value.trim()});
  const send=h('button',{className:'main',disabled:true,onclick:async()=>{const text=box.value.trim();if(!text)return;send.disabled=true;say.textContent='';
    // El id empieza por la fecha, así Firestore los devuelve en orden.
    const id=newId(),c={on:t.id,uid:S.uid,name:S.me.name,text};
    try{await F.setDoc(ref('comments',id),{...c,at:F.serverTimestamp()});items.push({...c,id,at:Date.now()});box.value='';draw()}catch(e){say.textContent=why(e);send.disabled=false}}},'Comentar');
  const remove=c=>{let sure=false;const b=h('button',{onclick:async()=>{if(!sure){sure=true;b.textContent='¿Borrar?';return}b.disabled=true;try{await F.deleteDoc(ref('comments',c.id));items=items.filter(x=>x!==c);draw()}catch(e){say.textContent=why(e);b.disabled=false}}},'Borrar');return b};
  const draw=()=>{title.textContent=items.length?`Comentarios (${items.length})`:'Comentarios';
    ul.replaceChildren(...items.map(c=>h('li',{},h('div',{className:'meta'},h('a',{href:'#p-'+c.uid},c.name),h('span',{},day(ms(c.at))),h('span',{className:'gap'}),c.uid!==S.uid&&report(t.id,c.id),(c.uid===S.uid||S.admin)&&remove(c)),h('p',{},c.text))))};
  draw();return h('section',{className:'talk'},title,gate()?gateLink():[box,h('div',{className:'send'},send,say)],ul);
}
async function readView(alive,id){
  app.replaceChildren(empty('Cargando…'));
  const[t,kept,like]=await Promise.all([story(id),S.uid?F.getDoc(ref('users',S.uid,'saved',id)):null,S.uid?F.getDoc(ref('stories',id,'likes',S.uid)):null]);
  if(!alive())return;if(!t)return app.replaceChildren(empty('Este relato ya no está disponible.'));
  let on=!!kept?.exists(),end=null,timer=0,shown=false;
  const save=h('button',{onclick:async()=>{if(!S.user)return go('perfil');save.disabled=true;const r=ref('users',S.uid,'saved',id);try{on?await F.deleteDoc(r):await F.setDoc(r,{at:Date.now()});on=!on;mark()}catch{save.textContent='No se pudo guardar'}save.disabled=false}});
  const mark=()=>{save.textContent=on?'Guardado':'Guardar';save.setAttribute('aria-pressed',on)};mark();
  const text=h('div',{className:'text'}),size=d=>{const v=Math.min(28,Math.max(16,ls.get('fs',20)+d));ls.set('fs',v);text.style.setProperty('--fs',v+'px')};size(0);
  const page=(open,...rest)=>app.replaceChildren(h('article',{},h('div',{className:'bar'},h('button',{onclick:()=>go('leer')},'← Volver'),h('span',{className:'gap'}),open&&h('button',{onclick:()=>size(-2),'aria-label':'Letra más pequeña'},'A−'),open&&h('button',{onclick:()=>size(2),'aria-label':'Letra más grande'},'A+'),save),
    h('h1',{},t.title),h('p',{className:'meta'},h('a',{href:'#p-'+t.uid},t.name),' · '+[t.tag,mins(t.words),day(ms(t.at))].join(' · ')),h('p',{className:'syn'},t.syn),...rest));
  const span=()=>end.getBoundingClientRect().top+scrollY-innerHeight;
  const scroll=()=>{if(!end)return;const max=span(),p=max<40?1:Math.min(1,Math.max(0,scrollY/max));prog.style.width=p*100+'%';clearTimeout(timer);timer=setTimeout(()=>{if(alive()){const a=ls.get('pos',{});a[id]=+p.toFixed(3);ls.set('pos',a)}},400)};
  const draw=async()=>{
    if(shown)return;
    const shut=()=>page(false,h('div',{className:'shutbox'},paper(t.when),h('b',{},`Se abre a las ${opens(t)}`),h('span',{className:'meta'},whenText[t.when])));
    if(!isOpen(t))return shut();
    shown=true;page(true,h('p',{className:'meta'},'Abriendo…'));
    const[b,items]=await Promise.all([F.getDoc(ref('texts',id)).catch(e=>{if(e.code!=='permission-denied')throw e}),list(F.query(col('comments'),F.where('on','==',id),F.limit(200)))]);if(!alive())return;
    // El servidor lo niega fuera de horario aunque el reloj del dispositivo diga otra cosa.
    if(!b){shown=false;return shut()}
    text.replaceChildren(...format(b.data()?.body||''));end=give(t,like?.data());
    page(true,text,end,t.uid!==S.uid?h('div',{className:'more',style:'display:block;text-align:center'},report(id)):'',S.admin&&t.uid!==S.uid?adminDrop(id):'',talk(t,items));
    const p=ls.get('pos',{})[id]||0;scrollTo(0,p<.95?p*span():0);scroll();
  };
  await draw();return{tick:()=>draw().catch(()=>{}),scroll};
}
function adminDrop(id){let sure=false;const b=h('button',{onclick:async()=>{if(!sure){sure=true;b.textContent='¿Retirar este relato de otra persona?';return}b.disabled=true;try{await unpublish(id);go('leer')}catch(e){b.textContent=why(e)}}},'Retirar como moderador');return b}
async function modView(alive){
  if(!S.admin)return app.replaceChildren(empty('Esta sección es solo para quien modera.'));
  app.replaceChildren(empty('Cargando…'));const l=await list(F.query(col('reports'),F.orderBy('at','desc'),F.limit(50)));if(!alive())return;
  app.replaceChildren(head('Denuncias'),l.length?h('ul',{},l.map(r=>{const li=h('li',{className:'row'},h('p',{},r.why),h('small',{},(r.comment?'Sobre un comentario':'Sobre el relato')+' · '+day(ms(r.at))),h('div',{className:'bar',style:'margin:4px -10px'},h('button',{onclick:()=>go('t-'+r.story)},'Ver'),r.comment&&h('button',{onclick:async e=>{const b=e.currentTarget;try{await F.deleteDoc(ref('comments',r.comment));b.textContent='Comentario borrado'}catch(x){b.textContent=why(x)}}},'Borrar comentario'),h('button',{onclick:async()=>{await F.deleteDoc(ref('reports',r.id));li.remove()}},'Archivar')));return li})):empty('No hay denuncias pendientes.'));
}

async function editView(alive,id){
  if(!S.user)return loginView();
  app.replaceChildren(empty('Cargando…'));
  let src=S.fresh?.id===id?S.fresh:null;if(!src){const s=await F.getDoc(ref('users',S.uid,'drafts',id));if(s.exists())src={...s.data(),id}}
  if(!alive())return;if(!src)return app.replaceChildren(empty('Este borrador ya no existe.'));
  const uid=S.uid,d={title:'',syn:'',body:'',tag:'',when:'',story:null,pubEdit:0,...src};let dirty=false,saving=null,timer=0,busy=false;
  document.body.classList.add('writing');
  const put=()=>{const{id:_,...data}=d,w=F.setDoc(ref('users',uid,'drafts',id),data);return Promise.race([w,new Promise((_,no)=>setTimeout(()=>no('slow'),12000))])};
  const say=h('p',{id:'say',className:'meta',role:'status'}),count=h('span',{className:'meta'});
  const grow=e=>{const y=scrollY;e.style.height='auto';e.style.height=e.scrollHeight+'px';scrollTo(0,y)};
  const title=h('textarea',{id:'title',rows:1,placeholder:'Título','aria-label':'Título',value:d.title,maxLength:200});
  const syn=h('textarea',{id:'syn',rows:1,placeholder:'Sinopsis: de qué trata, en pocas líneas','aria-label':'Sinopsis',value:d.syn,maxLength:400});
  const body=h('textarea',{id:'body',placeholder:'Empieza tu relato…','aria-label':'Relato',value:d.body,spellcheck:true});
  const pub=h('button',{className:'main'}),off=h('button',{},'Retirar'),del=h('button',{},'Borrar'),look=h('button',{'aria-pressed':'false'},'Vista previa'),sheet=h('div',{className:'text',hidden:true});
  const ui=()=>{const n=words(d.body),max=LIMIT[d.tag];count.textContent=max?`${n} de ${max} palabras`:n+(n===1?' palabra':' palabras');count.classList.toggle('over',n>(max||LIMIT.Largo));
    const changed=d.story&&d.at>d.pubEdit;pub.textContent=d.story?(changed?'Publicar cambios':'Publicado'):'Publicar';pub.disabled=busy||!!(d.story&&!changed);off.hidden=!d.story;off.disabled=del.disabled=busy};
  // Una sola escritura a la vez; lo escrito mientras tanto se guarda después.
  const flush=()=>{clearTimeout(timer);return saving||=(async()=>{while(dirty){dirty=false;say.textContent='Guardando…';
    try{if(d.body.length>4e5)throw'big';await put();if(!dirty)say.textContent='Guardado'}
    catch(e){dirty=true;say.textContent=e==='big'?'El relato es demasiado largo para guardarse.':e==='slow'?'Sin conexión. No cierres la página: se volverá a intentar.':why(e);if(e!=='big'&&S.uid===uid)timer=setTimeout(flush,8000);break}}})().finally(()=>saving=null)};
  const edit=()=>{d.title=title.value.replace(/\n/g,' ');d.syn=syn.value;d.body=body.value;d.at=Date.now();dirty=true;ui();clearTimeout(timer);timer=setTimeout(flush,2500)};
  title.oninput=()=>{edit();grow(title)};syn.oninput=()=>{edit();grow(syn)};body.oninput=()=>{edit();grow(body);document.body.classList.add('typing')};
  title.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();syn.focus()}};syn.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();body.focus()}};
  const wrap=m=>{const a=body.selectionStart,b=body.selectionEnd,s=body.value.slice(a,b);body.focus();body.setRangeText(m+s+m,a,b,'end');body.setSelectionRange(a+m.length,b+m.length);edit();grow(body)};
  body.onkeydown=e=>{if(!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();if(k==='i'||k==='b'){e.preventDefault();wrap(k==='i'?'*':'**')}};
  const act=async(msg,f)=>{busy=true;ui();try{await flush();if(dirty)throw 0;await f();say.textContent=msg}catch(e){say.textContent=why(e)}busy=false;ui()};
  pub.onclick=()=>{
    if(gate()){say.replaceChildren(h('a',{href:'#perfil'},gate()));return}
    const miss=[!d.title.trim()&&'el título',!d.syn.trim()&&'la sinopsis',!words(d.body)&&'el relato',!d.tag&&'elegir Corto o Largo',!d.when&&'elegir Día o Noche'].filter(Boolean);
    if(miss.length){say.textContent='Para publicar falta '+new Intl.ListFormat('es').format(miss)+'.';return}
    const n=words(d.body),max=LIMIT[d.tag];
    if(n>max){say.textContent=`Un relato ${d.tag.toLowerCase()} admite hasta ${max} palabras y este tiene ${n}. ${d.tag==='Corto'&&n<=LIMIT.Largo?'Recórtalo o márcalo como Largo.':'Recórtalo para publicarlo.'}`;return}
    act(`Publicado como ${S.me.name}. ${whenText[d.when]}.`,async()=>{const seen=d.at;d.story=await publish({...d});d.pubEdit=seen;await put()})};
  const twice=(b,label,ask,f)=>{let t=0;b.onclick=()=>{if(!t){b.textContent=ask();t=setTimeout(()=>{t=0;b.textContent=label},5000);return}clearTimeout(t);t=0;b.textContent=label;f()}};
  twice(off,'Retirar',()=>'¿Retirar? Pierde soles, lunas y comentarios',()=>act('Retirado. Vuelve a ser un borrador privado.',async()=>{await unpublish(d.story);d.story=null;await put()}));
  twice(del,'Borrar',()=>d.story?'¿Borrar y retirar?':'¿Borrar del todo?',async()=>{clearTimeout(timer);busy=true;ui();dirty=false;await saving;try{if(d.story)await unpublish(d.story);await F.deleteDoc(ref('users',uid,'drafts',id));dirty=false;S.fresh=null;go('escribir')}catch(e){say.textContent=why(e);busy=false;ui()}});
  look.onclick=()=>{const on=sheet.hidden;sheet.hidden=!on;body.hidden=on;look.setAttribute('aria-pressed',on);look.textContent=on?'Seguir escribiendo':'Vista previa';if(on)sheet.replaceChildren(...format(d.body));else{grow(body);body.focus()}};
  const tool=(l,m)=>h('button',{onclick:()=>{if(!body.hidden)wrap(m)}},l);
  app.replaceChildren(h('div',{className:'ed'},h('div',{className:'bar quiet'},h('button',{onclick:()=>go('escribir')},'← Mis relatos'),h('span',{className:'gap'}),tool('Cursiva','*'),tool('Negrita','**'),look),title,syn,body,sheet,
    h('div',{className:'bar foot quiet'},choice('tag','Extensión',[['Corto','Corto'],['Largo','Largo']],d.tag,v=>{d.tag=v;edit()}),choice('when','Disponible',[['dia','Día'],['noche','Noche']],d.when,v=>{d.when=v;edit()}),count,h('span',{className:'gap'}),del,off,pub,say)));
  const all=()=>{grow(title);grow(syn);if(!body.hidden)grow(body)};all();ui();(d.body?body:title).focus({preventScroll:true});document.fonts?.ready.then(all);
  return{grow:all,close:()=>{S.fresh={...d};return flush()},flush,dirty:()=>dirty||!!saving};
}

const pages={
normas:['Normas',[['Escribe lo tuyo','Publica solo relatos que hayas escrito tú o que tengas permiso para compartir. Conservas todos los derechos sobre tus textos.'],['Cuida a los demás','No se admiten el acoso, las amenazas, el odio contra personas o grupos, ni la publicación de datos privados de nadie.'],['Lo que nunca se admite','Cualquier contenido sexual con menores, la incitación a la violencia y todo lo que sea ilegal.'],['Si algo va mal','Usa «Denunciar» en el relato o el comentario. Quien modera puede retirar contenido que incumpla estas normas.']]],
privacidad:['Privacidad',[['Qué se guarda','Tu correo, para que puedas entrar. Tu nombre de usuario, tus relatos, borradores, comentarios, guardados, soles y lunas, y las denuncias que envíes. Si entras con Google, también el nombre y la foto de esa cuenta, que no se muestran a nadie.'],['Quién lo ve','Tu nombre de usuario, tus relatos publicados y tus comentarios son públicos. Los guardados se ven en tu perfil salvo que lo hagas privado. Tu correo no se muestra a otros lectores. Los borradores tampoco, aunque quien administra la app podría acceder a ellos desde la base de datos.'],['Dónde está','En Firebase, un servicio de Google. La página se sirve desde GitHub y las tipografías desde Google Fonts, que reciben tu dirección IP al cargarla. No hay publicidad ni analítica.'],['Cómo borrarlo','En Perfil, «Borrar mi cuenta» elimina tu cuenta, relatos, borradores, comentarios y guardados. Los soles y lunas que diste quedan sin tu nombre, y las denuncias que enviaste se conservan hasta que se revisan.']]]};
const pageView=k=>app.replaceChildren(head(pages[k][0]),h('div',{className:'prose'},pages[k][1].map(([a,b])=>[h('h2',{},a),h('p',{},b)])));

// ---------- rutas
let view=null,turn=0;
async function route(){
  const me=++turn,alive=()=>me===turn,x=location.hash.slice(1)||'leer';
  const closing=view?.close?.();view=null;scrollTo(0,0);prog.style.width=0;document.body.classList.remove('writing','typing');
  const tab=x.startsWith('d-')?'escribir':['leer','destacados','escribir','perfil'].includes(x)?x:x.startsWith('t-')?'leer':'';
  document.querySelectorAll('nav a:not(.logo)').forEach(a=>a.hash==='#'+tab?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  try{
    if(x==='escribir')await closing;if(!alive())return;
    const v=await(x.startsWith('t-')?readView(alive,x.slice(2)):x.startsWith('d-')?editView(alive,x.slice(2)):x.startsWith('p-')?profileView(alive,x.slice(2)):x==='escribir'?draftsView(alive):x==='destacados'?topsView(alive):x==='perfil'?profileView(alive):x==='moderar'?modView(alive):pages[x]?pageView(x):listView(alive));
    if(alive())view=v;
  }catch(e){console.error(e);if(alive())app.replaceChildren(empty(why(e),'Reintentar',route))}
}
addEventListener('hashchange',route);
addEventListener('scroll',()=>view?.scroll?.(),{passive:true});
let width=innerWidth;addEventListener('resize',()=>{if(innerWidth!==width){width=innerWidth;view?.grow?.()}});
for(const e of['pointermove','pointerdown'])addEventListener(e,()=>document.body.classList.remove('typing'),{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)view?.flush?.()});
addEventListener('beforeunload',e=>{if(view?.dirty?.()){view.flush();e.preventDefault()}});
// Abre y cierra los relatos al cambiar de día a noche.
let now=phase();setInterval(()=>{if(phase()!==now){now=phase();view?.tick?.()}},20000);

A.onAuthStateChanged(auth,async u=>{
  S.user=u;S.uid=u?.uid??null;S.me=null;S.admin=false;S.fresh=null;
  if(u)try{const[p,a]=await Promise.all([F.getDoc(ref('users',u.uid)),F.getDoc(ref('admins',u.uid))]);if(S.uid!==u.uid)return;S.me=p.exists()?p.data():null;S.admin=a.exists()}catch(e){console.error(e);return app.replaceChildren(empty(why(e),'Reintentar',()=>location.reload()))}
  route();
});
