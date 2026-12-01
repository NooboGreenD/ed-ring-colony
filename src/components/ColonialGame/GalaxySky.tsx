'use client';
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BackSide, type Mesh } from 'three';

/** Camera-centred procedural sky dome: no cubemap seams, downloads or animation loop. */
export default function GalaxySky() {
  const dome = useRef<Mesh>(null);
  useFrame(({ camera }) => {
    if (dome.current) camera.getWorldPosition(dome.current.position);
  });
  return (
    <mesh ref={dome} name="galaxy-sky-dome" frustumCulled={false} renderOrder={-100} raycast={() => null}>
      <sphereGeometry args={[1800, 32, 20]} />
      <shaderMaterial
        side={BackSide}
        depthWrite={false}
        depthTest={false}
        vertexShader={`varying vec3 skyDirection;void main(){skyDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
        fragmentShader={`varying vec3 skyDirection;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        void main(){vec3 d=normalize(skyDirection);
          float veil=pow(.5+.5*sin(d.x*3.+d.z*2.+sin(d.y*4.)),3.)*exp(-pow(d.y+.12,2.)*3.);
          float strands=.5+.5*sin(d.z*14.+sin(d.x*9.)+d.y*5.);
          vec3 color=mix(vec3(.0015,.003,.007),vec3(.012,.018,.034),veil*(.4+.3*strands));
          color+=vec3(.009,.003,.014)*pow(max(0.,dot(d,normalize(vec3(-.7,.2,.6)))),8.);
          vec2 uv=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
          vec2 grid=uv*vec2(1000.,500.),cell=floor(grid),offset=vec2(hash(cell+3.),hash(cell+13.))*.45-.225;
          float radius=length(fract(grid)-.5-offset);
          float star=(1.-smoothstep(.025,.11,radius))*step(.988,hash(cell));
          color+=mix(vec3(.16,.23,.34),vec3(.45,.32,.21),hash(cell+41.))*star;
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`}
      />
    </mesh>
  );
}
