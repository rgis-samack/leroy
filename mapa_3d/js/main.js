import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
    STORE_BOUNDS,
    MAIN_AISLES_X,
    MAIN_AISLES_Z,
} from './store_config.js?v=20261219';
import { applyReportDataToSectors, connectDataBridge } from './bridge.js?v=20261219';

// ---- Compatibilidade & Perfil de Desempenho ----
const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth <= 768;
const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEVICE_MAX_DPR = isMobile ? 1.2 : 1.5;

// Polyfill seguro para navegadores antigos / TVs sem CanvasRenderingContext2D.roundRect
function drawRoundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        return;
    }
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
}

// Cores EXATAS da Navegação Rápida do mapa_3d original (store.js)
const ORIGINAL_SECTOR_COLORS = {
    1:  '#FF9800', // Materiais Básicos
    2:  '#8D6E63', // Madeiras
    3:  '#FBC02D', // Elétrica
    4:  '#9E9E9E', // Ferramentas
    5:  '#A1887F', // Pisos Laminados
    6:  '#E0E0E0', // Cerâmicas
    7:  '#03A9F4', // Sanitários
    8:  '#4DD0E1', // Encanamentos
    9:  '#4CAF50', // Jardim
    10: '#607D8B', // Ferragens
    11: '#E91E63', // Pintura
    12: '#9C27B0', // Decoração e Tapetes
    13: '#FFF59D', // Iluminação
    14: '#00BCD4', // Organização
    15: '#FF5722', // Cozinhas Planejadas
};

const sectorsData = [
    { id: 1,  code: '01', name: 'Materiais Básicos',   x: -1420, z: -820, width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[1],  corredores: 5 },
    { id: 2,  code: '02', name: 'Madeiras',            x: -475,  z: -820, width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[2],  corredores: 5 },
    { id: 3,  code: '03', name: 'Elétrica',            x: 475,   z: -820, width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[3],  corredores: 6 },
    { id: 4,  code: '04', name: 'Ferramentas',         x: 1420,  z: -820, width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[4],  corredores: 6 },

    { id: 5,  code: '05', name: 'Pisos Laminados',     x: -1420, z: -80,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[5],  corredores: 4 },
    { id: 6,  code: '06', name: 'Cerâmicas',           x: -475,  z: -80,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[6],  corredores: 5 },
    { id: 7,  code: '07', name: 'Sanitários',          x: 475,   z: -80,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[7],  corredores: 5 },
    { id: 8,  code: '08', name: 'Encanamentos',        x: 1420,  z: -80,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[8],  corredores: 5 },

    { id: 9,  code: '09', name: 'Jardim',              x: -1420, z: 660,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[9],  corredores: 5 },
    { id: 10, code: '10', name: 'Ferragens',           x: -475,  z: 660,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[10], corredores: 6 },
    { id: 11, code: '11', name: 'Pintura',             x: 475,   z: 660,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[11], corredores: 5 },
    { id: 12, code: '12', name: 'Decoração e Tapetes', x: 1420,  z: 660,  width: 820, length: 620, color: ORIGINAL_SECTOR_COLORS[12], corredores: 5 },

    { id: 13, code: '13', name: 'Iluminação',          x: -950,  z: 1310, width: 880, length: 420, color: ORIGINAL_SECTOR_COLORS[13], corredores: 6 },
    { id: 14, code: '14', name: 'Organização',         x: 0,     z: 1310, width: 880, length: 420, color: ORIGINAL_SECTOR_COLORS[14], corredores: 5 },
    { id: 15, code: '15', name: 'Cozinhas Planejadas', x: 950,   z: 1310, width: 880, length: 420, color: ORIGINAL_SECTOR_COLORS[15], corredores: 4 },
].map(s => ({
    ...s,
    progress: { Progresso_Num: 0, Areas_Faltantes: 0, Total_Area: 0, Areas_Contadas: 0, Breakdown: [], hasData: false },
}));

// ---- Estado (tudo inicia em branco até o PDF ser processado e enviado pelo dashboard) ----
const urlParams = new URLSearchParams(window.location.search);
let currentStoreNumber = (urlParams.get('store') || '').trim();
let currentDistrictNumber = (urlParams.get('district') || '').trim();
let currentClientName = 'LEROY MERLIN';
let activeSectorId = null;
let hoveredSectorId = null;
let sortedSectorsCache = [];
let currentSectorIndex = -1;

// Tour automático por inatividade (8s) com voo suave e contínuo entre setores
const IDLE_TIMEOUT_MS = 8000;
const TOUR_DWELL_MS = 3400;     // Tempo parado admirando/lendo o setor após a câmera chegar
const TOUR_FLIGHT_SEC = 2.2;    // Duração do trajeto suave entre um setor e outro
let idleTimer = null;
let tourStepTimer = null;
let tourQueue = [];
let tourActive = false;
let isInteracting = false;
let isCameraTweening = false;
let lastInteractionTs = performance.now();

// Recolhe Navegação Rápida automaticamente no celular para deixar o mapa 3D limpo
const listContainer = document.getElementById('sector-list-container');
if (window.innerWidth <= 768 && listContainer) {
    listContainer.classList.add('mobile-collapsed');
}

// ---- Inicialização WebGL Segura (compatível com Chrome, Edge, Firefox, Safari e celulares) ----
const container = document.getElementById('canvas-container');
let renderer;
try {
    renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        powerPreference: 'default',
        alpha: false,
    });
} catch (err) {
    document.getElementById('webgl-fallback').classList.remove('hidden');
    throw err;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe8eef2);
scene.fog = new THREE.Fog(0xe8eef2, 4200, 10500);

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DEVICE_MAX_DPR));
renderer.shadowMap.enabled = !isMobile; // Desliga sombras em smartphone para alto FPS e baixo uso de CPU
renderer.shadowMap.type = THREE.PCFShadowMap; // Mais leve e compatível que PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
container.appendChild(renderer.domElement);

renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault();
});

function getResponsiveFov() {
    const aspect = window.innerWidth / window.innerHeight;
    return aspect < 0.85 ? 54 : aspect < 1.1 ? 48 : 42;
}

const camera = new THREE.PerspectiveCamera(getResponsiveFov(), window.innerWidth / window.innerHeight, 20, 14500);

function getEntrancePose() {
    const aspect = window.innerWidth / window.innerHeight;
    if (aspect < 0.85) {
        // Smartphone em retrato: afasta um pouco para enquadrar toda a entrada + letreiro
        return { pos: { x: 0, y: 780, z: 3650 }, target: { x: 0, y: 120, z: 1120 } };
    }
    // Desktop / TV: abre direto na primeira entrada da loja mostrando o letreiro com o número da filial!
    return { pos: { x: 0, y: 470, z: 2920 }, target: { x: 0, y: 135, z: 1180 } };
}

const initialPose = getEntrancePose();
camera.position.set(initialPose.pos.x, initialPose.pos.y, initialPose.pos.z);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI / 2 - 0.07;
controls.minDistance = 420;
controls.maxDistance = 6200;
controls.target.set(initialPose.target.x, initialPose.target.y, initialPose.target.z);
controls.addEventListener('start', () => { isInteracting = true; lastInteractionTs = performance.now(); });
controls.addEventListener('end', () => { isInteracting = false; lastInteractionTs = performance.now(); });

// Iluminação leve (dispensa PMREMGenerator/RoomEnvironment pesado para rodar liso em qualquer navegador!)
scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.05));
const sunLight = new THREE.DirectionalLight(0xfffaf0, 1.25);
sunLight.position.set(1800, 3000, 2100);
if (!isMobile) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 200;
    sunLight.shadow.camera.far = 8200;
    sunLight.shadow.camera.left = -2600;
    sunLight.shadow.camera.right = 2600;
    sunLight.shadow.camera.top = 2600;
    sunLight.shadow.camera.bottom = -2600;
    sunLight.shadow.bias = -0.0007;
}
scene.add(sunLight);

