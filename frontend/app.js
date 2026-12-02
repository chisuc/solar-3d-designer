import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.161.0/+esm';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/controls/OrbitControls.js/+esm';

const $ = (id) => document.getElementById(id);
const mm = (id, fallback=0) => (Number($(id)?.value) || fallback) / 1000;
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
controls.enableDamping = false;
controls.dampingFactor = 0;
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
let pvPanelGroup = new THREE.Group();
let pvMountingGroup = new THREE.Group();
let purlinGuideGroup = new THREE.Group();
let purlinGuidesVisible = false;
let pvPanelsVisible = true;
let materialSummarySnapshot = null;
let roofType = 'gable';
let photoUrls = [];
let siteObjects = [];
let pvPanels = [];
let selectedPvId = null;
let pvMoveMode = false;
const pvPanelMat = new THREE.MeshStandardMaterial({color:0x173d68,metalness:.35,roughness:.32});
const pvSelectedMat = new THREE.MeshStandardMaterial({color:0x2ca9a0,metalness:.25,roughness:.3,emissive:0x123b35});
const pvHoverMat = new THREE.MeshStandardMaterial({color:0x3d9ac4,metalness:.25,roughness:.3,emissive:0x102b3b});
let pvHoverEnabled = false;
let hoveredPvId = null;
let sketchMode = false;
let quickTumPlacement = false;
let sketchPoints = [];
let sketchClosed = false;
let orthoEnabled = false;
let snapEnabled = true;
let lastSketchPointer = null;
let measureMode = false;
let measureStartPoint = null;
let measureLine = null;
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const sketchGroup = new THREE.Group(); scene.add(sketchGroup);
const objectMat = new THREE.MeshStandardMaterial({ color: 0xd29a58, roughness: 0.72 });

const wallMat = new THREE.MeshStandardMaterial({ color: 0xcbd5df, roughness: 0.82, side: THREE.DoubleSide });
const roofMat = new THREE.MeshStandardMaterial({ color: 0x438f83, metalness: 0.04, roughness: 0.94, side: THREE.DoubleSide });
const trimMat = new THREE.MeshStandardMaterial({ color: 0x52657a, roughness: 0.8 });
const purlinMat = new THREE.MeshStandardMaterial({ color: 0x9aa9b8, metalness: 0.62, roughness: 0.38 });
const pvRailMat = new THREE.MeshStandardMaterial({color:0x8fa6b8,metalness:.78,roughness:.28});
const pvBracketMat = new THREE.MeshStandardMaterial({color:0xd7a85d,metalness:.65,roughness:.32});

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
  const indices = [];
  for (let i = 1; i < points.length - 1; i++) indices.push(0, i, i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const roofMesh = addMesh(geometry, roofMat);
  roofMesh.receiveShadow = false;
  roofMesh.userData.isRoofSurface = true;
  roofMesh.userData.roofOutline = points.map(p => new THREE.Vector3(p[0],p[1],p[2]));
}
function clearModel() {
  while (modelGroup.children.length) {
    const obj = modelGroup.children[0];
    modelGroup.remove(obj);
    obj.geometry?.dispose();
    if (obj.material && ![wallMat,roofMat,trimMat,purlinMat,objectMat,pvPanelMat,pvSelectedMat,pvHoverMat,pvRailMat,pvBracketMat].includes(obj.material)) {
      if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
      else obj.material.dispose();
    }
  }
}
function fitCamera(L, W, H, rise) {
  const center = new THREE.Vector3(0, (H + rise * 0.45) / 2, 0);
  const radius = Math.sqrt(L * L + W * W + (H + rise) ** 2) / 2;
  const distance = Math.max(18, radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.12);
  const direction = new THREE.Vector3(1, 0.78, 1).normalize();
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.near = Math.max(0.1, distance / 1000);
  camera.far = Math.max(2000, distance * 10);
  camera.updateProjectionMatrix();
  controls.minDistance = Math.max(4, radius * 0.25);
  controls.maxDistance = distance * 4;
  controls.update();
}
function roofHeightAt(x, z, L, W, roofY, rise) {
  const hx = L / 2, hz = W / 2;
  if (roofType === 'flat') return roofY + 0.11;
  if (roofType === 'mono') return roofY + THREE.MathUtils.clamp((z + hz) / W, 0, 1) * rise;
  if (roofType === 'gable') return roofY + rise * (1 - THREE.MathUtils.clamp(Math.abs(z) / hz, 0, 1));
  const ridgeHalf = Math.max(0, (L - W) / 2);
  const endDepth = Math.max(hx - ridgeHalf, 0.001);
  const across = 1 - THREE.MathUtils.clamp(Math.abs(z) / hz, 0, 1);
  const along = Math.abs(x) <= ridgeHalf ? 1 : 1 - THREE.MathUtils.clamp((Math.abs(x) - ridgeHalf) / endDepth, 0, 1);
  return roofY + rise * Math.min(across, along);
}
function addPurlinProfile(length, width, height, thickness, profile) {
  const group = new THREE.Group();
  const t = Math.min(thickness, width * 0.45, height * 0.45);
  const addBar = (w, h, x=0, y=0) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, length), purlinMat);
    bar.position.set(x, y, 0);
    bar.castShadow = true; bar.receiveShadow = true; group.add(bar);
  };
  if (profile === 'Hộp') {
    addBar(width, t, 0, height/2-t/2);
    addBar(width, t, 0, -height/2+t/2);
    const webH = Math.max(0.01, height - 2*t);
    addBar(t, webH, -width/2+t/2, 0);
    addBar(t, webH, width/2-t/2, 0);
  } else if (profile === 'C') {
    addBar(width, t, 0, -height/2+t/2);
    addBar(t, height, -width/2+t/2, 0);
    addBar(t, height, width/2-t/2, 0);
  } else {
    addBar(width, t, 0, -height/2+t/2);
    addBar(t, height-2*t, -width/2+t/2, 0);
    addBar(width, t, 0, height/2-t/2);
  }
  return group;
}
function addPurlinRun(points, width, height, thickness, profile) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i+1];
    const direction = new THREE.Vector3().subVectors(b, a);
    const length = direction.length();
    if (length < 0.001) continue;
    const member = addPurlinProfile(length, width, height, thickness, profile);
    member.position.copy(a).add(b).multiplyScalar(0.5);
    member.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), direction.normalize());
    modelGroup.add(member);
  }
}
function buildPurlins(L, W, roofY, rise) {
  if (!$('purlinEnabled').checked) return { count: 0, length: 0 };
  const direction = $('purlinDirection').value;
  const spacing = Math.max(0.2, mm('purlinSpacing', 1200));
  const width = 0.03;       // 30 mm
  const height = 0.06;      // 60 mm
  const thickness = 0.0014; // 1.4 mm
  const offset = 0.03;       // 30 mm below roof surface
  const profile = 'Hộp';
  const halfL = L/2, halfW = W/2;
  const span = direction === 'width' ? L : W;
  const run = direction === 'width' ? W : L;
  const positions = [];
  for (let p = -span/2; p < span/2 - 0.001; p += spacing) positions.push(p);
  if (!positions.length || Math.abs(positions[positions.length-1] - span/2) > 0.05) positions.push(span/2);
  let totalLength = 0;
  for (const p of positions) {
    const points = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const q = -run/2 + run * i / steps;
      const x = direction === 'width' ? p : q;
      const z = direction === 'width' ? q : p;
      const y = roofHeightAt(x, z, L, W, roofY, rise) - offset - height/2;
      points.push(new THREE.Vector3(x, y, z));
    }
    // Guide lines are a visual overlay on the OUTSIDE roof face, not the
    // structural purlin elevation (which intentionally sits below the roof).
    // Recompute their Y from the roof surface so the red guides remain visible
    // for mono, gable and hip roofs regardless of the purlin section height.
    const guidePoints=[];
    for(let i=0;i<=steps;i++){
      const q=-run/2+run*i/steps;
      const x=direction==='width'?p:q;
      const z=direction==='width'?q:p;
      const surfaceY=roofHeightAt(x,z,L,W,roofY,rise);
      guidePoints.push(new THREE.Vector3(x,surfaceY+0.012,z));
    }
    const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints(guidePoints),new THREE.LineBasicMaterial({color:0xff3434,depthTest:false}));
    guide.userData.isPurlinGuide=true;
    purlinGuideGroup.add(guide);
    totalLength += run;
  }
  return { count: positions.length, length: totalLength };
}

