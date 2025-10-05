// script.js
// Simples app ABC·XYZ — parse CSV, calculate, render table and Pareto chart

let items = []; // data model
let paretoChart = null;

const fileInput = document.getElementById('fileInput');
const pasteBtn = document.getElementById('pasteBtn');
const pasteArea = document.getElementById('pasteArea');
const loadSample = document.getElementById('loadSample');
const recalcBtn = document.getElementById('recalc');
const exportBtn = document.getElementById('exportBtn');

const limitAInput = document.getElementById('limitA');
const limitBInput = document.getElementById('limitB');
const cvXInput = document.getElementById('cvX');
const cvYInput = document.getElementById('cvY');

fileInput.addEventListener('change', e => {
  const f = e.target.files[0];
  if(!f) return;
  const reader = new FileReader();
  reader.onload = ev => {
    parseCSV(ev.target.result);
    calculateAndRender();
  };
  reader.readAsText(f, 'UTF-8');
});

pasteBtn.addEventListener('click', () => {
  pasteArea.focus();
  alert('Cole o CSV na área à direita e depois clique em Recalcular.');
});

loadSample.addEventListener('click', () => {
  const sample = SAMPLE_CSV.trim();
  parseCSV(sample);
  calculateAndRender();
});

// Recalc and export
recalcBtn.addEventListener('click', () => {
  calculateAndRender();
});
exportBtn.addEventListener('click', () => {
  exportResultsCSV();
});

// Paste area auto parse on blur
pasteArea.addEventListener('blur', () => {
  const txt = pasteArea.value.trim();
  if(txt) {
    parseCSV(txt);
    calculateAndRender();
  }
});

// ---------------- CSV parser (simple) ----------------
function parseCSV(text) {
  // split lines, ignore empty
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length>0);
  const result = [];
  for(let i=0;i<lines.length;i++){
    const cols = splitCSVLine(lines[i]);
    // expect at least 15 cols: code,desc,price,m1..m12
    if(cols.length < 15){
      console.warn('Linha ignorada (colunas insuf.):', lines[i]);
      continue;
    }
    const code = cols[0].trim();
    const description = cols[1].trim();
    const unitPrice = parseFloat(cols[2].replace(',', '.')) || 0;
    const consumption = [];
    for(let j=3;j<15;j++){
      const v = parseFloat(cols[j].replace(',', '.')) || 0;
      consumption.push(v);
    }
    result.push({ code, description, unitPrice, consumption });
  }
  items = result;
  console.log('Dados carregados:', items.length, 'itens');
}

