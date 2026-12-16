window.makeRider=function(parent,cycle){
  const T=THREE, PI=Math.PI, TAU=2*PI, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  function group(p,x=0,y=0,z=0){let o=new T.Group();p.add(o);o.position.set(x,y,z);return o}
  function mat(c,r=.62,m=.01){return new T.MeshStandardMaterial({color:new T.Color(c).convertSRGBToLinear(),roughness:r,metalness:m,side:T.DoubleSide})}
  const porcelain=mat(0xfff8de), white=mat(0xfffdf2),milk=mat(0xfff1d0),cream=mat(0xffe0a9),charcoal=mat(0x1e3040),slate=mat(0x394e62),
    orange=mat(0xf47a21),feet=mat(0xff9f2a),mango=mat(0xffb323,.39),ripe=mat(0xffc840,.44),cinnamon=mat(0x923424),blush=mat(0xff986c),
    coral=mat(0xe42f1a),red=mat(0xc51917),fabric=mat(0xff5931),eye=mat(0x17232c,.16),sun=mat(0xffb020),hat=mat(0x007e85,.31,.14),brim=mat(0x073e4a,.46,.1),
    brass=mat(0xe89a31,.32,.49),leather=mat(0x633624,.59),lens=mat(0x14354d,.17,.35),shine=new T.MeshBasicMaterial({color:0xffffff}),
    reflection=mat(0x72cbce,.21,.2);
  const sphere=new T.SphereGeometry(1,32,20),small=new T.SphereGeometry(1,15,10);
  function mesh(p,geo,m,x=0,y=0,z=0){
    const o=new T.Mesh(geo,m);p.add(o);o.position.set(x,y,z);o.castShadow=m!==shine;o.receiveShadow=m!==shine;return o
  }
  function oval(p,m,x,y,z,a,b,c,tilt=0){
    let o=mesh(p,Math.max(a,b,c)<.064?small:sphere,m,x,y,z);
    o.scale.set(a,b,c);o.rotation.z=tilt;return o
  }
  function tube(p,m,pts,r=.01,n=16,s=8){
    return mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(q=>V(...q))),n,r,s,false),m)
  }
  function lerpCurve(data,t){
    let id=Math.min(data.length-2,Math.floor(t)),k=t-id,a=data[Math.max(0,id-1)],b=data[id],c=data[id+1],d=data[Math.min(id+2,data.length-1)];
    return b.map((v,i)=>v+.5*k*(c[i]-a[i]+k*(2*a[i]-5*v+4*c[i]-d[i]+k*(3*(v-c[i])+d[i]-a[i]))))
  }
  // Sculpt an interpolated profile with a closed elliptical section at each station.
  function loft(p,m,keys,axis='x',ns=36,shade=null){
    const xyz=[],inds=[],clr=[],rows=(keys.length-1)*5;
    for(let i=0;i<=rows;i++){
      let [x,y,z,r,s]=lerpCurve(keys,i/5);
      for(let j=0;j<ns;j++){
        const angle=TAU*j/ns,ca=Math.cos(angle),sa=Math.sin(angle);
        if(axis==='x')xyz.push(x,y+r*ca,z+s*sa);else xyz.push(x+r*ca,y,z-s*sa);
        if(shade)clr.push(...shade(i/rows,ca,sa));
        if(i<rows){let n=i*ns+j,b=i*ns+(j+1)%ns;inds.push(n,b,n+ns,b,b+ns,n+ns)}
      }
    }
    let g=new T.BufferGeometry();g.setIndex(inds);g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    if(shade){g.setAttribute('color',new T.Float32BufferAttribute(clr,3));m.vertexColors=true}
    g.computeVertexNormals();return mesh(p,g,m)
  }
  const body=group(parent,-.434,1.685,0);body.name='Pelican';
  loft(body,white,[
    [-.699,.07,0,0,0],[-.59,.072,0,.151,.157],[-.4,.053,0,.284,.304],
    [-.16,.001,0,.392,.372],[.068,.01,0,.433,.393],[.303,.043,0,.376,.33],
    [.47,.087,0,.276,.249],[.54,.125,0,.152,.15],[.559,.154,0,0,0]
  ]);
  for(let k=-2;k<=2;k++){
    let u=Math.abs(k);
    let tail=oval(body,k%2===0?charcoal:slate,-.705+.04*u,.118-.03*u,.079*k,.285-u*.028,.059,.071,.0);
    tail.rotation.z=-.24+.073*u;tail.rotation.y=.072*k;
    oval(body,porcelain,-.56+.045*u,.156-.028*u,k*.071,.219,.061,.091,-.26+.069*u)
  }
  loft(body,white,[
    [.135,.106,0,.26,.26],[.238,.265,0,.29,.28],[.333,.408,0,.205,.208],
    [.329,.536,0,.162,.173],[.304,.686,0,.172,.172],[.36,.814,0,.187,.178],[.469,.897,0,.129,.153],[.49,1,0,0,0]
  ],'y');
  const scarf=group(body,.323,.504,0);scarf.name='Scarf';
  for(let [i,y] of [[0,-.031],[1,.033]]){
    let band=mesh(scarf,new T.TorusGeometry(.186,.055,16,52),i?coral:red);
    band.rotation.set(PI/2-.027,0,-.046);band.rotation.y=.133-.105*i;band.position.y=y
  }
  oval(scarf,coral,-.198,.032,.055,.094,.082,.083,.25);
  const flags=[];
  for(let n=0;n<2;n++){
    const count=36,vs=new Float32Array((count+1)*9*3),colors=[],ix=[];
    for(let i=0;i<=count;i++)for(let j=0;j<9;j++){
      let a=i*9+j,b=i*9+(j+1)%9;
      if(i<count)ix.push(a,b,a+9,b,b+9,a+9);
      const c=new T.Color([29,30,33].includes(i)?0xffe2a8:(n?0xcf2213:0xf23918)).convertSRGBToLinear();
      colors.push(...c.toArray())
    }
    let geo=new T.BufferGeometry();geo.setIndex(ix);geo.setAttribute('position',new T.BufferAttribute(vs,3).setUsage(T.DynamicDrawUsage));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    let m=mat(0xffffff);m.vertexColors=true;
    let o=mesh(scarf,geo,m);o.frustumCulled=false;
    flags.push(t=>{
      for(let i=0;i<=count;i++){
        let u=i/count,v=7.49*u-t*5+n*.68,w=n?.048:.066,amp=.038+u*.046;
        for(let j=0;j<9;j++){
          let a=j*TAU/9,f=Math.sin(a),s=Math.cos(a),edge=(i===count?.056* (1-Math.abs(s)):0);
          let x=-.21-u*(n?.85:1.142)+edge;
          let y=.05+.13*u+Math.sin(v)*amp*(1-Math.exp(-u*6))+s*w+(n?-.086:.035)*u;
          let z=.055+u*(n?-.154:.141)+u*.072*Math.sin(.78*v+.44)+.013*f+s*.037*Math.sin(v);
          geo.attributes.position.setXYZ(i*9+j,x,y,z)
        }
      }
      geo.attributes.position.needsUpdate=true;geo.computeVertexNormals()
    })
  }
  const head=group(body,.465,.857,0);head.name='Head';
  oval(head,white,0,0,0,.343,.346,.309,.103);
  oval(head,porcelain,.044,-.127,0,.305,.213,.289,.06);
  for(let s of [-1,1]){
    oval(head,white,-.286,-.077,s*.099,.124,.049,.076,.42);
    oval(head,porcelain,-.262,-.125,s*.107,.096,.039,.065,.5)
  }
  const jaw=group(head,.145,-.072,0);jaw.name='Lower bill';
  const gular=mat(0xffffff,.59);
  loft(jaw,gular,[
    [-.111,-.044,0,.039,.106],[-.018,-.12,0,.165,.207],
    [.18,-.187,0,.19,.224],[.383,-.216,0,.192,.207],
    [.616,-.221,0,.149,.171],[.842,-.199,0,.078,.109],
    [1.003,-.158,0,.022,.049],[1.047,-.143,0,0,0]
  ],'x',48,(u,c,s)=>new T.Color(0xed5517).convertSRGBToLinear().lerp(new T.Color(0xffae39).convertSRGBToLinear(),Math.min(1,.66+.63*c+.15*u)).toArray());
  oval(jaw,cinnamon,.473,-.093,0,.468,.02,.154,-.137);
  loft(head,mango,[
    [.125,.021,0,0,0],[.185,.002,0,.086,.176],[.305,-.011,0,.089,.225],[.583,-.042,0,.071,.206],
    [.897,-.085,0,.054,.148],[1.142,-.13,0,.043,.098],[1.213,-.148,0,.037,.061],[1.26,-.184,0,.015,.026],[1.266,-.206,0,0,0]
  ],'x');
  tube(head,ripe,[[.259,.061,0],[.541,.035,0],[.826,-.018,0],[1.092,-.074,0],[1.19,-.103,0]],.019,28);
  for(let s of [-1,1]){
    tube(jaw,cinnamon,[[.024,-.012,.18*s],[.154,-.045,.22*s],[.41,-.083,.205*s],[.679,-.121,.157*s],[.904,-.126,.092*s],[1.036,-.147,.05*s]],.009,30);
    oval(head,cinnamon,.386,.035,s*.152,.042,.011,.014,-.19);
    oval(head,orange,.277,-.071,s*.211,.026,.027,.015,.07)
  }
  const eyes=[];
  for(let s of [-1,1]){
    let socket=group(head,.142,.032,.27*s);socket.rotation.y=.39*s;
    oval(socket,sun,0,0,0,.119,.118,.028);
    oval(socket,white,.002,.008,.013*s,.095,.096,.032);
    let blink=group(socket,.012,.007,.038*s);
    oval(blink,eye,.003,0,0,.068,.078,.025);
    oval(blink,shine,.026,.03,.021*s,.018,.021,.008);
    oval(blink,shine,-.018,-.016,.024*s,.007,.008,.006);
    eyes.push({socket,blink});
    oval(head,blush,.032,-.112,.293*s,.065,.029,.007,.04);
    for(let i=0;i<3;i++)oval(head,orange,.015+i*.022,-.102-i%2*.013,.301*s,.005,.006,.004)
  }
  const helmet=group(head,-.053,.165,0);helmet.name='Helmet and goggles';helmet.rotation.z=.13;
  loft(helmet,hat,[[0,0,0,.364,.334],[0,.048,0,.364,.344],[-.017,.145,0,.313,.318],[-.033,.236,0,.217,.229],[-.04,.279,0,.1,.103],[-.041,.291,0,0,0]],'y',44);
  oval(helmet,brim,.004,-.004,0,.379,.03,.346);
  oval(helmet,hat,.252,.003,0,.201,.02,.259,-.05);
  oval(helmet,brass,-.039,.297,0,.033,.018,.033);
  for(let s of [-1,1]){
    let band=tube(helmet,leather,[[.337,.112,.072*s],[.238,.099,.255*s],[.035,.092,.341*s],[-.183,.096,.305*s],[-.326,.099,.152*s],[-.365,.1,0]],.026,30);
    oval(helmet,brass,-.142,.09,.324*s,.031,.031,.012);
    let glass=group(helmet,.268,.133,.157*s);glass.rotation.set(0,-s*.56,.51);
    for(let [r,t,x,m] of [[.118,.024,0,leather],[.11,.013,.025,brass]]){
      let o=mesh(glass,new T.TorusGeometry(r,t,12,44),m,x,0,0);o.rotation.y=PI/2
    }
    oval(glass,lens,.025,0,0,.033,.103,.103);
    oval(glass,reflection,.054,.047,-.017*s,.006,.015,.043).rotation.x=.45*s;
    oval(glass,shine,.055,.031,-.046*s,.005,.012,.01);
    tube(head,leather,[[-.104,.136,.302*s],[-.083,-.051,.299*s],[-.049,-.196,.243*s],[.051,-.29,.115*s]],.014);
    oval(head,brass,-.088,.035,.308*s,.027,.031,.011)
  }
  tube(helmet,brass,[[.341,.138,.043],[.368,.159,0],[.341,.138,-.043]],.013);
  const parts=[];
  for(let [i,s]of [[0,1],[1,-1]]){
    const wing=group(body,-.067,.169,s*.289);wing.name=s>0?'Wing.R':'Wing.L';
    loft(wing,porcelain,[
      [-.21,-.052,s*.005,0,0],[-.112,-.072,s*.085,.133,.093],[.061,-.097,s*.128,.193,.102],
      [.252,-.143,s*.146,.18,.099],[.467,-.214,s*.128,.143,.084],[.682,-.298,s*.103,.093,.066],
      [.84,-.415,s*.055,.049,.048],[.892,-.431,s*.054,0,0]
    ]);
    for(let j=0;j<5;j++){
      let u=j/4;
      oval(wing,j<2?slate:charcoal,.567+.16*u,-.37+.087*u,s*(.114+.016*u),.241,.055,.054,-.22-.23*u)
    }
    for(let j=0;j<4;j++)oval(wing,j%2?white:porcelain,.164+.112*j,-.208-.018*j,s*(.208-.009*j),.154,.064,.045,-.54);
    oval(wing,charcoal,.874,-.415,s*.073,.124,.06,.06,-.345);
    oval(wing,charcoal,.956,-.457,s*.054,.083,.071,.082,-.44);
    for(let j=-1;j<=1;j++)oval(wing,slate,.961,-.47,.054*s+j*.046,.089,.059,.029,-.48);
    const hip=group(parent),thigh=oval(hip,porcelain,0,0,0,.13,.29,.113);
    const shin=mesh(parent,new T.CylinderGeometry(.047,.042,1,16),orange);
    const knee=oval(parent,orange,0,0,0,.064,.068,.059);
    const ankle=oval(parent,feet,0,0,0,.063,.064,.058);
    const foot=group(parent);
    oval(foot,feet,.073,.065,0,.172,.041,.114,-.036);
    for(let j of [-1,0,1]){
      let toe=oval(foot,j===0?feet:orange,.155,.057,j*.084,.115-(j? .01:0),.031,.039,-.023);
      toe.rotation.y=-j*.27
    }
    parts.push({wing,hip,thigh,shin,knee,ankle,foot,s,i})
  }
  const axisY=V(0,1,0),tmp=V();
  function span(o,a,b){
    tmp.subVectors(b,a);o.position.lerpVectors(a,b,.5);
    o.scale.y=tmp.length();o.quaternion.setFromUnitVectors(axisY,tmp.normalize())
  }
  const sat=x=>Math.min(1,Math.max(0,x));
  return function(t,dist,age,clock){
    const bounce=Math.sin(dist*2.07),pedal=cycle.pedals[0],lean=(pedal[1]-.54)/.197;
    const wave=Math.sin(PI*sat(age/1.51)),cheer=wave*wave;
    body.position.y=1.685+.009*bounce+.011*lean*lean;
    body.rotation.z=-.018+.015*bounce;body.rotation.x=.036*lean;
    head.rotation.z=.037*Math.sin(t*2.4)+.017*lean+cheer*(.23+.048*Math.sin(15*age));
    head.rotation.y=-.125-.075*Math.sin(t*.87)-.288*cheer;
    jaw.rotation.z=.03-.17*cheer*(.69+.31*Math.sin(age*17))-.003*Math.cos(t*3.4);
    const br=Math.min(1,Math.abs(((clock+.81)%4.36)-2.81)*9+.06);
    for(let {socket,blink}of eyes){socket.scale.y=br;blink.scale.y=.91+.09*br}
    flags.forEach(fn=>fn(t));
    for(let {wing,hip,thigh,shin,knee,ankle,foot,s,i} of parts){
      let g=cycle.grips[i],x=g[0]+.501,y=g[1]-(body.position.y+.169);
      const up=i===0?cheer:0;wing.rotation.z=Math.atan2(y,x)+.445-body.rotation.z+.72*up+.116*up*Math.sin(17.7*age);
      wing.rotation.y=-s*.376*up;wing.scale.x=Math.hypot(x,y)/1.091;
      let q=cycle.pedals[i];
      foot.position.set(q[0]-.064,q[1],q[2]);foot.rotation.z=(q[0]+.2)*.23;
      let end=V(q[0]-.061,q[1]+.092,q[2]),H=V(-.374,body.position.y-.208,.24*s);
      let dx=end.x-H.x,dy=end.y-H.y,d=Math.hypot(dx,dy),u=(d*d+.533**2-.581**2)/(2*d),reach=Math.sqrt(Math.max(.0001,.533**2-u*u));
      const K=V(H.x+(u*dx-dy*reach)/d,H.y+(u*dy+dx*reach)/d,.289*s);
      hip.position.lerpVectors(H,K,.5);hip.quaternion.setFromUnitVectors(axisY,tmp.subVectors(K,H).normalize());
      thigh.scale.y=H.distanceTo(K)*.553;
      knee.position.copy(K);ankle.position.copy(end);span(shin,K,end)
    }
  }
}