function addMonoBuilding(L, W, H, rise) {
  const x=L/2, z=W/2;
  const v=[
    -x,0,-z, x,0,-z, x,0,z, -x,0,z,
    -x,H,-z, x,H,-z, x,H+rise,z, -x,H+rise,z
  ];
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
  g.setIndex([
    0,2,1, 0,3,2,
    0,1,5, 0,5,4,
    1,2,6, 1,6,5,
    2,3,7, 2,7,6,
    3,0,4, 3,4,7
  ]);
  g.computeVertexNormals();
  addMesh(g,wallMat);
}
function addExtrudedFootprint(item,L,W,H,rise) {
  const pts=item.footprint || [];
  if(pts.length<3) return;
  const contour=pts.map(p=>new THREE.Vector2(p.x,p.z));
  const triangles=THREE.ShapeUtils.triangulateShape(contour,[]);
  const vertices=[];
  const push=(x,y,z)=>vertices.push(x,y,z);
  const baseY=pts.map(p=>Number.isFinite(p.y)?p.y:roofHeightAt(p.x,p.z,L,W,H,rise));
  for(let i=0;i<pts.length;i++) push(pts[i].x,baseY[i],pts[i].z);
  for(let i=0;i<pts.length;i++) push(pts[i].x,baseY[i]+item.height,pts[i].z);
  const n=pts.length, indices=[];
  for(const tri of triangles){indices.push(tri[0],tri[1],tri[2]);indices.push(tri[0]+n,tri[2]+n,tri[1]+n);}
  for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,j,j+n,i,j+n,i+n);}
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
  const mesh=addMesh(geo,new THREE.MeshStandardMaterial({color:0xd29a58,roughness:.72,side:THREE.DoubleSide}));
  mesh.userData.siteObjectId=item.id;
}
function roofNormalAt(x,z,L,W,roofY,rise) {
  const e=0.02;
  const dx=(roofHeightAt(x+e,z,L,W,roofY,rise)-roofHeightAt(x-e,z,L,W,roofY,rise))/(2*e);
  const dz=(roofHeightAt(x,z+e,L,W,roofY,rise)-roofHeightAt(x,z-e,L,W,roofY,rise))/(2*e);
  return new THREE.Vector3(-dx,1,-dz).normalize();
}
function pointInsideObstacle(x,z,item) {
  if(item.footprint?.length>=3){
    let inside=false;const pts=item.footprint;
    for(let i=0,j=pts.length-1;i<pts.length;j=i++){
      const a=pts[i],b=pts[j];
      if(((a.z>z)!==(b.z>z))&&(x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x))inside=!inside;
    }
    return inside;
  }
  return Math.abs(x-(item.x||0))<(item.width||0)/2 && Math.abs(z-(item.z||0))<(item.length||0)/2;
}
function pvCandidateValid(x,z,spanX,spanZ,L,W,roofY,rise) {
  const corners=[[-spanX/2,-spanZ/2],[spanX/2,-spanZ/2],[spanX/2,spanZ/2],[-spanX/2,spanZ/2]];
  for(const [dx,dz] of corners){
    const px=x+dx,pz=z+dz;
    if(Math.abs(px)>L/2-0.12||Math.abs(pz)>W/2-0.12)return false;
    if(roofType==='gable' && (Math.abs(pz)<0.025 || Math.sign(pz)!==Math.sign(z||1)))return false;
    if(roofType==='hip'){
      const ridgeHalf=Math.max(0,(L-W)/2),endDepth=Math.max(L/2-ridgeHalf,.001);
      if(Math.abs(pz)/(W/2)+Math.max(0,Math.abs(px)-ridgeHalf)/endDepth>1.0)return false;
    }
  }
  const samples=[[x,z],[x-spanX/2,z-spanZ/2],[x+spanX/2,z-spanZ/2],[x+spanX/2,z+spanZ/2],[x-spanX/2,z+spanZ/2]];
  for(const item of siteObjects)for(const [sx,sz] of samples)if(pointInsideObstacle(sx,sz,item))return false;
  for(const other of pvPanels){
    if(other.id===selectedPvId)continue;
    const ox=other.spanX??(other.rotated?other.length:other.width),oz=other.spanZ??(other.rotated?other.width:other.length);
    if(Math.abs(x-other.x)<(spanX+ox)/2-0.001 && Math.abs(z-other.z)<(spanZ+oz)/2-0.001)return false;
  }
  return true;
}
function panelQuaternion(panel,x=panel.x,z=panel.z){
  const L=mm('length',30000),W=mm('width',15000),H=mm('height',6000);
  const rise=Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value)||0))*(roofType==='gable'||roofType==='hip'?W/2:W);
  const roofY=roofType==='mono'?H:H+.18;
  const normal=roofNormalAt(x,z,L,W,roofY,rise);
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
  if(panel.rotated)q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2));
  return q;
}
function makePvPanel(panel) {
  const L=mm('length',30000),W=mm('width',15000),H=mm('height',6000);
  const rise=Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value)||0))*(roofType==='gable'||roofType==='hip'?W/2:W);
  const roofY=roofType==='mono'?H:H+.18;
  const normal=roofNormalAt(panel.x,panel.z,L,W,roofY,rise);
  const panelCenter=new THREE.Vector3(panel.x,roofHeightAt(panel.x,panel.z,L,W,roofY,rise),panel.z).addScaledVector(normal,.0905);
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(panel.width,.045,panel.length),panel.id===selectedPvId?pvSelectedMat:pvPanelMat);
  mesh.position.copy(panelCenter);mesh.quaternion.copy(panelQuaternion(panel));
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.pvPanelId=panel.id;
  pvPanelGroup.add(mesh);panel.mesh=mesh;
}
function buildPvMounting(){
  const mode=$('pvMounting')?.value||'zrail';
  const railStock=Math.max(1,mm('pvRailLength',4200));
  const L=mm('length',30000),W=mm('width',15000),H=mm('height',6000);
  const rise=Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value)||0))*(roofType==='gable'||roofType==='hip'?W/2:W);
  const roofY=roofType==='mono'?H:H+.18;
  const purlinsRunZ=$('purlinDirection')?.value!=='length';
  const purlinSpan=purlinsRunZ?L:W;
  const purlinSpacing=Math.max(.2,mm('purlinSpacing',1200));
  const purlinXs=[];
  for(let v=-purlinSpan/2;v<purlinSpan/2-.001;v+=purlinSpacing)purlinXs.push(v);
  if(!purlinXs.length||Math.abs(purlinXs[purlinXs.length-1]-purlinSpan/2)>.05)purlinXs.push(purlinSpan/2);

  const addBox=(parent,sx,sy,sz,x,y,z,mat)=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat);
    m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
  };
  const addScrew=(parent,x,y,z,axis=new THREE.Vector3(0,-1,0),length=.075)=>{
    // Vít bắn tôn dài 75 mm: thân ren giản lược + đầu vít/long đền.
    const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.0035,.0035,length,8),pvBracketMat);
    shaft.position.set(x,y-length/2,z);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.clone().negate());
    shaft.castShadow=true;parent.add(shaft);
    const washer=new THREE.Mesh(new THREE.CylinderGeometry(.009,.009,.004,12),pvBracketMat);
    washer.position.set(x,y-.002,z);washer.castShadow=true;parent.add(washer);
    const head=new THREE.Mesh(new THREE.CylinderGeometry(.006,.006,.006,6),pvBracketMat);
    head.position.set(x,y+.003,z);head.castShadow=true;parent.add(head);
  };
  const roofNormal=(x,z)=>roofNormalAt(x,z,L,W,roofY,rise);
  const addRailBar=(axis,start,end,fixed)=>{
    // Rail vuông góc xà gồ, bám theo mặt phẳng nghiêng của mái/PV.
    const pointAt=value=>{
      const x=axis==='x'?value:fixed,z=axis==='x'?fixed:value,n=roofNormal(x,z);
      const railCenterOffset=.0905-.0225-.025;
      return new THREE.Vector3(x,roofHeightAt(x,z,L,W,roofY,rise),z).addScaledVector(n,railCenterOffset);
    };
    const a=pointAt(start),b=pointAt(end),mid=a.clone().add(b).multiplyScalar(.5);
    const tangent=b.clone().sub(a).normalize();
    const normal=roofNormal(mid.x,mid.z);
    const localX=new THREE.Vector3().crossVectors(normal,tangent).normalize();
    const basis=new THREE.Matrix4().makeBasis(localX,normal,tangent);
    // Tiết diện rail nhôm đùn 26 x 50 mm, thành danh nghĩa 1,4 mm.
    const profile=new THREE.Shape();
    profile.moveTo(-.013,.025);profile.lineTo(.013,.025);profile.lineTo(.013,-.025);
    profile.lineTo(-.009,-.025);profile.lineTo(-.009,-.0236);
    profile.lineTo(.0116,-.0236);profile.lineTo(.0116,.0236);
    profile.lineTo(-.013,.0236);profile.closePath();
    // ExtrudeGeometry cần chiều dài thực 3D, không phải chiều dài chiếu bằng trên trục.
    const geometry=new THREE.ExtrudeGeometry(profile,{depth:a.distanceTo(b),bevelEnabled:false,curveSegments:8});
    geometry.computeVertexNormals();
    const rail=new THREE.Mesh(geometry,pvRailMat);
    rail.position.copy(a);rail.quaternion.setFromRotationMatrix(basis);
    rail.castShadow=true;rail.receiveShadow=true;
    rail.userData.materialType='rail';rail.userData.lengthM=a.distanceTo(b);
    pvMountingGroup.add(rail);
    return rail;
  };

  if(mode==='direct'){
    // RAIL NHÔM: rail vuông góc xà gồ; mỗi tuyến dùng cây 4.200 mm,
    // đoạn dư được cắt theo chiều dài cần thiết và nối bằng bộ nối rail.
    const railLines=new Map();
    for(const p of pvPanels){
      const q=panelQuaternion(p),center= new THREE.Vector3(p.x,roofHeightAt(p.x,p.z,L,W,roofY,rise),p.z).addScaledVector(roofNormal(p.x,p.z),.0905);
      for(const side of [-1,1]){
        const localZ=side*p.length*.27;
        const a=new THREE.Vector3(-p.width/2-.025,-.075,localZ).applyQuaternion(q).add(center);
        const b=new THREE.Vector3(p.width/2+.025,-.075,localZ).applyQuaternion(q).add(center);
        const axis=Math.abs(b.x-a.x)>=Math.abs(b.z-a.z)?'x':'z';
        const fixed=axis==='x'?(a.z+b.z)/2:(a.x+b.x)/2;
        // Gom các đoạn cùng tuyến rail trong sai số 50 mm để tránh tách tuyến
        // do sai số tọa độ/độ nghiêng giữa các tấm PV.
        let line=[...railLines.values()].find(item=>item.axis===axis&&Math.abs(item.fixed-fixed)<=.05);
        if(!line){line={axis,fixed,segments:[]};railLines.set(axis+':'+railLines.size,line);}
        else line.fixed=(line.fixed+fixed)/2;
        const av=axis==='x'?a.x:a.z,bv=axis==='x'?b.x:b.z;
        line.segments.push({lo:Math.min(av,bv),hi:Math.max(av,bv)});
      }
    }
    for(const line of railLines.values()){
      const sorted=line.segments.sort((a,b)=>a.lo-b.lo),merged=[];
      // Chỉ nối các đoạn của module kề nhau; không bắc rail qua lối đi giữa các dãy.
      const maxJoinGap=Math.max(.04,mm(line.axis==='x'?'pvGapX':'pvGapZ',20)+.025);
      for(const seg of sorted){const last=merged[merged.length-1];if(last&&seg.lo<=last.hi+maxJoinGap)last.hi=Math.max(last.hi,seg.hi);else merged.push({...seg});}
      for(const run of merged){
        // Xác định toàn bộ xà gồ có thể đỡ tuyến rail: gồm xà gồ nằm dưới
        // vùng PV và xà gồ gần nhất ở hai phía. Rail phải đi qua tâm chân L
        // ít nhất 80 mm, kể cả khi chân L nằm trên xà gồ ở giữa tuyến.
        // Không đặt chân L tại xà gồ nằm sát mép mái: rail không thể vượt tâm
        // chân 80 mm nếu tâm chân đã nằm đúng trên đường biên mái.
        const usableSupports=purlinXs.filter(pos=>pos>-purlinSpan/2+.08&&pos<purlinSpan/2-.08);
        const insideSupports=usableSupports.filter(pos=>pos>=run.lo-.001&&pos<=run.hi+.001);
        const beforeSupport=usableSupports.filter(pos=>pos<run.lo-.001).at(-1);
        const afterSupport=usableSupports.find(pos=>pos>run.hi+.001);
        const runSupports=[...insideSupports,
          ...(beforeSupport!==undefined?[beforeSupport]:[]),
          ...(afterSupport!==undefined?[afterSupport]:[])
        ].sort((a,b)=>a-b).filter((v,i,a)=>i===0||Math.abs(v-a[i-1])>.001);
        const topOverhang=Math.max(0,(Number($('pvRailOverhangTop')?.value)||0)/1000);
        const bottomOverhang=Math.max(0,(Number($('pvRailOverhangBottom')?.value)||0)/1000);
        const footPastCenter=.08;
        const firstFoot=runSupports.length?runSupports[0]:run.lo;
        const lastFoot=runSupports.length?runSupports[runSupports.length-1]:run.hi;
        // Phần nhô khỏi hai cạnh dài PV được đọc trực tiếp từ ô nhập (mm).
        const railStart=Math.min(run.lo-topOverhang,firstFoot-footPastCenter);
        const railEnd=Math.max(run.hi+bottomOverhang,lastFoot+footPastCenter);
        const railMetricPoint=value=>{
          const x=line.axis==='x'?value:line.fixed,z=line.axis==='x'?line.fixed:value,n=roofNormal(x,z);
          return new THREE.Vector3(x,roofHeightAt(x,z,L,W,roofY,rise),z).addScaledVector(n,.0905-.0225-.025);
        };
        // Tính hệ số chiều dài thực theo mặt mái nghiêng. Mỗi đoạn cắt tối đa
        // đúng chiều dài cây (ví dụ 4.200 mm), không lấy chiều dài chiếu bằng.
        const metresPerAxisUnit=railMetricPoint(1).distanceTo(railMetricPoint(0));
        const stockAxisSpan=railStock/Math.max(metresPerAxisUnit,1e-9);
        const pieces=[];
        for(let start=railStart;start<railEnd-.001;){
          const end=Math.min(start+stockAxisSpan,railEnd);
          pieces.push({start,end});
          addRailBar(line.axis,start,end,line.fixed);
          if(end>=railEnd-.001)break;
          start=end;
        }
        // Bộ nối rail đặt ôm qua mối nối giữa hai thanh (không thay thế liên kết thực tế).
        for(let i=0;i<pieces.length-1;i++){
          const seam=pieces[i].end,x=line.axis==='x'?seam:line.fixed,z=line.axis==='x'?line.fixed:seam;
          const n=roofNormal(x,z);
          const center=new THREE.Vector3(x,roofHeightAt(x,z,L,W,roofY,rise),z).addScaledVector(n,.0905-.0225-.025);
          const tangent=line.axis==='x'?new THREE.Vector3(1,0,0):new THREE.Vector3(0,0,1);
          tangent.addScaledVector(n,-tangent.dot(n)).normalize();
          const localX=new THREE.Vector3().crossVectors(n,tangent).normalize();
          const basis=new THREE.Matrix4().makeBasis(localX,n,tangent);
          // Thanh nối rail 150 x 21 x 8 mm, hai lỗ cách đầu 30 mm.
          const shape=new THREE.Shape();shape.moveTo(-.0105,-.004);shape.lineTo(.0105,-.004);shape.lineTo(.0105,.004);shape.lineTo(-.0105,.004);shape.closePath();
          const connector=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.15,bevelEnabled:false}),pvBracketMat);
          connector.position.copy(center).addScaledVector(tangent,-.075);connector.quaternion.setFromRotationMatrix(basis);
          connector.castShadow=true;connector.userData.materialType='railConnector';pvMountingGroup.add(connector);
          const holeMat=new THREE.MeshBasicMaterial({color:0x253344});
          for(const d of [.03,.12]){
            const hole=new THREE.Mesh(new THREE.CylinderGeometry(.004,.004,.001,16),holeMat);
            hole.position.copy(center).addScaledVector(tangent,d-.075).addScaledVector(n,.0045);
            hole.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),n);pvMountingGroup.add(hole);
          }
        }
        // Chân L bắt xuống xà gồ; rail được cố định lên cánh đứng của chân L.
        for(const purlinPos of runSupports){
          if(purlinPos<railStart-.001||purlinPos>railEnd+.001)continue;
          {
            const x=line.axis==='x'?purlinPos:line.fixed,z=line.axis==='x'?line.fixed:purlinPos;
            const y=roofHeightAt(x,z,L,W,roofY,rise),n=roofNormal(x,z);
            const foot=new THREE.Group();
            // Chân gá L 40 x 80 x 6 mm, chiều dài đùn 40 mm.
            const shape=new THREE.Shape();
            shape.moveTo(0,0);shape.lineTo(.04,0);shape.lineTo(.04,.006);
            shape.lineTo(.006,.006);shape.lineTo(.006,.08);shape.lineTo(0,.08);shape.closePath();
            const geo=new THREE.ExtrudeGeometry(shape,{depth:.04,bevelEnabled:false});
            const bracket=new THREE.Mesh(geo,pvBracketMat);bracket.castShadow=true;foot.add(bracket);
            // Lỗ bắt bulông ở bản đế và rãnh đứng 9 x 40 mm.
            const baseHole=new THREE.Mesh(new THREE.CylinderGeometry(.004,.004,.0015,16),new THREE.MeshBasicMaterial({color:0x253344}));
            baseHole.position.set(.02,.0065,.02);foot.add(baseHole);
            const slot=new THREE.Mesh(new THREE.BoxGeometry(.009,.0008,.032),new THREE.MeshBasicMaterial({color:0x253344}));
            slot.position.set(.0068,.045,.02);foot.add(slot);
            foot.position.set(x,y-.03,z);
            foot.userData.materialType='LBracket';
            const tangent=line.axis==='x'?new THREE.Vector3(1,0,0):new THREE.Vector3(0,0,1);
            tangent.addScaledVector(n,-tangent.dot(n)).normalize();
            const localX=new THREE.Vector3().crossVectors(n,tangent).normalize();
            foot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(localX,n,tangent));
            pvMountingGroup.add(foot);
          }
        }
      }
    }
    // Kẹp biên/kẹp giữa: xác định theo cặp module thực sự kề nhau trên cùng tuyến rail.
    // Một cặp module chỉ sinh một kẹp giữa tại mỗi rail; mép ngoài chỉ sinh kẹp biên.
    const clampMat=pvBracketMat,placedClampKeys=new Set(),placedPairKeys=new Set();
    const addProfileClamp=(p,lx,lz,isMid)=>{
      const shape=new THREE.Shape();
      if(isMid){
        shape.moveTo(0,.011);shape.lineTo(.013,.011);shape.lineTo(.013,.004);
        shape.lineTo(.027,.004);shape.lineTo(.027,.011);shape.lineTo(.04,.011);
        shape.lineTo(.04,.015);shape.lineTo(.024,.015);shape.lineTo(.024,.008);
        shape.lineTo(.016,.008);shape.lineTo(.016,.015);shape.lineTo(0,.015);shape.closePath();
      }else{
        shape.moveTo(0,0);shape.lineTo(.02,0);shape.lineTo(.02,.004);
        shape.lineTo(.004,.004);shape.lineTo(.004,.035);shape.lineTo(.016,.035);
        shape.lineTo(.016,.039);shape.lineTo(0,.039);shape.closePath();
      }
      const geo=new THREE.ExtrudeGeometry(shape,{depth:isMid?.04:.05,bevelEnabled:false});
      geo.rotateY(Math.PI/2);
      const mesh=new THREE.Mesh(geo,clampMat);
      const q=panelQuaternion(p);
      mesh.position.copy(p.mesh.position).add(new THREE.Vector3(lx,-.0225,lz).applyQuaternion(q));
      mesh.quaternion.copy(q);mesh.castShadow=true;mesh.receiveShadow=true;
      mesh.userData.materialType=isMid?'midClamp':'endClamp';pvMountingGroup.add(mesh);
    };
    for(const p of pvPanels){
      const acrossAxis=p.rotated?'z':'x';
      const alongAxis=p.rotated?'x':'z';
      const acrossSpan=p.rotated?(p.spanZ??p.width):(p.spanX??p.width);
      const alongSpan=p.rotated?(p.spanX??p.length):(p.spanZ??p.length);
      const centerAcross=acrossAxis==='x'?p.x:p.z;
      const centerAlong=alongAxis==='x'?p.x:p.z;
      const gapAcross=mm(acrossAxis==='x'?'pvGapX':'pvGapZ',20);
      for(const railSide of [-1,1]){
        const railLocalZ=railSide*p.length*.27;
        for(const edgeSide of [-1,1]){
          const edgeAcross=centerAcross+edgeSide*acrossSpan/2;
          const neighbor=pvPanels.find(o=>{
            if(o.id===p.id||!!o.rotated!==!!p.rotated)return false;
            const oAcross=acrossAxis==='x'?o.x:o.z;
            const oAlong=alongAxis==='x'?o.x:o.z;
            const oAcrossSpan=p.rotated?(o.spanZ??o.width):(o.spanX??o.width);
            const oAlongSpan=p.rotated?(o.spanX??o.length):(o.spanZ??o.length);
            const railAlong=centerAlong+railSide*alongSpan*.27;
            const railIsOnNeighbor=Math.abs(railAlong-oAlong)<=oAlongSpan/2-.02;
            const neighborIsOnThisEdge=edgeSide*(oAcross-centerAcross)>0;
            const edgeGap=Math.abs(Math.abs(oAcross-centerAcross)-(acrossSpan+oAcrossSpan)/2);
            return railIsOnNeighbor&&neighborIsOnThisEdge&&Math.abs(edgeGap-gapAcross)<=.025;
          });
          const localAcross=edgeSide*(p.width/2+(neighbor?gapAcross/2:0));
          const world=new THREE.Vector3(localAcross,-.0225,railLocalZ).applyQuaternion(panelQuaternion(p)).add(p.mesh.position);
          const pointKey=Math.round(world.x*1000)+':'+Math.round(world.y*1000)+':'+Math.round(world.z*1000);
          if(neighbor){
            const pairKey=[String(p.id),String(neighbor.id)].sort().join('|')+':'+railSide;
            if(placedPairKeys.has(pairKey))continue;
            placedPairKeys.add(pairKey);
          }
          // Chặn tuyệt đối trường hợp hai lượt duyệt cùng tạo phụ kiện tại một tọa độ.
          if(placedClampKeys.has(pointKey))continue;
          placedClampKeys.add(pointKey);
          addProfileClamp(p,localAcross,railLocalZ,!!neighbor);
        }
      }
    }
  }else{
    // PAT Z theo bản vẽ: dài 200 mm, cao tổng 98 mm, cánh đáy 30 mm,
    // cánh trên 28 mm, tôn dày 2,4 mm; 4 lỗ oval 8 x 60 mm.
    const patMat=pvBracketMat;
    const holeMat=new THREE.MeshStandardMaterial({color:0x263746,metalness:.25,roughness:.75});
    const thickness=.0024,patHeight=.098,baseWidth=.030,topWidth=.028;
    const web=.0024,patLen=mm('pvPatLength',300);
    const pvUndersideOffset=.0905-.0225;
    const baseOffset=-.030;
    const makePatProfile=()=>{
      const shape=new THREE.Shape();
      shape.moveTo(0,0);shape.lineTo(baseWidth,0);shape.lineTo(baseWidth,thickness);
      shape.lineTo(web,thickness);shape.lineTo(web,patHeight-thickness);
      shape.lineTo(-topWidth,patHeight-thickness);shape.lineTo(-topWidth,patHeight);
      shape.lineTo(0,patHeight);shape.closePath();
      const geometry=new THREE.ExtrudeGeometry(shape,{depth:patLen,bevelEnabled:false,curveSegments:8});
      // Đặt tâm chiều dài Pat Z trùng với đường cạnh dài PV: mỗi đầu chia đều trong/ngoài mép pin.
      geometry.translate(0,0,-patLen/2);
      return geometry;
    };
    // Pat Z đặt tại hai cạnh dài của từng tấm PV.
    // Mỗi giao điểm giữa cạnh dài PV và đường xà gồ là một điểm đỡ.
    // Các cạnh kề nhau trong khe ghép module được gộp thành một hàng Pat Z dùng chung.
    const supportCandidates=[];
    for(const p of pvPanels){
      const longAxis=p.rotated?'x':'z';
      const edgeAxis=p.rotated?'z':'x';
      const longHalf=p.length/2;
      const shortHalf=p.width/2;
      for(const edgeSide of [-1,1]){
        const edgeValue=(edgeAxis==='x'?p.x:p.z)+edgeSide*shortHalf;
        // Hai điểm đỡ đặt đối xứng: cách đều hai đầu cạnh ngắn,
        // tại vị trí 1/4 và 3/4 chiều dài tấm PV.
        for(const alongSide of [-1,1]){
          const alongValue=(longAxis==='x'?p.x:p.z)+alongSide*longHalf*.5;
          const px=edgeAxis==='x'?edgeValue:alongValue;
          const pz=edgeAxis==='z'?edgeValue:alongValue;
          supportCandidates.push({px,pz,longAxis,edgeAxis});
        }
      }
    }
    // Gộp các điểm đỡ nằm đối diện nhau qua khe ghép module (khe thông dụng 10–30 mm).
    const mergedSupports=[];
    for(const candidate of supportCandidates){
      const match=mergedSupports.find(item=>
        item.longAxis===candidate.longAxis &&
        Math.hypot(item.px-candidate.px,item.pz-candidate.pz)<=.035
      );
      if(match){
        match.px=(match.px+candidate.px)/2;
        match.pz=(match.pz+candidate.pz)/2;
        match.count++;
      }else mergedSupports.push({...candidate,count:1});
    }
    for(const support of mergedSupports){
      const {px,pz,edgeAxis}=support;
      const roofTop=roofHeightAt(px,pz,L,W,roofY,rise);
      const normal=roofNormal(px,pz);
      // Pat Z spans across the PV long-edge line (perpendicular to that edge),
      // so half its length sits under the module and half projects outside for fixing.
      const tangent=edgeAxis==='x'?new THREE.Vector3(1,0,0):new THREE.Vector3(0,0,1);
      tangent.addScaledVector(normal,-tangent.dot(normal)).normalize();
      const localX=new THREE.Vector3().crossVectors(normal,tangent).normalize();
      const pat=new THREE.Group();
      pat.userData.materialType='patZ';
      pat.position.set(px,roofTop+baseOffset,pz);
      pat.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(localX,normal,tangent));
      const profile=new THREE.Mesh(makePatProfile(),patMat);
      profile.castShadow=true;profile.receiveShadow=true;pat.add(profile);
      // Bỏ các thanh màu xám mô phỏng rãnh oval; chỉ giữ thân Pat Z.
      // Hai vít mô phỏng liên kết cánh đáy xuống xà gồ.
      for(const z of [-patLen*.25,patLen*.25]){
        const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.0035,.0035,.075,8),patMat);
        shaft.position.set(baseWidth/2,-.0375,z);shaft.castShadow=true;pat.add(shaft);
        const washer=new THREE.Mesh(new THREE.CylinderGeometry(.009,.009,.002,16),patMat);
        washer.position.set(baseWidth/2,thickness+.001,z);pat.add(washer);
        const head=new THREE.Mesh(new THREE.CylinderGeometry(.006,.006,.005,8),patMat);
        head.position.set(baseWidth/2,thickness+.004,z);pat.add(head);
      }
      pvMountingGroup.add(pat);
    }
  }
}

