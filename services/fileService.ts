
import { WorkbookData, Sheet, RowData } from '../types';

declare const XLSX: any; // From CDN

export const readExcelFile = (file: File): Promise<WorkbookData> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e: ProgressEvent<FileReader>) => {
            try {
                const data = e.target?.result;
                // Use 'array' type for better compatibility with various formats (xls, xlsx, etc.)
                const workbook = XLSX.read(data, { type: 'array' });
                const sheets: Sheet[] = workbook.SheetNames.map((name: string) => {
                    const ws = workbook.Sheets[name];
                    const jsonData: RowData[] = XLSX.utils.sheet_to_json(ws);
                    return { name, data: jsonData };
                });
                resolve({ fileName: file.name, sheets });
            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = (err) => reject(err);
        // readAsArrayBuffer is more robust than readAsBinaryString for different file encodings
        reader.readAsArrayBuffer(file);
    });
};

export const writeExcelFile = (workbookData: WorkbookData) => {
    try {
        const wb = XLSX.utils.book_new();
        workbookData.sheets.forEach(sheet => {
            let ws;
            // Type guard to check if data is an array of arrays (for MSA sheets)
            // or an array of objects (for all other sheets).
            if (Array.isArray(sheet.data) && (sheet.data.length === 0 || Array.isArray(sheet.data[0]))) {
                ws = XLSX.utils.aoa_to_sheet(sheet.data as (string | number | null)[][]);
            } else {
                ws = XLSX.utils.json_to_sheet(sheet.data as RowData[]);
            }
            XLSX.utils.book_append_sheet(wb, ws, sheet.name);
        });
        XLSX.writeFile(wb, workbookData.fileName || 'output.xlsx');
    } catch (error) {
        console.error("Error writing Excel file:", error);
    }
};
