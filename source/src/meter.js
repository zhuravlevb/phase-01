import { Raycaster, Vector2, MathUtils } from 'three'
import { powerSwitch } from './key.js'

export function meter(model,camera,canvas,controls,request,cancelTween,reduced,onChange,signal,travel){
  const key = powerSwitch(model,request,reduced,travel)
  const dial=model.getObjectByName('dial_axis')
  const segments=Array.from({length:20},(_,i)=>{
    const node=model.getObjectByName('LED_'+String(i+1).padStart(2,'0'))
    const meshes=[]
    node?.traverse(m=>{if(m.isMesh)meshes.push(m)})
    return meshes
  })
  if(!dial || !segments.every(group=>group.length))throw Error('Missing phase dial or LED strip')
  const left=segments[0][0].material.emissiveMap
  const middle=segments[1][0].material.emissiveMap
  const right=segments[19][0].material.emissiveMap
  // Preserve the GLB's three distinct diffusion textures and use the emitted
  // light as a mask over the shell. No dark substrate, seams or bezel.
  for(const mesh of segments.flat()){
    const material=mesh.material=mesh.material.clone()
    if(!material.emissiveMap)console.warn('Missing emissive map',mesh.name)
    material.emissive.set(0xffffff)
    material.emissiveIntensity=1
    material.transparent=true
    material.toneMapped=false
    material.depthWrite=false
    material.polygonOffset=true
    material.polygonOffsetFactor=-1
    material.polygonOffsetUnits=-1
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float lightMask=clamp(dot(totalEmissiveRadiance,vec3(.2126,.7152,.0722)),0.,1.);
        diffuseColor.a = min(1.,.75*smoothstep(0.,.72,lightMask)+.42*sqrt(lightMask));
        outgoingLight=vec3(1.);
        #include <opaque_fragment>`)
    }
    mesh.visible=false
  }
  const rest=dial.quaternion.clone()
  let level=65,enabled=true,rotation=65,lights=65,last=0
  let drag=null
  function reflect(){
    onChange({ power: enabled, level })
    if(!last)last=performance.now()-16
    request()
  }
  function change(n){
    if (!Number.isFinite(n)) return
    const next = MathUtils.clamp(Math.round(n),1,100)
    if (level === next && enabled) return
    level=next
    enabled=true
    reflect()
  }
  function setPower(power, physical = false){
    if (enabled === !!power) return
    if (!physical) {
      key.down()
      key.up()
    }
    enabled = !!power
    if(!enabled) lights=0
    reflect()
  }
  function step(){
    const now=performance.now()
    key.step(now)
    const progress=reduced.matches?1:1-Math.exp(-Math.max(1,now-last)/53)
    const ease=(a,b)=>Math.abs(a-b)<.08?b:MathUtils.lerp(a,b,progress)
    const output=enabled?level:0
    rotation=ease(rotation,level)
    lights=ease(lights,output)
    dial.quaternion.copy(rest)
    dial.rotateZ(MathUtils.degToRad(-(rotation-65)*2.6))
    const count=enabled?Math.max(1,Math.round(lights/5)):0
    segments.forEach((group,i)=>{
      const brightness=i===0 ? 1 : MathUtils.clamp((lights/5-i)*2,.66,1)
      for(const mesh of group){
        mesh.visible=i<count
        // The soft end of the bar follows the last illuminated segment.
        mesh.material.emissiveMap=i===0?left:i===count-1||i===19?right:middle
        mesh.material.emissiveIntensity=mesh.visible?brightness:0
      }
    })
    if(rotation!==level||lights!==output){last=now;request()}
    else last=0
  }
  reflect()

  const ray=new Raycaster(),cursor=new Vector2(),hotspots=[]
  const powerParts=new Set(['power_key','power_stem','power_symbol'])
  const kind=new Map()
  model.traverse(o=>{
    if(!o.isMesh)return
    for(let n=o;n;n=n.parent){
      if(n===dial || powerParts.has(n.name)){
        hotspots.push(o)
        kind.set(o,n===dial?'dial':'power')
        break
      }
    }
  })
  function hit(e){
    const rect=canvas.getBoundingClientRect()
    cursor.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height)
    ray.setFromCamera(cursor,camera)
    if(!ray.intersectObjects(hotspots,false).length)return null
    // Reject hits through the body when the user is looking from behind.
    const closest=ray.intersectObject(model,true).find(h=>h.object.visible&&(!h.object.material.transparent || h.object.material.opacity>.65 || kind.has(h.object)))
    return closest?kind.get(closest.object):null
  }
  function hover(e){
    if(e.buttons||e.pointerType==='touch')return
    const h=hit(e)
    canvas.style.cursor=h==='dial'?'nesw-resize':h==='power'?'pointer':'grab'
  }
  canvas.addEventListener('pointerdown',e=>{
    if(drag){e.stopImmediatePropagation();return}
    if(!e.isPrimary||e.button!==0)return
    const action=hit(e)
    if(!action)return
    e.preventDefault()
    e.stopImmediatePropagation()
    cancelTween()
    controls.enabled=false
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,level,action,moved:false}
    if(action==='power')key.down()
    canvas.style.cursor=action==='dial'?'nesw-resize':'pointer'
  },{capture:true,signal})
  canvas.addEventListener('pointermove',e=>{
    if(!drag){hover(e);return}
    if(e.pointerId!==drag.id)return
    const x=e.clientX-drag.x, y=drag.y-e.clientY
    if(Math.hypot(x,y)>4)drag.moved=true
    if(drag.action==='dial' && drag.moved){
      const range=MathUtils.clamp(Math.min(canvas.clientWidth,canvas.clientHeight)*.36,135,300)
      change(drag.level+100*(x+y)/range)
    }
  },{signal})
  function finish(e){
    if(!drag||e.pointerId!==drag.id)return
    if(drag.action==='power'){
      key.up()
      if(e.type==='pointerup'&&!drag.moved)setPower(!enabled,true)
    }
    drag=null
    controls.enabled=true
    canvas.style.cursor='grab'
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
    if(e.type==='pointerup')hover(e)
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,finish,{capture:true,signal})
  canvas.addEventListener('pointerleave',()=>{if(!drag)canvas.style.cursor='grab'},{signal})
  return {step,setPower,setLevel:change}
}