function renderMaterialSummary(){
  const host=$('materialSummaryContent');if(!host)return;
  if(!materialSummarySnapshot){
    host.innerHTML='<p class="summary-empty">Chưa có bảng kê. Hoàn tất bố trí PV và chọn phương án lắp đặt, sau đó bấm <strong>Tính khối lượng</strong>.</p>';
    $('materialSummaryStatus').textContent='Chưa tính';
    return;
  }
  const s=materialSummarySnapshot;
  $('materialSummaryStatus').textContent='Đã tính · '+s.mountingLabel;
  const rows=[
    ['Tấm pin PV',s.panelCount,'tấm'],
    ...(s.mode==='direct'?[
      ['Thanh rail nhôm',s.railCount,'đoạn/cây cắt'],
      ['Tổng chiều dài rail',fmtQty(s.railLengthMm),'mm'],
      ['Bộ nối rail',s.railConnectorCount,'bộ'],
      ['Chân L',s.lBracketCount,'cái'],
      ['Kẹp biên',s.endClampCount,'cái'],
      ['Kẹp giữa',s.midClampCount,'cái']
    ]:[
      ['Pat Z',s.patCount,'cái'],
      ['Vít mô phỏng Pat Z',s.patScrewCount,'cái']
    ])
  ];
  host.innerHTML='<div class="summary-meta">Phương án: <strong>'+s.mountingLabel+'</strong><br>Kích thước PV: '+s.panelLengthMm+' × '+s.panelWidthMm+' mm</div>'+
    '<table class="material-table"><thead><tr><th>Vật tư</th><th>Số lượng</th><th>ĐVT</th></tr></thead><tbody>'+
    rows.map(r=>'<tr><td>'+r[0]+'</td><td>'+r[1]+'</td><td>'+r[2]+'</td></tr>').join('')+
    '</tbody></table><p class="summary-footnote">Kẹp biên và kẹp giữa được tính theo từng dãy PV liên tục: 4 kẹp biên ở hai đầu mỗi dãy và 2 kẹp giữa tại mỗi khe nối giữa hai tấm. Đây là bảng kê mô hình, cần đối chiếu bản vẽ thi công và quy cách vật tư trước khi đặt hàng.</p>';
}
function fmtQty(value){return Number(value).toLocaleString('vi-VN',{maximumFractionDigits:1});}
function calculateMaterialSummary(){
  if(!pvPanels.length){
    $('materialSummaryStatus').textContent='Chưa có PV';
    $('materialSummaryContent').innerHTML='<p class="summary-empty">Bạn cần bố trí tấm PV trước khi tính khối lượng.</p>';
    return;
  }
  const counts={railCount:0,railLengthM:0,railConnectorCount:0,lBracketCount:0,endClampCount:0,midClampCount:0,patCount:0};
  pvMountingGroup.traverse(obj=>{
    const type=obj.userData?.materialType;
    if(type==='rail'){counts.railCount++;counts.railLengthM+=obj.userData.lengthM||0;}
    else if(type==='railConnector')counts.railConnectorCount++;
    else if(type==='LBracket')counts.lBracketCount++;
    else if(type==='endClamp')counts.endClampCount++;
    else if(type==='midClamp')counts.midClampCount++;
    else if(type==='patZ')counts.patCount++;
  });
  // Kẹp được đếm trực tiếp từ đúng các mesh đã dựng trong mô hình 3D,
  // tránh một thuật toán BOM khác với thuật toán đặt kẹp.
  const direct=$('pvMounting').value==='direct';
  materialSummarySnapshot={
    mode:direct?'direct':'zrail',
    mountingLabel:direct?'Rail nhôm':'Pat Z',
    panelCount:pvPanels.length,
    panelLengthMm:Number($('pvLength').value)||0,
    panelWidthMm:Number($('pvWidth').value)||0,
    railLengthMm:Math.round(counts.railLengthM*1000),
    ...counts,
    patScrewCount:counts.patCount*2
  };
  renderMaterialSummary();
}

