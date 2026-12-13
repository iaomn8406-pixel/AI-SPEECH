export type UserRole = 'parent' | 'specialist' | 'admin';

export type SpecializationSlug = 
  | 'speech-language' 
  | 'articulation' 
  | 'dyslexia-reading' 
  | 'social-communication' 
  | 'behavioral-emotional';

export type ActivityType = 
  | 'listen_repeat'
  | 'identify_image'
  | 'choose_correct'
  | 'match_word'
  | 'complete_sentence'
  | 'storytelling'
  | 'picture_description'
  | 'pronunciation_practice'
  | 'interactive_question'
  | 'social_scenario'
  | 'phonemic_awareness';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
}

export interface Child {
  id: string;
  parent_id: string;
  name: string;
  avatar: string;
  date_of_birth: string;
  gender: 'male' | 'female';
  primary_language: string;
  dialect: string;
  primary_issue: string;
  additional_issues: string[];
  description: string;
  speech_level: number; // 1 to 5
  comprehension_level: number; // 1 to 5
  communication_level: number; // 1 to 5
  pronunciation_level: number; // 1 to 5
  reading_level: number; // 1 to 5
  writing_level: number; // 1 to 5
  social_level: number; // 1 to 5
  parent_notes?: string;
  specialist_notes?: string;
  specialist_id?: string;
  specialist_name?: string;
  specialist_code?: string;
  registration_mode?: 'independent' | 'specialist_linked';
  is_demo?: boolean;
  created_at: string;
  updated_at: string;
}

export interface RegisteredAccount {
  id: string;
  email: string;
  name?: string;
  full_name: string;
  role: UserRole;
  registration_type?: 'independent' | 'with_specialist';
  linked_specialist_id?: string;
  linked_specialist_code?: string;
  linked_specialist_name?: string;
  promo_code?: string;
  specialization?: string;
  bio?: string;
  clinic_name?: string;
  followers_count?: number;
  last_active_at: string;
  last_seen?: string;
  is_online?: boolean;
  created_at: string;
  journey_summary?: string;
  journey_stage?: string;
  child_name?: string;
  children_count?: number;
  assigned_children_count?: number;
  sessions_completed_count?: number;
  sessions_count?: number;
  improvement_rate?: number;
}

export interface VideoCategory {
  id: string;
  name_ar: string;
  title_ar?: string;
  description_ar?: string;
  icon?: string;
  created_by_specialist_id?: string;
}

export interface EducationalVideo {
  id: string;
  title?: string;
  title_ar: string;
  description?: string;
  description_ar: string;
  category_id: string;
  category_name_ar?: string;
  specialist_id: string;
  specialist_name: string;
  specialist_title: string;
  video_url: string;
  storage_path?: string | null;
  visibility?: 'public' | 'followers';
  is_hidden?: boolean;
  approval_status?: string;
  thumbnail_url?: string;
  thumbnail_emoji?: string;
  duration_label?: string;
  duration?: string;
  target_audience?: string;
  views_count: number;
  likes_count: number;
  created_at: string;
}

export interface SpecialistPost {
  id: string;
  specialist_id: string;
  specialist_name: string;
  specialist_title: string;
  specialist_avatar?: string;
  content?: string;
  content_ar: string;
  tag_ar: string;
  tags?: string[];
  visibility?: 'public' | 'followers';
  is_hidden?: boolean;
  likes_count: number;
  created_at: string;
}

export interface LearningSpecialization {
  id: string;
  slug: SpecializationSlug;
  title_ar: string;
  title_en: string;
  description_ar: string;
  description_en: string;
  icon: string;
  color: string;
  paths_count?: number;
  display_order: number;
}

export interface LearningPath {
  id: string;
  specialization_id: string;
  specialization_slug: SpecializationSlug;
  slug: string;
  title_ar: string;
  title_en: string;
  description_ar: string;
  description_en: string;
  target_age_min: number;
  target_age_max: number;
  level: DifficultyLevel;
  display_order: number;
  stages_count?: number;
}

export interface LearningStage {
  id: string;
  path_id: string;
  stage_number: number;
  title_ar: string;
  title_en: string;
  description_ar: string;
  description_en: string;
  goals_ar: string[];
  sessions_count?: number;
}

export interface SessionActivity {
  id: string;
  session_id: string;
  order_number: number;
  type: ActivityType;
  title_ar: string;
  instruction_ar: string;
  prompt_content: string; // The word, letter, question, or scenario
  visual_cue?: string; // إيموجي
  image_url?: string; // صورة توضيحية مولدة بالـ AI
  image_prompt?: string; // وصف الصورة (لتوليدها لاحقاً)
  audio_sample_url?: string; // Sample speech audio or text to synthesize
  expected_speech_target?: string; // Exact word or phrase for pronunciation comparison
  options?: Array<{
    id: string;
    text_ar: string;
    image_url?: string;
    is_correct: boolean;
  }>;
  hint_ar?: string;
  success_feedback_ar: string;
  encouragement_feedback_ar: string;
}

