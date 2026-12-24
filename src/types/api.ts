export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
}

export interface UserPermissions {
  id?: number;
  is_superuser: boolean;
  group_id: number | null;
  perm_files_upload: boolean;
  perm_news_publish: boolean;
  perm_users_manage: boolean;
}

export interface UserPermissionFlags {
  perm_files_upload: boolean;
  perm_news_publish: boolean;
  perm_users_manage: boolean;
}

export interface UserGroup {
  id: number;
  name: string;
  perm_files_upload: boolean;
  perm_news_publish: boolean;
  perm_users_manage: boolean;
}

export interface AdminUserRecord {
  id: number;
  name: string;
  last_name: string;
  personal_photo: string | null;
  is_superuser: boolean;
  group_id: number | null;
  group: UserGroup | null;
  perm_files_upload: boolean;
  perm_news_publish: boolean;
  perm_users_manage: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface UpdateUserPayload {
  is_superuser?: boolean;
  group_id?: number | null;
  perm_files_upload?: boolean;
  perm_news_publish?: boolean;
  perm_users_manage?: boolean;
}

export interface CreateGroupPayload {
  name: string;
  perm_files_upload?: boolean;
  perm_news_publish?: boolean;
  perm_users_manage?: boolean;
}

export interface UpdateGroupPayload {
  name?: string;
  perm_files_upload?: boolean;
  perm_news_publish?: boolean;
  perm_users_manage?: boolean;
}

export interface FolderItem {
  id: string;
  name: string;
  parent_id: string | null;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

export interface FileItem {
  id: string;
  name: string;
  display_name?: string;
  folder_id: string | null;
  size?: number;
  size_bytes?: number;
  mime_type?: string | null;
  content_type?: string | null;
  sha256?: string | null;
  created_at?: string;
  updated_at?: string;
  uploaded_by?: string;
  uploaded_by_id?: string | null;
}

export interface FolderBreadcrumb {
  id: string | null;
  name: string;
}

export interface NewsTagItem {
  id: number;
  name: string;
}

export interface NewsVersionItem {
  id: number;
  name: string;
}

export interface NewsItem {
  id: string;
  title: string;
  body: string;
  is_published?: boolean;
  created_at?: string;
  updated_at?: string;
  author_name?: string;
  author_id?: string;
  tags: NewsTagItem[];
  version: NewsVersionItem | null;
}

export interface UserRecord {
  id: string;
  name?: string;
  email?: string;
  bitrix_id?: string;
  permissions?: Partial<UserPermissions>;
}

export interface ActivityRecord {
  id: string;
  user_id: string;
  user_name?: string;
  action: string;
  target?: string;
  details?: string;
  created_at: string;
}

export interface ActivityFilters {
  user_id: string;
  action: string;
  from: string;
  to: string;
}

export interface ChunkedUploadInitResponse {
  upload_id: string;
  chunk_size: number;
  total_chunks: number;
  uploaded_chunks?: number[];
  expires_at?: string;
}

export interface ChunkedUploadStatusResponse {
  upload_id: string;
  status: 'in_progress' | 'completed' | 'cancelled' | 'expired';
  filename?: string;
  size_bytes?: number;
  folder_id?: number | string | null;
  chunk_size: number;
  total_chunks: number;
  uploaded_chunks: number[];
  expires_at?: string;
}

export interface ChunkUploadResponse {
  chunk_index: number;
  size_bytes: number;
  uploaded_count: number;
  total_chunks: number;
}

export interface DownloadLinkResponse {
  url: string;
  expires_at?: string;
}
