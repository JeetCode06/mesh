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
  /** The terms version they agreed to; null until they agree. */
  terms_version?: string | null;
  terms_accepted_at?: string | null;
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
  settings?: ClubSettings;
  /** Present in lists that span colleges. */
  college?: CollegeRef | null;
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
  venue_room_id: string | null;
  is_online: boolean;
  /** Only present for organisers, and for registrants close to the start. */
  meeting_link: string | null;
  /** When registrants will see the meeting link (online events). */
  meeting_link_from?: string | null;
  contacts: EventContact[];
  visibility: EventVisibility;
  registration_form: FormQuestion[];
  requires_approval: boolean;
  /** True when the viewer is on the core team of the host or a co-host. */
  can_manage?: boolean;
  /** Clubs running the event with its host. */
  cohosts?: Array<{ id: string; name: string; logo_url: string | null }>;
  /** The fest this event is part of. */
  fest_id?: string | null;
  /** On the event page: the fest, if published (or the viewer organises). */
  fest?: { id: string; name: string; starts_on: string; ends_on: string } | null;
  /** Who can come; see EventAudience. */
  audience: EventAudience;
  /** With audience "colleges": the other colleges chosen. */
  audience_college_ids: string[];
  /** On the event page: the colleges that can come (empty means everyone). */
  audience_colleges?: Array<CollegeRef & { id: string; name: string }>;
  /** On the event page: whether the viewer may register (null signed out). */
  can_attend?: boolean | null;
  created_at: string;
}

export type EventVisibility = "public" | "members" | "link";

/** Its own college only, chosen colleges too, or every college on Mesh. */
export type EventAudience = "college" | "colleges" | "open";

export interface EventContact {
  name: string;
  role?: string;
  phone?: string;
  email?: string;
}

export type QuestionType = "short_text" | "long_text" | "single_choice" | "multiple_choice" | "file";

export interface FormQuestion {
  id: string;
  label: string;
  type: QuestionType;
  required: boolean;
  options?: string[];
  help?: string;
}

export type FormAnswers = Record<string, string | string[]>;

export interface VenueRoom {
  id: string;
  name: string;
  capacity: number | null;
}

export interface VenueBuilding {
  id: string;
  name: string;
  rooms: VenueRoom[];
}

export interface RoomClash {
  id: string;
  title: string;
  status: string;
  start_time: string;
  end_time: string;
  club_name: string | null;
}

export interface OrganiserRegistration {
  id: string;
  status: RegistrationStatus;
  registered_at: string;
  checked_in_at: string | null;
  reviewed_at: string | null;
  team_id: string | null;
  answers: FormAnswers;
  user: { id: string; name: string; email: string; roll_number: string | null; department: string | null } | null;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
}

export type RegistrationStatus =
  | "PENDING"
  | "AWAITING_APPROVAL"
  | "REJECTED"
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "ATTENDED"
  | "NO_SHOW"
  | "CANCELLED";

