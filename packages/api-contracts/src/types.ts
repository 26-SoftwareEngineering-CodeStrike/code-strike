import type {
  ApplicationStatus,
  CompetitionDeadlineStatus,
  MembershipStatus,
  RecruitmentPublicationStatus,
  RecruitmentSwitch,
  TeamLifecycle,
} from './enums'

export interface HealthResponse {
  status: 'ok'
  service: string
  api_version: 'v1'
}

export interface CompetitionSummary {
  id: string
  title: string
  category: string
  registrationDeadline: string
  deadlineStatus: CompetitionDeadlineStatus
  eligibilitySummary: string
  coverTone: 'Cobalt' | 'Amber' | 'Forest'
}

export interface CompetitionDetail extends CompetitionSummary {
  description: string
  eligibility: string
  maximumTeamSize: number
  officialSourceUrl: string
  community: {
    discussionCount: number
    resourceCount: number
    publishedRecruitmentCount: number
  }
}

export type SkillMatchStatus = 'Matched' | 'NotMatched'
export type RecruitmentAvailability =
  | 'Open'
  | 'Full'
  | 'ManuallyClosed'
  | 'RegistrationClosed'
  | 'Delisted'

export interface RecruitmentSummary extends TeamStateSummary {
  competitionId: string
  captainUsername: string
  summary: string
  requiredSkills: string[]
  matchStatus: SkillMatchStatus
  availability: RecruitmentAvailability
  isPubliclyListed: boolean
}

export interface RecruitmentRevisionDraft {
  teamName: string
  summary: string
  capacity: number
  requiredSkills: string[]
}

export interface RecruitmentDetail extends RecruitmentSummary {
  competitionTitle: string
  competitionDeadline: string
  revisionDraft?: RecruitmentRevisionDraft
}

export interface ApplicationSummary {
  id: string
  competitionId: string
  teamName: string
  status: ApplicationStatus
  reason?: string
}

export type PrototypeActorRole =
  | 'Visitor'
  | 'Student'
  | 'CurrentCaptain'
  | 'FormerCaptain'
  | 'Admin'

export interface PrototypeActor {
  id: string
  label: string
  role: PrototypeActorRole
  studentId?: string
  captainTeamId?: string
}

export interface ApplicationHistoryItem extends ApplicationSummary {
  teamId: string
  competitionTitle: string
  submittedDate: string
  updatedDate: string
  isCurrentMembership: boolean
  canWithdraw: boolean
  canReapply: boolean
}

/** Sanitized pre-admission DTO. These are the only applicant profile fields it can carry. */
export interface PendingApplicantProfile {
  name: string
  college: string
  sex: string
  skillTags: string[]
  briefCv: string
}

export interface CaptainPendingApplication {
  id: string
  competitionId: string
  teamId: string
  teamName: string
  submittedDate: string
  matchStatus: SkillMatchStatus
  applicant: PendingApplicantProfile
}

/** Separate post-admission DTO; never used by the Pending review queue. */
export interface ActiveMemberContact {
  membershipId: string
  memberName: string
  wechatId?: string
  qqId?: string
}

export interface CreateTeamInput {
  competitionId: string
  name: string
  summary: string
  capacity: number
  requiredSkills: string[]
  submitRecruitment: boolean
}

export interface RecruitmentSettings {
  teamName: string
  summary: string
  capacity: number
  requiredSkills: string[]
}

export interface RecruitmentModerationHistoryItem {
  revisionId: string
  decision: 'Approved' | 'Rejected'
  settings: RecruitmentSettings
}

export interface RecruitmentManagementView {
  teamId: string
  competitionId: string
  competitionTitle: string
  competitionMaximumTeamSize: number
  memberCount: number
  lifecycle: TeamLifecycle
  publication: RecruitmentPublicationStatus
  recruitmentSwitch: RecruitmentSwitch
  effective: RecruitmentSettings
  draft?: RecruitmentSettings
  draftRevisionId?: string
  reviewHistory: RecruitmentModerationHistoryItem[]
  canModerateInPrototype: boolean
}

export interface MyTeamItem extends TeamStateSummary {
  competitionId: string
  competitionTitle: string
  membershipId: string
  membershipStatus: MembershipStatus
  membershipRole: 'Captain' | 'Member'
  captainUsername: string
  canManageRecruitment: boolean
  canReviewApplications: boolean
  canManageMembers: boolean
  canLeave: boolean
}

export interface MyTeamsView {
  current: MyTeamItem[]
  history: MyTeamItem[]
}

export interface TeamMemberView {
  membershipId: string
  username: string
  role: 'Captain' | 'Member'
  status: MembershipStatus
}

export interface TeamOperationsView {
  team: MyTeamItem
  members: TeamMemberView[]
  contacts?: ActiveMemberContact[]
}

export type PlannerItemType = 'Course' | 'TimedPlan' | 'Todo'
export type PlannerViewMode = 'Day' | 'Week'

export interface SchoolPeriod {
  period: number
  startTime: string
  endTime: string
}

/**
 * The timetable the server is configured with, plus the teaching week of the
 * requested date. The client reads this instead of assuming a number of
 * periods, so it can only offer what the server accepts.
 */
export interface PlannerTimetable {
  semesterStartDate: string
  weekOneMonday: string
  currentTeachingWeek?: number
  periods: SchoolPeriod[]
  date?: string
  startWeek?: number
  weekday?: number
}

export interface PlannerOccurrence {
  id: string
  batchId: string
  type: PlannerItemType
  title: string
  actualDate: string
  startTime?: string
  endTime?: string
  startWeek?: number
  weekday?: number
  startPeriod?: number
  endPeriod?: number
  room?: string
  description?: string
  deadline?: string
  completed: boolean
  occurrenceNumber: number
  occurrenceCount: number
}

export interface PlannerView {
  mode: PlannerViewMode
  selectedDate: string
  rangeStart: string
  rangeEnd: string
  occurrences: PlannerOccurrence[]
}

export interface CreateCourseInput {
  name: string
  actualStartWeek: string
  startWeek?: number
  weekday: number
  startPeriod: number
  endPeriod: number
  room?: string
  repeatCount: number
}

export interface CreatePlannerItemInput {
  type: 'TimedPlan' | 'Todo'
  title: string
  description?: string
  assignedDate: string
  startTime?: string
  endTime?: string
  deadline?: string
  repeatCount: number
}

export interface UpdateOccurrenceInput {
  title: string
  actualDate: string
  startTime?: string
  endTime?: string
  startWeek?: number
  weekday?: number
  startPeriod?: number
  endPeriod?: number
  room?: string
  description?: string
  deadline?: string
  clearDeadline?: boolean
}

export interface CourseCreationResult {
  createdCount: number
  skippedDuplicateCount: number
  occurrences: PlannerOccurrence[]
}

export interface MockCommandResult<T = undefined> {
  ok: boolean
  code: string
  message: string
  data?: T
}

export interface TeamStateSummary {
  id: string
  name: string
  memberCount: number
  capacity: number
  lifecycle: TeamLifecycle
  publication: RecruitmentPublicationStatus
  recruitmentSwitch: RecruitmentSwitch
}

export interface MembershipSummary {
  id: string
  teamId: string
  status: MembershipStatus
  role: 'Captain' | 'Member'
}

export interface ApiErrorPayload {
  code: string
  message: string
  details?: Record<string, unknown>
  requestId?: string
}

export interface DashboardData {
  competitionCount: number
  pendingApplicationCount: number
  activeTeamCount: number
  moderationCount: number
  competitions: CompetitionSummary[]
}

