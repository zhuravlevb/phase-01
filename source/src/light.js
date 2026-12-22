import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
const vec=(...a)=>new T.Vector3(...a)

// The model is static. Bake its ground occlusion once from below at three different scales.
function contact(renderer,scene,base){
  const n=512, span=2.1
  const camera=new T.OrthographicCamera(-span/2,span/2,span/2,-span/2,.01,.51)
  camera.up.set(0,0,1)
  camera.position.set(0,base-.01,0)
  camera.lookAt(0,base,0)
  const target=new T.WebGLRenderTarget(n,n)
  renderer.setRenderTarget(target)
  renderer.setClearColor(0,0)
  scene.overrideMaterial=new T.MeshDepthMaterial({side:T.DoubleSide})
  renderer.render(scene,camera)
  const raw=new Uint8Array(n*n*4)
  renderer.readRenderTargetPixels(target,0,0,n,n,raw)
  renderer.setRenderTarget(null)
  scene.overrideMaterial.dispose()
  scene.overrideMaterial=null
  target.dispose()
  const a=new Float32Array(n*n), b=new Float32Array(n*n),out=new Float32Array(n*n)
  function blur(src,dst,r){
    for(let i=0;i<n;i++){
      let total=0
      for(let j=0;j<=r;j++)total+=src[i*n+j]
      for(let j=0;j<n;j++){
        dst[j*n+i]=total/(2*r+1)
        if(j>=r)total-=src[i*n+j-r]
        if(j+r+1<n)total+=src[i*n+j+r+1]
      }
    }
  }
  for(const [radius,height,weight] of [[3,.014,.48],[10,.06,.24],[23,.21,.17]]){
    for(let i=0;i<n*n;i++)a[i]=raw[i*4] ? weight*Math.exp(-(1-raw[i*4]/255)*.5/height) : 0
    for(let i=0;i<3;i++){blur(a,b,radius);blur(b,a,radius)}
    for(let i=0;i<n*n;i++)out[i]+=a[i]
  }
  for(let i=0;i<n*n;i++){
    raw[4*i]=raw[4*i+1]=raw[4*i+2]=255
    raw[4*i+3]=Math.round(255*out[i])
  }
  const map=new T.DataTexture(raw,n,n)
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.generateMipmaps=true;map.needsUpdate=true
  const floor=new T.Mesh(new T.PlaneGeometry(span,span),new T.MeshBasicMaterial({map,color:0x382e24,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false}))
  floor.rotation.x=Math.PI/2
  floor.position.y=base-.0004
  scene.add(floor)
}

// Ambient occlusion on the top surface, with a little reflected light
// from the yellow power switch. The actual GLB meshes define both footprints.
function deckShading(model,travel){
  const shell=model.getObjectByName('shell')
  const parts=['power_key','wheel_face'].map(name=>model.getObjectByName(name))
  if(!shell?.isMesh || !parts.every(Boolean))return
  const footprints=parts.map(node=>{
    const box=new T.Box3().setFromObject(node,true)
    const p=box.getCenter(vec())
    return vec(p.x,p.z,box.getSize(vec()).x*.5)
  })
  const top=new T.Box3().setFromObject(shell,true).max.y
  // The key enters a real recess in the housing. The rim blocks a little
  // light at the edge as it goes down, even from directly above.
  const key=parts[0]
  key.material=key.material.clone()
  key.material.onBeforeCompile=shader=>{
    shader.uniforms.uPowerPos={value:footprints[0]}
    shader.uniforms.uPress=travel
    const shared='varying vec3 vSwitchCoord;\n'
    shader.vertexShader=shared+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vSwitchCoord=(modelMatrix*vec4(transformed,1.)).xyz;`)
    shader.fragmentShader=shared+`
      uniform vec3 uPowerPos;
      uniform float uPress;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float r=distance(vSwitchCoord.xz,uPowerPos.xy)/uPowerPos.z;
      outgoingLight*=1.-uPress*(.045+.32*smoothstep(.72,1.,r));
      #include <opaque_fragment>`)
  }
  const mat=shell.material=shell.material.clone()
  mat.roughness=.49
  mat.clearcoat=.08
  mat.onBeforeCompile=shader=>{
    const shared='varying vec3 vBodyCoord;\n'
    shader.uniforms.uPowerPos={value:footprints[0]}
    shader.uniforms.uDialPos={value:footprints[1]}
    shader.uniforms.uDeckY={value:top}
    shader.uniforms.uPress=travel
    shader.vertexShader=shared+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vBodyCoord=(modelMatrix*vec4(transformed,1.)).xyz;`)
    shader.fragmentShader=shared+`
      uniform vec3 uPowerPos,uDialPos;
      uniform float uDeckY,uPress;
      float shadow(vec3 button){
        float r=max(0.,distance(vBodyCoord.xz,button.xy)-button.z);
        return .72*exp(-r*36.)+.28*exp(-r*13.);
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float deck=smoothstep(uDeckY-.09,uDeckY-.001,vBodyCoord.y);
      // The shallow key only rises 1.4 mm, so its contact is much
      // softer and more local than the raised intensity dial.
      float keyGap=max(0.,distance(vBodyCoord.xz,uPowerPos.xy)-uPowerPos.z);
      float leftShadow=exp(-92.*keyGap)*(1.-.75*uPress);
      float rightShadow=shadow(uDialPos);
      vec3 occlusion=vec3(.105)+leftShadow*vec3(.083,.080,.115)+rightShadow*vec3(.38);
      outgoingLight*=vec3(1.)-deck*occlusion;
      #include <opaque_fragment>`)
  }
}

export function light(renderer,scene,model,base,travel){
  contact(renderer,scene,base)
  deckShading(model,travel)
  const softbox=(x,y,z,power,color)=>{
    const light=new T.DirectionalLight(color,power)
    light.position.set(x,y,z)
    scene.add(light)
  }
  softbox(-3,4,3,1.42,0xfff9f0)
  softbox(3,2,-3,.97,0xf5f9ff)
  softbox(4,1,3,.18,0xffffff)
  return createEnvironment(renderer, scene)
}

export function createEnvironment(renderer, scene) {
  const pmrem=new T.PMREMGenerator(renderer)
  const room=new RoomEnvironment()
  const environment=pmrem.fromScene(room,.05)
  scene.environment=environment.texture
  scene.environmentIntensity=.80
  scene.environmentRotation.set(.42,.47,0)
  pmrem.dispose();room.dispose()
  return environment
}
