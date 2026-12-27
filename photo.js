/* 截图识别：在浏览器里本地识别行程截图，图片不上传。结果先给人核对，点了保存才加进记录。 */
const photo=(()=>{
 const DIR=new URL('assets/ocr/',document.baseURI).href,LINE='11',WORD='8';
 let engine=null;
 // 识别程序约 6 MB，第一次用到才下载
 const script=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('load'))};document.head.append(s)});
 const start=()=>engine??=(async()=>{if(!window.Tesseract)await script(DIR+'tesseract.min.js');
  return Tesseract.createWorker('chi_sim',1,{workerPath:DIR+'worker.min.js',corePath:DIR+'tesseract-core-simd-lstm.wasm.js',langPath:DIR.slice(0,-1)})})().catch(e=>{engine=null;throw e});

 // 数字旁边的字母 O 其实是 0，如 O5-17
 const num=s=>s.replace(/(?<![A-Za-z])[Oo](?=\d)|(?<=\d)[Oo](?![A-Za-z])/g,'0');

 /* ---------- 图片 → 带位置的文字 ---------- */
 async function canvasOf(file){const u=URL.createObjectURL(file);try{const i=new Image();i.src=u;await i.decode();
  const k=Math.min(Math.max(1,900/i.width),1200/Math.min(i.width,i.height),Math.sqrt(9e6/i.width/i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);
  const g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);return c}finally{URL.revokeObjectURL(u)}}
 async function read(w,c){
  await w.setParameters({tessedit_pageseg_mode:LINE,preserve_interword_spaces:'1',tessedit_char_whitelist:''});
  const{data}=await w.recognize(c,{},{blocks:true,text:false}),parts=(data.blocks||[]).flatMap(b=>b.paragraphs).flatMap(p=>p.lines).map(l=>({text:l.text.trim(),words:l.words,y:(l.bbox.y0+l.bbox.y1)/2,h:l.bbox.y1-l.bbox.y0})).sort((a,b)=>a.y-b.y);
  // 同一行被拆成几段的，按左右顺序拼回去
  const lines=[];for(const l of parts){const p=lines.at(-1);if(p&&l.y-p.y<Math.min(l.h,p.h)*.4){p.words=p.words.concat(l.words);p.bits.push(l);p.h=Math.max(p.h,l.h)}else lines.push({...l,bits:[l]})}
  for(const l of lines)l.text=l.bits.sort((a,b)=>a.words[0].bbox.x0-b.words[0].bbox.x0).map(b=>b.text).join('  ');
  // 年份字小，容易认错：把“月-日”下面那一小块放大，只按数字再认一遍
  for(const l of lines)for(const m of l.words){const d=num(m.text).match(/(?<!\d)(0[1-9]|1[0-2])[-—–](0[1-9]|[12]\d|3[01])(?!\d)/);if(!d)continue;
   const b=m.bbox,h=b.y1-b.y0,x=Math.max(0,b.x0-h*.3),y=b.y1+h*.1,W=Math.min(c.width-x,b.x1-b.x0+h*.6),H=Math.min(c.height-y,h*1.3);if(H<h||W<h)continue;
   const k=60/h,p=20,s=document.createElement('canvas');s.width=W*k+p*2;s.height=H*k+p*2;const g=s.getContext('2d');g.imageSmoothingQuality='high';const px=c.getContext('2d').getImageData(x,y,1,1).data;g.fillStyle=`rgb(${px[0]},${px[1]},${px[2]})`;g.fillRect(0,0,s.width,s.height);g.drawImage(c,x,y,W,H,p,p,W*k,H*k);
   await w.setParameters({tessedit_pageseg_mode:WORD,tessedit_char_whitelist:'0123456789'});l.year=(await w.recognize(s)).data.text.replace(/\D/g,'').match(/20[0-4]\d/)?.[0]}
  return lines}

 /* ---------- 文字 → 航班 ---------- */
 const flat=s=>s.replace(/\s/g,''),han=s=>s.replace(/[^\u4e00-\u9fff]/g,'');
 const ALIAS={科莫多:'LBJ',浦东:'PVG',虹桥:'SHA',首都:'PEK',大兴:'PKX',天府:'TFU',双流:'CTU',桃园:'TPE',松山:'TSA',成田:'NRT',羽田:'HND',关西:'KIX',仁川:'ICN',金浦:'GMP',樟宜:'SIN',素万那普:'BKK',廊曼:'DMK'};
 const names=[],cities=new Map();
 for(const a of APS.values()){if(/[\u4e00-\u9fff]/.test(a.name)){names.push([han(a.name),a.iata]);if(!a.name.endsWith('国际'))names.push([han(a.name)+'国际',a.iata])}
  const c=han(a.city);if(c.length>1&&/[\u4e00-\u9fff]/.test(a.name)){if(!cities.has(c))cities.set(c,[]);cities.get(c).push(a.iata)}}
 for(const[k,v]of Object.entries(ALIAS))if(APS.has(v))names.push([k,v]);
 names.sort((a,b)=>b[0].length-a[0].length);
 function dist(a,b){let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=q}return p[b.length]}
 // 认出一行里的机场。只写了城市而那里有多个机场时 sure 为 false，让人核对
 function place(s){
  const t=han(s).replace(/^中国/,'');
  const n=names.find(([n])=>n.length>1&&t.includes(n));if(n)return{iata:n[1],sure:(cities.get(han(APS.get(n[1]).city))||[]).length<2||n[0]!==han(APS.get(n[1]).city)};
  for(const[c,l]of cities)if(t.includes(c))return{iata:l[0],sure:l.length<2};
  if(t.length>2){const f=names.filter(([n])=>n.length>2&&Math.abs(n.length-t.length)<2).map(([n,i])=>[dist(n,t),i]).sort((a,b)=>a[0]-b[0])[0];if(f?.[0]===1)return{iata:f[1],sure:false}}
  const code=s.match(/(?<![A-Z])[A-Z]{3}(?![A-Z])/g)?.find(x=>APS.has(x));return code?{iata:code,sure:true}:null}
 function flightNo(s){ // 数字 0 和字母 O 常互相认错；航司代码里不会有 0
  for(const m of s.toUpperCase().matchAll(/(?<![A-Z0-9])([A-Z0-9]{2,3}?)\s?([0-9O]{3,4})(?![0-9A-Z:.%])/g)){const a=(m[1].length===3?m[1].replace(/^[0O]{2}/,'O'):m[1]).replace(/^0(?=[A-Z])|(?<=[A-Z])0$/,'O'),no=a+m[2].replace(/O/g,'0');if(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])$/.test(a)&&!/^T\d$/.test(a))return no}}
 function dateIn(s,year){
  s=num(s);  const t=flat(s);let m=t.match(/(20\d\d)[-—–/.年](\d{1,2})[-—–/.月](\d{1,2})(?!\d)/);if(m)return[m[1],m[2],m[3]];
  m=t.match(/(?<![\d月])(\d{1,2})月(\d{1,2})日/)||s.match(/(?<![\d:-])(0[1-9]|1[0-2])[-—–](0[1-9]|[12]\d|3[01])(?![\d:-])/);return m?[year,m[1],m[2]]:null}
 const join=([y,m,d])=>`${y}-${String(m).padStart(2,0)}-${String(d).padStart(2,0)}`;
 // 这些地方全境同一时区、没有夏令时，可以用起降时刻算出准确时长，其余按距离估算
 const TZ={CN:8,HK:8,MO:8,TW:8,MY:8,SG:8,PH:8,JP:9,KR:9,TH:7,VN:7,KH:7,LA:7};
 function minutes(a,b,t1,t2){const x=TZ[APS.get(a).cc],y=TZ[APS.get(b).cc],guess=est(a,b);if(!x||!y||t1==null||t2==null)return guess;const m=((t2-y*60-t1+x*60)%1440+1440)%1440;return m>guess*.5&&m<guess*2.2?m:guess}

 function parse(lines){
  const dates=[],anchors=[];
  lines.forEach((l,i)=>{const d=dateIn(l.text);if(d){let y=d[0]||l.year;for(let j=i+1;!y&&lines[j]&&lines[j].y-l.y<l.h*3;j++)y=lines[j].text.match(/(?<!\d)20[0-4]\d(?!\d)/)?.[0];dates.push({y:l.y,d:[y,d[1],d[2]]})}
   const no=flightNo(l.text.replace(/20\d\d[-/.年]\d{1,2}[-/.月]\d{1,2}/g,' '));if(no)anchors.push({no,y:l.y,h:l.h})});
  // 没写年份的，取不晚于今天的最近一次；待出行的截图取今天以后最近的一次
  const ahead=lines.some(l=>/待出行|未出行|待出发|即将出行|去值机|办理值机/.test(flat(l.text)));
  for(const x of dates){if(!x.d[0]){x.guess=true;const y=+today().slice(0,4);const s=join([y,x.d[1],x.d[2]]);x.d[0]=ahead?(s>=today()?y:y+1):s<=today()?y:y-1}x.s=join(x.d)}
  // 列表按时间排列：只有某一条的年份让顺序断掉时，按上下两条改正
  const up=dates.slice(1).filter((x,i)=>x.s>dates[i].s).length,sign=up*2>dates.length-1?1:-1,ok=(a,b)=>!a||!b||a.s===b.s||(a.s<b.s?1:-1)===sign;
  dates.forEach((x,i)=>{const p=dates[i-1],n=dates[i+1];if(dates.length<3||ok(p,x)&&ok(x,n))return;for(const y of[p,n].filter(Boolean).map(q=>q.d[0])){const s=join([y,x.d[1],x.d[2]]),t={s};if(ok(p,t)&&ok(t,n)){x.s=s;return}}});
  return anchors.map((a,i)=>{
   const lo=a.y-a.h*.9,hi=anchors[i+1]?anchors[i+1].y-anchors[i+1].h*.9:Infinity,body=anchors.length===1?lines:lines.filter(l=>l.y>=lo&&l.y<hi);
   const day=dates.findLast(x=>x.y<=a.y+a.h)||dates.find(x=>x.y>lo&&x.y<hi),stops=[];
   for(const l of body){const m=l.text.match(/(?<!\d)([01]\d|2[0-3])[:：]\s?([0-5]\d)?/);if(!m)continue;const p=place(l.text.slice(m.index+m[0].length));if(p)stops.push({...p,t:m[2]?m[1]*60+ +m[2]:null})}
   if(stops.length<2){stops.length=0;for(const l of body)for(const s of l.text.split(/→|->|—|－|至|\s{2,}|\s-\s/)){const p=place(s);if(p&&stops.at(-1)?.iata!==p.iata)stops.push(p)}}
   const[f,t]=stops,date=day&&okDate(day.s)?day.s:'';
   return{no:a.no,date,guess:!!day?.guess,same:!!day&&day.y<a.y-a.h*2&&anchors.some((b,j)=>j<i&&b.y>=day.y-a.h),from:t?f.iata:'',to:t?t.iata:'',sure:!!t&&f.sure&&t.sure,min:t&&f.iata!==t.iata?minutes(f.iata,t.iata,f.t,t.t):0,gone:body.some(l=>/退票|已取消|已改签/.test(flat(l.text)))}}).map(r=>r.from===r.to?{...r,from:'',to:''}:r)}

 // 几张截图常有重叠：同一航班同一天只留信息最全的一条
 function merge(all){const out=[];for(const r of all){const i=out.findIndex(o=>o.no===r.no&&(o.date===r.date||!o.date&&o.from===r.from||!r.date&&(!r.from||o.from===r.from)));if(i<0)out.push(r);else{const o=out[i],s=x=>(x.date?2:0)+(x.from?1:0);if(s(r)>s(o))out[i]=r}}return out.sort((a,b)=>b.date.localeCompare(a.date))}

 async function scan(files,tell=()=>{}){
  tell('正在准备识别，第一次用要下载约 6 MB…');const w=await start(),all=[];let bad=0;
  for(const[i,f]of files.entries()){tell(`正在识别 ${i+1}/${files.length}…`);let c;try{c=await canvasOf(f)}catch{bad++;continue}all.push(...parse(await read(w,c)));c.width=0}
  const rows=merge(all);
  for(const r of rows)if(!r.from){tell(`正在查 ${r.no} 的航线…`);const q=await lookup(r.no);if(!q.err){r.from=q.stops[0];r.to=q.stops.at(-1);r.min=0;r.sure=false;r.looked=true}}
  return{rows,bad}}

 /* ---------- 核对 ---------- */
 const label=i=>{const a=APS.get(i);return a?`${a.name} ${a.iata}`:''};
 function review({rows,bad},n){
  if(!rows.length)return open(`<h2>没有认出航班</h2><p>${bad===n?'图片打不开，换成 JPG 或 PNG 截图试试。':'截图里要能看清航班号、日期和起降机场。航旅纵横“已结束”列表那种截图效果最好。'}</p><div class="dlg-act"><button class="btn primary" id="pAgain">重新选图</button>${closeBtn}</div>`),$('pAgain').onclick=pick;
  const have=new Set(db.flights.filter(f=>!f.demo).map(f=>f.no+' '+f.date));
  const state=r=>!r.from||!r.to?['缺起降地，点开补上',0]:r.from===r.to?['出发和到达相同，点开改一下',0]:have.has(r.no+' '+r.date)?['已经在记录里',1]:r.gone?['像是退票或取消的',1]:!r.date?['没认出日期，点开补上',1]:r.guess?['没看清年份，请核对',2]:r.same?['日期按上一趟填的，请核对',2]:r.looked?['航线按航班号查的，请核对',2]:!r.sure?['机场请核对',2]:r.date>today()?['还没飞，会放进待出发',2]:['',2];
  for(const r of rows)r.on=state(r)[1]===2;
  open(`<h2>认出 ${rows.length} 趟航班</h2><p>请和截图对一下，点某一趟可以修改。</p><ol class="found" id="pList"></ol>${bad?`<p>有 ${bad} 张图片打不开，已跳过。</p>`:''}<p id="pMsg" role="alert"></p><div class="dlg-act"><button class="btn primary" id="pSave"></button>${closeBtn}</div>`);
  const L=$('pList');let openAt=-1;
  const button=()=>{const k=rows.filter(r=>r.on).length;$('pSave').textContent=k?`添加这 ${k} 趟`:'没有选中的';$('pSave').disabled=!k};
  const paint=()=>{L.innerHTML=rows.map((r,i)=>{const[s,lv]=state(r);return`<li><input type="checkbox" data-c="${i}" aria-label="添加 ${esc(r.no)}" ${r.on?'checked':''} ${lv?'':'disabled'}><button type="button" data-o="${i}" aria-expanded="${i===openAt}"><b>${r.from||r.to?`${esc(APS.get(r.from)?.name||'？')} → ${esc(APS.get(r.to)?.name||'？')}`:'起降地没认出来'}</b><small>${esc(r.no)}　${r.date||'日期未填'}${s?`<em>${s}</em>`:''}</small></button>${i===openAt?`<div class="fix"><div class="two"><input id="fNo" aria-label="航班号" maxlength="8" value="${esc(r.no)}"><input id="fDay" type="date" aria-label="日期" max="${today(AHEAD)}" value="${r.date}"></div><div class="two"><input id="f_from" aria-label="出发机场" placeholder="出发" value="${esc(label(r.from))}"><input id="f_to" aria-label="到达机场" placeholder="到达" value="${esc(label(r.to))}"></div><div class="sug" id="fSug"></div></div>`:''}</li>`}).join('');button();if(openAt<0)return;
   const r=rows[openAt],redo=()=>{r.on=state(r)[1]===2;paint()};
   $('fNo').onchange=e=>{const v=normNo(e.target.value);if(validNo(v))r.no=v;redo()};$('fDay').onchange=e=>{r.date=okDate(e.target.value)?e.target.value:'';r.guess=r.same=false;redo()};
   for(const k of['from','to'])$('f_'+k).oninput=e=>{$('fSug').innerHTML=search(e.target.value).map(a=>`<button type="button" data-k="${k}" data-a="${a.iata}">${esc(label(a.iata))}，${esc(cname(a.cc))}</button>`).join('')};
   $('fSug').onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;r[b.dataset.k]=b.dataset.a;r.min=0;r.sure=true;r.looked=false;redo()}};
  L.onclick=e=>{const b=e.target.closest('[data-o]');if(b){openAt=openAt===+b.dataset.o?-1:+b.dataset.o;paint()}};
  L.onchange=e=>{const c=e.target.dataset.c;if(c!==undefined){rows[c].on=e.target.checked;button()}};
  $('pSave').onclick=()=>{const list=rows.filter(r=>r.on&&state(r)[1]).map(r=>({...mk(r.no,r.date,r.from,r.to),...(r.min?{min:r.min}:{})}));if(!list.length)return;mode='plane';dlg.close();add(list);toast(`已添加 ${list.length} 趟航班`,()=>{const ids=new Set(list.map(f=>f.id));db.flights=db.flights.filter(f=>!ids.has(f.id));save();refresh()})};
  paint()}
 function pick(){const f=$('file');f.value='';f.accept='image/*';f.multiple=true;f.onchange=()=>{const l=[...f.files];if(l.length)run(l)};f.click()}
 async function run(files){
  open(`<h2>识别截图</h2><p id="pTell" role="status"></p><p>图片只在你的浏览器里识别，不会上传。</p><div class="dlg-act">${closeBtn}</div>`);
  const mine=$('pTell'),alive=()=>mine.isConnected&&dlg.open;
  try{const r=await scan(files,s=>{mine.textContent=s});if(alive())review(r,files.length)}
  catch(e){console.error(e);if(alive())open(`<h2>识别没有成功</h2><p>${location.protocol==='file:'?'识别功能要用网址打开才能用。':'可能是网络不稳，识别程序没有下载完。请再试一次，或者用最新版的 Safari 或 Chrome 打开。'}</p><div class="dlg-act">${closeBtn}</div>`)}}
 $('btnPhoto').onclick=pick;
 return{scan};
})();
