const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const regions=new Intl.DisplayNames('zh-CN',{type:'region'}),SHORT={HK:'香港',MO:'澳门',TW:'台湾'},CONT={AS:'亚洲',EU:'欧洲',NA:'北美洲',SA:'南美洲',AF:'非洲',OC:'大洋洲',AN:'南极洲'};
const cname=c=>{try{return SHORT[c]||regions.of(c)}catch{return c||'未知'}};
const APS=new Map(AIRPORTS.map(([iata,en,mun,cc,k,lat,lon,zh,zn])=>[iata,{iata,en,mun,cc,k,lat,lon,city:zh||mun||en,name:zn||en}]));
const today=(add=0)=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4+add*864e5).toISOString().slice(0,10)};
// 日期可以是将来的：晚于今天的算“待出发”，到了那天自动计入里程。航司最多提前一年左右卖票，再远多半是填错了
const AHEAD=400,FAR='日期太远了，检查一下年份。',okDate=d=>d===''||(/^\d{4}-\d\d-\d\d$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=today(AHEAD)),isSoon=f=>f.date>today(),daysTo=d=>Math.round((Date.parse(d)-Date.parse(today()))/864e5),wait=d=>{const n=daysTo(d);return n===1?'明天出发':n===2?'后天出发':`还有 ${n} 天`};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const SKINS={ember:'余烬橙',aurora:'极光绿',violet:'暮光紫',solar:'日冕金'};

/* ---------- 存储 ---------- */
const KEY='candy-routes',ACCT=KEY+'-account',cloudOn=!!(window.CLOUD?.url&&CLOUD.key&&window.supabase);
const okImg=s=>typeof s==='string'&&s.length<=5e5&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
function clean(d){ // 本地数据与导入文件都走这里，只留合法字段
 d=d&&typeof d==='object'?d:{};
 const ids=new Set(),keep=id=>{if(typeof id!=='string'||!/^[a-z0-9-]{6,40}$/.test(id)||ids.has(id))id=uid();ids.add(id);return id};
 return{nick:String(d.nick||'').slice(0,12).replace(/[\ud800-\udbff]$/,'')||'旅行者',skin:SKINS[d.skin]?d.skin:'ember',avatar:okImg(d.avatar)?d.avatar:'',
  flights:(Array.isArray(d.flights)?d.flights:[]).filter(f=>f&&APS.has(f.from)&&APS.has(f.to)&&f.from!==f.to).map(f=>({id:keep(f.id),no:String(f.no||'').slice(0,12),date:okDate(f.date||'')?f.date||'':'',from:f.from,to:f.to,min:Math.max(1,Math.min(6000,Math.round(+f.min)||est(f.from,f.to,f.mode))),mode:f.mode==='train'?'train':'plane',demo:!!f.demo}))};
}
function est(a,b,mode){const d=distKm(APS.get(a),APS.get(b));return Math.round(mode==='train'?d*1.25/220*60+10:d/830*60+24)}
// 没登录用 KEY，登录后每个账号各存一份。synced 是上次和云端一致的内容，见 cloud.js
let cloud=null,acct=null,db,synced;if(cloudOn)try{const a=JSON.parse(localStorage.getItem(ACCT));if(typeof a?.id==='string')acct=a}catch{}
const storeKey=()=>acct?KEY+':'+acct.id:KEY;
function load(){let raw=null;try{raw=JSON.parse(localStorage.getItem(storeKey()))}catch{}db=clean(raw);synced=clean(raw?.synced)}
function persist(){try{localStorage.setItem(storeKey(),JSON.stringify(acct?{...db,synced}:db));return true}catch{toast('浏览器存储空间满了，这次改动没有保存。可以换一张小一点的头像。');return false}}
function save(){const ok=persist();if(ok)cloud?.changed();return ok}
load();

/* ---------- 状态 ---------- */
let year='all',mode='plane',globe=true,view=null,hits=[],focus=null,play=null,shown=[],soon=[],shoot=new Map(),tween=null,idleAt=0,sway=null;
const cv=$('map'),ctx=cv.getContext('2d'),calm=matchMedia('(prefers-reduced-motion:reduce)');
const word=()=>mode==='train'?'乘车':'飞行';
const full=f=>({...f,from:APS.get(f.from),to:APS.get(f.to),km:distKm(APS.get(f.from),APS.get(f.to))});
const byDate=(a,b)=>(a.date||'0').localeCompare(b.date||'0');
// 只记了日期没记时刻，同一天的几程按“上一程到哪、下一程从哪走”接起来
function inOrder(l){
 l=[...l].sort(byDate);const out=[],city=a=>a.cc+a.city;
 for(let i=0;i<l.length;){let j=i;while(j<l.length&&l[j].date===l[i].date)j++;const day=l.slice(i,j);i=j;if(!day[0].date){out.push(...day);continue}
  while(day.length){const at=out.length?city(out.at(-1).to):'';let k=day.findIndex(f=>city(f.from)===at);if(k<0)k=day.findIndex(f=>!day.some(g=>g!==f&&city(g.to)===city(f.from)));out.push(...day.splice(Math.max(0,k),1))}}
 return out}
let pal;const colors=()=>pal??=(()=>{const s=getComputedStyle(document.body);return Object.fromEntries(['bg','ink','soft','hair','land','coast','dot','acc','acc2','panel'].map(k=>[k,s.getPropertyValue('--'+k).trim()]))})();
function setSkin(){document.body.dataset.skin=db.skin;pal=null;baseKey='';draw()}
function count(list,key,label){const m=new Map();list.forEach(x=>{const k=key(x);if(!m.has(k))m.set(k,{label:label(x),n:0});m.get(k).n++});return[...m.values()].sort((a,b)=>b.n-a.n)}
let scene={routes:[],airports:[]},visited=new Set();
// 数字滚动到位
function roll(id,to,fmt){const el=$(id),from=el._v||0;cancelAnimationFrame(el._r);el._v=to;if(calm.matches||document.hidden||from===to)return el.innerHTML=fmt(to);const t0=performance.now();
 const f=n=>{const p=Math.min(1,(n-t0)/1100);el.innerHTML=fmt(from+(to-from)*(1-(1-p)**4));if(p<1)el._r=requestAnimationFrame(f)};el.innerHTML=fmt(from);el._r=requestAnimationFrame(f)}