function refreshPvStats(){
  $('pvPlacedCount').textContent=pvPanels.length.toLocaleString('vi-VN');
  const area=pvPanels.reduce((sum,p)=>sum+p.width*p.length,0);
  $('pvTotalArea').textContent=area.toLocaleString('vi-VN',{maximumFractionDigits:2})+' m²';
  $('pvEditStatus').textContent=selectedPvId==null?'Nhấp vào một tấm pin để chọn.':('Đã chọn tấm pin '+(pvPanels.findIndex(p=>p.id===selectedPvId)+1)+'. Bạn có thể di chuyển hoặc xóa.');
  $('cancelMovePv').disabled=!pvMoveMode;
}
function generatePvCandidates(rotated,L,W,roofY,rise,panelL,panelW,gapX,gapZ,aisleMode='even',aisleGap=.3){
  const spanX=rotated?panelL:panelW,spanZ=rotated?panelW:panelL;
  // Với mái 2 dốc, chỉ bố trí trên một mặt mái (+Z) trong một lượt.
  // Không được coi hai mặt mái là một mặt phẳng chữ nhật rồi chia PV qua sống mái.
  const singleGableFace=roofType==='gable';
  const faceWidth=singleGableFace?W/2:W;
  const railMode=$('pvMounting')?.value==='direct';
  const requestedOverhang=Math.max(0,Number($('pvRailOverhangTop')?.value)||0,Number($('pvRailOverhangBottom')?.value)||0)/1000;
  const edge=railMode?Math.max(.02,requestedOverhang+.02):.15;
  const rows=Math.max(0,Math.floor((faceWidth-2*edge+gapZ)/(spanZ+gapZ)));
  if(!rows)return [];
  // Rail nhôm: chừa lối đi theo các dãy pin dọc trục X.
  // "even": khoảng lối đi lặp giữa từng dãy; "paired": hai dãy kề nhau rồi mới chừa lối đi.
  const usableX=L-2*edge;
  // Khe ghép module (gapX) luôn được giữ nguyên giữa mọi tấm liền kề.
  // Lối đi (aisleGap) là một khoảng riêng, chỉ chèn tại ranh giới cụm:
  // "Cách đều" = một lối đi ở giữa mảng; "Kề nhau" = sau mỗi 2 cột PV.
  const aisleCountFor = count => aisleMode==='paired'
    ? Math.floor((count-1)/2)
    : (aisleMode==='even' && count>1 ? 1 : 0);
  let cols=0,totalX=0;
  for(let count=1;count<=Math.ceil(usableX/spanX)+1;count++){
    const required=count*spanX+(count-1)*gapX+aisleCountFor(count)*aisleGap;
    if(required>usableX+.000001)break;
    cols=count;totalX=required;
  }
  if(!cols)return [];
  const xOffsets=[];let cursor=0;
  for(let col=0;col<cols;col++){
    xOffsets.push(cursor+spanX/2);
    cursor+=spanX;
    if(col<cols-1){
      cursor+=gapX;
      const isAisle=aisleMode==='paired'
        ? (col+1)%2===0
        : (aisleMode==='even' && col===Math.floor(cols/2)-1);
      if(isAisle)cursor+=aisleGap;
    }
  }
  // Căn mảng về một đầu mái để rail nhô đúng giá trị người dùng nhập,
  // thay vì luôn căn giữa khiến hai đầu rail không theo mép mái.
  const railAxis=rotated?'z':'x';
  const startX=railMode&&railAxis==='x'
    ? -L/2+edge-spanX/2
    : -cursor/2;
  const startZ=(singleGableFace||(railMode&&railAxis==='z'))
    ? W/2-edge-spanZ/2-(rows-1)*(spanZ+gapZ)
    : -(rows*spanZ+(rows-1)*gapZ)/2;
  const result=[];
  // Duyệt theo cột trước, từ đầu mái lên cuối mái. Khi người dùng nhập
  // số lượng nhỏ (ví dụ 3 tấm), hệ thống ưu tiên xếp thành một cột liên tục
  // thay vì trải ngang thành một hàng như cách duyệt row-major trước đây.
  for(let col=0;col<cols;col++)for(let r=0;r<rows;r++){
    const x=startX+xOffsets[col],z=startZ+spanZ/2+r*(spanZ+gapZ);
    if(pvCandidateValid(x,z,spanX,spanZ,L,W,roofY,rise))result.push({x,z,width:panelW,length:panelL,spanX,spanZ,rotated,id:Date.now()+Math.random()});
  }
  return result;
}
function orientPvPanelsToMounting(){
  const purlinAxis = $('purlinDirection')?.value === 'length' ? 'x' : 'z';
  const shortEdgeAxis = $('pvMounting')?.value === 'zrail'
    ? purlinAxis
    : (purlinAxis === 'x' ? 'z' : 'x');
  const rotated = shortEdgeAxis === 'z';
  for(const p of pvPanels){
    p.rotated=rotated;
    p.spanX=rotated?p.length:p.width;
    p.spanZ=rotated?p.width:p.length;
  }
}
function placePvPanels(){
  pvPanels.forEach(p=>{if(p.mesh){p.mesh.parent?.remove(p.mesh);p.mesh.geometry?.dispose();}});
  pvPanels=[];selectedPvId=null;
  const L=mm('length',30000),W=mm('width',15000),H=mm('height',6000);
  const rise=Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value)||0))*(roofType==='gable'||roofType==='hip'?W/2:W);
  const roofY=roofType==='mono'?H:H+.18,panelL=mm('pvLength',2382),panelW=mm('pvWidth',1134),gapX=mm('pvGapX',20),gapZ=mm('pvGapZ',20);
  const target=$('pvMode').value==='count'?Math.max(1,Number($('pvCount').value)||1):Infinity;
  // Xác định theo HƯỚNG XÀ GỒ, tuyệt đối không gán cố định theo trục nhà:
  // purlinRunsZ=true: xà gồ chạy theo Z; false: xà gồ chạy theo X.
  const purlinAxis = $('purlinDirection')?.value === 'length' ? 'x' : 'z';
  const isPatZ = $('pvMounting').value === 'zrail';
  // panel.width (cạnh ngắn) mặc định nằm theo X; rotated=true chuyển cạnh ngắn sang Z.
  // Pat Z: cạnh ngắn PV cùng trục với xà gồ.
  // Rail nhôm: cạnh ngắn PV cùng trục rail, rail vuông góc xà gồ.
  const shortEdgeAxis = isPatZ ? purlinAxis : (purlinAxis === 'x' ? 'z' : 'x');
  const rotated = shortEdgeAxis === 'z';
  const aisleMode=$('pvRailAisleMode')?.value||'even';
  const aisleGap=Math.max(0,Number($('pvRailAisleGap')?.value)||300)/1000;
  const candidates=generatePvCandidates(rotated,L,W,roofY,rise,panelL,panelW,gapX,gapZ,$('pvMounting').value==='direct'?aisleMode:'even',$('pvMounting').value==='direct'?aisleGap:0);
  for(const p of candidates.slice(0,target)){pvPanels.push(p);makePvPanel(p);}
  buildPvMounting();refreshPvStats();
  const purlinLabel=purlinAxis==='z'?'xà gồ chạy theo trục Z (chiều rộng nhà)':'xà gồ chạy theo trục X (chiều dài nhà)';
  const orientation=$('pvMounting').value==='zrail'
    ? 'Pat Z dài '+Math.round(mm('pvPatLength',250)*1000)+' mm, đặt tại giao điểm PV – xà gồ và chạy song song xà gồ'
    : 'Rail nhôm chạy vuông góc xà gồ, song song cạnh ngắn PV';
  $('pvEditStatus').textContent=$('pvMode').value==='count'&&pvPanels.length<target
    ?'Mái chỉ bố trí được '+pvPanels.length+'/'+target+' tấm theo hướng kết cấu đã chọn. '+orientation+'.'
    :'Đã bố trí theo phương án '+$('pvMounting').selectedOptions[0].text+'. '+purlinLabel+'. '+orientation+'.';
}
function selectPvPanel(id){
  selectedPvId=id;
  hoveredPvId=null;
  pvPanels.forEach(p=>{if(p.mesh)p.mesh.material=p.id===id?pvSelectedMat:pvPanelMat;});
  refreshPvStats();
}
function moveSelectedPv(x,z){
  const p=pvPanels.find(item=>item.id===selectedPvId);if(!p)return;
  const L=mm('length',30000),W=mm('width',15000),H=mm('height',6000);
  const rise=Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value)||0))*(roofType==='gable'||roofType==='hip'?W/2:W);
  const roofY=roofType==='mono'?H:H+.18;
  if(!pvCandidateValid(x,z,p.spanX??(p.rotated?p.length:p.width),p.spanZ??(p.rotated?p.width:p.length),L,W,roofY,rise)){ $('pvEditStatus').textContent='Vị trí không hợp lệ hoặc bị vật cản / mép mái. Hãy chọn vị trí khác.';return false;}
  p.x=x;p.z=z;const n=roofNormalAt(x,z,L,W,roofY,rise);p.mesh.position.set(x,roofHeightAt(x,z,L,W,roofY,rise),z).addScaledVector(n,.0905);p.mesh.quaternion.copy(panelQuaternion(p,x,z));
  pvMoveMode=false;controls.enabled=true;renderer.domElement.style.cursor='grab';
  materialSummarySnapshot=null;renderMaterialSummary();refreshPvStats();return true;
}
function addParapet(L,W,roofY) {
  if (roofType !== 'flat' || !$('parapetEnabled')?.checked) return;
  const t = Math.max(0.05, mm('parapetThickness',100));
  const h = Math.max(0.2, mm('parapetHeight',1000));
  const y = roofY + 0.11 + h/2;
  const mat = wallMat;
  addMesh(new THREE.BoxGeometry(L+2*t,h,t),mat,0,y,-W/2);
  addMesh(new THREE.BoxGeometry(L+2*t,h,t),mat,0,y,W/2);
  addMesh(new THREE.BoxGeometry(t,h,Math.max(0.01,W-2*t)),mat,-L/2,y,0);
  addMesh(new THREE.BoxGeometry(t,h,Math.max(0.01,W-2*t)),mat,L/2,y,0);
}

