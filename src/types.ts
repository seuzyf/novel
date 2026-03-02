export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface OutlinePoint {
  description: string;
  lengthPercentage: number;
  focus: string;
  technique: string;
}

export interface ChapterOutline {
  chapterNumber: number;
  title: string;
  roleInArc: string;
  foreshadowing: string;
  points: OutlinePoint[];
}

export interface ChapterContent {
  chapterNumber: number;
  title: string;
  content: string;
}

export interface FinalReview {
  summary: string;
  scores: {
    dimension: string;
    score: number;
    reason: string;
  }[];
}

export type AppStage = 'brainstorming' | 'outline' | 'detailed_outline' | 'generating' | 'finished';
