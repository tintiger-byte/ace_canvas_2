import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import { Sparkles, Send, Mic, PenTool, Loader2 } from 'lucide-react';
import { performOCR } from '../services/aiService';

export const DescriptionInput = ({ 
  value, 
  onChange, 
  onSubmit, 
  loading 
}: { 
  value: string; 
  onChange: (val: string) => void; 
  onSubmit: () => void;
  loading: boolean;
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Voice Recognition (Web Speech API)
  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('이 브라우저는 음성 인식을 지원하지 않습니다.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'ko-KR';
    recognition.onstart = () => setIsRecording(true);
    recognition.onend = () => setIsRecording(false);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      onChange(value + ' ' + transcript);
    };
    recognition.start();
  };

  // OCR (Handwriting)
  const handleOCR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result as string;
      const text = await performOCR(base64);
      if (text) onChange(value + ' ' + text);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="작품의 색감, 형태, 분위기 등을 자세히 적어주세요..."
          className="w-full h-48 p-6 rounded-3xl border-2 border-gray-100 focus:border-indigo-500 outline-none transition-all bg-gray-50 resize-none font-medium text-lg shadow-inner"
        />
        <div className="absolute bottom-4 right-4 flex gap-2">
          <button
            onClick={startVoice}
            className={`p-3 rounded-full transition-all ${isRecording ? 'bg-rose-500 text-white animate-pulse' : 'bg-white text-gray-400 hover:text-indigo-600 shadow-md'}`}
            title="음성 인식"
          >
            <Mic size={20} />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="p-3 rounded-full bg-white text-gray-400 hover:text-indigo-600 shadow-md transition-all"
            title="손글씨 인식 (OCR)"
          >
            <PenTool size={20} />
          </button>
          <input type="file" ref={fileInputRef} onChange={handleOCR} className="hidden" accept="image/*" />
        </div>
      </div>

      <button
        onClick={onSubmit}
        disabled={loading || !value.trim()}
        className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black text-xl shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all flex items-center justify-center gap-3 disabled:opacity-50"
      >
        {loading ? <Loader2 className="animate-spin" /> : <Sparkles />}
        제출하기
      </button>
    </div>
  );
};
