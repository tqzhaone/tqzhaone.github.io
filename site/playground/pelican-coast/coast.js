window.makeCoast=function(scene,camera){
 const T=THREE,V=(...p)=>new T.Vector3(...p),PI=Math.PI,TAU=PI*2,{sin,cos}=Math;
 let seed=84711;function r(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const rr=(a,b)=>a+r()*(b-a),choice=a=>a[Math.floor(r()*a.length)];
 const group=(p,x=0,y=0,z=0)=>{let o=new T.Group();p.add(o);o.position.set(x,y,z);return o};
 function image(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;let g=c.getContext('2d');fn(g,w,h);let t=new T.CanvasTexture(c);return t}
 function obj(p,geo,m,x,y,z){let o=new T.Mesh(geo,m);p.add(o);o.position.set(x,y,z);return o}
 function skyTexture(evening){
  seed=24412;
  return image(4096,1024,(g,w,h)=>{
   g.scale(1,1);
   const horizon=754;
   let grad=g.createLinearGradient(0,334,0,horizon);
   let colors=evening?['#303665','#584676','#a3597e','#ee895d','#ffe2a1']:['#348bcf','#408dda','#64b7e8','#b2e2f6','#eff6f6'];
   [0,.35,.61,.88,1].forEach((a,i)=>grad.addColorStop(a,colors[i]));g.fillStyle=grad;g.fillRect(0,0,w,h);
   function hill(y,c,s,amp){
    g.fillStyle=c;g.beginPath();g.moveTo(0,970);
    let drift=0;for(let x=0;x<=w;x+=3){
     drift=drift*.93+rr(-.82,.82);
     let peak=amp*(.66+.32*Math.sin(x*.006+s))*(.3+.63*Math.sin(x*.0134+3*s)+.217*Math.sin(x*.04+s*2)+.105*Math.cos(x*.058));
     g.lineTo(x,y-peak-drift)
    }
    g.lineTo(w,970);g.fill()
   }
   hill(748,evening?'#de8b72':'#b3d7db',1,22);hill(759,evening?'#af6d75':'#8fc2cb',2.14,20);
   function cloud(x,y,a){
    g.save();g.translate(x,y);g.scale(a,a*.8);
    const bo=[];
    for(let i=0;i<14;i++)bo.push([i*10+rr(-6,6),rr(-6,4),rr(8,14)+Math.sin(i*PI/14)*rr(9,29)]);
    let grad=g.createLinearGradient(0,-42,0,18);grad.addColorStop(0,evening?'#ffd7ab':'#fffef0');grad.addColorStop(.63,evening?'#ffaf80':'#fffdf6');grad.addColorStop(1,evening?'#de8480':'#e8f5f7');
    g.fillStyle=grad;g.beginPath();
    for(let [u,v,s] of bo){
      const ry=s*(1-Math.abs(u-65)/180);
      g.moveTo(u+s,v+4-ry*.7);
      g.ellipse(u,v+4-ry*.7,s,ry*.86,0,0,TAU);
    }
    g.moveTo(177,4);g.ellipse(69,4,108,5,-.018,0,TAU);g.fill();
    g.globalAlpha*=.8;g.beginPath();g.ellipse(128,14,rr(43,75),1.55,-.019,0,TAU);g.fill();g.restore()
   }
   g.globalAlpha=.67;
   for(let i=0;i<35;i++)cloud(r()*w,rr(688,738),rr(.17,.62));
   g.globalAlpha=.9;
   for(let [x,y,a]of [[1070,628,1],[1368,559,1.41],[1500,672,.57],[1799,571,.99],[1962,653,.44],[2225,585,1.49],[2356,696,.42],[2685,577,1.93],[3021,618,.79],[3445,663,1.13],[3714,586,1.1],[323,578,1.31],[710,667,.51]])cloud(x,y,a);
   g.globalAlpha=.59;
   for(let i=0;i<40;i++){let x=r()*w,y=rr(548,737);g.fillStyle=evening?'#ffc79c':'#ffffff';g.beginPath();g.ellipse(x,y,rr(12,49),rr(.4,1.8),-.033,0,TAU);g.fill()}
   if(evening){
    for(let i=0;i<940;i++){g.fillStyle='#fffddd';g.globalAlpha=r()*.74;g.beginPath();g.arc(r()*w,rr(10,596),rr(.27,1.03),0,TAU);g.fill()}
   }
  })
 }
 const uniforms={day:{value:skyTexture(false)},night:{value:skyTexture(true)},dusk:{value:0},tick:{value:0}};
 const skyMat=new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,vertexShader:
 'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:[
 'varying vec3 dir;uniform sampler2D day,night;uniform float dusk;',
 'void main(){vec3 d=normalize(dir);float a=atan(d.x,-d.z);vec2 uv=vec2(fract(0.50+a/6.2831853),clamp(.26367+.686*asin(d.y),.01,.99));',
 'vec3 c=mix(texture2D(day,uv).rgb,texture2D(night,uv).rgb,dusk);',
 'vec3 lightDir=normalize(vec3(.008,mix(.084,.052,dusk),-1.));float k=length(d-lightDir);',
 'c=mix(c,vec3(1.,.857,.576),.34*exp(-k*11.));c+=vec3(.179,.111,.048)*exp(-k*4.)+vec3(.088,.06,.01)*exp(-k*15.);',
 'c=mix(c,vec3(1.,.992,.849),1.-smoothstep(.032,.034,k));gl_FragColor=vec4(c,1.);}'].join('\n')});
 const sky=obj(scene,new T.SphereGeometry(76,52,36),skyMat,0,0,0);sky.renderOrder=-10;
 const seaMat=new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:
 'varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}',
 fragmentShader:[
 'varying vec3 world;uniform float dusk,tick;',
 'float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}',
 'float sprinkle(vec2 p,float t){vec2 id=floor(p);float x=hash(id);vec2 f=fract(p)-.5;float a=sin(t*1.55+x*122.);return (1.-smoothstep(.21,.48,length(f*vec2(1.12,2.45))))*smoothstep(.52,.97,x)*(.4+.6*a*a);}',
 'void main(){vec3 ray=normalize(world-cameraPosition);vec2 p=world.xz;float t=tick;float far=clamp(1.+ray.y*4.52,0.,1.);',
 'vec3 closeCol=mix(vec3(.06,.76,.727),vec3(.283,.401,.581),dusk);vec3 deepCol=mix(vec3(.088,.514,.743),vec3(.296,.273,.523),dusk);',
 'vec3 color=mix(closeCol,deepCol,far);float lit=pow(max(0.,1.-abs(ray.x-.008)*3.),5.2);',
 'float haze=smoothstep(.73,1.,far);color=mix(color,mix(vec3(.69,.866,.875),vec3(.95,.572,.43),dusk),haze);',
 'float ripple=sin(p.x*.85+p.y*2.+t*.33)*.17;vec2 q=vec2(p.x+p.y*.36+t*.1,p.y*2.8+ripple);',
 'float fleck=sprinkle(q,t)+.65*sprinkle(q*vec2(1.73,1.99)+vec2(.17*t,0.),t);',
 'float wave=sin(p.y*5.34+sin(p.x*1.55+t)*.32-t*.49);color+=vec3(.014,.036,.036)*wave*(1.-far);',
 'color+=vec3(.47,.46,.36)*lit*(.46+.15*wave)+mix(vec3(1.,1.,.92),vec3(1.,.66,.31),dusk)*fleck*(.26+lit*.97)*(1.-haze);',
 'gl_FragColor=vec4(color,1.);}'].join('\n')});
 const sea=obj(scene,new T.PlaneGeometry(135,123),seaMat,0,-.72,-41);sea.rotation.x=-PI/2;
 function tint(c){return new T.Color(c).convertSRGBToLinear()}
 const roadTex=image(1024,512,(g,w,h)=>{
   g.fillStyle='#d7bd9f';g.fillRect(0,0,w,h);
   for(let j=0;j<35600;j++){
    g.fillStyle=r()>.49?'#ffe9c337':'#85674326';g.beginPath();g.ellipse(r()*w,r()*h,rr(.3,2.86),rr(.41,1.39),r(),0,TAU);g.fill()
   }
   for(let i=0;i<430;i++){g.globalAlpha=rr(.18,.46);g.fillStyle=choice(['#a4856b','#fff3dd','#9c836c']);g.beginPath();g.ellipse(r()*w,r()*h,rr(.77,5),rr(.5,2.1),rr(-.33,.33),0,TAU);g.fill()}
   g.globalAlpha=.9;g.fillStyle='#fff0cc';
   for(let y of [28,h-34]){g.fillRect(0,y,w,6);g.fillRect(0,y+10,w,1.6)}
 });
 roadTex.wrapS=T.RepeatWrapping;roadTex.repeat.set(120/6.4,1);roadTex.encoding=T.sRGBEncoding;roadTex.anisotropy=8;
 const flat=(width,dep,y,z,c,tex)=>{
  const m=new T.MeshStandardMaterial({roughness:1,color:tint(c),map:tex||null});
  let o=obj(scene,new T.PlaneGeometry(width,dep),m,0,y,z);o.rotation.x=-PI/2;o.receiveShadow=true;return o
 };
 flat(120,23,-.041,8.62,0x89af5d);
 flat(120,3.34,-.003,0,0xffffff,roadTex);
 const run=group(scene),batch=[];
 const cuboid=new T.BoxGeometry(),stone=new T.DodecahedronGeometry(1,0),ball=new T.SphereGeometry(1,7,5),branch=new T.CylinderGeometry(.81,1,1,7);
 function add(geo,x,y,z,w,h,d,c,rz=0,ry=0,rx=0){
   batch.push({geo,x,y,z,w,h,d,c,rz,ry,rx})
 }
 function flower(x,z,f){
   let h=rr(.105,.249)*f,c=choice([0xfffdf1,0xffdc47,0xff744c,0xfff7cc,0xfffced]),rad=rr(.024,.047)*f;
   add(branch,x,h*.46,z,.006,h*1.22,.006,0x6e9134);
   for(let j=0;j<5;j++){let a=TAU*j/5;
    add(ball,x+cos(a)*rad*.697,h+sin(a)*rad*.61,z-sin(a)*rad*.318,.48*rad,.69*rad,.28*rad,c,a-PI/2,0,-.4)
   }
   add(ball,x,h,z+.013,.41*rad,.41*rad,.34*rad,0xfda014)
 }
 const period=24;
 for(let i=0;i<30;i++){
   let x=i*.8-12;
   for(let s of [-1,1]){
     add(cuboid,x,.008,1.702*s,.795,.091,.142,choice([0xd7c3a8,0xdecfb9,0xe0c9b1,0xd8c3a3]));
     for(let k=0;k<5;k++){
      let X=x+rr(-.41,.39),z=s*rr(1.91,2.74),q=rr(.142,.346);
      add(stone,X,0,z,q*1.3,q*.69,q,choice([0x6b9b35,0x89ad45,0x96b845,0x639b54,0xa3b944]),rr(-.35,.35),rr(0,2));
     }
     if(r()<.6){
       let X=x+rr(-.2,.13);
       for(let j=0;j<5;j++)flower(X+rr(-.198,.2),s*rr(1.8,2.1),s===1?.72:1.04)
     }
     for(let k=0;k<14;k++)add(stone,x+rr(-.4,.4),.032,s*rr(1.77,2.68),.028,rr(.045,.181),.022,choice([0xabb33b,0x6e9929,0x89a145,0xcecc56]),rr(-.77,.77),.15,rr(-.66,.66))
   }
 }
 for(let i=0;i<8;i++){
  let x=i*3-12,z=-2.24;
  add(cuboid,x,.252,z,.137,.546,.137,0xc29a61);
  add(cuboid,x,.518,z,.159,.059,.159,0xffe8b7);
  add(cuboid,x,.397,z,.145,.066,.144,0xf4ddaf);
  for(let j=0;j<12;j++){
    let h=u=>.414-.187*Math.sin(u*PI/12),a=h(j),b=h(j+1);
    add(branch,x+(j+.5)*.25,(a+b)/2,z,.016,.261,.016,0xc09259,Math.atan2(b-a,.25)-PI/2)
  }
 }
 const holder=group(run),holder2=group(run),holder3=group(run);
 const dummy=new T.Object3D();
 for(let geo of [cuboid,stone,branch,ball]){
   let A=batch.filter(item=>item.geo===geo), o=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color:0xffffff,roughness:.88}),A.length);
   A.forEach(({x,y,z,w,h,d,c,rz,ry,rx},k)=>{
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(w,h,d);dummy.updateMatrix();
    o.setMatrixAt(k,dummy.matrix);o.setColorAt(k,tint(c))
   });
   o.frustumCulled=false;o.receiveShadow=true;o.castShadow=geo!==ball;
   holder.add(o);
   for(let [target,n]of [[holder2,-period],[holder3,period]]){
    let twin=new T.InstancedMesh(geo,o.material,A.length);twin.instanceMatrix=o.instanceMatrix;twin.instanceColor=o.instanceColor;twin.frustumCulled=true;twin.geometry.boundingSphere=new T.Sphere(V(0,0,0),14);twin.receiveShadow=true;twin.castShadow=o.castShadow;twin.position.x=n;target.add(twin)
   }
 }
 let island=group(scene,-12,0,-12.5),port=window.makeHarbour?.(island);
 const boats=[];
 for(let i=0;i<4;i++){let o=group(scene);boats.push([o,window.makeBoat?.(o,i%2)])}
 const gulls=[];
 for(let j=0;j<7;j++){
  const node=group(scene),n=j%2;
  const m=new T.MeshStandardMaterial({color:0x566679,side:T.DoubleSide});
  let wings=[];for(let s of [-1,1]){
    let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-.04,0,0,.08,0,0,0,.022,s*.16,-.087,.041,s*.18,-.134,-.034,s*.37],3));g.setIndex([0,1,2,0,2,3,2,4,3]);g.computeVertexNormals();
    wings.push(obj(node,g,m,0,0,0))
  }
  obj(node,ball,m,0,0,0).scale.set(.152,.035,.041);node.rotation.y=.44;node.scale.setScalar(rr(.7,1.49));gulls.push([node,wings])
 }
 function frame(t,d,dusk){
   uniforms.tick.value=t;uniforms.dusk.value=dusk;sky.position.copy(camera.position);
   roadTex.offset.x=(d%6.4)/6.4;run.position.x=12-((d+12)%period);
   island.position.x=-11.7-2.16*sin(d*.031)+Math.max(0,.99-camera.aspect)*9.34;port?.update(t,dusk);
   boats.forEach(([o,b],i)=>{
    let k=[.78,.91,.67,1.07][i];o.position.set((44+[2.9,14.6,-11.4,-22][i]-(d*.164)%44)%44-20,0,[-9.3,-13.87,-6.88,-22.42][i]);
    o.position.x=(((i*12.7+15.43-d*.26)%53+53)%53)-26;
    o.position.y=-.72*(1-k);o.scale.setScalar(k);o.rotation.y=i*.4-.43;b?.update(t,dusk)
   });
   gulls.forEach(([o,w],j)=>{
    o.position.set((j<4?-2.15:-16.74)+(j%4)*1.26+Math.sin(.17*t+j*.58)*1.3,3.61+sin(j*1.49)*.43+.317*sin(1.27*t+j),-9-(j%3)*2.25);
    w.forEach((v,i)=>v.rotation.x=(i?1:-1)*(.27+.53*sin(t*4.6+j*1.31)*(.5+.5*sin(t*.93+j))))
   })
 }
 return frame;
}
