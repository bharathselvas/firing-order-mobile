/* Canvas drawing: the firing pattern and the rev ramp. Sized to the screen's real pixels so lines stay sharp. */
function ctx(c){
  const d=devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;
  if(!w||!h)return null;
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);return [g,w,h];
}
const css=v=>getComputedStyle(document.body).getPropertyValue(v).trim();

/* the engine's real firing angles over one cycle; top row is one cylinder bank, bottom the other */
function strip(c,phase,labels){
  const x=ctx(c);if(!x)return;const [g,w,h]=x,e=eng(),cy=cycleOf(e),two=banked(e),pad=labels?22:0;
  const rowH=two?(h-4)/2:h, bw=Math.max(3,Math.min(22,(w-pad)/e.deg.length*.45)), head=(phase%1)*cy;
  g.fillStyle=css('--line');
  g.fillRect(pad,two?h/2-.5:h-1,w-pad,1);
  if(labels&&two){g.fillStyle=css('--dim');g.font='700 13px "FO Sans",sans-serif';g.fillText('L',0,rowH/2+5);g.fillText('R',0,h-rowH/2+5)}
  e.deg.forEach((deg,i)=>{
    const px=pad+deg/cy*(w-pad-bw), y=two&&e.bank[i]?h-rowH:0, age=(head-deg+cy)%cy/cy;
    g.fillStyle=css('--off');g.fillRect(px,y,bw,rowH);
    const lit=Math.max(0,1-age*e.deg.length*.9);
    g.globalAlpha=.28+.72*lit;g.fillStyle=lit>.05?css('--hot'):css('--ink');
    if(document.body.classList.contains('term')&&lit>.05)g.fillStyle=css('--yel');
    const fh=rowH*(.55+.45*lit);g.fillRect(px,two&&e.bank[i]?h-rowH:rowH-fh,bw,fh);g.globalAlpha=1;
  });
  g.fillStyle=css('--red');g.fillRect(pad+head/cy*(w-pad),0,1.5,h);
}

function tach(c,rpm){
  const x=ctx(c);if(!x)return;const [g,w,h]=x,e=eng(),max=Math.ceil(e.red*1.08/1000)*1000;
  const N=Math.floor(w/7),step=w/N,base=h-15,f=rpm/max,rl=e.red/max;
  for(let k=0;k<N;k++){
    const p=(k+.5)/N, bh=base*(.34+.66*Math.min(1,p*1.9)**.7), on=p<=f;
    g.fillStyle=on?(p>=rl?css('--red'):p>rl*.82?css('--yel'):css('--ink')):(p>=rl?'#3a0c10':css('--off'));
    g.fillRect(k*step,base-bh,step-2,bh);
  }
  g.font='700 11px "FO Sans",sans-serif';g.textBaseline='bottom';
  const every=max>10000?2000:1000;
  for(let v=0;v<=max;v+=every){
    const px=v/max*w; g.fillStyle=v>=e.red?css('--red'):css('--dim');
    g.textAlign=v===0?'left':v>=max?'right':'center';g.fillText(v/1000,Math.min(w,px),h);
  }
}