function refresh(refit=true,fresh=[]){
 stopPlay();focus=null;$('tip').hidden=true;
 const every=db.flights.filter(f=>f.mode===mode),inMode=every.filter(f=>!isSoon(f)),ys=[...new Set(inMode.map(f=>f.date.slice(0,4)).filter(Boolean))].sort().reverse(),tr=mode==='train';
 if(year!=='all'&&!ys.includes(year))year='all';
 $('years').innerHTML=['all',...ys].map(y=>`<button data-y="${y}" aria-pressed="${y===year}">${y==='all'?'全部':y}</button>`).join('');
 shown=inOrder(inMode.filter(f=>year==='all'||f.date.startsWith(year)).map(full));
 soon=year==='all'?inOrder(every.filter(isSoon).map(full)):[];
 const ends=shown.flatMap(f=>[f.from,f.to]),apm=new Map();ends.forEach(a=>apm.set(a.iata,{a,n:(apm.get(a.iata)?.n||0)+1}));
 visited=new Set(ends.map(a=>a.cc));lightUp(visited);
 // 待出发的画成虚线，不算到访
 soon.forEach(f=>[f.from,f.to].forEach(a=>{if(!apm.has(a.iata))apm.set(a.iata,{a,n:0})}));
 scene={routes:buildRoutes(soon).map(r=>({...r,k:'~'+r.k,hot:0,soon:true})).concat(buildRoutes(shown)),airports:[...apm.values()].sort((a,b)=>b.n-a.n)};
 shoot=new Map();const t0=performance.now()+(refit?700:0);let i=0;if(!calm.matches)[...shown,...soon].filter(f=>fresh.includes(f.id)).forEach(f=>{const k=(isSoon(f)?'~':'')+f.from.iata+'>'+f.to.iata;if(!shoot.has(k))shoot.set(k,t0+i++*140)});
 const km=shown.reduce((s,f)=>s+f.km,0),min=shown.reduce((s,f)=>s+f.min,0),laps=km/40075;
 roll('km',km,v=>`${Math.round(v).toLocaleString('en-US')}<small>km</small>`);roll('hr',min,v=>`${v/60|0}<small>时</small>${Math.round(v)%60}<small>分</small>`);roll('ct',shown.length,v=>`${Math.round(v)}<small>次</small>`);roll('laps',laps,v=>v.toFixed(2));
 $('gfg').style.width=(laps?Math.max(2,laps%1*100):0)+'%';
 $('lKm').textContent=word()+'里程';$('lHr').textContent=word()+'时长';$('lCt').textContent=word()+'次数';
 if(document.activeElement!==$('nick'))$('nick').value=db.nick;$('avatar').innerHTML=db.avatar?`<img src="${db.avatar}" alt="">`:esc([...db.nick][0]);
 const cc=a=>a.cc+a.city;
 const groups={cont:['大洲',count(ends,a=>a.k,a=>CONT[a.k]||a.k)],country:['国家/地区',count(ends,a=>a.cc,a=>cname(a.cc))],city:['城市',count(ends,cc,a=>a.city)],
  airport:tr?['站点',count(ends,cc,a=>a.city)]:['机场',count(ends,a=>a.iata,a=>`${a.name} ${a.iata}`)],route:[tr?'线路':'航线',count(shown,f=>f.from.iata+f.to.iata,f=>`${f.from.city} → ${f.to.city}`)]};
 $('tiles').innerHTML=Object.entries(groups).map(([k,[t,l]])=>`<button class="tile" data-k="${k}"><span>${t}</span><em>${l[0]?'最多 '+esc(l[0].label):'暂无'}</em><b>${l.length}</b></button>`).join('');
 $('tiles').onclick=e=>{const b=e.target.closest('.tile');if(b)rankDlg(...groups[b.dataset.k])};
 const ft=shown.find(f=>f.date);$('first').hidden=!ft;
 if(ft){$('first').innerHTML=`记录里的第一程，${ft.date.replaceAll('-','.')}<b>${esc(ft.from.city)} → ${esc(ft.to.city)}</b>`;$('first').onclick=()=>{focusFlight(ft);toMap()}}
 const nx=soon[0];$('next').hidden=!nx;if(nx){$('next').innerHTML=`<span>下一程　${esc(nx.from.city)} → ${esc(nx.to.city)}</span><b>${wait(nx.date)}</b>`;$('next').onclick=()=>{focusFlight(nx);toMap()}}
 $('logTitle').textContent=tr?'火车记录':'航班记录';$('addTitle').textContent=tr?'车次':'航班号';$('fno').placeholder=tr?'G1234':'3U3935';
 $('btnMode').textContent=tr?'切换为飞机':'切换为火车';$('btnAdd').textContent=tr?'选择起终点':'生成航线';$('btnAddOpen').setAttribute('aria-label',tr?'添加火车':'添加航班');$('addHead').textContent=tr?'添加火车':'添加航班';$('btnBatch').hidden=$('btnManual').hidden=$('btnPhoto').hidden=tr;
 $('btn3d').textContent=globe?'平面地图':'3D 地球';
 paintList();if(typeof review!=='undefined')review.label();
 $('empty').hidden=!!(shown.length+soon.length);$('btnDemo').hidden=tr;$('empty').firstElementChild.textContent=tr?'输入车次，记录第一段铁路':'输入第一个航班号，航线会从这里升起';
 if(refit||!view)fit();else draw();
}
/* ---------- 航班记录：按月份分组的登机牌 ---------- */
const small=matchMedia('(max-width:1000px)'),WEEK='日一二三四五六',FEW=6;let picked='',allShown=false;
function paintList(){
 const all=[...shown].reverse(),list=small.matches&&!allShown&&all.length>FEW+2?all.slice(0,FEW):all,n=new Map();all.forEach(f=>{const m=f.date.slice(0,7);n.set(m,(n.get(m)||0)+1)});let last=null;
 const port=f=>a=>`<span class="port"><b>${esc(f.mode==='train'?a.city:a.iata)}</b>${f.mode==='train'?'':`<small>${esc(a.city)}</small>`}</span>`,weekday=f=>f.date?'周'+WEEK[new Date(f.date).getUTCDay()]:'';
 const card=(f,stub,no)=>{const on=f.id===picked,late=isSoon(f);return`<li class="pass${on?' on':''}${late?' soon':''}"><button data-f="${f.id}" aria-expanded="${on}" aria-label="${esc(`${f.from.city}到${f.to.city}，${f.no||'未填编号'}，${f.date||'日期未填'}${late?'，'+wait(f.date):''}`)}"><span class="trip">${port(f)(f.from)}<i class="hop"></i>${port(f)(f.to)}</span><span class="stub">${stub}</span><span class="no">${esc(f.no||'未填编号')}　${no}</span></button>${on?`<div class="acts">${small.matches?`<button class="link" data-m="${f.id}">看航线</button>`:''}<button class="link" data-r="${f.id}">调换方向</button><button class="link" data-e="${f.id}">编辑</button></div>`:''}</li>`};
 const head=(t,k)=>`<li class="month"><h3>${t}</h3><span>${k} 趟</span></li>`;
 $('list').innerHTML=(soon.length?head('待出发',soon.length)+soon.map(f=>card(f,`<b>${daysTo(f.date)}</b><small>天后</small>`,`${f.date.slice(0,4)===today().slice(0,4)?'':f.date.slice(0,4)+' 年 '}${+f.date.slice(5,7)} 月 ${+f.date.slice(8)} 日 ${weekday(f)}`)).join(''):'')
  +list.map(f=>{const m=f.date.slice(0,7),h=m===last?'':head(m?`${m.slice(0,4)} 年 ${+m.slice(5)} 月`:'日期未填',n.get(m));last=m;return h+card(f,`<b>${f.date?+f.date.slice(8):'–'}</b><small>${weekday(f)}</small>`,`${Math.round(f.km).toLocaleString('en-US')} km`)}).join('')
  +(list.length<all.length?`<li><button class="btn" id="more">看全部 ${all.length} 趟</button></li>`:'')||'<li class="none">还没有记录</li>'}
