import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const WORLD_SCALE = 12;
const RAW_SQUARE_STEP = 0.05788809061;
const RAW_BOARD_TOP_Y = 0.0173926;
export const SQUARE_SIZE = RAW_SQUARE_STEP * WORLD_SCALE; // ~0.69466
export const BOARD_TOP_Y = RAW_BOARD_TOP_Y * WORLD_SCALE; // ~0.20871
const BOARD_HALF_OUTER = 0.276619 * WORLD_SCALE; // ~3.3194

const PIECE_NAME_PATTERNS = [
  { key: 'w_k', prefix: 'piece_king_white' },
  { key: 'w_q', prefix: 'piece_queen_white' },
  { key: 'w_r', prefix: 'piece_rook_white' },
  { key: 'w_b', prefix: 'piece_bishop_white' },
  { key: 'w_n', prefix: 'piece_knight_white' },
  { key: 'w_p', prefix: 'piece_pawn_white' },
  { key: 'b_k', prefix: 'piece_king_black' },
  { key: 'b_q', prefix: 'piece_queen_black' },
  { key: 'b_r', prefix: 'piece_rook_black' },
  { key: 'b_b', prefix: 'piece_bishop_black' },
  { key: 'b_n', prefix: 'piece_knight_black' },
  { key: 'b_p', prefix: 'piece_pawn_black' },
];

// Y-heights (in scaled world units above piece base) for slim brushed-gold collar rings
const PIECE_GOLD_RING_Y = {
  k: [0.053, 0.662],
  q: [0.069, 0.698],
  b: [0.075, 0.556],
  r: [0.058, 0.542],
  p: [0.058, 0.413],
  n: [0.062],
};

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * High-detail 3D Staunton chess renderer with glare-free matte/satin board lighting,
 * full-screen centered camera framing, realistic piece arcs, and impact capture effects.
 */
