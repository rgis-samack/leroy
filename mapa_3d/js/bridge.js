import { normalizeText } from './store_config.js?v=20261219b';

/**
 * Cruza os registros do PDF (REPORT_DATA) com os 15 setores sem o bug antigo
 * onde categorias vazias ou nomes parecidos casavam com IDs numéricos distintos.
 */
export function applyReportDataToSectors(sectorsData, reportData) {
    const safeRows = Array.isArray(reportData) ? reportData : [];
    let globalTotal = 0;
    let globalCounted = 0;
    let globalMissing = 0;
    let completedSectors = 0;
    let activeSectors = 0;
    let idleSectors = 0;

    sectorsData.forEach(sector => {
        const sectorNorm = normalizeText(sector.name);

        const matchingRows = safeRows.filter(row => {
            const rangeFull = String(row?.Range_Full || '').trim();
            const rangeMatch = rangeFull.match(/^(\d+)/);
            if (rangeMatch) {
                const rangeId = parseInt(rangeMatch[1], 10);
                return rangeId === sector.id;
            }
            const catNorm = normalizeText(row?.Categoria || '');
            if (!catNorm) return false;
            return (
                catNorm.includes(sectorNorm) ||
                sectorNorm.includes(catNorm) ||
                (catNorm === 'JARDINS' && sectorNorm === 'JARDIM')
            );
        });

        if (matchingRows.length > 0) {
            let totalArea = 0;
            let totalContadas = 0;
            let totalFaltantes = 0;
            const grouped = {};

            matchingRows.forEach(row => {
                const t = Number(row.Total_Area) || 0;
                const c = Number(row.Areas_Contadas) || 0;
                const f = Math.max(0, Number(row.Areas_Faltantes ?? (t - c)) || 0);
                totalArea += t;
                totalContadas += c;
                totalFaltantes += f;

                const key = String(row.Setor || 'Outros').trim();
                if (!grouped[key]) grouped[key] = { area: 0, contadas: 0, faltantes: 0 };
                grouped[key].area += t;
                grouped[key].contadas += c;
                grouped[key].faltantes += f;
            });

            const breakdown = Object.keys(grouped)
                .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
                .map(k => {
                    const g = grouped[k];
                    const p = g.area > 0 ? (g.contadas / g.area) * 100 : 0;
                    return {
                        setor: k,
                        area: g.area,
                        contadas: g.contadas,
                        faltantes: g.faltantes,
                        progresso: parseFloat(p.toFixed(2)),
                    };
                });

            const pct = totalArea > 0 ? (totalContadas / totalArea) * 100 : 0;
            sector.progress = {
                Progresso_Num: parseFloat(pct.toFixed(2)),
                Areas_Faltantes: totalFaltantes,
                Total_Area: totalArea,
                Areas_Contadas: totalContadas,
                Breakdown: breakdown,
                hasData: true,
            };

            globalTotal += totalArea;
            globalCounted += totalContadas;
            globalMissing += totalFaltantes;

            if (pct >= 100) completedSectors++;
            else if (pct > 0) activeSectors++;
            else idleSectors++;
        } else {
            sector.progress = {
                Progresso_Num: 0,
                Areas_Faltantes: 0,
                Total_Area: 0,
                Areas_Contadas: 0,
                Breakdown: [],
                hasData: false,
            };
            idleSectors++;
        }
    });

    const globalPct = globalTotal > 0 ? (globalCounted / globalTotal) * 100 : 0;
    return {
        totalArea: globalTotal,
        counted: globalCounted,
        missing: globalMissing,
        percent: parseFloat(globalPct.toFixed(2)),
        completedSectors,
        activeSectors,
        idleSectors,
        rowsCount: safeRows.length,
    };
}

/**
 * Conecta o mapa 3D ao dashboard pai via postMessage (100% compatível com dashboard_template.html).
 * Também suporta modo standalone usando dados de fallback até que chegue REPORT_DATA real.
 */
export function connectDataBridge(onData, fallbackData = null) {
    let receivedExternal = false;

    window.addEventListener('message', event => {
        if (event.data && event.data.type === 'REPORT_DATA') {
            receivedExternal = true;
            onData(event.data.data, event.data.meta || null);
        }
    });

    if (window.parent !== window) {
        window.parent.postMessage({ type: 'MAPA_READY' }, '*');
    }

    if (fallbackData) {
        // Se estiver aberto fora do dashboard (ou se o pai demorar), exibe o snapshot inicial
        setTimeout(() => {
            if (!receivedExternal) {
                onData(fallbackData, { source: 'fallback' });
            }
        }, 120);
    }
}

export function drawMiniMapCanvas(canvas, sectorsData, activeSectorId, cameraPos, bounds, theme = 'light') {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const isDark = theme === 'dark';
    ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(248, 250, 252, 0.94)';
    ctx.fillRect(0, 0, w, h);

    const pad = 10;
    const scaleX = (w - pad * 2) / bounds.width;
    const scaleZ = (h - pad * 2) / bounds.length;
    const scale = Math.min(scaleX, scaleZ);
    const ox = w / 2 - bounds.centerX * scale;
    const oz = h / 2 - bounds.centerZ * scale;

    // Piso
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
        ox + bounds.minX * scale,
        oz + bounds.minZ * scale,
        bounds.width * scale,
        bounds.length * scale
    );

    // Setores
    sectorsData.forEach(s => {
        const pct = s.progress?.Progresso_Num || 0;
        const hasData = s.progress?.hasData;
        const sx = ox + (s.x - s.width / 2) * scale;
        const sz = oz + (s.z - s.length / 2) * scale;
        const sw = s.width * scale;
        const sh = s.length * scale;

        if (!hasData) ctx.fillStyle = isDark ? '#334155' : '#cbd5e1';
        else if (pct >= 100) ctx.fillStyle = '#10b981';
        else if (pct >= 75) ctx.fillStyle = '#78b833';
        else if (pct >= 40) ctx.fillStyle = '#f59e0b';
        else ctx.fillStyle = '#ef4444';

        ctx.globalAlpha = s.id === activeSectorId ? 1.0 : 0.72;
        ctx.fillRect(sx, sz, sw, sh);
        ctx.globalAlpha = 1;

        if (s.id === activeSectorId) {
            ctx.strokeStyle = isDark ? '#ffffff' : '#0f172a';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(sx, sz, sw, sh);
        }

        ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
        ctx.font = 'bold 8px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.code, sx + sw / 2, sz + sh / 2);
    });

    // Posição da câmera
    if (cameraPos) {
        const cx = ox + cameraPos.x * scale;
        const cz = oz + cameraPos.z * scale;
        ctx.beginPath();
        ctx.arc(Math.max(5, Math.min(w - 5, cx)), Math.max(5, Math.min(h - 5, cz)), 4, 0, Math.PI * 2);
        ctx.fillStyle = '#2563eb';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
}
