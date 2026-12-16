(function(){
'use strict';
const stills={winter:document.getElementById('still').src,spring:"spring.jpg",autumn:"autumn.jpg"};
const portraits={winter:"tall-winter.jpg",spring:"tall-spring.jpg",autumn:"tall-autumn.jpg"};
const T=THREE, D=document, el=id=>D.getElementById(id), canvas=el('scene'), pi=Math.PI, tau=pi*2, {sin,cos,pow,abs,sqrt,max,min,floor}=Math;
let seed=82977;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const range=(a,b)=>a+(b-a)*rnd(), pick=a=>a[floor(rnd()*a.length)],clamp=(v,a,b)=>min(b,max(a,v)),mix=(a,b,t)=>a+(b-a)*t;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s], unit=a=>mul(a,1/(Math.hypot(...a)||1)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],up=(a,h)=>[a[0],a[1]+h,a[2]],lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
function shade(c,k){return min(255,~~((c>>16)*k))<<16|min(255,~~((c>>8&255)*k))<<8|min(255,~~((c&255)*k))}
const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.23,180);
let renderer, gl;
try {gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})||canvas.getContext('webgl',{antialias:true,alpha:false});
if(gl)renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false})}catch(e){console.warn('WebGL fallback',e)}
const skyLight=new T.HemisphereLight(0xe6f1ff,0xe2cbbf,.88),sun=new T.DirectionalLight(0xffedd4, .84);
sun.position.set(-16,27,16);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-20,right:20,top:20,bottom:-20,near:2,far:74});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00089;sun.shadow.normalBias=0;
scene.add(skyLight,sun);scene.fog=new T.FogExp2(0xd2e4ed,.017);
const batches=[];
class Batch{
 constructor(kind='all',type='lit',cast=true,receive=true){this.kind=kind;this.type=type;this.cast=cast;this.receive=receive;this.len=0;this.p=new Float32Array(12288);this.c=new Uint8Array(12288);batches.push(this)}
 tri(a,b,d,h,j=h,k=h){
 const i=this.len;if(i+9>this.p.length){let p=new Float32Array(this.p.length*2),c=new Uint8Array(p.length);p.set(this.p);c.set(this.c);this.p=p;this.c=c}
 let p=this.p,c=this.c;
 p[i]=a[0];p[i+1]=a[1];p[i+2]=a[2];p[i+3]=b[0];p[i+4]=b[1];p[i+5]=b[2];p[i+6]=d[0];p[i+7]=d[1];p[i+8]=d[2];c[i]=h>>16;c[i+1]=h>>8;c[i+2]=h;c[i+3]=j>>16;c[i+4]=j>>8;c[i+5]=j;c[i+6]=k>>16;c[i+7]=k>>8;c[i+8]=k; this.len+=9
 }
 quad(a,b,c,d,h,j=h,k=h,l=h){this.tri(a,b,d,h,j,l);this.tri(b,c,d,j,k,l)}
 finish(){
 if(!this.len)return;
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(this.p.slice(0,this.len),3));g.setAttribute('color',new T.BufferAttribute(this.c.slice(0,this.len),3,true));this.p=this.c=null;
 let opt={side:T.DoubleSide,vertexColors:true},m;
 if(this.type==='flat')m=new T.MeshBasicMaterial(opt);
 else {g.computeVertexNormals();m=this.type==='bronze'?new T.MeshPhongMaterial({...opt,specular:0xc0a46e,shininess:35}):new T.MeshLambertMaterial(opt)}
 m.shadowSide=T.DoubleSide;let o=this.mesh=new T.Mesh(g,m);o.castShadow=this.cast;o.receiveShadow=this.receive;scene.add(o)
 }
}
const architecture=new Batch(),bronze=new Batch('all','bronze'),lit=new Batch('all','flat',false,false),snow=new Batch('winter'),leaf=new Batch('bloom'),needles=new Batch(), distant=new Batch('all','lit',false,false),snowFar=new Batch('winter','lit',false,false),stones=new Batch(),earth=new Batch(), striker=new Batch(), foliage=new Batch('bloom','lit',false,true);
function box(g,x,y,z,w,h,d,c){
 let l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,n=z-d/2,f=z+d/2,A=[l,b,n],B=[r,b,n],C=[r,b,f],E=[l,b,f],F=[l,t,n],G=[r,t,n],H=[r,t,f],I=[l,t,f];
 g.quad(A,B,C,E,c);g.quad(I,H,G,F,c);g.quad(E,C,H,I,c);g.quad(B,A,F,G,c);g.quad(A,E,I,F,c);g.quad(C,B,G,H,c)
}
function rod(g,a,b,r,s,c,n=8,cap=true){
 const dir=unit(sub(b,a)),u=unit(cross(dir,abs(dir[1])>.9?[0,0,1]:[0,1,0])),v=cross(dir,u);
 let last,l2;for(let i=0;i<=n;i++){let t=tau*i/n,k=add(mul(u,cos(t)),mul(v,sin(t))),p=add(a,mul(k,r)),q=add(b,mul(k,s));if(i){g.quad(last,p,q,l2,c);if(cap){g.tri(a,p,last,c);g.tri(b,l2,q,c)}}last=p;l2=q}
}
function cyl(g,x,y,z,r,h,c,n=12,r2=r){rod(g,[x,y,z],[x,y+h,z],r,r2,c,n)}
function turn(g,x,y,z,profile,c,n=24){
 for(let i=0;i<n;i++){let a=tau*i/n,b=tau*(i+1)/n,p,q;for(let [r,h,k]of profile){let u=[x+cos(a)*r,y+h,z+sin(a)*r],v=[x+cos(b)*r,y+h,z+sin(b)*r];if(p)g.quad(p,u,v,q,k||c);p=u;q=v}}
}
let ico=[0,1].map(n=>new T.IcosahedronGeometry(1,n).attributes.position.array);
function lump(g,x,y,z,w,h,d,c,level=0,noise=.08,angle=0){
 let ar=ico[level],f=range(-5,5),co=cos(angle),si=sin(angle);
 function pt(i){let a=ar[i],b=ar[i+1],l=ar[i+2],j=1+noise*sin(a*4+b*6+l*5+f);return [x+(w*a*co-l*d*si)*j,y+h*b*j,z+(a*w*si+l*d*co)*j]}
 for(let i=0;i<ar.length;i+=9)g.tri(pt(i),pt(i+3),pt(i+6),c)
}
function texture(w,h,fn){let cv=D.createElement('canvas');cv.width=w;cv.height=h;fn(cv.getContext('2d'),w,h);let tex=new T.CanvasTexture(cv);tex.anisotropy=4;return tex}
const hazeTex=texture(96,96,g=>{let grad=g.createRadialGradient(48,48,0,48,48,48);grad.addColorStop(0,'#fff');grad.addColorStop(.24,'rgba(255,255,255,.56)');grad.addColorStop(.6,'rgba(255,255,255,.13)');grad.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=grad;g.fillRect(0,0,96,96)});
function glow(x,y,z,w,opacity=.36){let o=new T.Sprite(new T.SpriteMaterial({map:hazeTex,color:0xffa841,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity}));o.position.set(x,y,z);o.scale.set(w,w,1);scene.add(o)}
function shadeGround(x,z,w,d,opacity=.46,y=.018){let o=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:hazeTex,transparent:true,color:0x172631,depthWrite:false,opacity}));o.rotation.x=-pi/2;o.position.set(x,y,z);scene.add(o)}