// Luz de preenchimento frontal suave para destacar o letreiro da entrada
const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.45);
fillLight.position.set(-1200, 900, 2600);
scene.add(fillLight);

// ---- Piso arquitetônico (cobrindo 100% dos 15 setores) ----
function createFloorTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dde3e8';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 3);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

const groundPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(16000, 16000),
    new THREE.MeshStandardMaterial({ color: 0xe3e9ee, roughness: 0.96 })
);
groundPlane.rotation.x = -Math.PI / 2;
groundPlane.position.y = -24;
scene.add(groundPlane);

const slab = new THREE.Mesh(
    new THREE.BoxGeometry(STORE_BOUNDS.width, 22, STORE_BOUNDS.length),
    new THREE.MeshStandardMaterial({ map: createFloorTexture(), roughness: 0.68, metalness: 0.03 })
);
slab.position.set(STORE_BOUNDS.centerX, -11, STORE_BOUNDS.centerZ);
slab.receiveShadow = !isMobile;
scene.add(slab);

const borderFrame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(STORE_BOUNDS.width + 6, 24, STORE_BOUNDS.length + 6)),
    new THREE.LineBasicMaterial({ color: 0x78b833 })
);
borderFrame.position.copy(slab.position);
scene.add(borderFrame);

// Faixas dos corredores principais
const aisleMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
MAIN_AISLES_Z.forEach(z => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(STORE_BOUNDS.width - 120, 42), aisleMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0.5, z);
    scene.add(strip);
});
MAIN_AISLES_X.forEach(x => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(42, STORE_BOUNDS.length - 120), aisleMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, 0.45, STORE_BOUNDS.centerZ);
    scene.add(strip);
});

// ---- Arquitetura + Letreiro 3D DINÂMICO com número da filial (Store: XX do PDF) ----
let entranceSignFaceMat = null;

function createEntranceSignTexture(storeNum, clientName = 'LEROY MERLIN') {
    const num = String(storeNum || '').trim();
    const c = document.createElement('canvas');
    c.width = 768; c.height = 176;
    const ctx = c.getContext('2d');

    // Fundo branco arquitetônico com moldura verde Leroy
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 768, 176);
    ctx.strokeStyle = '#78B833';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 758, 166);

    // Triângulo verde Leroy Merlin
    ctx.fillStyle = '#78B833';
    ctx.beginPath();
    ctx.moveTo(106, 26);
    ctx.lineTo(42, 140);
    ctx.lineTo(170, 140);
    ctx.closePath();
    ctx.fill();

    // Nome do cliente (padrão LEROY MERLIN, atualizado pelo PDF se presente)
    const parts = String(clientName || 'LEROY MERLIN').trim().split(/\s+/);
    const line1 = parts[0] || 'LEROY';
    const line2 = parts.slice(1).join(' ') || 'MERLIN';
    ctx.fillStyle = '#78B833';
    ctx.font = '900 54px Segoe UI, Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(line1, 194, 62);
    ctx.fillStyle = '#1f2937';
    ctx.font = '900 50px Segoe UI, Arial, sans-serif';
    ctx.fillText(line2, 194, 118);

    // Bloco lateral direito apenas com a NUMERAÇÃO em destaque (em branco até chegar do PDF)
    if (num) {
        ctx.fillStyle = '#18202A';
        drawRoundRect(ctx, 512, 24, 224, 128, 18);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 88px Segoe UI, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(num, 624, 92);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

function updateStoreIdentity(storeNum, districtNum, clientName) {
    if (storeNum !== undefined && storeNum !== null) {
        currentStoreNumber = String(storeNum).trim();
    }
    if (districtNum !== undefined && districtNum !== null && String(districtNum).trim()) {
        currentDistrictNumber = String(districtNum).trim();
    }
    if (clientName !== undefined && clientName !== null && String(clientName).trim()) {
        currentClientName = String(clientName).trim();
    }
    const titleEl = document.getElementById('brand-title');
    if (titleEl) {
        titleEl.textContent = currentStoreNumber
            ? `${currentClientName} · ${currentStoreNumber}`
            : currentClientName;
    }
    const subEl = document.getElementById('brand-sub');
    if (subEl) {
        subEl.textContent = currentDistrictNumber
            ? `Samack RGIS ${currentDistrictNumber}`
            : 'Samack RGIS';
    }
    if (entranceSignFaceMat) {
        const old = entranceSignFaceMat.map;
        entranceSignFaceMat.map = createEntranceSignTexture(currentStoreNumber, currentClientName);
        entranceSignFaceMat.needsUpdate = true;
        if (old) old.dispose();
    }
}

(function buildArchitecture() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x78b833, roughness: 0.45, metalness: 0.12 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.65 });
    const wallH = 120;
    const thick = 26;

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(STORE_BOUNDS.width, wallH, thick), wallMat);
    backWall.position.set(0, wallH / 2, STORE_BOUNDS.minZ + thick / 2);
    backWall.receiveShadow = !isMobile;
    scene.add(backWall);

    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(STORE_BOUNDS.width, 16, thick + 6), trimMat);
    backTrim.position.set(0, wallH + 8, STORE_BOUNDS.minZ + thick / 2);
    scene.add(backTrim);

    const dockMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.35 });
    [-1420, -475, 475, 1420].forEach(dx => {
        const dock = new THREE.Mesh(new THREE.BoxGeometry(220, 92, 30), dockMat);
        dock.position.set(dx, 46, STORE_BOUNDS.minZ + thick / 2 + 2);
        scene.add(dock);
    });

    [STORE_BOUNDS.minX + thick / 2, STORE_BOUNDS.maxX - thick / 2].forEach(wx => {
        const side = new THREE.Mesh(new THREE.BoxGeometry(thick, wallH * 0.7, STORE_BOUNDS.length), wallMat);
        side.position.set(wx, (wallH * 0.7) / 2, STORE_BOUNDS.centerZ);
        scene.add(side);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(thick + 6, 12, STORE_BOUNDS.length), trimMat);
        cap.position.set(wx, wallH * 0.7 + 6, STORE_BOUNDS.centerZ);
        scene.add(cap);
    });

    const colGeo = new THREE.BoxGeometry(22, 195, 22);
    MAIN_AISLES_X.forEach(cx => {
        [-1190, -450, 290, 1035].forEach(cz => {
            const col = new THREE.Mesh(colGeo, steelMat);
            col.position.set(cx, 97.5, cz);
            scene.add(col);
        });
    });

    // Pórtico da Entrada Principal + Tapete de entrada + Letreiro dinâmico frente/verso
    const facadeZ = STORE_BOUNDS.maxZ - 28;
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(118, 200, 46), wallMat);
    leftPillar.position.set(-540, 100, facadeZ);
    const rightPillar = leftPillar.clone();
    rightPillar.position.x = 540;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1200, 38, 56), trimMat);
    lintel.position.set(0, 206, facadeZ);
    scene.add(leftPillar, rightPillar, lintel);

    // Tapete de boas-vindas verde na entrada
    const welcomeMat = new THREE.Mesh(
        new THREE.PlaneGeometry(780, 108),
        new THREE.MeshBasicMaterial({ color: 0x78b833, transparent: true, opacity: 0.25 })
    );
    welcomeMat.rotation.x = -Math.PI / 2;
    welcomeMat.position.set(0, 0.7, facadeZ - 28);
    scene.add(welcomeMat);

    // Letreiro 3D com nome LEROY MERLIN + número da filial dinâmico
    entranceSignFaceMat = new THREE.MeshBasicMaterial({ map: createEntranceSignTexture(currentStoreNumber, currentClientName) });
    const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(690, 158, 24),
        [wallMat, wallMat, wallMat, wallMat, entranceSignFaceMat, entranceSignFaceMat]
    );
    signBoard.position.set(0, 304, facadeZ);
    signBoard.castShadow = !isMobile;
    scene.add(signBoard);

    // Checkouts / Caixas estilizados logo atrás da entrada
    const counterMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
    for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const cx = i * 200 + (i > 0 ? 120 : -120);
        const cz = STORE_BOUNDS.maxZ - 125;
        const counter = new THREE.Mesh(new THREE.BoxGeometry(28, 32, 86), counterMat);
        counter.position.set(cx, 16, cz);
        const belt = new THREE.Mesh(new THREE.BoxGeometry(18, 4, 52), beltMat);
        belt.position.set(cx, 33, cz);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 44, 6), steelMat);
        post.position.set(cx, 54, cz - 28);
        const topper = new THREE.Mesh(new THREE.BoxGeometry(12, 10, 12), trimMat);
        topper.position.set(cx, 78, cz - 28);
        scene.add(counter, belt, post, topper);
    }
})();
updateStoreIdentity(currentStoreNumber);