function addSiteObjects(L,W,H,rise) {
  for(const item of siteObjects){
    if(Array.isArray(item.footprint) && item.footprint.length>=3){addExtrudedFootprint(item,L,W,H,rise);continue;}
    const x=THREE.MathUtils.clamp(item.x,-L/2+item.width/2,L/2-item.width/2);
    const z=THREE.MathUtils.clamp(item.z,-W/2+item.length/2,W/2-item.length/2);
    const base=roofHeightAt(x,z,L,W,H,rise);
    const body=addMesh(new THREE.BoxGeometry(item.width,item.height,item.length),objectMat,x,base+item.height/2,z);
    body.userData.siteObjectId=item.id;
    if(item.kind==='tum'){
      const cap=addMesh(new THREE.BoxGeometry(item.width+0.12,0.12,item.length+0.12),trimMat,x,base+item.height+0.06,z);
      cap.userData.siteObjectId=item.id;
    }
  }
}
function renderSiteObjectList(){
  const list=$('siteObjectList');
  if(!list) return;
  list.innerHTML='';
  siteObjects.forEach(item=>{
    const row=document.createElement('div');
    row.className='object-list-row';
    const label=document.createElement('span');
    label.textContent=item.name+' · cao '+Math.round(item.height*1000)+' mm'+(item.footprint?' · sketch':' · khối hộp');
    const remove=document.createElement('button');
    remove.type='button'; remove.textContent='X'; remove.title='Xóa vật cản';
    remove.addEventListener('click',()=>{siteObjects=siteObjects.filter(x=>x.id!==item.id);renderSiteObjectList();buildModel();});
    row.append(label,remove); list.appendChild(row);
  });
}
function buildModel() {
  materialSummarySnapshot=null;
  renderMaterialSummary();
  clearModel();
  pvPanelGroup = new THREE.Group();
  pvPanelGroup.name = 'PV_MODULES';
  pvPanelGroup.visible = pvPanelsVisible;
  modelGroup.add(pvPanelGroup);
  pvMountingGroup = new THREE.Group();
  pvMountingGroup.name = 'PV_MOUNTING_HARDWARE';
  modelGroup.add(pvMountingGroup);
  purlinGuideGroup = new THREE.Group();
  purlinGuideGroup.name = 'PURLIN_RED_GUIDES';
  purlinGuideGroup.visible = purlinGuidesVisible;
  modelGroup.add(purlinGuideGroup);
  const L = Math.max(2, mm('length', 30000));
  const W = Math.max(2, mm('width', 15000));
  const H = Math.max(2, mm('height', 6000));
  const pitch = Number($('pitch').value) || 0;
  const rad = THREE.MathUtils.degToRad(pitch);
  const halfL = L/2, halfW = W/2;
  const rise = Math.tan(rad) * (roofType === 'gable' || roofType === 'hip' ? halfW : W);
  // Mái 1 dốc: cao độ mép mái phải đồng thời là cao độ đỉnh tường.
  // Các loại mái còn lại giữ cao độ diềm mái nhô nhẹ như trước.
  const roofY = roofType === 'mono' ? H : H + 0.18;

  if (roofType === 'mono') {
    addMonoBuilding(L, W, H, rise);
  } else {
    addMesh(new THREE.BoxGeometry(L, H, W), wallMat, 0, H/2, 0);
    const eaveGeo = new THREE.BoxGeometry(L + 0.35, 0.16, W + 0.35);
    addMesh(eaveGeo, trimMat, 0, H + 0.02, 0);
  }

  if (roofType === 'flat') {
    const flatRoof = addMesh(new THREE.BoxGeometry(L + 0.5, 0.22, W + 0.5), roofMat, 0, roofY, 0);
    flatRoof.receiveShadow = false;
    flatRoof.userData.isRoofSurface = true;
    flatRoof.userData.roofOutline = [[-halfL-0.25,roofY+0.11,-halfW-0.25],[halfL+0.25,roofY+0.11,-halfW-0.25],[halfL+0.25,roofY+0.11,halfW+0.25],[-halfL-0.25,roofY+0.11,halfW+0.25]].map(p=>new THREE.Vector3(...p));
  } else if (roofType === 'mono') {
    const over = 0.25;
    const monoY = z => H + ((z + halfW) / W) * rise;
    addRoofPlane([
      [-halfL-over, monoY(-halfW-over), -halfW-over],
      [ halfL+over, monoY(-halfW-over), -halfW-over],
      [ halfL+over, monoY( halfW+over),  halfW+over],
      [-halfL-over, monoY( halfW+over),  halfW+over]
    ]);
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
    const ridgeHalf = Math.max(0, (L - W) / 2);
    const ridgeY = roofY + rise;
    addRoofPlane([[-halfL,roofY,-halfW],[halfL,roofY,-halfW],[ridgeHalf,ridgeY,0],[-ridgeHalf,ridgeY,0]]);
    addRoofPlane([[halfL,roofY,halfW],[-halfL,roofY,halfW],[-ridgeHalf,ridgeY,0],[ridgeHalf,ridgeY,0]]);
    addRoofPlane([[-halfL,roofY,-halfW],[-ridgeHalf,ridgeY,0],[-halfL,roofY,halfW]]);
    addRoofPlane([[halfL,roofY,-halfW],[halfL,roofY,halfW],[ridgeHalf,ridgeY,0]]);
  }

  if (roofType !== 'mono') {
    const edge = new THREE.EdgesGeometry(new THREE.BoxGeometry(L+0.5,0.02,W+0.5));
    const line = new THREE.LineSegments(edge, new THREE.LineBasicMaterial({color:0x9ab4c9}));
    line.position.y = roofY + (roofType === 'flat' ? 0.12 : 0.01);
    modelGroup.add(line);
  } else {
    // Viền mái 1 dốc bám theo đúng mặt phẳng nghiêng, không dùng khung ngang.
    const edgeGeo = new THREE.BufferGeometry();
    const over = 0.25;
    const monoY = z => H + ((z + halfW) / W) * rise;
    const pts = [
      [-halfL-over,monoY(-halfW-over),-halfW-over],
      [ halfL+over,monoY(-halfW-over),-halfW-over],
      [ halfL+over,monoY( halfW+over), halfW+over],
      [-halfL-over,monoY( halfW+over), halfW+over]
    ];
    const edgePositions = [];
    for(let i=0;i<4;i++){
      edgePositions.push(...pts[i],...pts[(i+1)%4]);
    }
    edgeGeo.setAttribute('position',new THREE.Float32BufferAttribute(edgePositions,3));
    modelGroup.add(new THREE.LineSegments(edgeGeo,new THREE.LineBasicMaterial({color:0x9ab4c9})));
  }

  addParapet(L,W,roofY);
  addSiteObjects(L,W,H,rise);
  // PV modules are rebuilt after roof and rooftop obstacles.
  pvPanels.forEach(p=>makePvPanel(p));
  const purlinStats = buildPurlins(L, W, roofY, rise);
  buildPvMounting();
  $('purlinCount').textContent = purlinStats.count.toLocaleString('vi-VN');
  $('purlinLength').textContent = Math.round(purlinStats.length*1000).toLocaleString('vi-VN') + ' mm';
  $('floorArea').textContent = (L*W).toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' m²';
  let roofArea = L*W;
  if (roofType === 'gable') roofArea = 2 * L * Math.sqrt(halfW**2 + rise**2);
  if (roofType === 'mono') roofArea = L * Math.sqrt(W**2 + rise**2);
  if (roofType === 'hip') {
    const ridgeHalf = Math.max(0, (L - W) / 2);
    const sideSlope = Math.sqrt(halfW ** 2 + rise ** 2) / Math.max(halfW, 0.001);
    const endDepth = Math.max(halfL - ridgeHalf, 0.001);
    const endSlope = Math.sqrt(endDepth ** 2 + rise ** 2) / endDepth;
    roofArea = ((L + 2 * ridgeHalf) / 2 * halfW * sideSlope) * 2
      + (W * endDepth / 2 * endSlope) * 2;
  }
  $('roofArea').textContent = roofArea.toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' m²';
  $('roofSummary').textContent = ({flat:'Mái bằng',mono:'Mái 1 dốc',gable:'Mái 2 dốc',hip:'Mái 4 dốc'})[roofType];
  $('pitchSummary').textContent = pitch + '°';
  $('pitchValue').textContent = pitch + '°';
  $('modelStatus').textContent = ' · ' + $('roofSummary').textContent;
  $('objectTitle').textContent = $('projectName').value || 'Khối nhà';
  renderSiteObjectList();
  refreshPvStats();
  fitCamera(L, W, H, roofType === 'flat' ? 0 : rise);
}

