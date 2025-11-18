
import { GoogleGenAI, Chat } from "@google/genai";
import { WorkbookData } from '../types';

let ai: GoogleGenAI | null = null;

/**
 * Lazily initializes and returns the GoogleGenAI client.
 * This avoids top-level initialization errors by creating the client on first use
 * and ensures strict compliance with environment requirements.
 * @returns The initialized GoogleGenAI client.
 * @throws An error if the API key is missing or initialization fails.
 */
const getAiClient = (): GoogleGenAI => {
    if (ai) {
        return ai;
    }

    let apiKey: string | undefined;

    // Very defensive check for process.env to avoid ReferenceErrors in strict environments
    try {
        // Check for process variable existence before accessing it
        // @ts-ignore
        if (typeof process !== 'undefined' && process && process.env) {
            apiKey = process.env.API_KEY;
        }
    } catch (e) {
        // Ignore errors if process is not accessible
        console.warn("Could not access process.env");
    }

    if (!apiKey) {
        console.error("API_KEY environment variable not set. Gemini features will not work.");
        throw new Error("API key is not configured. Please ensure it is set up in the environment.");
    }

    try {
        ai = new GoogleGenAI({ apiKey });
        return ai;
    } catch (error) {
        console.error("Failed to initialize GoogleGenAI:", error);
        throw new Error("Could not initialize the Gemini AI client.");
    }
};


const REPORT_SYSTEM_PROMPT = `You are an expert Senior Highway & Pavement Engineer and Data Scientist. Your objective is to analyze the provided Excel data summary and generate a comprehensive, visually structured, and numerically powerful engineering report.

**STRICT FORMATTING RULES:**
1.  **Structure**: Use clear Markdown headings (## for Sections, ### for Subsections).
2.  **Tabular Data**: **ALWAYS** use Markdown tables for any numerical comparisons, statistical summaries, or data distributions. Do not list numbers in plain text if a table can represent them better.
3.  **Visuals**: Use emojis (e.g., ⚠️, ✅, 📈, 📉, 🛑) to highlight critical findings, warnings, or positive trends.
4.  **Emphasis**: Use **bold** text for key figures (VDF values, MSA totals, growth rates).
5.  **Separation**: Use horizontal rules (---) to clearly separate major sections.
6.  **Clarity**: Ensure proper line breaks between paragraphs and tables.

**REPORT CONTENT STRUCTURE:**

## 1. Executive Summary 📄
*   **Quick Stats**: A mini-table showing the most critical aggregated numbers (e.g., Max VDF, Total MSA, Dominant Vehicle Class).
*   **Key Finding**: One or two sentences summarizing the overall pavement load condition.

## 2. Data Quality & Overview 🔍
*   Briefly describe the input sheets.
*   Assess data quality (validity of axle loads, completeness).

## 3. Statistical Analysis & Distributions 📊
*   **VDF Analysis**: Provide a Markdown table comparing Average VDF across different Vehicle Categories and Directions.
*   **Axle Load Spectrum**: Discuss the distribution of loads (e.g., "80% of trucks are overloaded").
*   **Traffic Composition**: A table showing the percentage mix of vehicle types.

## 4. MSA Projection & Design Parameters 🏗️
*   **Projections**: A detailed table showing the projected Cumulative MSA for key horizon years (e.g., 5, 10, 15, 20, 30 years).
*   **Parameters**: Explicitly state the Growth Rate and LDF used.

## 5. Engineering Interpretation 🧠
This is the core section. Provide two distinct views:
### 👷 Engineer's Technical View
*   Discuss the implications of the calculated VDF. Is it high compared to standard IRC/AASHTO values?
*   Analyze the impact of overloading on the pavement crust thickness.
*   Specific recommendations for pavement design (e.g., "Requires modified bitumen due to high axle loads").

### 💼 Stakeholder's Simplified View
*   A plain English explanation for non-engineers.
*   What does this mean for maintenance costs?
*   What is the expected lifespan of the road?

## 6. Conclusion & Recommendations ✅
*   Bulleted list of final actionable steps.

Analyze the provided data summary and generate the report now.`;

const createDataSummary = (workbook: WorkbookData | null, outputWorkbook: WorkbookData | null): string => {
    let summary = "The user has provided an Excel file for axle load analysis. Here is a summary of the data structure and a preview of its content:\n\n";

    const processWorkbook = (wb: WorkbookData, type: 'Input' | 'Output') => {
        summary += `--- ${type} Data ---\nFilename: ${wb.fileName}\n`;
        wb.sheets.forEach(sheet => {
            summary += `Sheet Name: "${sheet.name}"\n`;
            if (sheet.data.length > 0) {
                const headers = Array.isArray(sheet.data[0]) 
                    ? "Custom Layout (Array of Arrays)" 
                    : Object.keys(sheet.data[0]).join(', ');
                
                summary += `Columns/Layout: [${headers}]\n`;
                
                // Provide more context for Output/Processed sheets to allow for better analysis
                // Especially for VDF and MSA sheets which contain the calculated results
                const previewRows = type === 'Output' ? 25 : 3; 
                summary += `Data Preview (first ${previewRows} rows):\n${JSON.stringify(sheet.data.slice(0, previewRows), null, 2)}\n\n`;
            } else {
                summary += `This sheet is empty.\n\n`;
            }
        });
    };

    if (workbook) {
        processWorkbook(workbook, 'Input');
    } else {
        summary += "No input data provided.\n";
    }

    if (outputWorkbook) {
        processWorkbook(outputWorkbook, 'Output');
    } else {
        summary += "No output data has been calculated yet.\n";
    }

    return summary;
};

export const generateAutomatedReport = async (workbook: WorkbookData | null, outputWorkbook: WorkbookData | null): Promise<string> => {
    try {
        const aiClient = getAiClient();
        if (!workbook) return "Cannot generate report: No input file has been loaded.";

        const dataSummary = createDataSummary(workbook, outputWorkbook);
        
        const response = await aiClient.models.generateContent({
            model: 'gemini-2.5-pro',
            contents: dataSummary,
            config: {
                systemInstruction: REPORT_SYSTEM_PROMPT
            }
        });

        return response.text;
    } catch (error) {
        console.error("Error generating report:", error);
        return error instanceof Error ? `An error occurred: ${error.message}` : "An unknown error occurred while generating the report.";
    }
};

export const createChatSession = (workbook: WorkbookData | null, outputWorkbook: WorkbookData | null): Chat => {
    const aiClient = getAiClient();
    
    const dataSummary = createDataSummary(workbook, outputWorkbook);
    const systemInstruction = `You are an expert data analyst specializing in highway and pavement engineering. The user has provided Excel data for axle load analysis. Your task is to answer the user's questions based *only* on the provided data context. Do not make up information. Be concise and helpful. Here is a summary of the data:\n\n${dataSummary}`;

    return aiClient.chats.create({
        model: 'gemini-2.5-flash',
        config: { systemInstruction }
    });
};