// ---- Utilitário de tonalidades baseadas na cor EXATA do setor ----
function shadeColor(hex, lightnessOffset = 0, satOffset = 0) {
    const c = new THREE.Color(hex);
    const hsl = {};
    c.getHSL(hsl);
    c.setHSL(hsl.h, Math.min(1, Math.max(0, hsl.s + satOffset)), Math.min(0.92, Math.max(0.18, hsl.l + lightnessOffset)));
    return c;
}

// ---- Atributos no chão: Layout de estoque do Modelo 4 + MAIS prateleiras na cor da Navegação Rápida ----
const sectorPickMeshes = [];
const sectorVisuals = new Map();
const sectorRackAnchors = new Map(); // Coordenadas reais das faces de prateleira para encostar escadas e paradas de auditoria!

const rackPostGeo = new THREE.BoxGeometry(22, 60, 112);   // Gôndola baixa (C050)
const tallRackGeo = new THREE.BoxGeometry(26, 126, 118);  // Porta-pallet alto (C070)
const boxGeo = new THREE.BoxGeometry(23, 21, 44);

function makeFloorPadTexture(sector) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 384;
    const ctx = c.getContext('2d');
    const tint = new THREE.Color(sector.color);
    const r = Math.round(248 - (1 - tint.r) * 18);
    const g = Math.round(248 - (1 - tint.g) * 18);
    const b = Math.round(248 - (1 - tint.b) * 18);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, 512, 384);
    ctx.strokeStyle = sector.color;
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 500, 372);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.font = '900 170px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sector.code, 256, 192);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function makeSectorLabelTexture(sector) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 172;
    const ctx = c.getContext('2d');
    const prog = sector.progress ? sector.progress.Progresso_Num : 0;

    ctx.fillStyle = 'rgba(25, 25, 25, 0.94)';
    drawRoundRect(ctx, 6, 6, 500, 160, 20);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = sector.color;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px Segoe UI, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sector.name, 256, 50);

    const barW = 412;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    drawRoundRect(ctx, 50, 88, barW, 28, 14);
    ctx.fill();

    if (prog > 0) {
        ctx.fillStyle = sector.color;
        drawRoundRect(ctx, 50, 88, Math.max(20, barW * (Math.min(prog, 100) / 100)), 28, 14);
        ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Segoe UI, Arial, sans-serif';
    ctx.fillText(`${prog.toFixed(prog % 1 === 0 ? 0 : 2)}% Concluído`, 256, 142);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

const sharedBoxMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 });

sectorsData.forEach(sector => {
    const pad = new THREE.Mesh(
        new THREE.BoxGeometry(sector.width, 3, sector.length),
        new THREE.MeshStandardMaterial({ map: makeFloorPadTexture(sector), roughness: 0.72, metalness: 0.03 })
    );
    pad.position.set(sector.x, 1.5, sector.z);
    pad.receiveShadow = !isMobile;
    pad.userData = { sectorId: sector.id };
    scene.add(pad);
    sectorPickMeshes.push(pad);

    const barMaxW = sector.width - 60;
    const barBg = new THREE.Mesh(
        new THREE.BoxGeometry(barMaxW, 4, 16),
        new THREE.MeshBasicMaterial({ color: 0xcbd5e1 })
    );
    barBg.position.set(sector.x, 4, sector.z + sector.length / 2 - 20);
    scene.add(barBg);

    const barFill = new THREE.Mesh(
        new THREE.BoxGeometry(1, 6, 16),
        new THREE.MeshBasicMaterial({ color: shadeColor(sector.color, -0.05) })
    );
    barFill.position.set(sector.x - barMaxW / 2, 5, sector.z + sector.length / 2 - 20);
    scene.add(barFill);

    const hiMat = new THREE.LineBasicMaterial({ color: sector.color, transparent: true, opacity: 0 });
    const hiEdge = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(sector.width + 12, 18, sector.length + 12)),
        hiMat
    );
    hiEdge.position.set(sector.x, 9, sector.z);
    scene.add(hiEdge);

    // Prateleiras densas na tonalidade exata do setor
    const cols = sector.corredores;
    const usableW = sector.width - 150;
    const frontZ = sector.z + sector.length * 0.21;
    const backZ = sector.z - sector.length * 0.21;
    const shortRow = sector.length < 500;
    const dummy = new THREE.Object3D();

    const c050FrameMat = new THREE.MeshStandardMaterial({
        color: shadeColor(sector.color, -0.20, 0.05),
        roughness: 0.45,
        metalness: 0.45,
        wireframe: true,
    });
    const c070FrameMat = new THREE.MeshStandardMaterial({
        color: shadeColor(sector.color, -0.28, 0.08),
        roughness: 0.45,
        metalness: 0.52,
        wireframe: true,
    });

    const c050Frames = new THREE.InstancedMesh(rackPostGeo, c050FrameMat, cols);
    const c070Frames = new THREE.InstancedMesh(tallRackGeo, c070FrameMat, cols);

    const c050BoxCount = cols * 4;
    const c070BoxCount = cols * 6;
    const c050Boxes = new THREE.InstancedMesh(boxGeo, sharedBoxMat, c050BoxCount);
    const c070Boxes = new THREE.InstancedMesh(boxGeo, sharedBoxMat, c070BoxCount);
    if (!isMobile) {
        c050Boxes.castShadow = true; c050Boxes.receiveShadow = true;
        c070Boxes.castShadow = true; c070Boxes.receiveShadow = true;
    }

    const anchors = [];
    let i50 = 0, i70 = 0;
    for (let c = 0; c < cols; c++) {
        const rx = sector.x - usableW / 2 + (cols > 1 ? (c / (cols - 1)) * usableW : usableW / 2);
        anchors.push({ rx, frontZ, backZ, isOuterLeft: c === 0, isOuterRight: c === cols - 1 });

        dummy.position.set(rx, 32, frontZ);
        dummy.scale.set(1, shortRow ? 0.92 : 1.0, shortRow ? 0.72 : 1.0);
        dummy.updateMatrix();
        c050Frames.setMatrixAt(c, dummy.matrix);

        dummy.position.set(rx, 66, backZ);
        dummy.scale.set(1, shortRow ? 0.84 : 1.0, shortRow ? 0.72 : 1.0);
        dummy.updateMatrix();
        c070Frames.setMatrixAt(c, dummy.matrix);

        for (let lv = 0; lv < 2; lv++) {
            for (let sl = 0; sl < 2; sl++) {
                dummy.position.set(rx, 17 + lv * 27, frontZ + (sl === 0 ? -24 : 24));
                dummy.scale.set(1, 0.95, shortRow ? 0.7 : 0.92);
                dummy.updateMatrix();
                c050Boxes.setMatrixAt(i50++, dummy.matrix);
            }
        }
        for (let lv = 0; lv < 3; lv++) {
            for (let sl = 0; sl < 2; sl++) {
                dummy.position.set(rx, 20 + lv * 37, backZ + (sl === 0 ? -28 : 28));
                dummy.scale.set(1.05, 1.04, shortRow ? 0.7 : 0.95);
                dummy.updateMatrix();
                c070Boxes.setMatrixAt(i70++, dummy.matrix);
            }
        }
    }
    c050Frames.instanceMatrix.needsUpdate = true;
    c070Frames.instanceMatrix.needsUpdate = true;
    c050Boxes.instanceMatrix.needsUpdate = true;
    c070Boxes.instanceMatrix.needsUpdate = true;
    scene.add(c050Frames, c070Frames, c050Boxes, c070Boxes);
    sectorRackAnchors.set(sector.id, { anchors, frontZ, backZ });

    // Palete de apoio apoiado no chão junto à entrada do setor (visível quando setor está em contagem!)
    const palletGroup = new THREE.Group();
    const woodBase = new THREE.Mesh(
        new THREE.BoxGeometry(48, 5, 38),
        new THREE.MeshStandardMaterial({ color: 0xb68b5a, roughness: 0.9 })
    );
    woodBase.position.y = 2.5;
    const pBox1 = new THREE.Mesh(
        new THREE.BoxGeometry(20, 16, 20),
        new THREE.MeshStandardMaterial({ color: shadeColor(sector.color, -0.02, 0.05), roughness: 0.7 })
    );
    pBox1.position.set(-11, 13, -5);
    const pBox2 = new THREE.Mesh(
        new THREE.BoxGeometry(18, 12, 18),
        new THREE.MeshStandardMaterial({ color: 0xc8a982, roughness: 0.85 })
    );
    pBox2.position.set(12, 11, 6);
    palletGroup.add(woodBase, pBox1, pBox2);
    palletGroup.position.set(sector.x - sector.width / 2 + 54, 0, sector.z + sector.length / 2 - 58);
    scene.add(palletGroup);

    // Placa aérea do setor
    const signMat = new THREE.SpriteMaterial({ map: makeSectorLabelTexture(sector) });
    const signSprite = new THREE.Sprite(signMat);
    signSprite.position.set(sector.x, 185, sector.z);
    signSprite.scale.set(220, 74, 1);
    scene.add(signSprite);

    sectorVisuals.set(sector.id, {
        barFill, barMaxW, hiMat, c050Boxes, c070Boxes, c050BoxCount, c070BoxCount, signMat, palletGroup,
    });
});

