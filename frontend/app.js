import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.161.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/controls/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101a2a);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2000);
camera.position.set(42, 34, 42);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 3, 0);
controls.maxPolarAngle = Math.PI * 0.49;

scene.add(new THREE.HemisphereLight(0xdceeff, 0x465264, 2.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.position.set(35, 55, 25);
sun.castShadow = true;
scene.add(sun);

const grid = new THREE.GridHelper(160, 80, 0x52647b, 0x293b50);
grid.position.y = -0.03;
scene.add(grid);
const axes = new THREE.AxesHelper(5);
axes.position.set(-0.02, 0, -0.02);
scene.add(axes);

const modelGroup = new THREE.Group();
scene.add(modelGroup);
let roofType = 'gable';
let photoUrls = [];

const wallMat = new THREE.MeshStandardMaterial({ color: 0xcbd5df, roughness: 0.82 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0x278d78, roughness: 0.65, side: THREE.DoubleSide });
const trimMat = new THREE.MeshStandardMaterial({ color: 0x52657a, roughness: 0.8 });

function addMesh(geometry, material, x=0, y=0, z=0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x,y,z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  modelGroup.add(mesh);
  return mesh;
}
function addRoofPlane(points) {
  const vertices = new Float32Array(points.flat());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.computeVertexNormals();
  addMesh(geometry, roofMat);
}
function clearModel() {
  while (modelGroup.children.length) {
    const obj = modelGroup.children.pop();
    obj.geometry?.dispose();
  }
}
function buildModel() {
  clearModel();
  const L = Math.max(2, Number($('length').value) || 30);
  const W = Math.max(2, Number($('width').value) || 15);
  const H = Math.max(2, Number($('height').value) || 6);
  const pitch = Number($('pitch').value) || 0;
  const rad = THREE.MathUtils.degToRad(pitch);
  const halfL = L/2, halfW = W/2;
  const rise = Math.tan(rad) * (roofType === 'gable' || roofType === 'hip' ? halfW : W);
  const roofY = H + 0.18;

  addMesh(new THREE.BoxGeometry(L, H, W), wallMat, 0, H/2, 0);
  const eaveGeo = new THREE.BoxGeometry(L + 0.35, 0.16, W + 0.35);
  addMesh(eaveGeo, trimMat, 0, H + 0.02, 0);

  if (roofType === 'flat') {
    addMesh(new THREE.BoxGeometry(L + 0.5, 0.22, W + 0.5), roofMat, 0, roofY, 0);
  } else if (roofType === 'mono') {
    const roof = addMesh(new THREE.PlaneGeometry(L + 0.5, W + 0.5), roofMat);
    roof.rotation.x = -Math.PI/2;
    roof.rotation.z = -rad;
    roof.position.set(0, roofY + rise/2, 0);
    roof.scale.set(1, Math.sqrt(1 + (rise/W)**2), 1);
  } else if (roofType === 'gable') {
    const ridgeY = roofY + rise;
    addRoofPlane([[-halfL,roofY,-halfW],[halfL,roofY,-halfW],[halfL,ridgeY,0],[-halfL,ridgeY,0]]);
    addRoofPlane([[-halfL,ridgeY,0],[halfL,ridgeY,0],[halfL,roofY,halfW],[-halfL,roofY,halfW]]);
    const triGeo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      -halfL,roofY,-halfW, -halfL,roofY,halfW, -halfL,ridgeY,0,
      halfL,roofY,-halfW, halfL,ridgeY,0, halfL,roofY,halfW
    ]);
    triGeo.setAttribute('position', new THREE.BufferAttribute(verts,3));
    triGeo.setIndex([0,1,2,3,4,5]); triGeo.computeVertexNormals();
    addMesh(triGeo, wallMat);
  } else if (roofType === 'hip') {
    const ridgeHalf = halfL * 0.45;
    const ridgeY = roofY + rise;
    addRoofPlane([[-ridgeHalf,ridgeY,0],[ridgeHalf,ridgeY,0],[halfL,roofY,halfW],[-halfL,roofY,halfW]]);
    addRoofPlane([[-halfL,roofY,-halfW],[halfL,roofY,-halfW],[ridgeHalf,ridgeY,0],[-ridgeHalf,ridgeY,0]]);
    addRoofPlane([[-halfL,roofY,-halfW],[-ridgeHalf,ridgeY,0],[-ridgeHalf,ridgeY,0],[-halfL,roofY,halfW]]);
    addRoofPlane([[halfL,roofY,-halfW],[halfL,roofY,halfW],[ridgeHalf,ridgeY,0],[ridgeHalf,ridgeY,0]]);
  }

  const edge = new THREE.EdgesGeometry(new THREE.BoxGeometry(L+0.5,0.02,W+0.5));
  const line = new THREE.LineSegments(edge, new THREE.LineBasicMaterial({color:0x9ab4c9}));
  line.position.y = roofY + (roofType === 'flat' ? 0.12 : 0.01);
  modelGroup.add(line);

  $('floorArea').textContent = (L*W).toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' m²';
  let roofArea = L*W;
  if (roofType === 'gable') roofArea = 2 * L * Math.sqrt(halfW**2 + rise**2);
  if (roofType === 'mono') roofArea = L * Math.sqrt(W**2 + rise**2);
  if (roofType === 'hip') roofArea = L*W * Math.sqrt(1 + (rise/Math.max(halfW,1))**2) * 0.92;
  $('roofArea').textContent = roofArea.toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' m²';
  $('roofSummary').textContent = ({flat:'Mái bằng',mono:'Mái 1 dốc',gable:'Mái 2 dốc',hip:'Mái 4 dốc'})[roofType];
  $('pitchSummary').textContent = pitch + '°';
  $('pitchValue').textContent = pitch + '°';
  $('modelStatus').textContent = ' · ' + $('roofSummary').textContent;
  $('objectTitle').textContent = $('projectName').value || 'Khối nhà';
}