const A=architecture, red=0xa43721, wood=0x632d20, ebony=0x391f1b, copper=0xab602e, gold=0xe3ad58, teal=0x306365, slate=0x293c48, stone=0x85827e, white=0xe6f3ff;
function roof(x,z,y,W,L,H,R,lift,small=false){
 const s=small?.5:1,tiles=small?10:18, height=t=>y+H*pow(1-t,1.9);
 for(let side=0;side<4;side++){
 let front=side%2===0,f=side<2?1:-1;
 function P(t,u,h=0){let X=R+(W-R)*t,Z=L*t;
 return [x+(front?X*u:f*X),height(t)+lift*pow(abs(u),3.6)*pow(t,2.6)+h,z+(front?f*Z:Z*u)]}
 let n=2*Math.ceil((front?W:L)/(small?.38:.225));
 let steps=small?7:12;
 for(let j=0;j<n;j++){
 let u=2*j/n-1,v=2*(j+1)/n-1;
 const tile=pick([0x344856,0x384e59,0x3a4e58,0x405663,0x3c515b]);
 for(let k=1;k<=steps;k++){
 let a=(k-1)/steps,b=k/steps;
 A.quad(P(a,u),P(a,v),P(b,v),P(b,u),tile);
 A.quad(P(a,u,-.19*s),P(a,v,-.19*s),P(b,v,-.19*s),P(b,u,-.19*s),k>steps*.55?wood:ebony);
 snow.quad(P(a,u,.134*s),P(a,v,.134*s),P(b,v,.134*s),P(b,u,.134*s),white);
 if(k>steps*.28&&!small){
 let mid=(u+v)/2,r=(.012+.036*b)*s;
 rod(A,P(a,mid,.01),P(b,mid,.01),r-.003,r,0x4f646e,5,false);
 }
 }
 function edge(a,b,c,t=1){A.quad(P(t,u,a*s),P(t,v,a*s),P(t,v,b*s),P(t,u,b*s),c)}
 edge(-.22,-.05,ebony);edge(-.05,.028,slate);
 edge(-.27,-.22,copper);edge(-.32,-.27,wood);
 edge(-.37,-.32,gold,.974);edge(-.56,-.37,red,.974);
 edge(-.605,-.56,ebony,.974);
 snow.quad(P(1,u,.135*s),P(1,v,.135*s),P(1,v,.002),P(1,u,.002),0xd6e6f4);
 const mid=(u+v)/2;
 let tip=P(1,mid,-.051*s),out=add(tip,front?[0,0,.065*f*s]:[.065*f*s,0,0]);
 rod(A,tip,out,.087*s,.087*s,0x263741,8);
 if(!small){
 const cap=add(out,front?[0,0,.014*f]:[.014*f,0,0]);rod(A,out,cap,.044,.044,j%4===0?gold:0x718187,7);
 if(j%2===0)lump(snow,...P(1,mid,.085),front?.225:.115,.089,front?.115:.225,0xddebf6);
 rod(A,P(.56,mid,-.23),P(.95,mid,-.47),.065,.067,0x502419,5,false);
 }
 }
 if(front)for(let f of [-1,1]){
 let p=P(0,f,.07*s);for(let k=1;k<=steps;k++){let q=P(k/steps,f,(.074+.22*pow(k/steps,6))*s);
 rod(A,p,q,.154*s,.154*s,slate,9);rod(snow,up(p,.114*s),up(q,.114*s),.128*s,.13*s,white,7);p=q}
 const v=[f*.18*s,.25*s,(side===0?1:-1)*.14*s];
 rod(A,p,add(p,v),.165*s,.094*s,slate,8);lump(A,...add(p,v),.095*s,.12*s,.095*s,gold);
 if(!small){let tail=P(.98,f,-.43);rod(A,tail,up(tail,-.22),.012,.012,gold,6);cyl(A,tail[0],tail[1]-.44,tail[2],.103,.22,copper,8,.047);lump(A,...up(tail,-.472),.033,.046,.033,gold)}
 }
 }
 const Y=y+H;
 if(R>.1){
 box(A,x,Y+.057*s,z,2*R+.26*s,.3*s,.34*s,slate);box(A,x,Y+.188*s,z,R*2+.36*s,.085*s,.46*s,0x51616b);
 rod(snow,[x-R-.1,Y+.245*s,z],[x+R+.1,Y+.245*s,z],.159*s,.158*s,white,9);
 for(let f of [-1,1]){
 let p=[x+R*f,Y+.046*s,z];
 for(let [dx,h,w]of[[.21,.24,.226],[.34,.54,.135],[.24,.79,.04]]){let q=[x+(R+dx*s)*f,Y+h*s,z];rod(A,p,q,.19*s,w*s,slate);p=q}
 lump(A,x+f*R,Y+.41*s,z,.12*s,.135*s,.119*s,gold);
 }
 }else{
 turn(A,x,Y,z,[[.27,-.15],[.25,.05],[.31,.1,gold],[.175,.21],[.095,.39],[.19,.49,gold],[.11,.61,gold],[0,.93,gold]],slate,12);
 }
}
function pillar(x,z,b,h,r){
 let s=r/.2;
 cyl(A,x,b,z,r*1.66,.16*s,0x605f5d,12,r*1.55);cyl(A,x,b+.16*s,z,r*1.36,.19*s,0x979087,12,r*1.2);
 cyl(A,x,b+.35*s,z,r,h-b-.35*s,red,16,r*.94);
 for(let [y,k,w,c] of [[b+.32*s,1.17,.14,ebony],[b+.45*s,1.12,.035,gold],[h-.29,1.03,.044,gold],[h-.23,1.065,.125,teal],[h-.105,1.14,.07,gold]])cyl(A,x,y,z,r*k,w,c,16);
}
function bracket(x,z,h,s=1){
 const B=(y,w,d,H,c)=>box(A,x,h+y*s,z,w*s,H*s,d*s,c);
 B(0,.55,.55,.18,wood);B(.1,.46,.46,.05,gold);
 for(let tier=0;tier<2;tier++){
 let y=.2+tier*.27,w=.85+tier*.52;
 B(y,w,.24,.135,tier?wood:teal);B(y+.014,.24,w,.135,tier?teal:wood);
 for(let f of [-1,1])for(let axis of [0,1]){
 let k=f*(w/2-.09)*s,dx=axis?k:0,dz=axis?0:k;
 box(A,x+dx,h+(y+.104)*s,z+dz,.19*s,.12*s,.19*s,red);
 box(A,x+dx,h+(y+.17)*s,z+dz,.265*s,.06*s,.265*s,tier?copper:gold)
 }}
}
function lantern(x,y,z,s=1){
 const shape=[[.02,0],[.146,0],[.19,.052],[.26,.177],[.295,.33],[.26,.5],[.19,.61],[.14,.66],[0,.66]];
 rod(A,[x,y+.62*s,z],[x,y+1.07*s,z],.015,.015,ebony,6);
 turn(lit,x,y,z,shape.map(([r,h],i)=>[r*s,h*s,[0,0xe63c16,0xff5016,0xff8022,0xffac3d,0xff8528,0xff5c19,0xc3340f,0][i]]),0xe74818,14);
 for(let k of [-.05,.62]){cyl(A,x,y+k*s,z,.157*s,.098*s,ebony);cyl(A,x,y+(k+.04)*s,z,.16*s,.026*s,gold)}
 for(let j=0;j<10;j++){let t=j*tau/10;
 let p;for(let [r,h]of shape.slice(1,-1)){let q=[x+cos(t)*r*s,y+h*s,z+sin(t)*r*s];if(p)rod(A,p,q,.009*s,.009*s,0xcc3617,4,false);p=q}}
 cyl(A,x,y-.36*s,z,.047*s,.25*s,red,7,.026*s);cyl(A,x,y-.117*s,z,.048*s,.069*s,gold);
 glow(x,y+.31*s,z+.24*s,1.88*s,.54);
}
function rail(x,z,x2,z2,b,h,n){
 for(let j=0;j<=n;j++){
 let X=mix(x,x2,j/n),Z=mix(z,z2,j/n);
 box(A,X,b+h/2,Z,.139,h+.08,.139,red);box(A,X,b+h+.082,Z,.18,.083,.18,ebony);
 cyl(A,X,b+h+.117,Z,.073,.101,copper,8,.013);
 }
 for(let u of [.21,.82])box(A,(x+x2)/2,b+h*u,(z+z2)/2,abs(x-x2)+.087,.09,abs(z-z2)+.087,red);
}
function platform(x,z,w,d,h,sw,steps){
 box(A,x,h*.42,z,w-.2,h*.83,d-.2,0x605e59);box(A,x,.09,z,w+.13,.18,d+.13,0x737675);
 box(A,x,h-.183,z,w,.12,d,0x484c4c);
 box(A,x,h-.075,z,w+.17,.15,d+.17,0xa59d90);
 for(let j=0;j<steps;j++){
 let height=h*(1-j/steps),Z=z+d*.5+.24+j*.404;
 box(A,x,height/2,Z,sw,height,.406,0x726e68);box(A,x,height-.041,Z+.025,sw+.085,.086,.451,0xafaba2);
 for(let f of [-1,1])box(snow,x+f*(sw/2-.14),height+.013,Z,.386,.053,.401,white);
 }
 for(let f of [-1,1]){let p=[x+f*(sw/2+.18),h+.096,z+d*.5-.05],q=[p[0],.13,z+d*.5+steps*.404+.28];rod(A,p,q,.225,.225,stone,4);rod(snow,up(p,.122),up(q,.122),.183,.183,white,6)}
 shadeGround(x,z,w*1.58,d*1.7,.83)
}
function hall(){
 const x=-4,z=-4;
 platform(x,z,10.96,7.6,.91,4.05,5);
 box(A,x,2.7,z-.33,9.1,3.6,5.38,ebony);
 for(let j=-4;j<=4;j++){
 let X=x+j*.96;
 box(A,X,2.36,-1.61,.91,2.9,.12,j?wood:ebony);
 if(abs(j)>=2){
 box(lit,X,2.63,-1.532,.763,1.91,.028,abs(j)%2?0xe69953:0xffcb77);
 for(let k=-2;k<=2;k++)box(A,X+k*.135,2.63,-1.495,.027,1.90,.046,wood);
 for(let k=-4;k<=4;k++)box(A,X,2.63+k*.21,-1.487,.795,.034,.04,wood);
 }else{
 for(let k=-2;k<=2;k++)box(A,X+k*.157,2.39,-1.539,.102,2.766,.046,0x4c2418);
 for(let k=0;k<4;k++)for(let f of [-1,1])lump(A,X+f*.31,1.56+.492*k,-1.47,.039,.046,.03,copper);
 }
 for(let h of [1.04,1.55,3.61])box(A,X,h,-1.45,.93,.09,.09,red)
 }
 for(let f of [-1,1]){
 for(let k=0;k<4;k++){
 let Z=-1.9-k*1.43;box(lit,x+f*4.56,2.6,Z,.04,1.9,1.15,0xe79651);
 for(let i=-3;i<=3;i++)box(A,x+f*4.6,2.6,Z+i*.16,.06,1.95,.046,wood);
 }
 rail(x+f*2.33,-.43,x+f*5.24,-.43,.91,.81,4);rail(x+f*5.24,-.43,x+f*5.24,-7.38,.91,.81,7);
 for(let a of [1.88,4.64])lantern(x+f*a,2.82,-.05,a>4?.97:1.14);
 }
 for(let dx of [-4.84,-2.52,-1.55,1.55,2.52,4.84])for(let Z of [-.93,-6.98]){
 pillar(x+dx,Z,.91,4.08,.173);bracket(x+dx,Z,4.04,1.15);
 }
 for(let f of [-1,1]) for(let Z of [-2.91,-5.1]){pillar(x+f*4.84,Z,.91,4.08,.18);bracket(x+f*4.84,Z,4.04)}
 for(let [h,w,d,a,c]of [[3.97,10.26,6.56,.24,wood],[4.108,10.48,6.61,.06,gold],[4.27,10.56,6.43,.21,teal],[4.51,11.13,6.99,.143,red],[4.65,11.54,7.39,.12,wood],[4.79,11.8,7.74,.1,copper],[4.98,12.17,8.05,.263,ebony]])box(A,x,h,z,w,a,d,c);
 for(let k=-10;k<=10;k++){box(A,x+k*.48,4.375,-.44,.29,.15,.41,red);box(A,x+k*.48,4.37,-.22,.175,.082,.067,copper)}
 roof(x,z,5.28,6.56,4.88,2.18,2.82,.86);
 box(A,x,6.384,z,7.48,1.32,4.5,ebony);
 for(let j=-7;j<=7;j++)box(A,x+j*.51,6.572,-1.72,.113,.835,.15,red);
 for(let [h,w,d,a,c] of [[6.12,7.76,4.71,.08,copper],[6.26,7.81,4.76,.132,red],[6.61,7.96,4.87,.133,teal],[6.728,8.12,4.91,.07,gold],[6.8,8.3,5.08,.13,wood],[7.02,8.55,5.22,.149,red],[7.22,8.87,5.36,.15,ebony]])box(A,x,h,z,w,a,d,c);
 for(let i=-5;i<=5;i++)bracket(x+i*.683,-1.65,6.42,.715);
 roof(x,z,7.48,4.97,3.04,1.84,2.92,.63);
 box(A,x,3.93,-.127,2.23,.94,.154,ebony);
 const plaque=texture(768,300,(g,w,h)=>{g.fillStyle='#172d30';g.fillRect(0,0,w,h);g.strokeStyle=g.fillStyle='#eac280';g.lineWidth=10;g.strokeRect(11,11,w-22,h-22);g.lineWidth=3;g.strokeRect(26,26,w-52,h-52);g.textBaseline='middle';g.textAlign='center';g.font='bold 188px KaiTi,STKaiti,serif';[...'松隐寺'].forEach((s,i)=>g.fillText(s,172+212*i,159))});
 let sign=new T.Mesh(new T.PlaneGeometry(2.086,.836),new T.MeshBasicMaterial({map:plaque}));sign.position.set(x,3.93,-.036);scene.add(sign);
}
const bellPos=new T.Vector3(5,2.57,3);
function pavilion(){
 const x=5,z=3;
 platform(x,z,4.72,4.25,.48,2.79,3);
 for(let f of [-1,1])for(let q of [-1,1]){
 let X=x+f*1.83,Z=z+q*1.55;
 pillar(X,Z,.48,4.06,.199);bracket(X,Z,4.07,1.05);
 for(let d=0;d<2;d++){
 let p=[X,3.43,Z],v=d?[-f*.78,.62,0]:[0,.62,-q*.78];
 rod(A,p,add(p,v),.12,.139,wood,6);rod(A,up(p,-.048),add(up(p,-.046),v),.047,.05,copper,6)
 }
 }
 for(let f of [-1,1]){
 rail(x+f*2.06,1.1,x+f*2.06,4.04,.48,.68,4);
 box(A,x+f*1.83,4.05,z,.37,.26,3.94,wood);
 box(A,x,4.054,z+f*1.55,4.44,.27,.33,red);
 box(A,x,4.18,z+f*1.55,4.53,.047,.36,gold)
 }
 for(let [h,w,d,a,c]of [[4.38,4.64,3.92,.144,teal],[4.56,5.1,4.58,.098,copper],[4.69,5.31,4.72,.17,wood],[4.84,5.79,5.11,.128,red]])box(A,x,h,z,w,a,d,c);
 roof(x,z,5.03,3.23,2.97,1.77,0,.706);
 rod(A,[x-1.97,4.02,z],[x+1.97,4.02,z],.191,.191,ebony,12);
 for(let f of [-1,1]){cyl(bronze,x+.19*f,3.53,z,.034,.52,gold);lump(bronze,x+f*.134,3.55,z,.136,.166,.077,0x906433,1)}
 let brass=0xa27438,patina=0x445042;
 turn(bronze,x,1.49,z,[[.04,.296],[.79,.092,0x302b22],[.89,.016,0x251d17],[.996,0,0x443524],[1,.069,brass],[.965,.134,gold],[.914,.178],[.813,.355],[.79,.486],[.749,1.303],[.694,1.58],[.603,1.783],[.372,1.89],[.179,1.93],[0,1.95]],patina,56);
 for(let [h,r,w]of [[.206,.908,.034],[.34,.827,.028],[.459,.804,.047],[.552,.798,.017],[1.02,.778,.02],[1.274,.766,.033],[1.54,.722,.051],[1.656,.675,.032],[1.81,.577,.046]]){
 turn(bronze,x,1.49+h,z,[[r-.028,-w],[r+.007,-w*.35],[r,.55*w,gold],[r-.031,w]],brass,48)
 }
 for(let j=0;j<24;j++){
 let a=tau*j/24;for(let k=0;k<3;k++){let r=.737+.012*k;lump(bronze,x+r*cos(a),2.954-k*.148,z+r*sin(a),.044,.044,.044,0xc1954b)}
 if(j%3===0){let X=x+.763*cos(a),Z=z+.763*sin(a);lump(bronze,X,2.277,Z,.179,.173,.058,brass,1,.01,a-pi/2);lump(bronze,x+.805*cos(a),2.277,z+.805*sin(a),.1,.1,.035,0xd5ac5b,1,.012,a-pi/2)}
 }
 shadeGround(x,z,3.7,2.4,.7,.49);
 // Wooden mallet on two suspension cords. Local pivot is the crossbeam.
 for(let a of [-.66,.66])rod(striker,[a,0,0],[a,-2.58,0],.024,.022,0xbc8a4f);
 rod(striker,[-1,-2.6,0],[1,-2.6,0],.142,.142,0x80391b,16);
 for(let a of [-.87,-.72,-.64,.62,.71,.87])rod(striker,[a,-2.6,0],[a+.064,-2.6,0],.158,.158,abs(a)>.82?0x35261d:0xc69355,16);
 rod(striker,[-1.015,-2.6,0],[-.998,-2.6,0],.132,.132,0xc58249,16);
}