function refreshSectorVisuals() {
    const tmpColor = new THREE.Color();
    const pendingGray = new THREE.Color('#cbd5e1');

    sectorsData.forEach(sector => {
        const v = sectorVisuals.get(sector.id);
        if (!v) return;
        const p = sector.progress;
        const b50 = p.Breakdown.find(b => b.setor === 'C050');
        const b70 = p.Breakdown.find(b => b.setor === 'C070');

        const fillW = Math.max(2, v.barMaxW * (Math.min(p.Progresso_Num, 100) / 100));
        v.barFill.scale.x = fillW;
        v.barFill.position.x = sector.x - v.barMaxW / 2 + fillW / 2;

        // Mostra palete de apoio no chão enquanto houver contagem em aberto (<100%), oculta quando 100% organizado!
        v.palletGroup.visible = p.hasData && p.Areas_Faltantes > 0;

        const paintBoxes = (mesh, count, subData) => {
            const pct = subData ? subData.progresso : (p.hasData ? p.Progresso_Num : 0);
            const doneCount = p.hasData ? Math.round((pct / 100) * count) : 0;
            for (let i = 0; i < count; i++) {
                if (i < doneCount) {
                    const lOff = ((i % 3) - 1) * 0.06;
                    tmpColor.copy(shadeColor(sector.color, lOff, 0.04));
                } else {
                    tmpColor.copy(pendingGray);
                }
                mesh.setColorAt(i, tmpColor);
            }
            mesh.instanceColor.needsUpdate = true;
        };

        paintBoxes(v.c050Boxes, v.c050BoxCount, b50);
        paintBoxes(v.c070Boxes, v.c070BoxCount, b70 || b50);

        const old = v.signMat.map;
        v.signMat.map = makeSectorLabelTexture(sector);
        v.signMat.needsUpdate = true;
        if (old) old.dispose();
    });
}

// ---- Carrinhos / Empilhadeiras elétricas nos corredores principais (6 horizontais + 3 verticais) ----
const carts = [];
const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.5 });

function createCart(bodyHex, carryHex) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.4, metalness: 0.25 });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(28, 16, 48), bodyMat);
    chassis.position.set(0, 12, 0);
    if (!isMobile) chassis.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(24, 24, 22), darkMetalMat);
    cab.position.set(0, 30, -7);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(20, 48, 4), darkMetalMat);
    mast.position.set(0, 26, 25);
    const forks = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 28), darkMetalMat);
    forks.position.set(0, 7, 36);
    const palletBox = new THREE.Mesh(
        new THREE.BoxGeometry(22, 18, 22),
        new THREE.MeshStandardMaterial({ color: carryHex, roughness: 0.65 })
    );
    palletBox.position.set(0, 17, 38);
    g.add(chassis, cab, mast, forks, palletBox);
    return g;
}

[
    { z: -450, x: -1500, dir: 1,  speed: 118, color: 0xf59e0b, box: 0x78b833 },
    { z: -450, x:  900,  dir: -1, speed: 104, color: 0x78b833, box: 0xc09e7a },
    { z:  290, x: -800,  dir: 1,  speed: 130, color: 0x78b833, box: 0xff9800 },
    { z:  290, x:  1300, dir: -1, speed: 112, color: 0xf59e0b, box: 0x03a9f4 },
    { z: 1035, x: -1200, dir: 1,  speed: 124, color: 0xf59e0b, box: 0x9c27b0 },
    { z: 1035, x:  600,  dir: -1, speed: 116, color: 0x78b833, box: 0xe91e63 },
].forEach(cfg => {
    const cart = createCart(cfg.color, cfg.box);
    cart.position.set(cfg.x, 0, cfg.z);
    scene.add(cart);
    carts.push({ obj: cart, axis: 'x', min: -1850, max: 1850, dir: cfg.dir, speed: cfg.speed });
});

[
    { x: -948, z: -700, dir: 1,  speed: 96,  color: 0x78b833, box: 0x4caf50 },
    { x:  0,   z:  600, dir: -1, speed: 104, color: 0xf59e0b, box: 0x00bcd4 },
    { x:  948, z: -200, dir: 1,  speed: 92,  color: 0x78b833, box: 0xff5722 },
].forEach(cfg => {
    const cart = createCart(cfg.color, cfg.box);
    cart.position.set(cfg.x, 0, cfg.z);
    scene.add(cart);
    carts.push({ obj: cart, axis: 'z', min: -1120, max: 1500, dir: cfg.dir, speed: cfg.speed });
});

