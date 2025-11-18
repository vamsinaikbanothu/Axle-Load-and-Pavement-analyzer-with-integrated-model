
import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { LoadingIcon, CloseIcon, AnalyzeIcon, CopyIcon, CheckIcon } from './Icons';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportContent: string;
  isLoading: boolean;
}

const ReportModal: React.FC<ReportModalProps> = ({ isOpen, onClose, reportContent, isLoading }) => {
  const [isCopied, setIsCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = async () => {
      try {
          await navigator.clipboard.writeText(reportContent);
          setIsCopied(true);
          setTimeout(() => setIsCopied(false), 2000);
      } catch (err) {
          console.error('Failed to copy text: ', err);
      }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex justify-center items-center p-4">
      <div className="bg-gray-900 rounded-2xl shadow-2xl w-full max-w-5xl h-[90vh] flex flex-col border border-teal-500/30 overflow-hidden animate-fade-in">
        
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 bg-gray-800/50 border-b border-gray-700">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-teal-500/10 rounded-lg">
                <AnalyzeIcon className="text-teal-400 w-6 h-6"/>
            </div>
            <h2 className="text-xl font-bold text-gray-100 tracking-tight">AI Engineering Report</h2>
          </div>
          <div className="flex items-center space-x-3">
            {!isLoading && reportContent && (
                <button 
                    onClick={handleCopy}
                    className={`flex items-center px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 border ${isCopied ? 'bg-green-500/10 border-green-500/50 text-green-400' : 'bg-gray-700 hover:bg-gray-600 border-gray-600 text-gray-300 hover:text-white'}`}
                    title="Copy to clipboard"
                >
                    {isCopied ? <CheckIcon /> : <CopyIcon />}
                    <span className="ml-2">{isCopied ? 'Copied!' : 'Copy'}</span>
                </button>
            )}
            <button 
                onClick={onClose} 
                className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-full transition-colors"
                aria-label="Close"
            >
                <CloseIcon />
            </button>
          </div>
        </header>

        {/* Content */}
        <div className="flex-grow p-8 overflow-y-auto custom-scrollbar bg-gradient-to-br from-gray-900 to-gray-800">
          {isLoading ? (
            <div className="flex flex-col justify-center items-center h-full space-y-6">
              <div className="relative">
                  <div className="absolute inset-0 bg-teal-500 blur-xl opacity-20 rounded-full animate-pulse"></div>
                  <LoadingIcon />
              </div>
              <div className="text-center space-y-2">
                  <p className="text-xl font-semibold text-gray-200">Analyzing Axle Load Data...</p>
                  <p className="text-sm text-gray-400">Calculating VDF statistics, projecting MSA, and generating insights.</p>
              </div>
            </div>
          ) : (
            <div className="prose prose-invert max-w-none 
                prose-headings:text-gray-100 prose-headings:font-bold prose-h2:text-2xl prose-h2:border-b prose-h2:border-gray-700 prose-h2:pb-2 prose-h2:mt-8 prose-h2:mb-4
                prose-h3:text-lg prose-h3:text-teal-400 prose-h3:mt-6 prose-h3:uppercase prose-h3:tracking-wide
                prose-p:text-gray-300 prose-p:leading-relaxed prose-p:my-3
                prose-strong:text-white prose-strong:font-bold
                prose-ul:my-4 prose-li:my-1
                prose-hr:border-gray-700 prose-hr:my-8
            ">
                <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    components={{
                        // Custom Table Styling for "proper cell wise division"
                        table: ({node, ...props}) => (
                            <div className="overflow-x-auto my-6 rounded-lg border border-gray-700 shadow-lg">
                                <table className="min-w-full divide-y divide-gray-700 bg-gray-800/50" {...props} />
                            </div>
                        ),
                        thead: ({node, ...props}) => <thead className="bg-gray-800" {...props} />,
                        tbody: ({node, ...props}) => <tbody className="divide-y divide-gray-700 bg-gray-900/40" {...props} />,
                        tr: ({node, ...props}) => <tr className="hover:bg-gray-700/30 transition-colors" {...props} />,
                        th: ({node, ...props}) => <th className="px-6 py-3 text-left text-xs font-bold text-teal-300 uppercase tracking-wider border-r border-gray-700/50 last:border-r-0" {...props} />,
                        td: ({node, ...props}) => <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300 border-r border-gray-700/50 last:border-r-0 font-mono" {...props} />,
                        
                        // Custom Blockquote for "visual engagement"
                        blockquote: ({node, ...props}) => (
                            <blockquote className="border-l-4 border-teal-500 pl-4 italic bg-gray-800/30 py-2 pr-4 rounded-r-lg my-4 text-gray-300" {...props} />
                        ),
                    }}
                >
                  {reportContent}
                </ReactMarkdown>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReportModal;
