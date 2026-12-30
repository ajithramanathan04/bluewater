// Bluewater: an ocean behind Spotify. Everything runs on this computer; the only thing it asks Spotify for is the
// beat timing of the current track.
(function bluewater() {
  if (window.__bluewater) return;
  const A = (window.__bluewater = { cleared: 0 });
  const root = document.documentElement, reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const prefs = { move: true, beat: true, scene: 0, descend: true, shuffle: false, quality: 1 };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem("bluewater:prefs") || "{}"), { quality: 1 }); } catch {}
  if (!(prefs.scene >= 0 && prefs.scene < 8)) prefs.scene = 0;
  const save = () => { try { localStorage.setItem("bluewater:prefs", JSON.stringify(prefs)); } catch {} };

  const sea = document.createElement("div"), cv = document.createElement("canvas");
  sea.id = "bw-sea"; sea.setAttribute("aria-hidden", "true"); sea.append(cv);
  let ready = false, raf = 0, last = 0, analysis = null;
  const S = (A.S = { t: 31, flow: 31, speed: 0, beat: 0, dart: 0, fade: 0, lum: 1, plunge: 0, diving: false, view: null, playing: false, swim: 0 });

  /* ---------- the ocean: everything below is real 3D geometry, lit from the surface and lost in blue haze ---------- */
  const COMMON = `#version 300 es
  precision highp float; precision highp int;
  uniform vec2 R; uniform float T, flow, beat, fade, lum; uniform vec3 cam; uniform int scene; uniform vec3 W[5]; // water: deep, middle, upper, surface, sunlight
  const float F = 2.05, SHIFT = .24;
  float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
  float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float s=0.,a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<4;i++){ s+=a*n2(p); p=m*p+3.7; a*=.5; } return s; }
  float web(vec2 p,float t){ p+=.35*vec2(sin(p.y*1.3+t*.7),cos(p.x*1.1-t*.6)); vec2 i=floor(p),f=fract(p); float a=9.,b=9.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)),o=i+g; o=.5+.42*sin(t+6.283*vec2(h(o),h(o+17.3))); float d=length(g+o-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return min(b-a,1.); }
  vec4 proj(vec3 v){ v.xy-=cam.xy; v.xy=mat2(cos(cam.z),sin(cam.z),-sin(cam.z),cos(cam.z))*v.xy; float n=.5,f=120.; vec4 p=vec4(F*v.x*R.y/R.x,F*v.y,-(f+n)/(f-n)*v.z*1.-2.*f*n/(f-n),-v.z); p.z=(-(f+n)*v.z*-1.*-1.-2.*f*n)/(f-n); p.x+=SHIFT*p.w; return p; }
  // colour of open water in a given direction: used for the backdrop and for the haze in front of every animal
  vec3 water(vec2 uv){ float y=uv.y-fade*.45, x=(uv.x-.66)*R.x/R.y; vec3 c;
    if(scene==3||scene==4){ float r=length((uv-vec2(.64,.60))*vec2(R.x/R.y,1.))+fade*.7; c=mix(W[2],W[1],smoothstep(.10,.85,r)); c=mix(c,W[0],smoothstep(.62,1.55,r)*.85); return mix(c,W[3],exp(-r*r*7.)*.85); }
    if(scene==2){ c=mix(W[0],W[1],smoothstep(.1,1.15,y)); c+=W[2]*exp(-length(vec2(x*.7,y-1.25))*1.9); }
    else { float up=scene==1?.10:scene==3?.16:scene==4?.20:scene==6?.26:scene==5?.22:scene==7?.14:0.; c=mix(W[0],W[1],smoothstep(-.05,.50,y+up)); c=mix(c,W[2],smoothstep(.36,.86,y+up)); c=mix(c,W[3],smoothstep(.78,1.16,y+up));
      c+=W[4]*exp(-length(vec2(x*.80,(y-1.10)*1.25))*(scene==1||scene>=3?2.7:3.6))*.62; }
    return c; }
  vec3 over(vec3 a){ return scene==3||scene==4?vec3(a.x,-a.z,a.y):a; } // up is away from the camera
  vec3 grade(vec3 c){ c=c*(1.+.10*beat)*lum*(1.-fade); c=1.-exp(-c*1.55); c=mix(c,c*c*(3.-2.*c),.30); return c; }`;

  const BACK = COMMON + `
  out vec4 O;
  void main(){ vec2 uv=gl_FragCoord.xy/R; float asp=R.x/R.y; vec2 p=vec2((uv.x-.66)*asp,uv.y); float d=1.-uv.y; vec3 c=water(uv);
    if(scene==3||scene==4){ vec2 q=(uv-vec2(.64,.60))*vec2(asp,1.); float r=length(q); vec2 e=q/max(r,1e-3);
      float b=pow(n2(e*3.2+vec2(flow*.05,3.)),2.2)*.8+pow(n2(e*8.+vec2(7.,flow*.07)),2.8)*.8+pow(n2(e*19.-vec2(flow*.06,1.)),3.)*.4; b*=.6+.7*n2(vec2(r*3.-flow*.07,e.x*2.)); c+=W[4]*vec3(.50,.78,.92)*b*exp(-r*2.1)*smoothstep(.02,.30,r)*(.62+.25*beat);
      float chop=(fbm(q*7.+vec2(flow*.22,-flow*.17))-.47)*.34+(n2(q*23.+vec2(-flow*.5,flow*.42))-.5)*.05, k=r*(1.+chop*2.2)+chop*.10; // waves bend the sun into shards
      c+=W[4]*vec3(.74,.92,1.)*(1.15*exp(-k*k*95.)+.42*exp(-k*k*22.)+.10*smoothstep(.46,.36,k)); c*=.95+.10*fbm(q*2.+flow*.03); }
    else if(scene!=2){
      float a=p.x/(d+.55); float r=0.; r+=pow(n2(vec2(a*7.+flow*.05,flow*.07)),2.4)*.9; r+=pow(n2(vec2(a*17.-flow*.06,flow*.05+7.)),3.)*.7; r+=pow(n2(vec2(a*39.+flow*.04,flow*.08+3.)),3.)*.35;
      r*=.55+.75*n2(vec2(a*3.,d*1.6-flow*.05)); c+=W[4]*vec3(.56,.81,.92)*r*exp(-d*2.3)*(.62+.25*beat)*exp(-abs(p.x)*.55);
      float z=1./(max(uv.y-.70,.0)+.10); vec2 q=vec2(p.x*z*1.5,z*2.6); float s=pow(1.-web(q+flow*.03,flow*.5),4.)*.6+fbm(q*1.4+flow*.05)*.5; c+=W[4]*vec3(.83,.88,.94)*s*smoothstep(.86,1.05,uv.y)*.55; }
    float haze=fbm(vec2(p.x*1.4+flow*.012,uv.y*2.-flow*.008)); c*=.86+.28*haze;
    if(scene!=3&&scene!=4) c*=1.-.32*smoothstep(.55,1.25,length((uv-vec2(.6,.6))*vec2(1.,.9)));
    c=grade(c); c+=(h(gl_FragCoord.xy+fract(T)*91.)-.5)*.012; O=vec4(c,1.); }`;

  const FINISH = `
  vec3 finish(vec3 lit,float dist,float k){ vec2 uv=gl_FragCoord.xy/R; float f=1.-exp(-dist*k); vec3 c=mix(lit*vec3(.55,.93,1.),water(uv)*1.03,f); c=grade(c); return c+(h(gl_FragCoord.xy+fract(T)*91.)-.5)*.012; }`;

  /* the whale */
  const WHALE_V = COMMON + `
  layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec2 info;
  uniform vec3 at; uniform mat3 frame; uniform vec2 bend; uniform float size, phase, drive; uniform int kind; out vec3 vPos, vN, vL; out vec2 vI;
  void main(){ vec3 p=pos,n=nor; float s=.42-p.z, w=phase; vec3 p0=p;
    if(kind==3){ float x=abs(p.x), sg=sign(p.x), lag=w-x*3.4; p.y+=pow(x,1.55)*.50*sin(lag)+x*x*.16; float dy=(.775*pow(x,.55)*sin(lag)-pow(x,1.55)*1.7*cos(lag)+.32*x)*sg; n.x-=dy*n.y; p.x*=1.-.10*x*(1.+sin(lag)); if(p.z<-.24) p.y+=(p.z+.24)*(p.z+.24)*.35*sin(w*.7-1.); }
    else if(kind==2||kind==5){ float q=max(s-.10,0.), am=.006+.085*q*q, ph=w-s*4.6; p.x+=am*sin(ph)-.012*sin(w); n.z+=(.17*q*sin(ph)-am*4.6*cos(ph))*n.x; }
    else { float s=.42-p.z, w=phase; float q=max(s-.22,0.)/.8, amp=.010+.082*q*q; float ph=w-s*3.1; p.y+=amp*sin(ph)-.012*sin(w-.9); float slope=(.205*q*sin(ph)-amp*3.1*cos(ph)); n.z+=slope*n.y; p.z+=slope*pos.y*.6;
    p.y+=info.x*info.x*.085*sin(w*.5+.6)+info.x*.012*sin(w-1.); p.z-=info.x*info.x*.03*cos(w*.5); }
    p=mix(p0,p,drive); // stroke, then glide
    p.xy+=bend*p0.z*p0.z; n.z-=2.*p0.z*dot(bend,n.xy); // the spine follows the curve it is swimming
    vL=pos; vI=info; p=frame*(p*size); n=frame*n; vPos=p+at; vN=n; gl_Position=proj(vPos); }`;
  const WHALE_F = COMMON + FINISH + `
  in vec3 vPos, vN, vL; in vec2 vI; out vec4 O; uniform float size; uniform int kind;
  void main(){ vec3 vP=over(vPos), n=over(normalize(vN)), v=normalize(-vP); float fv=dot(n,v); if(kind==3&&fv<-.2) n=-n; else if(fv<.04) n=normalize(n+v*(.04-fv)); // no sparkle along the outline
    float s=.42-vL.z; vec2 k=vL.zy; float mott=fbm(vL.zx*24.+vL.y*9.), fine=fbm(vec2(vL.z*85.,vL.y*85.+vL.x*60.));
    float under=smoothstep(.012,-.062,vL.y+.030*(mott-.5)); float body=1.-step(.5,vI.y);
    vec3 dark=vec3(.078,.098,.115)*(.72+.65*mott), pale=vec3(.50,.54,.55)*(.62+.55*mott); float white=under*smoothstep(.74,.40,s+.10*(mott-.5))*.86;
    float ang=atan(vL.x,-vL.y); float pl=smoothstep(.56,.44,s)*smoothstep(.02,.09,s)*under*body; float gr=.5+.5*sin(ang*46.); white*=1.-.62*pl*smoothstep(.42,.12,gr); n=normalize(n+vec3(cos(ang),sin(ang),0.)*pl*cos(ang*46.)*.22);
    vec3 alb=mix(dark,pale,white*body); // fins: dark above, pale below, scarred edges
    if(body<.5) alb=mix(vec3(.060,.076,.092)*(.7+.7*mott),vec3(.46,.50,.51)*(.55+.6*mott),smoothstep(.15,-.45,n.y)*.80);
    float jaw=exp(-pow((vL.y+.012-.10*s+.62*s*s)*210.,2.))*smoothstep(.215,.17,s)*body; alb*=1.-.55*jaw; float eye=exp(-dot(vec2((s-.205)*210.,(vL.y+.020)*210.),vec2((s-.205)*210.,(vL.y+.020)*210.)))*body; alb*=1.-.85*eye;
    float knob=smoothstep(.68,.80,n2(vL.zx*vec2(95.,95.)))*smoothstep(.17,.04,s)*step(.0,vL.y)*body; alb+=.05*knob; float scar=smoothstep(.80,.93,n2(vec2(vL.z*30.+vL.y*70.,vL.y*22.-vL.z*55.)))*.07; alb+=scar; alb*=.82+.36*fine;
    if(kind==1){ float y=vL.y+.010*(mott-.5); float cape=smoothstep(.012,.050,y-.012*sin((s-.1)*7.)); alb=mix(vec3(.205,.240,.265),vec3(.070,.086,.102),cape); alb=mix(alb,vec3(.52,.55,.555),smoothstep(-.018,-.052,y+.018*smoothstep(.62,.80,s)-.016*smoothstep(.16,.08,s))*smoothstep(.92,.78,s)); if(vI.y>.5) alb=vec3(.066,.080,.095); float b=1.-step(.5,vI.y); alb*=.93+.10*mott+.05*fine;
      float lip=vL.y+.019-.35*max(s-.045,0.)*step(s,.12); alb*=1.-.62*exp(-pow(lip*520.,2.))*smoothstep(.096,.080,s)*b; vec2 e=vec2((s-.118)*330.,(vL.y+.001)*330.); alb*=1.-.92*exp(-dot(e,e)*.8)*b; vec2 e2=vec2((s-.100)*46.,(vL.y+.002)*190.); alb*=1.-.40*exp(-dot(e2,e2))*b; }
    if(kind==4){ float b=1.-step(.5,vI.y); alb=vec3(.020,.024,.030)*(.8+.4*mott); float y=vL.y, w=0.; w=max(w,smoothstep(.006,-.006,y+.022+.70*max(s-.115,0.)*step(s,.30)-.0*s)*smoothstep(.30,.20,s)); w=max(w,smoothstep(.005,-.005,y+.070-.030*smoothstep(.30,.52,s))*smoothstep(.70,.62,s));
      float c1=cos(.42),s1=sin(.42); vec2 f=vec2((s-.605)*c1-(y+.012)*s1,(s-.605)*s1+(y+.012)*c1); w=max(w,smoothstep(1.10,.92,length(f/vec2(.105,.026)))); vec2 e=vec2(s-.158,y-.034); e=vec2(e.x*.985-e.y*.17,e.x*.17+e.y*.985); w=max(w,smoothstep(1.10,.90,length(e/vec2(.036,.0125))));
      alb=mix(alb,vec3(.66,.69,.68)*(.92+.12*mott),w*b); float sad=smoothstep(.052,.066,y+.018*(mott-.5))*smoothstep(.475,.505,s)*smoothstep(.62,.55,s)*b; alb=mix(alb,vec3(.17,.19,.20),sad*.85); if(b<.5){ alb=vec3(.022,.026,.032); alb=mix(alb,vec3(.58,.61,.60),smoothstep(-.25,-.6,n.y)*step(.90,s)*step(s,1.1)); } }
    if(kind==2||kind==5){ float b=1.-step(.5,vI.y), y=vL.y+.010*(mott-.5); vec3 top0=kind==2?vec3(.150,.146,.128):vec3(.118,.130,.140); alb=mix(top0,top0*.62,smoothstep(.02,.06,y)); alb=mix(alb,vec3(.60,.61,.59),smoothstep(-.004,-.030,y+.006*sin(s*22.))); if(b<.5) alb=mix(top0*.72,vec3(.50,.51,.50),smoothstep(-.12,-.55,n.y)); alb*=.90+.14*mott+.08*fine;
      float g=abs(fract((s-.205)/.0125)-.5), gy=vL.y+.004+.25*(s-.23); alb*=1.-.62*smoothstep(.17,.05,g)*step(.205,s)*step(s,.2675)*smoothstep(.026,.018,abs(gy))*b; vec2 e=kind==2?vec2((abs(vL.x)-.131)*230.,(s-.032)*230.):vec2((s-.062)*330.,(vL.y-.004)*330.); alb*=1.-.93*exp(-dot(e,e)); if(kind==5) alb*=1.-.55*exp(-pow((vL.y+.018-.10*(s-.05))*420.,2.))*smoothstep(.10,.085,s)*smoothstep(.045,.06,s)*b; }
    if(kind==3){ float x=abs(vL.x), bel=smoothstep(.002,-.004,vL.y-vI.x); float bl=smoothstep(.60,.72,n2(vL.xz*26.+7.))*smoothstep(.20,.04,x)*step(vL.z,.02); vec3 belly=vec3(.60,.64,.65)*(.82+.25*mott); belly=mix(belly,vec3(.10,.12,.14),max(bl,smoothstep(.30,.47,x+.05*(mott-.5))*.75)); float gz=(vL.z-.02)/.026, gl=smoothstep(.30,.06,abs(fract(gz)-.5))*step(-.045,vL.z)*step(vL.z,.085)*smoothstep(.02,0.,abs(x-.062-.12*(.085-vL.z))-.022); belly*=1.-.75*gl; vec3 back=vec3(.030,.038,.048)*(.8+.4*mott); back=mix(back,vec3(.34,.38,.40),smoothstep(.022,.0,abs(vL.z-.145+x*.75)-.012)*smoothstep(.05,.08,x)*smoothstep(.22,.15,x)*.7); alb=mix(back,belly,bel*(1.-step(.5,vI.y))); }
    float top=max(n.y,0.), sky=.5+.5*n.y; float ca=pow(1.-web(vP.xz*.62+vec2(flow*.05),flow*.8),3.6); vec3 sun=vec3(.62,.95,.98)*(1.05*top+.10)*(.42+1.75*ca*smoothstep(-.05,.5,n.y));
    vec3 amb=mix(vec3(.022,.080,.135),vec3(.16,.42,.52),sky*sky); vec3 lit=alb*(sun*1.55+amb*1.25); lit+=vec3(.20,.42,.46)*pow(1.-max(dot(n,v),0.),3.5)*(kind==0?.16+.55*top:.03+.42*top); lit+=vec3(.35,.55,.58)*pow(max(dot(reflect(-v,n),vec3(.1,.99,.1)),0.),14.)*(kind==0?.10:kind==3?.12:.26);
    if(kind==4) lit=mix(lit,vec3(dot(lit,vec3(.3,.5,.2))),.45)*1.12+alb*W[3]*.75; if(kind==3) lit+=alb*vec3(.10,.24,.28)*max(-n.y,0.); if(kind==1||kind==2||kind==5){ float up=.5-.5*n.y; lit+=alb*vec3(.20,.46,.54)*(.30+.85*up)*(kind==1?1.25:.8); } if(kind==0){ float up=.5-.5*n.y; lit+=alb*(vec3(.62,.95,.98)*1.15*max(-n.y,0.)+vec3(.16,.42,.52)*(.35+.9*up*up)); lit+=vec3(.20,.42,.46)*pow(1.-max(dot(n,v),0.),2.6)*.30; } if(scene==3||scene==4){ float e=1.-max(dot(n,v),0.); vec3 glow=mix(W[2],W[3],.45); lit=alb*(glow*(scene==3?.62:.95)+vec3(.02,.03,.05))*(.40+.85*(1.-e))*(1.+.35*n.x); lit+=W[3]*vec3(.8,.95,1.)*pow(e,3.5)*.16; lit/=vec3(.72,.95,1.); } O=vec4(finish(lit,length(vP),scene==3||scene==4?.026:kind==0?.043:kind==2?.038:kind==4?.040:.045),1.); }`;

  /* the shoal */
  const FISH_V = COMMON + `
  layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec4 seed;
  uniform float swim, burst; uniform vec3 at; uniform vec4 hunt[3]; out vec3 vP, vN, vL; out float vS;
  vec3 path(vec4 s,float t){
    if(scene==1){ float lay=pow(s.y,.55); float y=(s.z*2.-1.); float yy=y*(2.55+.25*sin(t*.21)); float a=s.x*6.2832+t*(.46-.15*lay)+.55*sin(yy*.55+t*.16); float ring=sqrt(max(1.-y*y*.93,.02));
      float r=(1.0+2.45*lay)*ring*(1.+.17*sin(a*2.+t*.27+yy*.8)+.11*sin(a*3.-t*.36))*(1.+burst*.55*(.4+s.w)); vec3 p=vec3(cos(a)*r*1.16,yy+.40*sin(a+t*.31)+.22*sin(a*2.+yy+t*.2),sin(a)*r); p.xy+=vec2(.55*sin(yy*.7+t*.23),0.); p+=.13*vec3(sin(t*1.1+s.w*40.),sin(t*.9+s.w*70.),cos(t*1.0+s.w*50.)); return p; }
    float a=t*.045+s.w*.05; vec3 o=vec3((s.x+h1(s.w*91.)-1.)*6.5,(s.y+h1(s.w*37.)-1.)*1.25,(s.z-.5)*5.); o.y+=.5*sin(o.x*.45+t*.35)+.18*sin(t*.8+s.w*30.); o.x+=.25*sin(t*.5+s.w*20.); return o+vec3(-9.+mod(t*.42+8.,44.)-10.,1.6+.5*sin(t*.1),0.); }
  vec3 flee(vec3 c){ if(scene==1) for(int i=0;i<3;i++){ vec3 e=c+at-hunt[i].xyz; float q=dot(e,e); c+=normalize(e+1e-4)*1.75*exp(-q/2.6)*hunt[i].w; } return c; }
  void main(){ vec3 c=flee(path(seed,swim)), d=flee(path(seed,swim+.06))-c; vec3 f=normalize(d+1e-5), sd=normalize(cross(vec3(0.,1.,0.),f)), up=cross(f,sd); float roll=.30*sin(swim*1.3+seed.w*30.)+.65*sin(dot(c,vec3(.8,1.1,.6))-swim*1.6); vec3 s2=sd*cos(roll)+up*sin(roll), u2=up*cos(roll)-sd*sin(roll);
    float z=scene==1?(.135+.075*seed.w):.115; vec3 p=pos; float k=clamp(.45-p.z,0.,1.6); p.x+=sin(swim*13.+seed.w*60.-k*3.4)*k*k*.115; vec3 w=(s2*p.x+u2*p.y+f*p.z)*z; vN=s2*nor.x+u2*nor.y+f*nor.z; vL=vec3(nor.y,pos.y,pos.z); vS=seed.w; vP=c+w+at; gl_Position=proj(vP); }`;
  const FISH_F = COMMON + FINISH + `
  in vec3 vP, vN, vL; in float vS; out vec4 O;
  void main(){ vec3 n=normalize(vN), v=normalize(-vP); if(!gl_FrontFacing) n=-n; float back=smoothstep(-.05,.55,vL.x+vL.y*1.6); vec3 alb=mix(vec3(.62,.72,.76),vec3(.035,.085,.120),back); alb*=.85+.3*vS;
    float sky=.5+.5*n.y; vec3 lit=alb*(mix(vec3(.030,.105,.165),vec3(.42,.80,.88),sky*sky)); vec3 r=reflect(-v,n); float fl=pow(max(dot(r,normalize(vec3(-.15,.95,.30))),0.),9.)*(1.-back*.8); lit+=vec3(.85,1.,1.)*fl*2.1; lit+=vec3(.16,.30,.34)*pow(1.-abs(dot(n,v)),2.)*.35; O=vec4(finish(lit,length(vP),scene==1?.052:.060),1.); }`;

  /* jellyfish */
  const JELLY = `
  uniform vec3 at; uniform float size, ph, tilt;
  float beatc(){ float s=fract(ph/6.2832); return smoothstep(0.,.30,s)*smoothstep(1.,.34,s); }
  vec3 bell(float u,float a,float c){ float open=1.-.27*c*u*u, th=u*1.72; float r=sin(min(th,1.5708))*(1.+.05*sin(a*8.)*u*u*u)*open; float y=cos(th)*(.62+.16*c)+.04*c; if(u>.90) r-=(u-.90)*(.55+.6*c); return vec3(cos(a)*r,y,sin(a)*r); }
  vec3 place(vec3 p){ p*=size; p.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*p.xy; return p+at; }`;
  const BELL_V = COMMON + JELLY + `
  layout(location=0) in vec2 g; out vec3 vP, vN; out vec2 vG; void main(){ float c=beatc(), a=g.y*6.28318; vec3 p=bell(g.x,a,c), q=bell(g.x+.012,a,c)-p, s=bell(g.x,a+.02,c)-p; vec3 n=normalize(cross(s,q)+vec3(0.,1e-4,0.)); vG=g; vP=place(p); vN=n; vN.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*n.xy; gl_Position=proj(vP); }`;
  const BELL_F = COMMON + `
  in vec3 vP, vN; in vec2 vG; out vec4 O; uniform vec3 tint; uniform float glow;
  void main(){ vec3 n=normalize(vN), v=normalize(-vP); float a=vG.y*6.28318,u=vG.x; float rim=pow(1.-abs(dot(n,v)),2.1); float can=pow(.5+.5*cos(a*24.+1.6*n2(vec2(a*3.,u*6.))),9.)*smoothstep(.30,.95,u)*.085; float edge=smoothstep(.86,.97,u)*.30;
    vec2 l=vec2(cos(a),sin(a))*u; vec2 al=abs(l); float lobe=length(al-vec2(.135)); float gon=(smoothstep(.055,.0,abs(lobe-.085))*.55+smoothstep(.16,.0,lobe)*.16)*smoothstep(.40,.26,u); float skin=.045+.05*fbm(vec2(a*4.,u*9.));
    vec3 c=tint*(skin+rim*.50+can+edge)+mix(tint,vec3(1.,.62,.52),.55)*gon*.55; c+=vec3(.55,.85,1.)*pow(max(n.y,0.),5.)*.05; float f=exp(-length(vP)*.050); c*=f*glow*(1.+.45*beat); O=vec4((1.-exp(-c*1.25))*(1.-fade),1.); }`;
  const TENT_V = COMMON + JELLY + `
  layout(location=0) in vec3 g; out vec2 vG; out float vD, vK; void main(){ float c=beatc(), k=g.x, t=g.y; bool arm=k>=100.; float id=arm?k-100.:k; float a=arm?id*1.5708+.785:id/28.*6.28318+h1(id)*.12; vec3 root=arm?vec3(cos(a)*.13,.10,sin(a)*.13):bell(.95,a,c); float len=arm?1.75:(1.5+1.9*h1(id+4.)); float lag=ph-t*2.6;
    vec3 p=root; p.y-=t*len*(1.-.10*sin(lag)); float w=t*t*.30+t*.06; p.x+=w*sin(flow*.55+t*3.1+id*1.3)+w*.5*sin(flow*.27+id); p.z+=w*cos(flow*.47+t*2.7+id*2.1); p.xz*=1.-.22*t*(arm?.2:1.); if(arm) p.xz+=.035*vec2(sin(t*26.+flow*1.1+id),cos(t*23.+id*2.))*(1.-t*.5);
    vec3 q=place(p); q.x+=g.z*(arm?.075*(1.-t*.85)*(1.+.5*sin(t*31.+id*2.+flow)):.0100*(1.-t*.6))*size; vG=vec2(t,g.z); vD=length(q); vK=arm?1.:0.; gl_Position=proj(q); }`;
  const TENT_F = COMMON + `
  in vec2 vG; in float vD, vK; out vec4 O; uniform vec3 tint; uniform float glow; void main(){ float e=1.-abs(vG.y); float s=mix(e*.60,pow(e,.6)*.34+smoothstep(.55,1.,abs(vG.y))*.22,vK); s*=pow(1.-vG.x,vK>.5?1.:1.5)*smoothstep(0.,.05,vG.x); s*=.75+.35*sin(vG.x*70.); vec3 c=mix(tint,vec3(1.,.72,.66),vK*.45)*s*exp(-vD*.050)*glow*(1.+.45*beat); O=vec4((1.-exp(-c))*(1.-fade),1.); }`;

  /* giant kelp: stipes and blades in one strand, repeated across the forest */
  const KELP_V = COMMON + `
  layout(location=0) in vec4 g; layout(location=1) in vec4 seed; out vec3 vP, vN; out vec3 vG;
  vec3 stem(float t){ float a=seed.w*6.28; vec3 p=vec3((seed.x-.5)*30.-1.5,-9.5+t*(15.5+2.5*seed.w),-(6.5+seed.z*19.)); float k=t*t; p.x+=k*(3.0+1.5*sin(flow*.33+seed.w*4.+p.z*.12)+2.2*seed.w)-1.8*t+.75*t*sin(t*5.5+flow*.5+a); p.z+=k*.8*sin(flow*.27+a)+.25*t*cos(t*6.+flow*.48+a); return p; }
  void main(){ float t=g.x; vec3 c=stem(t), up=normalize(stem(t+.01)-c); vec3 p,n;
    if(g.y<0.){ p=c; p.x+=g.w*.026*(1.2-.5*t); n=vec3(0.,.1,1.); vG=vec3(-1.,g.w,t); }
    else { float id=g.y, a=id*2.399+seed.w*20., L=(.80+.85*h1(id+seed.w*50.))*smoothstep(0.,.10,t)*(1.-.35*smoothstep(.85,1.,t)), l=g.z; vec2 hv=vec2(cos(a),sin(a))*.95+vec2(.62+.34*sin(flow*.33+seed.w*4.),0.); hv+=vec2(cos(a),sin(a)+.2)*.9*smoothstep(.75,.0,length(hv)); hv*=max(1.,.62/max(length(hv),.05)); vec3 out1=normalize(vec3(hv.x,.80-1.25*l+.40*h1(id*2.3),hv.y)); vec3 sd=normalize(normalize(vec3(-hv.y,0.,hv.x))+vec3(0.,.55*sin(a*3.),0.));
      float wd=(.080+.034*h1(id*1.7+seed.w*9.))*L*pow(sin(3.1416*pow(clamp(l*.93+.05,0.,1.),.60)),.9); float rf=.050*sin(l*21.+id*3.+flow*1.3)*g.w*sin(3.14*l); p=c+out1*L*l+sd*g.w*wd+vec3(0.,.10*sin(l*5.-flow*1.6+id)*l,0.)+cross(out1,sd)*rf; n=normalize(cross(out1,sd)+sd*(.9*cos(l*19.+id*3.+flow*1.3)*.5)); vG=vec3(l,g.w,t); }
    vP=p; vN=n; gl_Position=proj(p); }`;
  const KELP_F = COMMON + FINISH + `
  in vec3 vP, vN, vG; out vec4 O; void main(){ vec3 n=normalize(vN), v=normalize(-vP); if(dot(n,v)<0.) n=-n; float l=vG.x; float vein=l<0.?0.:.5+.22*sin(vG.y*7.+l*15.+5.*n2(vec2(l*7.,vG.y*3.)+vP.xy))+.5*(n2(vP.xy*vec2(9.,14.))-.5); float bulb=l<0.?0.:smoothstep(.10,.05,l);
    vec3 alb=mix(vec3(.085,.066,.022),vec3(.150,.112,.034),vein*.5+.4*n2(vP.xy*5.)); alb=mix(alb,vec3(.33,.27,.09),bulb*.7); if(l<0.) alb=vec3(.13,.11,.035); float h0=smoothstep(-9.,6.,vP.y); float ca=pow(1.-web(vP.xz*.8+flow*.05,flow*.8),3.);
    vec3 sun=vec3(.95,1.,.72)*(.30+1.5*h0*h0)*(.6+1.1*ca); vec3 lit=alb*(sun*(.30+.55*abs(n.y))+vec3(.05,.14,.16)); float back=pow(max(dot(-v,normalize(vec3(.12,.80,-.62))),0.),2.); float mid=l<0.?0.:exp(-vG.y*vG.y*90.); float thru=pow(max(dot(-v,normalize(vec3(.12,.80,-.62))),0.),1.3)*(.25+.75*abs(dot(n,normalize(vec3(.10,.86,-.42))))); lit+=mix(vec3(.50,.52,.10),vec3(.92,.62,.13),h0)*thru*h0*h0*(.35+.65*vein)*(.7+.75*ca)*(l<0.?.25:1.)*(1.-.45*mid)*1.55; lit+=vec3(.62,.50,.16)*bulb*h0*.30; O=vec4(finish(lit*1.12,length(vP),.088),1.); }`;

  /* bubbles, for the plunge into dive mode */
  const BUB_V = COMMON + `
  layout(location=0) in vec4 seed; uniform float plunge; out float vA; void main(){ float t=plunge*(2.2+1.6*seed.w)-seed.z*.9; float z=-(1.3+5.5*seed.w*seed.w); vec3 p=vec3((seed.x-.5)*-z*1.55,-.62*-z+t*(1.5+1.2*seed.y)*(.55-z*.25),z); p.x+=.10*sin(t*7.+seed.w*40.)*(.3+seed.y); vec4 q=proj(p); q.x-=SHIFT*q.w; gl_Position=q; float s=(.012+.050*pow(seed.y,3.))*F*R.y*.5/-z*(1.+t*.15); gl_PointSize=clamp(s*2.,2.,R.y*.09); vA=smoothstep(0.,.12,t)*smoothstep(1.,.72,plunge); }`;
  const BUB_F = COMMON + `
  in float vA; out vec4 O; void main(){ vec2 d=(gl_PointCoord-.5)*2.; d.y=-d.y; float r=length(d); if(r>1.) discard; float rim=smoothstep(.62,.95,r)*smoothstep(1.,.95,r); float up=smoothstep(-.4,1.,d.y); float sp=smoothstep(.22,.0,length(d-vec2(-.34,.46))); vec3 c=vec3(.50,.80,.88)*(rim*(.20+.95*up)+.05)+vec3(1.)*sp*.9; O=vec4(c*vA*.85,1.); }`;

  /* drifting particles, some close to the lens and out of focus */
  const SNOW_V = COMMON + `
  layout(location=0) in vec4 seed; out float vA; void main(){ float z=-(1.4+pow(seed.z,1.6)*16.); vec3 p=vec3((seed.x-.5)*-z*1.5,(seed.y-.5)*-z*1.15,z); float sp=scene==2?.16:.07; p.y=mod(p.y-flow*sp*(.5+seed.w)+-z*.6,-z*1.2)+z*.6; p.x+=.12*sin(flow*.21+seed.w*30.)+flow*.012*0.; vec4 q=proj(p); q.x-=SHIFT*q.w; gl_Position=q; float blur=max(0.,4.5+z)*.95; float s=(.008+.022*pow(seed.w,3.))*F*R.y*.5/-z; gl_PointSize=clamp(s+blur*R.y/900.*5.,1.1,R.y*.024); vA=min(1.,pow(s/max(gl_PointSize,1.),1.7)*1.3+.012)*(.12+.88*pow(h1(seed.w*77.),2.)); }`;
  const SNOW_F = COMMON + `
  in float vA; out vec4 O; void main(){ vec2 d=gl_PointCoord-.5; float r=length(d)*2.; float s=smoothstep(1.,.25,r); vec3 c=scene==2?vec3(.42,.72,.86):vec3(.55,.86,.90); O=vec4(c*s*vA*(scene==2?.42:.50)*(1.-fade)*lum,1.); }`;

  /* water colours, dark to light: deep, middle, upper, surface, sunlight */
  const SEAS = [
    [[.003, .020, .080], [.007, .070, .215], [.026, .200, .440], [.120, .440, .670], [.34, .48, .54]], // humpbacks: deep open-ocean blue
    [[.003, .026, .088], [.010, .094, .232], [.040, .255, .470], [.155, .500, .700], [.36, .50, .54]], // bait ball: clear offshore blue
    [[.0015, .006, .021], [.006, .034, .082], [.010, .048, .090], [0, 0, 0], [.3, .5, .5]], // jellyfish: midnight
    [[.003, .046, .140], [.008, .150, .345], [.028, .350, .600], [.170, .630, .810], [.40, .57, .60]], // mantas: bright tropical blue
    [[.0012, .009, .042], [.004, .036, .130], [.016, .118, .300], [.075, .310, .540], [.26, .39, .48]], // hammerheads: cobalt
    [[.002, .018, .064], [.009, .070, .200], [.030, .178, .385], [.120, .385, .600], [.40, .44, .46]], // kelp: cool coastal blue, warm sun
    [[.004, .044, .130], [.012, .148, .315], [.045, .350, .550], [.225, .635, .780], [.42, .55, .57]], // dolphins: sunlit blue
    [[.0007, .004, .013], [.0026, .016, .042], [.009, .054, .108], [.044, .160, .250], [.19, .27, .34]], // orcas: cold, near-black
  ];
  const seaFor = (sc) => SEAS[sc].flat();

  const LOOKS = ["Humpbacks", "Bait ball", "The deep", "Manta rays", "Hammerheads", "Kelp forest", "Dolphins", "Orcas"];

  /* ---------- geometry ---------- */
  function lerpTable(xs, ys, x) { // smooth curve through a table
    let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++;
    const p = (k) => ys[Math.max(0, Math.min(ys.length - 1, k))], q = (k) => xs[Math.max(0, Math.min(xs.length - 1, k))];
    const t = Math.min(1, Math.max(0, (x - xs[i]) / (xs[i + 1] - xs[i]))), d = xs[i + 1] - xs[i];
    const m0 = ((p(i + 1) - p(i - 1)) / (q(i + 1) - q(i - 1) || 1)) * d, m1 = ((p(i + 2) - p(i)) / (q(i + 2) - q(i) || 1)) * d;
    return (2 * t ** 3 - 3 * t * t + 1) * p(i) + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * p(i + 1) + (t ** 3 - t * t) * m1;
  }
  function mesh() { return { v: [], n: [], i: [] }; }
  function loft(m, rows, cols, f) { // rows of closed rings, smooth normals across the seam
    const base = m.v.length / 5;
    for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) m.v.push(...f(r / rows, c / cols));
    const N = new Float32Array((rows + 1) * cols * 3), P = (k) => m.v.slice((base + k) * 5, (base + k) * 5 + 3);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = r * cols + c, b = r * cols + ((c + 1) % cols), d = a + cols, e = b + cols;
      for (const t of [[a, d, b], [b, d, e]]) {
        m.i.push(...t.map((k) => k + base));
        const [A0, B0, C0] = t.map(P), u = B0.map((x, i) => x - A0[i]), w = C0.map((x, i) => x - A0[i]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        for (const k of t) for (let j = 0; j < 3; j++) N[k * 3 + j] += n[j];
      }
    }
    let out = 0; for (let r = 0; r <= rows; r++) { const C = [0, 0, 0]; for (let c = 0; c < cols; c++) { const p = P(r * cols + c); for (let j = 0; j < 3; j++) C[j] += p[j] / cols; } for (let c = 0; c < cols; c++) { const k = r * cols + c, p = P(k); for (let j = 0; j < 3; j++) out += N[k * 3 + j] * (p[j] - C[j]); } }
    if (out < 0) for (let k = 0; k < N.length; k++) N[k] = -N[k];
    for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; m.n.push(N[k] / l, N[k + 1] / l, N[k + 2] / l); }
  }
  function whaleMesh() {
    const X = [0, .02, .06, .12, .18, .25, .32, .40, .48, .56, .64, .72, .80, .88, .95, 1.02];
    const top = [.002, .012, .023, .034, .045, .057, .066, .071, .071, .067, .060, .050, .039, .030, .023, .012];
    const bot = [.006, .026, .052, .078, .096, .107, .110, .105, .094, .079, .063, .049, .038, .030, .023, .010];
    const wid = [.004, .024, .046, .064, .077, .086, .089, .086, .078, .066, .052, .037, .024, .015, .010, .006];
    const m = mesh();
    loft(m, 96, 44, (r, c) => {
      const s = r ** 1.12 * 1.02, a = c * Math.PI * 2, x = Math.sin(a), y = Math.cos(a), W = lerpTable(X, wid, s);
      let py = y > 0 ? y * lerpTable(X, top, s) : y * lerpTable(X, bot, s);
      const d = (s - .665) / .052, fin = d > -1 && d < 1 ? (d < .35 ? ((d + 1) / 1.35) ** 1.6 : ((1 - d) / .65) ** .55) : 0; // the small hooked dorsal fin on its hump
      if (y > 0) py += .030 * fin * Math.max(0, y) ** 26 + .006 * Math.exp(-(((s - .64) / .06) ** 2)) * y;
      return [Math.sign(x) * Math.abs(x) ** .92 * W, py, .42 - s, 0, 0];
    });
    for (const side of [1, -1]) {
      loft(m, 40, 18, (u, c) => { // long knobbly flippers, a third of the body
        const a = c * Math.PI * 2 * side, taper = Math.sqrt(Math.max(0, 1 - u ** 5)), ch = (.036 + .012 * Math.sin(u * 3.1)) * (1 - .50 * u) * taper + .0008, lead = Math.cos(a) > 0 ? .0042 * Math.sin(u * 34) * taper * (u > .12 ? 1 : 0) : 0;
        const cx = side * (.055 + .255 * u - .02 * u * u), cy = -.052 - .070 * u - .050 * u * u, cs = .275 + .070 * u + .085 * u * u;
        return [cx, cy + Math.sin(a) * .0105 * (1 - .72 * u) * taper, .42 - (cs - Math.cos(a) * ch - lead), u, 1];
      });
      loft(m, 34, 16, (u, c) => { // flukes with a notch and swept tips
        const a = c * Math.PI * 2 * side, t = u, tip = Math.sqrt(Math.max(0, 1 - t ** 4)), le = .955 + .030 * t + .072 * t * t, te = 1.030 + .034 * Math.sin(t * 2.4) + .036 * t * t * t + .004 * Math.sin(t * 26) * tip, mid = (le + te) / 2, ch = ((te - le) / 2) * (t < .97 ? 1 : (1 - t) / .03 * .9 + .1);
        return [side * .165 * t, .001 + .010 * t * t + Math.sin(a) * (.0095 * (1 - .82 * t)) * tip, .42 - (mid - Math.cos(a) * ch), 0, 1];
      });
    }
    return m;
  }
  function fishMesh() {
    const m = mesh(), X = [0, .10, .25, .45, .65, .82, .92, 1], H = [.01, .085, .150, .170, .128, .062, .036, .030], W = [.008, .055, .085, .088, .060, .026, .013, .008];
    loft(m, 10, 8, (r, c) => { const a = c * Math.PI * 2; return [Math.sin(a) * lerpTable(X, W, r), Math.cos(a) * lerpTable(X, H, r), .5 - r, 0, 0]; });
    const tri = (pts) => { const b = m.v.length / 5; pts.forEach((p) => { m.v.push(...p, 0, 0); m.n.push(1, .2, 0); }); m.i.push(b, b + 1, b + 2); };
    tri([[0, .02, -.46], [0, .20, -.80], [0, .0, -.60]]); tri([[0, -.02, -.46], [0, -.20, -.80], [0, .0, -.60]]); tri([[0, .15, .12], [0, .235, -.04], [0, .14, -.12]]);
    return m;
  }
  function fin(m, f) { // any thin fin: root position, direction, length, sweep, chord
    const n = Math.hypot(...f.dir), dx = f.dir[0] / n, dy = f.dir[1] / n;
    loft(m, f.rows || 14, 12, (u, c) => {
      const a = c * Math.PI * 2, tip = Math.sqrt(Math.max(0, 1 - u ** 5)), ch = f.chord * (1 - (1 - f.tip) * u ** (f.pow || 1)) * tip + .0004, th = f.thick * (1 - .8 * u) * tip, bend = (f.bend || 0) * u * u;
      const s = f.at[2] + f.sweep * u ** (f.curve || 1.25) - Math.cos(a) * ch;
      return [f.at[0] + dx * f.span * u - dy * (Math.sin(a) * th + bend), f.at[1] + dy * f.span * u + dx * (Math.sin(a) * th + bend), .42 - s, f.flap ? u : 0, 1];
    });
  }
  function bodyLoft(m, X, top, bot, wid, rows, cols, mid, dense = 1) {
    loft(m, rows, cols, (r, c) => { const s = r ** dense * X[X.length - 1], a = c * Math.PI * 2, x = Math.sin(a), y = Math.cos(a); return [x * lerpTable(X, wid, s), y * lerpTable(X, y > 0 ? top : bot, s) + (mid ? lerpTable(X, mid, s) : 0), .42 - s, 0, 0]; });
  }
  function blade(m, f) { // a fin drawn from its real outline: front edge and back edge at each step outwards
    const n = Math.hypot(...f.dir), dx = f.dir[0] / n, dy = f.dir[1] / n, U = f.U || [0, .25, .5, .75, .92, 1];
    loft(m, f.rows || 22, 16, (u, c) => {
      const a = c * Math.PI * 2, le = lerpTable(U, f.le, u), te = Math.max(le + .0006, lerpTable(U, f.te, u)), ch = (te - le) / 2, q = Math.cos(a), th = Math.min(ch, f.thick) * (1 - .72 * u) * Math.sqrt(Math.max(0, 1 - u ** 9)) * (q > 0 ? 1 : 1 + .55 * q), b = (f.bend || 0) * u * u;
      return [f.at[0] + dx * f.span * u - dy * (Math.sin(a) * th + b), f.at[1] + dy * f.span * u + dx * (Math.sin(a) * th + b), .42 - (f.at[2] + (le + te) / 2 - q * ch), f.flap ? u : 0, 1];
    });
  }
  function dolphinMesh() { // bottlenose: short thick beak, rounded melon, deep chest, narrow tail stock
    const m = mesh();
    bodyLoft(m, [0, .006, .022, .046, .060, .078, .105, .145, .205, .285, .375, .470, .570, .670, .770, .860, .940, 1],
      [.002, .0085, .0120, .0145, .0230, .0420, .0590, .0680, .0760, .0840, .0880, .0850, .0750, .0610, .0460, .0340, .0230, .0080],
      [.002, .0085, .0120, .0150, .0170, .0205, .0290, .0430, .0610, .0780, .0850, .0820, .0700, .0530, .0380, .0280, .0190, .0080],
      [.002, .0110, .0165, .0200, .0260, .0390, .0520, .0615, .0710, .0790, .0820, .0780, .0650, .0470, .0290, .0160, .0090, .0040], 110, 40,
      [-.020, -.020, -.019, -.0175, -.0155, -.0125, -.0090, -.0050, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 1.35);
    blade(m, { at: [0, .078, .425], dir: [0, 1], span: .094, thick: .0085, le: [-.012, .028, .057, .083, .101, .112], te: [.112, .088, .089, .099, .110, .114] });
    for (const q of [1, -1]) {
      blade(m, { at: [q * .058, -.044, .222], dir: [q * .80, -.60], span: .142, thick: .0085, flap: 1, le: [0, .018, .042, .070, .093, .108], te: [.056, .068, .083, .098, .109, .112], bend: q * -.012 });
      blade(m, { at: [0, .001, .945], dir: [q, .015], span: .138, thick: .0080, le: [0, .022, .045, .069, .088, .102], te: [.052, .074, .080, .089, .100, .104] });
    }
    return m;
  }
  function orcaMesh(male) {
    const m = mesh();
    bodyLoft(m, [0, .015, .04, .08, .13, .20, .28, .37, .46, .56, .66, .76, .86, .94, 1], [.004, .021, .035, .050, .064, .079, .090, .095, .093, .083, .067, .049, .034, .025, .011], [.004, .019, .034, .049, .063, .078, .089, .092, .087, .074, .057, .042, .030, .023, .011], [.004, .020, .035, .049, .061, .073, .081, .083, .078, .066, .049, .032, .018, .011, .005], 80, 40);
    fin(m, male ? { at: [0, .078, .405], dir: [0, 1], span: .205, sweep: .058, chord: .056, tip: .17, thick: .0095, curve: 1.2, rows: 20 } : { at: [0, .078, .415], dir: [0, 1], span: .108, sweep: .082, chord: .052, tip: .20, thick: .0090, curve: 1.6, rows: 18 });
    for (const q of [1, -1]) { fin(m, { at: [q * .056, -.050, .250], dir: [q * .74, -.67], span: male ? .172 : .148, sweep: .066, chord: .045, tip: .62, thick: .0100, curve: 1.3, flap: 1, pow: 1.6 }); fin(m, { at: [0, .001, .968], dir: [q, .02], span: male ? .175 : .160, sweep: .062, chord: .043, tip: .18, thick: .0085, curve: 1.5 }); }
    return m;
  }
  function sharkMesh(hammer) {
    const m = mesh();
    if (hammer) {
      bodyLoft(m, [0, .03, .06, .10, .15, .21, .28, .36, .45, .55, .65, .75, .84, .90, .95], [.006, .016, .024, .035, .047, .059, .067, .068, .061, .049, .036, .025, .017, .0145, .011], [.006, .015, .022, .032, .042, .051, .056, .055, .049, .039, .029, .020, .014, .0125, .010], [.020, .044, .043, .042, .047, .055, .060, .059, .051, .039, .027, .0175, .0115, .0105, .006], 80, 36);
      const U = [0, .2, .4, .6, .8, .93, 1], LE = [.000, -.004, .001, .000, .006, .013, .026], TE = [.074, .062, .053, .050, .052, .053, .040]; // scalloped front edge, eyes at the tips
      loft(m, 72, 20, (r, c) => { const x = 2 * r - 1, u = Math.abs(x), a = c * Math.PI * 2, le = lerpTable(U, LE, u), te = lerpTable(U, TE, u), q = Math.cos(a), th = (.0165 - .0035 * u) * Math.sqrt(Math.max(0, 1 - u ** 14)) * (q > 0 ? 1 : 1 + .5 * q); return [x * .142, Math.sin(a) * th + .001, .42 - ((le + te) / 2 - q * (te - le) / 2), 0, 0]; });
    } else bodyLoft(m, [0, .008, .03, .06, .10, .15, .21, .28, .36, .45, .55, .65, .75, .84, .90, .95], [.002, .009, .018, .028, .040, .052, .062, .069, .070, .062, .049, .036, .025, .017, .0145, .011], [.002, .007, .014, .022, .032, .043, .052, .058, .057, .050, .039, .029, .020, .014, .0125, .010], [.002, .010, .021, .032, .043, .052, .059, .063, .062, .053, .040, .028, .018, .0115, .0105, .006], 80, 36);
    const small = (at, dir, k) => blade(m, { at, dir, span: .040 * k, thick: .0045, rows: 12, le: [0, .010, .019, .028, .034, .038].map((v) => v * k), te: [.052, .036, .036, .038, .040, .041].map((v) => v * k) });
    blade(m, { at: [0, .056, hammer ? .285 : .325], dir: [0, 1], span: hammer ? .138 : .108, thick: .0090, le: [0, .036, .062, .081, .094, .102], te: [.112, .086, .086, .094, .103, .107] });
    for (const q of [1, -1]) {
      blade(m, { at: [q * .042, -.030, .262], dir: [q * .90, -.42], span: hammer ? .135 : .172, thick: .0085, le: [0, .022, .046, .072, .094, .108], te: [.078, .070, .080, .096, .109, .113], bend: q * -.010 });
      small([q * .022, -.030, .585], [q * .62, -.78], 1.1);
    }
    small([0, .028, .735], [0, 1], .95); small([0, -.021, .720], [0, -1], 1.05);
    blade(m, { at: [0, -.010, .915], dir: [0, 1], span: .205, thick: .0070, rows: 28, le: [0, .038, .080, .122, .152, .168], te: [.062, .072, .104, .140, .165, .173] });
    blade(m, { at: [0, .010, .915], dir: [0, -1], span: .110, thick: .0065, le: [0, .022, .042, .058, .069, .076], te: [.062, .056, .062, .070, .077, .080] });
    return m;
  }
  function mantaMesh() {
    const m = mesh(), U = [0, .14, .28, .42, .56, .70, .84, .94, 1], LE = [.215, .218, .196, .142, .070, -.010, -.092, -.150, -.178], TE = [-.235, -.205, -.160, -.128, -.112, -.112, -.130, -.160, -.182], TH = [.050, .045, .034, .022, .0135, .0085, .0050, .0030, .0010];
    loft(m, 84, 26, (r, c) => { const x = 2 * r - 1, u = Math.abs(x), a = c * Math.PI * 2, le = lerpTable(U, LE, u), te = lerpTable(U, TE, u), mid = (le + te) / 2, ch = (le - te) / 2, q = Math.cos(a), th = lerpTable(U, TH, u) * (q > 0 ? 1 : 1 + q * .35); return [x * .5, Math.sin(a) * th * Math.abs(Math.sin(a)) ** .15, mid + q * ch, 0, 0]; });
    for (const q of [1, -1]) loft(m, 12, 10, (u, c) => { const a = c * Math.PI * 2, w = (.017 - .006 * u) * Math.sqrt(Math.max(0, 1 - u ** 6)) + .0004; return [q * (.078 - .020 * u * u) + Math.cos(a) * w * .45, -.004 - .030 * u * u + Math.sin(a) * w, .185 + .125 * u, 0, 1]; });
    loft(m, 24, 8, (u, c) => { const a = c * Math.PI * 2, w = .0065 * (1 - u) + .0008; return [Math.cos(a) * w, .004 + Math.sin(a) * w, -.215 - .46 * u, 0, 1]; });
    return m;
  }
  function kelpStrand() {
    const v = [], i = [], S = 46, L = 7, put = (...p) => v.push(...p);
    for (let k = 0; k <= S; k++) for (const w of [-1, 1]) put(k / S, -1, 0, w);
    for (let k = 0; k < S; k++) { const a = k * 2; i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    for (let b = 0; b < 74; b++) { const o = v.length / 4, t = .03 + .965 * b / 74; for (let k = 0; k <= L; k++) for (const w of [-1, 1]) put(t, b, k / L, w); for (let k = 0; k < L; k++) { const a = o + k * 2; i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    return { v, i };
  }
  /* ---------- drawing ---------- */
  let gl, P = {}, G = {};
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      gl.attachShader(p, x);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  function buffer(data, loc, size, div = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); if (div) gl.vertexAttribDivisor(loc, div);
  }
  function upload(m) {
    const pos = [], info = []; for (let i = 0; i < m.v.length; i += 5) { pos.push(m.v[i], m.v[i + 1], m.v[i + 2]); info.push(m.v[i + 3], m.v[i + 4]); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buffer(new Float32Array(pos), 0, 3); buffer(new Float32Array(m.n), 1, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    return { vao, count: m.i.length, info: new Float32Array(info) };
  }
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
  const seeds = (n, k) => Float32Array.from({ length: n * 4 }, (_, i) => rnd(i * 1.37 + k));
  const SHOAL = 4200, FAR = 420, SNOW = 340, KELP = 44, BUBBLES = 190;
  function initScene() {
    P = { back: program("#version 300 es\nlayout(location=0) in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}", BACK), whale: program(WHALE_V, WHALE_F), fish: program(FISH_V, FISH_F), bell: program(BELL_V, BELL_F), tent: program(TENT_V, TENT_F), snow: program(SNOW_V, SNOW_F), kelp: program(KELP_V, KELP_F), bub: program(BUB_V, BUB_F) };
    const quad = gl.createVertexArray(); gl.bindVertexArray(quad); buffer(new Float32Array([-1, -1, 3, -1, -1, 3]), 0, 2); G.quad = quad;
    for (const [k, f] of Object.entries({ whale: whaleMesh, dolphin: dolphinMesh, shark: () => sharkMesh(true), silky: () => sharkMesh(false), manta: mantaMesh, bull: () => orcaMesh(true), cow: () => orcaMesh(false) })) { G[k] = upload(f()); buffer(G[k].info, 2, 2); }
    const ks = kelpStrand();
    G.fish = upload(fishMesh()); buffer(seeds(SHOAL, 1), 2, 4, 1);
    const bell = [], bi = [], A1 = 40, B1 = 72; for (let r = 0; r <= A1; r++) for (let c = 0; c <= B1; c++) bell.push(r / A1, c / B1);
    for (let r = 0; r < A1; r++) for (let c = 0; c < B1; c++) { const a = r * (B1 + 1) + c, b = a + B1 + 1; bi.push(a, b, a + 1, a + 1, b, b + 1); }
    const strip = [], si = [], ST = 44; for (const k of [...Array(28).keys(), 100, 101, 102, 103]) { const b = strip.length / 3; for (let i = 0; i <= ST; i++) for (const e of [-1, 1]) strip.push(k, i / ST, e); for (let i = 0; i < ST; i++) { const a = b + i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const grid = (data, size, idx) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(new Float32Array(data), 0, size); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); return { vao, count: idx.length }; };
    G.bell = grid(bell, 2, bi); G.tent = grid(strip, 3, si);
    G.kelp = grid(ks.v, 4, ks.i); gl.bindVertexArray(G.kelp.vao); buffer(seeds(KELP, 300).map((x, i) => (i % 4 === 0 ? ((i / 4) * .618034 + .1) % 1 : i % 4 === 2 ? ((i / 4) * .7549 + .05) % 1 : x)), 1, 4, 1);
    G.bub = gl.createVertexArray(); gl.bindVertexArray(G.bub); buffer(seeds(BUBBLES, 640), 0, 4);
    G.snow = gl.createVertexArray(); gl.bindVertexArray(G.snow); buffer(seeds(SNOW, 900), 0, 4); gl.bindVertexArray(null);
  }
  function use(q, w, h, sc) { gl.useProgram(q.p); gl.uniform2f(q.u.R, w, h); gl.uniform1f(q.u.T, S.t % 97); gl.uniform1f(q.u.flow, S.flow); gl.uniform1f(q.u.beat, S.beat); gl.uniform1i(q.u.scene, sc); if (q.u["W[0]"]) gl.uniform3fv(q.u["W[0]"], seaFor(sc)); gl.uniform1f(q.u.fade, S.fade || 0); gl.uniform1f(q.u.lum, S.lum || 1); if (q.u.cam) gl.uniform3f(q.u.cam, .34 * Math.sin(S.t * .11) + .12 * Math.sin(S.t * .29), .24 * Math.sin(S.t * .083 + 1), .013 * Math.sin(S.t * .067)); return q.u; }
  /* ---------- how they move ---------- */
  const V = { add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
  const wrap = (a, b) => ((a % b) + b) % b, flow3 = (t, k, a) => [a * Math.sin(t * .31 + k * 2.1), a * .7 * Math.sin(t * .23 + k * 3.7), a * Math.sin(t * .19 + k * 1.3)];
  // a closed path through the points, rounded off and travelled at an even speed, with a sideways reference that never flips
  function route(pts, soft = 1.3) {
    const n = pts.length, raw = (q) => { const i = Math.floor(q), f = q - i, p = [-1, 0, 1, 2].map((k) => pts[wrap(i + k, n)]); return [0, 1, 2].map((j) => .5 * (2 * p[1][j] + (p[2][j] - p[0][j]) * f + (2 * p[0][j] - 5 * p[1][j] + 4 * p[2][j] - p[3][j]) * f * f + (3 * p[1][j] - p[0][j] - 3 * p[2][j] + p[3][j]) * f ** 3)); };
    const even = (P) => { // the same loop, resampled at equal distances
      const m = P.length, acc = [0]; for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % m]; acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
      const len = acc[m], M = Math.max(24, Math.round(len / .3)), out = []; for (let i = 0, k = 0; i < M; i++) { const d = (i / M) * len; while (acc[k + 1] < d) k++; const f = (d - acc[k]) / (acc[k + 1] - acc[k] || 1), a = P[k], b = P[(k + 1) % m]; out.push([0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * f)); }
      return { P: out, len };
    };
    let { P } = even(Array.from({ length: 60 * n }, (_, i) => raw(i / 60)));
    for (let r = Math.round((soft / .3) ** 2 * 1.5); r > 0; r--) { const m = P.length; P = P.map((p, i) => { const a = P[(i + m - 1) % m], b = P[(i + 1) % m]; return [0, 1, 2].map((j) => (a[j] + p[j] + b[j]) / 3); }); }
    const e = even(P), M = e.P.length, len = e.len; P = e.P;
    const T = P.map((_, i) => V.norm(V.add(P[(i + 1) % M], P[(i + M - 1) % M], -1))), side = [V.norm(V.cross(T[0], Math.abs(T[0][1]) < .8 ? [0, 1, 0] : [1, 0, 0]))];
    for (let i = 1; i <= M; i++) { const t = T[i % M], s = side[i - 1]; side.push(V.norm(V.add(s, t, -V.dot(s, t)))); }
    const twist = Math.atan2(V.dot(V.cross(side[M], side[0]), T[0]), V.dot(side[M], side[0])), N = P.map((_, i) => { const a = twist * i / M, s = side[i]; return V.add(s.map((x) => x * Math.cos(a)), V.cross(T[i], s), Math.sin(a)); });
    const read = (L, d) => { const q = wrap(d / len, 1) * M, i = Math.floor(q), f = q - i, g = 1 - f, w = [g * g * g, 3 * f ** 3 - 6 * f * f + 4, -3 * f ** 3 + 3 * f * f + 3 * f + 1, f ** 3], o = [0, 0, 0]; for (let k = 0; k < 4; k++) { const p = L[(i + k - 1 + M) % M]; for (let j = 0; j < 3; j++) o[j] += p[j] * w[k] / 6; } return o; };
    return { len, at: (d) => read(P, d), beside: (d) => { const f = V.norm(read(T, d)), a = read(N, d), n1 = V.norm(V.add(a, f, -V.dot(a, f))); return [n1, V.cross(f, n1)]; } };
  }
  const poses = new Map(), UP = [0, 1, 0], AWAY = [0, 0, -1]; // AWAY: up, when the camera looks at the surface
  // heading, bank and bend all come from the motion itself, so nothing slides or flips
  function swimmer(u, key, g, kind, pos, t, size, phase, o = {}) {
    const h = o.h || .25, p = pos(t), a = pos(t - h), b = pos(t + h), v = V.add(b, a, -1).map((x) => x / (2 * h)), sp = Math.max(.05, Math.hypot(...v)), f = v.map((x) => x / sp);
    let k = [0, 1, 2].map((i) => (a[i] + b[i] - 2 * p[i]) / (h * h) / (sp * sp)); k = V.add(k, f, -V.dot(k, f));
    let up = V.add(o.sky || UP, k, size * (o.bank ?? .7)); up = V.add(up, f, -V.dot(up, f));
    const was = poses.get(key), dt = was ? Math.abs(t - was.t) : 9, sure = Math.min(1, Math.max(0, (Math.hypot(...up) - .15) / .5)); up = V.norm(up); let av = 0;
    if (was && dt < 1) { // turn towards level smoothly, however steep the dive
      const keep = V.norm(V.add(was.up, f, -V.dot(was.up, f))), ang = Math.atan2(V.dot(V.cross(keep, up), f), V.dot(keep, up));
      av = was.av + (Math.max(-1.1, Math.min(1.1, ang * 1.8)) * sure - was.av) * (1 - Math.exp(-dt * 3.2)); const a = av * dt; up = V.norm(V.add(keep.map((x) => x * Math.cos(a)), V.cross(f, keep), Math.sin(a)));
    }
    const H = o.arc || h, a2 = pos(t - H), b2 = pos(t + H); let arc = [0, 1, 2].map((i) => (a2[i] + b2[i] - 2 * p[i]) / (H * H) / (sp * sp)); // the spine follows the wider curve, and eases into it
    if (was && dt < 1) arc = V.add(was.arc.map((x) => x * Math.exp(-dt * 5)), arc, 1 - Math.exp(-dt * 5));
    poses.set(key, { t, up, av, arc });
    let rt = V.cross(up, f);
    if (o.roll) { const c = Math.cos(o.roll), s = Math.sin(o.roll), u2 = V.add(up.map((x) => x * c), rt, s); rt = V.add(rt.map((x) => x * c), up, -s); up = u2; }
    const lim = (x) => .36 * Math.tanh(x / .36) * (o.flex ?? 1);
    gl.uniform1i(u.kind, kind); gl.uniform3f(u.at, ...p); gl.uniformMatrix3fv(u.frame, false, [...rt, ...up, ...f]); gl.uniform2f(u.bend, lim(.5 * size * V.dot(arc, rt)), lim(.5 * size * V.dot(arc, up)));
    gl.uniform1f(u.size, size); gl.uniform1f(u.phase, phase); gl.uniform1f(u.drive, o.drive ?? 1);
    gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
  }
  const glide = (t, k, low = .35) => low + (1 - low) * Math.min(1, Math.max(0, .5 + .9 * Math.sin(t * .37 + k * 2.3)));

  // a humpback mother and her calf, alone: they climb out of the deep towards you, turn beneath the surface, and sink away again
  const CLIMB = route([[-4, -8, -34], [1.5, -5, -27], [3, -1.2, -20.5], [-.5, .9, -16.4], [-6.3, 1.3, -16.2], [-12.3, .2, -20], [-14.5, -3.4, -27], [-11, -7.6, -33.5]], 2.2);
  function whales(u, t) {
    const lead = (q, d) => CLIMB.at(q * 1.05 + d), cow = (q) => lead(q, 26);
    const calf = (q) => { const p = lead(q, 25), a = q * .23; return [p[0] + 1.9 * Math.cos(a), p[1] + 2.7 + .4 * Math.sin(a), p[2] + 1.3 * Math.sin(a) + 1.9]; }; // she keeps it close, just above her back
    swimmer(u, "w1", G.whale, 0, cow, t, 12.5, t * .95, { h: .8, bank: .5, drive: glide(t, 0) });
    swimmer(u, "w2", G.whale, 0, calf, t, 5, t * 1.5, { h: .5, bank: .5, drive: glide(t, 1, .5), roll: .5 * Math.sin(t * .13) });
  }
  // dolphins race up to the light, tip over and spiral back down around each other
const PLAY = route([[-14, -6, -19], [-7.5, -4.4, -12.5], [-3, .4, -9.4], [-.2, 4.2, -9.8], [3.6, 4.2, -12], [5, -.6, -14], [2, -5, -16], [-4, -5.6, -19.5], [-10.5, -1.6, -22], [-10, 4.6, -20], [-3.5, 7, -15.5], [3.4, 5, -12], [6.6, 0, -13.5], [5.6, -5.4, -18.5], [-1, -8, -23], [-9, -8.4, -24]], 1.8);
  function dolphins(u, t) {
    for (let i = 0; i < 7; i++) {
      const pod = i < 4 ? 0 : 1, j = i < 4 ? i : i - 4, lag = PLAY.len * .47 * pod + j * 2.9, rad = [.3, 1.7, 1.8, 2][j];
      const pos = (q) => { const d = q * 2.75 + .7 * Math.sin(q * .31 + i * 2) - lag, c = PLAY.at(d), [n1, n2] = PLAY.beside(d), a = q * .2 + j * 2.2, o = V.add(V.add(c, n1, rad * Math.cos(a)), n2, rad * Math.sin(a)); return [o[0] * .74, o[1] * .74 + .5, o[2] * .74]; };
      const s = wrap(t * .05 + i * .31, 1), e = Math.min(1, s / .17); // now and then one barrel-rolls
      swimmer(u, `d${i}`, G.dolphin, 1, pos, t, 2.9 + .45 * rnd(i + 55), t * (6.2 + .5 * rnd(i + 9)) + i * 1.7, { h: .3, arc: .6, bank: .6, roll: e * e * e * (e * (e * 6 - 15) + 10) * Math.PI * 2, drive: glide(t * 1.6, i, .45) });
    }
  }
  // seen from below, looking straight up: they rise through the frame from bottom to top, at their own depths
  const lane = (t, i, z, size, speed, x0, weave, y0, step) => { // one crossing, then a new line for the next
    const H = -z * .49 + size * .75, k = Math.floor((t * speed) / (2 * H) + y0), x = (-.93 + 1.47 * wrap(x0 + k * step, 1)) * -z, w = .13 + .05 * rnd(i + 21);
    return (q) => [x + weave * Math.sin(q * w + i * 2.4), ((q * speed) / (2 * H) + y0 - k) * 2 * H - H, z + .5 * Math.sin(q * .11 + i)];
  };
  function sharks(u, t) {
    for (let i = 0; i < 15; i++) {
      const z = -[8.6, 12, 14, 16, 17.5, 19, 20.5, 22, 23.5, 25, 26.5, 28, 30, 32, 34][i], size = 3.9 + 1.2 * rnd(i + 80);
      swimmer(u, `s${i}`, G.shark, 2, lane(t, i, z, size, .95 + .25 * rnd(i + 3), wrap(.236 + i * .767, 1), 1.1 + .9 * rnd(i + 12), wrap(.195 + i * .664, 1), .492), t, size, t * (1.9 + .4 * rnd(i + 3)) + i * 2.2, { h: .5, bank: .55, sky: AWAY, drive: .95 });
    }
  }
  // mantas rise the same way, wings beating slowly; every so often one turns a full somersault to feed
  function mantas(u, t) {
    for (let i = 0; i < 7; i++) {
      const z = -[10, 13, 16, 19, 22, 26, 30][i], size = 5 + .9 * rnd(i + 31), sp = .95 + .2 * rnd(i + 14), go = lane(t, i + 40, z, size, sp, wrap(.191 + i * .104, 1), 1.6 + 1.1 * rnd(i + 9), wrap(.577 + i * .86, 1), .857), P = 46 + 6 * i, c0 = Math.floor(t / P + i * .37);
      const pos = (q) => { const p = go(q), e = Math.min(1, Math.max(0, (q / P + i * .37 - c0) * P / 15)), a = e * e * e * (e * (e * 6 - 15) + 10) * Math.PI * 2, R = 2.9; return i % 2 ? p : [p[0], p[1] + R * Math.sin(a), p[2] - R * (1 - Math.cos(a))]; };
      swimmer(u, `m${i}`, G.manta, 3, pos, t, size, t * (1.05 + .15 * rnd(i + 5)) + i * 2, { h: .45, bank: i % 2 ? .85 : 1.7, flex: .5, sky: AWAY, drive: glide(t, i, .65) });
    }
  }
  // orcas come out of the gloom side by side, straight at you, then peel off; one rises upright to look around
  const HUNT = route([[5, -4, -37], [2.8, -2.2, -27.5], [.4, -.6, -19.5], [-2.8, .9, -11.8], [-9.5, 2.2, -10], [-18, 2, -17], [-16, -2.6, -26], [-6, -5.4, -36]]), UPRIGHT = route([[6.2, -11, -19], [4.4, -5.2, -17.5], [3.6, .2, -17], [3, 4.2, -17.6], [.4, 5.2, -20.5], [-3.6, 1.2, -23.5], [-3.4, -6, -25], [1.5, -11.5, -23]]);
  function orcas(u, t) {
    [["bull", 7.2, 0, 0, 0, 0], ["cow", 5.9, 4.3, -.7, 1.4, 0], ["cow", 5.6, -3.8, -.4, 2.2, 0], ["cow", 3, -2.2, 1, 2.6, 0], ["cow", 5.8, .5, .3, 0, .5], ["cow", 5.4, 4, 1, 2, .5]].forEach(([k, size, ox, oy, lag, half], i) => {
      const pos = (q) => V.add(V.add(HUNT.at(q * 1.55 + 22 - lag + HUNT.len * half), [ox, oy, 0]), flow3(q, i, .35));
      swimmer(u, `o${i}`, G[k], 4, pos, t, size, t * (2.5 + .9 * (1 - size / 7.2)) + i * 1.8, { h: .4, bank: .65, drive: glide(t, i, .45) });
    });
    swimmer(u, "o9", G.cow, 4, (q) => UPRIGHT.at(q + 9), t, 5.6, t * 2.3, { h: .4, bank: .4, drive: glide(t, 9, .4) });
  }
  // sharks strike through the bait ball from every side, and the fish open up around them
  const STRIKE = route([[-9.5, -3.4, -14.5], [-4, -1.2, -12], [.2, .4, -11.2], [4.6, 1.8, -9.6], [6.8, .2, -12], [4.2, -3.6, -15.5], [.4, -.4, -11.4], [-2.6, 3.8, -8.6], [-7.4, 4.2, -10], [-8.4, .4, -16], [-2.6, .8, -13.4], [.6, -.8, -10.2], [2.6, -4.8, -8.8], [-3.4, -5.6, -11]]);
  const hunters = (t) => [0, 1, 2].map((i) => (q) => STRIKE.at(q * 1.9 + .9 * Math.sin(q * .5 + i * 2) + (STRIKE.len * i) / 3)).map((f) => ({ f, p: f(t) }));
  function strikes(u, t, H) { H.forEach(({ f }, i) => swimmer(u, `h${i}`, G.silky, 5, f, t, 3 + .25 * i, t * 4.3 + i * 2, { h: .2, bank: .6 })); }
  // sharks thread their way between the kelp
  const THREAD = route([[-13, -4.2, -17], [-7, -2.6, -11.5], [-2.4, -1.2, -9.6], [.6, -.2, -12.8], [4.2, 1.2, -11.2], [8.5, 1, -15], [5, -2.4, -20.5], [-2.5, -.6, -17], [-9, 1.6, -21]]);
  function threading(u, t) { swimmer(u, "k0", G.silky, 5, (q) => THREAD.at(q * .85 + 6), t, 3.6, t * 2.3, { h: .4, bank: .5 }); swimmer(u, "k1", G.silky, 5, (q) => THREAD.at(q * .78 + 6 + THREAD.len * .5), t, 3, t * 2.5 + 1, { h: .4, bank: .5 }); }
  const JELLIES = Array.from({ length: 9 }, (_, i) => ({ x: [1.1, -4.4, 4.6, -1.5, 7.2, -8.0, 2.9, -5.6, 5.2][i], y: [.5, 1.9, -1.4, -2.3, 2.6, -1.3, 3.6, 4.4, -4.2][i], z: [-6.6, -10.5, -11.5, -15, -17, -16, -20, -21, -19][i], s: [1.16, 1.0, .92, 1.1, 1.15, 1.2, 1.1, 1.2, 1.1][i], p: rnd(i + 5) * 6.28, tint: [[.46, .72, 1], [.52, .62, .98], [.40, .80, .96], [.88, .58, .66], [.48, .70, 1], [.60, .60, .96], [.42, .78, 1], [.74, .58, .80], [.46, .72, 1]][i] }));
  for (const [x, z, sz, tint] of [[-3.2, -8.6, .62, [.62, .60, .98]], [3.4, -9.4, .58, [.88, .60, .68]], [-7.0, -13.5, .95, [.42, .78, 1]], [6.0, -13.8, .9, [.50, .66, 1]], [-1.0, -18.5, 1.1, [.40, .80, .96]]]) JELLIES.push({ x, y: 0, z, s: sz, p: rnd(JELLIES.length + 5) * 6.28, tint });
  function drawScene(sc, w, h) {
    gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    use(P.back, w, h, sc); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    if (sc === 5) { use(P.kelp, w, h, sc); gl.bindVertexArray(G.kelp.vao); gl.drawElementsInstanced(gl.TRIANGLES, G.kelp.count, gl.UNSIGNED_INT, 0, KELP); }
    const H = sc === 1 ? hunters(S.swim) : null;
    if (sc < 2 || sc === 5) {
      const u = use(P.fish, w, h, sc); gl.uniform1f(u.swim, S.swim); gl.uniform1f(u.burst, S.dart); if (H) gl.uniform4fv(u["hunt[0]"], H.flatMap(({ p }) => [...p, 1])); gl.uniform3f(u.at, 0, sc === 1 ? .15 : 0, sc === 1 ? -11.2 : sc === 5 ? -13 : -30);
      gl.bindVertexArray(G.fish.vao); gl.drawElementsInstanced(gl.TRIANGLES, G.fish.count, gl.UNSIGNED_INT, 0, sc === 1 ? SHOAL : FAR);
    }
    if (sc !== 2) { const u = use(P.whale, w, h, sc), t = S.swim; if (H) strikes(u, t, H); else [whales, , , mantas, sharks, threading, dolphins, orcas][sc](u, t); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    if (sc === 2) {
      gl.disable(gl.DEPTH_TEST);
      for (const [n, j] of JELLIES.entries()) {
        const t = S.swim * .85 + j.p * 3, H2 = -j.z * .49 + 3.4, y = wrap((n * .618 + .42) % 1 + S.swim / (150 + 24 * rnd(n + 71)), 1) * H2 * 2 - H2 + .11 * Math.sin(t * 1.05 - .8), x = j.x + 1.3 * Math.sin(t * .055 + j.p) + .35 * Math.sin(t * .17);
        for (const [q, g] of [[P.tent, G.tent], [P.bell, G.bell]]) { const u = use(q, w, h, sc); gl.uniform3f(u.at, x, y, j.z); gl.uniform1f(u.size, j.s); gl.uniform1f(u.ph, t * 1.05); gl.uniform1f(u.tilt, .42 * Math.sin(t * .085 + j.p)); gl.uniform3f(u.tint, ...j.tint); gl.uniform1f(u.glow, 1.25 + S.dart * .9); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0); }
      }
    }
    use(P.snow, w, h, sc); gl.bindVertexArray(G.snow); gl.drawArrays(gl.POINTS, 0, SNOW);
    if (S.plunge > 0 && S.plunge < 1) { const u = use(P.bub, w, h, sc); gl.uniform1f(u.plunge, S.plunge); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(G.bub); gl.drawArrays(gl.POINTS, 0, BUBBLES); }
    gl.depthMask(true);
  }
  function initGL() {
    try {
      gl = cv.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "low-power" });
      if (!gl) throw new Error("no WebGL 2");
      initScene(); return true;
    } catch (e) { A.error = String(e.message || e); console.error("[Bluewater]", A.error); return false; }
  }
  const pace = { last: 0, slow: 0, n: 0, full: true };
  function watchSpeed(now) {
    const gap = now - pace.last; pace.last = now; if (gap > 400 || !document.hasFocus() || !S.playing) { pace.n = pace.slow = 0; return; }
    pace.n++; if (gap > (pace.full ? 26 : 46)) pace.slow++;
    if (pace.n >= 90) { if (pace.slow > 30 && pace.full) pace.full = false; else if (pace.slow > 30 && prefs.quality > .5) { prefs.quality = Math.max(.5, prefs.quality - .15); save(); size(); } pace.n = pace.slow = 0; }
  }
  function size() {
    const d = devicePixelRatio || 1, s = Math.min(d, 1800 / Math.max(1, innerWidth)) * prefs.quality;
    cv.width = Math.max(2, Math.round(innerWidth * s)); cv.height = Math.max(2, Math.round(innerHeight * s));
  }
  cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); ready = false; cv.style.visibility = "hidden"; });
  cv.addEventListener("webglcontextrestored", () => { ready = initGL(); if (ready) { cv.style.visibility = ""; size(); wake(); } });

  /* ---------- the clock ---------- */
  const ease = (v, to, dt, rate) => v + (to - v) * (1 - Math.exp(-dt * rate));
  function find(list, t) {
    let lo = 0, hi = list.length - 1, at = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m].start <= t) { at = m; lo = m + 1; } else hi = m - 1; }
    return list[at];
  }
  const shown = () => S.view ?? prefs.scene;
  function changeStep(dt) { // outside dive mode
    S.view ??= prefs.scene;
    if (S.view !== prefs.scene) { S.fade = ease(S.fade, 1.06, dt, 4); if (S.fade > .97) { S.view = prefs.scene; root.dataset.bw = S.view; } } else S.fade = ease(S.fade, 0, dt, 1.8);
    S.lum = ease(S.lum, 1, dt, 3);
  }
  function draw() { drawScene(shown(), cv.width, cv.height); }
  function frame(now) {
    raf = 0;
    if (!ready || document.hidden) return;
    const moving = prefs.move && !reduced.matches;
    if (!moving) { S.beat = S.fade = S.plunge = S.dart = 0; if (S.diving) diveStep(0); else S.view = null; draw(); return; }
    raf = requestAnimationFrame(frame);
    const fps = !document.hasFocus() ? 15 : S.playing || S.dart > .05 || S.fade > .01 || S.plunge > 0 ? (pace.full && S.playing ? 60 : 30) : 20;
    if (now - last < 1000 / fps - 4) return;
    const dt = Math.min(.1, (now - last) / 1000 || .016); last = now;
    let beat = 0;
    if (analysis && prefs.beat && S.playing) {
      const pos = Spicetify.Player.getProgress() / 1000, b = find(analysis.beats, pos), g = find(analysis.segments, pos);
      if (b) beat = Math.exp(-(pos - b.start) * 4.5) * Math.min(1, Math.max(0, ((g?.loudness_max ?? -12) + 32) / 30));
    }
    S.beat = ease(S.beat, beat, dt, 14);
    S.speed = ease(S.speed, S.playing ? 1 : .4, dt, 1.2); // calmer water when the music stops
    S.dart = ease(S.dart, 0, dt, .9);
    S.t += dt; S.flow += dt * S.speed; S.swim += dt * (S.speed + (shown() === 1 ? S.dart * 2.2 : 0)); // the shoal scatters when the song changes
    if (S.plunge > 0) { S.plunge += dt / 4.2; if (S.plunge >= 1) S.plunge = 0; }
    if (S.diving) diveStep(dt); else changeStep(dt);
    watchSpeed(now);
    draw();
  }
  function wake() { if (!raf && ready) { last = performance.now() - 50; raf = requestAnimationFrame(frame); } }
  function setScene(i) { S.view ??= prefs.scene; prefs.scene = i; if (!ready || !prefs.move || reduced.matches) { S.view = null; root.dataset.bw = i; } save(); looks.forEach((m, j) => m.setState(i === j)); wake(); }
  let looks = [];
  A.setScene = setScene;

  /* ---------- dive mode: the song is the dive ---------- */
  // each stage: where it starts in the song, its depth there, the scene, and how much daylight is left
  const STAGES = [[0, 0, 6, 1.1], [.13, 20, 3, 1.0], [.27, 50, 7, 1.0], [.41, 90, 1, .90], [.55, 140, 0, .85], [.69, 200, 4, .66], [.83, 600, 2, 1.0]], BOTTOM = 1200;
  const NAMES = { 6: "Dolphins", 3: "Manta rays", 1: "Bait ball", 0: "Humpback whales", 4: "Hammerhead sharks", 2: "Jellyfish", 5: "Kelp forest", 7: "Orcas" };
  const depthAt = (p) => { let i = STAGES.length - 1; while (i && p < STAGES[i][0]) i--; const a = STAGES[i], b = STAGES[i + 1] || [1, BOTTOM]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0]))); };
  const stageAt = (p) => { let i = STAGES.length - 1; while (i && p < STAGES[i][0]) i--; return STAGES[i]; };
  const zone = (m) => (m < 200 ? "Sunlight zone" : m < 1000 ? "Twilight zone" : "Midnight zone");
  const ICON = {
    play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M7 3.500v17l14-8.500z"/></svg>',
    pause: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4.200v16H6zM13.800 4H18v16h-4.200z"/></svg>',
    prev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h3v16H4zM21 4v16L8 12z"/></svg>',
    next: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17 4h3v16h-3zM3 4v16l13-8z"/></svg>',
    full: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200"><path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/></svg>',
    close: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200"><path d="M5 5l14 14M19 5L5 19"/></svg>',
    mask: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linejoin="round"><path d="M1.500 4.500h13v3.700a2.800 2.800 0 0 1-2.800 2.800h-.6a2.600 2.600 0 0 1-2.200-1.200L8 8.400l-.9 1.400A2.600 2.600 0 0 1 4.900 11h-.6a2.800 2.800 0 0 1-2.800-2.800z"/></svg>',
  };
  const dive = document.createElement("div");
  dive.id = "bw-dive"; dive.tabIndex = -1; dive.setAttribute("role", "dialog"); dive.setAttribute("aria-label", "Dive mode");
  dive.innerHTML = `<div id="bw-song"><img id="bw-cover" alt=""><div id="bw-words"><h1 id="bw-title"></h1><p id="bw-artist"></p></div></div>
    <div id="bw-controls"><button id="bw-prev" aria-label="Previous">${ICON.prev}</button><button id="bw-play" aria-label="Play">${ICON.play}</button><button id="bw-next" aria-label="Next">${ICON.next}</button><span id="bw-time"></span></div>
    <div id="bw-gauge"><div id="bw-read"><b id="bw-depth">0 m</b><span id="bw-zone"></span><span id="bw-animal"></span></div>
      <div id="bw-line" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Position in song" aria-valuemin="0" aria-valuemax="100"><i id="bw-done"></i><i id="bw-mark"></i></div></div>
    <div id="bw-tools"><button id="bw-full" aria-label="Full screen" title="Full screen (F)">${ICON.full}</button><button id="bw-close" aria-label="Leave dive mode" title="Leave dive mode (Esc)">${ICON.close}</button></div>`;
  const $ = (q) => dive.querySelector(q);
  for (const st of STAGES.slice(1)) { const t = document.createElement("em"); t.style.top = `${st[0] * 100}%`; t.textContent = st[1]; $("#bw-line").append(t); }
  const clean = (t) => t.replace(/\s*[([](feat|ft|with|prod)\b[^)\]]*[)\]]/gi, "").replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo).*$/i, "").trim() || t;
  const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const place = () => { try { return Math.min(1, Math.max(0, Spicetify.Player.getProgress() / (Spicetify.Player.getDuration() || 1))); } catch { return 0; } };
  let dragging = null, tick = 0, idle = 0, before = null;
  function diveStep(dt) {
    const p = dragging ?? place(), st = stageAt(p), want = prefs.descend ? st[2] : prefs.scene;
    S.view ??= prefs.scene;
    if (want !== S.view) { S.fade = dt ? ease(S.fade, 1.06, dt, 2.6) : 1; if (S.fade > .985) { S.view = want; S.lum = prefs.descend ? st[3] : 1; root.dataset.bw = want; } } // sink through the dark into the next stage
    else { S.fade = dt ? ease(S.fade, 0, dt, 1.3) : 0; S.lum = dt ? ease(S.lum, prefs.descend ? st[3] : 1, dt, 1) : prefs.descend ? st[3] : 1; }
    if ((tick += dt || 1) > .1) { tick = 0; drawDive(p); }
  }
  function drawDive(p = place()) {
    const m = depthAt(p), line = $("#bw-line");
    $("#bw-depth").textContent = `${Math.round(m)} m`; $("#bw-zone").textContent = zone(m); $("#bw-animal").textContent = NAMES[S.view ?? prefs.scene];
    $("#bw-gauge").style.setProperty("--p", `${p * 100}%`); line.setAttribute("aria-valuenow", Math.round(p * 100)); line.setAttribute("aria-valuetext", `${Math.round(m)} metres, ${fmt(p * (Spicetify.Player.getDuration() || 0))}`);
    const d = Spicetify.Player.getDuration() || 0; $("#bw-time").textContent = `${fmt(p * d)} / ${fmt(d)}`;
  }
  function drawSong(cue) {
    const it = Spicetify.Player.data?.item || {}, md = it.metadata || {}, title = it.name || md.title || "";
    $("#bw-title").textContent = clean(title); $("#bw-title").classList.toggle("long", clean(title).length > 26); $("#bw-artist").textContent = (it.artists || []).map((a) => a.name).filter(Boolean).join(", ") || md.artist_name || "";
    const url = (md.image_xlarge_url || md.image_large_url || md.image_url || it.images?.at(-1)?.url || "").replace(/^spotify:image:/, "https://i.scdn.co/image/");
    if (url) $("#bw-cover").src = url; else $("#bw-cover").removeAttribute("src");
    if (cue) { root.classList.remove("bw-cue"); void dive.offsetWidth; root.classList.add("bw-cue"); }
    drawPlay(); drawDive();
  }
  function drawPlay() { const b = $("#bw-play"); b.innerHTML = S.playing ? ICON.pause : ICON.play; b.setAttribute("aria-label", S.playing ? "Pause" : "Play"); }
  function busy() { root.classList.remove("bw-idle"); clearTimeout(idle); if (S.diving) idle = setTimeout(() => root.classList.add("bw-idle"), 3500); }
  function toggleDive(on = !S.diving) {
    if (on === S.diving) return;
    S.diving = on; root.classList.toggle("bw-diving", on);
    if (on) { before = document.activeElement; S.view = prefs.scene; S.plunge = reduced.matches || !prefs.move ? 0 : .001; S.fade = Math.max(S.fade, .55); drawSong(true); dive.focus({ preventScroll: true }); }
    else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); root.classList.remove("bw-cue"); before?.focus?.({ preventScroll: true }); }
    busy(); wake();
  }
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.())?.catch?.(() => {});
  A.toggleDive = toggleDive;
  dive.addEventListener("pointermove", busy);
  $("#bw-prev").onclick = () => Spicetify.Player.back(); $("#bw-next").onclick = () => Spicetify.Player.next(); $("#bw-play").onclick = () => Spicetify.Player.togglePlay();
  $("#bw-close").onclick = () => toggleDive(false); $("#bw-full").onclick = fullscreen;
  { // drag the depth gauge to move through the song
    const line = $("#bw-line"), at = (e) => { const b = line.getBoundingClientRect(); return Math.min(.999, Math.max(0, (e.clientY - b.top) / b.height)); };
    line.addEventListener("pointerdown", (e) => { line.setPointerCapture(e.pointerId); dragging = at(e); drawDive(dragging); });
    line.addEventListener("pointermove", (e) => { if (dragging !== null) { dragging = at(e); drawDive(dragging); } });
    line.addEventListener("pointerup", () => { if (dragging !== null) { Spicetify.Player.seek(dragging); setTimeout(() => { dragging = null; }, 350); } });
    line.addEventListener("pointercancel", () => { dragging = null; });
    line.addEventListener("keydown", (e) => { const k = { ArrowDown: .02, ArrowRight: .02, ArrowUp: -.02, ArrowLeft: -.02 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); Spicetify.Player.seek(Math.min(.999, Math.max(0, place() + k))); } });
  }
  addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.code === "KeyD") { e.preventDefault(); e.stopImmediatePropagation(); toggleDive(); return; }
    if (!S.diving) return;
    busy();
    if (e.code === "Space") { e.stopImmediatePropagation(); if (!e.target.closest?.("#bw-dive button")) { e.preventDefault(); Spicetify.Player.togglePlay(); } } // handled here so it can't toggle twice
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); toggleDive(false); }
    else if (e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); fullscreen(); }
  }, true);

  /* Backstop: Spotify renames parts between versions, so any large solid sheet still inside a panel is made clear. */
  const PANELS = ".Root__nav-bar, .Root__main-view, .Root__right-sidebar";
  const SKIP = "img, video, canvas, svg, picture, input, [role=dialog], [role=menu], .main-topBar-container, .main-topBar-background, .main-trackList-trackListHeaderStuck, .Root__right-sidebar-peek, .main-card-card, [class*=lyrics], [class*=Lyrics], .KWWXuxNH4iqU5uEf2xJA";
  function clearSheets() {
    if (document.hidden) return;
    const jobs = [];
    for (const panel of document.querySelectorAll(PANELS)) {
      const P = panel.getBoundingClientRect(); if (P.width < 40) continue;
      (function walk(el, depth) {
        for (const c of el.children) {
          if (c.dataset.bwClear !== undefined || c.matches(SKIP)) { if (c.dataset.bwClear !== undefined && depth < 24) walk(c, depth + 1); continue; }
          const cs = getComputedStyle(c); if (cs.position === "fixed") continue;
          const r = c.getBoundingClientRect(), box = cs.display === "contents";
          if (!box) {
            if (r.width < P.width * .8 || r.height < 150) continue;
            const sheet = r.height > P.height * .5 || !c.childElementCount;
            const m = cs.backgroundColor.match(/[\d.]+/g) || [], alpha = m.length > 3 ? +m[3] : m.length ? 1 : 0, img = cs.backgroundImage;
            if (sheet && !img.includes("url(http") && (alpha > .05 || img.includes("gradient"))) jobs.push([c, img.includes("gradient") ? "all" : "colour"]);
          }
          if (depth < 24) walk(c, depth + 1);
        }
      })(panel, 0);
    }
    for (const [el, how] of jobs) el.dataset.bwClear = how;
    A.cleared += jobs.length;
  }
  A.clearSheets = clearSheets;

  function report() {
    const seen = [".Root", ".Root__top-container", ".Root__globalNav", ".Root__nav-bar", ".Root__main-view", ".Root__right-sidebar", ".Root__now-playing-bar", ".main-nowPlayingBar-container", ".main-topBar-background", ".main-actionBarBackground-background", ".main-card-card", ".view-homeShortcutsGrid-shortcut", ".main-trackList-trackListRow"]
      .map((s) => { const e = document.querySelector(s); return `${e ? "yes" : "NO "} ${s}${e ? ` | ${getComputedStyle(e).backgroundColor}` : ""}`; });
    return ["Bluewater report", `Drawing: ${ready}`, `Scene: ${LOOKS[prefs.scene]}`, `Error: ${A.error || "none"}`, `Sheets cleared: ${A.cleared}`, `Frames: ${pace.full ? 60 : 30} a second`, `Quality: ${Math.round(prefs.quality * 100)}% (${cv.width} x ${cv.height})`, `Page: ${Spicetify.Platform?.History?.location?.pathname?.split("/")[1] || "home"}`, ...seen].join("\n");
  }
  A.report = report;

  const playing = () => { try { return Spicetify.Player.isPlaying(); } catch { return !Spicetify.Player.data?.isPaused; } };
  let song = 0; const seen = [];
  async function onSong(first) {
    const id = ++song; analysis = null;
    if (!first && prefs.shuffle && !(S.diving && prefs.descend)) { const rest = LOOKS.map((_, i) => i).filter((i) => i !== prefs.scene && !seen.includes(i)); if (rest.length < 2) seen.length = 0; const pick = rest.length ? rest[Math.floor(Math.random() * rest.length)] : (prefs.scene + 1) % LOOKS.length; seen.push(pick); setScene(pick); } if (!first && prefs.move) { S.dart = 1; if (S.diving) S.plunge = .001; wake(); } if (S.diving) drawSong(true);
    try { const a = await Spicetify.getAudioData(Spicetify.Player.data?.item?.uri); if (id === song && a?.beats?.length && a?.segments?.length) analysis = a; } catch {}
  }
  const until = async (f, ms = 100) => { for (;;) { try { const v = f(); if (v) return v; } catch {} await new Promise((r) => setTimeout(r, ms)); } };

  async function start() {
    await until(() => document.body);
    root.dataset.bw = prefs.scene;
    document.body.prepend(sea); document.body.append(dive); size(); ready = initGL(); if (!ready) cv.style.visibility = "hidden"; // the still picture shows instead
    wake();
    addEventListener("resize", () => { size(); wake(); });
    addEventListener("focus", wake); document.addEventListener("visibilitychange", wake);
    await until(() => document.querySelector(".Root__main-view"));
    clearSheets(); setInterval(() => (window.requestIdleCallback || setTimeout)(clearSheets), 1500);

    await until(() => window.Spicetify?.Player?.addEventListener && Spicetify.Player.data);
    S.playing = playing();
    Spicetify.Player.addEventListener("songchange", () => { S.playing = playing(); onSong(false); });
    Spicetify.Player.addEventListener("onplaypause", () => { S.playing = playing(); drawPlay(); wake(); });
    Spicetify.Player.addEventListener("appchange", () => { setTimeout(clearSheets, 60); setTimeout(clearSheets, 500); });
    onSong(true);
    try { new Spicetify.Topbar.Button("Dive mode", ICON.mask, () => toggleDive(true), false, true); } catch (e) { console.warn("[Bluewater] no top bar button", e); }
    try {
      looks = LOOKS.map((name, i) => new Spicetify.Menu.Item(name, prefs.scene === i, () => { setScene(i); if (S.diving) toggleDive(false); }));
      const sw = (label, key) => new Spicetify.Menu.Item(label, prefs[key], (self) => { prefs[key] = !prefs[key]; save(); self.setState(prefs[key]); wake(); });
      new Spicetify.Menu.SubMenu("Bluewater", [...looks, new Spicetify.Menu.Item("Dive mode", false, () => toggleDive(true)), sw("New scene for every song", "shuffle"), sw("Dive deeper as the song plays", "descend"), sw("Moving water", "move"), sw("Pulse with the beat", "beat"),
        new Spicetify.Menu.Item("Copy theme report", false, () => { Spicetify.Platform.ClipboardAPI.copy(report()); Spicetify.showNotification("Theme report copied"); })]).register();
    } catch (e) { console.warn("[Bluewater] no menu", e); }
  }
  start();
})();