small.addEventListener('change',()=>{placeForm();paintList()});

/* ---------- 镜头与绘制循环 ---------- */
function size(){const r=cv.getBoundingClientRect();return[r.width,r.height]}
const pads=W=>innerWidth>1000?[Math.min(350,W*.3),110]:[46,60];
const target=a=>{const[W,H]=size(),p=pads(W);return globe?fitGlobe(a,W,H,...p,innerWidth>1000?1.6:1.85):fitFlat(a,W,H,...p)};
let spin=null; // 松手后的惯性
function touch(){spin=null;tween=null;sway=null;idleAt=performance.now()}
function fly(to,dur=1100){spin=null;sway=null;if(!view||calm.matches||('r'in to)!==('r'in view)){view=to;tween=null}else tween={a:{...view},b:to,t0:performance.now(),dur};draw()}
function fit(){fly(target(scene.airports.map(x=>x.a)))}
function camera(now){
 if(tween){const p=Math.min(1,(now-tween.t0)/tween.dur),e=p<.5?4*p**3:1-(-2*p+2)**3/2,{a,b}=tween,mix=(x,y)=>x+(y-x)*e,near=(d,m)=>((d+m/2)%m+m)%m-m/2;
  view='r'in b?{lon:a.lon+near(b.lon-a.lon,360)*e,lat:mix(a.lat,b.lat),r:a.r*(b.r/a.r)**e}:{x:(a.x+near(b.x-a.x,1)*e+1)%1,y:mix(a.y,b.y),k:a.k*(b.k/a.k)**e};
  if(p>=1){tween=null;idleAt=now}}
 else if(spin){const dt=Math.min(50,now-spin.t),k=Math.exp(-dt/320),{x,y}=spin;spin.t=now;slide(x*dt,y*dt);spin.x*=k;spin.y*=k;idleAt=now;if(Math.hypot(spin.x,spin.y)<.012)spin=null}
 else if(globe&&!calm.matches&&!focus&&!play&&!ptr.size&&now-idleAt>1500){ // 围绕航线缓慢摆动，不会转到背面看不见
  sway??={lon:view.lon,t:now};view={...view,lon:sway.lon+11*Math.sin((now-sway.t)/8000)}}
}
let queued=false,onScreen=true,baseKey='';const base=document.createElement('canvas');
function draw(){if(queued)return;queued=true;requestAnimationFrame(now=>{queued=false;if(!view)return;camera(now);
 const[W,H]=size(),d=Math.min(2,devicePixelRatio||1,Math.max(1,Math.sqrt(4e6/(W*H)))),pw=Math.round(W*d),ph=Math.round(H*d);if(!pw||!ph)return;
 if(cv.width!==pw||cv.height!==ph){cv.width=base.width=pw;cv.height=base.height=ph;baseKey=''}
 const o={W,H,d,view,globe,...scene,colors:colors(),focus,play,shoot,now,still:calm.matches,base},key=JSON.stringify([view,globe,W,H,db.skin,litKey]);
 if(key!==baseKey){baseKey=key;const g=base.getContext('2d');g.setTransform(d,0,0,d,0,0);drawBase(g,o)}
 ctx.setTransform(d,0,0,d,0,0);hits=drawMap(ctx,o);if(!calm.matches&&onScreen&&!document.hidden&&!$('rev').open)draw()})}
new IntersectionObserver(e=>{onScreen=e.at(-1).isIntersecting;if(onScreen)draw()}).observe(cv);
document.addEventListener('visibilitychange',()=>draw());calm.addEventListener('change',()=>draw());
new ResizeObserver(()=>{if(view){tween=null;sway=null;view=target(scene.airports.map(x=>x.a));draw()}}).observe($('mapcard'));

