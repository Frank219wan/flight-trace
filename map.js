// 航线图渲染：点阵地球 / 平面地图、流光、脉冲。无第三方库。
const RAD=Math.PI/180,TAU=Math.PI*2;
const merc=(lon,lat)=>{lat=Math.max(-84,Math.min(84,lat));return[(lon+180)/360,(1-Math.log(Math.tan(lat*RAD)+1/Math.cos(lat*RAD))/Math.PI)/2]};
const vec=(lon,lat)=>[Math.cos(lat*RAD)*Math.cos(lon*RAD),Math.cos(lat*RAD)*Math.sin(lon*RAD),Math.sin(lat*RAD)];
const landPath=new Path2D(),landEq=new Path2D();
const landVecs=LAND.map(r=>{
 // 跨日期变更线的陆块按连续经度展开，再整体移回主世界，避免横贯地图的线
 const o=[],lons=[];let off=0;
 for(let i=0;i<r.length;i+=2){if(i){const d=(r[i]-r[i-2])/100;if(d>180)off-=360;else if(d<-180)off+=360}lons.push(r[i]/100+off);o.push(vec(r[i]/100,r[i+1]/100))}
 const shift=-360*Math.round((Math.min(...lons)+Math.max(...lons))/720);
 lons.forEach((l,i)=>{const lat=r[i*2+1]/100,[x,y]=merc(l+shift,lat);if(i){landPath.lineTo(x,y);landEq.lineTo(l+shift,-lat)}else{landPath.moveTo(x,y);landEq.moveTo(l+shift,-lat)}});
 const a=lons[0]+shift,b=lons.at(-1)+shift;
 if(Math.abs(b-a)>180){landPath.lineTo(merc(b,0)[0],1.2);landPath.lineTo(merc(a,0)[0],1.2);landEq.lineTo(b,95);landEq.lineTo(a,95)}
 landPath.closePath();landEq.closePath();return o});
// 球面均匀撒点，只留下落在陆地上的
const landDots=(()=>{
 const c=document.createElement('canvas');c.width=1440;c.height=720;const g=c.getContext('2d',{willReadFrequently:true});
 for(const s of[-360,0,360]){g.setTransform(4,0,0,4,(180+s)*4,360);g.fill(landEq)}
 const d=g.getImageData(0,0,1440,720).data,o=[],N=42000;
 for(let i=0;i<N;i++){const z=1-(2*i+1)/N,lat=Math.asin(z)/RAD,lon=(i*137.50776405)%360-180;if(d[(Math.min(719,(90-lat)*4|0)*1440+Math.min(1439,(lon+180)*4|0))*4+3]>127)o.push(...vec(lon,lat))}
 return new Float32Array(o)})();

// 去过的国家和地区：轮廓数据到了以后算出哪些点要点亮，平面地图用同一份轮廓填色
let litKey='',litDots=null,litPath=null;
function lightUp(codes){
 const key=window.COUNTRIES?[...codes].sort().join():'';if(key===litKey)return;litKey=key;litDots=litPath=null;if(!key)return;
 const eq=new Path2D();litPath=new Path2D();
 for(const cc of codes)for(const r of COUNTRIES[cc]||[]){let x=0,y=0;for(let i=0;i<r.length;i+=2){x+=r[i];y+=r[i+1];const lon=x/20,lat=y/20,m=merc(lon,lat);if(i){eq.lineTo(lon,-lat);litPath.lineTo(...m)}else{eq.moveTo(lon,-lat);litPath.moveTo(...m)}}eq.closePath();litPath.closePath()}
 const c=document.createElement('canvas');c.width=1440;c.height=720;const g=c.getContext('2d',{willReadFrequently:true});g.setTransform(4,0,0,4,720,360);g.lineWidth=.4;g.fill(eq,'evenodd');g.stroke(eq);
 const d=g.getImageData(0,0,1440,720).data,D=landDots;litDots=new Uint8Array(D.length/3);
 for(let i=0;i<litDots.length;i++){const lat=Math.asin(D[i*3+2])/RAD,lon=Math.atan2(D[i*3+1],D[i*3])/RAD;litDots[i]=d[(Math.min(719,(90-lat)*4|0)*1440+Math.min(1439,(lon+180)*4|0))*4+3]>127?1:0}
}