// helper: handle quoted CSV simple cases
function splitCSVLine(line){
  // naive parser supporting quoted fields with commas
  const out = [];
  let cur = '';
  let inQuotes = false;
  for(let i=0;i<line.length;i++){
    const ch = line[i];
    if(ch === '"' ){ inQuotes = !inQuotes; continue; }
    if(ch === ',' && !inQuotes){ out.push(cur); cur=''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

// ---------------- Calculation ABC · XYZ ----------------
function calculateABCXYZ(data){
  const limitA = Number(limitAInput.value) || 80;
  const limitB = Number(limitBInput.value) || 95;
  const cvX = Number(cvXInput.value) || 0.3;
  const cvY = Number(cvYInput.value) || 0.7;

  // clone to avoid mutating original consumption arrays for display
  const arr = data.map(d => ({ ...d, consumption: d.consumption.slice() }));

  // calc totalQty & valueAnnual
  arr.forEach(it => {
    const totalQty = it.consumption.reduce((s,v)=>s+Number(v||0), 0);
    it.totalQty = totalQty;
    it.valueAnnual = Number((totalQty * Number(it.unitPrice || 0)).toFixed(4));
  });

  const totalValue = arr.reduce((s,i)=>s+i.valueAnnual, 0);
  const safeTotalValue = totalValue || 1;

  arr.forEach(it => {
    it.pctValue = Number(((it.valueAnnual / safeTotalValue) * 100).toFixed(4));
  });

  // order by valueAnnual desc
  arr.sort((a,b)=>b.valueAnnual - a.valueAnnual);

  // compute cumulative
  let acc = 0;
  arr.forEach(it => {
    acc += it.pctValue;
    it.cumulativePct = Number(acc.toFixed(4));
    if(it.cumulativePct <= limitA) it.abcClass = 'A';
    else if(it.cumulativePct <= limitB) it.abcClass = 'B';
    else it.abcClass = 'C';
  });

  // compute CV and XYZ
  arr.forEach(it => {
    const arrCons = it.consumption.map(x => Number(x || 0));
    const n = arrCons.length || 1;
    const mean = arrCons.reduce((s,v)=>s+v,0)/n;
    const variance = arrCons.reduce((s,v)=>s+Math.pow(v-mean,2),0)/n;
    const sd = Math.sqrt(variance);
    const cv = mean === 0 ? 0 : sd / mean;
    it.cv = Number(cv.toFixed(4));
    if(cv <= cvX) it.xyzClass = 'X';
    else if(cv <= cvY) it.xyzClass = 'Y';
    else it.xyzClass = 'Z';
  });

  return { items: arr, totalValue };
}

// ---------------- Render ----------------
function calculateAndRender(){
  if(!items || items.length === 0){
    alert('Nenhum dado carregado. Carregue um CSV ou cole os dados.');
    return;
  }
  const { items: results, totalValue } = calculateABCXYZ(items);
  renderTable(results, totalValue);
  renderPareto(results, totalValue);
}

// Table render
function renderTable(results, totalValue){
  const tbody = document.querySelector('#resultsTable tbody');
  tbody.innerHTML = '';
  results.forEach((it, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${idx+1}</td>
      <td>${escapeHtml(it.code)}</td>
      <td>${escapeHtml(it.description)}</td>
      <td>${formatNumber(it.unitPrice)}</td>
      <td>${formatNumber(it.totalQty)}</td>
      <td>${formatNumber(it.valueAnnual)}</td>
      <td>${formatNumber(it.pctValue)}%</td>
      <td>${formatNumber(it.cumulativePct)}%</td>
      <td>${renderABCTag(it.abcClass)}</td>
      <td>${it.cv}</td>
      <td>${it.xyzClass}</td>
    `;
    tbody.appendChild(tr);
  });
}

// Pareto chart render
function renderPareto(results, totalValue){
  const ctx = document.getElementById('paretoChart').getContext('2d');
  const labels = results.map(r => r.code);
  const values = results.map(r => r.valueAnnual);
  // cumulative percent
  let acc=0;
  const cumPct = results.map(r => {
    acc += r.pctValue;
    return Number(acc.toFixed(4));
  });

  if(paretoChart) paretoChart.destroy();

  paretoChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { type:'bar', label: 'Valor anual (R$)', data: values, backgroundColor:'#4f46e5' },
        { type:'line', label: '% Acumulado', data: cumPct, yAxisID:'pct', borderColor:'#ef4444', fill:false, tension:0.2 }
      ]
    },
    options: {
      interaction: { mode:'index', intersect:false },
      scales: {
        y: { display:true, position:'left', title:{display:true,text:'Valor (R$)'} },
        pct: { display:true, position:'right', title:{display:true,text:'% Acumulado'}, min:0, max:100, grid:{drawOnChartArea:false}, ticks:{callback: v => v + '%'} }
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: function(ctx){
              if(ctx.dataset.type === 'line') return ctx.parsed.y + '%';
              return 'R$ ' + ctx.parsed.y;
            }
          }
        }
      }
    }
  });
}

// Export results CSV
function exportResultsCSV(){
  if(!items || items.length === 0){ alert('Nada para exportar'); return; }
  const { items: results } = calculateABCXYZ(items);
  const header = ['code','description','unitPrice','totalQty','valueAnnual','pctValue','cumulativePct','ABC','CV','XYZ'];
  const rows = results.map(r => [
    r.code, r.description, r.unitPrice, r.totalQty, r.valueAnnual, r.pctValue, r.cumulativePct, r.abcClass, r.cv, r.xyzClass
  ]);
  const csv = [header, ...rows].map(r => r.map(cell => `"${String(cell).replace(/"/g,'""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'abc_xyz_results.csv'; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// small helpers
function formatNumber(n){
  if(n === null || n === undefined) return '';
  if(Math.abs(n) >= 1000) return n.toLocaleString('pt-BR', {maximumFractionDigits:2});
  return Number(n).toLocaleString('pt-BR', {maximumFractionDigits:2});
}
function escapeHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function renderABCTag(c){
  if(c==='A') return `<span class="tag a">A</span>`;
  if(c==='B') return `<span class="tag b">B</span>`;
  return `<span class="tag c">C</span>`;
}

// Sample CSV (code,desc,unitPrice,m1..m12)
const SAMPLE_CSV = `
PLC-CTRL-001,Controlador PLC X,1200,0,0,0,0,1,0,0,0,1,0,1,2
ELE-CAB-0001,Cabo elétrico 1m,12.5,20,15,18,21,19,22,18,20,17,16,19,13
FILT-AC-0001,Filtro AC,25,8,10,9,12,11,10,9,8,7,6,5,5
CAB-USB-0001,Cabo USB,3.5,40,50,38,45,42,48,35,30,25,28,32,27
EMB-BOX-0001,Embalagem caixa,2,50,45,48,52,51,49,47,44,40,38,42,45
PAR-M6-0001,Parafuso M6,0.8,100,95,110,105,98,101,100,99,95,90,92,85
BAT-9V-001,Pilha 9V,8,4,6,5,5,6,5,4,3,2,4,3,3
PEA-PLASTIC-01,Peça plástica pequena,0.1,200,180,210,220,205,198,190,195,185,180,175,160
`.trim();

// load on first run
// parseCSV(SAMPLE_CSV);
// calculateAndRender();
