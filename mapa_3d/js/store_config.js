// Fonte única de verdade corrigida para o mapeamento dos 15 setores Leroy Merlin.
// Correção principal: o piso antigo (length=2500, Z de -1250 a +1250) deixava
// os setores 13, 14 e 15 (z=1300, length=400 -> até +1500) 250 unidades fora do chão.

export const STORE_BOUNDS = {
    width: 4200,      // X: -2100 .. +2100
    length: 3000,     // Z: -1300 .. +1700
    centerX: 0,
    centerZ: 200,
    minX: -2100,
    maxX: 2100,
    minZ: -1300,
    maxZ: 1700,
};

export const SECTORS_CONFIG = [
    // Fileira 1 (Fundos / Pesados)
    { id: 1,  code: '01', name: 'Materiais Básicos',   x: -1420, z: -820, width: 820, length: 620, color: '#FF9800', gondolas: 40, corredores: 4, zone: 'Construção' },
    { id: 2,  code: '02', name: 'Madeiras',            x: -475,  z: -820, width: 820, length: 620, color: '#8D6E63', gondolas: 30, corredores: 3, zone: 'Construção' },
    { id: 3,  code: '03', name: 'Elétrica',            x: 475,   z: -820, width: 820, length: 620, color: '#FBC02D', gondolas: 50, corredores: 5, zone: 'Técnico' },
    { id: 4,  code: '04', name: 'Ferramentas',         x: 1420,  z: -820, width: 820, length: 620, color: '#78909C', gondolas: 45, corredores: 5, zone: 'Técnico' },

    // Fileira 2 (Central / Revestimentos e Hidráulica)
    { id: 5,  code: '05', name: 'Pisos Laminados',     x: -1420, z: -80,  width: 820, length: 620, color: '#A1887F', gondolas: 20, corredores: 2, zone: 'Revestimentos' },
    { id: 6,  code: '06', name: 'Cerâmicas',           x: -475,  z: -80,  width: 820, length: 620, color: '#B0BEC5', gondolas: 30, corredores: 3, zone: 'Revestimentos' },
    { id: 7,  code: '07', name: 'Sanitários',          x: 475,   z: -80,  width: 820, length: 620, color: '#03A9F4', gondolas: 25, corredores: 3, zone: 'Banho & Água' },
    { id: 8,  code: '08', name: 'Encanamentos',        x: 1420,  z: -80,  width: 820, length: 620, color: '#26C6DA', gondolas: 40, corredores: 4, zone: 'Banho & Água' },

    // Fileira 3 (Acabamento & Jardim)
    { id: 9,  code: '09', name: 'Jardim',              x: -1420, z: 660,  width: 820, length: 620, color: '#4CAF50', gondolas: 35, corredores: 4, zone: 'Exterior' },
    { id: 10, code: '10', name: 'Ferragens',           x: -475,  z: 660,  width: 820, length: 620, color: '#607D8B', gondolas: 55, corredores: 6, zone: 'Técnico' },
    { id: 11, code: '11', name: 'Pintura',             x: 475,   z: 660,  width: 820, length: 620, color: '#E91E63', gondolas: 40, corredores: 4, zone: 'Decoração' },
    { id: 12, code: '12', name: 'Decoração e Tapetes', x: 1420,  z: 660,  width: 820, length: 620, color: '#9C27B0', gondolas: 30, corredores: 3, zone: 'Decoração' },

    // Fileira 4 (Frente / Projetos e Iluminação — agora 100% dentro do piso!)
    { id: 13, code: '13', name: 'Iluminação',          x: -950,  z: 1310, width: 880, length: 420, color: '#F9A825', gondolas: 35, corredores: 4, zone: 'Decoração' },
    { id: 14, code: '14', name: 'Organização',         x: 0,     z: 1310, width: 880, length: 420, color: '#00ACC1', gondolas: 30, corredores: 3, zone: 'Casa' },
    { id: 15, code: '15', name: 'Cozinhas Planejadas', x: 950,   z: 1310, width: 880, length: 420, color: '#FF5722', gondolas: 20, corredores: 2, zone: 'Projetos' },
];

// Corredores principais livres de gôndolas para movimentação realista de operadores/empilhadeiras
export const MAIN_AISLES_Z = [-1190, -450, 290, 1035, 1590];
export const MAIN_AISLES_X = [-1940, -948, 0, 948, 1940];

export function cloneSectors() {
    return SECTORS_CONFIG.map(s => ({
        ...s,
        progress: {
            Progresso_Num: 0,
            Areas_Faltantes: 0,
            Total_Area: 0,
            Areas_Contadas: 0,
            Breakdown: [],
        },
    }));
}

export function normalizeText(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim();
}

export function getStatusColor(pct, hasData = true) {
    if (!hasData) return '#64748B';
    if (pct >= 100) return '#10B981';
    if (pct >= 75) return '#78B833';
    if (pct >= 40) return '#F59E0B';
    if (pct > 0) return '#EF4444';
    return '#64748B';
}

export function getStatusLabel(pct, hasData = true) {
    if (!hasData) return 'Sem dados';
    if (pct >= 100) return 'Concluído';
    if (pct >= 75) return 'Quase pronto';
    if (pct >= 40) return 'Em andamento';
    if (pct > 0) return 'Crítico';
    return 'Não iniciado';
}
