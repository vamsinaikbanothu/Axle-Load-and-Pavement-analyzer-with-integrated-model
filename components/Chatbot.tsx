import React, { useState, useEffect, useRef } from 'react';
import { Chat } from '@google/genai';
import { SendIcon, LoadingIcon, UserIcon, BotIcon, CloseIcon } from './Icons';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';


interface ChatbotProps {
    chatSession: Chat;
    onClose: () => void;
}

interface Message {
    sender: 'user' | 'bot';
    text: string;
}

const Chatbot: React.FC<ChatbotProps> = ({ chatSession, onClose }) => {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [isThinking, setIsThinking] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(scrollToBottom, [messages]);
    
    useEffect(() => {
        setMessages([{sender: 'bot', text: "Hello! Ask me anything about your analyzed data."}]);
    }, [chatSession]);

    const handleSend = async () => {
        if (!input.trim() || isThinking) return;
        const userMessage: Message = { sender: 'user', text: input };
        setMessages(prev => [...prev, userMessage]);
        setInput('');
        setIsThinking(true);

        try {
            const result = await chatSession.sendMessageStream({ message: input });
            let botResponse = '';
            for await (const chunk of result) {
                botResponse += chunk.text;
                setMessages(prev => {
                    const lastMessage = prev[prev.length - 1];
                    if (lastMessage.sender === 'bot') {
                        return [...prev.slice(0, -1), { sender: 'bot', text: botResponse }];
                    }
                    return [...prev, { sender: 'bot', text: botResponse }];
                });
            }
        } catch (error) {
            console.error('Chat error:', error);
            const errorMessage = error instanceof Error ? error.message : "Sorry, I encountered an error.";
            setMessages(prev => [...prev, { sender: 'bot', text: `Error: ${errorMessage}` }]);
        } finally {
            setIsThinking(false);
        }
    };
    
    const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            handleSend();
        }
    }

    return (
        <div className="flex flex-col h-full bg-gray-800 rounded-xl shadow-2xl border border-purple-500 overflow-hidden">
            <header className="flex items-center justify-between p-4 bg-gray-900/70 border-b border-purple-500">
                <h3 className="text-lg font-bold text-purple-300">Data Chatbot</h3>
                <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
                    <CloseIcon />
                </button>
            </header>

            <div className="flex-grow p-4 overflow-y-auto">
                {messages.map((msg, index) => (
                    <div key={index} className={`flex items-start gap-3 my-3 ${msg.sender === 'user' ? 'justify-end' : ''}`}>
                        {msg.sender === 'bot' && <BotIcon />}
                        <div className={`rounded-2xl px-4 py-2 max-w-sm md:max-w-md ${msg.sender === 'user' ? 'bg-blue-600 rounded-br-none' : 'bg-gray-700 rounded-bl-none'}`}>
                           <div className="prose prose-sm prose-invert text-white">
                             <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                           </div>
                        </div>
                        {msg.sender === 'user' && <UserIcon />}
                    </div>
                ))}
                {isThinking && (
                    <div className="flex items-start gap-3 my-3">
                        <BotIcon />
                        <div className="rounded-2xl px-4 py-2 bg-gray-700 rounded-bl-none flex items-center">
                            <LoadingIcon />
                        </div>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            <div className="p-4 border-t border-purple-500 bg-gray-900/70">
                <div className="flex items-center bg-gray-700 rounded-lg">
                    <input
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder="Ask about the data..."
                        className="flex-grow bg-transparent p-3 text-white focus:outline-none"
                        disabled={isThinking}
                    />
                    <button onClick={handleSend} disabled={isThinking || !input.trim()} className="p-3 text-purple-400 hover:text-purple-300 disabled:text-gray-500 disabled:cursor-not-allowed">
                        <SendIcon />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default Chatbot;