export class ChessScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onSquareClick = callbacks.onSquareClick || (() => {});
    this.onLoadProgress = callbacks.onLoadProgress || (() => {});
    this.onReady = callbacks.onReady || (() => {});

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };
    this.activePointers = new Set();
    this._wasMultiTouch = false;

    /** @type {Map<string, { geometries: THREE.BufferGeometry[], side: 'w'|'b' }>} */
    this.prototypes = new Map();
    /** @type {Map<string, THREE.Group>} */
    this.activePieces = new Map();
    /** @type {Map<string, THREE.Group>} */
    this.capturedPieces = new Map();
    this.animations = [];
    this.captureEffects = [];
    this.moveTrails = [];

    this.boardGroup = null;
    this.boardFrameMesh = null;
    this.tableMesh = null;
    this.squareHitPlanes = [];
    this.squareOverlays = new Map();
    this.moveIndicators = [];
    this.hintGroup = new THREE.Group();
    this.trailGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.checkRingMesh = null;
    this.hoverRingMesh = null;
    this.coordLabelGroup = new THREE.Group();

    this.themeName = 'marble';
    this.orientation = 'w';
    this.cameraPreset = 'player';
    this.cameraTween = null;

    this.materials = {
      whitePiece: null,
      blackPiece: null,
      board: null,
      goldAccent: new THREE.MeshStandardMaterial({
        color: '#e5be69',
        metalness: 0.88,
        roughness: 0.24,
        envMapIntensity: 1.15,
      }),
    };
    this.baseTextures = {};
    this.woodTextures = {};
    this.squareGlowTexture = this._createSquareGlowTexture();

    this.selectedSquare = null;
    this.legalTargets = new Map();
    this.lastMove = null;
    this.checkedSquare = null;
    this.hintMove = null;
    this.hoveredSquare = null;

    this._disposed = false;
    this._rafId = 0;

    this._initRendererAndCamera();
    this._initLighting();
    this._initTableAndEnvironmentDecor();
    this._initSquareGridAndOverlays();
    this._bindEvents();
    this._loadAssets();
    this._animate();
  }

  _initRendererAndCamera() {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 800);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 600);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.25, 85);
    this.camera.position.set(0, 7.3, -8.3);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.0;
    this.controls.maxDistance = 16.0;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.445;
    this.controls.target.set(0, 0.24, 0);
    this.controls.update();
  }

  _initLighting() {
    this.scene.background = new THREE.Color('#1a1715');
    this.scene.fog = new THREE.Fog('#1a1715', 32, 68);

    // Even diffused fill so squares and piece details stay clear with zero specular washout
    const hemi = new THREE.HemisphereLight('#f7f2eb', '#4d4036', 0.92);
    this.scene.add(hemi);

    // Soft off-axis key light for crisp piece contact shadows without creating glare toward the camera
    const keyLight = new THREE.DirectionalLight('#fff5e6', 1.85);
    keyLight.position.set(5.8, 9.2, -5.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 24;
    const d = 5.6;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.00015;
    keyLight.shadow.normalBias = 0.01;
    this.scene.add(keyLight);

    // Cool left fill light illuminating front faces of dark pieces
    const fillLight = new THREE.DirectionalLight('#dceaff', 0.95);
    fillLight.position.set(-5.8, 5.6, -4.8);
    this.scene.add(fillLight);

    // Low-elevation silhouette rim light aimed across the pieces (avoids flat-board glare)
    const rimLight = new THREE.DirectionalLight('#ffe8cb', 0.9);
    rimLight.position.set(-1.5, 3.2, 8.2);
    this.scene.add(rimLight);
  }

  _initTableAndEnvironmentDecor() {
    const texLoader = new THREE.TextureLoader();
    const loadWoodTex = (path, srgb = false) => {
      const tex = texLoader.load(path);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3.2, 2.4);
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const woodDiff = loadWoodTex('./textures/chess/dark_wood_diff_1k.jpg', true);
    const woodNor = loadWoodTex('./textures/chess/dark_wood_nor_gl_1k.jpg', false);
    const woodRough = loadWoodTex('./textures/chess/dark_wood_rough_1k.jpg', false);

    // Matte-satin walnut tabletop (no harsh glare)
    const tableGeo = new THREE.BoxGeometry(15.2, 0.42, 11.4);
    const tableMat = new THREE.MeshStandardMaterial({
      map: woodDiff,
      normalMap: woodNor,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: woodRough,
      color: '#c8b6a4',
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.45,
    });
    this.tableMesh = new THREE.Mesh(tableGeo, tableMat);
    this.tableMesh.position.y = -0.21;
    this.tableMesh.receiveShadow = true;
    this.scene.add(this.tableMesh);

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#b8924d',
      metalness: 0.65,
      roughness: 0.42,
      envMapIntensity: 0.75,
    });
    const outerW = BOARD_HALF_OUTER * 2 + 0.14;
    const frameGeo = new THREE.BoxGeometry(outerW, 0.14, outerW);
    this.boardFrameMesh = new THREE.Mesh(frameGeo, frameMat);
    this.boardFrameMesh.position.y = 0.07;
    this.boardFrameMesh.receiveShadow = true;
    this.boardFrameMesh.castShadow = true;
    this.scene.add(this.boardFrameMesh);

    // Velvet-lined wooden captured-piece trays flanking the board
    const trayWoodMat = new THREE.MeshStandardMaterial({
      color: '#32221b',
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.45,
    });
    const velvetMat = new THREE.MeshStandardMaterial({
      color: '#1b3128',
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.2,
    });
    [-4.35, 4.35].forEach((tx) => {
      const trayOuter = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 5.65), trayWoodMat);
      trayOuter.position.set(tx, 0.04, 0);
      trayOuter.receiveShadow = true;
      trayOuter.castShadow = true;
      this.scene.add(trayOuter);

      const trayPad = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.02, 5.42), velvetMat);
      trayPad.position.set(tx, 0.082, 0);
      trayPad.receiveShadow = true;
      this.scene.add(trayPad);
    });

    this.scene.add(this.coordLabelGroup);
    this._buildCoordinateLabels();
    this.scene.add(this.trailGroup);
    this.scene.add(this.fxGroup);
    this.scene.add(this.hintGroup);
  }

  _createLabelTexture(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(244, 218, 162, 0.92)';
    ctx.font = '700 34px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 32, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildCoordinateLabels() {
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
    const borderOffset = SQUARE_SIZE * 4.35;
    const y = BOARD_TOP_Y + 0.004;

    const addLabel = (text, x, z, rotY) => {
      const mat = new THREE.MeshBasicMaterial({
        map: this._createLabelTexture(text),
        transparent: true,
        depthWrite: false,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), mat);
      plane.position.set(x, y, z);
      plane.rotation.x = -Math.PI / 2;
      plane.rotation.z = rotY;
      this.coordLabelGroup.add(plane);
    };

    files.forEach((f, idx) => {
      const x = (3.5 - idx) * SQUARE_SIZE;
      addLabel(f, x, -borderOffset, Math.PI);
      addLabel(f, x, borderOffset, 0);
    });

    ranks.forEach((r, idx) => {
      const z = (-3.5 + idx) * SQUARE_SIZE;
      addLabel(r, borderOffset, z, Math.PI);
      addLabel(r, -borderOffset, z, 0);
    });
  }

  _initSquareGridAndOverlays() {
    const hitGeo = new THREE.PlaneGeometry(SQUARE_SIZE, SQUARE_SIZE);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const overlayGeo = new THREE.PlaneGeometry(SQUARE_SIZE * 0.96, SQUARE_SIZE * 0.96);

    for (let fileIdx = 0; fileIdx < 8; fileIdx++) {
      for (let rankIdx = 0; rankIdx < 8; rankIdx++) {
        const square = `${String.fromCharCode(97 + fileIdx)}${rankIdx + 1}`;
        const pos = this.squareToWorld(square);

        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.rotation.x = -Math.PI / 2;
        hitMesh.position.set(pos.x, BOARD_TOP_Y + 0.002, pos.z);
        hitMesh.userData.square = square;
        this.scene.add(hitMesh);
        this.squareHitPlanes.push(hitMesh);

        const ovMat = new THREE.MeshBasicMaterial({
          color: '#f2c15a',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const ovMesh = new THREE.Mesh(overlayGeo, ovMat);
        ovMesh.rotation.x = -Math.PI / 2;
        ovMesh.position.set(pos.x, BOARD_TOP_Y + 0.003, pos.z);
        this.scene.add(ovMesh);
        this.squareOverlays.set(square, ovMesh);
      }
    }

    const hoverGeo = new THREE.RingGeometry(SQUARE_SIZE * 0.41, SQUARE_SIZE * 0.46, 4);
    hoverGeo.rotateZ(Math.PI / 4);
    const hoverMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hoverRingMesh = new THREE.Mesh(hoverGeo, hoverMat);
    this.hoverRingMesh.rotation.x = -Math.PI / 2;
    this.hoverRingMesh.visible = false;
    this.scene.add(this.hoverRingMesh);

    const checkGeo = new THREE.RingGeometry(SQUARE_SIZE * 0.25, SQUARE_SIZE * 0.45, 32);
    const checkMat = new THREE.MeshBasicMaterial({
      color: '#ff3b4e',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.checkRingMesh = new THREE.Mesh(checkGeo, checkMat);
    this.checkRingMesh.rotation.x = -Math.PI / 2;
    this.checkRingMesh.visible = false;
    this.scene.add(this.checkRingMesh);
  }

  _loadAssets() {
    let readyCalled = false;
    let loadTimeout = 0;
    const finishReady = () => {
      if (readyCalled || this._disposed) return;
      readyCalled = true;
      clearTimeout(loadTimeout);
      this.onReady();
    };

    // Safety fallback so a stalled CDN asset never traps the player on the loading overlay
    loadTimeout = setTimeout(() => {
      console.warn('Asset loading timed out; opening board.');
      finishReady();
    }, 10000);

    const hdrLoader = new HDRLoader();
    hdrLoader.load(
      './textures/chess/wooden_lounge_1k.hdr',
      (hdrTex) => {
        if (this._disposed) return;
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        this.scene.environment = hdrTex;
        this.scene.background = hdrTex;
        this.scene.backgroundBlurriness = 0.7;
        this.scene.backgroundIntensity = 0.34;
      },
      undefined,
      () => {},
    );

    const manager = new THREE.LoadingManager();
    manager.onProgress = (_url, loaded, total) => {
      if (total > 0) {
        this.onLoadProgress(Math.min(1, loaded / total));
      }
    };

    const gltfLoader = new GLTFLoader(manager);
    gltfLoader.load(
      './models/chess_set/chess_set_1k.gltf',
      (gltf) => {
        if (this._disposed) return;
        try {
          this._extractChessSet(gltf);
        } catch (err) {
          console.error('Failed to initialize chess_set_1k.gltf:', err);
        }
        finishReady();
      },
      (xhr) => {
        if (xhr.total > 0) {
          this.onLoadProgress(Math.min(0.35, (xhr.loaded / xhr.total) * 0.35));
        }
      },
      (err) => {
        console.error('Failed to load chess_set_1k.gltf:', err);
        finishReady();
      },
    );
  }

  _createSquareGlowTexture() {
    const s = 256;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, s, s);

    // Clean glowing cyan-teal aura with crisp outer frame (no busy inner grid lines)
    const grad = ctx.createRadialGradient(s / 2, s / 2, 18, s / 2, s / 2, s * 0.55);
    grad.addColorStop(0, 'rgba(90, 255, 226, 0.24)');
    grad.addColorStop(0.7, 'rgba(56, 226, 199, 0.16)');
    grad.addColorStop(1, 'rgba(56, 226, 199, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    ctx.shadowColor = '#5ef7dc';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = '#c8fff5';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, s - 20, s - 20);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _upgradeMaterial(srcMat, { isBoard = false } = {}) {
    const mat = new THREE.MeshPhysicalMaterial({
      map: srcMat?.map || null,
      normalMap: srcMat?.normalMap || null,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: isBoard ? null : srcMat?.roughnessMap || null,
      aoMap: srcMat?.aoMap || null,
      aoMapIntensity: 0.35,
      roughness: isBoard ? 0.9 : 0.72,
      metalness: 0.0,
      clearcoat: isBoard ? 0.0 : 0.14,
      clearcoatRoughness: isBoard ? 0.8 : 0.36,
      envMapIntensity: isBoard ? 0.35 : 0.88,
      side: THREE.DoubleSide,
    });

    if (!isBoard) {
      mat.userData.goldUniforms = {
        uGoldStrength: { value: 1.0 },
        uGoldColor: { value: new THREE.Color('#f2d178') },
      };
      mat.customProgramCacheKey = () => 'royal-gold-finial-v2';
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, mat.userData.goldUniforms);
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            attribute float aFinialY;
            varying float vPieceY;
            varying float vFinialY;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vPieceY = position.y;
            vFinialY = aFinialY;`,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uGoldStrength;
            uniform vec3 uGoldColor;
            varying float vPieceY;
            varying float vFinialY;`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float goldMask = smoothstep(vFinialY - 0.012, vFinialY + 0.008, vPieceY) * uGoldStrength;
            diffuseColor.rgb = mix(diffuseColor.rgb, uGoldColor, goldMask);`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, 0.22, goldMask);`,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            `#include <metalnessmap_fragment>
            metalnessFactor = mix(metalnessFactor, 0.92, goldMask);`,
          );
      };
    }

    return mat;
  }

  _createWoodGrainTexture(hexA, hexB) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = hexA;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = hexB;
    for (let i = 0; i < 180; i++) {
      const y = (i / 180) * 512;
      ctx.globalAlpha = 0.08 + Math.sin(i * 0.4) * 0.05;
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        170,
        y + Math.sin(i * 0.7) * 9,
        340,
        y - Math.cos(i * 0.5) * 9,
        512,
        y,
      );
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  _collectNodeMeshes(nodeObj) {
    const meshes = [];
    nodeObj.traverse((child) => {
      if (child.isMesh) meshes.push(child);
    });
    return meshes;
  }

  _extractChessSet(gltf) {
    const root = gltf.scene;
    root.updateMatrixWorld(true);

    let boardNode = null;
    const foundNodes = new Map();

    for (const node of root.children) {
      const name = node.name || '';
      if (name === 'board') {
        boardNode = node;
        continue;
      }
      for (const entry of PIECE_NAME_PATTERNS) {
        if (name.startsWith(entry.prefix) && !foundNodes.has(entry.key)) {
          foundNodes.set(entry.key, node);
          break;
        }
      }
    }

    if (boardNode) {
      const boardMeshes = this._collectNodeMeshes(boardNode);
      const firstBoardMat = boardMeshes[0]
        ? Array.isArray(boardMeshes[0].material)
          ? boardMeshes[0].material[0]
          : boardMeshes[0].material
        : null;

      this.baseTextures.board = {
        map: firstBoardMat?.map || null,
        normalMap: firstBoardMat?.normalMap || null,
        roughnessMap: firstBoardMat?.roughnessMap || null,
        aoMap: firstBoardMat?.aoMap || null,
      };
      this.materials.board = this._upgradeMaterial(firstBoardMat, { isBoard: true });

      this.boardGroup = new THREE.Group();
      for (const bm of boardMeshes) {
        const boardGeo = bm.geometry.clone();
        boardGeo.scale(WORLD_SCALE, WORLD_SCALE, WORLD_SCALE);
        const mesh = new THREE.Mesh(boardGeo, this.materials.board);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.boardGroup.add(mesh);
      }
      this.scene.add(this.boardGroup);
    }

    for (const [key, pieceNode] of foundNodes.entries()) {
      const side = key.startsWith('w_') ? 'w' : 'b';
      const childMeshes = this._collectNodeMeshes(pieceNode);
      if (childMeshes.length === 0) continue;

      const sampleMat = Array.isArray(childMeshes[0].material)
        ? childMeshes[0].material[0]
        : childMeshes[0].material;

      if (side === 'w' && !this.materials.whitePiece) {
        this.baseTextures.whitePiece = {
          map: sampleMat?.map || null,
          normalMap: sampleMat?.normalMap || null,
          roughnessMap: sampleMat?.roughnessMap || null,
          aoMap: sampleMat?.aoMap || null,
        };
        this.materials.whitePiece = this._upgradeMaterial(sampleMat);
      } else if (side === 'b' && !this.materials.blackPiece) {
        this.baseTextures.blackPiece = {
          map: sampleMat?.map || null,
          normalMap: sampleMat?.normalMap || null,
          roughnessMap: sampleMat?.roughnessMap || null,
          aoMap: sampleMat?.aoMap || null,
        };
        this.materials.blackPiece = this._upgradeMaterial(sampleMat);
      }

      let combinedMinY = Infinity;
      const clonedGeos = childMeshes.map((cm) => {
        const g = cm.geometry.clone();
        g.scale(WORLD_SCALE, WORLD_SCALE, WORLD_SCALE);
        g.computeBoundingBox();
        if (g.boundingBox && g.boundingBox.min.y < combinedMinY) {
          combinedMinY = g.boundingBox.min.y;
        }
        return g;
      });
      if (Number.isFinite(combinedMinY) && Math.abs(combinedMinY) > 1e-6) {
        for (const g of clonedGeos) {
          g.translate(0, -combinedMinY, 0);
          g.computeBoundingBox();
        }
      }

      const pieceType = key.slice(2);
      const finialY =
        pieceType === 'k' ? 1.005 : pieceType === 'q' ? 1.032 : pieceType === 'b' ? 0.955 : 99.0;
      for (const g of clonedGeos) {
        const posAttr = g.getAttribute('position');
        if (posAttr) {
          const finialArr = new Float32Array(posAttr.count);
          finialArr.fill(finialY);
          g.setAttribute('aFinialY', new THREE.BufferAttribute(finialArr, 1));
        }
      }
      const accentGeometries = this._buildPieceAccentRings(pieceType, clonedGeos);
      this.prototypes.set(key, { geometries: clonedGeos, accentGeometries, side });
    }

    this.woodTextures.boxwood = this._createWoodGrainTexture('#dfbe86', '#b88e52');
    this.woodTextures.rosewood = this._createWoodGrainTexture('#5a2c1c', '#2c120a');
    this.applyTheme(this.themeName);
  }

  _buildPieceAccentRings(pieceType, geometries) {
    const targetYs = PIECE_GOLD_RING_Y[pieceType] || [];
    const rings = [];

    for (const targetY of targetYs) {
      const pts = [];
      let sumX = 0;
      let sumZ = 0;

      for (const geo of geometries) {
        const pos = geo.getAttribute('position');
        if (!pos) continue;
        for (let i = 0; i < pos.count; i++) {
          const vy = pos.getY(i);
          if (Math.abs(vy - targetY) <= 0.005) {
            const vx = pos.getX(i);
            const vz = pos.getZ(i);
            pts.push([vx, vz]);
            sumX += vx;
            sumZ += vz;
          }
        }
      }

      if (pts.length < 8) continue;
      const cx = sumX / pts.length;
      const cz = sumZ / pts.length;
      let maxR = 0;
      for (const [vx, vz] of pts) {
        maxR = Math.max(maxR, Math.hypot(vx - cx, vz - cz));
      }
      if (maxR <= 0.02) continue;

      const torus = new THREE.TorusGeometry(maxR + 0.0018, 0.0062, 10, 28);
      torus.rotateX(Math.PI / 2);
      torus.translate(cx, targetY, cz);
      rings.push(torus);
    }

    return rings;
  }

  /**
   * Swaps material finishes across 3 luxury themes with glare-free matte/satin board surfaces.
   */
  applyTheme(themeName) {
    this.themeName = themeName;
    if (!this.materials.whitePiece || !this.materials.blackPiece || !this.materials.board) {
      return;
    }

    const wMat = this.materials.whitePiece;
    const bMat = this.materials.blackPiece;
    const brdMat = this.materials.board;
    const goldMat = this.materials.goldAccent;

    if (goldMat) {
      if (themeName === 'wood') {
        goldMat.color.set('#d4a857');
        goldMat.roughness = 0.28;
      } else {
        goldMat.color.set('#e8c36e');
        goldMat.roughness = 0.22;
      }
      goldMat.needsUpdate = true;
    }

    for (const pMat of [wMat, bMat]) {
      const gu = pMat.userData?.goldUniforms;
      if (gu) {
        gu.uGoldStrength.value = themeName === 'wood' ? 0.65 : 1.0;
        gu.uGoldColor.value.set(themeName === 'wood' ? '#d8b263' : '#f2d178');
      }
    }

    if (themeName === 'marble') {
      wMat.map = this.baseTextures.whitePiece.map;
      wMat.normalMap = this.baseTextures.whitePiece.normalMap;
      wMat.roughnessMap = this.baseTextures.whitePiece.roughnessMap;
      // Warm creamy ivory tint so White pieces pop cleanly off cool light marble squares
      wMat.color.set('#f3dfbc');
      wMat.metalness = 0.0;
      wMat.roughness = 0.64;
      wMat.clearcoat = 0.18;
      wMat.clearcoatRoughness = 0.34;
      wMat.envMapIntensity = 0.88;

      bMat.map = this.baseTextures.blackPiece.map;
      bMat.normalMap = this.baseTextures.blackPiece.normalMap;
      bMat.roughnessMap = this.baseTextures.blackPiece.roughnessMap;
      bMat.color.set('#eaedf4');
      bMat.metalness = 0.04;
      bMat.roughness = 0.62;
      bMat.clearcoat = 0.18;
      bMat.clearcoatRoughness = 0.34;
      bMat.envMapIntensity = 0.95;

      // Cool honed marble board: subdued light squares for clear piece separation
      brdMat.map = this.baseTextures.board.map;
      brdMat.color.set('#cdd4de');
      brdMat.roughness = 0.92;
      brdMat.clearcoat = 0.0;
      brdMat.envMapIntensity = 0.28;
    } else if (themeName === 'wood') {
      wMat.map = this.woodTextures.boxwood;
      wMat.normalMap = this.baseTextures.whitePiece.normalMap;
      wMat.roughnessMap = null;
      wMat.color.set('#fae6c4');
      wMat.metalness = 0.0;
      wMat.roughness = 0.54;
      wMat.clearcoat = 0.12;
      wMat.clearcoatRoughness = 0.4;
      wMat.envMapIntensity = 0.75;

      bMat.map = this.woodTextures.rosewood;
      bMat.normalMap = this.baseTextures.blackPiece.normalMap;
      bMat.roughnessMap = null;
      bMat.color.set('#a86344');
      bMat.metalness = 0.02;
      bMat.roughness = 0.52;
      bMat.clearcoat = 0.14;
      bMat.clearcoatRoughness = 0.38;
      bMat.envMapIntensity = 0.8;

      brdMat.map = this.baseTextures.board.map;
      brdMat.color.set('#d7ad7c');
      brdMat.roughness = 0.88;
      brdMat.clearcoat = 0.0;
      brdMat.envMapIntensity = 0.32;
    } else if (themeName === 'obsidian') {
      wMat.map = null;
      wMat.normalMap = this.baseTextures.whitePiece.normalMap;
      wMat.roughnessMap = null;
      wMat.color.set('#e6ca8d');
      wMat.metalness = 0.52;
      wMat.roughness = 0.38;
      wMat.clearcoat = 0.15;
      wMat.clearcoatRoughness = 0.34;
      wMat.envMapIntensity = 1.0;

      bMat.map = this.baseTextures.blackPiece.map;
      bMat.normalMap = this.baseTextures.blackPiece.normalMap;
      bMat.roughnessMap = null;
      bMat.color.set('#464d5c');
      bMat.metalness = 0.25;
      bMat.roughness = 0.45;
      bMat.clearcoat = 0.18;
      bMat.clearcoatRoughness = 0.32;
      bMat.envMapIntensity = 0.95;

      brdMat.map = this.baseTextures.board.map;
      brdMat.color.set('#b8c0cf');
      brdMat.roughness = 0.88;
      brdMat.clearcoat = 0.0;
      brdMat.envMapIntensity = 0.35;
    }

    wMat.needsUpdate = true;
    bMat.needsUpdate = true;
    brdMat.needsUpdate = true;
  }

  squareToWorld(square) {
    const fileIdx = square.charCodeAt(0) - 97;
    const rankIdx = parseInt(square[1], 10) - 1;
    const x = (3.5 - fileIdx) * SQUARE_SIZE;
    const z = (-3.5 + rankIdx) * SQUARE_SIZE;
    return new THREE.Vector3(x, BOARD_TOP_Y, z);
  }

  _getCapturedSlotPosition(color, index) {
    const trayX = color === 'w' ? -4.35 : 4.35;
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = trayX + (col === 0 ? -0.27 : 0.27);
    const z = -2.25 + row * 0.64;
    return new THREE.Vector3(x, 0.092, z);
  }

  _populatePieceGroupMeshes(group, key, color) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    const proto = this.prototypes.get(key);
    if (!proto) return;
    const mat = color === 'w' ? this.materials.whitePiece : this.materials.blackPiece;
    for (const geo of proto.geometries) {
      const child = new THREE.Mesh(geo, mat);
      child.castShadow = true;
      child.receiveShadow = true;
      group.add(child);
    }
    if (proto.accentGeometries && this.materials.goldAccent) {
      for (const ringGeo of proto.accentGeometries) {
        const ring = new THREE.Mesh(ringGeo, this.materials.goldAccent);
        ring.receiveShadow = true;
        group.add(ring);
      }
    }
  }

  _createPieceGroup(id, type, color, square) {
    const key = `${color}_${type}`;
    if (!this.prototypes.has(key)) return null;
    const group = new THREE.Group();
    group.userData = { id, type, color, square };
    this._populatePieceGroupMeshes(group, key, color);
    if (square) {
      group.position.copy(this.squareToWorld(square));
    }
    this.scene.add(group);
    return group;
  }

  syncFromRules(rules) {
    if (this.prototypes.size === 0) return;

    this.animations = [];
    this._clearCaptureEffects();
    this._clearMoveTrails();
    for (const grp of this.activePieces.values()) {
      this.scene.remove(grp);
    }
    for (const grp of this.capturedPieces.values()) {
      this.scene.remove(grp);
    }
    this.activePieces.clear();
    this.capturedPieces.clear();

    for (const p of rules.getAllActivePieces()) {
      const grp = this._createPieceGroup(p.id, p.type, p.color, p.square);
      if (grp) this.activePieces.set(p.id, grp);
    }

    const whiteCaps = rules.capturedPieces.filter((p) => p.color === 'w');
    const blackCaps = rules.capturedPieces.filter((p) => p.color === 'b');
    whiteCaps.forEach((p, idx) => {
      const grp = this._createPieceGroup(p.id, p.type, p.color, null);
      if (grp) {
        grp.scale.setScalar(0.76);
        grp.position.copy(this._getCapturedSlotPosition('w', idx));
        grp.userData.square = null;
        this.capturedPieces.set(p.id, grp);
      }
    });
    blackCaps.forEach((p, idx) => {
      const grp = this._createPieceGroup(p.id, p.type, p.color, null);
      if (grp) {
        grp.scale.setScalar(0.76);
        grp.position.copy(this._getCapturedSlotPosition('b', idx));
        grp.userData.square = null;
        this.capturedPieces.set(p.id, grp);
      }
    });
  }

  _clearMoveTrails() {
    this.moveTrails = [];
    while (this.trailGroup.children.length > 0) {
      const c = this.trailGroup.children.pop();
      c.geometry?.dispose();
      c.material?.dispose();
    }
  }

  _clearCaptureEffects() {
    for (const fx of this.captureEffects) {
      fx.group?.parent?.remove(fx.group);
      fx.dispose?.();
    }
    this.captureEffects = [];
  }

  _spawnMoveTrail(fromSq, toSq) {
    this._clearMoveTrails();
    const pA = this.squareToWorld(fromSq);
    const pB = this.squareToWorld(toSq);
    pA.y = BOARD_TOP_Y + 0.04;
    pB.y = BOARD_TOP_Y + 0.04;
    const mid = pA.clone().lerp(pB, 0.5);
    mid.y += 0.44;
    const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.02, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: '#ffd670',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.trailGroup.add(mesh);
    this.moveTrails.push({ mesh, elapsed: 0, duration: 1.8 });
  }

  /**
   * Spawns a crisp 0.42s shockwave ring + miniature stone/gold impact fragments when a piece is taken.
   */
  _spawnCaptureImpact(worldPos, capturedColor) {
    const fxContainer = new THREE.Group();
    this.fxGroup.add(fxContainer);

    const ringGeo = new THREE.RingGeometry(0.14, 0.24, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffbe62',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(worldPos.x, BOARD_TOP_Y + 0.015, worldPos.z);
    fxContainer.add(ring);

    const shardGeo = new THREE.DodecahedronGeometry(0.045, 0);
    const shardColor = capturedColor === 'w' ? '#efe7d8' : '#737988';
    const shards = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? '#ffc96b' : shardColor,
        transparent: true,
        opacity: 0.95,
      });
      const m = new THREE.Mesh(shardGeo, mat);
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 1.1 + Math.random() * 1.4;
      m.position.set(worldPos.x, BOARD_TOP_Y + 0.22 + Math.random() * 0.22, worldPos.z);
      fxContainer.add(m);
      shards.push({
        mesh: m,
        vx: Math.cos(angle) * speed,
        vy: 1.5 + Math.random() * 1.6,
        vz: Math.sin(angle) * speed,
      });
    }

    this.captureEffects.push({
      group: fxContainer,
      ring,
      shards,
      elapsed: 0,
      duration: 0.42,
      dispose: () => {
        ringGeo.dispose();
        ringMat.dispose();
        shardGeo.dispose();
        shards.forEach((s) => s.mesh.material.dispose());
      },
    });
  }

  /**
   * Animates a move cleanly: attacker slides smoothly onto the target square, while captured pieces
   * react right on impact (knockback + spin + shatter-dissolve) and appear gently on the side tray.
   */
  animateTransition(transition, rules) {
    if (!transition) return 0;

    let maxDuration = 0.5;
    const movingGrp = this.activePieces.get(transition.movingId);
    const fromWorld = this.squareToWorld(transition.from);
    const toWorld = this.squareToWorld(transition.to);

    if (movingGrp) {
      if (transition.promoted && transition.newType) {
        const key = `${transition.color}_${transition.newType}`;
        this._populatePieceGroupMeshes(movingGrp, key, transition.color);
        movingGrp.userData.type = transition.newType;
      }

      const startPos = movingGrp.position.clone();
      movingGrp.userData.square = transition.to;
      const isKnight = movingGrp.userData.type === 'n';
      const dur = isKnight ? 0.58 : 0.5;
      maxDuration = Math.max(maxDuration, dur);
      this.animations.push({
        kind: 'move',
        mesh: movingGrp,
        startPos,
        endPos: toWorld,
        startScale: movingGrp.scale.x,
        endScale: 1,
        arcHeight: isKnight ? 0.96 : 0.42,
        delay: 0,
        elapsed: 0,
        duration: dur,
      });

      this._spawnMoveTrail(transition.from, transition.to);
    }

    if (transition.rookMove) {
      const rookGrp = this.activePieces.get(transition.rookMove.id);
      if (rookGrp) {
        rookGrp.userData.square = transition.rookMove.to;
        const rDur = 0.54;
        maxDuration = Math.max(maxDuration, rDur);
        this.animations.push({
          kind: 'move',
          mesh: rookGrp,
          startPos: rookGrp.position.clone(),
          endPos: this.squareToWorld(transition.rookMove.to),
          startScale: 1,
          endScale: 1,
          arcHeight: 0.34,
          delay: 0,
          elapsed: 0,
          duration: rDur,
        });
      }
    }

    if (transition.capturedRecord) {
      const capId = transition.capturedRecord.id;
      const capGrp = this.activePieces.get(capId);
      const impactDelay = maxDuration * 0.56;

      if (capGrp) {
        this.activePieces.delete(capId);
        const capWorld = capGrp.position.clone();
        const knockDir = toWorld.clone().sub(fromWorld);
        knockDir.y = 0;
        if (knockDir.lengthSq() < 1e-4) knockDir.set(0, 0, 1);
        knockDir.normalize();

        // Wait until strike contact, then knock back + spin + dissolve off the board
        const knockEnd = capWorld
          .clone()
          .addScaledVector(knockDir, 0.72)
          .add(new THREE.Vector3(0, 0.32, 0));

        this.animations.push({
          kind: 'captureKnock',
          mesh: capGrp,
          startPos: capWorld,
          endPos: knockEnd,
          spinSign: Math.random() < 0.5 ? 1 : -1,
          delay: impactDelay,
          elapsed: 0,
          duration: 0.34,
          capturedColor: transition.capturedRecord.color,
          impactOrigin: capWorld,
          impactTriggered: false,
          onComplete: () => {
            this.scene.remove(capGrp);
          },
        });

        // Gently materialize a neat trophy piece in the side tray after impact
        const trayGrp = this._createPieceGroup(
          capId,
          transition.capturedRecord.type,
          transition.capturedRecord.color,
          null,
        );
        if (trayGrp) {
          const capSameColor = rules.capturedPieces.filter(
            (p) => p.color === transition.capturedRecord.color,
          );
          const slotIdx = Math.max(0, capSameColor.length - 1);
          const slotPos = this._getCapturedSlotPosition(transition.capturedRecord.color, slotIdx);
          trayGrp.position.copy(slotPos);
          trayGrp.scale.setScalar(0.001);
          trayGrp.visible = false;
          trayGrp.userData.square = null;
          this.capturedPieces.set(capId, trayGrp);

          this.animations.push({
            kind: 'trayPop',
            mesh: trayGrp,
            startScale: 0.01,
            endScale: 0.76,
            delay: impactDelay + 0.14,
            elapsed: 0,
            duration: 0.22,
          });
        }
      }
    }

    return maxDuration;
  }

  setHighlights({
    selectedSquare = null,
    legalMoves = [],
    lastMove = null,
    checkedSquare = null,
    hintMove = null,
  }) {
    this.selectedSquare = selectedSquare;
    this.legalTargets.clear();
    legalMoves.forEach((m) => this.legalTargets.set(m.to, m));
    this.lastMove = lastMove;
    this.checkedSquare = checkedSquare;
    this.hintMove = hintMove;
    this._refreshHighlights();
  }

  _clearMoveIndicators() {
    for (const obj of this.moveIndicators) {
      this.scene.remove(obj);
      obj.geometry?.dispose();
      obj.material?.dispose();
    }
    this.moveIndicators = [];
  }

  _clearHintGroup() {
    while (this.hintGroup.children.length > 0) {
      const c = this.hintGroup.children.pop();
      c.geometry?.dispose();
      c.material?.dispose();
    }
  }

  _refreshHighlights() {
    for (const [sq, mesh] of this.squareOverlays.entries()) {
      let color = '#f2c15a';
      let opacity = 0;
      let useGlowGrid = false;

      if (this.lastMove) {
        if (sq === this.lastMove.from) {
          color = '#e0a43b';
          opacity = 0.26;
        } else if (sq === this.lastMove.to) {
          color = '#ffd56b';
          opacity = 0.42;
        }
      }
      if (this.selectedSquare === sq) {
        color = '#5ef7dc';
        opacity = 0.92;
        useGlowGrid = true;
      }
      if (this.hintMove && (sq === this.hintMove.from || sq === this.hintMove.to)) {
        color = '#38e2c7';
        opacity = 0.85;
        useGlowGrid = true;
      }

      const targetMap = useGlowGrid ? this.squareGlowTexture : null;
      const targetBlending = useGlowGrid ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (mesh.material.map !== targetMap || mesh.material.blending !== targetBlending) {
        mesh.material.map = targetMap;
        mesh.material.blending = targetBlending;
        mesh.material.needsUpdate = true;
      }
      mesh.material.color.set(color);
      mesh.material.opacity = opacity;
    }

    if (this.checkedSquare) {
      const pos = this.squareToWorld(this.checkedSquare);
      this.checkRingMesh.position.set(pos.x, BOARD_TOP_Y + 0.008, pos.z);
      this.checkRingMesh.visible = true;
    } else {
      this.checkRingMesh.visible = false;
    }

    this._clearMoveIndicators();
    const dotGeo = new THREE.CircleGeometry(SQUARE_SIZE * 0.16, 24);
    const capRingGeo = new THREE.RingGeometry(SQUARE_SIZE * 0.34, SQUARE_SIZE * 0.44, 28);

    for (const [toSq, move] of this.legalTargets.entries()) {
      const pos = this.squareToWorld(toSq);
      const isCapture = Boolean(move.captured || move.isCapture?.() || move.isEnPassant?.());
      const geo = isCapture ? capRingGeo.clone() : dotGeo.clone();
      const mat = new THREE.MeshBasicMaterial({
        color: isCapture ? '#ff7d4d' : '#53e3c6',
        transparent: true,
        opacity: isCapture ? 0.9 : 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const marker = new THREE.Mesh(geo, mat);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(pos.x, BOARD_TOP_Y + 0.012, pos.z);
      this.scene.add(marker);
      this.moveIndicators.push(marker);
    }
    dotGeo.dispose();
    capRingGeo.dispose();

    this._clearHintGroup();
    if (this.hintMove?.from && this.hintMove?.to) {
      const pA = this.squareToWorld(this.hintMove.from);
      const pB = this.squareToWorld(this.hintMove.to);
      pA.y = BOARD_TOP_Y + 0.12;
      pB.y = BOARD_TOP_Y + 0.12;
      const mid = pA.clone().lerp(pB, 0.5);
      mid.y += 0.85;
      const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.028, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: '#3cf2d3',
        transparent: true,
        opacity: 0.92,
      });
      this.hintGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

      const tipGeo = new THREE.ConeGeometry(0.08, 0.2, 12);
      const tipMat = new THREE.MeshBasicMaterial({ color: '#3cf2d3' });
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.position.copy(pB);
      const dir = pB.clone().sub(mid).normalize();
      tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.hintGroup.add(tip);
    }
  }

  _getResponsiveCameraConfig(orientation, preset) {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = Math.max(0.38, w / Math.max(1, h));
    const sign = orientation === 'w' ? -1 : 1;

    // Widen FOV slightly on portrait viewports, then solve distance so the full board & pieces fit cleanly
    const fov = aspect < 1 ? Math.min(54, 36 / Math.pow(aspect, 0.44)) : 36;
    const tanHalfY = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    const tanHalfX = tanHalfY * aspect;

    const endTarget = new THREE.Vector3(0, 0.24, 0);
    const basePos =
      preset === 'top'
        ? new THREE.Vector3(0, 9.6, sign * 0.42)
        : preset === 'angled'
          ? new THREE.Vector3(-sign * 3.8, 5.5, sign * 6.6)
          : new THREE.Vector3(0, 7.1, sign * 8.0);

    const offset = basePos.clone().sub(endTarget);
    const baseDist = offset.length();
    const dir = offset.clone().normalize();
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const frameBounds = [
      new THREE.Vector3(-3.42, 0.14, -3.42),
      new THREE.Vector3(3.42, 0.14, -3.42),
      new THREE.Vector3(-3.42, 0.14, 3.42),
      new THREE.Vector3(3.42, 0.14, 3.42),
      new THREE.Vector3(-2.55, 1.35, -2.55),
      new THREE.Vector3(2.55, 1.35, -2.55),
      new THREE.Vector3(-2.55, 1.35, 2.55),
      new THREE.Vector3(2.55, 1.35, 2.55),
    ];

    const maxSafeX = aspect < 1 ? 0.92 : 0.88;
    const minSafeY = -0.82;
    const maxSafeY = aspect < 1 ? 0.72 : 0.74;

    const fitsAtScale = (scale) => {
      const camPos = endTarget.clone().addScaledVector(dir, baseDist * scale);
      for (const p of frameBounds) {
        const d = p.clone().sub(camPos);
        const cz = d.dot(forward);
        if (cz <= 0.1) return false;
        const nx = Math.abs(d.dot(right) / (cz * tanHalfX));
        const ny = d.dot(up) / (cz * tanHalfY);
        if (nx > maxSafeX || ny < minSafeY || ny > maxSafeY) return false;
      }
      return true;
    };

    let lo = 1.0;
    let hi = 4.0;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) * 0.5;
      if (fitsAtScale(mid)) hi = mid;
      else lo = mid;
    }

    const endPos = endTarget.clone().addScaledVector(dir, baseDist * hi);
    return { fov, endPos, endTarget, maxDist: Math.max(16.0, endPos.length() * 1.5) };
  }

  setCameraView(orientation = this.orientation, preset = this.cameraPreset, immediate = false) {
    this.orientation = orientation;
    this.cameraPreset = preset;
    const { fov, endPos, endTarget, maxDist } = this._getResponsiveCameraConfig(orientation, preset);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = maxDist;

    if (immediate) {
      this.camera.position.copy(endPos);
      this.controls.target.copy(endTarget);
      this.controls.update();
      this.cameraTween = null;
      return;
    }

    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startTarget: this.controls.target.clone(),
      endTarget,
      elapsed: 0,
      duration: 0.55,
    };
  }

  _getSquareFromClientCoords(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const pieceRoots = Array.from(this.activePieces.values());
    const pieceHits = this.raycaster.intersectObjects(pieceRoots, true);
    if (pieceHits.length > 0) {
      let cur = pieceHits[0].object;
      while (cur) {
        if (cur.userData?.square) return cur.userData.square;
        cur = cur.parent;
      }
    }

    const squareHits = this.raycaster.intersectObjects(this.squareHitPlanes, false);
    if (squareHits.length > 0) {
      return squareHits[0].object.userData?.square || null;
    }
    return null;
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      this.activePointers.add(e.pointerId);
      if (this.activePointers.size > 1) {
        this._wasMultiTouch = true;
      } else if (this.activePointers.size === 1) {
        this._wasMultiTouch = false;
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
      }
      if (e.pointerType !== 'mouse') {
        this.hoverRingMesh.visible = false;
      }
    };

    this._onPointerUp = (e) => {
      const wasMulti = this._wasMultiTouch;
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) {
        this._wasMultiTouch = false;
      }
      if (wasMulti) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (dx * dx + dy * dy > 49) return;
      const sq = this._getSquareFromClientCoords(e.clientX, e.clientY);
      if (sq) {
        this.onSquareClick(sq);
      }
    };

    this._onPointerCancel = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) this._wasMultiTouch = false;
      this.hoverRingMesh.visible = false;
    };

    this._onPointerMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      const sq = this._getSquareFromClientCoords(e.clientX, e.clientY);
      if (sq !== this.hoveredSquare) {
        this.hoveredSquare = sq;
        if (sq) {
          const pos = this.squareToWorld(sq);
          this.hoverRingMesh.position.set(pos.x, BOARD_TOP_Y + 0.006, pos.z);
          this.hoverRingMesh.visible = true;
          dom.style.cursor = 'pointer';
        } else {
          this.hoverRingMesh.visible = false;
          dom.style.cursor = 'grab';
        }
      }
    };

    this._onResize = () => {
      if (this._disposed) return;
      const w = Math.max(1, this.container.clientWidth || window.innerWidth || 800);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight || 600);
      this.camera.aspect = w / h;
      if (!this.cameraTween) {
        const { fov, endPos, maxDist } = this._getResponsiveCameraConfig(
          this.orientation,
          this.cameraPreset,
        );
        this.camera.fov = fov;
        this.camera.position.copy(endPos);
        this.controls.maxDistance = maxDist;
        this.controls.update();
      }
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointerup', this._onPointerUp);
    dom.addEventListener('pointercancel', this._onPointerCancel);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('resize', this._onResize);
  }

  _animate() {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const now = this.clock.elapsedTime;

    if (this.cameraTween) {
      const tw = this.cameraTween;
      tw.elapsed += dt;
      const t = Math.min(1, tw.elapsed / tw.duration);
      const e = easeInOutCubic(t);
      this.camera.position.lerpVectors(tw.startPos, tw.endPos, e);
      this.controls.target.lerpVectors(tw.startTarget, tw.endTarget, e);
      if (t >= 1) this.cameraTween = null;
    }

    for (let i = this.animations.length - 1; i >= 0; i--) {
      const anim = this.animations[i];
      if (anim.delay > 0) {
        anim.delay -= dt;
        continue;
      }

      if (anim.kind === 'captureKnock' && !anim.impactTriggered) {
        anim.impactTriggered = true;
        this._spawnCaptureImpact(anim.impactOrigin, anim.capturedColor);
      }

      if (anim.kind === 'trayPop') {
        anim.mesh.visible = true;
      }

      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);

      if (anim.kind === 'captureKnock') {
        const e = easeOutCubic(t);
        anim.mesh.position.lerpVectors(anim.startPos, anim.endPos, e);
        anim.mesh.position.y += Math.sin(t * Math.PI) * 0.25;
        anim.mesh.rotation.z = anim.spinSign * e * 1.1;
        anim.mesh.rotation.y = anim.spinSign * e * 2.4;
        const s = Math.max(0.02, 1 - e * 0.96);
        anim.mesh.scale.setScalar(s);
      } else if (anim.kind === 'trayPop') {
        const e = easeOutCubic(t);
        const s = THREE.MathUtils.lerp(anim.startScale, anim.endScale, e);
        anim.mesh.scale.setScalar(s);
      } else {
        const e = easeInOutCubic(t);
        anim.mesh.position.lerpVectors(anim.startPos, anim.endPos, e);
        anim.mesh.position.y += Math.sin(t * Math.PI) * anim.arcHeight;
        const s = THREE.MathUtils.lerp(anim.startScale, anim.endScale, e);
        anim.mesh.scale.setScalar(s);
      }

      if (t >= 1) {
        if (anim.endPos && anim.kind === 'move') {
          anim.mesh.position.copy(anim.endPos);
          anim.mesh.scale.setScalar(anim.endScale);
        } else if (anim.kind === 'trayPop') {
          anim.mesh.scale.setScalar(anim.endScale);
        }
        anim.onComplete?.();
        this.animations.splice(i, 1);
      }
    }

    for (let i = this.captureEffects.length - 1; i >= 0; i--) {
      const fx = this.captureEffects[i];
      fx.elapsed += dt;
      const t = Math.min(1, fx.elapsed / fx.duration);
      const ringScale = 1 + t * 2.2;
      fx.ring.scale.setScalar(ringScale);
      fx.ring.material.opacity = Math.max(0, 0.9 * (1 - t));
      for (const s of fx.shards) {
        s.vy -= 7.5 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y = Math.max(BOARD_TOP_Y + 0.03, s.mesh.position.y + s.vy * dt);
        s.mesh.position.z += s.vz * dt;
        s.mesh.rotation.x += 8 * dt;
        s.mesh.rotation.y += 6 * dt;
        s.mesh.material.opacity = Math.max(0, 0.95 * (1 - t));
        s.mesh.scale.setScalar(Math.max(0.1, 1 - t * 0.7));
      }
      if (t >= 1) {
        this.fxGroup.remove(fx.group);
        fx.dispose();
        this.captureEffects.splice(i, 1);
      }
    }

    for (let i = this.moveTrails.length - 1; i >= 0; i--) {
      const tr = this.moveTrails[i];
      tr.elapsed += dt;
      const ratio = tr.elapsed / tr.duration;
      tr.mesh.material.opacity = Math.max(0, 0.72 * (1 - ratio));
      if (ratio >= 1) {
        this.trailGroup.remove(tr.mesh);
        tr.mesh.geometry?.dispose();
        tr.mesh.material?.dispose();
        this.moveTrails.splice(i, 1);
      }
    }

    if (this.checkRingMesh.visible) {
      this.checkRingMesh.material.opacity = 0.55 + 0.35 * Math.sin(now * 6.5);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._disposed = true;
    cancelAnimationFrame(this._rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointerup', this._onPointerUp);
    dom.removeEventListener('pointercancel', this._onPointerCancel);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('resize', this._onResize);
    this.controls.dispose();
    this.squareGlowTexture?.dispose();
    this.materials.goldAccent?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
