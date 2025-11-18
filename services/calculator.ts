
import { RowData, CalculationOutput, Sheet, VdfSheet, MsaSheet } from '../types';

const PROJECTION_YEARS = 30;

const sanitizeKey = (name: string): string => {
    if (typeof name !== 'string') return "";
    return name.trim()
        .replace(/ /g, "_")
        .replace(/%/g, "pct")
        .replace(/[^0-9A-Za-z_]+/g, "");
};

const sanitizeRows = (rows: RowData[]): RowData[] => {
    if (rows.length === 0) return [];
    const originalKeys = Object.keys(rows[0]);
    const sanitizedKeys = originalKeys.map(sanitizeKey);

    // Handle potential duplicate sanitized keys by appending a suffix
    const keyCounts = new Map<string, number>();
    const finalKeys = sanitizedKeys.map(key => {
        if (keyCounts.has(key)) {
            const count = (keyCounts.get(key) || 0) + 1;
            keyCounts.set(key, count);
            return `${key}_${count}`;
        }
        keyCounts.set(key, 1);
        return key;
    });

    return rows.map(row => {
        const newRow: RowData = {};
        originalKeys.forEach((oldKey, i) => {
            const newKey = finalKeys[i];
            newRow[newKey] = row[oldKey];
        });
        return newRow;
    });
};

const parseDoubleSafe = (val: any): number => {
    if (val === null || val === undefined) return 0.0;
    if (typeof val === 'number') return val;
    const s = String(val).trim();
    if (s === "") return 0.0;
    const num = parseFloat(s.replace(/,/g, ''));
    return isNaN(num) ? 0.0 : num;
};

const buildCategoryMap = (): Map<string, string> => new Map([
    ["bus", "Bus"], ["buses", "Bus"],
    ["lcv", "LCVs"], ["lcvs", "LCVs"],
    ["lcv - 6 wheeler", "LCVs"], ["lcv - 4 wheeler", "LCVs"], ["lcv 4w", "LCVs"], ["lcv 6w", "LCVs"],
    ["2 axle trucks", "2 Axle Trucks"], ["2-axle truck", "2 Axle Trucks"], ["two axle", "2 Axle Trucks"],
    ["3 axle trucks", "3 Axle Trucks"], ["3-axle truck", "3 Axle Trucks"],
    ["mav", "MAVs"], ["mavs", "MAVs"], ["4 axle", "MAVs"], ["5 axle", "MAVs"], ["6 axle", "MAVs"]
]);

const normalizeCategory = (cat: any, cmap: Map<string, string>): string => {
    const sCat = String(cat || '').toLowerCase().trim();
    // Special handling for "LCV" -> "LCVs" from traffic sheet
    if (sCat === 'lcv') return 'LCVs';
    return cmap.get(sCat) || String(cat || '').trim();
};


const parseAxleConfig = (v: any): string => {
    if (v === null || v === undefined) return "";
    let s = String(v).trim().replace(/[+,]/g, '.').split(/\s+/).join('.');
    return s.split('.').map(p => p.trim()).filter(Boolean).map(p => /^\d+$/.test(p) ? parseInt(p, 10).toString() : p).join('.');
};

const computeFullKn = (kg: number, kn: number): number => {
    if (kg > 0) return kg * 9.80665 * 2.0 / 1000.0;
    if (kn > 0) return kn * 2.0;
    return 0.0;
};

const computeVdf = (cfg: string, F1: number, R1: number, R2: number, R3: number, R4: number, R5: number): number | null => {
    try {
        if (cfg === "1.1") return Math.pow(F1 / 65.0, 4) + Math.pow(R1 / 65.0, 4);
        if (cfg === "1.2") return Math.pow(F1 / 65.0, 4) + Math.pow(R1 / 80.0, 4);
        if (cfg === "1.22") return Math.pow(F1 / 65.0, 4) + Math.pow((R1 + R2) / 148.0, 4);
        if (cfg === "1.122" || cfg === "1.222") return Math.pow(F1 / 65.0, 4) + Math.pow((R1 + R2 + R3) / 224.0, 4);
        if (cfg === "1.22.222") return Math.pow(F1 / 65.0, 4) + Math.pow((R1 + R2) / 148.0, 4) + Math.pow((R3 + R4 + R5) / 224.0, 4);
        return null;
    } catch { return null; }
};

