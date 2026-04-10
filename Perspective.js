/* ===================== IMPORTS ===================== */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.112.1/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.112.1/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.112.1/examples/jsm/loaders/GLTFLoader.js';
import { SkeletonUtils } from 'https://cdn.jsdelivr.net/npm/three@0.112.1/examples/jsm/utils/SkeletonUtils.js';
import { GUI } from 'https://cdn.jsdelivr.net/npm/dat.gui@0.7.9/build/dat.gui.module.js';

/* ===================== CONSTANTS ===================== */
 
const AGENT_RADIUS = 0.6;
const WORLD_BOUNDARY = 30;

/* ===================== PARAMS ===================== */

const params = {
  numAgents: 100,
  maxSpeed: 2,
  wanderRadius: 2,
  wanderDistance: 3,
  wanderJitter: 0.03
};
window.onload = () => {
  document.getElementById('toggleCamBtn')
    .addEventListener('click', toggleCameraView);

  // 🔁 Automatically switch every 60 seconds
  setInterval(toggleCameraView, 60000);
};


/* ===================== SCENE ===================== */
function toggleCameraView() {
  if (isAgentView) {
    // Switch to free/original camera
    if (cameraRig) cameraRig.remove(camera);  // detach camera from agent
    camera.position.copy(freeCameraPosition);
    camera.rotation.copy(freeCameraRotation);
    controls.enabled = true;
    isAgentView = false;
  } else {
    // Switch to agent view
    if (followedAgent && cameraRig) {
      camera.position.set(0, 2, -6);
      camera.rotation.set(0, 0, 0);
      cameraRig.add(camera);   // attach camera to agentRig
      controls.enabled = false;
      isAgentView = true;
    }
  }
}


const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeefafa);

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
camera.position.set(0, 6, 20);

let isAgentView = true; // true = following agent, false = free camera
const freeCameraPosition = camera.position.clone();
const freeCameraRotation = camera.rotation.clone();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

/* ===================== LIGHTS ===================== */

scene.add(new THREE.AmbientLight(0xb7c2c2, 0.8));

const dirLight = new THREE.DirectionalLight(0xeefafa, 1);
dirLight.position.set(10, 10, 10);
dirLight.castShadow = true;
scene.add(dirLight);

/* ===================== GROUND ===================== */

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ transparent: true, opacity: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

/* ===================== CONTROLS ===================== */

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

/* ===================== UTILS ===================== */

const clock = new THREE.Clock();

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* ===================== AGENT CLASS ===================== */

class Agent {
  constructor(mesh, animations) {
    this.mesh = mesh;

    /* --- Animation --- */
    this.mixer = new THREE.AnimationMixer(mesh);
    this.actions = animations.map(clip => {
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat);

       action.time = Math.random() * clip.duration;

      action.play();
      return action;
    });

    /* --- Movement --- */
    this.velocity = new THREE.Vector3(
      Math.random() - 0.5,
      0,
      Math.random() - 0.5
    ).normalize().multiplyScalar(params.maxSpeed);

    this.desiredVelocity = this.velocity.clone();
    this.acceleration = 2;
  }

  wander() {
    const circleCenter = this.velocity.clone()
      .normalize()
      .multiplyScalar(params.wanderDistance);

    const displacement = new THREE.Vector3(
      Math.random() - 0.5,
      0,
      Math.random() - 0.5
    ).normalize().multiplyScalar(params.wanderRadius);

    this.desiredVelocity
      .copy(circleCenter)
      .add(displacement)
      .setLength(params.maxSpeed);
  }

applyBoundaries() {
  const p = this.mesh.position;
const margin = 1; // start turning 1 unit before boundary

if (p.x > WORLD_BOUNDARY - margin) this.velocity.x -= (p.x - (WORLD_BOUNDARY - margin)) * 0.1;
if (p.x < -WORLD_BOUNDARY + margin) this.velocity.x += (-WORLD_BOUNDARY + margin - p.x) * 0.1;
if (p.z > WORLD_BOUNDARY - margin) this.velocity.z -= (p.z - (WORLD_BOUNDARY - margin)) * 0.1;
if (p.z < -WORLD_BOUNDARY + margin) this.velocity.z += (-WORLD_BOUNDARY + margin - p.z) * 0.1;

}


  update(delta) {
    this.velocity.lerp(this.desiredVelocity, delta * this.acceleration);
    this.mesh.position.addScaledVector(this.velocity, delta);

    this.applyBoundaries();

    if (this.velocity.lengthSq() > 0.001) {
      const dir = this.velocity.clone().normalize();
      const targetRot = Math.atan2(dir.x, dir.z) + Math.PI;
      this.mesh.rotation.y = lerpAngle(
        this.mesh.rotation.y,
        targetRot,
        delta * 2
      );
    }

    this.mixer.update(delta);
  }

  resolveCollision(other) {
    const delta = this.mesh.position.clone().sub(other.mesh.position);
    const dist = delta.length();
    const minDist = AGENT_RADIUS * 2;

    if (dist === 0 || dist >= minDist) return;

    const normal = delta.normalize();
    const overlap = minDist - dist;

    this.mesh.position.addScaledVector(normal, overlap * 0.5);
    other.mesh.position.addScaledVector(normal, -overlap * 0.5);

    this.velocity.addScaledVector(normal, 0.3);
    other.velocity.addScaledVector(normal, -0.3);
  }
}

/* ===================== AGENT MANAGEMENT ===================== */

const agents = [];
let baseModel, baseAnimations;
let cameraRig = null;
let followedAgent = null;

function spawnAgent() {
  const clone = SkeletonUtils.clone(baseModel);
  clone.position.set(
    (Math.random() - 0.5) * 40,
    0,
    (Math.random() - 0.5) * 40
  );

  clone.traverse(m => m.isMesh && (m.castShadow = true));
  scene.add(clone);

  const agent = new Agent(clone, baseAnimations);
  agents.push(agent);

  if (!followedAgent) attachCamera(agent);
}

function attachCamera(agent) {
  followedAgent = agent;

  cameraRig = new THREE.Object3D();
  cameraRig.position.set(0, 4, 0);
  agent.mesh.add(cameraRig);

  camera.position.set(0, 2, -6);
  cameraRig.add(camera);

  controls.enabled = false;
}

/* ===================== LOAD MODEL ===================== */

const loader = new GLTFLoader();
loader.load('./Clothed.glb', gltf => {
  baseModel = gltf.scene;
  baseAnimations = gltf.animations;
  baseModel.scale.setScalar(0.5);

  for (let i = 0; i < params.numAgents; i++) {
    spawnAgent();
  }
});

/* ===================== GUI ===================== */



/* ===================== LOOP ===================== */

function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();

  agents.forEach(a => {
    a.wander();
    a.update(delta);
  });

  for (let i = 0; i < agents.length; i++) {
    for (let j = i + 1; j < agents.length; j++) {
      agents[i].resolveCollision(agents[j]);
    }
  }

  if (cameraRig && followedAgent) {
    cameraRig.rotation.y = lerpAngle(
      cameraRig.rotation.y,
      followedAgent.mesh.rotation.y,
      0.1
    );
  }

  renderer.render(scene, camera);
}

animate();


//some of the model still walking through one another 
//edit the animation and add different speeds 
//smooth model and add material
//world aesthetics 