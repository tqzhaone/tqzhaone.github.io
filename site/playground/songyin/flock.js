// Near-to-far alarm flights. All birds share one dynamic, indexed mesh.
window.makeTempleFlock = function makeTempleFlock(scene, roosts) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = x => Math.max(0, Math.min(1, x));
  const smooth = x => (x = clamp(x), x*x*(3-2*x));
  const origins = roosts.map(p => p.slice(0, 3));
  const capacity = Math.max(1, origins.length * 5 * 3);
  const stride = 39;
  const vertices = new Float32Array(capacity * stride * 3);
  const colors = new Float32Array(vertices.length);
  const indices = [];

  // Shared keel, shoulder, neck and tail. Each wing has an elbow, wrist
  // and a fan of four swept primaries separated at the trailing edge.
  const faces = [
    0,1,3, 0,3,2, 0,2,4, 0,4,1,
    1,5,3, 3,5,2, 2,5,4, 4,5,1,
    0,6,7, 0,7,8, 0,8,6, 6,8,7,
    5,9,10, 5,10,11, 5,11,12
  ];
  for (const s of [13,26]) {
    for (const v of [
      0,1,2, 1,3,2, 2,3,4, 3,5,4,
      4,5,6, 4,6,7, 4,7,8, 4,8,9, 4,9,10, 4,10,11, 4,11,12
    ]) faces.push(v+s);
  }
  for(let i=0;i<capacity;i++) {
    for(const j of faces) indices.push(j+i*stride);
    for(let j=0;j<stride;j++) {
      const k = (i*stride+j)*3, part = (j-13)%13;
      const shade = j<13 ? (j===3 || j===6 ? .19 : .078) :
        part===2 || part===4 ? .17 : part<6 ? .12 : .067;
      colors[k]=shade*.83;
      colors[k+1]=shade*.96;
      colors[k+2]=shade*1.18;
    }
  }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(vertices, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const material = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, toneMapped: false
  });
  const flock = new THREE.Mesh(geometry, material);
  flock.name = 'Cedar grove • startled flock';
  flock.frustumCulled = false;
  flock.visible = false;
  scene.add(flock);

  let flights = [], serial=0, active=0;
  function start() {
    // A second strike can rouse another flock without teleporting the first.
    if (!origins.length || flights.length+origins.length*5>capacity) return;
    let seed = (34071 + (++serial)*7919) >>> 0;
    const random = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    origins.forEach(([ox,oy,oz], group) => {
      const alarm = .10 + 2.12 * group / Math.max(1, origins.length-1);
      const direction = ox>1 ? -1 : ox< -1 ? 1 : (group%2 ? -1 : 1);
      const count = 3 + Math.floor(random()*3);
      const drift = 2.2+random()*1.25;
      for(let j=0;j<count;j++) {
        const x = ox + (random()-.5)*.65;
        const y = oy + (random()-.5)*.39;
        const z = oz + (random()-.5)*.5;
        const nearRoof = z<1.5 && z> -5 && x> -11 && x<3.8;
        flights.push({
          age: -(alarm+j*.067+random()*.038),
          x,y,z, group, direction, span:.69+.23*random(),
          gain: Math.max(.95,(nearRoof?9.76:9.31)+random()*.65-y-.55*smooth((z-1)/1.8)),
          ledge: z>.5 && z<1.5 && x< -8 ? .48 : 0,
          climb: .68+.47*random(), speed: 4.35+random()*1.76,
          across: direction*(drift+(random()-.5)*1.9),
          swing: .57+random()*.77, phase: random()*TAU,
          rate: 2.85+.6*random(), offset:random()*TAU,
          end: 7.7+random()*1.55,
          center: new THREE.Vector3()
        });
      }
    });
  }

  function at(b,t,p) {
    // Launch nearly vertically, then accelerate into a shallow curving climb.
    const lift = 1 - Math.pow(1-clamp(t/1.28),2.22);
    const run = t-.93*(1-Math.exp(-t/.93));
    const turn = Math.sin(.95*run+b.phase)-Math.sin(b.phase);
    const fan = run*(1-.36*smooth((t-3.1)/4));
    return p.set(
      b.x + b.across*fan + turn*b.swing + .29*Math.cos(b.offset)*lift,
      b.y + b.gain*lift + b.climb*run + .27*Math.sin(1.84*t+b.phase)*smooth(t),
      b.z - b.speed*run - .38*Math.sin(.92*t+b.offset)*smooth(t)+b.ledge*lift
    );
  }

  const forward = new THREE.Vector3(), right = new THREE.Vector3();
  const up = new THREE.Vector3(), soon = new THREE.Vector3();
  let base, center, size, bob;
  function point(i, lateral, height, length) {
    const k=base+i*3;
    vertices[k] = center.x+size*(right.x*lateral+up.x*height+forward.x*length);
    vertices[k+1] = center.y+bob+size*(right.y*lateral+up.y*height+forward.y*length);
    vertices[k+2] = center.z+size*(right.z*lateral+up.z*height+forward.z*length);
  }

  function draw(b,index) {
    const t=b.age;
    base=index*stride*3;
    center=at(b,t,b.center);
    forward.copy(at(b,t+.03,soon)).sub(center);
    // During the initial leap the beak pitches up less than the flight path.
    forward.y=Math.min(.023,forward.y*.78);
    forward.z=Math.min(-.012,forward.z);
    forward.normalize();
    right.set(-forward.z,0,forward.x).normalize();
    const bank = .26*Math.sin(.95*t+b.phase)+.16*b.direction*Math.exp(-t*1.6);
    right.applyAxisAngle(forward,bank);
    up.crossVectors(right,forward);
    size=b.span*(1-smooth((t-b.end+1.35)/1.35));
    const phase = b.offset+TAU*(b.rate*t+1.15*(1-Math.exp(-1.44*t)));
    const glide = smooth((t-.95)/.8)*smooth((Math.sin(2.44*t+b.offset)-.12)*1.75);
    const force = (1-.93*glide)*(.83+.24*Math.exp(-1.47*t));
    const shoulder = .16+.97*force*Math.sin(phase);
    const elbow = .13+1.03*force*Math.sin(phase-.30);
    const wrist = .055+1.22*force*Math.sin(phase-.71);
    const fold = force*(.5+.5*Math.cos(phase-.34));
    bob = -.019*force*Math.sin(phase-.25);
    point(0,0,.023,.193);
    point(1,-.047,0,.035); point(2,.047,0,.035);
    point(3,0,.049,.044); point(4,0,-.048,.015);
    point(5,0,0,-.169);
    point(6,0,.055,.141); point(7,-.03,.013,.136); point(8,.03,.013,.136);
    const spread=.055+.041*Math.exp(-1.57*t);
    point(9,-spread,.008,-.248); point(10,-spread*.47,0,-.263);
    point(11,spread*.47,0,-.263); point(12,spread,.008,-.248);
    const e=.032+.139*Math.cos(shoulder), eh=.139*Math.sin(shoulder);
    const w=e+.147*Math.cos(elbow), wh=eh+.147*Math.sin(elbow);
    const reach=(.182-.034*fold)*Math.cos(wrist), rise=.182*Math.sin(wrist);
    const sweep=.085*fold;
    for(let s=-1;s<=1;s+=2) {
      const i=s<0?13:26;
      point(i,s*.019,.009,.093); point(i+1,s*.012,.008,-.099);
      point(i+2,s*e,eh,.062-sweep*.4); point(i+3,s*e,eh-.021,-.112-sweep*.3);
      point(i+4,s*w,wh,.095-sweep); point(i+5,s*w,wh-.024,-.116-sweep);
      point(i+6,s*(w+reach*.30),wh+rise*.30,-.15-sweep);
      point(i+7,s*(w+reach*.23),wh+rise*.23,-.094-sweep);
      point(i+8,s*(w+reach*.62),wh+rise*.62,-.137-sweep);
      point(i+9,s*(w+reach*.42),wh+rise*.42,-.064-sweep);
      point(i+10,s*(w+reach*.87),wh+rise*.87,-.096-sweep);
      point(i+11,s*(w+reach*.64),wh+rise*.64,-.035-sweep);
      point(i+12,s*(w+reach),wh+rise,-.04-sweep);
    }
  }

  function update(dt) {
    if(!flights.length || !Number.isFinite(dt) || dt<0) return;
    active=0;
    let keep=0;
    for(let k=0;k<flights.length;k++) {
      const b=flights[k];
      b.age+=dt;
      if(b.age>=b.end) continue;
      flights[keep++]=b;
      if(b.age>=0) draw(b,active++);
    }
    flights.length=keep;
    flock.visible=active>0;
    geometry.setDrawRange(0,active*faces.length);
    if(active) {
      position.updateRange.offset=0;
      position.updateRange.count=active*stride*3;
      position.needsUpdate=true;
    }
  }
  function clear() {
    flights.length=active=0;
    geometry.setDrawRange(0,0);
    flock.visible=false;
  }
  return {
    start,update,clear,
    get activeCount() { return active; },
    get positions() { return flights.filter(b=>b.age>=0).map(b=>b.center.toArray()); },
    get groups() { return flights.filter(b=>b.age>=0).map(b=>b.group); },
    dispose() { clear(); scene.remove(flock); material.dispose(); geometry.dispose(); }
  };
};