const findKey = (row: RowData, candidates: string[]): string | null => {
    if (!row) return null;
    const rowKeys = Object.keys(row);
    const normalizedCandidates = candidates.map(c => c.toLowerCase().trim().replace(/_/g, ' '));
    for (const key of rowKeys) {
        if (normalizedCandidates.includes(key.toLowerCase().trim().replace(/_/g, ' '))) {
            return key;
        }
    }
    return null;
};

const shortDirCode = (direction: string): string => {
    if (typeof direction !== 'string' || !direction) return "X-Y";
    const lowerDir = direction.toLowerCase();
    const parts = lowerDir.split(/\bto\b/);

    if (parts.length < 2) {
        const words = direction.trim().split(/\s+/);
        const a = words[0]?.[0]?.toUpperCase() || 'X';
        const b = words.length > 1 ? words[words.length - 1]?.[0]?.toUpperCase() : 'Y';
        return `${a}-${b}`;
    }

    const a = parts[0].trim()[0]?.toUpperCase() || 'X';
    const b = parts[1].trim()[0]?.toUpperCase() || 'Y';
    return `${a}-${b}`;
}

export const processVdfMsa = (rawRows: RowData[], trafficRows: RowData[], legalRows: RowData[]): CalculationOutput => {
    // PART 1: Raw Processing + VDF Engine
    // 1. Sanitize Raw Data column names
    let df = sanitizeRows(rawRows);

    // 2. Handle Direction - Default to 'Combined' if missing
    const rawDirKey = findKey(df[0] || {}, ['Direction', 'Dir', 'Side']);
    if (rawDirKey) {
        df.forEach(r => r['Direction'] = r[rawDirKey]); 
    } else {
        df.forEach(r => r['Direction'] = 'Combined');
    }

    // 3. Unified Vehicle Category
    const categoryMap = buildCategoryMap();
    const rawCatKey = findKey(df[0] || {}, ['Vehicle Category', 'Vehicle_Category', 'Type']);
    
    if (rawCatKey) {
        df.forEach(row => {
            row["Vehicle Category"] = normalizeCategory(row[rawCatKey], categoryMap);
        });
    }

    // 4. Axle Parsing & Weight Conversion
    df.forEach(row => {
        const axleConfig = parseAxleConfig(row["Axle_Configuration"]);
        row["Axle_Config_Normalized"] = axleConfig;

        let gross = 0.0;
        const axleLoads: { [key: string]: number } = {};
        ["Front1", "Rear1", "Rear2", "Rear3", "Rear4", "Rear5"].forEach(ax => {
            const kg = parseDoubleSafe(row[`${ax}_Kg`]);
            const kn = parseDoubleSafe(row[`${ax}_KN`]);
            const fullKn = computeFullKn(kg, kn);
            axleLoads[`${ax}_FullKN`] = fullKn;
            gross += fullKn;
        });
        Object.assign(row, axleLoads);
        row['GrossLoad_FullKN'] = gross;
    });

    // 5. Legal Limits
    const legalLimitLookup = new Map<string, number>();
    if (legalRows.length > 0) {
        legalRows.forEach(row => {
            const config = parseAxleConfig(row["Axle_Config_Normalized"]);
            const limit = parseDoubleSafe(row["Legal_Limit_KN"]);
            if (config) {
                legalLimitLookup.set(config, limit);
            }
        });
    }

    df.forEach(row => {
        const axleConfig = row["Axle_Config_Normalized"] as string;
        const gross = row['GrossLoad_FullKN'] as number;
        const legalLimit = legalLimitLookup.get(axleConfig);
        if (legalLimit !== undefined) {
            row['Legal_Limit_KN'] = legalLimit;
            row['Overloaded'] = gross > legalLimit ? 'Yes' : 'No';
        } else {
            row['Legal_Limit_KN'] = null;
            row['Overloaded'] = null;
        }
    });

    // 6. VDF Computation
    df.forEach(row => {
        const vdf = computeVdf(
            row.Axle_Config_Normalized as string,
            row.Front1_FullKN as number, row.Rear1_FullKN as number,
            row.Rear2_FullKN as number, row.Rear3_FullKN as number,
            row.Rear4_FullKN as number, row.Rear5_FullKN as number
        );
        row['VDF'] = vdf !== null ? parseFloat(vdf.toFixed(3)) : '';
    });

    const dfc = df.filter(r => r['VDF'] !== '' && r['VDF'] !== null);
    
    // Even if no valid VDF calculated (wrong axle configs?), we return structured empty data to avoid crashes
    if (dfc.length === 0) {
        console.warn("No valid VDF rows calculated. Check axle configuration formats.");
        // Proceeding with empty arrays implies no charts, but prevents runtime errors
    }

    // PART 2: VDF Summary Tables
    const directions = [...new Set(dfc.map(r => r["Direction"]).filter(Boolean) as string[])];
    const vdfSheets: VdfSheet[] = [];
    const vdfLookup = new Map<string, number>();

    const groupBy = <T extends RowData,>(arr: T[], keys: string[]) => arr.reduce((storage, item) => {
        const groupKey = keys.map(k => item[k] || '').join('|||');
        storage[groupKey] = storage[groupKey] || [];
        storage[groupKey].push(item);
        return storage;
    }, {} as Record<string, T[]>);

    directions.forEach(dir => {
        const s = dfc.filter(r => r["Direction"] === dir);
        if (s.length === 0) return;

        // Table 1
        const t1Groups = groupBy(s, ["Vehicle Category", "Vehicle_Type", "Axle_Config_Normalized"]);
        const t1Data = Object.values(t1Groups).map(rows => {
            const { "Vehicle Category": vc, "Vehicle_Type": vt, "Axle_Config_Normalized": ac } = rows[0];
            const avgVdf = rows.reduce((sum, r) => sum + parseDoubleSafe(r['VDF']), 0) / rows.length;
            return { 'Vehicle Category': vc, 'Vehicle Type': vt, 'Axle Configuration': ac, 'Count': rows.length, 'Avg_VDF': parseFloat(avgVdf.toFixed(3)) };
        });

        // Table 2
        const t2Groups = groupBy(t1Data, ['Vehicle Type']);
        const t2Data = Object.entries(t2Groups).map(([vt, rows]) => {
            const sumCount = rows.reduce((sum, r) => sum + (r['Count'] as number), 0);
            const simpleMeanAvgVdf = rows.reduce((sum, r) => sum + (r['Avg_VDF'] as number), 0) / rows.length;
            return { 'Vehicle Type': vt, 'Count': sumCount, 'Avg_VDF': parseFloat(simpleMeanAvgVdf.toFixed(3)) };
        });

        // Table 3
        const t3Groups = groupBy(t1Data, ['Vehicle Category']);
        const t3Data = Object.entries(t3Groups).map(([vc, rows]) => {
            const sumCount = rows.reduce((sum, r) => sum + (r['Count'] as number), 0);
            const simpleMeanAvgVdf = rows.reduce((sum, r) => sum + (r['Avg_VDF'] as number), 0) / rows.length;
            const avg = parseFloat(simpleMeanAvgVdf.toFixed(3));
            vdfLookup.set(`${dir}|||${vc}`, avg);
            // Fallback: if only "Combined" direction exists, also map it to generic lookups if needed?
            // But MSA logic matches on direction, so it should be consistent.
            return { 'Vehicle Category': vc, 'Count': sumCount, 'Avg_VDF': avg };
        });

        vdfSheets.push({
            name: `VDF_${shortDirCode(dir)}`,
            tables: [
                { title: `Table 1: Avg VDF by Category, Type, Axle (Dir: ${dir})`, data: t1Data },
                { title: `Table 2: Avg VDF by Vehicle Type (Dir: ${dir})`, data: t2Data },
                { title: `Table 3: Avg VDF by Vehicle Category (Dir: ${dir})`, data: t3Data },
            ]
        });
    });

    // PART 3: MSA Engine
    // Robust check for empty or undefined traffic data
    if (!trafficRows || trafficRows.length === 0) {
        return { analyzedData: dfc, vdfSheets, msaSheets: [] };
    }
    
    const traffic_df = trafficRows.map(r => ({ ...r }));
    
    // Ensure we can identify the vehicle category column safely
    const trafficVehicleCategoryKey = findKey(traffic_df[0], ['Vehicle Category', 'Vehicle_Category']);
    
    if (!trafficVehicleCategoryKey) {
        return { analyzedData: dfc, vdfSheets, msaSheets: [] };
    }

    traffic_df.forEach(r => { r[trafficVehicleCategoryKey] = normalizeCategory(r[trafficVehicleCategoryKey], categoryMap); });

    const vehicleOrder = [...new Set(traffic_df.map(r => String(r[trafficVehicleCategoryKey]).trim()))];
    
    // Handle missing Direction in Traffic sheet
    const trafficDirectionKey = findKey(traffic_df[0], ['Direction', 'Dir', 'Side']);
    if (trafficDirectionKey) {
        traffic_df.forEach(r => r['Direction'] = r[trafficDirectionKey]);
    } else {
        // If VDF data was "Combined", we expect Traffic to be "Combined" too effectively.
        // Or we just label it Combined.
        traffic_df.forEach(r => r['Direction'] = 'Combined');
    }

    const trafficDirections = [...new Set(traffic_df.map(r => r['Direction']).filter(Boolean) as string[])];
    const msaSheets: MsaSheet[] = [];

    trafficDirections.forEach(dir => {
        const subsetTraffic = traffic_df.filter(r => r['Direction'] === dir);
        if (subsetTraffic.length === 0) return;

        const baseYearKey = findKey(subsetTraffic[0], ['Base_Year', 'Base Year']);
        const baseYear = baseYearKey ? parseInt(String(subsetTraffic[0][baseYearKey]), 10) : new Date().getFullYear();

        const aadtKey = findKey(subsetTraffic[0], ["Base_Year_AADT", "AADT"])!;
        const growthKey = findKey(subsetTraffic[0], ["Growth_Rate_%", "Growth_Rate", "Growth Rate %", "Growth Rate"])!;
        const ldfKey = findKey(subsetTraffic[0], ["Lane Distribution Factor", "LDF", "Lane_Distribution_Factor"])!;

        const msaRows: RowData[] = [];
        for (let i = 0; i <= PROJECTION_YEARS; i++) {
            const row: RowData = { 'Index': i === 0 ? 'Base Year' : i, 'Year': baseYear + i };
            let yearTotalMsa = 0;
            vehicleOrder.forEach(v => {
                const vehicleData = subsetTraffic.find(r => String(r[trafficVehicleCategoryKey]) === v);
                const A0 = vehicleData ? parseDoubleSafe(vehicleData[aadtKey]) : 0;
                const g = vehicleData ? parseDoubleSafe(vehicleData[growthKey]) : 0;
                let L = vehicleData ? parseDoubleSafe(vehicleData[ldfKey]) : 0;
                if (L > 2) L /= 100.0;
                
                // Lookup VDF. If exact match fails, try fallback if directions don't match perfectly?
                // For now, strict matching relies on 'Combined' === 'Combined'
                const V = vdfLookup.get(`${dir}|||${v}`) || vdfLookup.get(`Combined|||${v}`) || 0.0;
                
                const projAadt = A0 * Math.pow(1 + g / 100.0, i);
                const msaV = projAadt * 365.0 * L * V / 1_000_000.0;
                row[`${v}_AADT`] = projAadt;
                row[`${v}_MSA`] = msaV;
                yearTotalMsa += msaV;
            });
            row['Year_Wise_MSA'] = yearTotalMsa;
            msaRows.push(row);
        }

        let cumulativeMsa = 0;
        msaRows.forEach(row => {
            cumulativeMsa += row['Year_Wise_MSA'] as number;
            row['Cumulative_MSA'] = cumulativeMsa;
        });

        const paramRows: RowData[] = ['VDF', 'AADT', 'LDF', 'Growth_Rate_%'].map(pName => {
            const row: RowData = { Parameter: pName };
            vehicleOrder.forEach(v => {
                const vehicleData = subsetTraffic.find(r => String(r[trafficVehicleCategoryKey]).trim() === v);
                if (pName === 'VDF') row[v] = parseFloat((vdfLookup.get(`${dir}|||${v}`) || vdfLookup.get(`Combined|||${v}`) || 0).toFixed(6));
                if (pName === 'AADT') row[v] = vehicleData ? parseDoubleSafe(vehicleData[aadtKey]) : 0;
                if (pName === 'LDF') {
                    let ldf = vehicleData ? parseDoubleSafe(vehicleData[ldfKey]) : 0;
                    if (ldf > 2) ldf /= 100.0;
                    row[v] = ldf;
                }
                if (pName === 'Growth_Rate_%') row[v] = vehicleData ? parseDoubleSafe(vehicleData[growthKey]) : 0;
            });
            return row;
        });

        msaSheets.push({ name: `MSA_${shortDirCode(dir)}`, direction: dir, vehicleOrder, params: paramRows, data: msaRows, baseYear });
    });

    return { analyzedData: dfc, vdfSheets, msaSheets };
};

