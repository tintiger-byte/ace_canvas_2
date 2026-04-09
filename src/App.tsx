/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  doc, 
  setDoc, 
  onSnapshot, 
  updateDoc, 
  query, 
  where, 
  getDocs, 
  addDoc, 
  serverTimestamp,
  increment,
  getDoc
} from 'firebase/firestore';
import { signInAnonymously, onAuthStateChanged, User } from 'firebase/auth';
import { db, auth } from './lib/firebase';
import { Game, Player, Round, Description, GameStatus, RoundStatus } from './types';
import { getAIFeedback, generateArtworkImage } from './services/aiService';
import { cn } from './lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Palette, 
  Users, 
  Play, 
  Plus, 
  ArrowRight, 
  CheckCircle2, 
  Trophy, 
  MessageSquare, 
  Image as ImageIcon,
  QrCode,
  LogOut,
  Sparkles,
  Vote,
  ChevronRight,
  Loader2,
  User as UserIcon
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

// --- Components ---

const Button = ({ 
  children, 
  onClick, 
  variant = 'primary', 
  className, 
  disabled,
  loading,
  size = 'md'
}: { 
  children: React.ReactNode; 
  onClick?: () => void; 
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'; 
  className?: string;
  disabled?: boolean;
  loading?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) => {
  const variants = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-200',
    secondary: 'bg-amber-500 text-white hover:bg-amber-600 shadow-lg shadow-amber-200',
    outline: 'border-2 border-indigo-600 text-indigo-600 hover:bg-indigo-50',
    ghost: 'text-gray-600 hover:bg-gray-100',
    danger: 'bg-rose-500 text-white hover:bg-rose-600 shadow-lg shadow-rose-200'
  };

  const sizes = {
    sm: 'px-4 py-2 text-sm',
    md: 'px-6 py-3',
    lg: 'px-8 py-4 text-lg'
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'rounded-xl font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
};

const Card = ({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) => (
  <div 
    onClick={onClick}
    className={cn('bg-white rounded-3xl p-8 shadow-xl border border-gray-100', className)}
  >
    {children}
  </div>
);

const Input = ({ 
  label, 
  value, 
  onChange, 
  placeholder, 
  type = 'text',
  className 
}: { 
  label?: string; 
  value: string; 
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; 
  placeholder?: string;
  type?: string;
  className?: string;
}) => (
  <div className={cn('space-y-2', className)}>
    {label && <label className="text-sm font-bold text-gray-700 uppercase tracking-wider">{label}</label>}
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className="w-full px-4 py-3 rounded-xl border-2 border-gray-100 focus:border-indigo-500 focus:ring-0 outline-none transition-all bg-gray-50"
    />
  </div>
);

import { HallOfFame } from './components/HallOfFame';
import { TeacherAuth } from './components/TeacherAuth';
import { DescriptionInput } from './components/DescriptionInput';
import { uploadAndOptimize } from './services/aiService';

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [teacherProfile, setTeacherProfile] = useState<any>(null);
  const [view, setView] = useState<'home' | 'teacher-auth' | 'teacher-dashboard' | 'teacher-lobby' | 'student-login' | 'game' | 'hall-of-fame'>('home');
  const [game, setGame] = useState<Game | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentRound, setCurrentRound] = useState<Round | null>(null);
  const [descriptions, setDescriptions] = useState<Description[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [joinCode, setJoinCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [artworkUrl, setArtworkUrl] = useState('');
  const [artworkTitle, setArtworkTitle] = useState('');
  const [artworkArtist, setArtworkArtist] = useState('');
  const [totalRounds, setTotalRounds] = useState(3);
  const [descriptionText, setDescriptionText] = useState('');
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [timer, setTimer] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && !u.isAnonymous) {
        const docSnap = await getDoc(doc(db, 'teachers', u.uid));
        if (docSnap.exists()) {
          setTeacherProfile(docSnap.data());
        }
      }
    });
    return unsub;
  }, []);

  // Timer logic
  useEffect(() => {
    if (!game?.id || !player?.isTeacher || game.status !== 'active' || timer <= 0) return;
    
    const interval = setInterval(async () => {
      const newTime = timer - 1;
      setTimer(newTime);
      if (newTime <= 0) {
        clearInterval(interval);
        await nextPhase();
      } else if (newTime % 5 === 0) {
        await updateDoc(doc(db, 'games', game.id), { timer: newTime });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [timer, game?.id, game?.status, player?.isTeacher]);

  // Sync timer for students
  useEffect(() => {
    if (!game?.id || player?.isTeacher) return;
    setTimer(game.timer || 0);
  }, [game?.timer, player?.isTeacher]);

  // Listen to game updates
  useEffect(() => {
    if (!game?.id) return;
    const unsub = onSnapshot(doc(db, 'games', game.id), (doc) => {
      if (doc.exists()) setGame({ id: doc.id, ...doc.data() } as Game);
    });
    return unsub;
  }, [game?.id]);

  // Listen to players
  useEffect(() => {
    if (!game?.id) return;
    const q = query(collection(db, 'games', game.id, 'players'));
    const unsub = onSnapshot(q, (snapshot) => {
      setPlayers(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Player)));
    });
    return unsub;
  }, [game?.id]);

  // Listen to current round
  useEffect(() => {
    if (!game?.id || game.status === 'lobby') return;
    const unsub = onSnapshot(doc(db, 'games', game.id, 'rounds', game.currentRound.toString()), (doc) => {
      if (doc.exists()) setCurrentRound({ id: doc.id, ...doc.data() } as Round);
    });
    return unsub;
  }, [game?.id, game?.currentRound, game?.status]);

  // Listen to descriptions
  useEffect(() => {
    if (!game?.id || !currentRound?.id) return;
    const q = query(collection(db, 'games', game.id, 'rounds', game.currentRound.toString(), 'descriptions'));
    const unsub = onSnapshot(q, (snapshot) => {
      setDescriptions(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Description)));
    });
    return unsub;
  }, [game?.id, currentRound?.id, game?.currentRound]);

  // --- Actions ---

  const createGame = async () => {
    if (!user || user.isAnonymous) {
      setView('teacher-auth');
      return;
    }
    setLoading(true);
    try {
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      const gameData: Partial<Game> = {
        teacherId: user.uid,
        joinCode: code,
        status: 'lobby',
        currentRound: 1,
        totalRounds: totalRounds,
        artworkUrl: artworkUrl,
        artworkTitle: artworkTitle,
        artworkArtist: artworkArtist,
        timer: 120, // Default 2 mins
        createdAt: serverTimestamp()
      };
      const gameRef = doc(collection(db, 'games'));
      await setDoc(gameRef, gameData);
      
      const teacherPlayer: Partial<Player> = {
        gameId: gameRef.id,
        name: teacherProfile?.name || 'Teacher',
        score: 0,
        isTeacher: true
      };
      await setDoc(doc(db, 'games', gameRef.id, 'players', user.uid), teacherPlayer);
      
      setGame({ id: gameRef.id, ...gameData } as Game);
      setPlayer({ id: user.uid, ...teacherPlayer } as Player);
      setView('teacher-lobby');
    } catch (err) {
      setError('Failed to create game');
    } finally {
      setLoading(false);
    }
  };

  const joinGame = async () => {
    if (!joinCode || !playerName) return;
    setLoading(true);
    try {
      // Student login is just nickname, but we use anonymous auth to get a UID
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const cred = await signInAnonymously(auth);
        currentUser = cred.user;
      }

      const q = query(collection(db, 'games'), where('joinCode', '==', joinCode.toUpperCase()), where('status', '==', 'lobby'));
      const snapshot = await getDocs(q);
      if (snapshot.empty) {
        setError('게임을 찾을 수 없거나 이미 시작되었습니다.');
        return;
      }
      const gameDoc = snapshot.docs[0];
      const gameData = { id: gameDoc.id, ...gameDoc.data() } as Game;
      
      const playerData: Partial<Player> = {
        gameId: gameDoc.id,
        name: playerName,
        score: 0,
        isTeacher: false
      };
      await setDoc(doc(db, 'games', gameDoc.id, 'players', currentUser.uid), playerData);
      
      setGame(gameData);
      setPlayer({ id: currentUser.uid, ...playerData } as Player);
      setView('game');
    } catch (err) {
      setError('게임 입장에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    const url = await uploadAndOptimize(file);
    if (url) setArtworkUrl(url);
    setLoading(false);
  };

  const startGame = async () => {
    if (!game) return;
    setLoading(true);
    try {
      const roundData: Partial<Round> = {
        gameId: game.id,
        roundNumber: 1,
        artworkUrl: game.artworkUrl,
        status: 'describing'
      };
      await setDoc(doc(db, 'games', game.id, 'rounds', '1'), roundData);
      await updateDoc(doc(db, 'games', game.id), { status: 'active', timer: 120 });
      setTimer(120);
      setView('game');
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Check for join code in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) {
      setJoinCode(code.toUpperCase());
      setView('student-join');
    }
  }, []);

  const submitDescription = async () => {
    if (!game || !player || !descriptionText || !currentRound) return;
    setIsSubmitting(true);
    try {
      // Get AI Feedback first
      const feedback = await getAIFeedback(descriptionText, "A classical or modern artwork provided by the teacher.");
      setAiFeedback(feedback);

      const descData: Partial<Description> = {
        roundId: currentRound.id,
        gameId: game.id,
        playerId: player.id,
        playerName: player.name,
        text: descriptionText,
        aiFeedback: feedback,
        votes: 0,
        createdAt: serverTimestamp()
      };
      await addDoc(collection(db, 'games', game.id, 'rounds', game.currentRound.toString(), 'descriptions'), descData);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const voteForDescription = async (descId: string) => {
    if (!game || !player) return;
    try {
      await updateDoc(doc(db, 'games', game.id, 'rounds', game.currentRound.toString(), 'descriptions', descId), {
        votes: increment(1)
      });
      // In a real app, we'd track if user already voted
    } catch (err) {
      console.error(err);
    }
  };

  const nextPhase = async () => {
    if (!game || !currentRound) return;
    setLoading(true);
    try {
      const roundRef = doc(db, 'games', game.id, 'rounds', game.currentRound.toString());
      if (currentRound.status === 'describing') {
        await updateDoc(roundRef, { status: 'voting' });
      } else if (currentRound.status === 'voting') {
        // Find winner but don't generate image yet
        const sorted = [...descriptions].sort((a, b) => b.votes - a.votes);
        const winner = sorted[0];
        await updateDoc(roundRef, { 
          status: 'results',
          winningDescriptionId: winner?.id || null
        });
      } else if (currentRound.status === 'results') {
        if (game.currentRound < game.totalRounds) {
          const nextRound = game.currentRound + 1;
          // In a real app, teacher might upload a new image for each round
          // For now, we'll use the same or a placeholder
          const nextArtwork = artworkUrl; 
          await setDoc(doc(db, 'games', game.id, 'rounds', nextRound.toString()), {
            gameId: game.id,
            roundNumber: nextRound,
            artworkUrl: nextArtwork,
            status: 'describing'
          });
          await updateDoc(doc(db, 'games', game.id), { 
            currentRound: nextRound,
            artworkUrl: nextArtwork,
            timer: 120 // Reset timer
          });
          setTimer(120);
        } else {
          await updateDoc(doc(db, 'games', game.id), { status: 'finished' });
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const generateWinnerImage = async () => {
    if (!game || !currentRound || !currentRound.winningDescriptionId) return;
    setLoading(true);
    try {
      const winner = descriptions.find(d => d.id === currentRound.winningDescriptionId);
      if (winner) {
        const genImage = await generateArtworkImage(winner.text);
        await updateDoc(doc(db, 'games', game.id, 'rounds', game.currentRound.toString(), 'descriptions', winner.id), {
          generatedImageUrl: genImage
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const addToHallOfFame = async () => {
    if (!game || !currentRound || !currentRound.winningDescriptionId) return;
    setLoading(true);
    try {
      const winner = descriptions.find(d => d.id === currentRound.winningDescriptionId);
      if (winner && winner.generatedImageUrl) {
        await addDoc(collection(db, 'hallOfFame'), {
          artworkUrl: currentRound.artworkUrl,
          generatedImageUrl: winner.generatedImageUrl,
          description: winner.text,
          playerName: winner.playerName,
          votes: winner.votes,
          createdAt: serverTimestamp()
        });
        alert('명예의 전당에 등록되었습니다!');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // --- Views ---

  const renderHome = () => (
    <div className="min-h-screen bg-indigo-50 flex flex-col p-6">
      <header className="max-w-7xl mx-auto w-full flex justify-between items-center py-8">
        <div className="flex items-center gap-3">
          <Palette className="text-indigo-600 w-10 h-10" />
          <h1 className="text-4xl font-black text-indigo-900 tracking-tight">ACE CANVAS</h1>
        </div>
        <div className="flex gap-4">
          <Button variant="ghost" onClick={() => setView('hall-of-fame')}>
            <Trophy size={18} /> 명예의 전당
          </Button>
          {!user || user.isAnonymous ? (
            <Button variant="outline" onClick={() => setView('teacher-auth')}>
              교사 회원가입
            </Button>
          ) : (
            <div className="flex items-center gap-3 bg-white px-4 py-2 rounded-xl border border-gray-100 shadow-sm">
              <UserIcon size={18} className="text-indigo-600" />
              <span className="font-bold text-gray-700">{teacherProfile?.name} 선생님</span>
              <Button variant="ghost" size="sm" onClick={() => auth.signOut()}>
                <LogOut size={16} />
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-4xl w-full grid md:grid-cols-2 gap-8"
        >
          <Card className="flex flex-col items-center text-center space-y-6 border-t-8 border-indigo-600 hover:scale-105 transition-transform">
            <div className="w-20 h-20 bg-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600">
              <Palette size={40} />
            </div>
            <h2 className="text-3xl font-black text-gray-900">교사용</h2>
            <p className="text-gray-600">새로운 미술 감상 수업을 개설하고 학생들을 초대하세요.</p>
            <Button onClick={() => setView(user && !user.isAnonymous ? 'teacher-dashboard' : 'teacher-auth')} className="w-full">
              수업 시작하기 <Play size={18} />
            </Button>
          </Card>

          <Card className="flex flex-col items-center text-center space-y-6 border-t-8 border-amber-500 hover:scale-105 transition-transform">
            <div className="w-20 h-20 bg-amber-100 rounded-2xl flex items-center justify-center text-amber-600">
              <Users size={40} />
            </div>
            <h2 className="text-3xl font-black text-gray-900">학생용</h2>
            <p className="text-gray-600">교사로부터 받은 코드를 입력하여 게임에 참여하세요.</p>
            <Button onClick={() => setView('student-login')} variant="secondary" className="w-full">
              게임 참여하기 <ArrowRight size={18} />
            </Button>
          </Card>
        </motion.div>
      </main>
    </div>
  );

  const renderTeacherDashboard = () => (
    <div className="min-h-screen bg-indigo-50 flex items-center justify-center p-6">
      <Card className="max-w-xl w-full space-y-8">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => setView('home')} className="p-2 px-2">
            <ArrowRight className="rotate-180" />
          </Button>
          <h2 className="text-2xl font-black">수업 세션 생성</h2>
        </div>

        <div className="space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <Input 
                label="작품 제목" 
                value={artworkTitle} 
                onChange={(e) => setArtworkTitle(e.target.value)} 
                placeholder="예: 별이 빛나는 밤"
              />
              <Input 
                label="작가" 
                value={artworkArtist} 
                onChange={(e) => setArtworkArtist(e.target.value)} 
                placeholder="예: 빈센트 반 고흐"
              />
              <Input 
                label="라운드 수" 
                type="number"
                value={totalRounds.toString()} 
                onChange={(e) => setTotalRounds(parseInt(e.target.value))} 
              />
            </div>
            <div className="space-y-4">
              <label className="text-sm font-bold text-gray-700 uppercase tracking-wider">명화 업로드</label>
              <div 
                onClick={() => document.getElementById('artwork-upload')?.click()}
                className="aspect-square rounded-2xl border-4 border-dashed border-gray-200 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50 transition-all overflow-hidden relative"
              >
                {artworkUrl ? (
                  <img src={artworkUrl} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <>
                    <ImageIcon size={48} className="text-gray-300 mb-2" />
                    <p className="text-xs font-bold text-gray-400">이미지 클릭하여 업로드</p>
                  </>
                )}
                {loading && (
                  <div className="absolute inset-0 bg-white/60 flex items-center justify-center">
                    <Loader2 className="animate-spin text-indigo-600" />
                  </div>
                )}
              </div>
              <input type="file" id="artwork-upload" className="hidden" accept="image/*" onChange={handleImageUpload} />
            </div>
          </div>

          <Button onClick={createGame} loading={loading} className="w-full py-4 text-xl" disabled={!artworkUrl || !artworkTitle}>
            게임 세션 생성 <Plus size={24} />
          </Button>
        </div>
      </Card>
    </div>
  );

  const renderTeacherLobby = () => (
    <div className="min-h-screen bg-indigo-50 flex flex-col items-center justify-center p-6 gap-8">
      <div className="text-center space-y-2">
        <h1 className="text-5xl font-black text-indigo-900 tracking-tight">ACE CANVAS</h1>
        <p className="text-indigo-600 font-bold uppercase tracking-widest">Waiting for students...</p>
      </div>

      <div className="grid md:grid-cols-2 gap-8 max-w-5xl w-full">
        <Card className="flex flex-col items-center justify-center space-y-6">
          <div className="text-center">
            <p className="text-sm font-bold text-gray-500 uppercase">접속 코드</p>
            <p className="text-7xl font-black text-indigo-600 tracking-tighter">{game?.joinCode}</p>
          </div>
          <div className="p-4 bg-white border-4 border-indigo-600 rounded-3xl">
            <QRCodeSVG value={`${window.location.origin}?code=${game?.joinCode}`} size={200} />
          </div>
        </Card>

        <Card className="flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xl font-bold flex items-center gap-2">
              <Users className="text-indigo-600" /> 참여 학생 ({players.filter(p => !p.isTeacher).length})
            </h3>
            <Button onClick={startGame} disabled={players.length < 2} loading={loading}>
              게임 시작 <Play size={18} fill="currentColor" />
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-3 max-h-[400px] pr-2">
            {players.filter(p => !p.isTeacher).map(p => (
              <motion.div 
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                key={p.id} 
                className="flex items-center gap-3 p-4 bg-gray-50 rounded-2xl border border-gray-100"
              >
                <div className="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 font-bold">
                  {p.name[0]}
                </div>
                <span className="font-bold text-gray-700">{p.name}</span>
                <CheckCircle2 className="ml-auto text-green-500" size={20} />
              </motion.div>
            ))}
            {players.filter(p => !p.isTeacher).length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-gray-400 space-y-2">
                <Loader2 className="animate-spin" />
                <p>학생들이 입장하기를 기다리고 있습니다...</p>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );

  const renderTeacherAuthView = () => (
    <div className="min-h-screen bg-indigo-50 flex items-center justify-center p-6">
      <Card className="max-w-md w-full relative">
        <Button variant="ghost" onClick={() => setView('home')} className="absolute top-4 left-4 p-2 px-2">
          <ArrowRight className="rotate-180" />
        </Button>
        <TeacherAuth onAuthSuccess={() => setView('teacher-dashboard')} />
      </Card>
    </div>
  );

  const renderHallOfFameView = () => (
    <div className="min-h-screen bg-amber-50 p-6 md:p-12">
      <div className="max-w-7xl mx-auto space-y-8">
        <Button variant="ghost" onClick={() => setView('home')} className="p-2 px-4">
          <ArrowRight className="rotate-180" /> 메인으로 돌아가기
        </Button>
        <HallOfFame />
      </div>
    </div>
  );

  const renderStudentLogin = () => (
    <div className="min-h-screen bg-amber-50 flex items-center justify-center p-6">
      <Card className="max-w-md w-full space-y-8">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => setView('home')} className="p-2 px-2">
            <ArrowRight className="rotate-180" />
          </Button>
          <h2 className="text-2xl font-black">게임 입장</h2>
        </div>

        <div className="space-y-6">
          <Input 
            label="접속 코드" 
            value={joinCode} 
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())} 
            placeholder="ABCDEF"
          />
          <Input 
            label="닉네임" 
            value={playerName} 
            onChange={(e) => setPlayerName(e.target.value)} 
            placeholder="멋진 학생"
          />
          
          {error && <p className="text-rose-500 text-sm font-bold">{error}</p>}

          <Button onClick={joinGame} loading={loading} variant="secondary" className="w-full">
            입장하기 <ChevronRight size={18} />
          </Button>
        </div>
      </Card>
    </div>
  );

  const renderGame = () => {
    if (!game || !currentRound) return null;

    const isTeacher = player?.isTeacher;
    const hasSubmitted = descriptions.some(d => d.playerId === player?.id);
    const winningDesc = descriptions.find(d => d.id === currentRound.winningDescriptionId);

    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <div className="bg-indigo-600 text-white px-3 py-1 rounded-lg font-black text-sm">
              ROUND {game.currentRound}/{game.totalRounds}
            </div>
            <div className={cn(
              "flex items-center gap-2 px-4 py-1 rounded-full font-black text-sm transition-colors",
              timer < 30 ? "bg-rose-100 text-rose-600 animate-pulse" : "bg-gray-100 text-gray-600"
            )}>
              {Math.floor(timer / 60)}:{(timer % 60).toString().padStart(2, '0')}
            </div>
          </div>
          
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2 text-gray-600 font-bold">
              <Users size={18} /> {players.length}
            </div>
            {isTeacher && (
              <Button onClick={nextPhase} loading={loading} size="sm" className="py-2">
                {currentRound.status === 'describing' ? '투표 시작' : 
                 currentRound.status === 'voting' ? '결과 보기' : '다음 라운드'}
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl mx-auto w-full grid lg:grid-cols-12 gap-8">
          {/* Left Side: Artwork */}
          <div className="lg:col-span-7 space-y-6">
            <Card className="p-4 overflow-hidden relative">
              <div className="relative aspect-video rounded-2xl overflow-hidden bg-gray-100 group">
                <img 
                  src={currentRound.artworkUrl} 
                  alt="Artwork" 
                  className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-105" 
                />
                <div className="absolute top-4 left-4 bg-black/50 backdrop-blur-md text-white px-4 py-2 rounded-full text-xs font-bold uppercase tracking-widest">
                  Original Artwork
                </div>
              </div>
              <div className="mt-4 flex justify-between items-end">
                <div>
                  <h3 className="text-xl font-black text-gray-900">{game.artworkTitle}</h3>
                  <p className="text-gray-500 font-bold">{game.artworkArtist}</p>
                </div>
              </div>
            </Card>

            {currentRound.status === 'results' && winningDesc?.generatedImageUrl && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="grid md:grid-cols-2 gap-4"
              >
                <div className="space-y-2">
                  <p className="text-xs font-bold text-gray-500 uppercase text-center">AI Generated Image</p>
                  <div className="aspect-square rounded-2xl overflow-hidden border-4 border-indigo-600 shadow-2xl">
                    <img src={winningDesc.generatedImageUrl} alt="AI Generated" className="w-full h-full object-cover" />
                  </div>
                </div>
                <div className="bg-indigo-600 text-white p-6 rounded-3xl flex flex-col justify-center space-y-4">
                  <div className="flex items-center gap-2">
                    <Trophy className="text-amber-400" />
                    <span className="font-black text-xl">BEST DESCRIPTION</span>
                  </div>
                  <p className="text-lg italic leading-relaxed">"{winningDesc.text}"</p>
                  <div className="pt-4 border-t border-white/20">
                    <p className="text-sm opacity-80">Writer: <span className="font-bold">{winningDesc.playerName}</span></p>
                  </div>
                </div>
              </motion.div>
            )}
          </div>

          {/* Right Side: Interaction */}
          <div className="lg:col-span-5 space-y-6">
            <AnimatePresence mode="wait">
              {currentRound.status === 'describing' && (
                <motion.div 
                  key="describing"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <Card className="space-y-6">
                    <div className="flex items-center gap-3 text-indigo-600">
                      <MessageSquare />
                      <h3 className="text-xl font-bold">작품 묘사하기</h3>
                    </div>
                    <p className="text-gray-600 text-sm">
                      작품을 자세히 관찰하고 글로 표현해보세요. 구체적으로 묘사할수록 더 정확한 AI 이미지가 생성됩니다.
                    </p>
                    
                    {!isTeacher && !hasSubmitted ? (
                      <DescriptionInput 
                        value={descriptionText}
                        onChange={setDescriptionText}
                        onSubmit={submitDescription}
                        loading={isSubmitting}
                      />
                    ) : (
                      <div className="p-8 bg-green-50 rounded-3xl border-2 border-green-100 text-center space-y-4">
                        <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto">
                          <CheckCircle2 size={32} />
                        </div>
                        <h4 className="text-xl font-bold text-green-800">제출 완료!</h4>
                        <p className="text-green-700 text-sm">다른 친구들의 제출을 기다리고 있습니다.</p>
                        
                        {aiFeedback && (
                          <motion.div 
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="mt-6 p-4 bg-white rounded-2xl border border-green-200 text-left relative"
                          >
                            <Sparkles className="absolute -top-3 -right-3 text-amber-500 bg-white rounded-full p-1 shadow-sm" />
                            <p className="text-xs font-bold text-indigo-600 uppercase mb-1">AI Feedback</p>
                            <p className="text-gray-700 italic">"{aiFeedback}"</p>
                          </motion.div>
                        )}
                      </div>
                    )}
                  </Card>

                  <Card className="p-6">
                    <h4 className="text-sm font-bold text-gray-500 uppercase mb-4">제출 현황 ({descriptions.length}/{players.filter(p => !p.isTeacher).length})</h4>
                    <div className="flex flex-wrap gap-2">
                      {players.filter(p => !p.isTeacher).map(p => {
                        const submitted = descriptions.some(d => d.playerId === p.id);
                        return (
                          <div 
                            key={p.id} 
                            className={cn(
                              "w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                              submitted ? "bg-green-500 text-white" : "bg-gray-200 text-gray-500"
                            )}
                          >
                            {p.name[0]}
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                </motion.div>
              )}

              {currentRound.status === 'voting' && (
                <motion.div 
                  key="voting"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-2xl font-black text-gray-900 flex items-center gap-3">
                      <Vote className="text-amber-500" /> 최고의 묘사 투표
                    </h3>
                  </div>

                  <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
                    {descriptions.map((d, idx) => (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.1 }}
                        key={d.id}
                      >
                        <Card className="p-6 hover:border-amber-400 transition-colors cursor-pointer group relative overflow-hidden" onClick={() => voteForDescription(d.id)}>
                          <div className="absolute top-0 right-0 p-2 bg-amber-50 text-amber-600 font-bold text-xs opacity-0 group-hover:opacity-100 transition-opacity">
                            CLICK TO VOTE
                          </div>
                          <p className="text-gray-800 font-medium leading-relaxed mb-4">"{d.text}"</p>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">Description #{idx + 1}</span>
                            <div className="flex items-center gap-2 text-amber-600 font-bold">
                              <Vote size={18} /> {d.votes}
                            </div>
                          </div>
                        </Card>
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}

              {currentRound.status === 'results' && (
                <motion.div 
                  key="results"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="space-y-6"
                >
                  <Card className="p-8 text-center space-y-6">
                    <div className="w-20 h-20 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                      <Trophy size={40} />
                    </div>
                    <h3 className="text-3xl font-black">라운드 종료!</h3>
                    
                    {isTeacher && !winningDesc?.generatedImageUrl && (
                      <div className="p-6 bg-indigo-50 rounded-3xl border-2 border-indigo-100 space-y-4">
                        <p className="text-indigo-900 font-bold">우수작으로 AI 이미지를 생성할까요?</p>
                        <Button onClick={generateWinnerImage} loading={loading} className="w-full">
                          AI 이미지 생성하기 <Sparkles size={18} />
                        </Button>
                      </div>
                    )}

                    {isTeacher && winningDesc?.generatedImageUrl && (
                      <Button onClick={addToHallOfFame} variant="outline" className="w-full">
                        명예의 전당에 등록 <Trophy size={18} />
                      </Button>
                    )}

                    <div className="pt-6 border-t border-gray-100">
                      <h4 className="text-sm font-bold text-gray-400 uppercase mb-4">전체 순위</h4>
                      <div className="space-y-3">
                        {descriptions.sort((a, b) => b.votes - a.votes).map((d, i) => (
                          <div key={d.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                            <div className="flex items-center gap-3">
                              <span className={cn(
                                "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold",
                                i === 0 ? "bg-amber-500 text-white" : "bg-gray-200 text-gray-600"
                              )}>{i + 1}</span>
                              <span className="font-bold text-gray-700">{d.playerName}</span>
                            </div>
                            <span className="font-bold text-indigo-600">{d.votes} votes</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>
      </div>
    );
  };

  return (
    <div className="font-sans text-gray-900">
      {view === 'home' && renderHome()}
      {view === 'teacher-auth' && renderTeacherAuthView()}
      {view === 'teacher-dashboard' && renderTeacherDashboard()}
      {view === 'teacher-lobby' && renderTeacherLobby()}
      {view === 'student-login' && renderStudentLogin()}
      {view === 'game' && renderGame()}
      {view === 'hall-of-fame' && renderHallOfFameView()}
      
      {/* Global Error Toast */}
      <AnimatePresence>
        {error && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 bg-rose-600 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 z-50"
          >
            <span className="font-bold">{error}</span>
            <button onClick={() => setError(null)} className="hover:opacity-70">✕</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
