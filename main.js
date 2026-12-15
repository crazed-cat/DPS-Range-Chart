google.charts.load('current', { packages: ['corechart'] });
google.charts.setOnLoadCallback(init);

// 外部資料
const dataset = {
  none: '0', red: '1438024126', float: '545386183', black: '1326931744', angle: '265711189',
  alien: '1362318074', zombie: '205622714', relic: '2039091253', aku: '2140034265', traitless: '1738351081'
};
const categoryNames = {
  1: '單體攻擊', 2: '範圍攻擊(無溢出)', 3: '範圍攻擊(有溢出)'
};
const strengthenRow = {
  origin: 3, weighted: 4, boosted: 5
};

let chart;
let options;

const minSlider = document.getElementById('min-slider');
const maxSlider = document.getElementById('max-slider');
const track = document.getElementById('track');
const rangeText = document.getElementById('range-text');

const categoryCount = 3;
const minGap = 30;

function init() {
  options = {
    title: 'DPS-射程 比較表',
    hAxis: { title: '射程(接觸點)', minValue:0 },
    vAxis: { title: 'DPS(秒平均輸出)', logScale:'false' },
	
    legend: { position: 'top' },
    tooltip: { isHtml: true },
    trendlines: {},
	
    explorer: {
      actions: ['scrollToZoom', 'dragToPan', 'rightClickToReset'],
      axis: 'both',
      keepInBounds: true,
      maxZoomIn: 0.1, maxZoomOut:1.2, zoomDelta:1.2
	},

	// 預設所有資料系列都是散點圖
    seriesType: 'scatter',

    // 最後一個 Series 改成折線圖
    series: {
      categoryCount: {
        type: 'scatter',
        lineWidth: 2,
        pointSize: 0
      }
    },  
  };

  chart = new google.visualization.ComboChart(
    document.getElementById('chart_div')
  );

  // UI 綁定
  document
    .getElementById('logToggle')
    .addEventListener('change', loadTable);

  document
    .getElementById('metaOnly')
    .addEventListener('change', loadTable);

  document
    .getElementById('trendline')
    .addEventListener('change', loadTable);

  document
    .getElementById('traitSelector')
    .addEventListener('change',loadTable);
    
  document
    .getElementById('strengthen')
    .addEventListener('change',loadTable);

  minSlider.addEventListener('change', loadTable);
  maxSlider.addEventListener('change', loadTable);

  // 監聽滑動事件
  minSlider.addEventListener('input', updateSlider);
  maxSlider.addEventListener('input', updateSlider);
  
  // 網頁載入時先執行一次初始化外觀
  updateSlider();
 
  loadTable()
}

function loadTable() {
  const key =  document.getElementById('traitSelector').value

  const query = new google.visualization.Query(
    `https://docs.google.com/spreadsheets/d/1A6OllbUHCiVlk_gbyYRW2JkNIGpuqvv8oRGsTT-Nh0w/gviz/tq?gid=${dataset[key]}`
  );

  query.send(function (response) {
    if (response.isError()) {
      console.error('Error in query: ' + response.getMessage());
      return;
    }
  try {
  const initData = response.getDataTable();
  const rawData = []
  
  let filter=document.getElementById('metaOnly').checked
  ? 1:0;
  const type = strengthenRow[document.getElementById('strengthen').value]
	// 忽略試算表第一列的欄名稱
  for (let i = 0; i < initData.getNumberOfRows(); i++) {
    if (initData.getValue(i, 6) >= filter && initData.getValue(i, 7)>minSlider.value*30 && initData.getValue(i, 7)<maxSlider.value*30) {
			rawData.push([
				initData.getValue(i, 1),
				initData.getValue(i, 2),
				initData.getValue(i, type),
				initData.getValue(i, 8)
			]);
    }
  }
	
  const result = createGroupedScatterData(rawData);
  
  options.vAxis.logScale =
    document.getElementById('logToggle').checked;

  options.series =
      document.getElementById('trendline').checked
      ? {
      categoryCount: {
        type: 'line',
        lineWidth: 2,
        pointSize: 0
      }}
      : {
      categoryCount: {
        type: 'scatter',
        lineWidth: 2,
        pointSize: 0
      }}
  
  chart.draw(result.data, options);
	} catch (error) {
    document.getElementById('chart_div').innerHTML =
      '<pre style="color:red; white-space:pre-wrap;">' +
      String(error.stack || error) +
      '</pre>';
	}
  });
}

