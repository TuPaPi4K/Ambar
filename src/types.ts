export type WritingMode = 'tecnico' | 'literal' | 'ejecutivo';

export type NavTab = 'grabar' | 'historial' | 'exportar' | 'ajustes-ia' | 'usuarios';

export type UserRole = 'admin' | 'usuario';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
  createdAt: string;
}

export interface LogEntry {
  id: number;
  entryDate: string;
  title: string;
  hours: number;
  activities: string[];
  technologies: string[];
  keyLearning: string;
  rawTranscript: string;
  writingMode: WritingMode;
  createdAt: string;
  updatedAt: string;
}

export interface DraftEntry {
  entryDate: string;
  title: string;
  hours: number;
  activities: string[];
  technologies: string[];
  keyLearning: string;
  rawTranscript: string;
  writingMode: WritingMode;
}

export interface AISettings {
  mode: WritingMode;
  saveRawTranscript: boolean;
  detectTechnologies: boolean;
  customPrompt: string;
  goalHours: number;
  trackHours: boolean;
  studentName: string;
  companyName: string;
  theme: 'dark' | 'light';
}

export interface InternshipStats {
  totalHours: number;
  totalDays: number;
  goalHours: number;
  percentage: number;
}
