'use client';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, DataTexture, LinearFilter, RGBAFormat, Vector3, type Mesh } from 'three';
import { galaxyFogPixels } from '@/lib/colonialGalaxyVisibility';
import {
  DUST_VOLUMES,
  DUST_STEPS,
  FOG_HALF_SIZE,
  FOG_STEPS,
  galaxyVolumeNoise,
  NOISE_WIDTH,
  NOISE_HEIGHT,
} from '@/lib/colonialGalaxyVolume';

const vertex = `uniform vec3 eye;varying vec3 rayOrigin;varying vec3 rayEnd;
void main(){rayOrigin=eye;rayEnd=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

function fragment(fog: boolean) {
  return `
precision highp float;
uniform sampler2D sight;
uniform sampler2D noiseAtlas;
uniform vec3 halfSize;
uniform float seed;
varying vec3 rayOrigin;
varying vec3 rayEnd;
float noise3(vec3 p){
  vec3 q=fract(p)*32.;float z=floor(q.z);
  vec2 a=vec2(mod(z,8.),floor(z/8.))*34.;
  float nextZ=mod(z+1.,32.);
  vec2 b=vec2(mod(nextZ,8.),floor(nextZ/8.))*34.;
  vec2 xy=q.xy+vec2(1.5);
  return mix(texture2D(noiseAtlas,(a+xy)/vec2(272.,136.)).r,
             texture2D(noiseAtlas,(b+xy)/vec2(272.,136.)).r,fract(q.z));
}
void main(){
  vec3 direction=normalize(rayEnd-rayOrigin);
  // Back faces provide one exit fragment even when the camera is inside the box.
  vec3 invD=(step(vec3(0.),direction)*2.-1.)/max(abs(direction),vec3(.0000001));
  vec3 a=(-vec3(1.)-rayOrigin)*invD,b=(vec3(1.)-rayOrigin)*invD;
  vec3 lo=min(a,b),hi=max(a,b);
  float start=max(0.,max(lo.x,max(lo.y,lo.z))),finish=min(hi.x,min(hi.y,hi.z));
  if(finish<=start)discard;
  const int STEPS=${fog ? FOG_STEPS : DUST_STEPS};
  float stepSize=(finish-start)/float(STEPS);
  float worldStep=length(direction*halfSize)*stepSize;
  float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  vec3 accumulated=vec3(0.);float transmittance=1.;
  for(int i=0;i<STEPS;i++){
    vec3 p=rayOrigin+direction*(start+(float(i)+.25+.5*jitter)*stepSize);
    float noiseValue=noise3(p*${fog ? 'vec3(.75,.4,.75)' : 'vec3(.12,.1,.12)'}+vec3(seed,.17,.41));
    ${
      fog
        ? `
    float visible=texture2D(sight,p.xz*.5+.5).r;
    float vertical=(1.-smoothstep(.15,1.,abs(p.y)+(.5-noiseValue)*.45))*(1.-smoothstep(.88,1.,abs(p.y)));
    float disk=1.-smoothstep(.88,1.,length(p.xz));
    float density=(1.-visible)*vertical*disk*(.42+.58*noiseValue);
    vec3 shade=mix(vec3(.012,.022,.042),vec3(.038,.058,.095),noiseValue*.65+(p.y*.5+.5)*.35);
    float alpha=1.-exp(-density*worldStep*.11);
    `
        : `
    float ellipsoid=1.-smoothstep(.1,1.,dot(p,p)+(.5-noiseValue)*.5);
    float filaments=smoothstep(.22,.78,noiseValue);
    float boundary=1.-smoothstep(.85,1.,max(abs(p.x),max(abs(p.y),abs(p.z))));
    float density=ellipsoid*filaments*boundary;
    vec3 shade=mix(vec3(.13,.18,.25),vec3(.31,.38,.47),noiseValue);
    float alpha=1.-exp(-density*worldStep*.045);
    `
    }
    accumulated+=transmittance*alpha*shade;
    transmittance*=1.-alpha;
    if(transmittance<.025)break;
  }
  float opacity=1.-transmittance;
  if(opacity<.002)discard;
  gl_FragColor=vec4(accumulated/max(opacity,.0001),opacity);
  #include <colorspace_fragment>
}`;
}
const fogFragment = fragment(true),
  dustFragment = fragment(false);
function linearTexture(pixels: Uint8Array, width: number, height: number) {
  const texture = new DataTexture(pixels, width, height, RGBAFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
function Volume({
  halfSize,
  center = [0, 0, 0],
  angle = 0,
  seed = 0,
  fog = false,
  sight,
  noise,
}: {
  halfSize: readonly [number, number, number];
  center?: [number, number, number];
  angle?: number;
  seed?: number;
  fog?: boolean;
  sight: DataTexture;
  noise: DataTexture;
}) {
  const mesh = useRef<Mesh>(null);
  const uniforms = useMemo(
    () => ({
      eye: { value: new Vector3() },
      halfSize: { value: new Vector3(...halfSize) },
      sight: { value: sight },
      noiseAtlas: { value: noise },
      seed: { value: seed },
    }),
    [halfSize, sight, noise, seed],
  );
  return (
    <mesh
      ref={mesh}
      position={center}
      rotation={[0, angle, 0]}
      scale={[...halfSize]}
      name={fog ? 'galaxy-fog-volume' : 'galaxy-dust-volume'}
      raycast={() => null}
      renderOrder={fog ? -1 : 0.5}
      onBeforeRender={(_renderer, _scene, camera) => {
        camera.getWorldPosition(uniforms.eye.value);
        mesh.current?.worldToLocal(uniforms.eye.value);
      }}
    >
      <boxGeometry args={[2, 2, 2]} />
      <shaderMaterial
        vertexShader={vertex}
        fragmentShader={fog ? fogFragment : dustFragment}
        uniforms={uniforms}
        side={BackSide}
        transparent
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  );
}
/** Real bounded density volumes, integrated along the view ray. No planes, billboards,
 * particles, animation timers or additional frames: the demand renderer stays idle.
 */
export default function GalaxyAtmosphere({ visibility }: { visibility: ReadonlySet<number> }) {
  const sight = useMemo(() => linearTexture(galaxyFogPixels(visibility), 384, 384), [visibility]);
  const noise = useMemo(() => linearTexture(galaxyVolumeNoise(), NOISE_WIDTH, NOISE_HEIGHT), []);
  useEffect(() => () => sight.dispose(), [sight]);
  useEffect(() => () => noise.dispose(), [noise]);
  return (
    <group name="galaxy-atmosphere-volumes">
      <Volume fog halfSize={FOG_HALF_SIZE} sight={sight} noise={noise} />
      {DUST_VOLUMES.map((cloud, i) => (
        <Volume key={i} {...cloud} sight={sight} noise={noise} />
      ))}
    </group>
  );
}
