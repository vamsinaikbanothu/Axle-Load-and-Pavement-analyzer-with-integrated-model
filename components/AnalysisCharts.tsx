
import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  ReferenceLine,
  Label
} from 'recharts';
import { CalculationOutput } from '../types';

interface AnalysisChartsProps {
  data: CalculationOutput | null;
}

const COLORS = ['#14b8a6', '#8b5cf6', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#10b981'];

// Custom Tooltip for dark mode
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-gray-800 border border-gray-600 p-3 rounded shadow-xl opacity-95 z-50">
        <p className="text-gray-200 font-bold mb-1 text-center border-b border-gray-600 pb-1">{label}</p>
        {payload.map((entry: any, index: number) => (
          <div key={index} className="flex items-center justify-between gap-4 text-sm">
             <span style={{ color: entry.color }}>{entry.name}:</span>
             <span className="font-mono font-bold text-gray-300">
                {Number(entry.value).toLocaleString(undefined, { maximumFractionDigits: 2 })}
             </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

const AnalysisCharts: React.FC<AnalysisChartsProps> = ({ data }) => {
  
  // 1. Robust VDF Data Extraction from CalculationOutput
  const vdfData = useMemo(() => {
    if (!data || !data.vdfSheets || data.vdfSheets.length === 0) return [];
    
    const categoryMap = new Map<string, { totalVdf: number, count: number }>();

    data.vdfSheets.forEach(sheet => {
        // Table 3 is always at index 2 in the calculator service
        const summaryTable = sheet.tables.length > 2 ? sheet.tables[2] : null;
        
        if (summaryTable && summaryTable.data) {
             summaryTable.data.forEach(row => {
                 const cat = row['Vehicle Category'];
                 const vdf = row['Avg_VDF'];
                 
                 if (cat && typeof vdf === 'number') {
                     const catName = String(cat).trim();
                     const existing = categoryMap.get(catName) || { totalVdf: 0, count: 0 };
                     // Aggregate across directions
                     categoryMap.set(catName, { 
                         totalVdf: existing.totalVdf + vdf, 
                         count: existing.count + 1 
                     });
                 }
             });
        }
    });

    return Array.from(categoryMap.entries()).map(([name, val]) => ({
        name,
        vdf: val.totalVdf / val.count // Simple average of the averages (matches standard reporting if traffic volume isn't weighted here)
    })).filter(d => d.vdf > 0);

  }, [data]);


  // 2. Robust MSA Projection Data Extraction from CalculationOutput
  const msaData = useMemo(() => {
    if (!data || !data.msaSheets || data.msaSheets.length === 0) return null;

    const consolidatedData: Record<number, any> = {};
    const allCategories = new Set<string>();

    // Iterate over structured MSA sheets directly
    data.msaSheets.forEach(msaSheet => {
        // Get vehicle order for this sheet
        const vehicles = msaSheet.vehicleOrder;
        vehicles.forEach(v => allCategories.add(v));

        msaSheet.data.forEach(row => {
            const year = row['Year'] as number;
            if (!year) return;

            if (!consolidatedData[year]) {
                consolidatedData[year] = { year };
            }

            vehicles.forEach(v => {
                const val = row[`${v}_MSA`] as number;
                const currentVal = consolidatedData[year][v] || 0;
                consolidatedData[year][v] = currentVal + (val || 0);
            });
        });
    });

    const sortedYears = Object.keys(consolidatedData).map(Number).sort((a, b) => a - b);
    if (sortedYears.length === 0) return null;

    const categories = Array.from(allCategories);
    const finalData = sortedYears.map(year => {
        return consolidatedData[year];
    });

    // Post-process for cumulative calculation
    const runningTotals: Record<string, number> = {};
    categories.forEach(c => runningTotals[c] = 0);

    const dataWithCumulative = finalData.map(row => {
        const newRow = { ...row };
        let yearlyTotal = 0;
        
        categories.forEach(cat => {
             const val = row[cat] || 0;
             runningTotals[cat] += val;
             newRow[`${cat}_Cum`] = runningTotals[cat];
             yearlyTotal += val;
        });
        newRow['Yearly_Total'] = yearlyTotal;
        newRow['Cumulative_Total'] = Object.values(runningTotals).reduce((a, b) => a + b, 0);
        return newRow;
    });

    return { data: dataWithCumulative, categories };
  }, [data]);


  const milestones = useMemo(() => {
    if (!msaData || msaData.data.length === 0) return [];
    const baseYear = Number(msaData.data[0].year);
    return [5, 10, 15, 20, 30].map(offset => baseYear + offset);
  }, [msaData]);

  // Fallback if data is null or empty
  if (!data || (vdfData.length === 0 && !msaData)) {
      return (
          <div className="flex flex-col items-center justify-center p-8 bg-gray-800 rounded-xl border border-gray-700 shadow-lg text-center animate-fade-in">
              <div className="bg-gray-700 p-3 rounded-full mb-3">
                  <svg className="w-8 h-8 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
              </div>
              <h3 className="text-xl font-bold text-gray-200 mb-2">No Visualization Data Available</h3>
              <p className="text-gray-400 text-sm max-w-md">
                  Data has been processed, but the chart engine could not extract sufficient VDF or MSA metrics to display. 
                  Please verify the input data format or check the Raw Output table below.
              </p>
          </div>
      );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6 animate-fade-in">
      
      {/* VDF Bar Chart */}
      {vdfData.length > 0 && (
        <div className="bg-gray-800 p-4 rounded-xl shadow-lg border border-gray-700">
          <h3 className="text-lg font-bold text-teal-400 mb-2 text-center">Average VDF by Vehicle Category</h3>
          <p className="text-xs text-gray-400 text-center mb-4">Vehicle Damage Factor (Avg across directions)</p>
          <div className="h-[350px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={vdfData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="name" stroke="#9ca3af" tick={{ fontSize: 10 }} interval={0} />
                <YAxis stroke="#9ca3af" />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: '#1f2937' }} />
                <Bar dataKey="vdf" name="Avg VDF" fill="#14b8a6" radius={[4, 4, 0, 0]} animationDuration={1500} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Stacked Area Chart for Cumulative MSA (Projection Breakdown) */}
      {msaData && msaData.data.length > 0 && (
        <div className="bg-gray-800 p-4 rounded-xl shadow-lg border border-gray-700">
          <h3 className="text-lg font-bold text-blue-400 mb-2 text-center">Cumulative MSA Projection</h3>
          <p className="text-xs text-gray-400 text-center mb-4">Total Project Load Accumulation (Stacked)</p>
          <div className="h-[350px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={msaData.data} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <defs>
                   {msaData.categories.map((cat, index) => (
                      <linearGradient key={cat} id={`color${index}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={COLORS[index % COLORS.length]} stopOpacity={0.8}/>
                        <stop offset="95%" stopColor={COLORS[index % COLORS.length]} stopOpacity={0}/>
                      </linearGradient>
                   ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="year" stroke="#9ca3af" tick={{ fontSize: 12 }} type="number" domain={['auto', 'auto']} />
                <YAxis stroke="#9ca3af" />
                <Tooltip content={<CustomTooltip />} />
                <Legend verticalAlign="top" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px' }}/>
                
                {msaData.categories.map((cat, index) => (
                    <Area 
                        key={cat}
                        type="monotone" 
                        dataKey={`${cat}_Cum`} 
                        stackId="1" 
                        stroke={COLORS[index % COLORS.length]} 
                        fill={`url(#color${index})`}
                        name={cat}
                        animationDuration={2000}
                    />
                ))}
                
                {/* Milestone Reference Lines */}
                {milestones.map(year => (
                    <ReferenceLine key={year} x={year} stroke="#ef4444" strokeDasharray="3 3" strokeWidth={1}>
                        <Label value={`${year}`} position="top" fill="#ef4444" fontSize={10} fontWeight="bold" />
                    </ReferenceLine>
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Line Chart: Year-wise Breakdown by Category */}
      {msaData && msaData.data.length > 0 && (
        <div className="bg-gray-800 p-4 rounded-xl shadow-lg border border-gray-700 col-span-1 xl:col-span-2">
          <h3 className="text-lg font-bold text-purple-400 mb-2 text-center">Yearly VDF Load Contribution</h3>
          <p className="text-xs text-gray-400 text-center mb-4">Projected Annual MSA Load by Category (Total Project)</p>
          <div className="h-[350px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={msaData.data} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                <XAxis dataKey="year" stroke="#9ca3af" tick={{ fontSize: 12 }} />
                <YAxis stroke="#9ca3af" label={{ value: 'Annual MSA', angle: -90, position: 'insideLeft', style: { fill: '#9ca3af' } }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend verticalAlign="top" height={36} iconType="circle" wrapperStyle={{ paddingTop: '10px' }} />
                {msaData.categories.map((cat, index) => (
                    <Line 
                        key={cat}
                        type="monotone"
                        dataKey={cat}
                        stroke={COLORS[index % COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        name={cat}
                        activeDot={{ r: 6 }}
                        animationDuration={1500}
                    />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

    </div>
  );
};

export default AnalysisCharts;