export interface Session {
  id: string;
  stage_id: string;
  specialization_slug: SpecializationSlug;
  title_ar: string;
  title_en: string;
  description_ar: string;
  description_en: string;
  duration_minutes: number;
  difficulty: DifficultyLevel;
  target_age_range: string;
  target_skills_ar: string[];
  prerequisites_ar?: string[];
  order_number: number;
  activities: SessionActivity[];
  is_published: boolean;
  is_generated?: boolean;
  /** للجلسات المعمولة بالـ AI: مين يشوفها (من جدول custom_sessions) */
  audience?: SessionAudience[];
  owner_id?: string;
  is_shared?: boolean;
}

/** الأدمن: students/specialists — الأخصائي: my_students/followers/subscribers */
export type SessionAudience = 'students' | 'specialists' | 'my_students' | 'followers' | 'subscribers';

export interface SessionResult {
  id: string;
  child_id: string;
  session_id: string;
  session_title_ar: string;
  completed_at: string;
  score: number;
  max_score: number;
  accuracy_percentage: number;
  attempts_count: number;
  duration_seconds: number;
  skills_practiced: string[];
  notes?: string;
  ai_summary?: string;
  pronunciation_accuracy?: number;
}

export interface ChildGoal {
  id: string;
  child_id: string;
  title_ar: string;
  category: string;
  target_date?: string;
  status: 'pending' | 'in_progress' | 'completed';
  progress_percentage: number;
  approved_by_specialist: boolean;
  created_at: string;
}

export interface AIProviderConfig {
  id: string;
  name: string;
  provider_type: 'gemini' | 'openai' | 'anthropic' | 'custom';
  is_active: boolean;
  has_api_key: boolean;
  masked_key?: string;
  base_url?: string;
  is_default: boolean;
  models: AIModelInfo[];
}

export interface AIModelInfo {
  id: string;
  name: string;
  provider: 'gemini' | 'openai' | 'anthropic' | 'custom';
  capabilities: {
    text: boolean;
    speech_to_text: boolean;
    text_to_speech: boolean;
    realtime_voice: boolean;
    image_generation: boolean;
    image_understanding: boolean;
  };
  context_window?: number;
  cost_per_million_input?: number;
  cost_per_million_output?: number;
  is_recommended?: boolean;
  recommendation_reason?: string;
}

export type TaskType = 
  | 'main_agent'
  | 'text_chat'
  | 'speech_recognition'
  | 'text_to_speech'
  | 'realtime_voice'
  | 'image_generation'
  | 'image_understanding'
  | 'embeddings';

export interface TaskModelMapping {
  task_type: TaskType;
  title_ar: string;
  description_ar: string;
  selected_provider: string;
  selected_model: string;
  use_main_key: boolean;
  custom_key_id?: string;
}

export interface ConsultationMessage {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  media_url?: string;
  suggested_action?: {
    type: 'view_session' | 'create_plan' | 'view_child' | 'retry';
    label_ar: string;
    target_id?: string;
    payload?: Record<string, unknown>;
  };
}

export interface ChildMemoryItem {
  id: string;
  child_id: string;
  memory_type: 'profile' | 'assessment' | 'plan' | 'session' | 'progress';
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
  importance: number;
}

// ======================= Platform (Supabase) types =======================

export interface AppProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string | null;
  avatar_url?: string | null;
  specialization?: string | null;
  clinic_name?: string | null;
  bio?: string | null;
  promo_code?: string | null;
  is_verified: boolean;
  is_suspended: boolean;
  linked_specialist_id?: string | null;
  last_seen_at?: string | null;
  notify_email?: boolean;
  notify_whatsapp?: boolean;
  created_at: string;
}

export interface SpecialistDirectoryEntry {
  id: string;
  full_name: string;
  specialization: string | null;
  clinic_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  promo_code: string | null;
  is_verified: boolean;
  followers_count: number;
  children_count: number;
  videos_count: number;
  avg_rating: number | null;
  reviews_count: number;
  has_booking: boolean;
  min_price: number | null;
}

export type Audience = 'parent' | 'specialist';

export interface PlatformFeature {
  key: string;
  audience: Audience;
  name_ar: string;
  description_ar: string;
  icon: string;
  is_ai: boolean;
  limit_label: string | null;
  is_enabled: boolean;
  sort_order: number;
}

