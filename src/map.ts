export type Point=[number,number]
export type Circle={center:Point;radius:number}
export type Drone={id:number;position:Point;velocity:Point;heading:number;battery:number;status:'mission'|'return'|'charging'|'depleted';distance:number;speed:number}
export type Snapshot={type:'snapshot';tick:number;paused:boolean;formation:'v'|'circle';wind:Point;base:Point;waypoints:Point[];zones:Circle[];obstacles:Circle[];drones:Drone[]}
export type Samples={speed:number;distance:number}[]
export const W=1000,H=640
export const call=(id:number)=>'SW-'+String(id).padStart(2,'0')
export const states={mission:'Görevde',return:'Üsse dönüyor',charging:'Şarj oluyor',depleted:'Pil tükendi'}
export const colors={mission:'#63ead1',return:'#ffc078',charging:'#95afff',depleted:'#ff8595'}

function terrain(){
  const board=document.createElement('canvas'); board.width=W;board.height=H
  const c=board.getContext('2d')!
  c.fillStyle='#0c1921';c.fillRect(0,0,W,H)
  let rng=1729
  const noise=()=>{rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296}
  for(const [cx,cy,sx,sy,angle] of [[415,390,1,.72,-.2],[655,208,.83,.58,.48],[130,143,1,.6,-.6],[917,494,1.2,.6,-.4],[264,671,1.3,.57,.1]]){
    c.save();c.translate(cx,cy);c.rotate(angle);c.scale(sx,sy)
    for(let j=16;j>0;j--){
      const r=j*13+13;c.beginPath()
      for(let i=0;i<=140;i++){
        const t=i/140*Math.PI*2
        const ripple=1+.17*Math.cos(3*t+.035*j)+.08*Math.sin(7*t+.08*j)+.045*Math.cos(11*t-.12*j)
        const x=Math.cos(t)*r*ripple,y=Math.sin(t)*r*ripple
        if(i===0)c.moveTo(x,y);else c.lineTo(x,y)
      }
      c.closePath()
      c.fillStyle='rgba(49,81,88,.026)';c.fill()
      c.strokeStyle=j%4===0?'#29434b':'#1b323b';c.lineWidth=1;c.stroke()
    }
    c.restore()
  }
  for(let i=0;i<3800;i++){
    c.fillStyle=i%3===0?'#a3cdd217':'#6dbac50b'
    c.fillRect(noise()*W,noise()*H,1,1)
  }
  for(let x=0;x<W;x+=50){
    c.strokeStyle=x%100===0?'#52748143':'#52748123'
    c.beginPath();c.moveTo(x,0);c.lineTo(x,H);c.stroke()
  }
  for(let y=0;y<H;y+=50){
    c.strokeStyle=y%100===0?'#52748143':'#52748123'
    c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke()
  }
  c.fillStyle='#53737e';c.font='10px monospace'
  for(let x=100;x<W;x+=100)c.fillText(String(x).padStart(3,'0'),x+4,17)
  for(let y=100;y<H;y+=100)c.fillText(String(y).padStart(3,'0'),6,y-5)
  return board
}
let staticMap:HTMLCanvasElement|undefined

export function drawMap(c:CanvasRenderingContext2D,data:Snapshot|null, selected:number, preview:Circle|null,trails:Map<number,Point[]>,t:(label:string)=>string){
  staticMap??=terrain()
  c.drawImage(staticMap,0,0)
  const label=(text:string,x:number,y:number,color:string,align:CanvasTextAlign='center')=>{
    c.font='600 11px monospace';c.textAlign=align;c.fillStyle=color
    c.fillText(text,x,y)
  }
  if(!data)return
  const circle=(item:Circle,stroke:string,fill:string,dashed=false)=>{
    const [x,y]=item.center
    c.beginPath();c.arc(x,y,item.radius,0,2*Math.PI);c.fillStyle=fill;c.fill()
    c.strokeStyle=stroke;c.lineWidth=1.5;c.setLineDash(dashed?[6,5]:[]);c.stroke();c.setLineDash([])
  }
  data.obstacles.forEach((item,i)=>{
    circle(item,'#64798688','#192b37a0')
    label(t('ENGEL')+' '+(i+1),item.center[0],item.center[1]+4,'#90a6b2')
  })
  data.zones.forEach((item,i)=>{
    circle(item,'#f2a46dde','#b6673527',true)
    label(t('YASAK BÖLGE')+' '+(i+1),item.center[0],item.center[1]+3,'#f0ad7a')
  })
  if(preview)circle(preview,'#ffbe83','#ff99592d',true)
  const [bx,by]=data.base
  circle({center:data.base,radius:56},'#7496cf6f','#789af71a',true)
  c.strokeStyle='#9fbbfa';c.lineWidth=2;c.strokeRect(bx-12,by-12,24,24)
  label('H',bx,by+4,'#b7caff')
  label(t('ŞARJ ÜSSÜ'),bx,by+75,'#a6bbe4')
  c.setLineDash([8,7]);c.beginPath();c.moveTo(bx,by)
  for(const [x,y] of data.waypoints)c.lineTo(x,y)
  c.strokeStyle='#9abccd7c';c.lineWidth=1;c.stroke();c.setLineDash([])
  data.waypoints.forEach(([x,y],i)=>{
    circle({center:[x,y],radius:17},'#a5c9ff','#384f8b65')
    label(String(i+1),x,y+4,'#d2e4ff');label('WP-'+String(i+1).padStart(2,'0'),x,y-25,'#a9c8f6')
  })
  for(const d of data.drones){
    const [x,y]=d.position
    const track=trails.get(d.id)??[]
    const color=colors[d.status]
    if(track.length){
      c.beginPath();c.moveTo(...track[0])
      for(const p of track.slice(1))c.lineTo(...p)
      c.lineTo(x,y);c.strokeStyle=color+(selected===d.id?'aa':'49');c.lineWidth=selected===d.id?2:1;c.stroke()
    }
    if(d.id===selected){
      circle({center:d.position,radius:18},'#61ebd9','#55dfc520',true)
    }
    c.save();c.translate(x,y);c.rotate(d.heading);c.beginPath()
    c.moveTo(10,0);c.lineTo(-6,-6);c.lineTo(-3,0);c.lineTo(-6,6);c.closePath()
    c.fillStyle=color;c.fill();c.restore()
    label(call(d.id),x+13,y-10,d.id===selected?'#e7fffa':color,'left')
  }
}

export function drawChart(c:CanvasRenderingContext2D,points:Samples){
  const {width:w,height:h}=c.canvas
  c.clearRect(0,0,w,h)
  for(let i=0;i<4;i++){
    const y=12+i*(h-24)/3
    c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.strokeStyle='#34454d';c.lineWidth=1;c.stroke()
  }
  if(points.length<2)return
  const first=points[0].distance
  const distance=Math.max(1,points.at(-1)!.distance-first)
  for(const [key,color,base,scale] of [['speed','#65ead1',0,75],['distance','#95afff',first,distance]] as const){
    c.beginPath()
    points.forEach((p,i)=>{
      const x=i*(w-4)/(points.length-1)+2
      const y=h-10-(h-20)*Math.max(0,Math.min(1,(p[key]-base)/scale))
      if(i)c.lineTo(x,y);else c.moveTo(x,y)
    })
    c.strokeStyle=color;c.lineWidth=2;c.stroke()
  }
}


