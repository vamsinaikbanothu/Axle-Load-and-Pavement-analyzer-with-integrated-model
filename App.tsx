
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Chat } from "@google/genai";
import { WorkbookData, Sheet } from './types';
import { readExcelFile, writeExcelFile } from './services/fileService';
import { processVdfMsa, convertCalcOutputToSheets } from './services/calculator';
import { generateAutomatedReport, createChatSession } from './services/geminiService';
import FileUpload from './components/FileUpload';
import SheetPreview from './components/SheetPreview';
import Chatbot from './components/Chatbot';
import ReportModal from './components/ReportModal';
import { LoadingIcon, DownloadIcon, AnalyzeIcon, ProcessIcon, ChatIcon, StopIcon, TrashIcon } from './components/Icons';

const App: React.FC = () => {
    const [inputWorkbook, setInputWorkbook] = useState<WorkbookData | null>(null);
    const [outputWorkbook, setOutputWorkbook] = useState<WorkbookData | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isProcessing, setIsProcessing] = useState<boolean>(false);
    const [isGeneratingReport, setIsGeneratingReport] = useState<boolean>(false);
    const [isChatVisible, setIsChatVisible] = useState<boolean>(false);

    const [report, setReport] = useState<string>('');
    const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

    const [chatSession, setChatSession] = useState<Chat | null>(null);
    const [error, setError] = useState<string | null>(null);
    
    // Ref to track if the current operation is active.
    // Incrementing this ID effectively "cancels" previous async callbacks.
    const operationIdRef = useRef<number>(0);

    useEffect(() => {
        if (inputWorkbook) {
            try {
                // Initialize chat immediately with input data, even before processing
                const session = createChatSession(inputWorkbook, outputWorkbook);
                setChatSession(session);
            } catch (e) {
                console.error("Failed to create chat session:", e);
                setError(e instanceof Error ? e.message : "An unknown error occurred initializing chat.");
            }
        }
    }, [inputWorkbook, outputWorkbook]);

    const handleStop = useCallback(() => {
        // Increment operation ID to invalidate pending async results
        operationIdRef.current += 1;
        
        // Reset loading states immediately
        setIsLoading(false);
        setIsProcessing(false);
        setIsGeneratingReport(false);
        setError("Process stopped by user.");
    }, []);

    const handleReset = useCallback(() => {
        handleStop();
        setInputWorkbook(null);
        setOutputWorkbook(null);
        setReport('');
        setIsReportModalOpen(false);
        setChatSession(null);
        setIsChatVisible(false);
        setError(null);
    }, [handleStop]);

    const handleFileUpload = async (file: File) => {
        const currentOpId = ++operationIdRef.current;
        setIsLoading(true);
        setError(null);
        setInputWorkbook(null);
        setOutputWorkbook(null);
        setChatSession(null);
        setIsChatVisible(false);
        try {
            const data = await readExcelFile(file);
            if (operationIdRef.current === currentOpId) {
                setInputWorkbook(data);
            }
        } catch (err) {
            if (operationIdRef.current === currentOpId) {
                setError(err instanceof Error ? `Failed to read file: ${err.message}` : 'An unknown error occurred during file processing.');
                console.error(err);
            }
        } finally {
            if (operationIdRef.current === currentOpId) {
                setIsLoading(false);
            }
        }
    };

    const handleProcessData = useCallback(() => {
        if (!inputWorkbook) {
            setError('Input file not loaded. Please upload an Excel file.');
            return;
        }
        const currentOpId = ++operationIdRef.current;
        setIsProcessing(true);
        setError(null);
        setOutputWorkbook(null);

        // Find sheets by keywords in their names for robustness.
        const findSheetByName = (keywords: string[]): Sheet | undefined => {
            return inputWorkbook.sheets.find(sheet => {
                const sheetNameLower = sheet.name.toLowerCase();
                return keywords.some(keyword => sheetNameLower.includes(keyword));
            });
        };

        const rawDataSheet = findSheetByName(['raw']);
        const trafficDataSheet = findSheetByName(['traffic']);
        const legalDataSheet = findSheetByName(['legal']) || { name: 'dummy_legal', data: [] };

        if (!rawDataSheet) {
            setError("Processing failed: Could not find a sheet for 'Raw Data'. Please ensure your file has a sheet with 'raw' in its name.");
            setIsProcessing(false);
            return;
        }

        if (!trafficDataSheet) {
            setError("Processing failed: Could not find a sheet for 'Traffic Data'. Please ensure your file has a sheet with 'traffic' in its name.");
            setIsProcessing(false);
            return;
        }

        setTimeout(() => { // Allow UI to update before blocking thread
            if (operationIdRef.current !== currentOpId) return;
            
            try {
                const calculationOutput = processVdfMsa(rawDataSheet.data, trafficDataSheet.data, legalDataSheet.data);
                
                // Check again after calculation before updating state
                if (operationIdRef.current !== currentOpId) return;

                const outputSheets = convertCalcOutputToSheets(calculationOutput);
                setOutputWorkbook({
                    fileName: `Processed_${inputWorkbook.fileName}`,
                    sheets: outputSheets,
                });
            } catch (err) {
                if (operationIdRef.current === currentOpId) {
                    setError(err instanceof Error ? `Calculation error: ${err.message}` : 'An unknown error occurred during calculations.');
                    console.error(err);
                }
            } finally {
                if (operationIdRef.current === currentOpId) {
                    setIsProcessing(false);
                }
            }
        }, 50);
    }, [inputWorkbook]);

    const handleDownloadOutput = useCallback(() => {
        if (outputWorkbook) {
            writeExcelFile(outputWorkbook);
        }
    }, [outputWorkbook]);
    
    const handleAnalyze = async () => {
        if (!inputWorkbook) return;
        const currentOpId = ++operationIdRef.current;
        setIsGeneratingReport(true);
        setReport('');
        setIsReportModalOpen(true);
        try {
            const generatedReport = await generateAutomatedReport(inputWorkbook, outputWorkbook);
            if (operationIdRef.current === currentOpId) {
                setReport(generatedReport);
            }
        } catch (err) {
            if (operationIdRef.current === currentOpId) {
                setReport(err instanceof Error ? `Error generating report: ${err.message}` : "An unknown error occurred.");
            }
        } finally {
            if (operationIdRef.current === currentOpId) {
                setIsGeneratingReport(false);
            }
        }
    };

    const isWorking = isLoading || isProcessing || isGeneratingReport;

    return (
        <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col p-4 md:p-6 lg:p-8 font-sans">
            <header className="mb-6 relative">
                <div className="flex flex-col items-center justify-center">
                    <h1 className="text-4xl md:text-5xl font-extrabold text-center bg-clip-text text-transparent bg-gradient-to-r from-teal-400 to-blue-500">
                        Axle Load & Pavement Analysis AI
                    </h1>
                    <p className="text-center text-gray-400 mt-2 text-lg">
                        Upload your axle load data, process it, and unlock AI-driven engineering insights.
                    </p>
                    
                    {/* Global Controls */}
                    <div className="mt-4 flex items-center gap-4">
                        {isWorking && (
                            <button
                                onClick={handleStop}
                                className="flex items-center px-4 py-2 bg-red-600/90 hover:bg-red-500 text-white rounded-full font-bold text-sm shadow-lg transition-transform transform hover:scale-105 animate-pulse"
                            >
                                <StopIcon className="w-4 h-4 mr-2" />
                                Stop Process
                            </button>
                        )}
                        {(inputWorkbook || outputWorkbook || isWorking) && (
                            <button
                                onClick={handleReset}
                                className="flex items-center px-4 py-2 bg-gray-700 hover:bg-orange-600 text-gray-200 hover:text-white rounded-full font-bold text-sm shadow transition-colors duration-300"
                            >
                                <TrashIcon className="w-4 h-4 mr-2" />
                                Reset App
                            </button>
                        )}
                    </div>
                </div>
            </header>

            {error && (
                <div className="bg-red-900/50 border border-red-600 text-white px-4 py-3 rounded-lg relative my-4 animate-fade-in" role="alert">
                    <strong className="font-bold">Error: </strong>
                    <span className="block sm:inline">{error}</span>
                </div>
            )}
            
            <main className="flex-grow grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Input Section */}
                <div className="bg-gray-800 rounded-xl shadow-2xl p-6 flex flex-col border border-gray-700">
                    <h2 className="text-2xl font-bold mb-4 text-teal-400 border-b-2 border-teal-500 pb-2">Input Data</h2>
                    <FileUpload onFileUpload={handleFileUpload} disabled={isWorking} />
                    {isLoading && <div className="flex justify-center items-center mt-4"><LoadingIcon /><p className="ml-2">Reading File...</p></div>}
                    {inputWorkbook && (
                        <>
                           <button
                                onClick={handleProcessData}
                                disabled={isProcessing || !inputWorkbook}
                                className="mt-6 w-full flex items-center justify-center bg-teal-600 hover:bg-teal-500 disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-lg transition duration-300 transform hover:scale-105"
                           >
                                {isProcessing ? <LoadingIcon /> : <ProcessIcon />}
                                <span className="ml-2">{isProcessing ? 'Processing Data...' : 'Process Data'}</span>
                           </button>
                           <div className="mt-4 flex-grow flex flex-col">
                               <SheetPreview workbook={inputWorkbook} />
                           </div>
                        </>
                    )}
                </div>

                {/* Output Section */}
                <div className="bg-gray-800 rounded-xl shadow-2xl p-6 flex flex-col border border-gray-700">
                     <h2 className="text-2xl font-bold mb-4 text-blue-400 border-b-2 border-blue-500 pb-2">Output & Analysis</h2>
                    {isProcessing && <div className="flex justify-center items-center h-full"><LoadingIcon /><p className="ml-2">Calculating VDF & MSA...</p></div>}
                    {!isProcessing && !outputWorkbook && (
                        <div className="flex flex-col justify-center items-center h-full text-gray-500">
                            <ProcessIcon className="w-16 h-16 mb-4" />
                            <p className="text-lg">Output will appear here after processing.</p>
                        </div>
                    )}
                    {outputWorkbook && (
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                                <button
                                    onClick={handleDownloadOutput}
                                    className="w-full flex items-center justify-center bg-green-600 hover:bg-green-500 text-white font-bold py-3 px-4 rounded-lg transition duration-300 transform hover:scale-105"
                                >
                                    <DownloadIcon />
                                    <span className="ml-2">Download Excel</span>
                                </button>
                                <button
                                    onClick={handleAnalyze}
                                    disabled={isGeneratingReport}
                                    className="w-full flex items-center justify-center bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 text-white font-bold py-3 px-4 rounded-lg transition duration-300 transform hover:scale-105"
                                >
                                    {isGeneratingReport ? <LoadingIcon /> : <AnalyzeIcon />}
                                    <span className="ml-2">{isGeneratingReport ? 'Analyzing...' : 'Generate AI Report'}</span>
                                </button>
                            </div>
                            
                            <div className="flex-grow flex flex-col mt-4">
                                <SheetPreview workbook={outputWorkbook} />
                            </div>
                        </>
                    )}
                </div>
            </main>

            {chatSession && (
                <button 
                    onClick={() => setIsChatVisible(!isChatVisible)}
                    className="fixed bottom-6 right-6 bg-purple-600 hover:bg-purple-500 text-white rounded-full p-4 shadow-lg transition-transform transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-purple-400 z-50"
                    aria-label="Toggle Chatbot"
                >
                    <ChatIcon />
                </button>
            )}

            {isChatVisible && chatSession && (
                <div className="fixed bottom-24 right-6 w-full max-w-lg h-3/4 max-h-[70vh] z-40">
                     <Chatbot
                        chatSession={chatSession}
                        onClose={() => setIsChatVisible(false)}
                    />
                </div>
            )}
            
            <ReportModal
                isOpen={isReportModalOpen}
                onClose={() => setIsReportModalOpen(false)}
                reportContent={report}
                isLoading={isGeneratingReport}
            />
        </div>
    );
};

export default App;