const roosts=[[9.09,6.28,3.14],[6.98,7.03,-1.32],[2.87,6.72,-1.76],[4.19,8.06,-6.36],[-10.11,6.703,1.45],[-11.7,7.4,-4.7]];
function cedar(x,z,h,r,near=true,base=0){
 const g=near?needles:distant,sg=near?snow:snowFar;
 let brown=pick([0x50382d,0x54382a,0x573f31]),pine=pick([0x214f43,0x1f514c,0x24584e,0x285442]),a=rnd()*tau;
 cyl(g,x,base,z,.029*h,h,brown,near?10:5,.021);
 if(near)shadeGround(x,z,r*3,r*2);
 const tiers=near?11:8;
 lump(sg,x,base+h*.984,z,h*.023,h*.034,h*.026,0xedf5ff);cyl(g,x,base+h*.89,z,h*.029,h*.115,pine,7,.008);
 for(let t=0;t<tiers;t++){
 let f=t/tiers,y=base+h*(.148+.926*f),len=r*pow(1-f,.585)*range(.87,1.17),arms=near?7:5;
 a+=2.35;
 for(let j=0;j<arms;j++){
 let dir=a+j*tau/arms+range(-.18,.18),dx=cos(dir),dz=sin(dir),l=len*range(.72,1.17),sy=y+range(-.014,.014)*h,k=(l*.13+.10)*range(.83,1.3),width=l*range(.27,.43),droop=l*range(.22,.43);
 function at(u,v,b){return [x+dx*l*u-dz*width*v,sy-droop*(1.4*u-.53*u*u)+k*b,z+dz*l*u+dx*width*v]}
 if(near&&t<8)rod(g,at(0,0,0),at(.79,0,0),.046,.016,brown,5,false);
 let c=shade(pine,range(.77,1.22)),ice=pick([0xe3f0ff,0xf3fbff,0xe6f1ff,0xddecf5]);
 const n=near?6:3;
 let last,old;
 for(let i=0;i<=n;i++){
 const u=i/n,v=(.21+.94*sin(pi*pow(u,.92)))*(near?range(.79,1.13):1),m=range(.69,1.22),q=.69+.54*sin(pi*u),center=at(u,0,q*.57);
 let body=[at(u,-v,-.08*m),center,at(u,.93*v,-.12*m),at(u,0,-.46)];
 let bank=[at(u,-.86*v,.14),at(u,0,q*1.15),at(u,.79*v,.17)];
 if(i){
 for(let j=0;j<(near?4:2);j++){let w=(j+1)%4;g.quad(last[j],body[j],body[w],last[w],j>1?shade(c,.72):c)}
 for(let j=0;j<2;j++)sg.quad(old[j],bank[j],bank[j+1],old[j+1],ice);
 if(near)for(let side of [-1,1]){
 let idx=1+side;
 let end=at(u+range(.035,.14),side*(v+range(.09,.42)),range(-.93,-.41));
 g.tri(last[idx],body[idx],end,c);g.tri(last[1],end,body[idx],shade(c,1.07));
 if(i%2===1&&t<9){let P=at(u+.024,side*v*.78,.23);lump(sg,...P,l*.19,k*.36,width*.34,ice,0,.16,dir+side*.35)}
 if(i>1&&t<9)for(let f=0;f<2;f++){
 let p=lerp(last[idx],body[idx],rnd());g.tri(p,up(p,k*.43),add(lerp(p,end,.81),[dx*.09,-k*range(.13,.51),dz*.09]),shade(c,range(.72,1.15)));
 }
 }
 }
 last=body;old=bank;
 }
 if(near&&t<9)lump(sg,...at(.96,0,.57),.145*l,.32*k,.216*width,ice,0,.12,dir)
 }
 }
}
const bark=new Batch('bloom'), blossomColors=[0xffd5df,0xffbccf,0xf6a0b1,0xe994a8,0xffe2eb,0xec96ac],mapleColors=[0xf26416,0xe23c0c,0xc02609,0x9b1a06,0xffa018,0xe84e16];
function leafTree(x,z,h,w){
 let base=[x,0,z],trunk=[x+range(-.54,.54),h*.36,z+range(-.24,.24)];
 rod(bark,base,trunk,.041*h,.027*h,0x463027,9);shadeGround(x,z,5,4);
 function fork(p,a,length,y,r,d){
 let q=add(p,[cos(a)*length,y,sin(a)*length]);
 rod(bark,p,q,r,r*.61,d===0?0x52342c:0x4a3029,6);
 if(d>0&&y<length)rod(bark,up(p,r*.75),up(q,r*.48),r*.61,r*.47,0x5c4337,5);
 if(d>0)for(let j of [-1,1])fork(q,a+j*range(.34,1.22),length*range(.48,.83),y*range(.31,1.2)+.06,r*.57,d-1);
 else {
 let l=w*range(.13,.24);
 for(let k=0;k<3;k++){
 let t=add(q,[range(-.82,.82)*l,k*.3*l,range(-.65,.65)*l]);
 let c=pick(blossomColors);lump(leaf,...t,l*.815,l*.47,l*.76,c,0,.16,a);
 for(let j=0;j<5;j++){
 let theta=tau*j/5+a,dx=cos(theta),dz=sin(theta);
 sprays.push([add(t,[l*.73*dx,l*(.32*cos(theta*3.3)+.063),l*.73*dz]),l*.995,Math.asin(sin(theta+pi/2))*.63,.9+.093*sin(a*5+j)]);
 }
 for(let i=0;i<24;i++){
 let b=rnd()*tau,dx=cos(b),dz=sin(b),u=add(t,[l*dx*range(.51,1.37),range(-.75,.81)*l,l*dz*range(.6,1.27)]),s=range(.026,.057);
 foliage.tri(up(u,s*1.55),add(u,[s*dx,0,s*dz]),add(u,[-s*dx,0,-s*dz]),pick(blossomColors));
 }
 }
 }
 }
 for(let i=0;i<8;i++)fork(lerp(base,trunk,range(.6,.99)),i*2.401,w*range(.21,.54),h*range(.1,.323),h*.019,3)
}
function stoneLight(x,z,s){
 function tower(y,w,d,c,top=w){cyl(stones,x,y*s,z,w*s,d*s,c,8,top*s)}
 tower(0,.594,.21,stone,.478);tower(.205,.37,.22,0x777771,.18);tower(.419,.174,.816,0x777973,.143);tower(1.18,.19,.26,0x989388,.49);tower(1.43,.53,.126,0x646763);
 box(lit,x,1.834*s,z,.5*s,.53*s,.5*s,0xffcf6e);
 for(let f of [-1,1])for(let q of [-1,1])box(stones,x+f*.268*s,1.84*s,z+q*.268*s,.1*s,.6*s,.1*s,0x55595a);
 tower(2.11,.671,.089,0x535a60,.672);tower(2.19,.672,.3,stone,.162);tower(2.48,.145,.117,0x555655,.121);tower(2.59,.163,.21,stone,.013);
 cyl(snow,x,2.234*s,z,.666*s,.299*s,white,8,.192*s);lump(snow,x,2.71*s,z,.143*s,.12*s,.157*s,white);
 glow(x,1.84*s,z+.28*s,1.77*s,.57);shadeGround(x,z,2,2,.72)
}
const floorG=new Batch(),paver=new Batch(),scatter=new Batch('bloom','lit',false);
function garden(){
 box(floorG,0,-.174,0,105,.34,110,0xffffff);
 function tile(x,z,w,d,a,h){
 let pts=[[-.43,-.5],[.38,-.5],[.5,-.34],[.5,.45],[.415,.5],[-.438,.5],[-.5,.383],[-.5,-.412]].map(([u,v])=>[x+w*u*cos(a)-d*v*sin(a),h+range(-.004,.004),z+d*v*cos(a)+w*u*sin(a)]),c=pick([0x82807c,0x96918a,0x9f978d,0x747576,0x909092]);
 for(let j=0;j<8;j++){let p=pts[j],q=pts[(j+1)%8];paver.tri([x,h,z],p,q,c);paver.quad(p,q,up(q,-.14),up(p,-.14),0x524c48)}
 }
 for(let i=0;i<60;i++){
 let z=2.38+i*.855,x=-4+min(5.2,(z-2)*.453),w=range(.95,1.52);
 tile(x-1.86+w/2,z,w,.797,.009,.052);tile(x+w-1.196,z,1.244,.799,.013,.059);tile(x+.67+w/2,z,2.362-w,.8,-.01,.064)
 }
 for(let i=0;i<6;i++)for(let j=0;j<2;j++)tile(.09+i*1.017,6.82+j*.8,.963,.735,.023,.054);
 for(let i=0;i<102;i++){
 let x=range(-19,19),z=range(-16,18);
 if((x>-10&&x<8.5&&z<8.5&&z>-9)||(z>8&&x>-4&&x<6))continue;
 let w=range(.4,1.65),h=w*range(.45,1.21);
 lump(stones,x,.17*h,z,w,h,w*.86,pick([0x555958,0x736f64,0x515961]),1,.21);
 lump(snow,x,.66*h,z,.995*w,h*.64,w*.84,white,1,.115);
 }
 function bush(x,z,w){
 shadeGround(x,z,w*4,w*3);
 for(let i=0;i<8;i++){
 let X=x+range(-1,1)*w,Z=z+range(-.71,.71)*w,h=range(.3,.89)*w;
 lump(needles,X,h*.59,Z,.74*w,h*.78,.64*w,pick([0x345446,0x375430,0x546332]),1,.18);
 lump(snow,X,h*.93,Z,.74*w,h*.63,.634*w,white,1,.102)
 }}
 for(let p of [[1.5,2.8,.78],[2.15,1.17,.66],[7.8,6.7,.96],[7.4,8.8,1.24],[4.9,11,1.14],[-8.4,2.9,1.12],[-9.2,5.3,.94],[-6.1,6.51,.79],[-5.65,8.36,1.18],[-4.6,10.3,1.15],[6.2,13.4,1.09],[6,16.01,1.12],[-2.94,15.21,1.31],[-3.5,12.6,.9],[.12,1.62,.71],[-1,.56,.46]])bush(...p);
 for(let f of [-1,1]){rail(f*10,-9.3,f*10,6.34,0,1.22,10);rail(f*3,-9.3,f*10,-9.3,0,1.22,5)}
 stoneLight(-6.85,3.44,1.19);stoneLight(-4.57,7.56,.87);stoneLight(.619,3.25,.93);stoneLight(6.98,7,.84);
 for(let i=0;i<1640;i++){
 let x=range(-15,15),z=range(-4,15),a=tau*rnd(),r=range(.025,.083),u=cos(a)*r,v=sin(a)*r;
 scatter.tri([x-u,.079,z-v],[x+u,.079,z+v],[x+v*.77,.093,z-u*.77],pick(blossomColors))
 }
 for(let [x,z,h,w]of [[9.74,2.76,8.8,2.62],[7.27,-1.96,9.62,2.41],[2.4,-2.56,9.82,2.07],[4.3,-6.7,10,2.45],[-10.87,.81,9.1,2.813],[-12.19,-4.79,10.11,2.83],[-10.85,5.1,11.43,3.1],[10.72,6.8,10.24,2.94],[-11.35,9.02,7.26,2.37],[10.33,-4.99,9.6,2.68]])cedar(x,z,h,w);
 for(let i=0;i<66;i++){let x=range(-35,35),z=range(-31,-12);cedar(x,z,range(4.3,12),range(1.5,3.14),false,-.14)}
 for(let f of [-1,1])for(let i=0;i<18;i++)cedar(f*range(16,27),range(-14,16),range(5.1,12.8),range(1.3,3.5),false);
 leafTree(-10.74,4.12,7.53,3.15);leafTree(11.39,5.5,7.63,3.18);leafTree(1.16,.28,3.095,1.245);leafTree(-11.92,-7.51,10.92,4.44);leafTree(11.78,-6,9.42,3.86);
}
function tintLeaves(){
 for(let batch of [leaf,foliage,scatter]){
 let attr=batch.mesh.geometry.attributes.color,a=attr.array;
 if(!batch.original)batch.original=a.slice();
 if(season==='spring')a.set(batch.original);
 else for(let i=0;i<a.length;i+=3){let b=batch.original,c=mapleColors[blossomColors.indexOf(b[i]<<16|b[i+1]<<8|b[i+2])];a[i]=c>>16;a[i+1]=c>>8;a[i+2]=c}
 attr.needsUpdate=true;
 }
}

