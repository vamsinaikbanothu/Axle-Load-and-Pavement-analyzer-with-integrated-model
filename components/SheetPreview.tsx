
import React, { useState, useMemo } from 'react';
import { WorkbookData, RowData } from '../types';
import { SearchIcon, TableIcon } from './Icons';

interface SheetPreviewProps {
    workbook: WorkbookData;
}

const isNumeric = (value: any): boolean => {
    if (value === null || value === undefined || value === '') return false;
    // Regex to check for valid numbers, including integers, floats, and scientific notation.
    return !isNaN(Number(value)) && isFinite(Number(value));
};

const escapeRegExp = (string: string) => {
    if (typeof string !== 'string') return '';
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const Highlight: React.FC<{ text: string; highlight: string }> = ({ text, highlight }) => {
    if (!highlight || !highlight.trim()) {
        return <span>{text}</span>;
    }
    try {
        const escapedHighlight = escapeRegExp(highlight);
        // Capture the separator to include it in the split result
        const regex = new RegExp(`(${escapedHighlight})`, 'gi');
        const parts = text.split(regex);
        return (
            <span>
                {parts.map((part, i) =>
                    // When splitting with a capturing group, odd indices are the matches.
                    // 0: pre-match, 1: match, 2: post-match (or pre-next-match), etc.
                    i % 2 === 1 ? (
                        <mark key={i} className="bg-teal-500/50 text-white rounded-sm">
                            {part}
                        </mark>
                    ) : (
                        part
                    )
                )}
            </span>
        );
    } catch (e) {
        return <span>{text}</span>;
    }
};


const SheetPreview: React.FC<SheetPreviewProps> = ({ workbook }) => {
    const [selectedSheetName, setSelectedSheetName] = useState<string>(workbook.sheets[0]?.name || '');
    const [searchTerm, setSearchTerm] = useState('');

    // Ensure selectedSheetName is valid for the current workbook
    const currentSheetName = useMemo(() => {
        const exists = workbook.sheets.find(s => s.name === selectedSheetName);
        return exists ? selectedSheetName : (workbook.sheets[0]?.name || '');
    }, [workbook, selectedSheetName]);

    const selectedSheet = useMemo(() => {
        return workbook.sheets.find(s => s.name === currentSheetName);
    }, [workbook, currentSheetName]);

    const isAOA = useMemo(() => {
        if (!selectedSheet || !selectedSheet.data || selectedSheet.data.length === 0) return false;
        return Array.isArray(selectedSheet.data[0]);
    }, [selectedSheet]);

    const filteredData = useMemo(() => {
        if (!selectedSheet || !selectedSheet.data) return [];
        const data = selectedSheet.data;
        if (!searchTerm) return data;

        const lowercasedFilter = searchTerm.toLowerCase();
        
        return data.filter(row => {
            if (!row) return false;
            // Handle both object and array rows
            const values = Array.isArray(row) ? row : Object.values(row);
            return values.some(value =>
                String(value ?? '').toLowerCase().includes(lowercasedFilter)
            );
        });
    }, [selectedSheet, searchTerm]);

    // Calculate columns dynamically to handle AOA sheets with varying row lengths
    const columns = useMemo(() => {
        if (!selectedSheet || filteredData.length === 0) return [];
        const firstRow = filteredData[0];
        if (!firstRow) return []; // Guard against empty rows
        
        if (isAOA) {
            // For AOA, find the max row length to determine number of columns
            let maxCols = 0;
            // Check first 20 rows to estimate max columns for performance
            const sample = filteredData.slice(0, 20); 
            sample.forEach(row => {
                if (Array.isArray(row)) {
                    maxCols = Math.max(maxCols, row.length);
                }
            });
            return Array.from({ length: maxCols }, (_, i) => i);
        } else {
            // For RowData objects, use keys from the first row
            return Object.keys(firstRow as RowData);
        }
    }, [selectedSheet, filteredData, isAOA]);

    return (
        <div className="flex flex-col bg-gray-800/60 p-4 rounded-xl border border-gray-700 shadow-lg">
            <div className="flex flex-col md:flex-row gap-4 mb-4 items-end">
                {/* Sheet Selector */}
                <div className="relative flex-grow w-full md:w-auto">
                    <label htmlFor="sheet-select" className="block text-xs font-bold text-teal-400 uppercase tracking-wider mb-1">Select Sheet</label>
                    <div className="relative">
                        <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                            <TableIcon />
                        </div>
                        <select
                            id="sheet-select"
                            value={currentSheetName}
                            onChange={e => setSelectedSheetName(e.target.value)}
                            className="w-full bg-gray-900 border border-gray-600 text-white text-sm rounded-lg focus:ring-teal-500 focus:border-teal-500 block pl-10 p-2.5 appearance-none shadow-sm transition-colors hover:border-gray-500"
                        >
                            {workbook.sheets.map(sheet => (
                                <option key={sheet.name} value={sheet.name}>{sheet.name}</option>
                            ))}
                        </select>
                    </div>
                </div>
                {/* Search Bar */}
                <div className="relative flex-grow w-full md:w-auto">
                     <label htmlFor="table-search" className="block text-xs font-bold text-blue-400 uppercase tracking-wider mb-1">Search Data</label>
                    <div className="relative">
                        <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                            <SearchIcon />
                        </div>
                        <input
                            type="text"
                            id="table-search"
                            className="block w-full p-2.5 pl-10 text-sm text-white bg-gray-900 rounded-lg border border-gray-600 focus:ring-blue-500 focus:border-blue-500 shadow-sm placeholder-gray-500 transition-colors hover:border-gray-500"
                            placeholder={`Search in ${currentSheetName}...`}
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                        />
                    </div>
                </div>
            </div>
            
            {/* Table Container - Fixed Height ~400px with bidirectional scrolling */}
            <div className="relative h-[400px] w-full overflow-auto rounded-lg border border-gray-700 bg-gray-900/80 shadow-inner custom-scrollbar">
                {filteredData.length > 0 ? (
                    <table className="min-w-max text-sm text-left text-gray-300 border-collapse">
                         {/* Render Header for standard JSON sheets. For AOA, we often treat first row as data or it's already in data. */}
                        {!isAOA && (
                            <thead className="text-xs text-teal-300 uppercase bg-gray-900 sticky top-0 z-20 shadow-md ring-1 ring-gray-700">
                                <tr>
                                    {columns.map(header => (
                                        <th key={String(header)} scope="col" className="px-6 py-3 whitespace-nowrap border-b-2 border-gray-600 font-bold tracking-wider bg-gray-900">
                                            {String(header)}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                        )}
                        <tbody className="bg-transparent">
                            {filteredData.slice(0, 300).map((row, rowIndex) => (
                                <tr key={rowIndex} className="border-b border-gray-700/50 even:bg-gray-800/30 hover:bg-gray-700/60 transition-colors duration-150">
                                    {columns.map((col, colIndex) => {
                                        let cellValue: any;
                                        if (isAOA && Array.isArray(row)) {
                                            cellValue = row[col as number];
                                        } else if (!isAOA && !Array.isArray(row)) {
                                            cellValue = row[col as string];
                                        }

                                        const isNum = isNumeric(cellValue);
                                        const displayValue = (cellValue === null || cellValue === undefined) ? '' : String(cellValue);

                                        return (
                                            <td key={`${rowIndex}-${col}`} className={`px-6 py-3 whitespace-nowrap border-r border-gray-700/30 last:border-none ${isNum ? 'text-right font-mono text-blue-100' : 'text-left text-gray-300'}`}>
                                               <Highlight text={displayValue} highlight={searchTerm} />
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <div className="flex flex-col items-center justify-center h-full text-gray-500 absolute inset-0">
                        <p className="text-lg font-semibold mb-1">No data found</p>
                        <p className="text-sm">{searchTerm ? `No matches for "${searchTerm}"` : 'This sheet appears to be empty.'}</p>
                    </div>
                )}
            </div>
            {/* Footer Metadata */}
            <div className="mt-3 flex justify-between items-center text-xs font-medium text-gray-500 px-2">
                 <div className="flex items-center gap-2">
                    <span className="bg-gray-700 px-2 py-1 rounded text-gray-300">{filteredData.length} Rows</span>
                    <span className="bg-gray-700 px-2 py-1 rounded text-gray-300">{columns.length} Columns</span>
                 </div>
                 {filteredData.length > 300 && <span className="text-yellow-500/80 flex items-center gap-1">⚠️ Displaying first 300 rows</span>}
            </div>
        </div>
    );
};

export default SheetPreview;