function clearSketchPreview(){
  while(sketchGroup.children.length){const obj=sketchGroup.children.pop();obj.geometry?.dispose();if(obj.material)obj.material.dispose();}
}
function drawSketchPreview(){
  clearSketchPreview();if(!sketchPoints.length)return;
  const pts=sketchPoints.map(p=>new THREE.Vector3(p.x,p.y+.035,p.z));
  if(sketchClosed && pts.length>2) pts.push(pts[0].clone());
  sketchGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:sketchClosed?0x5de0b2:0xffc66d})));
  for(let i=0;i<sketchPoints.length;i++){
    const p=pts[i];
    const dot=new THREE.Mesh(new THREE.SphereGeometry(i===0?.15:.09,12,8),new THREE.MeshBasicMaterial({color:i===0?0x5de0b2:0xffc66d}));
    dot.position.copy(p);sketchGroup.add(dot);
  }
}
function pointerScreen(event){
  const rect=renderer.domElement.getBoundingClientRect();
  return{x:event.clientX,y:event.clientY,rect};
}
function projectToScreen(point,rect){
  const v=point.clone().project(camera);
  return{x:rect.left+(v.x+1)*rect.width/2,y:rect.top+(1-v.y)*rect.height/2};
}
function nearestProjectedSegment(pointer,a,b,rect){
  const pa=projectToScreen(a,rect),pb=projectToScreen(b,rect);
  const dx=pb.x-pa.x,dy=pb.y-pa.y;
  const denom=dx*dx+dy*dy;
  const t=denom?THREE.MathUtils.clamp(((pointer.x-pa.x)*dx+(pointer.y-pa.y)*dy)/denom,0,1):0;
  const x=pa.x+t*dx,y=pa.y+t*dy;
  return{distance:Math.hypot(pointer.x-x,pointer.y-y),point:a.clone().lerp(b,t)};
}
function roofPointFromPointer(event){
  const rect=renderer.domElement.getBoundingClientRect();
  pointerNdc.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(pointerNdc,camera);
  const roofs=[];modelGroup.traverse(obj=>{if(obj.isMesh&&obj.userData.isRoofSurface)roofs.push(obj);});
  const hits=raycaster.intersectObjects(roofs,false);if(!hits.length)return null;
  const hit=hits[0], p=hit.point.clone();
  let snapLabel='';
  if(snapEnabled){
    // Snap to first sketch point to close a polygon.
    if(sketchPoints.length>=3&&!sketchClosed){
      const first=new THREE.Vector3(sketchPoints[0].x,sketchPoints[0].y,sketchPoints[0].z);
      const screen=projectToScreen(first,rect);
      if(Math.hypot(event.clientX-screen.x,event.clientY-screen.y)<=16){
        return{x:first.x,y:first.y,z:first.z,snap:'Điểm đầu · đóng biên dạng',close:true};
      }
    }
    // Snap to visible perimeter/ridge edges of roof faces.
    let best=null;
    for(const roof of roofs){
      const outline=roof.userData.roofOutline||[];
      for(let i=0;i<outline.length;i++){
        const candidate=nearestProjectedSegment({x:event.clientX,y:event.clientY},outline[i],outline[(i+1)%outline.length],rect);
        if(!best||candidate.distance<best.distance)best=candidate;
      }
    }
    if(best&&best.distance<=14){p.copy(best.point);snapLabel='Bắt cạnh';}
  }
  // F8 Ortho: constrain to the closest X or Z axis from the previous vertex.
  if(orthoEnabled&&sketchPoints.length&&!snapLabel){
    const prev=sketchPoints[sketchPoints.length-1];
    const dx=Math.abs(p.x-prev.x),dz=Math.abs(p.z-prev.z);
    if(dx>=dz)p.z=prev.z;else p.x=prev.x;
    // Reproject constrained point onto the actual roof plane.
    const constrained=new THREE.Vector3(p.x,p.y,p.z);
    let bestHit=null,bestDistance=Infinity;
    for(const roof of roofs){
      const pos=roof.geometry.attributes.position;
      // For each roof face, raycast a vertical line at the constrained plan coordinate.
      const downRay=new THREE.Raycaster(new THREE.Vector3(p.x,10000,p.z),new THREE.Vector3(0,-1,0));
      const candidates=downRay.intersectObject(roof,false);
      if(candidates.length&&candidates[0].distance<bestDistance){bestHit=candidates[0].point;bestDistance=candidates[0].distance;}
    }
    if(bestHit)p.y=bestHit.y;
    else p.y=hit.point.y;
  }
  return{x:+p.x.toFixed(3),y:+p.y.toFixed(3),z:+p.z.toFixed(3),snap:snapLabel};
}
function setSketchMode(enabled){
  sketchMode=enabled;if(!enabled){sketchPoints=[];sketchClosed=false;clearSketchPreview();}
  controls.enabled=!enabled;
  $('startSketch').classList.toggle('active',enabled);$('finishSketch').disabled=!enabled||sketchPoints.length<3;
  $('cancelSketch').disabled=!enabled;
  $('sketchStatus').textContent=enabled?'Đang vẽ · F8: '+(orthoEnabled?'BẬT':'TẮT')+' · bắt cạnh: '+(snapEnabled?'BẬT':'TẮT'):'Chưa bắt đầu sketch';
  renderer.domElement.style.cursor=enabled?'crosshair':'grab';
}
renderer.domElement.addEventListener('pointermove',event=>{
  if(sketchMode&&!sketchClosed&&sketchPoints.length){lastSketchPointer=event;return;}
  if(!pvHoverEnabled||measureMode||pvMoveMode||quickTumPlacement)return;
  const rect=renderer.domElement.getBoundingClientRect();
  pointerNdc.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(pointerNdc,camera);
  const hits=raycaster.intersectObjects(pvPanels.map(p=>p.mesh).filter(Boolean),false);
  const nextId=hits.length?hits[0].object.userData.pvPanelId:null;
  if(nextId===hoveredPvId)return;
  if(hoveredPvId!=null){
    const previous=pvPanels.find(p=>p.id===hoveredPvId);
    if(previous?.mesh)previous.mesh.material=previous.id===selectedPvId?pvSelectedMat:pvPanelMat;
  }
  hoveredPvId=nextId;
  if(nextId!=null){
    const current=pvPanels.find(p=>p.id===nextId);
    if(current?.mesh&&nextId!==selectedPvId)current.mesh.material=pvHoverMat;
  }
});
function roofMeasurementPointFromPointer(event){
  const rect=renderer.domElement.getBoundingClientRect();
  const pointer={x:event.clientX,y:event.clientY};
  pointerNdc.set(((pointer.x-rect.left)/rect.width)*2-1,-((pointer.y-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(pointerNdc,camera);

  // Ưu tiên bắt vào cạnh/đỉnh gần con trỏ nhất của tấm PV.
  // Tọa độ được nội suy trên cạnh thật trong không gian 3D, không dùng mặt mái bên dưới.
  let nearest=null;
  const thresholdPx=34;
  for(const panel of pvPanels){
    const mesh=panel.mesh;
    if(!mesh||!mesh.visible)continue;
    mesh.updateMatrixWorld(true);
    const hx=panel.width/2,hz=panel.length/2,hy=.0225;
    const local=[
      new THREE.Vector3(-hx,hy,-hz),new THREE.Vector3(hx,hy,-hz),
      new THREE.Vector3(hx,hy,hz),new THREE.Vector3(-hx,hy,hz)
    ].map(v=>mesh.localToWorld(v));
    for(let i=0;i<4;i++){
      const a=local[i],b=local[(i+1)%4];
      const candidate=nearestProjectedSegment(pointer,a,b,rect);
      if(!nearest||candidate.distance<nearest.distance)nearest=candidate;
    }
  }
  if(nearest&&nearest.distance<=thresholdPx)return nearest.point.clone();

  // Nếu nhấp vào mặt tấm PV (không sát cạnh), đo trực tiếp trên mặt tấm.
  const panelMeshes=pvPanels.map(p=>p.mesh).filter(Boolean);
  const panelHits=raycaster.intersectObjects(panelMeshes,false);
  if(panelHits.length)return panelHits[0].point.clone();

  // Cuối cùng mới bắt vào bề mặt mái, hữu ích khi đo khoảng trống từ mái tới PV.
  const roofs=[];modelGroup.traverse(obj=>{if(obj.isMesh&&obj.userData.isRoofSurface)roofs.push(obj);});
  const hits=raycaster.intersectObjects(roofs,false);
  return hits.length?hits[0].point.clone():null;
}
function clearRoofMeasurement(){
  measureStartPoint=null;
  if(measureLine){scene.remove(measureLine);measureLine.geometry.dispose();measureLine.material.dispose();measureLine=null;}
  const status=$('measureStatus');
  if(status)status.textContent=measureMode?'Đang đo: nhấp điểm đầu trên mái':'Chưa đo khoảng cách';
}
function setMeasureMode(enabled){
  measureMode=enabled;
  measureStartPoint=null;
  controls.enabled=!enabled;
  renderer.domElement.style.cursor=enabled?'crosshair':'grab';
  $('measureToggle')?.classList.toggle('active',enabled);
  if(enabled){clearRoofMeasurement();$('measureStatus').textContent='Đang đo: nhấp điểm đầu trên mái';}
  else if($('measureStatus'))$('measureStatus').textContent='Chưa đo khoảng cách';
}
renderer.domElement.addEventListener('click',event=>{
  if(measureMode){
    const point=roofMeasurementPointFromPointer(event);
    if(!point){$('measureStatus').textContent='Hãy nhấp đúng vào bề mặt mái';return;}
    if(!measureStartPoint){
      clearRoofMeasurement();
      measureStartPoint=point;
      $('measureStatus').textContent='Đã chọn điểm đầu · nhấp điểm cuối';
      return;
    }
    const end=point;
    const start=measureStartPoint;
    const distance=start.distanceTo(end)*1000;
    const dx=Math.abs(end.x-start.x)*1000;
    const dz=Math.abs(end.z-start.z)*1000;
    const lift= new THREE.Vector3(0,0.025,0);
    const geometry=new THREE.BufferGeometry().setFromPoints([start.clone().add(lift),end.clone().add(lift)]);
    measureLine=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xff4d5e,linewidth:2}));
    scene.add(measureLine);
    $('measureStatus').textContent='Khoảng cách trên mái: '+distance.toFixed(1)+' mm  ·  ΔX: '+dx.toFixed(1)+' mm  ·  ΔZ: '+dz.toFixed(1)+' mm';
    measureStartPoint=null;
    setMeasureMode(false);
    return;
  }
  if(pvMoveMode){
    const p=roofPointFromPointer(event);
    if(p)moveSelectedPv(p.x,p.z);
    return;
  }
  if(!sketchMode&&!quickTumPlacement){
    const rect=renderer.domElement.getBoundingClientRect();
    pointerNdc.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
    raycaster.setFromCamera(pointerNdc,camera);
    const pvHits=raycaster.intersectObjects(pvPanels.map(p=>p.mesh).filter(Boolean),false);
    if(pvHits.length){selectPvPanel(pvHits[0].object.userData.pvPanelId);return;}
  }
  if(quickTumPlacement){
    const p=roofPointFromPointer(event);
    if(!p){$('quickTumStatus').textContent='Chọn đúng vị trí trên bề mặt mái';return;}
    const sx=Math.max(0.2,mm('quickTumX',5000)), sz=Math.max(0.2,mm('quickTumZ',4000));
    const height=mm('extrudeHeight',2800);
    const L=mm('length',30000),W=mm('width',15000),H=mm('height',6000);
    const rise=Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value)||0))*(roofType==='gable'||roofType==='hip'?W/2:W);
    const footprint=[[-sx/2,-sz/2],[sx/2,-sz/2],[sx/2,sz/2],[-sx/2,sz/2]].map(([dx,dz])=>({x:p.x+dx,z:p.z+dz,y:roofHeightAt(p.x+dx,p.z+dz,L,W,roofType==='mono'?H:H+0.18,rise)}));
    siteObjects.push({id:Date.now()+Math.random(),kind:'tum',name:'Mái tum',height,footprint});
    quickTumPlacement=false;controls.enabled=true;renderer.domElement.style.cursor='grab';
    $('quickTumStatus').textContent='Đã đặt tum '+Math.round(sx*1000)+' × '+Math.round(sz*1000)+' mm';buildModel();return;
  }
  if(!sketchMode||sketchClosed)return;
  const p=roofPointFromPointer(event);
  if(!p){$('sketchStatus').textContent='Hãy nhấp đúng vào bề mặt mái';return;}
  if(p.close){
    sketchClosed=true;drawSketchPreview();$('finishSketch').disabled=false;
    $('sketchStatus').textContent='Đã đóng biên dạng tại điểm 1 · sẵn sàng Extrude';
    return;
  }
  sketchPoints.push(p);drawSketchPreview();$('finishSketch').disabled=sketchPoints.length<3;
  $('sketchStatus').textContent='Điểm '+sketchPoints.length+(p.snap?' · '+p.snap:'')+' · F8 '+(orthoEnabled?'BẬT':'TẮT')+' · '+(sketchPoints.length>=3?'Đưa chuột về điểm 1 để đóng biên dạng':'cần ít nhất 3 điểm');
});
window.addEventListener('keydown',event=>{
  if(event.key==='F8'&&sketchMode){
    event.preventDefault();orthoEnabled=!orthoEnabled;
    $('sketchStatus').textContent='Ortho F8 '+(orthoEnabled?'ĐANG BẬT':'ĐANG TẮT')+' · bắt cạnh '+(snapEnabled?'BẬT':'TẮT');
  }
  if(event.key==='Escape'&&sketchMode)setSketchMode(false);
});
$('placeQuickTum')?.addEventListener('click',()=>{
  quickTumPlacement=true;sketchMode=false;controls.enabled=false;renderer.domElement.style.cursor='crosshair';
  $('quickTumStatus').textContent='Đang chờ vị trí: nhấp một điểm trên mái để đặt tum theo kích thước đã nhập';
});
$('measureToggle')?.addEventListener('click',()=>setMeasureMode(!measureMode));
$('measureClear')?.addEventListener('click',clearRoofMeasurement);
$('parapetEnabled')?.addEventListener('change',buildModel);
['parapetThickness','parapetHeight'].forEach(id=>$ (id)?.addEventListener('change',buildModel));
$('startSketch').addEventListener('click',()=>{sketchPoints=[];sketchClosed=false;orthoEnabled=false;drawSketchPreview();setSketchMode(true);});
$('cancelSketch').addEventListener('click',()=>setSketchMode(false));
$('finishSketch').addEventListener('click',()=>{
  if(sketchPoints.length<3){$('sketchStatus').textContent='Sketch cần ít nhất 3 điểm';return;}
  const height=Math.max(.1,mm('extrudeHeight', 1000));
  const name=$('sketchObjectName').value.trim()||'Đối tượng sketch';
  siteObjects.push({id:Date.now()+Math.random(),kind:$('sketchObjectType').value,name,height,footprint:sketchPoints.map(p=>({x:p.x,y:p.y,z:p.z}))});
  setSketchMode(false);$('sketchObjectName').value='';buildModel();
});
$('pvHoverToggle')?.addEventListener('change',event=>{
  pvHoverEnabled=event.target.checked;
  hoveredPvId=null;
  pvPanels.forEach(p=>{if(p.mesh)p.mesh.material=p.id===selectedPvId?pvSelectedMat:pvPanelMat;});
});
renderer.domElement.addEventListener('contextmenu',event=>{if(sketchMode)event.preventDefault();});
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
$('calculateMaterials').addEventListener('click',calculateMaterialSummary);
$('toggleModelProperties').addEventListener('click',()=>{
  const panel=$('modelProperties'),button=$('toggleModelProperties');
  const opening=panel.hidden;
  panel.hidden=!opening;
  button.setAttribute('aria-expanded',String(opening));
  $('modelPropertiesChevron').textContent=opening?'▾':'▸';
});
$('togglePvVisibility').addEventListener('click',()=>{
  pvPanelsVisible=!pvPanelsVisible;
  pvPanelGroup.visible=pvPanelsVisible;
  const button=$('togglePvVisibility');
  button.textContent=pvPanelsVisible?'Ẩn tấm pin':'Hiện tấm pin';
  button.title=pvPanelsVisible
    ?'Ẩn riêng các tấm pin, giữ nguyên hệ khung, rail, Pat Z và xà gồ'
    :'Hiện lại các tấm pin';
  button.setAttribute('aria-pressed',String(pvPanelsVisible));
});
$('pvMode').addEventListener('change',()=>{$('pvCountField').hidden=$('pvMode').value!=='count';});
$('generatePv').addEventListener('click',()=>{buildModel();placePvPanels();});
$('clearPv').addEventListener('click',()=>{pvPanels=[];selectedPvId=null;buildModel();refreshPvStats();});
$('movePv').addEventListener('click',()=>{
  if(selectedPvId==null){$('pvEditStatus').textContent='Bạn cần nhấp chọn một tấm pin trước.';return;}
  pvMoveMode=true;controls.enabled=false;renderer.domElement.style.cursor='crosshair';
  $('pvEditStatus').textContent='Đang di chuyển: nhấp vị trí mới trên mái. Tấm pin sẽ giữ nguyên kích thước.';
  refreshPvStats();
});
$('cancelMovePv').addEventListener('click',()=>{pvMoveMode=false;controls.enabled=true;renderer.domElement.style.cursor='grab';refreshPvStats();});
$('deletePv').addEventListener('click',()=>{
  if(selectedPvId==null){$('pvEditStatus').textContent='Bạn cần nhấp chọn một tấm pin trước.';return;}
  pvPanels=pvPanels.filter(p=>p.id!==selectedPvId);selectedPvId=null;buildModel();
});