let sky,stars,petalData=[],palettes={
 winter:['#337cb8','#d6e8ef','#fff7e9','#a0bdd0','#577e93','#aac6d5',0xcae0ed,0xd9e6f2,0xffe3c3,0xfff9ee],
 spring:['#649bcb','#e2f1f2','#fff2db','#a3c4d5','#5b897e','#abc9c4',0xd9e4dc,0x899754,0xffe0bd,0xffb6ce],
 autumn:['#658db6','#f9e2be','#fff6cd','#c6aa98','#686b6b','#cfb69b',0xf0d8ba,0xa3874e,0xffd59d,0xff6a18]};
function skyMap(mode){
 let p=palettes[mode],st=seed;seed=9775;
 let map=texture(2560,960,(g,w,h)=>{
 g.scale(.625,.625);w=4096;h=1536;
 const Y=922,S=1056;
 let grad=g.createLinearGradient(0,639,0,Y+17);
 grad.addColorStop(0,p[0]);grad.addColorStop(.72,p[1]);grad.addColorStop(1,p[2]);g.fillStyle=grad;g.fillRect(0,0,w,h);
 function shine(x,y,r,co){let a=g.createRadialGradient(x,y,0,x,y,r);a.addColorStop(0,co);a.addColorStop(1,'rgba(255,255,244,0)');g.fillStyle=a;g.fillRect(x-r,y-r,r*2,r*2)}
 let X=w/2+247;shine(X,Y-168,216,'rgba(255,238,196,.98)');shine(X,Y-168,89,'#fff8ca');g.beginPath();g.arc(X,Y-168,30,0,tau);g.fillStyle='#fffefa';g.fill();
 for(let k=0;k<86;k++){
 let x=rnd()*w,y=range(471,Y-45),l=range(20,144);
 for(let j=0;j<12;j++){g.fillStyle='rgba(255,252,241,.087)';g.beginPath();g.ellipse(x+range(-l,l),y+range(-8,8),range(14,87),range(1,7),-.045,0,tau);g.fill()}
 }
 function jagged(n){let ar=new Float32Array(w+1);for(let step=n;step>=2;step/=2){let v=range(-1,1);for(let i=0;i<w;i+=step){let u=range(-1,1);for(let j=0;j<step;j++)ar[i+j]+=mix(v,u,j/step)*pow(step,.74);v=u}}return ar}
 for(let k=0;k<4;k++){
 let noise=jagged(256),crag=jagged(64),ridge=[];
 for(let i=0;i<=w;i++){
 let u=i-w/2;
 let f=sin(u*.012+k*2.9)+.37*sin(u*.03+k)+.25*cos(u*.017-k);
 let tall=k===0?34*Math.exp(-(((u+75)/66)**2))+28*Math.exp(-(((u-414)/92)**2)):0;
 ridge.push(Y-127+45*k+(k===0?.78:.72)*noise[i]+f*(k===0?24:18)-tall)
 }
 const c=g.createLinearGradient(0,Y-265+k*57,0,Y+69+k*36);c.addColorStop(0,k===0?p[3]:p[4]);c.addColorStop(.52,p[5]);c.addColorStop(1,p[1]);
 g.fillStyle=c;g.beginPath();g.moveTo(0,h);for(let i=0;i<=w;i++)g.lineTo(i,ridge[i]);g.lineTo(w,h);g.fill();
 if(k<2)for(let i=0;i<w-3;i+=3){
 let y=ridge[i],depth=max(0,(Y-y-95)*.98+crag[i]*1.3);
 let light=ridge[i+2]<ridge[i];
 g.fillStyle=light?'rgba(250,249,234,.24)':'rgba(61,98,117,.11)';
 g.beginPath();g.moveTo(i,y);g.lineTo(i+3,ridge[i+3]);g.lineTo(i+12+crag[i],y+depth*.57);g.lineTo(i+11,y+depth*.22);g.fill();
 if(k===0&&depth>40){
 g.fillStyle=light?'rgba(255,253,244,.82)':'rgba(240,248,250,.46)';
 g.beginPath();g.moveTo(i,y);g.lineTo(i+3,ridge[i+3]);g.lineTo(i+6+crag[i]*.94,y+depth*.22);g.lineTo(i+5,y+depth*.139);g.fill()
 }}
 if(k>0)for(let i=0;i<w;i+=1.9){let y=ridge[floor(i)]+1,H=range(2,10)*k*.6;g.fillStyle=c;g.beginPath();g.moveTo(i-2,y);g.lineTo(i+.42,y-H);g.lineTo(i+2,y+.6);g.fill()}
 for(let j=0;j<130;j++){g.fillStyle='rgba(255,254,246,.057)';g.beginPath();g.ellipse(rnd()*w,range(Y-78+54*k,Y+80+39*k),range(28,225),range(1,10),-.024,0,tau);g.fill()}
 }
 });
 seed=st;map.anisotropy=1;return map
}
const skyMaps={};
function landscape(){
 let verts=[],uv=[],idx=[];
 for(let i=0;i<=192;i++){
 let u=i/192,t=(u-.5)*4096/1056,X=sin(t)*82,Z=-cos(t)*82;
 for(let v of [0,1]){verts.push(X,(922-(1-v)*1536)*82/1056,Z);uv.push(u,v)}
 let j=i*2;if(i)idx.push(j-2,j-1,j,j,j-1,j+1)
 }
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
 sky=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide,fog:false,depthWrite:false}));sky.renderOrder=-50;scene.add(sky);
 for(let i=0;i<1120;i++)petalData.push([range(-21,21),range(.04,15.3),range(-19,14),range(.53,1.11),rnd()*tau]);
 let bits=new T.BufferGeometry();bits.setAttribute('position',new T.BufferAttribute(new Float32Array(3*petalData.length),3));
 stars=new T.Points(bits,new T.PointsMaterial({transparent:true,map:hazeTex,opacity:.94,size:.14,sizeAttenuation:true,depthWrite:false}));stars.frustumCulled=false;scene.add(stars);
}
const petalTex=texture(64,64,(g,w,h)=>{g.beginPath();g.ellipse(32,32,14,26,.72,0,tau);g.fillStyle='#fff';g.fill()});
const flakeTex=texture(64,64,g=>{let f=g.createRadialGradient(32,32,2,32,32,30);f.addColorStop(0,'white');f.addColorStop(.48,'rgba(255,255,255,.88)');f.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=f;g.fillRect(0,0,64,64)});
function drift(t){
 const arr=stars.geometry.attributes.position,w=season==='winter';
 for(let i=0;i<petalData.length;i++){
 let [x,y,z,v,p]=petalData[i],u=t*v;
 arr.setXYZ(i,x+sin(p+u*.64)*(w?.8:1.97),15.3-((y+u*(w?.82:1.1))%15.3),z+sin(u*.82+p))
 }
 arr.needsUpdate=true;
}

