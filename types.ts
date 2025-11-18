
export type RowData = { [key:string]: any };

export interface Sheet {
    name: string;
    // Data can be either an array of objects for standard JSON conversion,
    // or an array of arrays for precise layout control (used for MSA sheets).
    data: RowData[] | (string | number | null)[][];
}

export interface WorkbookData {
    fileName: string;
    sheets: Sheet[];
}

// Represents the VDF summary tables for a single direction.
export interface VdfSheet {
    name: string;
    tables: {
        title: string;
        data: RowData[];
    }[];
}

// Represents the data needed to construct one MSA sheet
export interface MsaSheet {
    name: string;
    direction: string;
    vehicleOrder: string[];
    params: RowData[]; // Parameter rows (VDF, AADT, etc.)
    data: RowData[];   // Main projection data rows
    baseYear: number;
}

// The main output structure from the calculation engine
export interface CalculationOutput {
    analyzedData: RowData[]; // Corresponds to Python's `dfc`
    vdfSheets: VdfSheet[];
    msaSheets: MsaSheet[];
}
