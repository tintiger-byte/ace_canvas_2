export type GameStatus = 'lobby' | 'active' | 'finished';
export type RoundStatus = 'describing' | 'voting' | 'results';

export interface Teacher {
  id: string;
  email: string;
  name: string;
  createdAt: any;
}

export interface Game {
  id: string;
  teacherId: string;
  joinCode: string;
  status: GameStatus;
  currentRound: number;
  totalRounds: number;
  artworkUrl: string;
  artworkTitle?: string;
  artworkArtist?: string;
  timer?: number;
  createdAt: any;
}

export interface Player {
  id: string;
  gameId: string;
  name: string;
  score: number;
  isTeacher: boolean;
}

export interface Round {
  id: string;
  gameId: string;
  roundNumber: number;
  artworkUrl: string;
  status: RoundStatus;
  winningDescriptionId?: string;
}

export interface Description {
  id: string;
  roundId: string;
  gameId: string;
  playerId: string;
  playerName: string;
  text: string;
  aiFeedback?: string;
  generatedImageUrl?: string;
  votes: number;
  createdAt: any;
}

export interface HallOfFameEntry {
  id: string;
  artworkUrl: string;
  generatedImageUrl: string;
  description: string;
  playerName: string;
  votes: number;
  createdAt: any;
}
