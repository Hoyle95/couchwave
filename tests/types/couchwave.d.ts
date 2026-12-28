// ---------- What the things Couchwave passes around look like, for tests/types/check.js ----------
type Status = 'waiting' | 'downloading' | 'ready' | 'failed';
interface Song {
  id: number; url: string; title: string; by: string; status: Status;
  channel?: string; duration?: number; error?: string | null; tries?: number; retryAt?: number | null;
  out?: string | null; file?: string | null; audio?: string | null; gain?: number; upload?: string;
}
interface Played { url: string; title: string; by: string; t: number; channel?: string; duration?: number; likedBy?: string[]; }
interface LogEntry { t: number; by: string; text: string; id?: number | string; undo?: number; }
interface ChatMessage { t: number; by: string; text: string; gif?: object; }
interface PlaylistJob { id: string; link: string; who: string; }
interface Reaction { id: number; t: number; e: string; [more: string]: unknown; }
interface Found { id: string; url?: string; title: string; duration: number; channel?: string; live?: boolean; playlist?: string; }
type Page = import('http').ServerResponse & { auth?: string; who?: string; late?: boolean; sent?: { revs: Record<string, string>; lists: Record<string, string[]> } };
interface Room {
  HISTORY_MAX: number; UNDO_MS: number; nextId: number;
  queue: Song[]; current: Song | null; startedAt: number; paused: boolean; pausedAt: number; pausedBy: string;
  log: LogEntry[]; chat: ChatMessage[]; history: Played[]; colors: Record<string, string>; faces: Record<string, string>;
  playlistJobs: PlaylistJob[]; newestTold: string; reactions: any[]; reactId: number;
  logRev: number; chatRev: number; historyRev: number;
  trash: Map<number, { item: Song; index: number; t: number; by: string }>;
  skipVotes: Set<string>; removeVotes: Map<number, Set<string>>;
  seen: Record<string, number>; here: Set<string>; closed: Record<string, number>; wasHere: Record<string, number> | null;
  listeners: Set<Page>; dj: any; dirty: boolean; savedAt: number; saveFailed: string | null;
  trashed(): Song[]; save(changed?: boolean): void; forget(isThem: (name: string) => boolean): void;
  nudge(): void; tell(event: string, data: object): void;
  addChat(by: string, text: string, gif?: object): void; addLog(by: string, text: string, id?: number | string, t?: number): LogEntry;
  logLook(who: string, text: string): void;
}
type Program = import('child_process').ChildProcessWithoutNullStreams & { ownGroup?: boolean; timedOut?: boolean };
interface Job {
  item: Song; out: string; over: boolean; busy: boolean;
  run(name: string, args: string[], limit: number, options?: object): Program; whenOver(fn: () => void): void; end(): void;
}
interface Site {
  key: string; name: string; says?: string; color?: string; plays: string; logo: string; reads?: string; nothing?: string;
  hosts?: string[]; same?: any[][]; links?: { link: RegExp; reads: string }[];
  isShort?(link: string): boolean; fullLink?(link: string): Promise<string | null>; title?(url: string): string;
  search?: { reads?: string; target?(q: string, n: number): string; page?(q: string): string; ask?(q: string, n: number): string; read?(answer: any): Partial<Found>[]; skip?(song: { duration: number }): boolean };
}
declare function theRoom(): Room;
declare module 'http' {
  interface IncomingMessage { failed?(err: Error): void; tooBig?(): void; }
}