// ---- Funcionários 3D COERENTES (escadas encostadas em racks reais, auditores com scanner LED e reposição com carrinho manual!) ----
const workers = [];
(function buildCoherentWorkers() {
    const hatColors = [0xffffff, 0xffcc00, 0x0284c7, 0xf59e0b];
    const uniformMat = new THREE.MeshStandardMaterial({ color: 0x78b833, roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf5c6a5, roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.4 });
    const scannerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const cartSteelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.4 });

    // Geometrias compartilhadas (economiza memória e draw calls!)
    const legGeo = new THREE.BoxGeometry(1.6, 6.2, 2.0);
    const torsoGeo = new THREE.BoxGeometry(4.6, 7.0, 2.9);
    const headGeo = new THREE.BoxGeometry(3.1, 3.1, 3.1);
    const hatGeo = new THREE.CylinderGeometry(1.6, 2.1, 1.5, 10);
    const armGeo = new THREE.BoxGeometry(1.4, 5.6, 1.5);
    const poleGeo = new THREE.CylinderGeometry(0.48, 0.48, 30, 6);
    const rungGeo = new THREE.BoxGeometry(5.2, 0.6, 1.2);
    const footPadGeo = new THREE.BoxGeometry(1.5, 0.6, 2.2);

    const createArticulatedPerson = (role, hatColor) => {
        const g = new THREE.Group();

        const leftLeg = new THREE.Mesh(legGeo, pantsMat);
        leftLeg.position.set(-1.15, 3.1, 0);
        const rightLeg = new THREE.Mesh(legGeo, pantsMat);
        rightLeg.position.set(1.15, 3.1, 0);

        const torso = new THREE.Mesh(torsoGeo, uniformMat);
        torso.position.set(0, 9.7, 0);
        if (!isMobile) torso.castShadow = true;

        const head = new THREE.Mesh(headGeo, skinMat);
        head.position.set(0, 14.9, 0);
        const hat = new THREE.Mesh(hatGeo, new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.35 }));
        hat.position.set(0, 2.1, 0);
        head.add(hat);

        const leftArm = new THREE.Mesh(armGeo, uniformMat);
        leftArm.position.set(-3.0, 10.6, 0);
        const rightArm = new THREE.Mesh(armGeo, uniformMat);
        rightArm.position.set(3.0, 10.6, 0);

        let led = null;
        if (role === 'auditor') {
            // Coletor de dados RGIS + LED verde na mão direita
            const scanner = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 2.2), scannerMat);
            scanner.position.set(0, -2.5, 1.4);
            led = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), ledMat.clone());
            led.position.set(0, -2.1, 2.6);
            rightArm.add(scanner, led);
            rightArm.rotation.x = -0.8;
        } else if (role === 'ladder') {
            // Mão esquerda apoia no rack/escada, mão direita com coletor/prancheta conferindo a caixa da prateleira
            leftArm.rotation.x = -1.05;
            rightArm.rotation.x = -1.15;
            const clip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 2.1), scannerMat);
            clip.position.set(0, -2.6, 1.1);
            led = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 6), ledMat.clone());
            led.position.set(0, -2.3, 2.2);
            rightArm.add(clip, led);
        } else if (role === 'pusher') {
            // Ambas as mãos estendidas exatamente na alça do carrinho manual!
            leftArm.rotation.x = -1.25;
            rightArm.rotation.x = -1.25;
            leftArm.position.set(-2.9, 10.6, 1.6);
            rightArm.position.set(2.9, 10.6, 1.6);
        }

        g.add(leftLeg, rightLeg, torso, head, leftArm, rightArm);
        return { g, leftLeg, rightLeg, leftArm, rightArm, head, led };
    };

    const createGroundedLadder = () => {
        // Escada apoiada em rack com inclinação realista e sapatas assentadas no chão (y=0)
        const lg = new THREE.Group();
        const tilt = 0.22; // ~12.5° inclinada para o rack à frente (+Z)
        const body = new THREE.Group();
        const p1 = new THREE.Mesh(poleGeo, ladderMat); p1.position.set(-2.6, 15, 0);
        const p2 = new THREE.Mesh(poleGeo, ladderMat); p2.position.set(2.6, 15, 0);
        body.add(p1, p2);
        for (let i = 0; i < 6; i++) {
            const rung = new THREE.Mesh(rungGeo, ladderMat);
            rung.position.set(0, 4 + i * 4.5, 0);
            body.add(rung);
        }
        body.rotation.x = tilt;
        lg.add(body);
        // Sapatas no piso
        const f1 = new THREE.Mesh(footPadGeo, darkMetalMat); f1.position.set(-2.6, 0.3, 0);
        const f2 = new THREE.Mesh(footPadGeo, darkMetalMat); f2.position.set(2.6, 0.3, 0);
        lg.add(f1, f2);
        return lg;
    };

    // 1. OPERADORES DE ESCADA encostados diretamente nas prateleiras C070 reais (1 por setor!)
    sectorsData.forEach((sector, idx) => {
        const info = sectorRackAnchors.get(sector.id);
        if (!info || !info.anchors.length) return;
        const anchor = info.anchors[idx % 2 === 0 ? 0 : info.anchors.length - 1];
        const sideDir = idx % 2 === 0 ? -1 : 1; // Encosta pelo lado livre da prateleira

        const grp = new THREE.Group();
        const ladder = createGroundedLadder();
        grp.add(ladder);

        const p = createArticulatedPerson('ladder', hatColors[idx % hatColors.length]);
        // Pés firmes no 2º degrau real da escada inclinada!
        p.g.position.set(0, 8.2, 0.4);
        grp.add(p.g);

        const sc = 1.95;
        grp.scale.set(sc, sc, sc);
        // Posição exatamente rente à lateral real do rack C070 (metade da largura 13 + distância da escada)
        grp.position.set(anchor.rx + sideDir * 35, 0, anchor.backZ);
        // Vira de frente para o rack!
        grp.rotation.y = sideDir < 0 ? Math.PI / 2 : -Math.PI / 2;
        scene.add(grp);

        workers.push({
            role: 'ladder',
            group: grp,
            ...p,
            offset: idx * 0.9,
        });
    });

    // 2. AUDITORES COM COLETOR RGIS (caminham nos corredores e PARAM para bipar/contar prateleiras!)
    for (let i = 0; i < 14; i++) {
        const grp = new THREE.Group();
        const p = createArticulatedPerson('auditor', hatColors[(i + 1) % hatColors.length]);
        grp.add(p.g);
        const sc = 1.85;
        grp.scale.set(sc, sc, sc);

        const onZ = i % 2 === 0;
        const laneVal = onZ
            ? MAIN_AISLES_X[i % MAIN_AISLES_X.length] + ((i % 2 === 0 ? 1 : -1) * 26)
            : MAIN_AISLES_Z[1 + (i % 3)] + ((i % 2 === 0 ? 1 : -1) * 26);

        if (onZ) grp.position.set(laneVal, 0, -980 + (i * 190) % 2300);
        else grp.position.set(-1650 + (i * 310) % 3300, 0, laneVal);
        scene.add(grp);

        workers.push({
            role: 'auditor',
            group: grp,
            axis: onZ ? 'z' : 'x',
            min: onZ ? -1120 : -1840,
            max: onZ ? 1500 : 1840,
            dir: i % 2 === 0 ? 1 : -1,
            speed: 62 + (i % 4) * 9,
            state: 'walk',
            stateTimer: 2.5 + (i % 4) * 1.4,
            ...p,
            offset: i * 1.31,
        });
    }

    // 3. OPERADORES EMPURRANDO CARRINHO MANUAL COM CAIXAS (100% coerente nos corredores!)
    const pusherLanes = [
        { axis: 'x', lane: 290,  pos: -1400, dir: 1,  boxCol: 0xff9800 },
        { axis: 'x', lane: 1035, pos: 1100,  dir: -1, boxCol: 0x9c27b0 },
        { axis: 'x', lane: -450, pos: 300,   dir: 1,  boxCol: 0x03a9f4 },
        { axis: 'z', lane: -948, pos: 400,   dir: -1, boxCol: 0x4caf50 },
        { axis: 'z', lane: 948,  pos: -500,  dir: 1,  boxCol: 0xe91e63 },
    ];
    pusherLanes.forEach((cfg, idx) => {
        const grp = new THREE.Group();
        const p = createArticulatedPerson('pusher', hatColors[idx % hatColors.length]);
        grp.add(p.g);

        // Carrinho plataforma com alça na frente (+Z) exatamente nas mãos do operador
        const cart = new THREE.Group();
        const deck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.4, 12.5), cartSteelMat);
        deck.position.set(0, 2.2, 11.2);
        const handleBar = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.8, 0.8), cartSteelMat);
        handleBar.position.set(0, 9.8, 5.2);
        const h1 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 8, 6), cartSteelMat);
        h1.position.set(-3.8, 6.0, 5.2);
        const h2 = h1.clone(); h2.position.x = 3.8;
        const b1 = new THREE.Mesh(
            new THREE.BoxGeometry(7.2, 4.8, 6.2),
            new THREE.MeshStandardMaterial({ color: cfg.boxCol, roughness: 0.72 })
        );
        b1.position.set(0, 5.3, 10.2);
        const b2 = new THREE.Mesh(
            new THREE.BoxGeometry(5.6, 3.6, 4.6),
            new THREE.MeshStandardMaterial({ color: 0xc8a982, roughness: 0.85 })
        );
        b2.position.set(0, 9.4, 11.0);
        cart.add(deck, handleBar, h1, h2, b1, b2);
        grp.add(cart);

        const sc = 1.9;
        grp.scale.set(sc, sc, sc);
        if (cfg.axis === 'x') grp.position.set(cfg.pos, 0, cfg.lane + 24);
        else grp.position.set(cfg.lane + 24, 0, cfg.pos);
        scene.add(grp);

        workers.push({
            role: 'pusher',
            group: grp,
            axis: cfg.axis,
            min: cfg.axis === 'x' ? -1820 : -1100,
            max: cfg.axis === 'x' ? 1820 : 1480,
            dir: cfg.dir,
            speed: 52 + idx * 6,
            ...p,
            offset: idx * 2.1,
        });
    });
})();