/* ---------- 地图交互 ---------- */
const ptr=new Map();let moved=0,trail=[];
function zoom(f,x,y){touch();const[W,H]=size();x??=W/2;y??=H/2;if(globe)view={...view,r:Math.max(90,Math.min(4000,view.r*f))};else{const k=Math.max(W*.4,Math.min(60000,view.k*f)),q=1/view.k-1/k;view={x:(view.x+(x-W/2)*q+1)%1,y:view.y+(y-H/2)*q,k}}draw()}
function pan(dx,dy){touch();slide(dx,dy);draw()}
function slide(dx,dy){view=globe?{...view,lon:view.lon-dx/view.r/RAD,lat:Math.max(-85,Math.min(85,view.lat+dy/view.r/RAD))}:{...view,x:((view.x-dx/view.k)%1+1)%1,y:Math.max(.05,Math.min(.95,view.y-dy/view.k))}}
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptr.set(e.pointerId,[e.offsetX,e.offsetY]);if(ptr.size===1)moved=0;trail=[];touch()});
cv.addEventListener('pointermove',e=>{const p=ptr.get(e.pointerId);if(!p)return;const dx=e.offsetX-p[0],dy=e.offsetY-p[1],o=[...ptr].find(([i])=>i!==e.pointerId)?.[1];moved+=Math.abs(dx)+Math.abs(dy);
 if(o){const a=Math.hypot(p[0]-o[0],p[1]-o[1]),b=Math.hypot(e.offsetX-o[0],e.offsetY-o[1]);if(a>5)zoom(b/a,(o[0]+e.offsetX)/2,(o[1]+e.offsetY)/2)}else{pan(dx,dy);trail.push([e.timeStamp,dx,dy]);if(trail.length>12)trail.shift()}ptr.set(e.pointerId,[e.offsetX,e.offsetY])});
cv.addEventListener('pointerup',e=>{const tap=ptr.size===1&&moved<8;ptr.delete(e.pointerId);touch();
 if(!tap&&!ptr.size&&!calm.matches){const r=trail.filter(x=>e.timeStamp-x[0]<90),dt=r.length>1?e.timeStamp-r[0][0]:0;trail=[];if(dt>0){const c=i=>Math.max(-3,Math.min(3,r.slice(1).reduce((s,x)=>s+x[i],0)/dt)),x=c(1),y=c(2);if(Math.hypot(x,y)>.05){spin={x,y,t:performance.now()};draw()}}}
 if(!tap||play)return;
 const h=hits.find(h=>Math.hypot(h.x-e.offsetX,h.y-e.offsetY)<20);
 if(h){focus=r=>r.from.iata===h.a.iata||r.to.iata===h.a.iata;tip(`${mode==='train'?h.a.city:h.a.name+' '+h.a.iata}，${h.n?`到访 ${h.n} 次`:'还没去过'}`)}else{focus=null;$('tip').hidden=true}draw()});
cv.addEventListener('pointercancel',e=>ptr.delete(e.pointerId));
// 触控板双指滑动转地球，捏合或 ⌘/Ctrl 滚动缩放。页面本身能上下滚时，只有横着滑才转，竖着滑留给页面
let wheelAt=0,wheelMap=false;
cv.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey){const u=e.deltaMode?16:1,x=e.deltaX*u,y=e.deltaY*u;if(e.timeStamp-wheelAt>180)wheelMap=document.documentElement.scrollHeight<=innerHeight+1||Math.abs(x)>Math.abs(y);wheelAt=e.timeStamp;if(wheelMap){e.preventDefault();pan(-x,-y)}return}
 e.preventDefault();zoom(Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*.008),e.offsetX,e.offsetY)},{passive:false});
cv.addEventListener('keydown',e=>{const m={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]}[e.key];if(e.key==='+'||e.key==='=')zoom(1.3);else if(e.key==='-')zoom(.77);else if(m)pan(...m);else return;e.preventDefault()});
const tip=s=>{$('tip').textContent=s;$('tip').hidden=false};
function focusFlight(f){stopPlay();focus=r=>r.from.iata===f.from.iata&&r.to.iata===f.to.iata;fly(target([f.from,f.to]));tip(`${f.no?f.no+'　':''}${f.from.city} → ${f.to.city}　${Math.round(f.km)} km　${isSoon(f)?wait(f.date):`约 ${f.min/60|0} 时 ${f.min%60} 分`}`)}
$('zin').onclick=()=>zoom(1.4);$('zout').onclick=()=>zoom(1/1.4);$('zfit').onclick=()=>{focus=null;$('tip').hidden=true;fit()};
$('btn3d').onclick=()=>{globe=!globe;$('btn3d').textContent=globe?'平面地图':'3D 地球';fit()};
$('btnMode').onclick=()=>{mode=mode==='plane'?'train':'plane';year='all';$('msg').textContent='';refresh(true)};
$('years').onclick=e=>{const y=e.target.dataset.y;if(y){year=y;refresh()}};

/* ---------- 回放 ---------- */
let raf=0;
function stopPlay(){cancelAnimationFrame(raf);play=null;$('btnPlay').textContent='回放旅程';$('btnPlay').setAttribute('aria-pressed',false)}
$('btnPlay').onclick=()=>{
 if(play){stopPlay();$('tip').hidden=true;return draw()}
 if(!shown.length)return toast(soon.length?'还没有飞过的行程，飞完再来回放':'先添加一段行程，才能回放');
 if(small.matches)toMap();focus=null;shoot.clear();fit();play={done:new Set(),r:null,t:0};$('btnPlay').textContent='停止回放';$('btnPlay').setAttribute('aria-pressed',true);
 const fs=shown,dur=Math.max(700,Math.min(1500,24000/fs.length));let i=0,t0=performance.now()+900;
 const step=now=>{const f=fs[i],t=Math.max(0,Math.min(1,(now-t0)/dur));play.r={from:f.from,to:f.to};play.t=t<.5?2*t*t:1-(-2*t+2)**2/2;tip(`${i+1}/${fs.length}　${f.date||'日期未填'}　${f.from.city} → ${f.to.city}`);
  if(t>=1){play.done.add(f.from.iata+'>'+f.to.iata);i++;t0=now;if(i>=fs.length){stopPlay();draw();return}}
  draw();raf=requestAnimationFrame(step)};raf=requestAnimationFrame(step);
};