let sprays=[],petalMesh,leafMaps={};
function branchMap(autumn){
 let old=seed;seed=345;
 const map=texture(384,384,(g,w,h)=>{
 for(let i=0;i<670;i++){
 let t=range(0,tau),len=Math.sqrt(rnd()),r=(.91+.075*cos(t*7)+.05*sin(t*13))*len;
 let x=192+173*r*cos(t),y=192+160*r*sin(t);
 let color=(autumn?mapleColors:blossomColors)[floor(rnd()*6)];color=shade(color,range(.86,1.11)*(1.135-y*.00077));
 g.fillStyle='#'+color.toString(16).padStart(6,'0');
 let s=range(5,16.3);g.save();g.translate(x,y);g.rotate(t+range(-.88,.88));
 if(autumn){
 g.beginPath();g.scale(s*1.32,s*1.32);g.moveTo(0,-1.4);g.lineTo(.22,-.53);g.lineTo(.81,-.94);g.lineTo(.44,-.1);g.lineTo(1.05,-.08);g.lineTo(.41,.4);g.lineTo(.72,.59);g.lineTo(.1,.7);g.lineTo(-.24,1.02);g.lineTo(-.1,.7);g.lineTo(-.71,.59);g.lineTo(-.47,.42);g.lineTo(-1.08,-.11);g.lineTo(-.43,-.12);g.lineTo(-.8,-.98);g.lineTo(-.18,-.52);g.fill()
 }else{
 for(let j=0;j<5;j++){g.beginPath();g.ellipse(0,s*.47,.357*s,.573*s,0,0,tau);g.fill();g.rotate(tau/5)}
 g.beginPath();g.arc(0,0,s*.21,0,tau);g.fillStyle='#da777b';g.fill();
 }
 g.restore()
 }
 });
 seed=old;return map
}
function finishSprays(){
 let p=[],uv=[],id=[],c=[];
 for(let [pos,rad,shift,shadeIndex] of sprays){
 let X=[rad*cos(shift),rad*.17*sin(shift*5),rad*sin(shift)],Y=[.1*rad*sin(shift),rad*.774,.32*rad*cos(shift)];
 let j=p.length/3;
 for(let [a,b]of[[-1,-1],[1,-1],[1,1],[-1,1]]){
 p.push(...add(pos,add(mul(X,a),mul(Y,b))));uv.push((a+1)*.5,(b+1)*.5);
 let v=(.955+.105*b)*shadeIndex;c.push(v,v,v)
 }
 id.push(j,j+1,j+2,j+2,j+3,j);
 }
 let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.setIndex(id);
 petalMesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,alphaTest:.48}));scene.add(petalMesh);sprays.length=0;
}
function gardenDetails(){
 const g=new Batch('bloom'),rubble=new Batch(),tuft=new Batch('all','lit',false);
 for(let [X,Z] of [[-6.32,5.57],[-5,9.73],[-3.53,13],[1.79,4.83],[5.6,10.31],[7.95,7.9],[-7.5,1.14],[6.31,16.7],[-3.63,17.5]]){
 let w=range(.55,1.27);shadeGround(X,Z,4*w,3*w,.54);
 for(let j=0;j<5;j++){
 let x=X+range(-.97,.97),z=Z+range(-.8,.8),r=j===0?w:range(.15,.49),h=range(.55,1.13)*r;
 lump(rubble,x,.146*h,z,r,h,r*.722,pick([0x656963,0x605e55,0x585757]),1,.18);
 lump(snow,x,.684*h,z,.926*r,h*.637,r*.674,0xd5e5f4,1,.096)
 }
 for(let k=0;k<29;k++){
 let a=rnd()*tau,b=range(.76,1.53),p=[X+b*cos(a),.019,Z+b*sin(a)],h=range(.17,.67);
 for(let i=0;i<11;i++){
 let u=rnd()*tau,d=[h*cos(u),0,h*sin(u)],v=[-.054*sin(u),0,.054*cos(u)],q=up(add(p,mul(d,.4)),h*.58),s=up(add(p,d),h*range(.65,1.24)),c=pick([0x637234,0x475e2a,0x839335,0x91a24a]);
 g.quad(p,add(p,v),add(q,v),q,0x405425,0x334525,c,c);g.tri(q,add(q,v),s,c,c,0xa2a446);
 if(i<3&&k%4===0&&h>.47)tuft.tri(p,add(p,mul(v,.37)),s,0x8d6c39)
 }
 }
 }
 for(let i=0;i<56;i++){
 let z=range(2.61,21),x=-4+min(5.2,(z-2)*.453)+(rnd()<.5?-1:1)*range(1.95,2.36);
 if(z>6.38&&z<8.17&&x>0)continue;
 lump(snow,x,.012,z,range(.17,.49),range(.092,.146),range(.42,.77),0xd4e4ef,0,.076)
 }
 for(let i=0;i<42;i++){
 let x=range(-12,12),z=range(1,18);if(x>-6&&x<7)continue;
 shadeGround(x,z,range(.7,2.3),range(.7,2.11),.28);
 }
}
function ornaments(){
 for(let k=0;k<28;k++){
 let a=k*tau/28;
 for(let f of [-1,1]){
 let point=(da,h,r)=>[5+r*cos(a+da),1.49+h,3+r*sin(a+da)];
 const v=point(0,.359,.846),l=point(.084*f,.239,.903),r=point(0,.266,.887);
 bronze.tri(v,l,r,0xbd9556)
 }
 }
 for(let i=-5;i<=5;i++){
 let x=-4+i*.785;
 if(abs(i)>1){
 box(A,x,4.27,-.752,.669,.128,.038,teal);
 for(let f of [-1,1])rod(A,[x+f*.27,4.277,-.778],[x+f*.071,4.276,-.778],.014,.014,copper,4)
 lump(A,x,4.27,-.79,.072,.068,.022,gold)
 }
 for(let f of [-1,1]){
 let X=5+i*.36,Y=4.099-abs(i)*.013;
 if(f>0)rod(A,[X-.163,Y,4.734],[X+.163,Y,4.734],.021,.021,copper,5);
 }
 }
 for(let x of [3.17,6.83]){
 for(let h of [1.41,3.37])for(let k of [-1,1]){
 let r=h<2?.204:.199;cyl(A,x,h+k*.024,4.55,r,.016,copper,16)
 }
 }
 for(let X of [-8.75,-5.79,-2.12,.61]){
 const light=new T.PointLight(0xff8a30,.91,2.62,1.6);light.position.set(X,3.16,.33);scene.add(light)
 }
 const light=new T.PointLight(0xffc783,.79,5.5,2);light.position.set(4.21,3.2,5.4);scene.add(light);
}

