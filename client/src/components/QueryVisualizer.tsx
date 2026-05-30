import React, { useState, useEffect, useMemo } from 'react';
import { BarChart2, TrendingUp, PieChart } from 'lucide-react';

interface ChartDataItem {
  label: string;
  value: number;
}

interface Segment extends ChartDataItem {
  percentage: number;
  pathData: string;
  color: string;
}

interface Point {
  x: number;
  y: number;
  value: number;
  label: string;
}

interface QueryVisualizerProps {
  rows: Record<string, any>[];
}

export default function QueryVisualizer({ rows }: QueryVisualizerProps) {
  const [chartType, setChartType] = useState<'bar' | 'line' | 'donut'>('bar');
  const [xAxisKey, setXAxisKey] = useState<string>('');
  const [yAxisKey, setYAxisKey] = useState<string>('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Auto-detect best columns for visual display
  const columns = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    return Object.keys(rows[0]);
  }, [rows]);

  const numericColumns = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    return columns.filter(col => {
      // Check if some values in the column are numbers
      return rows.some(row => typeof row[col] === 'number' || (!isNaN(Number(row[col])) && row[col] !== null && row[col] !== ''));
    });
  }, [rows, columns]);

  const stringColumns = useMemo(() => {
    if (!rows || rows.length === 0) return [];
    return columns.filter(col => !numericColumns.includes(col));
  }, [rows, numericColumns]);

  // Set default keys on rows change
  useEffect(() => {
    if (rows && rows.length > 0) {
      // Best string column for X axis
      const bestX = stringColumns.length > 0 ? stringColumns[0] : columns[0];
      // Best numeric column for Y axis
      const bestY = numericColumns.length > 0 ? numericColumns[0] : (columns.length > 1 ? columns[1] : columns[0]);
      
      setXAxisKey(bestX || '');
      setYAxisKey(bestY || '');
    }
  }, [rows, columns, numericColumns, stringColumns]);

  // Process data for charts
  const chartData = useMemo<ChartDataItem[]>(() => {
    if (!rows || !xAxisKey || !yAxisKey) return [];
    
    // Limit to top 15 records to avoid visual cluttering
    return rows.slice(0, 15).map(row => {
      const label = String(row[xAxisKey] ?? 'N/A');
      const val = parseFloat(String(row[yAxisKey]));
      return {
        label,
        value: isNaN(val) ? 0 : val
      };
    });
  }, [rows, xAxisKey, yAxisKey]);

  if (!rows || rows.length < 2 || chartData.length === 0) {
    return null; // Not enough data points to visualize
  }

  // Calculate scales and bounds for charts
  const maxVal = Math.max(...chartData.map(d => d.value), 1);
  const minVal = Math.min(...chartData.map(d => d.value), 0);
  const range = maxVal - minVal;

  // Chart Canvas Dimensions
  const w = 600;
  const h = 280;
  const paddingLeft = 60;
  const paddingRight = 30;
  const paddingTop = 30;
  const paddingBottom = 45;

  const chartW = w - paddingLeft - paddingRight;
  const chartH = h - paddingTop - paddingBottom;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltipPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top - 10
    });
  };

  // 1. Draw SVG Bar Chart
  const renderBarChart = () => {
    const barSpacing = chartW / chartData.length;
    const barWidth = Math.max(barSpacing * 0.6, 10);

    return (
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} className="svg-chart-renderer">
        <defs>
          <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.9" /> {/* Violet */}
            <stop offset="100%" stopColor="#ec4899" stopOpacity="0.7" /> {/* Pink */}
          </linearGradient>
          <linearGradient id="barHoverGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c084fc" stopOpacity="1" />
            <stop offset="100%" stopColor="#f472b6" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {/* Y Axis Grid Lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = paddingTop + chartH * (1 - ratio);
          const gridVal = minVal + range * ratio;
          return (
            <g key={i} className="grid-group">
              <line x1={paddingLeft} y1={y} x2={w - paddingRight} y2={y} stroke="#334155" strokeDasharray="3,3" />
              <text x={paddingLeft - 10} y={y + 4} textAnchor="end" className="chart-label font-mono">
                {gridVal.toLocaleString(undefined, { maximumFractionDigits: 1 })}
              </text>
            </g>
          );
        })}

        {/* Draw Bars */}
        {chartData.map((d, idx) => {
          const yVal = paddingTop + chartH * (range > 0 ? 1 - (d.value - minVal) / range : 0.5);
          const yZero = paddingTop + chartH * (range > 0 ? 1 - (0 - minVal) / range : 0.5);
          
          const barHeight = Math.abs(yZero - yVal);
          const x = paddingLeft + (idx * barSpacing) + (barSpacing - barWidth) / 2;
          const y = d.value >= 0 ? yVal : yZero;

          const isHovered = hoveredIdx === idx;

          return (
            <g key={idx}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(barHeight, 2)}
                fill={isHovered ? 'url(#barHoverGrad)' : 'url(#barGrad)'}
                rx={4}
                className="chart-bar transition-all"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
              {/* X Axis Label */}
              <text
                x={x + barWidth / 2}
                y={h - paddingBottom + 18}
                textAnchor="middle"
                className="chart-label cursor-default"
                transform={`rotate(-25, ${x + barWidth / 2}, ${h - paddingBottom + 18})`}
                style={{ fontSize: '9px' }}
              >
                {d.label.length > 12 ? d.label.substring(0, 10) + '..' : d.label}
              </text>
            </g>
          );
        })}

        {/* X Axis Base Line */}
        <line x1={paddingLeft} y1={h - paddingBottom} x2={w - paddingRight} y2={h - paddingBottom} stroke="#475569" strokeWidth="1.5" />
      </svg>
    );
  };

  // 2. Draw SVG Line Chart
  const renderLineChart = () => {
    const spacing = chartData.length > 1 ? chartW / (chartData.length - 1) : chartW;
    
    // Compile points
    const points: Point[] = chartData.map((d, idx) => {
      const heightRatio = range > 0 ? (d.value - minVal) / range : 0;
      const x = paddingLeft + idx * spacing;
      const y = paddingTop + chartH - (heightRatio * chartH);
      return { x, y, value: d.value, label: d.label };
    });

    const pathData = points.reduce((acc, p, idx) => {
      return acc + `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`;
    }, '');

    // Area path for gradient under the line
    const areaPathData = points.length > 0 
      ? pathData + ` L ${points[points.length - 1].x} ${h - paddingBottom} L ${points[0].x} ${h - paddingBottom} Z`
      : '';

    return (
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} className="svg-chart-renderer">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = paddingTop + chartH * (1 - ratio);
          const gridVal = minVal + range * ratio;
          return (
            <g key={i} className="grid-group">
              <line x1={paddingLeft} y1={y} x2={w - paddingRight} y2={y} stroke="#334155" strokeDasharray="3,3" />
              <text x={paddingLeft - 10} y={y + 4} textAnchor="end" className="chart-label font-mono">
                {gridVal.toLocaleString(undefined, { maximumFractionDigits: 1 })}
              </text>
            </g>
          );
        })}

        {/* Under Line Fill Area */}
        {points.length > 0 && <path d={areaPathData} fill="url(#areaGrad)" />}

        {/* Main Line */}
        {points.length > 0 && <path d={pathData} fill="none" stroke="#a855f7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}

        {/* Draw Points */}
        {points.map((p, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <g key={idx}>
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 6 : 4}
                fill={isHovered ? '#ec4899' : '#a855f7'}
                stroke="#1e293b"
                strokeWidth="1.5"
                className="chart-point transition-all"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
              {/* X Axis Label */}
              <text
                x={p.x}
                y={h - paddingBottom + 18}
                textAnchor="middle"
                className="chart-label cursor-default"
                transform={`rotate(-25, ${p.x}, ${h - paddingBottom + 18})`}
                style={{ fontSize: '9px' }}
              >
                {p.label.length > 12 ? p.label.substring(0, 10) + '..' : p.label}
              </text>
            </g>
          );
        })}

        {/* X Axis Base Line */}
        <line x1={paddingLeft} y1={h - paddingBottom} x2={w - paddingRight} y2={h - paddingBottom} stroke="#475569" strokeWidth="1.5" />
      </svg>
    );
  };

  // 3. Draw SVG Donut / Pie Chart
  const renderDonutChart = () => {
    // Filter negative values to represent valid positive shares
    const processedData = chartData.map(d => ({
      ...d,
      value: Math.max(0, d.value)
    }));
    const total = processedData.reduce((acc, d) => acc + d.value, 0);
    const centerX = w / 2 - 60;
    const centerY = h / 2;
    const radius = 80;
    const thickness = 22;

    let accumulatedAngle = 0;

    // Harmonious Colors for Slices
    const sliceColors = [
      '#a855f7', '#ec4899', '#f43f5e', '#3b82f6', '#10b981',
      '#f59e0b', '#06b6d4', '#6366f1', '#d946ef', '#84cc16'
    ];

    if (total === 0) {
      return (
        <div className="empty-donut text-center py-6 text-muted">
          No aggregate value to represent donut chart segments.
        </div>
      );
    }

    const segments: Segment[] = processedData.map((d, idx) => {
      const percentage = d.value / total;
      // Prevent 360-degree angle (which results in start/end overlapping and collapsing to zero width)
      const angle = Math.min(percentage * 360, 359.99);
      const startAngle = accumulatedAngle;
      accumulatedAngle += angle;

      // Coordinate conversions
      const rad = Math.PI / 180;
      const x1 = centerX + radius * Math.cos(startAngle * rad);
      const y1 = centerY + radius * Math.sin(startAngle * rad);
      const x2 = centerX + radius * Math.cos(accumulatedAngle * rad);
      const y2 = centerY + radius * Math.sin(accumulatedAngle * rad);

      const largeArc = angle > 180 ? 1 : 0;
      const pathData = `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;

      return {
        ...d,
        percentage,
        pathData,
        color: sliceColors[idx % sliceColors.length]
      };
    });

    return (
      <div className="donut-flex-container">
        <svg width="60%" height="100%" viewBox={`0 0 ${w - 120} ${h}`} className="svg-donut-renderer">
          {segments.map((seg, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <path
                key={idx}
                d={seg.pathData}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHovered ? thickness + 4 : thickness}
                className="chart-arc transition-all"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
          {/* Inner ring for Donut holes - transparent to preserve glassmorphism */}
          <circle cx={centerX} cy={centerY} r={radius - thickness/2 - 2} fill="transparent" />
          
          <text x={centerX} y={centerY + 5} textAnchor="middle" fill="#f8fafc" className="font-bold font-mono">
            {hoveredIdx !== null ? `${Math.round(segments[hoveredIdx].percentage * 100)}%` : 'Shares'}
          </text>
        </svg>

        {/* Legend Panel */}
        <div className="donut-legend scrollbar-thin">
          {segments.map((seg, idx) => (
            <div 
              key={idx} 
              className={`legend-item ${hoveredIdx === idx ? 'highlighted' : ''}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <span className="legend-dot" style={{ backgroundColor: seg.color }}></span>
              <span className="legend-label truncate" title={seg.label}>{seg.label}</span>
              <span className="legend-val font-mono">{seg.value.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="visualizer-container glassmorphism animate-fade-in mt-4" onMouseMove={handleMouseMove}>
      
      {/* Visualizer Top Toolbar */}
      <div className="visualizer-toolbar">
        <div className="toolbar-title-flex">
          <BarChart2 className="toolbar-icon" />
          <h3>Interactive Chart</h3>
        </div>

        <div className="axes-selectors">
          <div className="selector-group">
            <label>X-Axis (Labels):</label>
            <select className="select-input" value={xAxisKey} onChange={(e) => setXAxisKey(e.target.value)}>
              {columns.map(col => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>

          <div className="selector-group">
            <label>Y-Axis (Values):</label>
            <select className="select-input" value={yAxisKey} onChange={(e) => setYAxisKey(e.target.value)}>
              {columns.map(col => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="chart-type-tabs">
          <button 
            className={`tab-btn ${chartType === 'bar' ? 'active' : ''}`} 
            onClick={() => setChartType('bar')}
            title="Bar Chart"
          >
            <BarChart2 className="mini-icon" />
          </button>
          <button 
            className={`tab-btn ${chartType === 'line' ? 'active' : ''}`} 
            onClick={() => setChartType('line')}
            title="Line Chart"
          >
            <TrendingUp className="mini-icon" />
          </button>
          <button 
            className={`tab-btn ${chartType === 'donut' ? 'active' : ''}`} 
            onClick={() => setChartType('donut')}
            title="Donut Chart"
          >
            <PieChart className="mini-icon" />
          </button>
        </div>
      </div>

      {/* Main Chart Rendering Box */}
      <div className="chart-drawing-box">
        {chartType === 'bar' && renderBarChart()}
        {chartType === 'line' && renderLineChart()}
        {chartType === 'donut' && renderDonutChart()}

        {/* Dynamic Tooltip */}
        {hoveredIdx !== null && chartData[hoveredIdx] && (
          <div 
            className="chart-tooltip animate-fade-in"
            style={{ 
              left: `${tooltipPos.x}px`, 
              top: `${tooltipPos.y}px` 
            }}
          >
            <div className="tooltip-label">{chartData[hoveredIdx].label}</div>
            <div className="tooltip-val font-mono">
              <strong>{yAxisKey}:</strong> {chartData[hoveredIdx].value.toLocaleString()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
