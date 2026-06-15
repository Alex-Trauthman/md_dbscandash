let globalData = null;
let globalCorr = null;
let columnsList = [];

const units = {
    'time': '', 'TP2': 'bar', 'TP3': 'bar', 'H1': 'bar', 'DV_pressure': 'bar', 'Reservoirs': 'bar',
    'Oil_temperature': '°C', 'Motor_current': 'A', 'COMP': 'Status', 'DV_eletric': 'Status',
    'Towers': 'Status', 'MPG': 'Status', 'LPS': 'Status', 'Pressure_switch': 'Status',
    'Oil_level': 'Status', 'Caudal_impulses': 'Pulsos'
};

function getLabel(col) {
    if (col === 'time') return 'Data / Hora';
    return units[col] ? `${col} (${units[col]})` : col;
}

document.addEventListener('DOMContentLoaded', () => {
    init();
});

async function init() {
    try {
        const res = await fetch('/api/meta');
        const meta = await res.json();
        
        const dateStart = document.getElementById('date-start');
        const dateEnd = document.getElementById('date-end');
        
        dateStart.min = meta.min_date;
        dateStart.max = meta.max_date;
        dateEnd.min = meta.min_date;
        dateEnd.max = meta.max_date;
        
        dateStart.value = meta.min_date;
        let dMax = new Date(meta.min_date + 'T12:00:00Z');
        dMax.setDate(dMax.getDate() + 1);
        let endStr = dMax.toISOString().split('T')[0];
        if (endStr > meta.max_date) endStr = meta.max_date;
        dateEnd.value = endStr;
        
        columnsList = meta.columns;
        populateSelects();
        
        applyFilters();
    } catch(err) {
        console.error("Failed to load meta:", err);
    }
}

function populateSelects() {
    const sX = document.getElementById('scatter-x');
    const sY = document.getElementById('scatter-y');
    const tVar = document.getElementById('timeline-var');
    
    if (!columnsList || columnsList.length === 0) return;
    
    sX.innerHTML = ''; sY.innerHTML = ''; tVar.innerHTML = '';
    
    columnsList.forEach(col => {
        let label = getLabel(col);
        sX.add(new Option(label, col));
        sY.add(new Option(label, col));
        tVar.add(new Option(label, col));
    });
    
    sX.value = 'TP2';
    sY.value = 'Oil_temperature';
    tVar.value = 'Motor_current';

    sX.onchange = drawScatter;
    sY.onchange = drawScatter;
    tVar.onchange = drawTimeline;
}

async function applyFilters() {
    const start = document.getElementById('date-start').value;
    const end = document.getElementById('date-end').value;
    const err = document.getElementById('date-error');
    
    const minAllowed = document.getElementById('date-start').min;
    const maxAllowed = document.getElementById('date-start').max;

    if (start < minAllowed || end > maxAllowed || start > maxAllowed || end < minAllowed) {
        err.innerText = `O modelo possui dados apenas para o período de ${minAllowed.split('-').reverse().join('/')} a ${maxAllowed.split('-').reverse().join('/')}.`;
        err.style.display = 'block';
        return;
    }

    const ds = new Date(start);
    const de = new Date(end);
    const diffTime = de - ds;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
    
    if (diffDays > 20 || diffDays < 0) {
        err.innerText = "Selecione um intervalo válido de no máximo 20 dias para evitar travamentos.";
        err.style.display = 'block';
        return;
    }
    err.style.display = 'none';

    document.getElementById('total-points').innerText = 'Carregando...';

    const res = await fetch(`/api/dashboard?start=${start}&end=${end}`);
    const payload = await res.json();
    
    if (!payload.data) return;

    globalData = payload.data;
    globalCorr = {matrix: payload.correlation, cols: payload.corr_columns};
    
    document.getElementById('total-points').innerText = payload.metrics.total_points.toLocaleString('pt-BR');
    document.getElementById('total-anomalies').innerText = payload.metrics.anomalies.toLocaleString('pt-BR');
    document.getElementById('risk-rate').innerText = payload.metrics.risk_rate + '%';

    drawScatter();
    drawTimeline();
    drawCorrelation();
    drawTable();
}

const layoutBase = {
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: {color: '#94a3b8', family: 'Inter'},
    margin: { t: 40, l: 50, r: 20, b: 50 },
    xaxis: { gridcolor: 'rgba(255,255,255,0.05)' },
    yaxis: { gridcolor: 'rgba(255,255,255,0.05)' }
};

