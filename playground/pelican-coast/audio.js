window.makeCoastSound=function(){
 let ctx,main,sea,rattle,enabled=true,speed=0,previous=-1;
 function init(){
  if(!enabled)return;
  try{
   if(ctx){if(ctx.state==='suspended')ctx.resume();return}
   ctx=new(window.AudioContext||window.webkitAudioContext)();
   main=ctx.createGain();main.gain.value=.75;main.connect(ctx.destination);
   const noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),a=noise.getChannelData(0);
   let f=0;for(let i=0;i<a.length;i++){f=f*.916+(Math.random()-.5)*.085;a[i]=f*.76*(.64+.32*Math.sin(i/a.length*4*Math.PI))}
   const src=ctx.createBufferSource();src.buffer=noise;src.loop=true;sea=ctx.createGain();sea.gain.value=.123;
   const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1190;src.connect(lp);lp.connect(sea);sea.connect(main);src.start();
   const ticks=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.32),ctx.sampleRate),b=ticks.getChannelData(0);
   for(let i=0;i<b.length;i++)b[i]=(Math.random()-.5)*.12*Math.exp(-690*(i/ctx.sampleRate%.04));
   rattle=ctx.createBufferSource();rattle.buffer=ticks;rattle.loop=true;let g=ctx.createGain();g.gain.value=.075;rattle.connect(g);g.connect(main);rattle.start();rattle.playbackRate.value=speed/3.5;
  }catch(e){ctx=null}
 }
 function ring(){
  if(!enabled)return;init();if(!ctx)return;
  let t=ctx.currentTime;if(t-previous<.148)return;previous=t;
  for(let [delay,k]of [[0,1],[.137,.75]]){
   for(let [f,a,len]of [[1228,.147,1.08],[1232,.088,.91],[1893,.052,.453],[2784,.045,.567],[3640,.019,.308],[5425,.012,.123]]){
    const src=ctx.createOscillator(),amp=ctx.createGain(),begin=t+delay;
    src.frequency.value=f*(1-delay*.029);amp.gain.setValueAtTime(.00001,begin);amp.gain.linearRampToValueAtTime(a*k,begin+.004);amp.gain.exponentialRampToValueAtTime(.00001,begin+len);
    src.connect(amp);amp.connect(main);src.start(begin);src.stop(begin+len+.01);src.onended=()=>{src.disconnect();amp.disconnect()}
   }
  }
 }
 return {init,ring,setSpeed(s){speed=s;if(rattle)rattle.playbackRate.value=s/3.5},
 setEnabled(on){enabled=on;if(on)init();if(main)main.gain.setTargetAtTime(on?.75:0,ctx.currentTime,.023)}}
}
