import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { call, colors, drawChart, drawMap, H, states, W } from './map'
import type { Circle, Point, Samples, Snapshot } from './map'
import { english } from './copy'
import './style.css'

type Language = 'tr' | 'en'
const languageKey = 'swarmgcs:language'
const formatters = {
  tr: formattersFor('tr'),
  en: formattersFor('en'),
}

function formattersFor(language: Language) {
  return {
    number: new Intl.NumberFormat(language,{minimumFractionDigits:1,maximumFractionDigits:1}),
    percent: new Intl.NumberFormat(language,{style:'percent',maximumFractionDigits:0}),
  }
}

function initialLanguage(): Language {
  try { return localStorage.getItem(languageKey) === 'en' ? 'en' : 'tr' }
  catch { return 'tr' }
}

function App(){
  const [language,setLanguage]=useState<Language>(initialLanguage)
  const t=useCallback((label:string)=>language==='en' && Object.hasOwn(english,label) ? english[label] : label,[language])
  const { number, percent }=formatters[language]
  function changeLanguage(value:Language){
    setLanguage(value)
    try { localStorage.setItem(languageKey,value) } catch { /* Storage is optional. */ }
  }
  useEffect(()=>{document.documentElement.lang=language},[language])
  const [data,setData]=useState<Snapshot|null>(null)
  const [connected,setConnected]=useState(false)
  const [selected,setSelected]=useState(1)
  const [tool,setTool]=useState<'select'|'waypoint'|'zone'>('select')
  const [notice,setNotice]=useState('')
  const [coords,setCoords]=useState<Point|null>(null)
  const [preview,setPreview]=useState<Circle|null>(null)
  const [wind,setWind]=useState<Point|null>(null)
  const socket=useRef<WebSocket|null>(null)
  const map=useRef<HTMLCanvasElement>(null)
  const chart=useRef<HTMLCanvasElement>(null)
  const tracking=useRef(new Map<number,Samples>())
  const trails=useRef(new Map<number,Point[]>())
  const sampleTick=useRef(-1)
  const drag=useRef<Point|null>(null)
  const pendingWind=useRef<ReturnType<typeof setTimeout>|null>(null)

  useEffect(()=>{
    let disposed=false
    let retry:ReturnType<typeof setTimeout>
    function connect(){
      const protocol=location.protocol==='https:'?'wss:':'ws:'
      const ws=new WebSocket(protocol+'//'+location.host+'/ws')
      socket.current=ws
      ws.onopen=()=>{setConnected(true);setNotice('')}
      ws.onmessage=event=>{
        const message=JSON.parse(event.data) as Snapshot|{type:'error';message:string}
        if(message.type==='error'){setNotice(message.message);return}
        if(message.tick<sampleTick.current){tracking.current.clear();trails.current.clear();sampleTick.current=-1}
        if(message.tick-sampleTick.current>=5 || sampleTick.current===-1){
          for(const drone of message.drones){
            const samples=tracking.current.get(drone.id)??[]
            const trail=trails.current.get(drone.id)??[]
            samples.push({speed:drone.speed,distance:drone.distance})
            trail.push(drone.position)
            if(samples.length>84)samples.shift()
            if(trail.length>18)trail.shift()
            tracking.current.set(drone.id,samples)
            trails.current.set(drone.id,trail)
          }
          sampleTick.current=message.tick
        }
        setData(message)
      }
      ws.onerror=()=>ws.close()
      ws.onclose=()=>{
        if(disposed)return
        setConnected(false)
        retry=setTimeout(connect,950)
      }
    }
    connect()
    return ()=>{disposed=true;clearTimeout(retry);socket.current?.close()}
  },[])

  useEffect(()=>{
    if(map.current)drawMap(map.current.getContext('2d')!,data,selected,preview,trails.current,t)
    if(chart.current)drawChart(chart.current.getContext('2d')!,tracking.current.get(selected)??[])
  },[data,selected,preview,t])

  function send(command:object){
    if(socket.current?.readyState!==WebSocket.OPEN){setNotice('Simülasyon bağlantısı bekleniyor.');return}
    setNotice('')
    socket.current.send(JSON.stringify(command))
  }
  function point(e:PointerEvent<HTMLCanvasElement>):Point {
    const r=e.currentTarget.getBoundingClientRect()
    return [Math.round(Math.max(0,Math.min(W,(e.clientX-r.left)*W/r.width))),Math.round(Math.max(0,Math.min(H,(e.clientY-r.top)*H/r.height)))]
  }
  function begin(e:PointerEvent<HTMLCanvasElement>){
    if(e.button!==0)return
    const [x,y]=point(e)
    if(tool==='waypoint')send({type:'waypoint',x,y})
    else if(tool==='zone'){
      drag.current=[x,y]
      e.currentTarget.setPointerCapture(e.pointerId)
      setPreview({center:[x,y],radius:20})
    }else if(data){
      const closest=data.drones.map(d=>({id:d.id,gap:Math.hypot(x-d.position[0],y-d.position[1])})).sort((a,b)=>a.gap-b.gap)[0]
      if(closest.gap<28)setSelected(closest.id)
    }
  }
  function radius(a:Point,b:Point){return Math.round(Math.max(20,Math.min(150,Math.hypot(a[0]-b[0],a[1]-b[1]))))}
  function move(e:PointerEvent<HTMLCanvasElement>){
    const p=point(e)
    setCoords(p)
    if(drag.current)setPreview({center:drag.current,radius:radius(drag.current,p)})
  }
  function end(e:PointerEvent<HTMLCanvasElement>){
    if(!drag.current)return
    const [x,y]=drag.current
    send({type:'zone',x,y,radius:radius(drag.current,point(e))})
    drag.current=null
    setPreview(null)
  }
  function changeWind(axis:0|1,value:number){
    const values:Point=[...(wind??data?.wind??[0,0])]
    values[axis]=value
    setWind(values)
    if(pendingWind.current)clearTimeout(pendingWind.current)
    pendingWind.current=setTimeout(()=>{send({type:'wind',x:values[0],y:values[1]});setWind(null)},165)
  }
  const active=data?.drones.find(d=>d.id===selected)
  const live=data?.drones.filter(d=>d.status==='mission').length??0
  const returning=data?.drones.filter(d=>d.status==='return').length??0
  const charging=data?.drones.filter(d=>d.status==='charging').length??0
  const windValue=wind??data?.wind??[0,0]
  const elapsed=Math.floor((data?.tick??0)/30)

  return <>
    <header className="mast">
      <a className="brand" href="./"><span className="brand-mark" aria-hidden="true">◈</span><span>Swarm<span className="brand-accent">GCS</span><small>{t('YER KONTROL İSTASYONU')}</small></span></a>
      <div className="mast-actions"><div className="connection"><i className={connected?'on':''}/>{t(connected?'TELEMETRİ BAĞLI':'BAĞLANIYOR')}<span>30 HZ</span></div>
        <div className="language-switch" role="group" aria-label={t('Dil seçimi')}>
          <button type="button" data-language="tr" lang="tr" aria-pressed={language==='tr'} onClick={()=>changeLanguage('tr')}>Türkçe</button>
          <button type="button" data-language="en" lang="en" aria-pressed={language==='en'} onClick={()=>changeLanguage('en')}>English</button>
        </div></div>
    </header>
    <main>
      <div className="page-title"><div><h1>{t('Sürü Kontrolü')}</h1><p>{t('Sanal hava sahasında uçuş ve görev takibi')}</p></div><div className="actions">
        <button disabled={!connected} onClick={()=>send({type:'pause'})}>{t(data?.paused?'▶ Devam et':'Ⅱ Duraklat')}</button>
        <button disabled={!connected} onClick={()=>{if(pendingWind.current)clearTimeout(pendingWind.current);setWind(null);tracking.current.clear();trails.current.clear();sampleTick.current=-1;send({type:'reset'})}}>{t('↺ Sıfırla')}</button>
      </div></div>
      <div className="workspace">
        <div className="main-column">
          <section className="panel map-panel">
            <div className="bar"><h2><span className="accent">⌖</span> {t('Uçuş haritası')}</h2><span className="mono muted">{String(Math.floor(elapsed/60)).padStart(2,'0')}:{String(elapsed%60).padStart(2,'0')} SIM</span></div>
            <div className="map-wrap">
              <canvas ref={map} width={W} height={H} aria-label={t('Sanal uçuş haritası')} data-tool={tool}
                onPointerDown={begin} onPointerMove={move} onPointerUp={end}
                onPointerCancel={()=>{drag.current=null;setPreview(null)}} onPointerLeave={()=>setCoords(null)}/>
              <div className="map-overlay"><span>↑ N</span><div className="map-scale">100 m</div></div>
            </div>
            <div className="map-tools">
              <div className="actions" role="group" aria-label={t('Harita araçları')}>
                <button aria-pressed={tool==='select'} onClick={()=>setTool('select')}>{t('⌖ Seç')}</button>
                <button aria-pressed={tool==='waypoint'} onClick={()=>setTool('waypoint')}>◆ Waypoint</button>
                <button aria-pressed={tool==='zone'} onClick={()=>setTool('zone')}>{t('◌ Yasak bölge')}</button>
              </div>
              <span className="mono muted">{coords?'X '+coords[0]+' · Y '+coords[1]:t('1.000 × 640 m')}</span>
            </div>
            <div className="map-help"><span>{t(tool==='select'?'Telemetri için bir drone seç.':tool==='waypoint'?'Sıraya waypoint eklemek için haritaya tıkla.':'Bir bölgenin merkezinden dışarı doğru sürükle.')}</span><span className="warning" role="status">{t(notice)}</span></div>
          </section>
          <section className="panel fleet"><div className="bar"><h2>{t('Filo')}</h2><div className="fleet-totals"><span><i/> {live} {t('görevde')}</span><span><i/> {returning} {t('dönüşte')}</span><span><i/> {charging} {t('şarjda')}</span></div></div>
            <div className="fleet-list">{data?.drones.map(d=><button key={d.id} className="drone" aria-pressed={selected===d.id} onClick={()=>setSelected(d.id)}>
              <span><i style={{background:colors[d.status]}}/> {call(d.id)}</span><b>{percent.format(d.battery/100)}</b>
            </button>)}</div>
          </section>
        </div>
        <aside>
          <section className="panel telemetry"><div className="bar"><h2>{t('Drone telemetrisi')}</h2><span className="tag">{call(selected)}</span></div>
            <div className="aside-body">
              <div className="drone-status"><span className="muted">{t('Görev durumu')}</span><strong style={{color:active?colors[active.status]:undefined}}>{active?t(states[active.status]):'—'}</strong></div>
              <div className="metrics"><div><span>{t('Hız')}</span><strong>{active?number.format(active.speed):'—'} <small>m/s</small></strong></div>
                <div><span>{t('Mesafe')}</span><strong>{active?.distance.toFixed(0)??'—'} <small>m</small></strong></div></div>
              <div className="row"><span>{t('Konum X / Y')}</span><b>{active?.position.map(n=>number.format(n)).join(' / ')??'—'}</b></div>
              <div className="row"><span>{t('Hız X / Y')}</span><b>{active?.velocity.map(n=>number.format(n)).join(' / ')??'—'}</b></div>
              <div className="row"><span>{t('Yönelim')}</span><b>{active?Math.round((active.heading*180/Math.PI+450)%360)+'°':'—'}</b></div>
              <div className="row battery"><span>{t('Batarya')}</span><b>{active?percent.format(active.battery/100):'—'}</b></div>
              <progress max={100} value={active?.battery??0} aria-label={t('Batarya')}/>
              <div className="chart-label"><span><i/> {t('Hız')}</span><span><i/> {t('Mesafe')}</span><span>{t('14 SN')}</span></div>
              <canvas ref={chart} className="chart" width={300} height={71} aria-label={t('Son 14 saniyenin hız ve mesafe grafiği')}/>
            </div></section>
          <section className="panel"><div className="bar"><h2>{t('Görev ayarları')}</h2></div><div className="aside-body">
            <label className="muted">{t('Formasyon')}</label>
            <div className="formation" role="group" aria-label={t('Formasyon')}>
              <button aria-pressed={data?.formation==='v'} onClick={()=>send({type:'formation',value:'v'})}>{t('∨ V düzeni')}</button>
              <button aria-pressed={data?.formation==='circle'} onClick={()=>send({type:'formation',value:'circle'})}>{t('◯ Daire')}</button>
            </div>
            <div className="wind"><label htmlFor="wind-0">{t('Rüzgâr X')}</label><output>{windValue[0]} m/s</output><input id="wind-0" type="range" min={-25} max={25} value={windValue[0]} onChange={e=>changeWind(0,+e.target.value)}/></div>
            <div className="wind"><label htmlFor="wind-1">{t('Rüzgâr Y')}</label><output>{windValue[1]} m/s</output><input id="wind-1" type="range" min={-25} max={25} value={windValue[1]} onChange={e=>changeWind(1,+e.target.value)}/></div>
            <div className="route-summary">
              <div className="row"><span>Waypoint</span><b>{data?.waypoints.length??0}</b><button onClick={()=>send({type:'clear_waypoints'})} disabled={!data?.waypoints.length}>{t('Temizle')}</button></div>
              <div className="row"><span>{t('Yasak bölge')}</span><b>{data?.zones.length??0}</b><button onClick={()=>send({type:'clear_zones'})} disabled={!data?.zones.length}>{t('Temizle')}</button></div>
            </div>
          </div></section>
        </aside>
      </div>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)

