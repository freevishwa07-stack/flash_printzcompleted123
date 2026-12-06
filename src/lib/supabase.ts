import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export const STORAGE_BUCKET = 'product-images';

export function sanitizeFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'upload';
}

export async function uploadStorageFile(
  file: Blob,
  objectPath: string,
  contentType?: string
): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }

  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(objectPath, file, {
    upsert: true,
    contentType: contentType || (file instanceof File ? file.type : 'image/webp'),
    cacheControl: '3600',
  });

  if (error) {
    throw new Error(error.message || 'Failed to upload file to Supabase Storage.');
  }

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath);
  if (!data?.publicUrl || data.publicUrl.startsWith('blob:')) {
    throw new Error('Invalid storage public URL returned.');
  }

  return data.publicUrl;
}