export interface Plan {
  id: string;
  audience: Audience;
  name_ar: string;
  description_ar: string;
  price_monthly_usd: number;
  price_yearly_usd: number;
  is_default: boolean;
  is_highlighted: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface PlanFeature {
  plan_id: string;
  feature_key: string;
  included: boolean;
  limit_value: number | null;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: 'pending' | 'active' | 'rejected' | 'cancelled' | 'expired';
  billing_cycle: 'monthly' | 'yearly';
  currency: 'EGP' | 'USD';
  amount: number;
  payment_method: string | null;
  payment_reference: string | null;
  admin_note: string | null;
  starts_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface Entitlement {
  allowed: boolean;
  limit: number | null;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface PlatformSettings {
  usd_egp_rate: number;
  default_currency: 'EGP' | 'USD';
  payment_instructions: string;
  ai_provider: string;
  ai_model: string;
  yearly_discount_note: string;
  referral_reward_percent?: number;
  videos_require_approval?: boolean;
  /** إظهار/إخفاء صفحات الموقع (books, videos, …) */
  page_visibility?: Record<string, boolean>;
  /** أرقام التحويل اليدوي ونوع كل رقم */
  manual_pay_numbers?: ManualPayNumber[];
  /** رقم واتساب الإدارة لاستلام إيصالات التحويل */
  admin_whatsapp?: string;
  /** السوشيال ميديا وواتساب والاتصال (اللي فاضي مابيظهرش) */
  contact?: import('@/lib/site/contact').ContactSettings;
  /** ركن البطل: مهمة اليوم والنجوم والألعاب والمراية... */
  student_features?: import('@/lib/practice/settings').StudentFeatures;
  /** التقرير الأسبوعي، التذكير، العيلة، فحص الأخصائي */
  parent_features?: import('@/lib/parent/settings').ParentFeatures;
}

export interface ManualPayNumber {
  number: string;
  methods: string[];
}

// ======================= المرحلة 2 =======================
export interface PlanWeek {
  week: number;
  focus: string;
  goal: string;
  daily_activities: string[];
  session_ids: string[];
}

export interface ChildPlan {
  id: string;
  child_id: string;
  summary: string;
  plan: {
    strengths: string[];
    needs: string[];
    red_flags: string[];
    parent_tips: string[];
    levels: Record<string, number>;
    weeks: PlanWeek[];
    /** أقسام الفيديوهات اللي تناسب الطفل (من تحديد المستوى) */
    focus_categories?: string[];
    specializations?: SpecializationSlug[];
    mode?: 'ai' | 'basic';
  };
  progress: Record<string, boolean>;
  is_active: boolean;
  created_at: string;
}

export interface SessionNote {
  id: string;
  child_id: string;
  specialist_id: string;
  transcript: string;
  report: {
    summary?: string;
    activities_done?: string[];
    observations?: string[];
    progress?: string;
    challenges?: string[];
    home_tasks?: string[];
    next_session?: string;
    parent_message?: string;
    suggested_goals?: string[];
  };
  shared_with_parent: boolean;
  created_at: string;
}

export interface HomeworkItem {
  id: string;
  type: 'say' | 'find' | 'do';
  instruction: string;
  target_word: string;
  image_prompt: string;
  image_url: string | null;
  done: boolean;
}

export interface Homework {
  id: string;
  child_id: string;
  title: string;
  items: HomeworkItem[];
  status: 'assigned' | 'done';
  due_date: string | null;
  created_at: string;
  completed_at: string | null;
}

// ======================= المرحلة 3 =======================
export interface Availability {
  id: string;
  specialist_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
  price_egp: number;
  is_active: boolean;
}

export interface Booking {
  id: string;
  specialist_id: string;
  parent_id: string;
  child_id: string | null;
  starts_at: string;
  ends_at: string;
  price_egp: number;
  commission_egp: number;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rejected';
  payment_method: string | null;
  payment_reference: string | null;
  payout_status: 'unpaid' | 'paid';
  room_key: string;
  notes: string | null;
  created_at: string;
  specialist_name: string;
  parent_name: string;
  child_name: string | null;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface Conversation {
  other_id: string;
  other_name: string;
  other_role: UserRole;
  last_body: string;
  last_at: string;
  unread: number;
}

export interface Review {
  id: string;
  specialist_id: string;
  parent_id: string;
  author_name: string;
  rating: number;
  comment: string | null;
  reply: string | null;
  is_hidden: boolean;
  created_at: string;
}

export interface Course {
  id: string;
  specialist_id: string;
  author_name: string;
  title: string;
  description: string;
  price_egp: number;
  cover_emoji: string;
  is_published: boolean;
  is_hidden: boolean;
  created_at: string;
}

export interface CourseLesson {
  id: string;
  course_id: string;
  title: string;
  description: string;
  video_url: string;
  sort_order: number;
  is_free_preview: boolean;
}

export interface Enrollment {
  id: string;
  course_id: string;
  user_id: string;
  status: 'pending' | 'active' | 'rejected' | 'cancelled';
  amount: number;
  commission_egp: number;
  payment_method: string | null;
  payment_reference: string | null;
  created_at: string;
  course_title: string;
  user_name: string;
  specialist_id: string;
}

// ======================= المرحلة 7: الكتب =======================
export type BookAudience = 'everyone' | SessionAudience;

export interface BookPage {
  text: string;
  image_prompt?: string;
  image_url?: string;
}

export interface Book {
  id: string;
  created_by: string;
  title: string;
  description: string;
  category?: string | null;
  age_range?: string | null;
  cover_url?: string | null;
  /** وصف ثابت للشخصيات والأسلوب بالإنجليزي عشان كل الصور تطلع متناسقة */
  art_style?: string;
  cover_prompt?: string;
  pages: BookPage[];
  audience: BookAudience[];
  is_published: boolean;
  created_at: string;
  updated_at?: string;
}
