(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const t = (zh, en) => Play.t({zh,en});
  const canvas = $("lake");
  const art = new LakeArt(canvas);
  const keys = new Set();
  let sound = Play.store.get("starlake-sound","on") === "on";
  let best = Number(Play.store.get("starlake-best",0)) || 0;
  let state = "ready", run = new LakeRun(hit), lastTime = 0, newRecord = false;
  const stage = $("stage");
  const controls = document.querySelector("[data-langswitch]");
  const audio = window.LakeSound;
  const toggleSound = () => audio?.enable(sound);
  const chime = (type,combo) => { if(sound) audio?.play(type,combo); };
  const renderText = (id,value) => {
    if ($(id).textContent !== String(value)) $(id).textContent=value;
  };

  function hit(kind,drop,points) {
    let label = points ? "+"+points : "";
    if (kind==="hurt") label="−1 ♥";
    if (kind==="shield" && !points) label=t("护盾","Shield");
    if (kind==="block") label=t("抵挡","Blocked");
    art.burst(kind,drop,label);
    if(kind!=="miss") chime(kind,run.chain);
  }

  function hud() {
    renderText("score",run.score);
    renderText("time",Math.ceil(60-run.elapsed));
    renderText("caught",run.stars<20 ? run.stars+" / 20" : run.stars+" ✓");
    $("remaining").style.transform="scaleX("+(1-run.elapsed/60)+")";
    const chain=run.chain;
    $("bonus").hidden=chain<2 && !run.shield;
    const mult=chain>=10?"  ×3":chain>=5?"  ×2":"";
    renderText("bonus",[run.shield?t("护盾","Shield"):"",chain>=2?chain+t(" 连击"," streak")+mult:""].filter(Boolean).join("  ·  "));
    $("tip").hidden=state!=="playing" || run.elapsed>5;
    const hearts=$("lives");
    for(let i=0;i<3;i++) hearts.children[i].classList.toggle("lost",i>=run.hearts);
    hearts.setAttribute("aria-label",t("剩余生命 "+run.hearts,run.hearts+" hearts left"));
  }

  function labels() {
    const paused = state==="paused", won = state==="won";
    $("pause").setAttribute("aria-label",t("暂停","Pause"));
    $("sound").setAttribute("aria-label",t("音效","Sound"));
    $("sound").setAttribute("aria-pressed",String(sound));
    $("sound").title = sound?t("关闭音效","Mute"):t("打开音效","Unmute");
    $("help").setAttribute("aria-label",t("玩法说明","How to play"));
    controls.setAttribute("aria-label",t("Switch to English","切换到中文"));
    $("best").hidden=!best;
    renderText("best",t("最高分  ","Best  ")+best);
    renderText("tip",t("左右移动，接住金星，避开红冰晶","Catch gold stars and dodge red ice."));
    if (paused || run.outcome){
      renderText("result",paused?t("已暂停","Paused"):won?t("满载星光","A boat full of stars"):t("本局结束","Round over"));
      const summary=paused?t("接住至少 20 颗金星，坚持到倒计时结束。","Catch at least 20 stars and stay afloat until time runs out."):
        won?t("你守住了纸船，也接住了星光。","You brought the starlight home."):
        run.hearts===0?t("已失去三颗心。下次可拾取青色护盾抵挡撞击。","Out of hearts. Collect a turquoise shield to block a hit."):
        t("还差 "+(20-run.stars)+" 颗金星就能过关。","Stars still needed to win — "+(20-run.stars)+".");
      renderText("summary",newRecord && !paused?t("刷新了最高分！","New personal best! ")+summary:summary);
      renderText("endScore",run.score);
      renderText("endStars",run.stars);
      renderText("endBest",best);
      renderText("notice",$("result").textContent+" "+$("summary").textContent);
    }
    hud();
  }

  function setState(next) {
    state=next;
    document.body.dataset.state=state;
    const paused=state==="paused", play=state==="playing";
    $("intro").hidden=state!=="ready";
    $("legend").hidden=state!=="ready";
    $("hud").hidden=!play;
    $("pause").hidden=!play;
    $("interlude").hidden=play || state==="ready";
    $("resume").hidden=!paused;
    $("restart").hidden=paused;
    $("totals").hidden=paused;
    keys.clear();
    run.target=run.x;
    run.vx=0;
    lastTime=performance.now();
    labels();
    if(paused||run.outcome) $("result").focus({preventScroll:true});
    else if(document.activeElement instanceof HTMLElement) document.activeElement.blur();
    art.draw(run,state,0);
  }

  function resize() {
    art.resize(stage.clientWidth,stage.clientHeight,run);
    art.draw(run,state,0);
  }

  function reset(next) {
    run=new LakeRun(hit);
    newRecord=false;
    art.flash=0;
    resize();
    setState(next);
    if(next==="playing"){toggleSound();chime("start");}
  }
  function finish() {
    newRecord=run.score>best;
    if(newRecord){best=run.score;Play.store.set("starlake-best",best);}
    setState(run.outcome);
    chime(run.outcome==="won"?"win":"over");
  }

  function pause() {
    if(state==="playing") setState("paused");
  }
  function resume() {
    if(state==="paused"){toggleSound();setState("playing");}
  }
  function togglePause() { if(state==="playing")pause(); else resume(); }

  $("start").onclick=$("restart").onclick=()=>reset("playing");
  $("home").onclick=()=>reset("ready");
  $("pause").onclick=pause;
  // A tap immediately after a drag may end without a synthetic click on mobile.
  $("pause").addEventListener("touchend",e=>{
    e.preventDefault();
    pause();
  },{passive:false});
  $("resume").onclick=resume;
  $("sound").onclick=()=>{
    sound=!sound;
    Play.store.set("starlake-sound",sound?"on":"off");
    toggleSound();
    chime("star",1);
    labels();
    $("sound").blur();
  };
  $("help").onclick=()=>{
    pause();
    $("rules").showModal();
  };
  $("rules").addEventListener("close",()=>$("help").blur());
  Play.onLang(labels);

  function move(e) {
    if(state!=="playing" || !e.isPrimary) return;
    run.target=run.clamp(e.clientX/art.w);
  }
  canvas.addEventListener("pointerdown",e=>{
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    move(e);
  });
  canvas.addEventListener("pointermove",move);
  const left=["ArrowLeft","KeyA"], right=["ArrowRight","KeyD"];
  window.addEventListener("keydown", e=>{
    if($("rules").open || e.altKey || e.ctrlKey || e.metaKey) return;
    if(left.includes(e.code)||right.includes(e.code)){
      if(state==="playing"){e.preventDefault();keys.add(e.code);}
      return;
    }
    if (e.repeat) return;
    if (e.code==="Space") {
      if (e.target.closest("button,a")) return;
      e.preventDefault();
      if(state==="ready"||run.outcome) reset("playing");
      else togglePause();
    } else if(e.code==="KeyP" || e.code==="Escape") togglePause();
  });
  window.addEventListener("keyup",e=>keys.delete(e.code));
  window.addEventListener("resize",resize);
  window.addEventListener("blur",pause);
  document.addEventListener("visibilitychange",()=>{if(document.hidden) pause();});
  window.addEventListener("pagehide",pause);

  function tick(now) {
    requestAnimationFrame(tick);
    if(state!=="playing" && state!=="ready")return;
    const elapsed=(now-lastTime)/1000;
    if(state==="ready" && (art.reduced || elapsed<1/30)) return;
    const dt=Math.max(0,Math.min(.12,elapsed));
    lastTime=now;
    if(state==="playing"){
      const direction = Number(right.some(k=>keys.has(k)))-Number(left.some(k=>keys.has(k)));
      run.step(dt,direction);
      if(run.outcome){finish();return;}
      hud();
    }
    art.draw(run,state,dt);
  }
  resize();
  setState("ready");
  requestAnimationFrame(tick);
})();
