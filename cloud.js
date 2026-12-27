/* 账号与同步。页面始终先读写本地的一份，再和云端对齐，所以断网时也能看、能加。
   synced 是上次和云端一致时的样子：本地和它的差别就是还没上传的改动。 */
cloud=(()=>{
 if(!cloudOn)return null;
 const sb=supabase.createClient(CLOUD.url,CLOUD.key),btn=$('btnAcct');
 let state='sync',running=null,again=false,timer=0,leaving=false;
 const LABEL={sync:'同步中',ok:'已同步',off:'未同步',expired:'重新登录',setup:'同步出错'};
 const paint=()=>{btn.textContent=acct?LABEL[state]:'登录'};
 const set=s=>{state=s;paint()};

 /* ---------- 比较与合并 ---------- */
 const real=()=>db.flights.filter(f=>!f.demo),sig=f=>[f.no,f.date,f.from,f.to,f.min,f.mode].join('|'),prof=d=>JSON.stringify([d.nick,d.skin,d.avatar]);
 const byId=l=>new Map(l.map(f=>[f.id,f]));
 function diff(from,to){const a=byId(from),b=byId(to);return{put:to.filter(f=>!a.has(f.id)||sig(a.get(f.id))!==sig(f)),del:from.filter(f=>!b.has(f.id)).map(f=>f.id)}}
 const dirty=()=>{const d=diff(synced.flights,real());return d.put.length+d.del.length+(prof(synced)!==prof(db)?1:0)};
 const toRow=f=>({user_id:acct.id,id:f.id,no:f.no,flown_on:f.date||null,origin:f.from,destination:f.to,minutes:f.min,mode:f.mode});
 const fromRow=r=>({id:r.id,no:r.no,date:r.flown_on||'',from:r.origin,to:r.destination,min:r.minutes,mode:r.mode});
 const must=({data,error,status})=>{if(error)throw Object.assign(new Error(error.message),{status,code:error.code});return data};

 async function once(){
  const who=acct.id,{data:{session},error}=await sb.auth.getSession();
  if(acct?.id!==who)return;
  if(!session){if(error&&error.name==='AuthRetryableFetchError')throw error;return set('expired')}
  if(session.user.id!==who)return set('expired');
  const sent={flights:real().map(f=>({...f})),nick:db.nick,skin:db.skin,avatar:db.avatar},d=diff(synced.flights,sent.flights);
  for(let i=0;i<d.del.length;i+=100)must(await sb.from('flights').delete().eq('user_id',who).in('id',d.del.slice(i,i+100)));
  for(let i=0;i<d.put.length;i+=500)must(await sb.from('flights').upsert(d.put.slice(i,i+500).map(f=>({...toRow(f),user_id:who})),{onConflict:'user_id,id'}));
  if(prof(synced)!==prof(sent))must(await sb.from('profiles').upsert({user_id:who,nick:sent.nick,skin:sent.skin,avatar:sent.avatar}));
  const rows=[];for(let n=-1;n;){const page=must(await sb.from('flights').select('id,no,flown_on,origin,destination,minutes,mode').order('id').range(rows.length,rows.length+999));rows.push(...page);n=page.length}
  const p=must(await sb.from('profiles').select('nick,skin,avatar').maybeSingle());
  if(acct?.id!==who)return; // 等待期间换了账号，这份结果作废
  const next=clean({...(p||sent),flights:rows.map(fromRow)}),before=JSON.stringify([real().map(f=>f.id+sig(f)).sort(),prof(db)]);
  // 上传期间又做的改动，叠在云端结果上面，下一轮再传
  const late=diff(sent.flights,real()),drop=new Set([...late.del,...late.put.map(f=>f.id)]),lateProf=prof(db)!==prof(sent);
  synced=next;const demo=db.flights.filter(f=>f.demo),mine=next.flights.filter(f=>!drop.has(f.id)).map(f=>({...f})).concat(late.put);
  db={...(lateProf?db:next),flights:mine.length?mine:demo};persist();
  if(before!==JSON.stringify([real().map(f=>f.id+sig(f)).sort(),prof(db)])){setSkin();refresh()}
  set('ok');if(dirty())again=true;
 }
 function sync(){
  clearTimeout(timer);if(!acct)return Promise.resolve();
  if(running){again=true;return running}
  running=(async()=>{do{again=false;if(state!=='ok')set('sync');
    try{await once()}catch(e){console.warn('同步失败',e);const denied=e.status===401;
     set(denied?'expired':e.code&&e.status>=400&&e.status<500?'setup':'off');if(state==='off')timer=setTimeout(sync,30000);again=false}
   }while(again&&acct)})().finally(()=>{running=null});
  return running}
 const changed=()=>{if(!acct)return;if(dirty()&&state==='ok')set('sync');clearTimeout(timer);timer=setTimeout(sync,700)};

 /* ---------- 登录、退出 ---------- */
 function use(user){ // 切换到某个账号的本地记录；传 null 回到未登录
  acct=user?{id:user.id,email:user.email||''}:null;
  try{acct?localStorage.setItem(ACCT,JSON.stringify(acct)):localStorage.removeItem(ACCT)}catch{}
  load();year='all';set('sync');setSkin();refresh(true)}
 async function enter(user){
  if(acct?.id!==user.id)use(user);
  // 上一次请求可能还带着旧的登录状态，等它结束再同步一遍
  if(running)await running;await sync();if(state==='ok'&&acct?.id===user.id)adopt()}
 // 登录前这个浏览器里已有的行程：问一次要不要放进账号
 function adopt(){
  let g;try{g=clean(JSON.parse(localStorage.getItem(KEY)))}catch{return}
  const key=f=>[f.no,f.date,f.from,f.to,f.mode].join(' '),have=new Set(real().map(key)),all=g.flights.filter(f=>!f.demo),add=all.filter(f=>!have.has(key(f))).sort(byDate);
  const clear=()=>{try{localStorage.removeItem(KEY)}catch{}};
  if(!all.length)return;if(!add.length)return clear();
  const line=f=>`${f.date||'日期未填'}　${APS.get(f.from).city} → ${APS.get(f.to).city}`;
  open(`<h2>这个浏览器里还有 ${add.length} 趟行程</h2><p>${esc(line(add[0]))}${add.length>1?`<br>到 ${esc(line(add.at(-1)))}`:''}</p><p>是你的就放进账号。不是你的就删掉，删掉后这个浏览器里不再保留。</p><div class="dlg-act"><button class="btn primary" id="gYes">是我的，放进账号</button><button class="btn" id="gNo">不是我的，删掉</button><button class="btn" data-close type="button">以后再说</button></div>`);
  $('gYes').onclick=()=>{const used=new Set(db.flights.map(f=>f.id)),list=add.map(f=>used.has(f.id)?{...f,id:uid()}:f);
   if(db.nick==='旅行者'&&!db.avatar){db.nick=g.nick;db.avatar=g.avatar;db.skin=g.skin}
   db.flights=real().concat(list);if(!save())return;clear();dlg.close();setSkin();refresh(true,list.map(f=>f.id));toast(`${list.length} 趟行程已放进你的账号`)};
  $('gNo').onclick=()=>{clear();dlg.close()}}
 async function logout(force){
  if(!force){await sync();if(dirty()){open(`<h2>还有改动没同步</h2><p>现在退出，没同步的改动会丢失。可以先连上网络再退出。</p><div class="dlg-act"><button class="btn primary" data-close type="button">先不退出</button><button class="btn" id="oGo">仍然退出</button></div>`);$('oGo').onclick=()=>logout(true);return}}
  leaving=true;const k=storeKey();clearTimeout(timer);await sb.auth.signOut({scope:'local'}).catch(()=>{});
  try{localStorage.removeItem(k)}catch{}use(null);leaving=false;dlg.close();toast('已退出登录')}

 const ERR={invalid_credentials:'邮箱或密码不对。',user_already_exists:'这个邮箱已经注册过，直接登录就行。',email_exists:'这个邮箱已经注册过，直接登录就行。',weak_password:'密码太简单，换一个长一点的。',signup_disabled:'现在不开放注册，请联系网站主人。',email_not_confirmed:'这个邮箱还没确认，请联系网站主人。',email_address_invalid:'这个邮箱地址用不了，换一个试试。',over_request_rate_limit:'试得太频繁了，过几分钟再来。',over_email_send_rate_limit:'邮件发得太频繁了，过一会儿再试。',otp_expired:'验证码不对，或者已经过期。',same_password:'新密码不能和原来的一样。'};
 function signDlg(up=false,mail=acct?.email||''){
  open(`<h2>${up?'注册':'登录'}</h2><p>${up?'注册后，手机和电脑会自动同步，别人看不到你的行程。':'登录后只会看到你自己的行程。'}</p><form id="sf"><label for="sMail">邮箱</label><input id="sMail" type="email" required autocomplete="username" value="${esc(mail)}"><label for="sPw">密码${up?'（至少 8 位）':''}</label><input id="sPw" type="password" required ${up?'minlength="8"':''} autocomplete="${up?'new':'current'}-password">${up?`<p>${CLOUD.mail?'请填常用的邮箱，忘记密码时要靠它找回。':'目前不能自助找回密码，请记好。'}</p>`:''}<p id="sMsg" role="alert"></p><div class="dlg-act"><button class="btn primary" id="sGo">${up?'注册':'登录'}</button>${closeBtn}</div></form><button class="link" id="sAlt" style="justify-self:start">${up?'已有账号，去登录':'没有账号，去注册'}</button>${!up&&CLOUD.mail?'<button class="link" id="sLost" style="justify-self:start">忘记密码</button>':''}`);
  if($('sLost'))$('sLost').onclick=()=>lostDlg($('sMail').value);
  $('sAlt').onclick=()=>signDlg(!up,$('sMail').value);
  $('sf').onsubmit=async e=>{e.preventDefault();const go=$('sGo'),msg=$('sMsg'),c={email:$('sMail').value.trim(),password:$('sPw').value};msg.textContent='';go.disabled=true;
   const{data,error}=await(up?sb.auth.signUp(c):sb.auth.signInWithPassword(c)).catch(error=>({error}));go.disabled=false;
   if(error)return msg.textContent=ERR[error.code]||(error.name==='AuthRetryableFetchError'?'暂时连不上服务器，检查一下网络再试。':'没有成功，请稍后再试。');
   if(!data.session)return msg.textContent='注册还没有生效，请联系网站主人。';
   dlg.close();toast(up?'注册好了':'登录好了');enter(data.user)}}
 // 找回密码：先发验证码到邮箱，再用验证码设新密码
 const why=error=>ERR[error.code]||(error.name==='AuthRetryableFetchError'?'暂时连不上服务器，检查一下网络再试。':'没有成功，请稍后再试。');
 function lostDlg(mail){
  open(`<h2>找回密码</h2><p>填注册时用的邮箱，我们把验证码发过去。</p><form id="lf"><label for="lMail">邮箱</label><input id="lMail" type="email" required autocomplete="username" value="${esc(mail)}"><p id="lMsg" role="alert"></p><div class="dlg-act"><button class="btn primary" id="lGo">发送验证码</button>${closeBtn}</div></form>`);
  $('lf').onsubmit=async e=>{e.preventDefault();const to=$('lMail').value.trim(),go=$('lGo'),msg=$('lMsg');msg.textContent='';go.disabled=true;
   const{error}=await sb.auth.resetPasswordForEmail(to).catch(error=>({error}));go.disabled=false;if(!msg.isConnected)return;if(error)return msg.textContent=why(error);codeDlg(to)}}
 function codeDlg(mail){let who=null; // 验证码只能用一次：验过以后密码没设成，可以直接再设
  open(`<h2>设置新密码</h2><p>如果 ${esc(mail)} 注册过，几分钟内会收到验证码。没看到的话，找一下垃圾邮件。</p><form id="cf"><label for="cCode">验证码</label><input id="cCode" inputmode="numeric" autocomplete="one-time-code" required pattern="\\s*[0-9]{6,10}\\s*" title="邮件里的数字验证码"><label for="cPw">新密码（至少 8 位）</label><input id="cPw" type="password" required minlength="8" autocomplete="new-password"><p id="cMsg" role="alert"></p><div class="dlg-act"><button class="btn primary" id="cGo">保存并登录</button>${closeBtn}</div></form><button class="link" id="cAgain" style="justify-self:start">没收到，重新发送</button>`);
  $('cAgain').onclick=()=>lostDlg(mail);
  $('cf').onsubmit=async e=>{e.preventDefault();const go=$('cGo'),msg=$('cMsg'),token=$('cCode').value.trim(),password=$('cPw').value;msg.textContent='';go.disabled=true;
   try{if(!who){const{data,error}=await sb.auth.verifyOtp({email:mail,token,type:'recovery'});if(error)throw error;who=data.user;$('cCode').disabled=true}
    const{error}=await sb.auth.updateUser({password});if(error)throw error;dlg.close();toast('新密码设好了，已经登录');enter(who)}
   catch(error){msg.textContent=why(error);go.disabled=false}}}
 btn.onclick=()=>{if(!acct||state==='expired')return signDlg();
  const n=dirty(),say={ok:'所有改动都已同步。',sync:'正在同步。',off:`暂时连不上服务器${n?`，有 ${n} 处改动存在本机，连上后会自动上传`:''}。`,setup:'服务器拒绝了这次同步，改动还存在本机。请联系网站主人。'}[state];
  open(`<h2>账号</h2><p>${esc(acct.email)}</p><p>${say}</p><div class="dlg-act"><button class="btn primary" id="aSync">立即同步</button><button class="btn" id="aOut">退出登录</button>${closeBtn}</div>`);
  $('aSync').onclick=()=>{dlg.close();sync().then(()=>toast(state==='ok'?'已同步':'这次没有同步成功'))};$('aOut').onclick=e=>{e.target.disabled=true;logout()}};

 sb.auth.onAuthStateChange((ev,session)=>setTimeout(()=>{ // 回调里不能直接再调用 supabase，所以放到下一拍
  if(leaving)return;
  if(ev==='SIGNED_OUT'){if(acct)set('expired')}
  else if(session&&acct?.id!==session.user.id&&!dlg.open)enter(session.user)}));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});addEventListener('online',sync);
 addEventListener('storage',e=>{ // 另一个标签页改了记录或换了账号
  if(e.key===ACCT){let a=null;try{a=JSON.parse(e.newValue)}catch{}if(a?.id!==acct?.id){use(a);sync()}}
  else if(e.key===storeKey()&&e.newValue){load();setSkin();refresh(false)}});
 btn.hidden=false;paint();sync();
 return{changed};
})();
