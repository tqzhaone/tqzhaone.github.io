window.makeInland=function(scene){
 const T=THREE,P=Math.PI;
 let seed=86371;const r=()=>((seed=seed*16807%2147483647)/2147483647),rr=(a,b)=>a+(b-a)*r(),pick=a=>a[Math.floor(r()*a.length)];
 const bank=new T.Group(),box=new T.BoxGeometry(1,1,1),leaf=new T.DodecahedronGeometry(1,0),dome=new T.SphereGeometry(1,20,12),low=new T.SphereGeometry(1,9,6),cyl=new T.CylinderGeometry(.78,1,1,9);
 scene.add(bank);
 let list=new Map();
 function put(type,x,y,z,w,h,d,c,rz=0,ry=0,rx=0){
    if(!list.has(type))list.set(type,[]);list.get(type).push({x,y,z,w,h,d,c,rz,ry,rx})
 }
 let palette=[0x5c9244,0x79a841,0x91b54a,0x97b456,0x8aba53];
 for(let i=0;i<27;i++){
   let x=-26+i*2.05;put(dome,x,-.64,rr(7.2,11),rr(2.2,5.1),rr(.72,1.23),rr(2.4,4.33),pick(palette));
   put(dome,x,-1.32,rr(18,30),rr(3,10),rr(1.64,5.2),rr(5.5,9),pick(palette))
 }
 for(let i=0;i<24;i++){
   const x=i*2.37-28,z=rr(14.5,18.43),h=rr(1.8,4);
   put(cyl,x,h*.4,z,.13,h*.8,.13,0x94492a);
   if(i%4<2){
    for(let j=0;j<7;j++){
      let a=j*2.4;put(low,x+Math.cos(a)*.677,h*.93+rr(-.32,.318),z+Math.sin(a)*.663,rr(.65,1.23),rr(.58,.92),.93,pick([0x4e8844,0x679531,0x8dac3f,0x56862c]))
    }
   }else{
     put(low,x,h*.79,z,.52,h*.83,.52,pick([0x23664e,0x396e43,0x256348]))
   }
 }
 for(let x of [-19,-2,11,22]){
   let z=rr(19,23);
   put(box,x,1.73,z,4.73,3.62,3.21,0xffebc1);
   put(box,x+1.36,3.97,z+.732,.485,1.81,.43,0xfac47c);
   for(let s of [-1,1])put(box,x,4.085,z+s*.96,5.14,.207,2.341,0xc44f28,0,0,.538*s);
   put(box,x,1.26,z-1.631,1.13,2.22,.097,0x274746);
   for(let i of [-1,0,1]){
    put(box,x+i*1.45,2.744,z-1.606,.695,1,.091,0x405263);
    for(let s of [-1,1])put(box,x+i*1.45+s*.478,2.744,z-1.658,.24,1.03,.078,0x247f86)
   }
 }
 for(let i=0;i<164;i++){
   const x=rr(-28,28),z=rr(3.4,5.85),color=pick([0xfdb227,0xfffcdb,0xfff9ef,0xff7f56,0xc584c8]);
   put(leaf,x,.012,z,.41,.218,.3,pick(palette));
   for(let j=0;j<4;j++){
    let X=x+rr(-.24,.24),Z=z+rr(-.24,.24),h=rr(.12,.39);
    put(cyl,X,h*.5,Z,.013,h,.013,0x728833);put(low,X,h,Z,.067,.04,.066,color,rr(-.4,.4))
   }
 }
 for(let [geo,arr] of list.entries()){
   let obj=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color:0xffffff}),arr.length),m=new T.Object3D();
   arr.forEach(({x,y,z,w,h,d,c,rz,ry,rx},i)=>{
    m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.set(rx,ry,rz);m.updateMatrix();
    obj.setMatrixAt(i,m.matrix);obj.setColorAt(i,new T.Color(c).convertSRGBToLinear())
   });
   obj.frustumCulled=false;bank.add(obj);
   for(let j of [-1,1]){
    const twin=new T.InstancedMesh(geo,obj.material,arr.length);twin.instanceMatrix=obj.instanceMatrix;twin.instanceColor=obj.instanceColor;twin.frustumCulled=false;twin.position.x=56*j;bank.add(twin)
   }
 }
 const cloth=new T.Mesh(new T.PlaneGeometry(123,52),new T.MeshStandardMaterial({color:new T.Color(0xaac55e).convertSRGBToLinear()}));
 cloth.rotation.x=-P/2;cloth.position.set(0,-.081,25);scene.add(cloth);
 return (d,cam)=>{bank.position.x=28-((d+28)%56);bank.visible=cam.position.z<3.71||cam.position.y>2.46||cam.aspect<.95;};
}