function createGroupedScatterData(rawData) {

  // 1. 建立 DataTable
  const data = new google.visualization.DataTable();
  data.addColumn('number', '射程(接觸點)');

  // 2. 找出所有不同的類別
  const categories = [
    ...new Set(
      rawData.map(row => Number(row[3]))
    )
  ].sort((a, b) => a - b);

  // 3. 每個類別建立一個 Y 欄位
  categories.forEach(x => {
    data.addColumn('number', `${categoryNames[x]}`);
    data.addColumn({
      type: 'string', role: 'tooltip', p: { html: true }
    });
  });

  // 4. 將原始資料依照類別放入對應欄位
  rawData.forEach(row => {

    const name = row[0];
    const x = Number(row[1]);
    const y = Number(row[2]);
    const category = Number(row[3]);

    // 找出這筆資料屬於第幾個 Series
    const seriesIndex = categories.indexOf(category);

    // 建立一列，先全部填入 null
    const newRow = [
			x,
			...categories.flatMap(() => [null, null])
		];

    // 把 Y 值放到對應的 Series
    newRow[1 + seriesIndex*2] = y;
    newRow[2 + seriesIndex*2] = `
      <div style="padding:8px; white-space:nowrap; font-family:Microsoft JhengHei">
        <b>${name}</b><br>
        接觸點：${x}<br>
        DPS：${Math.round(y)}
      </div>
    `;

    data.addRow(newRow);
  });

  // 6. 計算所有類別共同的指數趨勢線
  const regression = calculatePooledTrendline(rawData);

  // 7. 新增一個趨勢線 Series
  data.addColumn('number', '趨勢線');

  // 8. 產生趨勢線取樣點
  const sampleCount = 100;

  for (let i = 0; i <= sampleCount; i++) {

    const x = regression.minX +
      (regression.maxX - regression.minX) *
      i / sampleCount;
    const y = regression.predict(x);

    // 除了 X 和趨勢線以外，其餘欄位填 null
    data.addRow( [
      x,
      ...Array(data.getNumberOfColumns() - 2).fill(null),
      y
    ]);
  }


  return {
    data: data,
    categories: categories
  };
}

function calculatePooledTrendline(rawData) {
  const points = rawData
	.map(row => ({
	  x: Number(row[1]),
      y: Number(row[2])
    }))
  const n = points.length;
  const sx = points.reduce((s, p) => s + p.x, 0);
  const sy = points.reduce((s, p) => s + Math.log(p.y), 0);
  const sxx = points.reduce((s, p) => s + p.x * p.x, 0);
  const sxy = points.reduce(
    (s, p) => s + p.x * Math.log(p.y), 0
  );
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const a = (sy - b * sx) / n;

  return {
    a: a,
    b: b,
    predict: x => Math.exp(a + b * x),
    minX: Math.min(...points.map(p => p.x)),
    maxX: Math.max(...points.map(p => p.x)),
    pointCount: n
  };
}

function updateSlider() {
  let minVal = parseInt(minSlider.value);
  let maxVal = parseInt(maxSlider.value);

  // 【新增限制】：檢查兩者間隔是否小於 minGap
  if (maxVal - minVal < minGap) {
    // 如果是左邊滑塊在動，就把左邊卡在「右邊 - 間隔」的位置
    if (this === minSlider) {
      minSlider.value = maxVal - minGap;
      minVal = maxVal - minGap;
    } 
    // 如果是右邊滑塊在動，就把右邊卡在「左邊 + 間隔」的位置
    else {
      maxSlider.value = minVal + minGap;
      maxVal = minVal + minGap;
    }
  }

  // 計算百分比來渲染選取區間的綠色線條 (1-100範圍)
  const percent1 = ((minVal - 0) / (330 - 0)) * 100;
  const percent2 = ((maxVal - 0) / (330 - 0)) * 100;

  // 利用 CSS 漸層動態畫出綠色區間
  track.style.background = `linear-gradient(to right, #ddd ${percent1}%, #4CAF50 ${percent1}%, #4CAF50 ${percent2}%, #ddd ${percent2}%)`;

  // 更新文字顯示
  rangeText.textContent = `${minVal} ~ ${maxVal}`;
  console.log('slider updated');
}