// ---- Câmera com Voo Suave Contínuo (desliza de um setor ao outro sem corte/teleporte) ----
function flyTo(pos, lookAt, duration = 1.85, onDone = null) {
    if (!window.gsap) {
        camera.position.set(pos.x, pos.y, pos.z);
        controls.target.set(lookAt.x, lookAt.y, lookAt.z);
        controls.update();
        if (onDone) onDone();
        return;
    }

    gsap.killTweensOf(camera.position);
    gsap.killTweensOf(controls.target);

    // Pausar temporariamente o damping evita trancos ou briga do OrbitControls durante o trajeto
    const wasDamping = controls.enableDamping;
    controls.enableDamping = false;
    isCameraTweening = true;

    // Trajetória em arco suave: eleva levemente no meio do percurso para ir de um setor ao outro sem cortar gôndolas
    const startPos = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    const startTarget = { x: controls.target.x, y: controls.target.y, z: controls.target.z };
    const dist = Math.hypot(pos.x - startPos.x, pos.z - startPos.z);
    const arcLift = Math.min(480, dist * 0.18);
    const midY = Math.max(startPos.y, pos.y) + arcLift;

    if (flyTo._proxy) gsap.killTweensOf(flyTo._proxy);
    const proxy = { t: 0 };
    flyTo._proxy = proxy;

    gsap.to(proxy, {
        t: 1,
        duration,
        ease: 'power2.inOut',
        onUpdate: () => {
            const u = proxy.t;
            const inv = 1 - u;

            // Interpolação linear em X/Z e curva Bézier quadrática suave em Y (voo contínuo sobre a loja)
            camera.position.x = startPos.x + (pos.x - startPos.x) * u;
            camera.position.z = startPos.z + (pos.z - startPos.z) * u;
            camera.position.y = inv * inv * startPos.y + 2 * inv * u * midY + u * u * pos.y;

            controls.target.x = startTarget.x + (lookAt.x - startTarget.x) * u;
            controls.target.y = startTarget.y + (lookAt.y - startTarget.y) * u;
            controls.target.z = startTarget.z + (lookAt.z - startTarget.z) * u;
            controls.update();
        },
        onComplete: () => {
            controls.enableDamping = wasDamping;
            isCameraTweening = false;
            if (onDone) onDone();
        },
    });
}
flyTo._proxy = null;

function setPresetView(view) {
    document.querySelectorAll('.pill-btn[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    if (view === 'front') {
        const ep = getEntrancePose();
        flyTo(ep.pos, ep.target);
    } else if (view === 'iso') {
        flyTo({ x: 1650, y: 2100, z: 3250 }, { x: 0, y: 0, z: STORE_BOUNDS.centerZ });
    } else if (view === 'top') {
        flyTo({ x: 0, y: 4250, z: STORE_BOUNDS.centerZ + 120 }, { x: 0, y: 0, z: STORE_BOUNDS.centerZ });
    }
}

function updateHighlights() {
    sectorsData.forEach(s => {
        const v = sectorVisuals.get(s.id);
        if (!v) return;
        if (s.id === activeSectorId) {
            v.hiMat.opacity = 1;
            v.hiMat.color.set(s.color);
        } else if (s.id === hoveredSectorId) {
            v.hiMat.opacity = 0.65;
            v.hiMat.color.set('#0f172a');
        } else {
            v.hiMat.opacity = 0;
        }
    });
}

function selectSector(sectorData, isTour = false, onArrival = null) {
    activeSectorId = sectorData.id;
    if (sortedSectorsCache.length > 0) {
        currentSectorIndex = sortedSectorsCache.indexOf(sectorData);
    }
    updateHighlights();
    populateSectorList();

    // No smartphone fecha a gaveta da lista para liberar espaço para o card inferior
    if (window.innerWidth <= 768 && listContainer) {
        listContainer.classList.add('mobile-collapsed');
    }

    const sidebar = document.getElementById('sidebar-panel');
    sidebar.classList.remove('hidden');

    const titleEl = document.getElementById('sector-title');
    titleEl.textContent = sectorData.name;
    titleEl.style.color = (sectorData.color === '#FFF59D' || sectorData.color === '#E0E0E0') ? '#475569' : sectorData.color;

    const prog = sectorData.progress;
    document.getElementById('sector-faltantes').textContent = prog ? prog.Areas_Faltantes : 0;
    document.getElementById('sector-progresso').textContent = prog ? `${prog.Progresso_Num}%` : '0%';

    const breakdownContainer = document.getElementById('sector-breakdown');
    if (prog && prog.Breakdown && prog.Breakdown.length > 0) {
        let html = '<div style="font-weight:bold; margin-bottom:5px; color:#555;">Composição:</div>';
        prog.Breakdown.forEach(b => {
            const color = b.faltantes > 0 ? 'var(--danger, #DC2626)' : 'var(--success, #16A34A)';
            html += `<div style="display:flex; justify-content:space-between; margin-top:4px; border-bottom: 1px solid #eee; padding-bottom: 2px;">
                        <span><strong>${b.setor}</strong> (${b.progresso}%)</span>
                        <span style="color:${color}; font-weight:bold;">${b.faltantes} faltantes</span>
                     </div>`;
        });
        breakdownContainer.innerHTML = html;
    } else {
        breakdownContainer.innerHTML = '<div style="color:#888;">Sem registros no PDF atual</div>';
    }

    const isPortrait = window.innerWidth < window.innerHeight;
    let targetY = isPortrait ? 980 : 780;
    let targetXOffset = 0;
    let targetZOffset = isPortrait ? 1120 : 820;

    if (isTour) {
        // Mesmas 5 perspectivas do script original, com limites seguros para não colidir com minDistance
        const rand = Math.random();
        if (rand < 0.2) {
            // Ângulo mais baixo pelo corredor
            targetY = 460;
            targetXOffset = (Math.random() > 0.5 ? 1 : -1) * 560;
            targetZOffset = 360;
        } else if (rand < 0.4) {
            // Diagonal média próxima
            targetY = 540;
            targetXOffset = (Math.random() > 0.5 ? 1 : -1) * 620;
            targetZOffset = 620;
        } else if (rand < 0.6) {
            // Lateral média
            targetY = 600;
            targetXOffset = 780;
            targetZOffset = (Math.random() > 0.5 ? 1 : -1) * 260;
        } else if (rand < 0.8) {
            // Perspectiva superior inclinada
            targetY = 980;
            targetXOffset = 180;
            targetZOffset = 280;
        } else {
            // Diagonal alta frontal
            targetY = 820;
            targetXOffset = 0;
            targetZOffset = 860;
        }
        if (isPortrait) {
            targetY += 260;
            targetZOffset += 280;
        }
    }

    flyTo(
        { x: sectorData.x + targetXOffset, y: targetY, z: sectorData.z + targetZOffset },
        { x: sectorData.x, y: 20, z: sectorData.z },
        isTour ? TOUR_FLIGHT_SEC : 1.75,
        onArrival
    );
}

