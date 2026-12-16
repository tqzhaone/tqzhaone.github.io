(function(){
'use strict';
const T=THREE,$=s=>document.getElementById(s),cv=$('ride'),PI=Math.PI,clamp=(a,b,c)=>Math.max(b,Math.min(c,a)),audio=makeCoastSound();
const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.08,115),sun=new T.DirectionalLight(0xffe2ad,1.95),fill=new T.HemisphereLight(0xfffee9,0xffd4c5,1.55),rim=new T.DirectionalLight(0xfff5cb,.78);
let echo,renderer,W=0,H=0,world,cycle,rider,inland,poster=$('poster'),pause=false,evening=false,orbit=false,unmuted=true,lost=false,speed=3.5,speedTarget=3.5,d=0,t=0,age=12,now=0,clock=0,dusk=0;
let startYaw=.341,startPitch=.092,yaw=startYaw,pitch=startPitch,zoom=1;
const root=new T.Group(),down=new T.Color(0xff9762),noon=new T.Color(0xffe3b5);
function setup(){
 const gl=cv.getContext('webgl2',{antialias:true,alpha:false})||cv.getContext('webgl',{antialias:true,alpha:false});
 if(!gl){setupPoster();return}
 renderer=new T.WebGLRenderer({canvas:cv,context:gl,antialias:true,alpha:false});
 renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 sun.position.set(-3.1,6.3,3.15);sun.castShadow=true;
 sun.shadow.mapSize.set(1536,1536);Object.assign(sun.shadow.camera,{left:-3.65,right:3.65,top:3.6,bottom:-3.6,near:.39,far:15});
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.009;sun.shadow.bias=-.00027;
 rim.position.set(1.3,2.8,-5.2);scene.add(root,sun,fill,rim);
 scene.fog=new T.FogExp2(0xfff0cf,.0107);
 cycle=makeCycle(root);rider=makeRider(root,cycle);world=makeCoast(scene,camera);inland=makeInland(scene);
 echo=new T.Group();scene.add(echo);echo.position.set(.599,1.447,.247);
 for(const s of [-1,1])for(let j=0;j<2;j++){
   const line=new T.Mesh(new T.TorusGeometry(.094+j*.064,.008,6,18,.855),new T.MeshBasicMaterial({color:0xffd34c,transparent:true,opacity:.91,depthWrite:false}));
   line.rotation.z=s<0?PI-1.42:.565;echo.add(line)
 }
 const patch=document.createElement('canvas');patch.width=patch.height=128;const g=patch.getContext('2d');const grad=g.createRadialGradient(64,64,0,64,64,64);
 grad.addColorStop(0,'#fff');grad.addColorStop(.39,'#ffffff94');grad.addColorStop(.9,'#ffffff0e');grad.addColorStop(1,'#ffffff00');g.fillStyle=grad;g.fillRect(0,0,128,128);
 const tex=new T.CanvasTexture(patch);
 for(let x of [-.83,0,.83]){
  let plane=new T.Mesh(new T.PlaneGeometry(x?.57:3.38,x?.23:1.03),new T.MeshBasicMaterial({map:tex,color:0x39242a,opacity:x?.74:.37,transparent:true,depthWrite:false}));plane.position.set(x,.001,0);plane.rotation.x=-PI/2;scene.add(plane);
 }
 cv.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;cv.style.visibility='hidden'});
 cv.addEventListener('webglcontextrestored',()=>{lost=false;renderer.shadowMap.enabled=true;renderer.shadowMap.needsUpdate=true;render();cv.style.visibility='visible'});
}
function resize(){
 W=cv.clientWidth;H=cv.clientHeight;if(W<3||H<3)return;
 if(renderer){renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2,Math.sqrt(2600000/(W*H))));renderer.setSize(W,H,false)}
 render()
}
function render(){
 if(!W||!H||lost)return;
 if(!renderer){flatRender();return}
 const ratio=W/H;
 const dist=6.73*Math.max(1,.884/ratio);
 camera.aspect=ratio;camera.fov=2*Math.atan((H<520?.343:.312)/zoom)*180/PI;
 const cy=1.396+(H<520?.02:0);
 camera.position.set(-.027+Math.sin(yaw)*Math.cos(pitch)*dist,cy+Math.sin(pitch)*dist,Math.cos(yaw)*Math.cos(pitch)*dist);
 camera.lookAt(-.027,cy,0);camera.updateProjectionMatrix();
 fill.color.set(0xdfefff).lerp(new T.Color(0x99adff),dusk);fill.intensity=.815-.329*dusk;
 fill.groundColor.set(0xadc6e4).lerp(new T.Color(0xdf8169),dusk);
 sun.color.copy(noon).lerp(down,dusk);sun.intensity=1.366-.671*dusk;rim.color.set(0xfff7dc).lerp(new T.Color(0xff7d3c),dusk);rim.intensity=.56+dusk*.63;
 renderer.toneMappingExposure=.756-.056*dusk;
 scene.fog.color.set(0xffefd3).lerp(new T.Color(0xffaaa3),dusk);
 echo.visible=age<.82;
 if(echo.visible){echo.quaternion.copy(camera.quaternion);let w=(age%.335)/.335;echo.scale.setScalar(.88+w*.82);echo.children.forEach(a=>a.material.opacity=Math.min(.96,(.82-age)*3,1.2-w))}
 cycle.update(d,t,age);cycle.setDusk(dusk);rider(t,d,age,clock);world(t,d,dusk);inland(d,camera);
 root.rotation.x=Math.sin(d*.767)*.017;renderer.render(scene,camera)
}
function step(stamp){
 requestAnimationFrame(step);if(lost||document.hidden){now=0;return}
 const dt=now?clamp((stamp-now)*.001,0,.09):0;now=stamp;
 const target=evening?1:0;dusk+=clamp(target-dusk,-dt*.88,dt*.88);
 age+=dt;
 if(!pause&&!flat){speed+=(speedTarget-speed)*(1-Math.exp(-dt*4.5));d+=dt*speed;t+=dt*(.675+speed*.093);clock+=dt}
 if(orbit)yaw+=dt*.37;
 audio.setSpeed(pause||flat?0:speed);render()
}
function ring(){age=0;audio.ring();const b=$('bell');b.classList.remove('ring');void b.offsetWidth;b.classList.add('ring')}
function press(id,val){$(id).setAttribute('aria-pressed',String(val))}
function auto(v){orbit=v;press('orbit',orbit)}
function home(){auto(false);yaw=startYaw;pitch=startPitch;zoom=1}
function playback(){pause=!pause;press('play',!pause);$('play').setAttribute('aria-label',pause?tr('继续骑行','Resume'):tr('暂停','Pause'))}
let wait;function notice(label){const box=document.querySelector('.dash');box.textContent=label;box.classList.add('show');clearTimeout(wait);wait=setTimeout(()=>box.classList.remove('show'),1450)}
function change(){evening=!evening;press('sunset',evening);$('sunset').querySelector('span').textContent=evening?tr('白天','Day'):tr('黄昏','Dusk');document.body.classList.toggle('dusk',evening)}
$('play').onclick=playback;$('sunset').onclick=change;$('orbit').onclick=()=>auto(!orbit);$('bell').onclick=ring;
$('home').onclick=home;
$('mute').onclick=()=>{unmuted=!unmuted;press('mute',unmuted);audio.setEnabled(unmuted)};
if(!document.fullscreenEnabled)$('full').style.display='none';
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch(e){notice(tr('当前浏览器不支持全屏','Full screen unavailable'))}};
const choices=[...document.querySelectorAll('[data-speed]')];
choices.forEach(b=>b.onclick=()=>{speedTarget=+b.dataset.speed;choices.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));if(pause)playback();notice((speedTarget*3.6).toFixed(1)+' km/h')});
document.addEventListener('pointerdown',e=>{if(e.target.closest('#mute')===null)audio.init()},{passive:true});
document.addEventListener('click',e=>{if(e.detail>0)e.target.closest('button')?.blur()});
document.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();ring()}
 if(e.code==='KeyP')playback();if(e.code==='KeyD')change();if(e.code==='KeyR')home();
 if(/^Digit[123]$/.test(e.code))choices[Number(e.code.slice(-1))-1].click()
});
const pts=new Map();let lastGap=0,moved=0,prevTap=0;
const gap=()=>{let [a,b]=[...pts.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
cv.onpointerdown=e=>{
 if(e.button!==0)return;cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
 moved=0;if(pts.size>1){lastGap=gap();moved=50}
};
cv.onpointermove=e=>{
 let p=pts.get(e.pointerId);if(!p)return;
 let dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;moved+=Math.hypot(dx,dy);
 if(pts.size>1){let n=gap();zoom=clamp(zoom*n/Math.max(7,lastGap),.72,2.22);lastGap=n}
 else if(moved>3){auto(false);yaw-=dx*4.7/W;pitch=clamp(pitch+dy*1.76/H,-.019,1.15)}
};
cv.onlostpointercapture=cv.onpointercancel=e=>pts.delete(e.pointerId);
cv.onpointerup=e=>{
 if(pts.size===1&&moved<5){let ct=performance.now();if(ct-prevTap<310)home();prevTap=ct}
 pts.delete(e.pointerId)
};
cv.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-.00124*e.deltaY),.72,2.22)},{passive:false});
let flat,flatStep=-1;
function setupPoster(){renderer=null;cv.style.opacity=0;flat=true;document.body.classList.add('flat');document.querySelectorAll('fieldset,#play,#orbit,.separator').forEach(o=>o.style.display='none');}
function flatRender(){
 if(!flat)return;const k=(evening?1:0)+(W/H<.886?2:0);
 if(k!==flatStep){poster.src=photos[k];flatStep=k}
 poster.style.transform='scale('+Math.max(1,zoom)+')';
 poster.style.objectPosition=(50+Math.sin(yaw-.363)*22)+'% '+(50+pitch*12)+'%';
}
const photos=[poster.src,'dusk.webp','portrait.webp','portrait-dusk.webp'];
function tr(zh,en){return Play.lang==='en'?en:zh}
function translate(){
 const find=s=>document.querySelector(s);
 const lang=find('[data-langswitch]');
 lang.textContent=tr('EN','中');
 find('h1').textContent=tr('鹈鹕骑车','Pelican Ride');
 find('.small').lastChild.nodeValue=tr('Pelican Ride','Along the coast');
 find('#sunset span').textContent=evening?tr('白天','Day'):tr('黄昏','Dusk');
 find('#orbit span').textContent=tr('环绕','Orbit');
 find('#bell span').textContent=tr('按铃','Ring');
 find('.instructions span').textContent=flat
  ?tr('静态预览 · 启用 WebGL 可观看骑行动画','Still preview · Enable WebGL to ride')
  :tr('拖动环视 · 滚轮缩放','Drag to orbit · Scroll to zoom');
 choices.forEach((e,i)=>e.textContent=tr(['慢行','巡航','疾驰'][i],['Slow','Cruise','Fast'][i]));
 const labels=[
  ['.back-link','返回趣味','Back to Playground'],
  ['[data-langswitch]','English','中文'],
  ['#sunset','切换白天与黄昏','Switch between day and dusk'],
  ['#mute','声音','Sound'],['#full','切换全屏','Full screen'],
  ['#orbit','自动环绕','Orbit automatically'],['#bell','按车铃（空格）','Ring bell (Space)'],
  ['#home','恢复视角（双击画面）','Reset view (double click)']
 ];
 for(let [s,zh,en] of labels){let el=find(s);el.title=tr(zh,en);el.setAttribute('aria-label',el.title)}
 find('fieldset').setAttribute('aria-label',tr('骑行速度','Speed'));
 $('play').title=tr('暂停或继续骑行','Pause or resume');
 $('play').setAttribute('aria-label',pause?tr('继续骑行','Resume'):tr('暂停','Pause'));
 cv.setAttribute('aria-label',tr('海岸公路上骑车的鹈鹕。拖动环视，双指或滚轮缩放，双击复位，空格按铃。','Pelican cycling on the coast. Drag to orbit, pinch or scroll to zoom, double click to reset and press Space to ring.'));
}

try{setup();resize();requestAnimationFrame(step)}catch(e){console.error(e);setupPoster();resize()}
Play.onLang(translate);translate();
window.addEventListener('resize',resize);new ResizeObserver(resize).observe(cv);
document.addEventListener('visibilitychange',()=>{now=0;audio.setEnabled(!document.hidden&&unmuted)});
})();
