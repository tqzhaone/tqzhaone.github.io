(function(){
'use strict';
const T=THREE, P=Math.PI,U=P*2,{cos,sin}=Math, V=(...a)=>new T.Vector3(...a),Y=V(0,1,0);
function branch(p,x=0,y=0,z=0){let g=new T.Group();g.position.set(x,y,z);p.add(g);return g}
function kit(root,shadows=true){
 let list=new Map(),raw=[],styles={flat:[.72,0],metal:[.34,.48],gloss:[.29,.14]};
 function add(g,c,p,q,m='flat'){
  if(!list.has(m))list.set(m,{v:[],n:[],colors:[],ix:[]});
  let batch=list.get(m),v=g.attributes.position,n=g.attributes.normal,i=g.index;
  if(q)g.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(q.isQuaternion?q:new T.Quaternion().setFromEuler(new T.Euler(...q))));
  g.translate(...p);let color=new T.Color(c).convertSRGBToLinear(),base=batch.v.length/3;
  for(let j=0;j<v.count;j++){batch.v.push(v.getX(j),v.getY(j),v.getZ(j));batch.n.push(n.getX(j),n.getY(j),n.getZ(j));batch.colors.push(color.r,color.g,color.b)}
  for(let j=0;j<(i?i.count:v.count);j++)batch.ix.push(base+(i?i.getX(j):j));
  g.dispose()
 }
 function ell(p,d,c,q,m,n=16){add(new T.SphereGeometry(1,n,Math.max(6,n*.75)).scale(...d),c,p,q,m)}
 function box(p,d,c,q,m){add(new T.BoxGeometry(...d),c,p,q,m)}
 function cyl(a,b,r,c,s=r,m='flat',n=12){
   let A=V(...a),B=V(...b),dir=B.clone().sub(A),q=new T.Quaternion().setFromUnitVectors(Y,dir.clone().normalize());
   add(new T.CylinderGeometry(s,r,dir.length(),n),c,A.lerp(B,.5).toArray(),q,m)
 }
 function tor(p,r,t,c,m='flat',q=[0,0,0],arc=U,n=64){add(new T.TorusGeometry(r,t,10,n,arc),c,p,q,m)}
 function hose(arr,r,c,m='flat',n=23){add(new T.TubeGeometry(new T.CatmullRomCurve3(arr.map(a=>V(...a))),n,r,8,false),c,[0,0,0],null,m)}
 function done(){
  for(const [k,b]of list){
   let g=new T.BufferGeometry();for(let [name,a]of [['position',b.v],['color',b.colors],['normal',b.n]])g.setAttribute(name,new T.Float32BufferAttribute(a,3));
   g.setIndex(b.ix);g.computeBoundingSphere();let [roughness,metalness]=styles[k];
   let m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness,metalness});
   let o=new T.Mesh(g,m);root.add(o);o.castShadow=o.receiveShadow=shadows;
  }
  list.clear()
 }
 return {ell,box,cyl,tor,hose,done,add}
}
window.makeCycle=function(p){
 const teal=0x008683,mint=0x10a79c,blue=0x08454b,silver=0xe0ece7,cream=0xffedc4,gold=0xf9ac44,leather=0x963f21,black=0x202536,red=0xd52e18,rubber=0x202330;
 const {ell,box,cyl,tor,hose,add,done}=kit(p),grips=[[.48,1.38,.34],[.48,1.38,-.34]],pedals=[[],[]],wheels=[];
 const metal='metal',gloss='gloss';
 for(let x of [-.83,.83]){
   let wheel=branch(p,x,.51,0),w=kit(wheel);
   w.tor([0,0,0],.464,.0465,rubber,'flat',undefined,U,84);
   w.tor([0,0,0],.424,.015,silver,metal);
   w.cyl([0,0,-.105],[0,0,.105],.038,silver,.038,metal);
   for(let s of [1,-1]){
    w.tor([0,0,s*.033],.452,.012,cream);
    w.tor([0,0,s*.021],.434,.0053,gold,metal);
    w.cyl([0,0,.104*s],[0,0,.114*s],.0245,gold,.0245,metal,6);
    w.cyl([0,0,.039*s],[0,0,.051*s],.054,silver,.054,metal)
   }
   for(let j=0;j<26;j++){
    let a=j*U/26,b=a+.145*(j%2?-1:1);
    w.cyl([.037*cos(b),.037*sin(b),.048*(j%2?-1:1)],[.421*cos(a),.421*sin(a),0],.0039,0x9db0b4,.0039,metal,6);
    if(j%13===0)w.box([.342*cos(a),.342*sin(a),.005],[.044,.091,.016],gold,[0,0,a])
   }
   w.done();wheels.push(wheel);
   const a0=x<0?.342:.847,a1=x<0?3.36:2.94;
   for(let i=0;i<=4;i++){
    let z=(i-2)*.022;
    tor([x,.51,z],.532-.007*Math.abs(i-2),.015,i===0||i===4?gold:teal,gloss,[0,0,a0],a1-a0,48)
   }
   for(let s of [-1,1]){
    for(let a of (x<0?[2.86,2.11]:[1.05,2.78])){
      cyl([x,.51,.069*s],[x+.522*cos(a),.51+.522*sin(a),.051*s],.006,silver,.006,metal,6)
    }
   }
 }
 const bb=[-.20,.54,0],top=[-.37,1.063,0],stem=[.583,1.09,0];
 function lacquer(a,b,r){cyl(a,b,r,teal,r,gloss,18)}
 lacquer(bb,[-.394,1.136,0],.035);
 hose([bb,[.04,.561,0],[.342,.705,0],[.617,.963,0]],.044,mint,gloss);
 hose([[-.323,.951,0],[-.089,.862,0],[.18,.854,0],[.592,1.059,0]],.029,teal,gloss);
 lacquer([.638,.903,0],[.555,1.171,0],.052);
 for(let s of [-1,1]){
   lacquer([-.83,.51,.074*s],[-.19,.54,.024*s],.018);
   lacquer([-.83,.51,.074*s],[-.359,1.035,.019*s],.0155);
   hose([[.83,.51,.073*s],[.746,.613,.073*s],[.648,.862,.056*s],[.634,.931,.018*s]],.023,teal,gloss);
   cyl([-.83,.51,.086*s],[-1.037,1.122,.091*s],.01,teal);
   cyl([-.83,.51,.086*s],[-.715,1.122,.091*s],.009,teal);
   cyl([-1.192,1.116,.095*s],[-.402,1.123,.065*s],.015,teal);
   for(let i=0;s>0&&i<4;i++)box([-1.095+.12*i,1.127,0],[.089,.029,.22],0xbc6634);
 }
 cyl([-.386,1.098,0],[-.427,1.231,0],.024,silver,.024,metal);
 cyl([-.365,1.06,0],[-.382,1.115,0],.044,gold,.044,metal);
 ell([-.45,1.218,0],[.246,.056,.149],leather,[0,0,-.052],gloss,27);
 ell([-.437,1.197,0],[.226,.037,.14],0x52261b);
 for(let i=0;i<3;i++)ell([-.566+i*.052,1.215,.137],[.01,.01,.008],gold);
 for(let [x,y]of[[.563,1.146],[.629,.926]]){
   cyl([x,y,0],[x-.008,y+.031,0],.056,gold,.056,metal)
 }
 cyl([.56,1.17,0],[.517,1.32,0],.022,silver,.022,metal);
 cyl([.517,1.32,0],[.665,1.324,0],.025,silver,.025,metal);
 for(let s of [1,-1]){
   hose([[.662,1.326,0],[.637,1.338,s*.165],[.613,1.38,s*.286],[.458,1.38,s*.346]],.019,silver,metal);
   cyl([.596,1.38,s*.296],[.407,1.38,s*.366],.034,leather,.034,gloss);
   cyl([.606,1.38,s*.294],[.583,1.38,s*.303],.037,gold,.037,metal);
   hose([[.576,1.354,s*.299],[.592,1.291,s*.287],[.447,1.301,s*.347]],.009,silver,metal);
   hose([[.592,1.29,s*.281],[.731,1.197,s*.266],[.702,.999,s*.135],[.607,.919,s*.033]],.006,black)
 }
 const bell=branch(p,.596,1.416,.218),ring=kit(bell);
 ring.cyl([0,-.069,0],[0,-.008,0],.016,blue);
 ring.ell([0,.002,0],[.067,.057,.067],gold,undefined,metal,24);
 ring.tor([0,0,0],.068,.006,leather,metal,[P/2,0,0]);
 ring.ell([0,.062,0],[.013,.011,.013],black);ring.done();
 const lamp=new T.Mesh(new T.SphereGeometry(1,24,14),new T.MeshStandardMaterial({color:0xfff2bf,emissive:0xffce52,roughness:.21}));
 lamp.scale.set(.039,.079,.079);lamp.position.set(1.201,1.233,0);p.add(lamp);
 const light=new T.PointLight(0xffc25c,0,3.15,1.44);light.position.set(1.32,1.21,0);p.add(light);
 tor([1.188,1.233,0],.081,.012,gold,metal,[0,P/2,0]);ell([1.147,1.233,0],[.083,.093,.093],blue,undefined,gloss);
 ell([-1.215,1.116,0],[.033,.039,.067],red);
 // Rattan basket and windflowers
 for(let s of [1,-1]){cyl([.826,.513,s*.074],[.953,1.091,s*.14],.009,silver,.009,metal);cyl([.604,1.047,s*.036],[.833,1.142,s*.122],.013,teal)}
 for(let i=0;i<13;i++){
   let f=i/12;
   let g=new T.TorusGeometry(1,.072,6,42);g.rotateX(P/2);g.scale(.176+.05*f,.18,.15+.059*f);
   // bake the oval weave into the basket
   add(g,i%2?0xc27734:0xe1a54e,[.935,1.099+.283*f,0])
 }
 for(let j=0;j<22;j++){
   let u=U*j/22;
   cyl([.935+.176*cos(u),1.092,.155*sin(u)],[.935+.233*cos(u),1.381,.215*sin(u)],.009,0xad5922);
 }
 ell([.935,1.132,0],[.156,.044,.137],0x6e3f21);
 for(let i=0;i<9;i++){
   let a=2.4*i,x=.93+.169*cos(a),y=1.417+.102*(.5+.5*sin(8.82*i)),z=.17*sin(a);
   cyl([.94,1.164,0],[x,y,z],.007,0x517034);
   ell([x-.03,y-.05,z],[.076,.021,.034],0x54834d,[.2,0,a],undefined,10);
   for(let j=0;j<8;j++){
    let s=U*j/8;
    ell([x+.038*cos(s),y+.036*sin(s),z-.021*sin(s)],[.031,.016,.013],i%3?0xfffada:0xffb21e,[-.43,0,s],undefined,9)
   }
   ell([x,y+.007,z+.012],[.021,.022,.022],i%3?gold:0xba5022)
 }
 cyl([-.2,.54,-.182],[-.2,.54,.182],.032,silver,.032,metal);
 tor([-.2,.54,.129],.138,.012,black,metal);
 tor([-.83,.51,.129],.053,.011,black,metal);
 for(let s of [1,-1]){
   cyl([-.83,.51+.058*s,.129],[-.2,.54+.147*s,.129],.0065,black,.0065,metal,6);
 }
 const chain=[];
 for(let i=0;i<26;i++){
   let m=new T.Mesh(new T.BoxGeometry(.017,.012,.019),new T.MeshStandardMaterial({color:0xd1b887,metalness:.4,roughness:.32}));
   p.add(m);chain.push(m)
 }
 const crank=branch(p,-.2,.54,0),tools=kit(crank),pads=[];
 tools.tor([0,0,.133],.129,.011,gold,metal);
 for(let i=0;i<5;i++){
   let a=i*U/5;
   tools.cyl([0,0,.131],[.126*cos(a),.126*sin(a),.131],.012,teal,.013,gloss)
 }
 for(let s of [1,-1]){
   tools.cyl([0,0,.164*s],[.197*s,0,.164*s],.022,silver,.017,metal);
   tools.cyl([.197*s,0,.156*s],[.197*s,0,.313*s],.012,black);
   let pedal=branch(p),f=kit(pedal);f.box([0,0,0],[.15,.036,.144],black);
   f.box([0,0,.073*s],[.095,.017,.009],gold);f.done();pads.push(pedal);
 }
 tools.done();done();
 return {grips,pedals,update(d,t,age){
   let a=-d/(.51*2.5)+.52;wheels.forEach(o=>o.rotation.z=-d/.51);crank.rotation.z=a;
   for(let i=0;i<2;i++){
    const s=i?-1:1;
    let x=-.2+.197*s*cos(a),y=.54+.197*s*sin(a),z=s*.265;
    pads[i].position.set(x,y,z);pads[i].rotation.z=(x+.2)*.23;pedals[i]=[x,y,z]
   }
   chain.forEach((o,i)=>{let s=i%2?1:-1,u=((i>>1)/13+s*d*.176+100000)%1;
    o.position.set(-.83+u*.63,.51+.03*u+s*(.058+.089*u),.129);o.rotation.z=.048+s*.141
   });
   bell.rotation.z=.23*sin(age*55)*Math.exp(-age*3.8);
 },setDusk(k){lamp.material.emissiveIntensity=.18+2.3*k;light.intensity=1.19*k}}
}
window.makeHarbour=function(node){
 const {ell,box,cyl,tor,add,done}=kit(node,false),ivory=0xffedc8,red=0xe44727,blue=0x163f50;
 let seed=22;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 ell([0,-.28,0],[3.68,.542,1.94],0xcc9d6e);ell([0,.046,0],[3.039,.296,1.71],0x7c9d44);
 for(let i=0;i<65;i++){
   let u=i*2.4,w=rand()*.54+.208,r=.65+rand()*.38;
   add(new T.DodecahedronGeometry(1,0).scale(w*1.32,w*.98,w),[0xc69063,0xf6be7c,0xb08062,0xebae71][i%4],[cos(u)*3.49*r,-.377+rand()*.139,sin(u)*1.89*r],[i,i*.82,0]);
   ell([cos(u)*4.09,-.707,sin(u)*2.1],[.199,.018,.053],0xfff9ec);
   if(i%2)ell([cos(u)*2.57,.148+rand()*.082,sin(u)*1.16],[.38,.22+rand()*.296,.378],[0x809941,0x507d3d,0x699443][i%3])
 }
 for(let i=0;i<9;i++){
  const x=i<4?-2.29+i*.355:1.56+.32*(i-4);
  cyl([x,.14,-.36],[x,.64,-.36],.067,0x925332);
  const H=.58+rand()*.68;ell([x,.426+.33*H,-.36],[.208,H*.666,.224],i%2?0x286643:0x448144)
 }
 for(let [x,y,z] of [[1.207,.654,.413],[2.08,.53,.21]]){
    box([x,y,z],[1.16,.875,.924],ivory);
    for(let s of [-1,1])box([x,y+.548,z+.292*s],[1.372,.088,.694],red,[-.51*s,0,0]);
    box([x-.252,y-.118,z+.48],[.222,.561,.054],blue);box([x+.24,y+.033,z+.48],[.266,.266,.038],blue);
    box([x+.34,y+.637,z-.19],[.168,.51,.18],ivory)
 }
 const x=-.53;
 for(let i=0;i<5;i++)cyl([x,.19+i*.728,0],[x,.19+(i+1)*.728,0],.633-i*.057,i%2?red:ivory,.633-(i+1)*.057,'flat',36);
 for(let i=0;i<4;i++)box([x,.654+i*.868,.62-i*.072],[.147,.28,.079],blue);
 cyl([x,3.78,0],[x,3.951,0],.597,blue,.56,'flat',32);
 tor([x,4.194,0],.533,.021,blue,'flat',[P/2,0,0]);
 for(let i=0;i<14;i++){
   let u=i*U/14;cyl([x+.533*cos(u),3.93,.533*sin(u)],[x+.533*cos(u),4.2,.533*sin(u)],.014,blue)
 }
 cyl([x,3.95,0],[x,4.08,0],.337,red);
 for(let i=0;i<8;i++){
  let u=U*i/8;cyl([x+.287*cos(u),4.02,.287*sin(u)],[x+.287*cos(u),4.615,.287*sin(u)],.025,blue)
 }
 cyl([x,4.581,0],[x,4.903,0],.459,red,.058,'flat',24);cyl([x,4.9,0],[x,5.175,0],.029,blue);
 ell([x,5.18,0],[.064,.064,.064],red);
 done();
 const light=new T.Mesh(new T.CylinderGeometry(.269,.269,.522,16),new T.MeshStandardMaterial({color:0xf6cc74,emissive:0xff8e14}));light.position.set(x,4.34,0);node.add(light);
 return {update(t,k){light.material.emissiveIntensity=.51+k*(2.7+2*sin(t*2.76))}}
}
window.makeBoat=function(parent,i){
 const n=branch(parent,0,-.72,0),{ell,box,cyl,add,done}=kit(n,false),c=i?0xd14932:0xec8c25;
 ell([0,.101,0],[.988,.177,.324],c);ell([0,.165,0],[1,.146,.334],0xfff5da);
 cyl([-.023,.16,0],[-.023,2.44,0],.024,0x674436);
 for(let s of [-1,1]){
  const pts=[],indices=[];
  for(let y=0;y<=20;y++)for(let x=0;x<=8;x++){
   let u=x/8,v=y/20,w=(s>0?.87:.735)*(1-v);
   pts.push(s*(.078+w*u),.342+(s<0?2.075:1.793)*v+.092*u*(1-v),sin(P*u)*w*.313);
   let k=y*9+x;if(y<20&&x<8)indices.push(k,k+1,k+9,k+9,k+1,k+10)
  }
  let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(indices);g.computeVertexNormals();add(g,s<0?0xfffbe5:0xffebc1,[0,0,0])
 }
 box([-.192,2.382,0],[.341,.14,.028],c);done();
 return {update(t){n.rotation.z=.059*sin(t*.86+i);n.position.y=-.718+.042*cos(t*.914)}}
}
})();