let season='winter',muted=false,audio=null,swung=20,paused=false,viewW=0,viewH=0,clock=0,flock=null,deltaYaw=0,pitch=.129,zoom=1,backup,ctx,still=el('still'),zoomRatio=1;
const seasonBtns=[...D.querySelectorAll('[data-season]')],target=new T.Vector3(-.27,4.45,.5),projected=new T.Vector3(),touches=new Map();
function applyView(){
 let aspect=viewW/viewH,dist=23.45*min(3.88,max(1,1.118/aspect)),yaw=-.042+deltaYaw;
 camera.aspect=aspect;camera.fov=2*Math.atan(Math.tan(.356)/zoom)*180/pi;
 camera.position.set(target.x+dist*cos(pitch)*sin(yaw),target.y+dist*sin(pitch),target.z+dist*cos(pitch)*cos(yaw));camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld();
 scene.fog.density=.01375*pow(23.45/dist,.96);
 if(sky)sky.position.copy(camera.position);
 if(!renderer){zoomRatio=max(1,zoom)+abs(deltaYaw)*.22+abs(pitch-.129)*.37;still.style.transform='scale('+zoomRatio+') translate('+(-deltaYaw*14)+'%,'+((pitch-.129)*26)+'%)'}
}
function resize(){
 let w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 if(viewW===w&&viewH===h)return;viewW=w;viewH=h;if(!renderer||paused)showStill();
 if(renderer){renderer.setPixelRatio(min(devicePixelRatio||1,2,Math.sqrt(2900000/w/h)));renderer.setSize(w,h,false)}
 else {canvas.width=w;canvas.height=h}
 applyView();render()
}
function resetView(){deltaYaw=0;pitch=.129;zoom=1;applyView();render()}
function choose(name){
 season=name;const p=palettes[name],w=name==='winter',a=name==='autumn';
 for(let b of seasonBtns)b.setAttribute('aria-pressed',String(b.dataset.season===name));
 if(flock)flock.clear();swung=20;
 if(renderer){
 for(let b of batches)if(b.mesh)b.mesh.visible=b.kind==='all'||b.kind===name||b.kind==='bloom'&&!w;
 petalMesh.visible=!w;if(!w){tintLeaves();if(!leafMaps[name])leafMaps[name]=branchMap(a);petalMesh.material.map=leafMaps[name]}
 snow.mesh.material.color.setHex(0xd1e4fa);snowFar.mesh.material.color.setHex(0xd3deed);
 floorG.mesh.material.color.setHex(p[7]);paver.mesh.material.color.setHex(w?0xc5d1db:0xffffff);
 needles.mesh.material.color.setHex(w?0xe1f6ff:0xffffbb);
 if(!skyMaps[name])skyMaps[name]=skyMap(name);sky.material.map=skyMaps[name];scene.background=new T.Color(p[1]);
 scene.fog.color.setHex(p[6]);sun.color.setHex(p[8]);sun.intensity=w?.593:a?.863:.8;
 skyLight.color.setHex(w?0xc6ddff:a?0xffeee1:0xf2f8ff);skyLight.intensity=w?.754:.709;
 stars.material.color.setHex(p[9]);stars.material.map=w?flakeTex:petalTex;stars.material.size=w?.107:.136;
 stars.geometry.setDrawRange(0,w?1120:550);
 striker.mesh.rotation.x=0;renderer.shadowMap.needsUpdate=true;
 }else showStill();
 if(paused)showStill()
 render()
}
function render(){
 if(!viewW||!viewH||paused)return;
 if(renderer){
 drift(clock);renderer.render(scene,camera);if(canvas.style.visibility!=='visible')canvas.style.visibility='visible'
 } else renderFlat()
}
function showStill(){
 let tall=viewW/viewH<.838,src=(tall?portraits:stills)[season];
 if(still.src!==src)still.src=src;
 still.style.objectFit=tall?'fill':'cover';
}
function renderFlat(){
 if(!ctx)return;
 const w=viewW,h=viewH,scale=w/h<.838?w/1.23:max(w/1.6,h);ctx.clearRect(0,0,w,h);
 ctx.fillStyle=season==='winter'?'#ffffff':season==='spring'?'#ffb6cb':'#f57513';
 for(let i=0;i<115;i++){let x=(i*.618%1)*w+sin(i+clock)*13,y=((i*183+clock*(22+i%16))%h);
 ctx.globalAlpha=.65;ctx.beginPath();ctx.ellipse(x,y,1.6,2.6,i,0,tau);ctx.fill()}
 for(let i=0;i<22;i++){let j=i%6,t=swung-j*.41-.126-floor(i/6)*.12;if(t<0||t>6)continue;
 let x=w*.5+scale*([.595,.387,.172,.235,-.564,-.491][j]+(j<4?-1:1)*(.053*t+.016*(i%3)+.034*sin(t+i))),y=h*.5+scale*([-.132,-.183,-.162,-.224,-.124,-.156][j]-.084*t-.032*sin(i+t));
 let r=scale*.022*(1-t*.114),v=sin(12*t+i)*r*.72;ctx.globalAlpha=min(1,(6-t)*2);ctx.strokeStyle='#15202b';ctx.lineWidth=max(1,r*.16);ctx.beginPath();ctx.moveTo(x-r,y+v);ctx.quadraticCurveTo(x-r*.29,y-r*.28,x,y);ctx.quadraticCurveTo(x+r*.29,y-r*.28,x+r,y+v);ctx.stroke()
 }
}
function flatMode(){
 renderer=null;flock=null;
 ctx=canvas.getContext('2d');
 if(!ctx){backup=D.createElement('canvas');backup.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';canvas.after(backup);backup.width=innerWidth;backup.height=innerHeight;ctx=backup.getContext('2d');canvas.style.opacity=0}
 still.style.display='block';canvas.style.visibility='visible';viewW=0;resize();choose(season)
}
function init(){
 if(!renderer){flatMode();return}
 if(innerHeight>innerWidth*1.194)still.src=portraits.winter;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
 hall();pavilion();garden();landscape();finishSprays();gardenDetails();ornaments();
 batches.forEach(b=>b.finish());striker.mesh.position.set(5.28,4.66,3.91);striker.mesh.castShadow=false;
 flock=window.makeTempleFlock(scene,roosts);
 choose('winter');resize();
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();paused=true;showStill();canvas.style.visibility='hidden'});
 canvas.addEventListener('webglcontextrestored',()=>{renderer.shadowMap.enabled=true;renderer.shadowMap.needsUpdate=true;paused=false;resize();render()});
}
function strike(){
 if(!muted)try{if(!audio)audio=window.makeTempleBell();audio.strike()}catch(e){console.warn('Sound not available',e)}
 swung=0;if(flock)flock.start();let b=el('strike');b.classList.remove('ring');void b.offsetWidth;b.classList.add('ring')
}
function hit(x,y){
 if(!renderer){let scale=viewW/viewH<.838?viewW/1.23:max(viewW/1.6,viewH);
 return abs(x-viewW*.5-.347*scale)<scale*.128&&abs(y-viewH*.5-.13*scale)<scale*.145}
 projected.copy(bellPos).project(camera);let r=1.18*viewH/(2*Math.tan(camera.fov*pi/360)*camera.position.distanceTo(bellPos));
 return ((x-(projected.x+1)*viewW*.5)/r)**2+((y-(1-projected.y)*viewH*.5)/(r*1.2))**2<1
}
let moved=false,lastGap=0;
const gap=()=>{let [a,b]=[...touches.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
canvas.onpointerdown=e=>{
 if(e.button!==0)return;canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,{x:e.clientX,y:e.clientY,ox:e.clientX,oy:e.clientY});
 moved=touches.size>1;if(moved)lastGap=gap()
};
canvas.onpointermove=e=>{
 let old=touches.get(e.pointerId);
 if(!old){canvas.style.cursor=hit(e.clientX,e.clientY)?'pointer':'grab';return}
 let dx=e.clientX-old.x,dy=e.clientY-old.y;old.x=e.clientX;old.y=e.clientY;
 if(Math.hypot(old.ox-old.x,old.oy-old.y)>4)moved=true;
 if(!moved)return;
 if(touches.size>1){let d=gap();zoom=clamp(zoom*d/max(4,lastGap),.81,2.31);lastGap=d}
 else{deltaYaw=clamp(deltaYaw-dx*1.64/viewW,-.42,.505);pitch=clamp(pitch+dy*.86/viewH,.005,.418)}
 applyView()
};
canvas.onpointerup=e=>{if(touches.has(e.pointerId)&&!moved&&hit(e.clientX,e.clientY))strike();touches.delete(e.pointerId);if(touches.size)moved=true};
canvas.onpointercancel=canvas.onlostpointercapture=e=>touches.delete(e.pointerId);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-.00122*e.deltaY),.81,2.38);applyView()},{passive:false});
D.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.altKey&&!e.ctrlKey&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)strike()}});
for(let b of seasonBtns)b.onclick=()=>{if(season!==b.dataset.season){deltaYaw=0;pitch=.129;zoom=1;applyView();choose(b.dataset.season)}b.blur()};
el('sound').onclick=()=>{muted=!muted;el('sound').setAttribute('aria-pressed',String(!muted));if(audio)audio.setMuted(muted);el('sound').blur()};
el('strike').onclick=strike;el('resetView').onclick=()=>{resetView();el('resetView').blur()};
if(!D.fullscreenEnabled)el('full').style.display='none';
el('full').onclick=async()=>{try{D.fullscreenElement?await D.exitFullscreen():await D.documentElement.requestFullscreen()}catch(e){}el('full').blur()};
let then=0;
function frame(t){
 requestAnimationFrame(frame);
 if(paused||D.hidden||!viewW)return;
 let dt=then?clamp((t-then)/1000,0,.085):0;then=t;clock+=dt;swung+=dt;
 if(renderer){
 striker.mesh.rotation.x=swung<4.6?-.09*sin(7.7*swung)*Math.exp(-1.21*swung):0;
 flock.update(dt);
 }
 render()
}
try{init()}catch(err){console.error(err);flatMode()}
window.addEventListener('resize',resize);
if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas);
D.addEventListener('visibilitychange',()=>{then=0;if(!D.hidden){resize();render()}});
requestAnimationFrame(frame);

})();