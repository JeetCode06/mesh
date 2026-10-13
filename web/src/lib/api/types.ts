// Every Mesh API response is wrapped by a global NestJS interceptor.
export interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  data: T;
  timestamp: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  is_verified: boolean;
  onboarding_completed: boolean;
  college_id: string | null;
  avatar_url: string | null;
  department: string | null;
  batch_year: number | null;
  roll_number: string | null;
  programme: string | null;
  show_phone?: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  college_id: string | null;
}

export interface EventClub {
  id: string;
  name: string;
  logo_url: string | null;
}

export interface EventCategory {
  id: string;
  name: string;
}

export interface Event {
  id: string;
  title: string;
  description: string | null;
  poster_url: string | null;
  start_time: string;
  end_time: string;
  venue: string | null;
  capacity: number | null;
  registered_count: number;
  price: number;
  allow_teams: boolean;
  max_team_size: number;
  status: "draft" | "published" | "cancelled" | "completed";
  deep_link_slug: string | null;
  club: EventClub;
  club_id: string;
  college_id: string;
  category: EventCategory | null;
  created_at: string;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
}

export type RegistrationStatus =
  | "PENDING"
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "ATTENDED"
  | "NO_SHOW"
  | "CANCELLED";

export interface Registration {
  id: string;
  status: RegistrationStatus;
  registered_at: string;
  event: {
    id: string;
    title: string;
    start_time: string;
    end_time: string;
    venue: string | null;
    price: number;
    poster_url: string | null;
    club: EventClub;
  };
}

export interface UPIInitiateResult {
  transaction_id: string;
  payment_link: string;
  order_id: string;
  amount: number;
  expires_at: string;
  status: "PENDING" | "CONFIRMED";
}

export interface UPIStatusResult {
  transaction_id: string;
  status: string;
  message: string;
  confirmed_at?: string;
}

export type ClubModule =
  | "recruitment"
  | "polls"
  | "volunteers"
  | "certificates"
  | "photos"
  | "funds"
  | "paperwork";

export interface ClubSettings {
  modules?: Partial<Record<ClubModule, boolean>>;
  tagline?: string;
  color?: string;
  banner_url?: string;
  links?: Array<{ label: string; url: string }>;
  upi_id?: string;
}

export interface Club {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  college_id: string;
  is_verified: boolean;
  settings: ClubSettings;
  created_at: string;
}

export type ClubRole = "member" | "volunteer" | "core" | "lead";

export interface ClubMember {
  id: string;
  user_id: string;
  role: ClubRole;
  position: string | null;
  joined_at: string;
  user: {
    id: string;
    name: string;
    avatar_url: string | null;
    roll_number: string | null;
    department: string | null;
  } | null;
}

export interface Announcement {
  id: string;
  title: string;
  body: string | null;
  club_id: string;
  posted_by: string;
  created_at: string;
  author?: { id: string; name: string } | null;
}

export type ConnectionState = "self" | "none" | "requested" | "incoming" | "connected";

export interface PersonSummary {
  id: string;
  name: string;
  avatar_url: string | null;
  department: string | null;
  programme: string | null;
  batch_year: number | null;
}

export interface PersonProfile extends PersonSummary {
  connection: ConnectionState;
  clubs: Array<{ id: string; name: string; role: ClubRole; position: string | null }>;
  contact: { email: string; phone: string | null } | null;
}

export interface ClubDetail extends Club {
  memberships?: Array<{
    id: string;
    user_id: string;
    role: string;
  }>;
}

export type DisputeStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ActivityCategory = "INSTITUTE" | "DEPARTMENT";

export interface PointDispute {
  id: string;
  user_id: string;
  activity_details: string;
  proof_url: string;
  claimed_activity_type: string;
  category: ActivityCategory;
  status: DisputeStatus;
  reviewer_note: string | null;
  semester: string | null;
  club_id: string | null;
  lead_verified: boolean | null;
  student?: { name: string; roll_number: string | null } | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityPointRule {
  id: string;
  activity_type: string;
  label: string;
  category: ActivityCategory;
  points: number;
  max_points: number | null;
  description: string | null;
}

export interface PointBreakdownItem {
  source: string;
  category: ActivityCategory;
  points: number;
  detail: string;
  confirmed: boolean;
}

export interface MyPointsResult {
  confirmed: {
    total: number;
    institute: number;
    department: number;
    minimums_met: { institute: boolean; department: boolean; total: boolean };
  };
  estimated: {
    total: number;
    institute: number;
    department: number;
    minimums_met: { institute: boolean; department: boolean; total: boolean };
  };
  institute_minimum: number;
  department_minimum: number;
  total_required: number;
  breakdown: PointBreakdownItem[];
}

export interface MembershipConfirmation {
  club: Club;
  role: string;
}