// Navegação Rápida ORIGINAL
function populateSectorList() {
    const sectorList = document.getElementById('sector-list');
    if (!sectorList) return;
    sectorList.innerHTML = '';

    const sorted = [...sectorsData].sort((a, b) => b.progress.Progresso_Num - a.progress.Progresso_Num);
    sortedSectorsCache = sorted;

    sorted.forEach(sector => {
        const prog = sector.progress.Progresso_Num;
        const item = document.createElement('div');
        item.className = `sector-list-item${sector.id === activeSectorId ? ' active' : ''}`;
        item.style.borderLeftColor = sector.color;

        const nameSpan = document.createElement('span');
        nameSpan.textContent = sector.name;

        const progSpan = document.createElement('span');
        progSpan.textContent = `${prog}%`;
        progSpan.style.fontWeight = 'bold';
        progSpan.style.color = prog > 0 ? 'var(--primary)' : '#94A3B8';
        progSpan.style.fontSize = '11px';

        item.appendChild(nameSpan);
        item.appendChild(progSpan);
        item.onclick = () => {
            resetIdleTimer();
            selectSector(sector, false);
        };
        sectorList.appendChild(item);
    });
}

function updateKPIs(summary) {
    document.getElementById('kpi-pct').textContent = summary.totalArea > 0 ? `${summary.percent.toFixed(2)}%` : '—';
    document.getElementById('kpi-counted').textContent = `${summary.counted}/${summary.totalArea}`;
    document.getElementById('kpi-missing').textContent = summary.missing;
    document.getElementById('kpi-done').textContent = `${summary.completedSectors}/15`;
}

// Mobile toggle botões
const btnToggleList = document.getElementById('btn-toggle-list');
const btnCloseList = document.getElementById('btn-close-list');
if (btnToggleList && listContainer) {
    btnToggleList.onclick = () => {
        resetIdleTimer();
        listContainer.classList.toggle('mobile-collapsed');
    };
}
if (btnCloseList && listContainer) {
    btnCloseList.onclick = () => listContainer.classList.add('mobile-collapsed');
}

document.getElementById('close-btn').onclick = () => {
    document.getElementById('sidebar-panel').classList.add('hidden');
    activeSectorId = null;
    updateHighlights();
    populateSectorList();
};

// Clique simples + Hover tooltip (no desktop)
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const tooltip = document.getElementById('hover-tooltip');
let downPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', e => {
    downPos = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', e => {
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 8) return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(sectorPickMeshes);
    if (hits.length) {
        resetIdleTimer();
        const sec = sectorsData.find(s => s.id === hits[0].object.userData.sectorId);
        if (sec) selectSector(sec, false);
    }
});

if (!isMobile) {
    renderer.domElement.addEventListener('pointermove', e => {
        pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(sectorPickMeshes);
        if (hits.length) {
            const sec = sectorsData.find(s => s.id === hits[0].object.userData.sectorId);
            if (sec) {
                if (hoveredSectorId !== sec.id) { hoveredSectorId = sec.id; updateHighlights(); }
                renderer.domElement.style.cursor = 'pointer';
                tooltip.classList.remove('hidden');
                tooltip.style.left = `${e.clientX + 14}px`;
                tooltip.style.top = `${e.clientY + 14}px`;
                tooltip.textContent = `${sec.name} — ${sec.progress.Progresso_Num}% (${sec.progress.Areas_Faltantes} faltantes)`;
                return;
            }
        }
        if (hoveredSectorId !== null) {
            hoveredSectorId = null;
            renderer.domElement.style.cursor = 'grab';
            tooltip.classList.add('hidden');
            updateHighlights();
        }
    });
}

document.querySelectorAll('.pill-btn[data-view]').forEach(btn => {
    btn.onclick = () => {
        resetIdleTimer();
        setPresetView(btn.dataset.view);
    };
});

// Tour automático por inatividade (ordem aleatória sem repetição + voo contínuo de setor em setor)
const tourBtn = document.getElementById('btn-tour');

function refillTourQueue(lastId) {
    const pool = [...sectorsData];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    // Evita repetir imediatamente o mesmo setor quando reinicia o ciclo
    if (pool.length > 1 && pool[0].id === lastId) {
        [pool[0], pool[1]] = [pool[1], pool[0]];
    }
    tourQueue = pool;
}

function runNextTourStep() {
    if (!tourActive || !sectorsData.length) return;
    if (tourQueue.length === 0) refillTourQueue(activeSectorId);
    const nextSector = tourQueue.shift();
    if (!nextSector) return;

    // Primeiro voa suavemente até o setor; só depois de chegar conta o tempo de leitura antes do próximo voo!
    selectSector(nextSector, true, () => {
        if (!tourActive) return;
        clearTimeout(tourStepTimer);
        tourStepTimer = setTimeout(runNextTourStep, TOUR_DWELL_MS);
    });
}

function startTour() {
    if (tourActive) return;
    tourActive = true;
    tourBtn.classList.add('active');
    tourBtn.textContent = '⏸ Tour';
    runNextTourStep();
}

function stopTour() {
    tourActive = false;
    clearTimeout(tourStepTimer);
    tourStepTimer = null;
    if (flyTo._proxy) {
        gsap?.killTweensOf(flyTo._proxy);
        controls.enableDamping = true;
        isCameraTweening = false;
    }
    tourBtn.classList.remove('active');
    tourBtn.textContent = '▶ Tour';
}

function resetIdleTimer() {
    lastInteractionTs = performance.now();
    stopTour();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(startTour, IDLE_TIMEOUT_MS);
}

let _wasTourOnPointerDown = false;
tourBtn.addEventListener('pointerdown', e => {
    _wasTourOnPointerDown = tourActive;
    e.stopPropagation();
});
tourBtn.onclick = e => {
    e.stopPropagation();
    clearTimeout(idleTimer);
    if (_wasTourOnPointerDown || tourActive) {
        stopTour();
        idleTimer = setTimeout(startTour, IDLE_TIMEOUT_MS);
    } else {
        startTour();
    }
};

