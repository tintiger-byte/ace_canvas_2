import React, { useEffect, useState } from 'react';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { HallOfFameEntry } from '../types';
import { motion } from 'motion/react';
import { Trophy, User, MessageSquare, Image as ImageIcon } from 'lucide-react';

export const HallOfFame = () => {
  const [entries, setEntries] = useState<HallOfFameEntry[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'hallOfFame'), orderBy('createdAt', 'desc'), limit(20));
    return onSnapshot(q, (snapshot) => {
      setEntries(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as HallOfFameEntry)));
    });
  }, []);

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <Trophy className="text-amber-500 w-8 h-8" />
        <h2 className="text-3xl font-black text-gray-900">명예의 전당</h2>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {entries.map((entry, idx) => (
          <motion.div
            key={entry.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.1 }}
            className="bg-white rounded-3xl overflow-hidden shadow-xl border border-gray-100 group"
          >
            <div className="relative aspect-video">
              <img src={entry.generatedImageUrl} alt="Generated" className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-4">
                <p className="text-white text-sm text-center italic">"{entry.description}"</p>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-gray-600">
                  <User size={16} />
                  <span className="font-bold">{entry.playerName}</span>
                </div>
                <div className="bg-amber-100 text-amber-600 px-3 py-1 rounded-full text-xs font-black">
                  {entry.votes} VOTES
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-400">
                <ImageIcon size={14} />
                <span>원본 작품 기반 생성</span>
              </div>
            </div>
          </motion.div>
        ))}
        {entries.length === 0 && (
          <div className="col-span-full py-20 text-center text-gray-400">
            <Trophy size={48} className="mx-auto mb-4 opacity-20" />
            <p>아직 등록된 작품이 없습니다.</p>
          </div>
        )}
      </div>
    </div>
  );
};