/* ---------- 弹窗与提示 ---------- */
const dlg=$('dlg'),addDlg=$('addDlg');
// 手机上“添加航班”收在底部弹出的面板里，电脑上固定在左栏
const toMap=()=>$('mapcard').scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'center'});
function placeForm(){if(small.matches)$('addSlot').append($('addForm'));else{closeAdd();document.querySelector('.left').prepend($('addForm'))}}
function closeAdd(){if(addDlg.open)addDlg.close()}
$('btnAddOpen').onclick=()=>addDlg.showModal();$('addClose').onclick=closeAdd;addDlg.addEventListener('click',e=>{if(e.target===addDlg)closeAdd()});
$('btnMore').onclick=()=>{open(`<h2>更多</h2><div class="menu">${['btn3d','btnMode','zfit','btnSkin','btnData'].map(k=>`<button class="btn" type="button" data-go="${k}">${{zfit:'地图回到全览',btnData:'备份与恢复'}[k]||esc($(k).textContent)}</button>`).join('')}</div><div class="dlg-act">${closeBtn}</div>`);$('dlgBody').querySelector('.menu').onclick=e=>{const k=e.target.dataset.go;if(k){dlg.close();$(k).click();if(small.matches&&(k==='btn3d'||k==='zfit'))toMap()}}};
function open(html){closeAdd();$('dlgBody').innerHTML=html;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
dlg.addEventListener('click',e=>{if(e.target===dlg||e.target.closest('[data-close]'))dlg.close()});
dlg.addEventListener('close',()=>document.body.append($('toast')));
let tt;function toast(s,undo,flip){clearTimeout(tt);(dlg.open?dlg:document.body).append($('toast'));$('toast').innerHTML=`<span>${esc(s)}</span>`;if(undo){const b=document.createElement('button');b.textContent='撤销';b.onclick=()=>{undo();$('toast').hidden=true};$('toast').append(b)}if(flip){const b=document.createElement('button');b.textContent='方向反了';b.onclick=()=>{$('toast').hidden=true;flip()};$('toast').append(b)}$('toast').hidden=false;tt=setTimeout(()=>$('toast').hidden=true,undo?7000:4500)}
const closeBtn='<button class="btn" data-close type="button">关闭</button>';
function rankDlg(t,l){const m=l[0]?.n||1;open(`<h2>${t}（${l.length}）</h2><ol class="rank">${l.map(x=>`<li><span>${esc(x.label)}</span><span>${x.n} 次</span><i style="width:${x.n/m*100}%"></i></li>`).join('')||'<li>还没有记录</li>'}</ol><div class="dlg-act">${closeBtn}</div>`)}

/* ---------- 航班查询 ---------- */
const normNo=s=>s.toUpperCase().replace(/[\s-]/g,''),validNo=s=>/^([A-Z]{3}|[A-Z][A-Z0-9]|[0-9][A-Z])\d{1,4}[A-Z]?$/.test(s);
async function lookup(no){
 const old=db.flights.findLast(f=>f.no===no&&f.mode==='plane'&&!f.demo);if(old)return{stops:[old.from,old.to]};
 let res;try{res=await fetch('https://api.adsbdb.com/v0/callsign/'+encodeURIComponent(no),{signal:AbortSignal.timeout(12000)})}catch{return{err:'net'}}
 if(res.status===404)return{err:'none'};if(!res.ok)return{err:'net'};
 try{const r=(await res.json()).response?.flightroute;if(!r)return{err:'none'};
  const stops=[r.origin,r.midpoint,r.destination].filter(Boolean).map(a=>a.iata_code);
  return stops.length>1&&stops.every(s=>APS.has(s))&&stops[0]!==stops.at(-1)?{stops}:{err:'none'}}catch{return{err:'net'}}
}
const mk=(no,date,a,b,m='plane')=>({id:uid(),no,date,from:a,to:b,min:est(a,b,m),mode:m,demo:false});
function add(list){closeAdd();db.flights=db.flights.filter(f=>!f.demo).concat(list);year='all';save();refresh(true,list.map(f=>f.id))}
// 调换出发和到达，新航线会按正确方向重新射出；同航班号下次也沿用这个方向
function flipFlight(id){const f=db.flights.find(x=>x.id===id);if(!f)return;[f.from,f.to]=[f.to,f.from];save();refresh(true,[id]);toast(`已改为 ${APS.get(f.from).city} → ${APS.get(f.to).city}`)}
function remove(ids){const gone=db.flights.filter(f=>ids.includes(f.id));db.flights=db.flights.filter(f=>!ids.includes(f.id));save();refresh();toast('已删除',()=>{db.flights.push(...gone);save();refresh()})}
$('fdate').max=today(AHEAD);$('fdate').value=today();
$('addForm').onsubmit=async e=>{e.preventDefault();const no=normNo($('fno').value),date=$('fdate').value,msg=$('msg');msg.textContent='';
 if(!okDate(date))return msg.textContent=FAR;
 if(mode==='train')return editDlg({no,date,mode:'train'});
 if(!validNo(no))return msg.textContent='航班号格式是航司代码加数字，例如 MU5401。';
 $('btnAdd').disabled=true;$('btnAdd').textContent='正在查询';$('addForm').classList.add('busy');const r=await lookup(no);$('btnAdd').disabled=false;$('btnAdd').textContent=mode==='train'?'选择起终点':'生成航线';$('addForm').classList.remove('busy');
 if(r.err)return editDlg({no,date,mode:'plane'},r.err==='none'?'没有查到这个航班，选一下起降地就能生成航线。以后再输入同一个航班号会自动记住。':'暂时连不上航班数据库，可以先手动选起降地。');
 const f=mk(no,date,r.stops[0],r.stops.at(-1));mode='plane';add([f]);$('fno').value='';$('fno').focus();
 if(r.stops.length>2)return editDlg(f,'这个航班有经停，如果只坐了其中一段，请改一下起降地：'+r.stops.map(s=>APS.get(s).city).join(' → '));
 toast(`${no}：${APS.get(f.from).city} → ${APS.get(f.to).city}${isSoon(f)?'，'+wait(date):''}`,()=>{db.flights=db.flights.filter(x=>x.id!==f.id);save();refresh()},()=>flipFlight(f.id));
};
$('btnManual').onclick=()=>editDlg({no:normNo($('fno').value),date:$('fdate').value,mode});
const anyOf=id=>[...soon,...shown].find(x=>x.id===id);
$('list').onclick=e=>{const g=k=>e.target.closest(`[data-${k}]`)?.dataset[k],r=g('r'),d=g('e'),f=g('f'),m=g('m');
 if(r)return flipFlight(r);if(d)return editDlg(db.flights.find(x=>x.id===d));
 if(e.target.closest('#more')){allShown=true;return paintList()}
 if(m){focusFlight(anyOf(m));return toMap()}
 if(f){picked=picked===f?'':f;paintList();$('list').querySelector(`[data-f="${f}"]`)?.focus({preventScroll:true});if(!small.matches){if(picked)focusFlight(anyOf(f));else{focus=null;$('tip').hidden=true;fit()}}}};

function search(q){q=q.trim().toLowerCase();if(!q)return[];const s=[];for(const a of APS.values()){const i=a.iata.toLowerCase(),t=[a.city,a.name,a.mun,a.en].map(x=>x.toLowerCase());let p=i===q?0:t[0]===q||t[2]===q?1:t.some(x=>x.startsWith(q))?2:t.some(x=>x.includes(q))||cname(a.cc)===q?3:9;if(p<9)s.push([p+(a.name.startsWith(a.city)&&/[\u4e00-\u9fff]/.test(a.city)?0:.5),a])}return s.sort((a,b)=>a[0]-b[0]).slice(0,6).map(x=>x[1])}
function editDlg(f,note=''){
 const tr=f.mode==='train',lab=a=>a?(tr?a.city:`${a.name} ${a.iata}`):'',pick={from:f.from,to:f.to};
 open(`<h2>${f.id?'修改行程':tr?'添加火车':'手动添加航班'}</h2>${note?`<p>${esc(note)}</p>`:''}
 <form id="ef" autocomplete="off" style="display:grid;gap:8px"><div class="two"><div><label for="eNo">${tr?'车次':'航班号'}</label><input id="eNo" maxlength="12" value="${esc(f.no)}"></div><div><label for="eDate">日期</label><input id="eDate" type="date" max="${today(AHEAD)}" value="${esc(f.date)}"></div></div>
 ${['from','to'].map(k=>`<label for="e_${k}">${k==='from'?'出发':'到达'}（城市${tr?'':'、机场名或三字码'}）</label><input id="e_${k}" value="${esc(lab(APS.get(f[k])))}" placeholder="${k==='from'?'成都':'吉隆坡'}"><div class="sug" id="s_${k}"></div>`).join('')}
 <button type="button" class="link" id="eSwap" style="justify-self:start">交换出发和到达</button>
 <label for="eMin">时长（分钟，留空自动估算）</label><input id="eMin" type="number" min="1" max="6000" value="${f.min||''}">
 ${tr?'<p>火车位置按城市的机场坐标近似，所以只能选有机场的城市。</p>':''}
 <p id="eMsg" role="alert"></p><div class="dlg-act"><button class="btn primary">保存</button>${closeBtn}${f.id?'<button type="button" class="btn" id="eDel">删除</button>':''}</div></form>`);
 for(const k of['from','to']){const i=$('e_'+k),s=$('s_'+k);const set=a=>{if(pick[k]!==a.iata)$('eMin').value='';pick[k]=a.iata;i.value=lab(a);s.innerHTML=''};
  i.oninput=()=>{pick[k]=null;s.innerHTML=search(i.value).map(a=>`<button type="button" data-a="${a.iata}">${esc(lab(a))}，${esc(cname(a.cc))}</button>`).join('')};
  s.onclick=e=>{const b=e.target.closest('[data-a]');if(b)set(APS.get(b.dataset.a))};
  i.onkeydown=e=>{if(e.key==='Enter'&&!pick[k]){e.preventDefault();const a=search(i.value)[0];if(a)set(a)}}}
 $('eSwap').onclick=()=>{[pick.from,pick.to]=[pick.to,pick.from];[$('e_from').value,$('e_to').value]=[$('e_to').value,$('e_from').value];$('s_from').innerHTML=$('s_to').innerHTML=''};
 if(f.id)$('eDel').onclick=()=>{dlg.close();remove([f.id])};
 $('ef').onsubmit=e=>{e.preventDefault();const date=$('eDate').value;if(!pick.from||!pick.to)return $('eMsg').textContent='请从搜索结果里选好出发和到达。';if(pick.from===pick.to||tr&&APS.get(pick.from).city===APS.get(pick.to).city)return $('eMsg').textContent='出发和到达不能相同。';if(!okDate(date))return $('eMsg').textContent=FAR;
  const n={no:normNo($('eNo').value),date,from:pick.from,to:pick.to,min:Math.round(+$('eMin').value)||est(pick.from,pick.to,f.mode)};dlg.close();
  if(f.id){db.flights=db.flights.map(x=>x.id===f.id?{...x,...n,demo:false}:x);save();refresh()}else{add([{id:uid(),mode:f.mode,demo:false,...n}]);$('fno').value=''}};
}
$('btnBatch').onclick=()=>{open(`<h2>批量添加航班</h2><label for="bt">每行一个：航班号 日期（日期可省略）</label><textarea id="bt" rows="8" placeholder="3U3935 2026-03-01&#10;MU5401 2025-10-02"></textarea><p id="bm" role="status"></p><div class="dlg-act"><button class="btn primary" id="bgo">全部添加</button>${closeBtn}</div>`);
 $('bgo').onclick=async()=>{const lines=$('bt').value.split('\n').map(s=>s.trim()).filter(Boolean),ta=$('bt'),bm=$('bm'),go=$('bgo'),ok=[],bad=[];if(!lines.length)return bm.textContent='先填至少一行。';go.disabled=true;
  for(const[i,l]of lines.entries()){if(ta.isConnected&&dlg.open)bm.textContent=`正在查 ${i+1}/${lines.length}…`;const m=l.match(/^(.*?)(?:[\s,，]+(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?)?$/),no=normNo(m[1]),date=m[2]?`${m[2]}-${m[3].padStart(2,0)}-${m[4].padStart(2,0)}`:'';
   if(!validNo(no)){bad.push([l,'格式不对']);continue}if(!okDate(date)){bad.push([l,'日期不对']);continue}
   const r=await lookup(no);r.err?bad.push([l,r.err==='none'?'没查到':'网络失败']):ok.push(mk(no,date,r.stops[0],r.stops.at(-1)))}
  if(ok.length){mode='plane';add(ok)}if(!ta.isConnected||!dlg.open){toast(`批量添加完成：${ok.length} 程成功，${bad.length} 程没加上`);return}
  go.disabled=false;ta.value=bad.map(b=>b[0]).join('\n');bm.textContent=`已添加 ${ok.length} 程。`+(bad.length?`还有 ${bad.length} 程没加上（${bad.map(b=>normNo(b[0].split(/\s/)[0])+' '+b[1]).join('，')}），可以改好再试，或用“手动填写”。`:'')}};

/* ---------- 示例 ---------- */
$('btnDemo').onclick=()=>{const old=new Set(db.flights.map(f=>f.id)),y=+today().slice(0,4)-1,R=['TFU KUL 01-12','KUL DPS 02-03','DPS KUL 02-10','KUL SGN 03-15','SGN KUL 03-20','KUL TPE 04-18','TPE KUL 04-25','KUL HAK 06-01','HAK TFU 06-05','TFU PVG 08-08','PVG KIX 08-10','KIX TAO 08-18','TAO TFU 08-19','PVG CJU 10-02','CJU PVG 10-06'];
 mode='plane';db.flights=db.flights.concat(R.map((s,i)=>{const[a,b,d]=s.split(' ');return{...mk('示例 '+(i+1),y+'-'+d,a,b),demo:true}}));save();refresh(true,db.flights.filter(f=>!old.has(f.id)).map(f=>f.id));toast('这是示例行程，添加你的第一个航班后会自动清掉')};

/* ---------- 光色与头像 ---------- */
$('btnSkin').onclick=()=>{open(`<h2>光色</h2><div class="skins">${Object.entries(SKINS).map(([k,n])=>`<button data-skin="${k}">${n}</button>`).join('')}</div><div class="dlg-act">${closeBtn}</div>`);$('dlgBody').querySelector('.skins').onclick=e=>{const k=e.target.dataset.skin;if(k){db.skin=k;save();setSkin()}}};
$('nick').onchange=()=>{db.nick=$('nick').value.trim()||'旅行者';$('nick').value=db.nick;save();refresh(false)};
function chooseFile(accept,cb){const f=$('file');f.value='';f.multiple=false;f.accept=accept;f.onchange=()=>f.files[0]&&cb(f.files[0]);f.click()}
async function shrink(file,max){const u=URL.createObjectURL(file);try{const i=new Image();i.src=u;await i.decode();const k=Math.min(1,max/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.max(1,i.width*k);c.height=Math.max(1,i.height*k);c.getContext('2d').drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/png')}finally{URL.revokeObjectURL(u)}}
$('avatar').onclick=()=>{open(`<h2>头像</h2><p>${acct?'图片会存进你的账号，只有你能看到。':'图片只保存在这个浏览器里。'}</p><div class="dlg-act"><button class="btn primary" id="avUp">上传图片</button><button class="btn" id="avDef">用昵称首字</button>${closeBtn}</div>`);
 $('avUp').onclick=()=>chooseFile('image/*',async f=>{try{const s=await shrink(f,240),old=db.avatar;db.avatar=s;if(!save())db.avatar=old;dlg.close();refresh(false)}catch{toast('这张图片打不开，换一张试试')}});$('avDef').onclick=()=>{db.avatar='';save();dlg.close();refresh(false)}};

/* ---------- 备份 ---------- */
function download(url,name){const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove()}
$('btnData').onclick=()=>{open(`<h2>备份与恢复</h2><p>${acct?'行程已存进你的账号。想自己留一份，可以下载备份。':'行程只存在这个浏览器里，清除浏览数据会一起清掉，建议偶尔备份。'}</p><div class="dlg-act"><button class="btn primary" id="dOut">下载备份</button><button class="btn" id="dIn">从备份恢复</button>${closeBtn}</div>`);
 $('dOut').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(db)],{type:'application/json'}));download(u,`航迹备份-${today()}.json`);setTimeout(()=>URL.revokeObjectURL(u),2000)};
 $('dIn').onclick=()=>chooseFile('.json,application/json',async f=>{try{const j=JSON.parse(await f.text());if(!Array.isArray(j?.flights))throw 0;const old=db;db=clean(j);if(!save())db=old;setSkin();dlg.close();refresh();toast(`恢复了 ${db.flights.length} 程`,()=>{db=old;save();setSkin();refresh()})}catch{toast('这不是航迹的备份文件')}})};

/* ---------- 分享图 ---------- */
const loadImg=async s=>{const i=new Image();i.src=s;await i.decode();return i};
function shareDlg(c,title,name){const url=c.toDataURL('image/png');open(`<h2>${title}</h2><img id="shareImg" src="${url}" alt="${title}"><p id="shTip" hidden>也可以长按图片保存。</p><div class="dlg-act"><button class="btn primary" id="shDl">保存图片</button><button class="btn" id="shGo" hidden>发给朋友</button>${closeBtn}</div>`);
 $('shDl').onclick=()=>download(url,name);$('shTip').hidden=!matchMedia('(pointer:coarse)').matches;
 // 手机上可以直接调出系统的分享面板
 c.toBlob(b=>{const f=b&&new File([b],name,{type:'image/png'}),go=$('shGo');if(!go||!f||!navigator.canShare?.({files:[f]}))return;go.hidden=false;go.onclick=()=>navigator.share({files:[f]}).catch(()=>{})})}
$('btnShare').onclick=async()=>{
 if(!shown.length)return toast(soon.length?'还没有飞过的行程，飞完再来生成':'先添加一段行程，才能生成分享图');
 try{await Promise.all(['200 40px Saira','500 40px Saira'].map(f=>document.fonts.load(f,'0')));
 const W=1080,H=1800,MH=1010,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d'),k=colors(),F='Saira,"PingFang SC","Microsoft YaHei",sans-serif',past={routes:scene.routes.filter(r=>!r.soon),airports:scene.airports.filter(x=>x.n)},as=past.airports.map(x=>x.a);
 // 地图按较小的尺寸绘制再放大，让地名在手机上也看得清；镜头尽量贴近航线
 const Z=1.85,mw=W/Z,mh=MH/Z;g.fillStyle=k.bg;g.fillRect(0,0,W,H);g.save();g.translate(0,110);g.scale(Z,Z);g.beginPath();g.rect(0,0,mw,mh);g.clip();drawMap(g,{W:mw,H:mh,view:globe?fitGlobe(as,mw,mh,50,50,2.4):fitFlat(as,mw,mh,80,70),globe,codes:mode==='plane',...past,colors:k,now:0,still:true});g.restore();
 let q=g.createLinearGradient(0,110,0,230);q.addColorStop(0,k.bg);q.addColorStop(1,k.bg+'00');g.fillStyle=q;g.fillRect(0,110,W,120);q=g.createLinearGradient(0,MH-50,0,MH+110);q.addColorStop(0,k.bg+'00');q.addColorStop(1,k.bg);g.fillStyle=q;g.fillRect(0,MH-50,W,161);
 g.textBaseline='alphabetic';const T=(s,x,y,f,col,w)=>{g.font=f+' '+F;g.fillStyle=col;g.fillText(s,x,y,w)};let x=70;
 if(db.avatar){const a=await loadImg(db.avatar),z=72/Math.min(a.width,a.height);g.save();g.beginPath();g.arc(106,90,36,0,TAU);g.clip();g.drawImage(a,106-a.width*z/2,90-a.height*z/2,a.width*z,a.height*z);g.restore();x=164}
 T(`${db.nick}的航迹`,x,103,'500 38px',k.ink,560);g.textAlign='right';T(year==='all'?'全部行程':year,W-70,103,'400 32px',k.soft);g.textAlign='left';
 const km=shown.reduce((s,f)=>s+f.km,0),min=shown.reduce((s,f)=>s+f.min,0),u=f=>new Set(shown.flatMap(x=>[f(x.from),f(x.to)])).size;
 T(word()+'里程',70,1180,'400 32px',k.soft);T(Math.round(km).toLocaleString('en-US'),62,1322,'200 156px',k.ink,800);const kw=Math.min(800,g.measureText(Math.round(km).toLocaleString('en-US')).width);T('km',80+kw,1322,'400 44px',k.soft);
 [[word()+'时长',`${min/60|0} 时 ${min%60} 分`],['次数',shown.length],['国家/地区',u(a=>a.cc)],['城市',u(a=>a.cc+a.city)]].forEach(([l,v],i)=>{const x=[70,470,640,880][i];T(l,x,1402,'400 30px',k.soft);T(v,x,1468,'300 54px',k.ink,360)});
 // 常飞的两地，往返合起来算
 const pairs=new Map();shown.forEach(f=>{const e=[f.from,f.to].sort((a,b)=>a.iata<b.iata?-1:1),k=e[0].iata+e[1].iata,p=pairs.get(k)||{e,n:0};p.n++;pairs.set(k,p)});const top=[...pairs.values()].sort((a,b)=>b.n-a.n).slice(0,3);
 g.fillStyle=k.coast;g.fillRect(70,1520,W-140,2);T(mode==='train'?'常走的线路':'常飞的航线',70,1576,'400 30px',k.soft);
 top.forEach((p,i)=>{const y=1636+i*56,[a,b]=p.e,tr=mode==='train';let x=70;if(!tr){T(a.iata,x,y,'500 38px',k.ink);T(b.iata,x+138,y,'500 38px',k.ink);g.strokeStyle=k.acc;g.lineWidth=3;g.beginPath();g.moveTo(x+84,y-13);g.lineTo(x+124,y-13);g.stroke();x+=250}T(`${a.city} – ${b.city}`,x,y,'400 32px',tr?k.ink:k.soft,480);g.textAlign='right';T(p.n+' 次',W-70,y,'400 34px',i?k.ink:k.acc);g.textAlign='left'});
 shareDlg(c,'分享图',`航迹-${today()}.png`);
 }catch(e){console.error(e);toast('分享图没有生成成功，请再试一次')}
};

placeForm();
setSkin();
refresh(true,db.flights.map(f=>f.id));
// 出发日到了：待出发的行程自动转成记录。页面开着过夜，或隔几天再打开都会算到
const SEEN=KEY+'-seen';
function newDay(){let last='';try{last=localStorage.getItem(SEEN)||'';localStorage.setItem(SEEN,today())}catch{}
 if(!last||last>=today())return;$('fdate').max=today(AHEAD);if($('fdate').value===last)$('fdate').value=today();
 const l=db.flights.filter(f=>f.date>last&&!isSoon(f)).map(full).sort(byDate);refresh(l.length>0,l.map(f=>f.id));
 if(l.length)toast(l.length===1?`${l[0].from.city} → ${l[0].to.city} 已计入里程`:`${l.length} 趟待出发的行程已计入里程`)}
newDay();setInterval(newDay,6e4);document.addEventListener('visibilitychange',()=>{if(!document.hidden)newDay()});
{const s=document.createElement('script');s.src='data/countries.js?v=1';s.onload=()=>{lightUp(visited);draw()};document.head.append(s)} // 轮廓只影响点亮效果，不挡首屏
$('noscript').remove();

// 网站更新后自动换成新版：手机常把旧页面留在后台，回到页面时核对一次脚本版本号
{const sig=t=>[...t.matchAll(/(?:src|href)="([\w./-]+\?v=[\w.]+)"/g)].map(m=>m[1]).filter(x=>!x.startsWith('data/countries')).sort().join(),mine=()=>sig([...document.querySelectorAll('script[src],link[href]')].map(e=>`src="${e.getAttribute('src')||e.getAttribute('href')}"`).join(' '));let at=0;
const busy=()=>dlg.open||addDlg.open||$('rev').open||play||$('fno').value||$('btnAdd').disabled||/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
const check=async()=>{if(document.hidden||location.protocol==='file:'||Date.now()-at<6e4||busy())return;at=Date.now();
 try{const res=await fetch('./',{cache:'no-store'});if(!res.ok)return;const now=sig(await res.text());
  // 同一个新版只自动刷新一次，免得缓存没更新时反复刷新
  if(!now||now===mine()||sessionStorage.getItem(KEY+'-fresh')===now||busy())return;sessionStorage.setItem(KEY+'-fresh',now);location.reload()}catch{}};
setTimeout(check,1500);document.addEventListener('visibilitychange',check);addEventListener('pageshow',check);setInterval(check,6e5)}