['length','width','height','pitch','projectName','parapetThickness','parapetHeight','pvRailLength','pvRailOverhangTop','pvRailOverhangBottom','pvPatLength'].forEach(id => $(id).addEventListener('change', buildModel));
['purlinEnabled','purlinDirection','purlinSpacing','pvMounting','pvBracketSpacing','pvRailLength','pvRailOverhangTop','pvRailOverhangBottom','pvRailAisleMode','pvRailAisleGap','pvPatLength'].forEach(id => $(id)?.addEventListener('change',()=>{
  if(id==='pvMounting'){
    $('pvBracketSpacingField').hidden=$('pvMounting').value!=='zrail';
    $('pvRailLengthField').hidden=$('pvMounting').value!=='direct';
    $('pvRailOverhangTopField').hidden=$('pvMounting').value!=='direct';
    $('pvRailOverhangBottomField').hidden=$('pvMounting').value!=='direct';
    $('pvRailAisleModeField').hidden=$('pvMounting').value!=='direct';
    $('pvRailAisleGapField').hidden=$('pvMounting').value!=='direct';
    $('pvPatLengthField').hidden=$('pvMounting').value!=='zrail';
  }
  // Đổi hướng xà gồ/kiểu gá làm thay đổi footprint và hướng đặt của từng tấm.
  // Phải tính lại toàn bộ lưới thay vì chỉ xoay tấm tại tâm cũ, tránh chồng lấp
  // hoặc khoảng hở bất thường; buildModel sẽ xóa phụ kiện cũ trước khi dựng lại.
  if((id==='purlinDirection'||id==='pvMounting'||id==='pvRailAisleMode'||id==='pvRailAisleGap') && pvPanels.length){
    pvPanels=[];
    selectedPvId=null;
    buildModel();
    placePvPanels();
    return;
  }
  buildModel();
}));
$('addSiteObject')?.addEventListener('click',()=>{
  const kind=$('siteObjectType').value;
  const name=$('siteObjectName').value.trim() || (kind==='tum'?'Mái tum':'Vật cản');
  const width=Math.max(0.2,Number($('siteObjectWidth').value)||2);
  const length=Math.max(0.2,Number($('siteObjectLength').value)||2);
  const height=Math.max(0.1,Number($('siteObjectHeight').value)||1);
  const x=Number($('siteObjectX').value)||0, z=Number($('siteObjectZ').value)||0;
  siteObjects.push({id:Date.now()+Math.random(),kind,name,width,length,height,x,z});
  $('siteObjectName').value=''; renderSiteObjectList(); buildModel();
});
$('pitch').addEventListener('input', buildModel);
document.querySelectorAll('.roof-option').forEach(btn => btn.addEventListener('click', () => {
  roofType = btn.dataset.roof;
  document.querySelectorAll('.roof-option').forEach(b => b.classList.toggle('selected', b===btn));
  buildModel();
}));
$('topView').addEventListener('click', () => {
  const L = mm('length', 30000), W = mm('width', 15000), H = mm('height', 6000);
  const d = Math.max(L, W) * 1.65;
  controls.target.set(0, H / 2, 0); camera.position.set(0, d, 0.01); controls.update();
});
$('frontView').addEventListener('click', () => {
  const L = mm('length', 30000), H = mm('height', 6000);
  const d = Math.max(L, H) * 1.8;
  controls.target.set(0, H / 2, 0); camera.position.set(0, H / 2 + d * 0.12, d); controls.update();
});
$('isoView').addEventListener('click', () => {
  const L = mm('length', 30000), W = mm('width', 15000), H = mm('height', 6000);
  fitCamera(L, W, H, Math.tan(THREE.MathUtils.degToRad(Number($('pitch').value) || 0)) * (roofType === 'gable' || roofType === 'hip' ? W/2 : W));
});
$('gridToggle').addEventListener('click', () => {
  grid.visible = !grid.visible; axes.visible = grid.visible;
  $('gridToggle').classList.toggle('active', grid.visible);
});
$('togglePurlinVisibility').addEventListener('click', () => {
  purlinGuidesVisible = !purlinGuidesVisible;
  purlinGuideGroup.visible = purlinGuidesVisible;
  const button=$('togglePurlinVisibility');
  button.textContent=purlinGuidesVisible?'Ẩn xà gồ':'Hiện xà gồ';
  button.setAttribute('aria-pressed',String(purlinGuidesVisible));
  button.classList.toggle('active',purlinGuidesVisible);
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
    dimensions: { length_mm:Number($('length').value), width_mm:Number($('width').value), wall_height_mm:Number($('height').value) },
    roof: { type:roofType, pitch_deg:Number($('pitch').value) },
    site_objects: siteObjects.map(({id,...item})=>({
      ...item,
      height_mm:Math.round((item.height||0)*1000),
      width_mm:item.width==null?undefined:Math.round(item.width*1000),
      length_mm:item.length==null?undefined:Math.round(item.length*1000),
      x_mm:item.x==null?undefined:Math.round(item.x*1000),
      z_mm:item.z==null?undefined:Math.round(item.z*1000),
      footprint_mm:item.footprint?.map(p=>({x_mm:Math.round(p.x*1000),y_mm:Math.round(p.y*1000),z_mm:Math.round(p.z*1000)})),
      height:undefined,width:undefined,length:undefined,x:undefined,z:undefined,footprint:undefined
    })),
    purlins: {
      enabled:$('purlinEnabled').checked,
      direction:$('purlinDirection').value,
      profile:'Hộp',
      section_mm:'30x60x1.4',
      spacing_mm:Number($('purlinSpacing').value)
    },
    parapet: { enabled:$('parapetEnabled').checked, thickness_mm:Number($('parapetThickness').value), height_mm:Number($('parapetHeight').value) },
    pv: { mode:$('pvMode').value, requested_count:Number($('pvCount').value), panel_length_mm:Number($('pvLength').value), panel_width_mm:Number($('pvWidth').value), gap_x_mm:Number($('pvGapX').value), gap_z_mm:Number($('pvGapZ').value), mounting:$('pvMounting').value, bracket_spacing_mm:Number($('pvBracketSpacing').value), rail_length_mm:Number($('pvRailLength').value), rail_overhang_top_mm:Number($('pvRailOverhangTop').value||150), rail_overhang_bottom_mm:Number($('pvRailOverhangBottom').value||100), rail_aisle_mode:$('pvRailAisleMode').value, rail_aisle_gap_mm:Number($('pvRailAisleGap').value||300), pat_length_mm:Number($('pvPatLength').value), panels:pvPanels.map(p=>({x_mm:Math.round(p.x*1000),z_mm:Math.round(p.z*1000),length_mm:Math.round(p.length*1000),width_mm:Math.round(p.width*1000),rotated:!!p.rotated})) },
    units: 'mm',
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
    $('length').value = project.dimensions?.length_mm ?? Math.round((project.dimensions?.length_m ?? 30)*1000);
    $('width').value = project.dimensions?.width_mm ?? Math.round((project.dimensions?.width_m ?? 15)*1000);
    $('height').value = project.dimensions?.wall_height_mm ?? Math.round((project.dimensions?.wall_height_m ?? 6)*1000);
    $('pitch').value = project.roof?.pitch_deg ?? 10;
    roofType = project.roof?.type || 'gable';
    siteObjects = Array.isArray(project.site_objects) ? project.site_objects.map((item,i)=>({
      ...item,id:Date.now()+i,
      height:item.height_mm!=null?item.height_mm/1000:(item.height||0),
      width:item.width_mm!=null?item.width_mm/1000:item.width,
      length:item.length_mm!=null?item.length_mm/1000:item.length,
      x:item.x_mm!=null?item.x_mm/1000:item.x,
      z:item.z_mm!=null?item.z_mm/1000:item.z,
      footprint:item.footprint_mm?.map(p=>({x:p.x_mm/1000,y:p.y_mm/1000,z:p.z_mm/1000})) || item.footprint
    })) : [];
    const p = project.purlins || {};
    $('purlinEnabled').checked = p.enabled ?? true;
    $('purlinDirection').value = p.direction || 'width';
    $('purlinSpacing').value = p.spacing_mm ?? Math.round((p.spacing_m ?? 1.2)*1000);
    $('parapetEnabled').checked = project.parapet?.enabled ?? false;
    $('parapetThickness').value = project.parapet?.thickness_mm ?? 100;
    $('parapetHeight').value = project.parapet?.height_mm ?? 1000;
    const pv=project.pv||{};
    $('pvMode').value=pv.mode||'max';$('pvCount').value=pv.requested_count||100;
    $('pvCountField').hidden=$('pvMode').value!=='count';
    $('pvLength').value=pv.panel_length_mm||2382;$('pvWidth').value=pv.panel_width_mm||1134;$('pvGapX').value=pv.gap_x_mm??pv.gap_mm??20;$('pvGapZ').value=pv.gap_z_mm??pv.gap_mm??20;$('pvMounting').value=pv.mounting||'zrail';$('pvBracketSpacing').value=pv.bracket_spacing_mm||1200;$('pvBracketSpacingField').hidden=$('pvMounting').value!=='zrail';$('pvRailLength').value=pv.rail_length_mm||4200;$('pvRailOverhangTop').value=pv.rail_overhang_top_mm??150;$('pvRailOverhangBottom').value=pv.rail_overhang_bottom_mm??100;$('pvRailAisleMode').value=pv.rail_aisle_mode||'even';$('pvRailAisleGap').value=pv.rail_aisle_gap_mm??'';$('pvPatLength').value=pv.pat_length_mm||300;$('pvRailLengthField').hidden=$('pvMounting').value!=='direct';$('pvRailOverhangTopField').hidden=$('pvMounting').value!=='direct';$('pvRailOverhangBottomField').hidden=$('pvMounting').value!=='direct';$('pvRailAisleModeField').hidden=$('pvMounting').value!=='direct';$('pvRailAisleGapField').hidden=$('pvMounting').value!=='direct';$('pvPatLengthField').hidden=$('pvMounting').value!=='zrail';
    document.querySelectorAll('.roof-option').forEach(b => b.classList.toggle('selected',b.dataset.roof===roofType));
    buildModel();
    if(Array.isArray(pv.panels)&&pv.panels.length){
      pvPanels=pv.panels.map((p,i)=>{const length=(p.length_mm||Number($('pvLength').value))/1000,width=(p.width_mm||Number($('pvWidth').value))/1000,rotated=!!p.rotated;return{id:Date.now()+i,x:p.x_mm/1000,z:p.z_mm/1000,length,width,rotated,spanX:rotated?length:width,spanZ:rotated?width:length};});
      buildModel();
    }
  } catch { alert('Không đọc được file JSON dự án.'); }
});

buildModel();
$('loadingNote')?.remove();
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene,camera); }
animate();