export const convertCalcOutputToSheets = (output: CalculationOutput): Sheet[] => {
    const sheets: Sheet[] = [];

    // Analyzed Data Sheet
    if (output.analyzedData.length > 0) {
        sheets.push({ name: 'Analyzed_Data', data: output.analyzedData });
    }

    // VDF Sheets
    output.vdfSheets.forEach(vdfSheet => {
        let sheetData: RowData[] = [];
        vdfSheet.tables.forEach((table, index) => {
            if(index > 0) sheetData.push({}); // Blank row separator

            if (table.data.length > 0) {
                 sheetData.push({ [Object.keys(table.data[0])[0]]: `--- ${table.title} ---` });
                 sheetData = sheetData.concat(table.data);
            } else {
                 sheetData.push({ Title: `--- ${table.title} ---`, Data: "(No data)" });
            }
        });
        if (sheetData.length > 0) {
             sheets.push({ name: vdfSheet.name, data: sheetData });
        }
    });
    
    // MSA Sheets (requires complex layout)
    output.msaSheets.forEach(msaSheet => {
        const aoa: (string | number | null)[][] = [];
        
        // Block 1: Vehicle header
        aoa.push(['Vehicle Category', ...msaSheet.vehicleOrder]);
        
        // Block 2: Parameters
        msaSheet.params.forEach(paramRow => {
            const row: (string | number)[] = [paramRow.Parameter as string];
            msaSheet.vehicleOrder.forEach(v => {
                row.push(paramRow[v] as number);
            });
            aoa.push(row);
        });
        
        // Blank separator row
        aoa.push([]);

        // Block 3: Main projection header
        const mainHeader = ["Year/Vehicle Category", "Year"];
        msaSheet.vehicleOrder.forEach(v => mainHeader.push(`${v} AADT`));
        msaSheet.vehicleOrder.forEach(v => mainHeader.push(`${v} MSA`));
        mainHeader.push("Year Wise MSA", "Cumulative MSA");
        aoa.push(mainHeader);

        // Block 3: Data rows
        msaSheet.data.forEach(dataRow => {
            const row: (string|number)[] = [dataRow.Index as string, dataRow.Year as number];
            msaSheet.vehicleOrder.forEach(v => row.push(Math.round(dataRow[`${v}_AADT`] as number)));
            msaSheet.vehicleOrder.forEach(v => row.push(parseFloat((dataRow[`${v}_MSA`] as number).toFixed(3))));
            row.push(parseFloat((dataRow.Year_Wise_MSA as number).toFixed(3)));
            row.push(parseFloat((dataRow.Cumulative_MSA as number).toFixed(3)));
            aoa.push(row);
        });

        // The 'aoa' is stored in the 'data' field, which is now allowed by the Sheet type.
        sheets.push({ name: msaSheet.name, data: aoa });
    });

    return sheets;
};