['mousemove', 'keydown', 'mousedown', 'touchstart', 'wheel'].forEach(evt => {
    window.addEventListener(evt, e => {
        // Ignora eventos no próprio botão Tour ou mousemove na barra superior para permitir clicar em "⏸ Tour" sem conflito
        if (tourBtn && e.target && tourBtn.contains(e.target)) return;
        if (evt === 'mousemove' && e.target && e.target.closest && e.target.closest('.hud-top')) return;
        resetIdleTimer();
    }, { passive: true });
});

window.addEventListener('keydown', e => {
    if (!sortedSectorsCache.length) return;
    if (e.key === 'ArrowRight' || e.code === 'Space') {
        e.preventDefault();
        resetIdleTimer();
        currentSectorIndex = (currentSectorIndex + 1) % sortedSectorsCache.length;
        selectSector(sortedSectorsCache[currentSectorIndex], false);
    } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        resetIdleTimer();
        currentSectorIndex = (currentSectorIndex - 1 + sortedSectorsCache.length) % sortedSectorsCache.length;
        selectSector(sortedSectorsCache[currentSectorIndex], false);
    }
});

// Redimensionamento automático para PC / TV / Smartphone (retrato ↔ paisagem)
window.addEventListener('resize', () => {
    camera.fov = getResponsiveFov();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DEVICE_MAX_DPR));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (window.innerWidth > 768 && listContainer) {
        listContainer.classList.remove('mobile-collapsed');
    } else if (window.innerWidth <= 768 && listContainer) {
        listContainer.classList.add('mobile-collapsed');
    }
});

// Mensagem dedicada para alterar filial dinamicamente (se enviado pelo pai)
window.addEventListener('message', event => {
    if (event.data && event.data.type === 'STORE_META') {
        updateStoreIdentity(event.data.storeNumber, event.data.districtNumber, event.data.clientName);
    }
});

// Estado inicial limpo (sem números fictícios até o PDF chegar via REPORT_DATA)
refreshSectorVisuals();
populateSectorList();

// Bridge compatível com dashboard_template.html — SEM fallback fixo!
// Todas as informações (filial, distrito, porcentagens e setores) vêm exclusivamente do PDF processado.
connectDataBridge((rows, meta) => {
    if (meta) {
        updateStoreIdentity(meta.store_number || '', meta.district_number || '', meta.client_name || '');
    }
    const summary = applyReportDataToSectors(sectorsData, rows);
    updateKPIs(summary);
    refreshSectorVisuals();
    populateSectorList();
    if (activeSectorId !== null) {
        const sec = sectorsData.find(s => s.id === activeSectorId);
        if (sec) selectSector(sec, false);
    }
}, null);

resetIdleTimer();

// ---- Loop com Economia de CPU (pausa em aba oculta + throttle adaptativo ~30 FPS em mobile/ocioso) ----
let pageHidden = document.hidden;
let lastFrameTime = performance.now();
let lastRenderTime = performance.now();

document.addEventListener('visibilitychange', () => {
    pageHidden = document.hidden;
    if (!pageHidden) {
        lastFrameTime = performance.now();
        requestAnimationFrame(animate);
    }
});

function animate(now) {
    if (pageHidden) return;
    requestAnimationFrame(animate);

    const activeMode = isInteracting || isCameraTweening || tourActive || (now - lastInteractionTs < 2000);
    const minInterval = (isMobile || !activeMode) ? 33 : 16; // ~30 FPS ocioso/mobile, ~60 FPS ativo no PC!
    if (now - lastRenderTime < minInterval) return;

    const dt = Math.min((now - lastFrameTime) / 1000, 0.06);
    lastFrameTime = now;
    lastRenderTime = now;
    const elapsed = now * 0.001;

    // Carrinhos / empilhadeiras
    for (let i = 0; i < carts.length; i++) {
        const c = carts[i];
        if (c.axis === 'x') {
            c.obj.position.x += c.dir * c.speed * dt;
            if (c.obj.position.x > c.max) c.dir = -1;
            if (c.obj.position.x < c.min) c.dir = 1;
            c.obj.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
            c.obj.position.z += c.dir * c.speed * dt;
            if (c.obj.position.z > c.max) c.dir = -1;
            if (c.obj.position.z < c.min) c.dir = 1;
            c.obj.rotation.y = c.dir > 0 ? 0 : Math.PI;
        }
    }

    // Funcionários 3D coerentes
    for (let i = 0; i < workers.length; i++) {
        const w = workers[i];
        const t = elapsed * 2 + w.offset;

        if (w.role === 'ladder') {
            // Na escada encostada ao rack: olha entre prateleira e coletor, mão direita checando caixa!
            w.head.rotation.y = Math.sin(t * 0.6) * 0.35;
            w.head.rotation.x = Math.sin(t * 0.45) * 0.14;
            w.rightArm.rotation.x = -1.15 + Math.sin(t * 1.1) * 0.18;
            if (w.led) w.led.material.color.setHex(Math.sin(t * 2.5) > 0.3 ? 0x22c55e : 0x15803d);
        } else if (w.role === 'auditor') {
            w.stateTimer -= dt;
            if (w.stateTimer <= 0) {
                w.state = w.state === 'walk' ? 'scan' : 'walk';
                w.stateTimer = w.state === 'scan' ? 2.4 + (i % 3) * 0.8 : 3.5 + (i % 4) * 1.2;
            }
            if (w.state === 'walk') {
                if (w.axis === 'x') {
                    w.group.position.x += w.dir * w.speed * dt;
                    if (w.group.position.x > w.max) w.dir = -1;
                    if (w.group.position.x < w.min) w.dir = 1;
                    w.group.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
                } else {
                    w.group.position.z += w.dir * w.speed * dt;
                    if (w.group.position.z > w.max) w.dir = -1;
                    if (w.group.position.z < w.min) w.dir = 1;
                    w.group.rotation.y = w.dir > 0 ? 0 : Math.PI;
                }
                const stride = Math.sin(elapsed * 7 + w.offset);
                w.leftLeg.rotation.x = stride * 0.55;
                w.rightLeg.rotation.x = -stride * 0.55;
                w.leftArm.rotation.x = -stride * 0.4;
                w.rightArm.rotation.x = -0.8 + stride * 0.08;
                w.head.rotation.y = 0;
                if (w.led) w.led.material.color.setHex(0x166534);
            } else {
                // Parado conferindo a prateleira com scanner verde piscando!
                w.leftLeg.rotation.x = 0;
                w.rightLeg.rotation.x = 0;
                w.leftArm.rotation.x = -0.15;
                w.rightArm.rotation.x = -1.2 + Math.sin(t * 1.6) * 0.12;
                w.head.rotation.y = Math.sin(t * 1.2) * 0.45;
                if (w.led) w.led.material.color.setHex(Math.sin(elapsed * 8 + w.offset) > 0 ? 0x4ade80 : 0x15803d);
            }
        } else if (w.role === 'pusher') {
            if (w.axis === 'x') {
                w.group.position.x += w.dir * w.speed * dt;
                if (w.group.position.x > w.max) w.dir = -1;
                if (w.group.position.x < w.min) w.dir = 1;
                w.group.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
            } else {
                w.group.position.z += w.dir * w.speed * dt;
                if (w.group.position.z > w.max) w.dir = -1;
                if (w.group.position.z < w.min) w.dir = 1;
                w.group.rotation.y = w.dir > 0 ? 0 : Math.PI;
            }
            const stride = Math.sin(elapsed * 6 + w.offset);
            w.leftLeg.rotation.x = stride * 0.48;
            w.rightLeg.rotation.x = -stride * 0.48;
        }
    }

    controls.update();
    renderer.render(scene, camera);
}
requestAnimationFrame(animate);