export interface Registration {
  id: string;
  status: RegistrationStatus;
  payment_method?: "FREE" | "RAZORPAY" | "UPI";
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

/** Which college something is at, as lists show it. */
export interface CollegeRef {
  id?: string;
  slug: string;
  short_name: string;
  name?: string;
  city?: string | null;
  state?: string | null;
}

export interface Club {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  college_id: string;
  /** Present in lists that span colleges. */
  college?: CollegeRef | null;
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
  can_manage_funds?: boolean;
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

export type RecruitmentStatus = "OPEN" | "CLOSED" | "RESULTS_ANNOUNCED";
export type ApplicationStatus = "PENDING" | "SHORTLISTED" | "ACCEPTED" | "REJECTED";

export interface RecruitmentPeriod {
  id: string;
  club_id: string;
  title: string;
  description: string | null;
  application_form: FormQuestion[];
  opens_at: string;
  closes_at: string;
  max_applicants: number | null;
  status: RecruitmentStatus;
  created_at: string;
}

export interface Application {
  id: string;
  application_period_id: string;
  user_id: string;
  answers: FormAnswers;
  status: ApplicationStatus;
  reviewer_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  applicant?: {
    id: string;
    name: string;
    email: string;
    avatar_url: string | null;
    department: string | null;
    batch_year: number | null;
    roll_number: string | null;
    programme: string | null;
  };
  period?: RecruitmentPeriod & { club?: Club };
}

export interface PollResults {
  pollId: string;
  question: string;
  options: Array<{ text: string; votes: number; percentage: number }>;
  total_votes: number;
  is_active: boolean;
}

export interface Poll {
  id: string;
  event_id: string;
  question: string;
  options: string[];
  is_active: boolean;
  created_at: string;
  results: PollResults;
}

export interface ActivePoll {
  id: string;
  question: string;
  options: string[];
  my_vote: number | null;
  results: PollResults | null;
}

export interface VolunteerAssignment {
  id: string;
  station_id: string;
  user_id: string;
  notes: string | null;
  confirmed: boolean;
  user: { id: string; name: string; avatar_url: string | null } | null;
}

export interface VolunteerStation {
  id: string;
  event_id: string;
  name: string;
  capacity: number;
  start_time: string;
  end_time: string;
  assignments: VolunteerAssignment[];
}

export interface MyShift extends VolunteerAssignment {
  station: { id: string; name: string; start_time: string; end_time: string };
}

export interface EventFeedbackSummary {
  count: number;
  avg_rating: number | null;
  distribution: number[];
  feedbacks: Array<{ id: string; rating: number; comment: string | null; created_at: string }>;
}

export interface MyFeedback {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface TeamView {
  id: string;
  name: string;
  event_id: string;
  is_captain: boolean;
  members: Array<{
    id: string;
    user_id: string;
    status: "PENDING" | "ACCEPTED";
    is_captain: boolean;
    name: string | null;
    avatar_url: string | null;
  }>;
}

export interface TeamInvite {
  invite_id: string;
  team: { id: string; name: string; event_id: string; event_title: string | null };
  invited_by: string;
}

export interface WaitlistPosition {
  id: string;
  position: number;
  total_ahead: number;
}

export interface WaitlistEntry {
  id: string;
  position: number;
  joined_at: string;
  user: { id: string; name: string; email: string; roll_number: string | null } | null;
}

export type PaperworkStatus = "not_started" | "letter_ready" | "submitted" | "signed" | "rejected";

export interface KitItem {
  title: string;
  signer: string;
  mandatory: boolean;
  lead_days: number;
  letter?: string;
}

export interface PaperworkKit {
  id: string;
  name: string;
  description: string | null;
  items: KitItem[];
  is_shared?: boolean;
}

export interface PaperworkItem {
  id: string;
  event_id: string;
  title: string;
  signer: string;
  mandatory: boolean;
  status: PaperworkStatus;
  due_at: string | null;
  has_letter: boolean;
  letter_template: string | null;
  signed_scan_url: string | null;
  notes: string | null;
  signed_at: string | null;
  position: number;
  assignee: { id: string; name: string; avatar_url: string | null } | null;
}

export interface PaperworkSummary {
  total: number;
  signed: number;
  mandatory_total: number;
  mandatory_signed: number;
  overdue: number;
}

export interface EventPaperwork {
  can_manage: boolean;
  summary: PaperworkSummary;
  items: PaperworkItem[];
}

export interface UpiPayment {
  method: "UPI" | "RAZORPAY" | "FREE";
  status: RegistrationStatus;
  amount?: number;
  payee?: string;
  upi_id?: string | null;
  ref?: string | null;
  upi_link?: string | null;
  qr?: string | null;
  utr?: string | null;
  utr_submitted_at?: string | null;
  note?: string | null;
  hold_until?: string | null;
}

export interface FundsSummary {
  funds_enabled: boolean;
  upi_id: string | null;
  income_paise: number;
  expense_paise: number;
  balance_paise: number;
  payments_to_check: number;
  payments_waiting: number;
  reimbursements_open: number;
}

export interface PaymentToCheck {
  id: string;
  event: { id: string; title: string; start_time: string };
  user: { id: string; name: string; email: string; roll_number: string | null } | null;
  amount_paise: number;
  ref: string | null;
  utr: string | null;
  utr_submitted_at: string | null;
  note: string | null;
  registered_at: string;
}

export type MoneyKind = "income" | "expense";

export interface LedgerRow {
  id: string;
  kind: MoneyKind;
  category: string;
  amount_paise: number;
  description: string;
  occurred_on: string;
  receipt_url: string | null;
  source: "manual" | "registration" | "reimbursement";
  event: { id: string; title: string } | null;
  created_by: { id: string; name: string } | null;
  created_at: string;
}

export type ClaimStatus = "pending" | "approved" | "rejected" | "paid";

export interface ExpenseClaim {
  id: string;
  amount_paise: number;
  category: string;
  description: string;
  receipt_url: string | null;
  status: ClaimStatus;
  decision_note: string | null;
  decided_at: string | null;
  paid_at: string | null;
  created_at: string;
  event: { id: string; title: string } | null;
  requester: { id: string; name: string } | null;
}

export interface BudgetView {
  can_edit: boolean;
  lines: Array<{ id: string; kind: MoneyKind; category: string; note: string | null; planned_paise: number; actual_paise: number }>;
  unplanned: Array<{ kind: MoneyKind; category: string; actual_paise: number }>;
  totals: { planned_income: number; planned_expense: number; actual_income: number; actual_expense: number };
}

export interface CalendarEvent {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  venue: string | null;
  venue_room_id: string | null;
  is_online: boolean;
  visibility: EventVisibility;
  club: { id: string; name: string };
  college: CollegeRef | null;
  category: { id: string; name: string } | null;
}

export interface CohostView {
  can_invite: boolean;
  cohosts: Array<{
    club: { id: string; name: string; logo_url: string | null };
    status: "invited" | "accepted";
    /** The viewer is on this club's core team. */
    mine: boolean;
  }>;
}

export type TemplateKind = "form" | "paperwork_kit" | "certificate" | "event_format";

/** An event's reusable shape: everything except its title, time and place. */
export interface EventFormat {
  duration_minutes?: number;
  description?: string | null;
  capacity?: number;
  price?: number;
  is_online?: boolean;
  visibility?: EventVisibility;
  requires_approval?: boolean;
  allow_teams?: boolean;
  max_team_size?: number;
  registration_form?: FormQuestion[];
  category_id?: string | null;
}

export interface LibraryTemplate {
  id: string;
  kind: TemplateKind;
  name: string;
  description: string | null;
  club: { id: string; name: string } | null;
  created_at: string;
  summary: string;
  preview_url: string | null;
  used_by_clubs: number;
  /** Only when fetched one at a time. */
  content?: {
    questions?: FormQuestion[];
    items?: KitItem[];
    fields?: unknown[];
    width?: number;
    height?: number;
  } & EventFormat;
}
