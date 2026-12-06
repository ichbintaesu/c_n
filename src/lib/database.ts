import type { AdminArticle } from './types.ts';

export type IngestionRun = {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'completed' | 'partial' | 'failed';
  collected: number;
  generated: number;
  failed: number;
  checkpoint_at: string | null;
};

export type IngestionSource = {
  external_id: string;
  origin_url: string;
  title: string;
  published_at: string;
  status: 'pending' | 'completed' | 'failed' | 'skipped';
  attempts: number;
  last_error: string | null;
  article_id: string | null;
};

type ArticleInsert = Omit<AdminArticle, 'id' | 'updated_at'> & { id?: string; updated_at?: string };
type RunInsert = Omit<IngestionRun, 'id' | 'started_at'> & { id?: string; started_at?: string };

export interface Database {
  public: {
    Tables: {
      articles: {
        Row: AdminArticle;
        Insert: ArticleInsert;
        Update: Partial<AdminArticle>;
        Relationships: [];
      };
      admins: {
        Row: { user_id: string };
        Insert: { user_id: string };
        Update: { user_id?: string };
        Relationships: [];
      };
      ingestion_runs: {
        Row: IngestionRun;
        Insert: RunInsert;
        Update: Partial<IngestionRun>;
        Relationships: [];
      };
      ingestion_sources: {
        Row: IngestionSource;
        Insert: IngestionSource;
        Update: Partial<IngestionSource>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      acquire_ingestion_lease: { Args: { p_token: string; p_scheduled: boolean }; Returns: boolean };
      release_ingestion_lease: { Args: { p_token: string }; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
