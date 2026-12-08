export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
}

export interface UserPermissions {
  perm_files_upload: boolean;
  perm_news_publish: boolean;
  perm_users_manage: boolean;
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
  created_at?: string;
  updated_at?: string;
  uploaded_by?: string;
}

export interface FolderBreadcrumb {
  id: string | null;
  name: string;
}

export interface NewsItem {
  id: string;
  title: string;
  body: string;
  created_at?: string;
  updated_at?: string;
  author_name?: string;
  author_id?: string;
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