function distKm(a,b){const s=Math.sin((b.lat-a.lat)*RAD/2)**2+Math.cos(a.lat*RAD)*Math.cos(b.lat*RAD)*Math.sin((b.lon-a.lon)*RAD/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,s)))}
// 同一方向的重复航线合并，次数越多线越亮
function buildRoutes(fs){const m=new Map();fs.forEach(f=>{const k=f.from.iata+'>'+f.to.iata;let r=m.get(k);if(!r){r={from:f.from,to:f.to,n:0,k,ph:(m.size*.618)%1,sp:Math.max(.13,Math.min(.4,420/Math.max(900,distKm(f.from,f.to))))};m.set(k,r)}r.n++});
 // 常飞程度 0–1：往返合起来算，只飞过一次的是 0
 const rs=[...m.values()],pair=r=>r.n+(m.get(r.to.iata+'>'+r.from.iata)?.n||0),most=Math.max(4,...rs.map(pair));rs.forEach(r=>{r.hot=(pair(r)-1)/(most-1)});return rs.sort((a,b)=>a.hot-b.hot)}

function fitFlat(aps,W,H,px,py){
 if(!aps.length)return{x:.8,y:.42,k:Math.max(W*.75,900)};
 // 从最大的经度空隙处断开，跨太平洋的航线也能完整显示
 const xs=aps.map(a=>merc(a.lon,a.lat)[0]).sort((a,b)=>a-b);let gap=xs[0]+1-xs.at(-1),cut=0;
 for(let i=1;i<xs.length;i++)if(xs[i]-xs[i-1]>gap){gap=xs[i]-xs[i-1];cut=i}
 const w=1-gap,ys=aps.map(a=>merc(a.lon,a.lat)[1]),y0=Math.min(...ys),y1=Math.max(...ys);
 const k=Math.min((W-2*px)/Math.max(w,.02),(H-2*py)/Math.max(y1-y0,.02),9000);
 return{x:(xs[cut]+w/2)%1,y:(y0+y1)/2,k:Math.max(k,W*.4)};
}
function fitGlobe(aps,W,H,px,py,max=1.6){
 let v=[0,0,0];const R=Math.max(110,Math.min(W-2*px,H-2*py)/2);aps.forEach(a=>vec(a.lon,a.lat).forEach((c,i)=>v[i]+=c));const L0=Math.hypot(...v);
 // 从平均位置出发，逐步靠向最远的机场，得到能把所有机场围在正中的圆心
 if(L0>.01){v=v.map(x=>x/L0);const ps=aps.map(a=>vec(a.lon,a.lat));for(let i=1;i<200;i++){let w=null,m=2;for(const p of ps){const d=p[0]*v[0]+p[1]*v[1]+p[2]*v[2];if(d<m){m=d;w=p}}v=v.map((x,j)=>x+(w[j]-x)/(i+1));const l=Math.hypot(...v)||1;v=v.map(x=>x/l)}}
 const L=L0>.01?1:0;
 if(L<.01)return{lon:108,lat:25,r:R};
 const c=v.map(x=>x/L),far=Math.max(...aps.map(a=>Math.acos(Math.max(-1,Math.min(1,vec(a.lon,a.lat).reduce((s,x,i)=>s+x*c[i],0))))));
 return{lon:Math.atan2(c[1],c[0])/RAD,lat:Math.asin(c[2])/RAD,r:Math.min(R*max,Math.max(R,R*.86/Math.max(.2,Math.sin(Math.min(far,1.57)))))};
}
function globeProj(v,W,H){
 const a=v.lon*RAD,b=v.lat*RAD,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
 return p=>{const d=p[0]*ca+p[1]*sa;return[W/2+v.r*(p[1]*ca-p[0]*sa),H/2-v.r*(p[2]*cb-d*sb),p[2]*sb+d*cb]};
}
function curve(r,o){ // t∈[0,1] → [x,y,可见]
 if(o.globe){
  const a=vec(r.from.lon,r.from.lat),b=vec(r.to.lon,r.to.lat),w=Math.acos(Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1]+a[2]*b[2])))||1e-6,s=Math.sin(w)||1e-6;
  // 去程与回程向两侧略微分开
  const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],nl=Math.hypot(...n)||1,side=w*.1/nl;
  return t=>{const p=Math.sin((1-t)*w)/s,q=Math.sin(t*w)/s,e=Math.sin(Math.PI*t),h=1+Math.min(.4,w*.24)*e,c=o.gp([0,1,2].map(i=>(a[i]*p+b[i]*q+n[i]*side*e)*h));
   return[c[0],c[1],c[2]>0||Math.hypot(c[0]-o.W/2,c[1]-o.H/2)>o.view.r]};
 }
 const[x0,y0]=merc(r.from.lon,r.from.lat);let[x1,y1]=merc(r.to.lon,r.to.lat);if(x1-x0>.5)x1--;if(x1-x0<-.5)x1++;
 const cx=(x0+x1)/2+(y1-y0)*.2,cy=(y0+y1)/2-(x1-x0)*.2,v=o.view;
 return(t,c=0)=>{const u=1-t;return[(u*u*x0+2*u*t*cx+t*t*x1+c-v.x)*v.k+o.W/2,(u*u*y0+2*u*t*cy+t*t*y1-v.y)*v.k+o.H/2,true]};
}
// 点阵和海岸线交给显卡画，转动时不用逐点计算；没有显卡加速时返回 null，改用下面的 Canvas 画法
const glGlobe=(()=>{
 let st;
 const init=()=>{
  const cv=document.createElement('canvas'),gl=cv.getContext('webgl',{alpha:true,antialias:false,depth:false,preserveDrawingBuffer:true,failIfMajorPerformanceCaveat:true});if(!gl)return null;
  const sh=(t,src)=>{const x=gl.createShader(t);gl.shaderSource(x,src);gl.compileShader(x);return x},pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,`attribute vec3 p;attribute float lit;uniform vec4 rot;uniform vec2 half_,off;uniform float R,size;uniform vec3 dot_,acc,line;varying vec4 col;varying float z;
void main(){float d=p.x*rot.x+p.y*rot.y;z=p.z*rot.w+d*rot.z;
gl_Position=vec4((R*vec2(p.y*rot.x-p.x*rot.y,p.z*rot.z-d*rot.w)+off)/half_,0.,1.);
float k=z>.6?2.:z>.28?1.:0.;
if(size>0.){gl_PointSize=size*(k>1.?1.:k>0.?.9:.7);float a=lit>.5?(k>1.?.72:k>0.?.55:.3):(k>1.?1.:k>0.?.7:.35);col=vec4(lit>.5?acc:dot_,a);}
else col=vec4(line,.8);}`));
  gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,`precision mediump float;varying vec4 col;varying float z;void main(){if(z<=.02)discard;gl_FragColor=vec4(col.rgb*col.a,col.a);}`));
  gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))return null;gl.useProgram(pr);
  const u=n=>gl.getUniformLocation(pr,n),buf=a=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,a,gl.STATIC_DRAW);return b};
  const seg=[];for(const ring of landVecs)for(let i=1;i<ring.length;i++)seg.push(...ring[i-1],...ring[i]);
  const s={cv,gl,U:Object.fromEntries(['rot','half_','off','R','size','dot_','acc','line'].map(n=>[n,u(n)])),P:gl.getAttribLocation(pr,'p'),L:gl.getAttribLocation(pr,'lit'),dots:buf(landDots),coast:buf(new Float32Array(seg)),nc:seg.length/3,lit:gl.createBuffer(),litFor:0};
  gl.enableVertexAttribArray(s.P);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  cv.addEventListener('webglcontextlost',()=>{st=null});return s};
 const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
 return o=>{
  if(st===undefined)try{st=init()}catch{st=null}
  if(!st)return null;
  const{gl,U,cv}=st,{W,H,d,view:v,colors:c}=o,w=Math.round(W*d),h=Math.round(H*d),a=v.lon*RAD,b=v.lat*RAD;if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform4f(U.rot,Math.cos(a),Math.sin(a),Math.cos(b),Math.sin(b));gl.uniform2f(U.half_,W/2,H/2);gl.uniform1f(U.R,v.r);gl.uniform3fv(U.dot_,rgb(c.dot));gl.uniform3fv(U.acc,rgb(c.acc));gl.uniform3fv(U.line,rgb(c.coast));
  if(st.litFor!==litDots){st.litFor=litDots;gl.bindBuffer(gl.ARRAY_BUFFER,st.lit);if(litDots)gl.bufferData(gl.ARRAY_BUFFER,litDots,gl.STATIC_DRAW)}
  gl.bindBuffer(gl.ARRAY_BUFFER,st.dots);gl.vertexAttribPointer(st.P,3,gl.FLOAT,false,0,0);
  if(litDots){gl.enableVertexAttribArray(st.L);gl.bindBuffer(gl.ARRAY_BUFFER,st.lit);gl.vertexAttribPointer(st.L,1,gl.UNSIGNED_BYTE,false,0,0)}else{gl.disableVertexAttribArray(st.L);gl.vertexAttrib1f(st.L,0)}
  gl.uniform2f(U.off,0,0);gl.uniform1f(U.size,Math.max(1,Math.min(3.2,v.r/230))*d);gl.drawArrays(gl.POINTS,0,landDots.length/3);
  if(v.r>620){gl.disableVertexAttribArray(st.L);gl.vertexAttrib1f(st.L,0);gl.bindBuffer(gl.ARRAY_BUFFER,st.coast);gl.vertexAttribPointer(st.P,3,gl.FLOAT,false,0,0);gl.uniform1f(U.size,0);
   for(const[x,y]of d>1.2?[[0,0],[1/d,0]]:[[0,0]]){gl.uniform2f(U.off,x,y);gl.drawArrays(gl.LINES,0,st.nc)}}
  return st&&!gl.isContextLost()?cv:null};
})();
let glSlow=0; // 有的电脑 WebGL 是软件模拟的，反而更慢：连续慢几次就改回 Canvas 画法
function drawBase(g,o){
 const{W,H,view:v,colors:c}=o;g.fillStyle=c.bg;g.fillRect(0,0,W,H);
 if(o.globe){
  const gp=globeProj(v,W,H),R=v.r;
  let gr=g.createRadialGradient(W/2,H/2,R*.96,W/2,H/2,R*1.16);gr.addColorStop(0,c.acc+'44');gr.addColorStop(.25,c.acc+'16');gr.addColorStop(1,c.acc+'00');g.fillStyle=gr;g.beginPath();g.arc(W/2,H/2,R*1.16,0,TAU);g.fill();
  gr=g.createRadialGradient(W/2-R*.3,H/2-R*.4,R*.1,W/2,H/2,R);gr.addColorStop(0,'#1b1e20');gr.addColorStop(1,'#0d0f10');g.fillStyle=gr;g.beginPath();g.arc(W/2,H/2,R,0,TAU);g.fill();g.strokeStyle=c.acc;g.globalAlpha=.4;g.lineWidth=1;g.stroke();g.globalAlpha=1;
  const t0=performance.now(),fast=o.d&&glSlow<4&&glGlobe(o);if(fast){g.drawImage(fast,0,0,W,H);glSlow=performance.now()-t0>12?glSlow+1:0;return}
  g.fillStyle=c.dot;const a=v.lon*RAD,b=v.lat*RAD,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),D=landDots,s0=Math.max(1,Math.min(3.2,R/230)),bin=[[],[],[],[],[],[]];
  for(let i=0;i<D.length;i+=3){const d=D[i]*ca+D[i+1]*sa,z=D[i+2]*sb+d*cb;if(z<=.02)continue;const x=W/2+R*(D[i+1]*ca-D[i]*sa),y=H/2-R*(D[i+2]*cb-d*sb);if(x<0||x>W||y<0||y>H)continue;bin[(z>.6?2:z>.28?1:0)+(litDots?.[i/3]?3:0)].push(x,y)}
  bin.forEach((p,j)=>{g.fillStyle=j>2?c.acc:c.dot;g.globalAlpha=[.35,.7,1,.3,.55,.72][j];const s=s0*[.7,.9,1][j%3];for(let i=0;i<p.length;i+=2)g.fillRect(p[i]-s/2,p[i+1]-s/2,s,s)});
  if(R>620){g.globalAlpha=.8;g.strokeStyle=c.coast;g.beginPath();for(const ring of landVecs){let pen=false;for(const q of ring){const p=gp(q);if(p[2]<=0||p[0]<-60||p[0]>W+60||p[1]<-60||p[1]>H+60){pen=false;continue}pen?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);pen=true}}g.stroke()}
  g.globalAlpha=1;
 }else{
  g.lineWidth=1;g.strokeStyle=c.hair;g.globalAlpha=.55;g.beginPath();
  for(let l=-180;l<180;l+=15)for(const q of[-1,0,1]){const x=((l+180)/360+q-v.x)*v.k+W/2;if(x>0&&x<W){g.moveTo(x,0);g.lineTo(x,H)}}
  for(let l=-75;l<=75;l+=15){const y=(merc(0,l)[1]-v.y)*v.k+H/2;g.moveTo(0,y);g.lineTo(W,y)}g.stroke();g.globalAlpha=1;
  for(const q of[-1,0,1]){const left=(q-v.x)*v.k+W/2;if(left-v.k*.5>W||left+v.k*1.5<0)continue;g.save();g.translate(left,H/2-v.y*v.k);g.scale(v.k,v.k);g.fillStyle=c.land;g.fill(landPath);if(litPath){g.save();g.clip(landPath);g.globalAlpha=.13;g.fillStyle=c.acc;g.fill(litPath,'evenodd');g.restore()}g.lineWidth=1.1/v.k;g.strokeStyle=c.coast;g.stroke(landPath);g.restore()}
 }
}
// 光点只画一次存成小图，之后直接贴
const glows={};
function glow(acc){return glows[acc]??=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,acc);r.addColorStop(1,acc+'00');g.fillStyle=r;g.fillRect(0,0,64,64);return c})()}
function drawMap(ctx,o){
 // o: W,H,view,globe,routes,airports,colors,focus,now(ms),still,shoot:Map(k→起始时间),play:{done,r,t},base(缓存)
 const{W,H,view:v,colors:c}=o,t=o.now/1000;ctx.save();
 if(o.base)ctx.drawImage(o.base,0,0,W,H);else drawBase(ctx,o);
 if(o.globe)o.gp=globeProj(v,W,H);ctx.lineCap='round';ctx.lineJoin='round';
 const copies=o.globe?[0]:[-1,0,1].filter(q=>{const l=(q-v.x)*v.k+W/2;return l<W+v.k*.5&&l+v.k*1.5>0});
 const trace=(f,q,a,b,n)=>{ctx.beginPath();let pen=false;for(let i=0;i<=n;i++){const p=f(a+(b-a)*i/n,q);if(!p[2]){pen=false;continue}pen?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]);pen=true}};
 const spark=(p,s,al=1)=>{if(!p[2])return;ctx.globalAlpha=.6*al;ctx.drawImage(glow(c.acc),p[0]-s*5,p[1]-s*5,s*10,s*10);ctx.globalAlpha=al;ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(p[0],p[1],s,0,TAU);ctx.fill()};
 const comet=(f,q,h,len,al)=>{for(let i=0;i<6;i++){const b=h-len*i/6,a=b-len/6;if(b<=0)break;ctx.globalAlpha=al*(1-i/6)**1.6;ctx.strokeStyle=i<1?c.acc2:c.acc;ctx.lineWidth=2.6-i*.27;trace(f,q,Math.max(0,a),b,4);ctx.stroke()}};
 for(const r of o.routes){
  if(o.play&&!o.play.done.has(r.k))continue;
  const dim=o.focus&&!o.focus(r),f=curve(r,o),st=o.shoot?.get(r.k);let e=1;
  if(st!==undefined){const p=(o.now-st)/1300;if(p<=0)continue;e=p<1?1-(1-p)**3:1}
  if(r.soon){ctx.setLineDash([2,7]);ctx.strokeStyle=c.acc2;ctx.lineWidth=1.5;ctx.globalAlpha=dim?.15:.75;for(const q of copies){trace(f,q,0,e,48);ctx.stroke()}ctx.setLineDash([]);continue}
  for(const q of copies){
   trace(f,q,0,e,48);ctx.strokeStyle=c.acc;ctx.globalAlpha=dim?.04:.07+r.hot*.13;ctx.lineWidth=6+r.hot*7;ctx.stroke();ctx.globalAlpha=dim?.14:.5+r.hot*.5;ctx.lineWidth=1.1+r.hot*1.9;ctx.stroke();
   if(e<1)spark(f(e,q),3.4);
   else if(o.still){const p=f(.5,q),p2=f(.52,q);if(p[2]){ctx.save();ctx.globalAlpha=dim?.2:1;ctx.translate(p[0],p[1]);ctx.rotate(Math.atan2(p2[1]-p[1],p2[0]-p[0]));ctx.fillStyle=c.acc2;ctx.beginPath();ctx.moveTo(7,0);ctx.lineTo(-5,-4.5);ctx.lineTo(-5,4.5);ctx.fill();ctx.restore()}}
   else if(!dim){const h=((t*r.sp+r.ph)%1)*1.25;comet(f,q,Math.min(h,1),.25*(h>1?(1.25-h)/.25:1),1);if(h<=1)spark(f(h,q),1.7)}
  }
 }
 const hits=[],boxes=[];ctx.font='500 13px Saira,"PingFang SC",sans-serif';ctx.textBaseline='middle';
 o.airports.forEach(({a,n},i)=>{for(const q of copies){
  let x,y,al=1;if(o.globe){const p=o.gp(vec(a.lon,a.lat));if(p[2]<=.03)continue;[x,y]=p;al=Math.min(1,p[2]*4)}else{const m=merc(a.lon,a.lat);x=(m[0]+q-v.x)*v.k+W/2;y=(m[1]-v.y)*v.k+H/2}
  if(x<-20||x>W+20||y<-20||y>H+20)continue;
  if(!o.still){const p=(t*.42+i*.29)%1;ctx.globalAlpha=(1-p)*.7*al;ctx.strokeStyle=c.acc;ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(x,y,3+p*(12+Math.min(n,10)*1.3),0,TAU);ctx.stroke()}
  const s=Math.min(5,2.6+n*.2);ctx.globalAlpha=al;ctx.beginPath();ctx.arc(x,y,s,0,TAU);if(n){ctx.fillStyle=c.acc2;ctx.fill()}else{ctx.fillStyle=c.bg;ctx.fill();ctx.strokeStyle=c.acc2;ctx.lineWidth=1.3;ctx.stroke()}hits.push({x,y,a,n,al});boxes.push([x-s,y-s,x+s,y+s]);
 }});
 for(const h of hits){const name=o.codes?h.a.city+' '+h.a.iata:h.a.city,w=ctx.measureText(name).width;
  for(const[lx,ly]of[[h.x+11,h.y],[h.x-11-w,h.y],[h.x-w/2,h.y+17],[h.x-w/2,h.y-17]]){const b=[lx-2,ly-8,lx+w+2,ly+8];if(boxes.some(e=>b[0]<e[2]&&b[2]>e[0]&&b[1]<e[3]&&b[3]>e[1]))continue;
   boxes.push(b);ctx.globalAlpha=h.al;ctx.lineWidth=4;ctx.strokeStyle=c.bg;ctx.strokeText(name,lx,ly);ctx.fillStyle=c.ink;ctx.fillText(name,lx,ly);break}}
 if(o.play?.r)for(const q of copies){const f=curve(o.play.r,o),e=o.play.t;ctx.globalAlpha=.9;ctx.strokeStyle=c.acc;ctx.lineWidth=1.8;trace(f,q,0,e,48);ctx.stroke();comet(f,q,e,.4,1);spark(f(e,q),4)}
 ctx.restore();return hits;
}