function resize() {
  const width = viewport.clientWidth || 1;
  const height = viewport.clientHeight || 1;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
new ResizeObserver(resize).observe(viewport);
resize();

$('resetBtn').addEventListener('click', buildModel);
['length','width','height','pitch','projectName'].forEach(id => $(id).addEventListener('change', buildModel));
$('pitch').addEventListener('input', buildModel);
document.querySelectorAll('.roof-option').forEach(btn => btn.addEventListener('click', () => {
  roofType = btn.dataset.roof;
  document.querySelectorAll('.roof-option').forEach(b => b.classList.toggle('selected', b===btn));
  buildModel();
}));
$('topView').addEventListener('click', () => { camera.position.set(0,70,0.01); controls.target.set(0,3,0); });
$('frontView').addEventListener('click', () => { camera.position.set(0,12,75); controls.target.set(0,3,0); });
$('isoView').addEventListener('click', () => { camera.position.set(42,34,42); controls.target.set(0,3,0); });
$('gridToggle').addEventListener('click', () => {
  grid.visible = !grid.visible; axes.visible = grid.visible;
  $('gridToggle').classList.toggle('active', grid.visible);
});

$('photoInput').addEventListener('change', (event) => {
  for (const file of event.target.files) {
    const url = URL.createObjectURL(file); photoUrls.push(url);
    const img = document.createElement('img'); img.src = url; img.alt = file.name;
    $('photoList').appendChild(img);
  }
});

function currentProject() {
  return {
    name: $('projectName').value,
    dimensions: { length_m:Number($('length').value), width_m:Number($('width').value), wall_height_m:Number($('height').value) },
    roof: { type:roofType, pitch_deg:Number($('pitch').value) },
    note: 'Phase 1 conceptual massing. Photo files are reference-only and are not embedded in this JSON.'
  };
}
$('saveBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(currentProject(),null,2)], {type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = ( $('projectName').value || 'solar-3d-project').replace(/[^a-z0-9-_]/gi,'_') + '.json'; a.click();
  URL.revokeObjectURL(a.href);
});
$('loadInput').addEventListener('change', async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const project = JSON.parse(await file.text());
    $('projectName').value = project.name || 'Công trình mới';
    $('length').value = project.dimensions?.length_m ?? 30;
    $('width').value = project.dimensions?.width_m ?? 15;
    $('height').value = project.dimensions?.wall_height_m ?? 6;
    $('pitch').value = project.roof?.pitch_deg ?? 10;
    roofType = project.roof?.type || 'gable';
    document.querySelectorAll('.roof-option').forEach(b => b.classList.toggle('selected',b.dataset.roof===roofType));
    buildModel();
  } catch { alert('Không đọc được file JSON dự án.'); }
});

buildModel();
$('loadingNote')?.remove();
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene,camera); }
animate();