function drawScatter() {
    if (!globalData) return;
    const xCol = document.getElementById('scatter-x').value;
    const yCol = document.getElementById('scatter-y').value;

    const tNorm = { x: globalData.normal[xCol], y: globalData.normal[yCol], mode: 'markers', type: 'scattergl', name: 'Nominal', marker: {color: '#10b981', size: 4, opacity: 0.5} };
    const tAnom = { x: globalData.anomaly[xCol], y: globalData.anomaly[yCol], mode: 'markers', type: 'scattergl', name: 'Anomalia', marker: {color: '#ef4444', size: 6, symbol: 'x'} };
    
    let layout = JSON.parse(JSON.stringify(layoutBase));
    layout.title = {text: `Dispersão: ${xCol} vs ${yCol}`, font: {color: '#f8fafc', size: 15}};
    layout.xaxis.title = getLabel(xCol);
    layout.yaxis.title = getLabel(yCol);

    Plotly.newPlot('scatter-chart', [tNorm, tAnom], layout, {responsive: true});
}

function drawTimeline() {
    if (!globalData) return;
    const vCol = document.getElementById('timeline-var').value;

    const tNorm = { x: globalData.normal.time, y: globalData.normal[vCol], mode: 'markers', type: 'scattergl', name: 'Nominal', marker: {color: '#38bdf8', size: 3} };
    const tAnom = { x: globalData.anomaly.time, y: globalData.anomaly[vCol], mode: 'markers', type: 'scattergl', name: 'Anomalia', marker: {color: '#ef4444', size: 7, symbol: 'x'} };
    
    let layout = JSON.parse(JSON.stringify(layoutBase));
    layout.title = {text: `Linha do Tempo: ${vCol}`, font: {color: '#f8fafc', size: 15}};
    layout.xaxis.title = "Data / Hora";
    layout.yaxis.title = getLabel(vCol);

    Plotly.newPlot('timeline-chart', [tNorm, tAnom], layout, {responsive: true});
}

function drawCorrelation() {
    if (!globalCorr) return;
    const zValues = [];
    const cols = globalCorr.cols;
    
    for (let i = 0; i < cols.length; i++) {
        let row = [];
        for (let j = 0; j < cols.length; j++) {
            row.push(globalCorr.matrix[cols[j]][cols[i]]);
        }
        zValues.push(row);
    }

    const data = [{
        z: zValues,
        x: cols.map(c => getLabel(c)),
        y: cols.map(c => getLabel(c)),
        type: 'heatmap',
        colorscale: 'RdBu',
        zmin: -1, zmax: 1
    }];

    let layout = JSON.parse(JSON.stringify(layoutBase));
    layout.title = {text: `Matriz de Correlação (Incluindo Anomalias)`, font: {color: '#f8fafc', size: 15}};
    layout.margin.l = 150;
    layout.margin.b = 100;
    
    Plotly.newPlot('corr-chart', data, layout, {responsive: true});
}

let currentTable = null;

function drawTable() {
    if (!globalData) return;
    
    let anom = globalData.anomaly;
    if(!anom.time || anom.time.length === 0) {
        if(currentTable) { currentTable.destroy(); $('#anomaly-table').empty(); }
        document.getElementById('anomaly-table').innerHTML = '<tbody><tr><td style="color:#000; text-align:center;">Nenhuma anomalia no período selecionado.</td></tr></tbody>';
        return;
    }

    if (currentTable) {
        currentTable.destroy();
        $('#anomaly-table').empty();
    }

    let allCols = columnsList.filter(c => c !== 'time');
    let tableCols = [{title: 'Data / Hora'}].concat(allCols.map(c => ({title: getLabel(c)})));

    let tableData = [];
    for (let i = 0; i < anom.time.length; i++) {
        let row = [anom.time[i]];
        for (let c of allCols) {
            row.push(anom[c][i]);
        }
        tableData.push(row);
    }

    let mainCols = ['time', 'TP2', 'TP3', 'DV_pressure', 'Oil_temperature', 'Motor_current', 'COMP'];
    let colDefs = tableCols.map((c, i) => {
        let isMain = false;
        if (c.title === 'Data / Hora') isMain = true;
        for (let mc of mainCols) {
            if (getLabel(mc) === c.title) isMain = true;
        }
        return { targets: i, visible: isMain };
    });

    currentTable = $('#anomaly-table').DataTable({
        data: tableData,
        columns: tableCols,
        columnDefs: colDefs,
        pageLength: 10,
        lengthMenu: [[10, 25, 50, -1], [10, 25, 50, "Todos"]],
        dom: '<"top"lfB>rt<"bottom"ip><"clear">',
        buttons: [
            {
                extend: 'colvis',
                text: '👁️ Expandir/Ocultar Colunas'
            }
        ],
        language: {
            url: "https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-BR.json"
        }
    });
}
