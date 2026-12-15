// Dynamic foreground over the hand-painted lake. All coordinates are in CSS pixels.
class LakeArt {
  constructor(canvas) {
    this.canvas = canvas;
    this.c = canvas.getContext("2d");
    this.t = 0;
    this.fx = [];
    this.flash = 0;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.specks = Array.from({length:205}, () => ({
      x: Math.random(), y: Math.random(), n: Math.random(), a: Math.random() * Math.PI * 2
    }));
  }

  resize(w, h, run) {
    this.w = w;
    this.h = h;
    this.water = h * 0.842;
    const s = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3700000 / (w * h)));
    this.canvas.width = Math.round(w*s);
    this.canvas.height = Math.round(h*s);
    this.c.setTransform(s,0,0,s,0,0);
    this.fx = [];
    run.layout(w,h);
  }

  disc(x,y,r,fill) {
    const c = this.c;
    c.beginPath();
    c.arc(x,y,r,0,2*Math.PI);
    c.fillStyle = fill;
    c.fill();
  }

  glow(x,y,r,color) {
    const g = this.c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color+"bb");
    g.addColorStop(.27,color+"55");
    g.addColorStop(1,color+"00");
    this.c.fillStyle = g;
    this.c.fillRect(x-r,y-r,2*r,2*r);
  }

  shape(points, fill, line, width=1) {
    const c=this.c;
    c.beginPath(); c.moveTo(points[0],points[1]);
    for(let j=2;j<points.length;j+=2)c.lineTo(points[j],points[j+1]);
    c.closePath();
    c.fillStyle=fill;c.fill();
    if(line){c.lineWidth=width;c.strokeStyle=line;c.stroke();}
  }

  sky(t) {
    const {c,w,h}=this;
    const portrait=w/h<1;
    const mx=w*(portrait?.81:.755), my=h*(portrait?.163:.247);
    const r=Math.max(13,Math.min(w*.052,h*.044));
    c.save();
    this.glow(mx,my,r*4.4,"#7ccdff");
    this.glow(mx,my,r*1.85,"#fff2b3");
    const g=c.createLinearGradient(0,my-r,0,my+r);
    g.addColorStop(0,"#fffef0");g.addColorStop(1,"#ffe6aa");
    this.disc(mx,my,r,g);
    for (const p of this.specks) {
      const a=t*.9+p.a;
      const light=(.66+.33*Math.sin(a))*p.n;
      const x=w*p.x, y=h*.51*p.y;
      if (Math.hypot(mx-x,my-y)<r*1.2) continue;
      c.globalAlpha=light;
      this.disc(x,y,0.4+p.n*.95,"#fffadf");
      if(p.n>.93){
        this.glow(x,y,7,"#8fe7ff");
        c.fillStyle="#efffff";
        c.fillRect(x-3.6,y-.45,7.2,.9);c.fillRect(x-.4,y-4,.8,8);
      }
    }
    // The moon and paper lantern have separate paths of light on the water.
    for(let i=0;i<108;i++){
      const p=this.specks[i], depth=p.y, a=p.a+t*1.15;
      const y=h*(.75+.247*depth);
      const x=mx+(p.x-.5)*r*(.88+depth*2)+Math.sin(a)*r*.35;
      c.fillStyle="#ffe5a9";
      c.globalAlpha=(1-depth*.88)*(.22+.19*Math.cos(a));
      c.fillRect(x,y,r*(.045+p.n*.58),.65+depth);
    }
    if(!this.reduced) {
      c.fillStyle="#d5fcff";
      for(let i=0;i<50;i++){
        const p=this.specks[i];
        const x=w*p.x+Math.sin(t*.5+p.a)*13,y=h*((p.y+t*(.014+.024*p.n))%1);
        c.globalAlpha=(.12+p.n*.4)*Math.sin(y/h*Math.PI);
        this.disc(x,y, .5+p.n*.97,"#e6fcff");
      }
    }
    c.restore();
  }

  // Each drop has a distinct outline, so the game also works without colour.
  gem(type,x,y,r,a,trail=true) {
    const c=this.c;
    const color=type==="ice"?"#ff3556":type==="star"?"#ffbe4c":"#41fff3";
    c.save();
    c.translate(x,y);
    c.scale(r/20,r/20);
    if(trail){
      const trailPaint=c.createLinearGradient(0,-94,0,0);
      trailPaint.addColorStop(0,color+"00");trailPaint.addColorStop(.75,color+"6b");trailPaint.addColorStop(1,color+"e0");
      c.fillStyle=trailPaint;
      c.beginPath(); c.moveTo(-8,0);
      c.quadraticCurveTo(0,-25,Math.sin(a)*8,-94);
      c.quadraticCurveTo(6,-38,8,0); c.fill();
      for(let i=0;i<6;i++){
        const l=((i*.167+a*.26)%1+1)%1;
        c.globalAlpha=1-l;
        this.disc(Math.sin(i*12.1+a)*10,-l*74,1.6-l,color);
      }
      c.globalAlpha=1;
    }
    this.glow(0,0,42,color);
    c.lineJoin="round";
    if(type==="star"){
      c.rotate(Math.sin(a)*.26);
      this.shape([0,-21,5,-5,18,0,5,5,0,21,-5,5,-18,0,-5,-5],"#ffd478","#fff7c2",1.5);
      this.shape([0,-14,3,-3,12,0,3,3,0,14,-3,3,-12,0,-3,-3],"#fffdef");
      this.disc(12,-12,1.8,"#fff3a1");
    }else if(type==="ice"){
      c.rotate(Math.sin(a)*.17);
      this.shape([0,-20,14,-5,0,23,-14,-5],"#ed1746","#ffced2",2);
      this.shape([-13,-5,0,-18,-3,-4],"#ff94a2");
      this.shape([0,20,-3,-4,13,-5],"#980e3e");
      this.shape([0,20,-3,-4,-13,-5],"#ff4353");
      this.shape([-16,5,-23,1,-13,18],"#ff274c","#ff9b8c",1);
      this.shape([16,5,23,1,13,18],"#ff274c","#ff9b8c",1);
    }else{
      c.beginPath();c.moveTo(0,-19);c.lineTo(16,-12);c.quadraticCurveTo(16,9,0,19);c.quadraticCurveTo(-16,9,-16,-12);c.closePath();
      c.fillStyle="#027e99";c.fill();c.lineWidth=3;c.strokeStyle="#94fff5";c.stroke();
      this.shape([0,-11,3,-3,10,0,3,3,0,10,-3,3,-10,0,-3,-3],"#bffff2");
    }
    c.restore();
  }

  boat(run,t) {
    const {w,c,water}=this;
    const x=run.x*w, width=run.boat;
    const y=water+Math.sin(t*2.3)*width*.012;
    c.save(); c.translate(x,y); c.scale(width/120,width/120);
    // Wake, contact shadow and fragmented reflection.
    c.fillStyle="#00132caa"; c.beginPath();c.ellipse(0,0,54,5,0,0,Math.PI*2);c.fill();
    for(let i=0;i<5;i++){
      const f=(t*.73+i/5)%1;
      c.beginPath(); c.ellipse(-run.vx*25*f,0,40+f*43,2+f*7,0,0,Math.PI*2);
      c.lineWidth=.85;c.strokeStyle="rgba(175,239,255,"+(.54*(1-f))+")";c.stroke();
    }
    for(let i=0;i<30;i++){
      const f=i/30, a=t*3+i*6.64;
      const len=(1-f)*(.68+.3*Math.sin(a))*58;
      c.fillStyle="rgba(255,211,122,"+(.49*(1-f))+")";
      c.fillRect(-len*.5+Math.sin(a)*10+f*9,3+i*1.27,len,.96);
    }
    c.rotate(Math.sin(t*1.65)*.022+run.vx*.045);
    if(run.shield){
      const halo=c.createRadialGradient(0,-13,20,0,-13,66);
      halo.addColorStop(0,"#45fff400");halo.addColorStop(1,"#59fff653");
      c.beginPath();c.ellipse(0,-14,65,54,0,Math.PI*.06,Math.PI*.94,true);
      c.lineWidth=2.2;c.strokeStyle="#a3fffa";c.stroke();c.fillStyle=halo;c.fill();
    }
    if(run.safeUntil>run.elapsed)c.globalAlpha=.65+.30*Math.cos(t*20);
    const fold=(pts,fill)=>this.shape(pts,fill,"#ffedbf",.65);
    fold([-60,-24,-24,-29,37,-28,60,-24,0,-8],"#b97242");
    fold([-29,-12,-5,-53,25,-12],"#fff7cd");
    fold([-5,-53,25,-12,-3,-13],"#e7ad60");
    fold([-60,-24,15,-12,34,-1,-34,-1],"#ffefa5");
    fold([-60,-24,-4,-15,-34,-1],"#fffadf");
    fold([60,-24,33,-1,-34,-1],"#eeb76f");
    fold([60,-24,33,-1,-1,-9],"#fff4c6");
    fold([-34,-1,-1,-9,33,-1],"#da8243");
    this.glow(12,-29,43,"#ffad24");
    c.fillStyle="#6d371d"; c.fillRect(11,-43,1,24);
    c.fillRect(6,-40,12,2); c.fillRect(7,-25,10,2);
    c.beginPath();c.ellipse(12,-31.5,7,7.6,0,0,Math.PI*2);c.fillStyle="#ff8b22";c.fill();
    this.glow(12,-32,15,"#ffcf59");this.disc(12,-32,4.8,"#fff3a8");
    c.restore();
  }

  burst(kind,drop,label) {
    const x=drop.x*this.w,y=this.water;
    const color=kind==="hurt"?"#ff6078":kind==="shield"||kind==="block"?"#70fff6":"#ffe197";
    if(kind==="hurt")this.flash=.35;
    if(!this.reduced)for(let i=0;i<(kind==="miss"?4:15);i++){
      const a=Math.random()*Math.PI;
      const speed=(36+Math.random()*102)*(kind==="miss"?.37:1);
      this.fx.push({x,y:y-3,vx:Math.cos(a)*speed,vy:-Math.sin(a)*speed-32,
        life:.38+Math.random()*.3,color:kind==="miss"?"#c6eafa":color});
    }
    if(label)this.fx.push({x:Math.max(50,Math.min(this.w-50,x)),y:y-this.h*.095,vx:0,vy:-48,life:.85,color,label});
  }

  draw(run,state,dt) {
    const {c,w,h}=this;
    this.t+=dt;
    const t=this.reduced?1.15:this.t;
    c.clearRect(0,0,w,h);
    this.sky(t);
    if(state==="ready"){
      const dots=w<h ? [[.19,.44],[.79,.53],[.42,.13]] : [[.14,.44],[.30,.20],[.63,.415],[.865,.49],[.218,.59]];
      dots.forEach(([x,y],i)=>this.gem("star",x*w,y*h+Math.sin(t+i)*6,run.radius*(i%2?.44:.64),t+i));
    }else{
      for(const drop of run.drops) {
        const u=1-(drop.end-run.elapsed)/drop.duration;
        const x=(drop.x+drop.sway*Math.sin(u*Math.PI))*w;
        const y=-30+(this.water-run.boat*.17+30)*u*(.42+.58*u);
        this.gem(drop.type,x,y,run.radius,drop.angle+t*3);
      }
    }
    this.boat(run,t);
    c.save();
    for(const p of this.fx){
      p.life-=dt;
      p.x+=dt*p.vx;p.y+=dt*p.vy;
      c.globalAlpha=Math.min(1,Math.max(0,p.life*3));
      if(p.label){
        c.font="bold 19px system-ui";c.textAlign="center";
        c.lineWidth=4;c.strokeStyle="#041428bf";c.strokeText(p.label,p.x,p.y);
        c.fillStyle=p.color;c.fillText(p.label,p.x,p.y);
      }else{
        p.vy+=dt*300;
        this.disc(p.x,p.y,1.85,p.color);
      }
    }
    c.restore();
    this.fx=this.fx.filter(p=>p.life>0);
    if(this.flash>0){
      c.fillStyle="rgba(255,49,74,"+(this.flash*.52)+")";c.fillRect(0,0,w,h);
      this.flash-=dt;
    }
  }
}
