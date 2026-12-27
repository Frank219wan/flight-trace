/* 年度飞行回顾：一页一页自动播放，地球镜头在各页之间连续飞过去，最后生成一张分享图。只统计已经飞过的航班。 */
const review=(()=>{
 const box=$('rev'),cvs=$('revMap'),g=cvs.getContext('2d'),say=$('revText'),n0=v=>Math.round(v).toLocaleString('en-US'),sum=(l,k)=>l.reduce((s,f)=>s+f[k],0);
 const flown=()=>db.flights.filter(f=>f.mode==='plane'&&f.date&&!isSoon(f)).map(full).sort(byDate);
 // 选了年份就看那一年，否则看最近飞过的一年
 function pickYear(){const ys=[...new Set(flown().map(f=>f.date.slice(0,4)))].sort();return ys.includes(year)?year:ys.at(-1)}
 function facts(y){
  const every=flown(),l=every.filter(f=>f.date.startsWith(y)),before=every.filter(f=>f.date<y),ends=l.flatMap(f=>[f.from,f.to]),place=a=>a.cc+a.city;
  const pairs=count(l,f=>[f.from.iata,f.to.iata].sort().join(),f=>[f.from,f.to]),months=Array(12).fill(0);l.forEach(f=>months[+f.date.slice(5,7)-1]++);
  const known=new Set(before.flatMap(f=>[place(f.from),place(f.to)])),cities=[...new Map(ends.map(a=>[place(a),a])).values()],n=new Map();ends.forEach(a=>n.set(a.iata,{a,n:(n.get(a.iata)?.n||0)+1}));
  return{y,l,km:sum(l,'km'),min:sum(l,'min'),top:pairs[0],far:l.reduce((a,b)=>b.km>a.km?b:a),months,busy:months.indexOf(Math.max(...months)),cities,fresh:before.length?cities.filter(a=>!known.has(place(a))):[],codes:[...new Set(ends.map(a=>a.cc))],
   routes:buildRoutes(l),airports:[...n.values()].sort((a,b)=>b.n-a.n),running:y===today().slice(0,4)}}
 const hours=m=>`${m/60|0} 小时${Math.round(m%60)?` ${Math.round(m%60)} 分`:''}`,md=d=>`${+d.slice(5,7)} 月 ${+d.slice(8)} 日`;
 const some=(l,k)=>l.slice(0,k).join('、')+(l.length>k?` 等 ${l.length} 个`:'');

 // 每一页：文字、镜头对准的机场、哪些航线亮着
 function pagesOf(F){const all=F.airports.map(x=>x.a),p=[];
  p.push({html:`<p>${esc(db.nick)}的飞行回顾</p><h2 class="year">${F.y}</h2><p>${F.running?`从年初到 ${md(today())}`:'这一年'}，看看你在天上留下了哪些线。</p>`,at:all,far:.72,bare:true});
  p.push({html:`<p>一共飞了 ${F.l.length} 次</p><h2 class="num"><span data-roll="${F.km}">0</span><small>km</small></h2><p>相当于绕地球 ${(F.km/40075).toFixed(2)} 圈，在天上待了 ${hours(F.min)}。</p>`,at:all,shoot:true,hold:7500});
  if(F.top.n>1){const[a,b]=F.top.label;p.push({html:`<p>最常飞的航线</p><h2>${esc(a.city)} – ${esc(b.city)}</h2><p>一共飞了 ${F.top.n} 次，单程 ${n0(distKm(a,b))} km。</p>`,at:[a,b],on:r=>[a.iata,b.iata].includes(r.from.iata)&&[a.iata,b.iata].includes(r.to.iata)})}
  if(F.l.length>1){const f=F.far;p.push({html:`<p>最长的一程</p><h2 class="num"><span data-roll="${f.km}">0</span><small>km</small></h2><p>${md(f.date)}，${esc(f.from.city)} → ${esc(f.to.city)}，约 ${hours(f.min)}。</p>`,at:[f.from,f.to],on:r=>r.from.iata===f.from.iata&&r.to.iata===f.to.iata})}
  if(F.l.length>2){const m=Math.max(...F.months);p.push({html:`<p>最忙的月份</p><h2>${F.busy+1} 月</h2><p>这个月飞了 ${m} 次。</p><div class="bars" role="img" aria-label="${F.months.map((n,i)=>`${i+1} 月 ${n} 次`).join('，')}">${F.months.map((n,i)=>`<span class="${n===m?'hi':''}"><i style="height:${n/m*100}%;animation-delay:${i*50}ms"></i>${i+1}</span>`).join('')}</div>`,at:F.l.filter(f=>+f.date.slice(5,7)===F.busy+1).flatMap(f=>[f.from,f.to]),on:r=>F.l.some(f=>+f.date.slice(5,7)===F.busy+1&&f.from.iata===r.from.iata&&f.to.iata===r.to.iata)})}
  p.push({html:`<p>去过的地方</p><h2>${F.codes.length} 个国家和地区<br>${F.cities.length} 座城市</h2><p>${esc(some(F.codes.map(cname),9))}。</p>${F.fresh.length?`<p>记录里第一次到：${esc(some(F.fresh.map(a=>a.city),8))}。</p>`:''}`,at:all,lit:true,hold:7500});
  p.push({html:`<p>${F.y}</p><h2>${F.running?'这一年，飞得漂亮。':'这一年的航迹。'}</h2><p>生成一张图，存下来或发给朋友。</p><div class="dlg-act"><button class="btn primary" id="revShare" type="button">生成分享图</button><button class="btn" id="revAgain" type="button">再看一遍</button></div>`,at:all,far:.85,lit:true,end:true});
  return p}

 let F=null,pages=[],i=0,born=0,cam=null,from=null,shots=new Map(),paused=false,spent=0,last=0,loop=0;
 const HOLD=6000,FLY=1500;
 const aim=p=>{const r=cvs.getBoundingClientRect(),v=fitGlobe(p.at,r.width,r.height,Math.max(58,r.width*.13),58,2.6);return p.far?{...v,r:Math.min(r.width,r.height)*.5*p.far}:v};
 function show(k){
  i=Math.max(0,Math.min(pages.length-1,k));const p=pages[i],now=performance.now();born=now;spent=0;from=cam;shots=new Map();
  if(p.shoot&&!calm.matches){const gap=Math.min(260,4200/F.l.length),order=[...new Set(F.l.map(f=>f.from.iata+'>'+f.to.iata))];order.forEach((k,j)=>shots.set(k,now+500+j*gap));p.roll=500+order.length*gap+900}
  lightUp(p.lit?new Set(F.codes):new Set());
  say.innerHTML=p.html;say.classList.remove('in');void say.offsetWidth;say.classList.add('in');
  $('revBars').innerHTML=pages.map((_,j)=>`<i class="${j<i?'done':''}"><b></b></i>`).join('');$('revPrev').disabled=!i;$('revNext').disabled=!!p.end;$('revHold').hidden=calm.matches||!!p.end;
  if(p.end){$('revShare').onclick=()=>card(F);$('revAgain').onclick=()=>{hold(false);show(0)}}}
 function hold(v){paused=v;$('revHold').textContent=v?'继续':'暂停'}
 function frame(now){
  loop=0;if(!box.open)return;const p=pages[i],age=now-born,r=cvs.getBoundingClientRect(),W=r.width,H=r.height,d=Math.min(2,devicePixelRatio||1,Math.max(1,Math.sqrt(4e6/(W*H))));
  if(!dlg.open&&!paused&&!document.hidden)spent+=Math.min(100,now-last);last=now;
  if(W&&H){const w=Math.round(W*d),h=Math.round(H*d);if(cvs.width!==w||cvs.height!==h){cvs.width=w;cvs.height=h}
   const to=aim(p),e=calm.matches?1:Math.min(1,age/FLY),s=e<.5?4*e**3:1-(-2*e+2)**3/2,a=from||{...to,lon:to.lon-50,r:to.r*.8},near=((to.lon-a.lon+180)%360+360)%360-180;
   cam={lon:a.lon+near*s,lat:a.lat+(to.lat-a.lat)*s,r:a.r*(to.r/a.r)**s};
   const drift=calm.matches?0:Math.sin(age/7000)*5*s,o={W,H,d,view:{...cam,lon:cam.lon+drift},globe:true,routes:p.bare?[]:F.routes,airports:p.bare?[]:p.on?F.airports.filter(x=>F.routes.some(r=>p.on(r)&&(r.from.iata===x.a.iata||r.to.iata===x.a.iata))):F.airports,colors:colors(),focus:p.on,shoot:shots,now,still:calm.matches};
   g.setTransform(d,0,0,d,0,0);drawMap(g,o);
   cam=e<1?cam:o.view}
  for(const el of say.querySelectorAll('[data-roll]')){const q=calm.matches?1:Math.min(1,Math.max(0,(age-300)/((p.roll||1700)-300)));el.textContent=n0(+el.dataset.roll*(p.shoot?q:1-(1-q)**4))}
  const len=p.hold||HOLD,bar=$('revBars').children[i]?.firstChild;if(bar)bar.style.transform=`scaleX(${p.end||calm.matches?1:Math.min(1,spent/len)})`;
  if(!p.end&&!calm.matches&&spent>=len)show(i+1);
  loop=requestAnimationFrame(frame)}
 function start(){const y=pickYear();if(!y)return toast('先添加飞过的航班，才能看年度回顾');
  stopPlay();$('tip').hidden=true;F=facts(y);pages=pagesOf(F);cam=null;hold(false);box.showModal();show(0);last=performance.now();cancelAnimationFrame(loop);loop=requestAnimationFrame(frame)}
 box.addEventListener('close',()=>{cancelAnimationFrame(loop);lightUp(visited);baseKey='';draw()});
 $('revClose').onclick=()=>box.close();$('revPrev').onclick=()=>show(i-1);$('revNext').onclick=()=>show(i+1);$('revHold').onclick=()=>hold(!paused);
 box.addEventListener('keydown',e=>{if(e.key==='ArrowRight'&&!pages[i].end)show(i+1);else if(e.key==='ArrowLeft')show(i-1)});
 // 点左边三分之一回上一页，其余地方下一页
 $('revTap').onclick=e=>{if(e.clientX<innerWidth/3)show(i-1);else if(!pages[i].end)show(i+1)};

 /* ---------- 分享图 ---------- */
 async function card(F){
  try{await Promise.all(['200 40px Saira','500 40px Saira'].map(f=>document.fonts.load(f,'0')));
  const W=1080,H=1920,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d'),k=colors(),Z=1.85,mw=W/Z,mh=960/Z,top=170;
  const T=(s,x,y,f,col,w,al='left')=>{g.font=f+' Saira,"PingFang SC","Microsoft YaHei",sans-serif';g.fillStyle=col;g.textAlign=al;g.textBaseline='alphabetic';g.fillText(s,x,y,w)};
  lightUp(new Set(F.codes));g.fillStyle=k.bg;g.fillRect(0,0,W,H);
  g.save();g.translate(0,top);g.scale(Z,Z);g.beginPath();g.rect(0,0,mw,mh);g.clip();drawMap(g,{W:mw,H:mh,view:fitGlobe(F.airports.map(x=>x.a),mw,mh,56,56,2.4),globe:true,codes:true,routes:F.routes,airports:F.airports,colors:k,now:0,still:true});g.restore();
  const fade=(y0,y1,a,b)=>{const q=g.createLinearGradient(0,y0,0,y1);q.addColorStop(0,a);q.addColorStop(1,b);g.fillStyle=q;g.fillRect(0,Math.min(y0,y1),W,Math.abs(y1-y0)+1)};
  fade(top,top+170,k.bg,k.bg+'00');fade(top+800,top+961,k.bg+'00',k.bg);
  T(F.y,60,214,'200 210px',k.ink);T(`${db.nick}的`,W-70,140,'400 34px',k.soft,420,'right');T('年度飞行回顾',W-70,192,'500 40px',k.ink,420,'right');
  T('飞行里程',70,1176,'400 30px',k.soft);T(n0(F.km),62,1312,'200 150px',k.ink,780);const kw=Math.min(780,g.measureText(n0(F.km)).width);T('km',80+kw,1312,'400 42px',k.soft);T(`绕地球 ${(F.km/40075).toFixed(2)} 圈`,W-70,1176,'400 30px',k.acc,320,'right');
  [['飞行次数',F.l.length],['空中时长',`${Math.round(F.min/60)} 小时`],['国家/地区',F.codes.length],['城市',F.cities.length]].forEach(([l,v],i)=>{const x=[70,300,620,850][i];T(l,x,1392,'400 28px',k.soft);T(v,x,1452,'300 50px',k.ink,290)});
  g.fillStyle=k.coast;g.fillRect(70,1496,W-140,2);
  const row=(y,l,a,b)=>{T(l,70,y,'400 30px',k.soft);T(a,270,y,'500 36px',k.ink,520);T(b,W-70,y,'400 34px',k.acc,240,'right')},[a,b]=F.top.label;
  let y=1562;if(F.top.n>1){row(y,'最常飞',`${a.city} – ${b.city}`,`${F.top.n} 次`);y+=62}if(F.l.length>1){row(y,'最长一程',`${F.far.from.city} → ${F.far.to.city}`,`${n0(F.far.km)} km`);y+=62}
  // 每月次数
  const m=Math.max(...F.months),bw=(W-140)/12;F.months.forEach((n,i)=>{const x=70+i*bw,h=n?Math.max(8,n/m*110):3;g.fillStyle=n===m?k.acc:n?k.dot:k.coast;g.fillRect(x+10,1826-h,bw-20,h);T(i+1+' 月',x+bw/2,1864,'400 24px',n===m?k.acc:k.soft,bw,'center')});
  shareDlg(c,`${F.y} 飞行回顾`,`航迹-${F.y}年度回顾.png`)}catch(e){console.error(e);toast('分享图没有生成成功，请再试一次')}}

 $('recap').onclick=start;
 return{label(){const y=pickYear();$('recap').hidden=!y;if(y)$('recap').innerHTML=`<span>${y} 年度飞行回顾</span><b>播放</b>`}};
})();
review.label();
