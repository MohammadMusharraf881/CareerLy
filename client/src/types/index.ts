export type ProvenanceSource = 'extracted' | 'confirmed' | 'manual';

export type CareerStage =
  | 'student_fresher'
  | 'entry_level'
  | 'working_professional'
  | 'experienced_professional'
  | 'career_switcher';

export const CAREER_STAGE_LABELS: Record<CareerStage, string> = {
  student_fresher: 'College Student / Fresh Graduate',
  entry_level: 'Entry-Level Job Seeker',
  working_professional: 'Working Professional',
  experienced_professional: 'Experienced Professional',
  career_switcher: 'Career Switcher',
};

export interface User {
  id: string;
  fullName: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalInfo {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface ProfessionalSummary {
  summary: string;
  careerObjective: string;
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface EducationRecord {
  id: string;
  institution: string;
  degree: string;
  specialization: string;
  startYear: string;
  graduationYear: string;
  grade: string;
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface WorkExperienceRecord {
  id: string;
  company: string;
  jobTitle: string;
  employmentType: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  responsibilities: string[];
  achievements: string[];
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface SkillsData {
  technical: string[];
  languages: string[];
  frameworks: string[];
  databases: string[];
  analyticalTools: string[];
  soft: string[];
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface ProjectRecord {
  id: string;
  title: string;
  description: string;
  technologies: string[];
  url: string;
  contributions: string[];
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface CertificationRecord {
  id: string;
  name: string;
  issuer: string;
  issueDate: string;
  credentialUrl: string;
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface AchievementRecord {
  id: string;
  title: string;
  category: 'award' | 'achievement' | 'publication' | 'extracurricular';
  description: string;
  source?: ProvenanceSource;
  needsReview?: boolean;
}

export interface CareerProfileData {
  careerStage: CareerStage;
  personalInfo: PersonalInfo;
  professionalSummary: ProfessionalSummary;
  education: EducationRecord[];
  workExperience: WorkExperienceRecord[];
  skills: SkillsData;
  projects: ProjectRecord[];
  certifications: CertificationRecord[];
  achievements: AchievementRecord[];
}

export type ResumeProcessingStatus =
  | 'uploaded'
  | 'processing'
  | 'extraction_successful'
  | 'review_required'
  | 'profile_saved'
  | 'processing_failed';

export interface ResumeMetadata {
  id: string;
  userId: string;
  originalFilename: string;
  fileSize: number;
  mimeType: string;
  uploadDate: string;
  processingStatus: ResumeProcessingStatus;
  errorMessage: string | null;
  isActive: boolean;
}

export interface ProfileCompletionSection {
  key: string;
  label: string;
  completed: boolean;
  weight: number;
  earned: number;
  required: boolean;
  recommendation: string | null;
}

export interface ProfileCompletionResult {
  percentage: number;
  careerStage: CareerStage;
  sections: ProfileCompletionSection[];
  recommendations: string[];
}

export interface StoredCareerProfile extends CareerProfileData {
  userId: string;
  createdAt: string;
  updatedAt: string;
  completion: ProfileCompletionResult;
}

export interface DashboardData {
  user: User;
  completion: ProfileCompletionResult;
  lastProfileUpdate: string;
  activeResume: ResumeMetadata | null;
  nextStep: {
    title: string;
    description: string;
    actionLabel: string;
    actionPath: string;
  };
  notifications: Array<{
    id: string;
    message: string;
    type: 'info' | 'warning' | 'success';
    path: string;
  }>;
  isNewUser: boolean;
  intelligenceSummary?: {
    version: number;
    generatedAt: string;
    freshnessStatus: 'fresh' | 'stale';
    evidenceSummary: CareerSnapshot['evidenceSummary'];
    resumeIntelligence: CareerSnapshot['resumeIntelligence'];
    assessmentSignals: CareerSnapshot['assessmentSignals'];
    interviewSignals: CareerSnapshot['interviewSignals'];
    learningSignals?: CareerSnapshot['learningSignals'];
    targetJobsSummary?: CareerSnapshot['targetJobsSummary'];
    outcomeSignals: CareerSnapshot['outcomeSignals'];
    recommendedNextActions: SnapshotRecommendation[];
    roleReadiness: CareerSnapshot['roleReadiness'];
  };
}

// ==========================================
// Phase 2 Types
// ==========================================

export type JobStatus =
  | 'saved'
  | 'planning_to_apply'
  | 'preparing'
  | 'applied'
  | 'assessment'
  | 'interview'
  | 'interviewing'
  | 'offer'
  | 'offer_received'
  | 'rejected'
  | 'withdrawn';

export interface TargetJob {
  id: string;
  userId: string;
  title: string;
  company: string;
  location: string;
  description: string;
  extractedRequirements: {
    requiredSkills: string[];
    preferredSkills: string[];
    experienceLevel: string;
    keyResponsibilities: string[];
    domainKeywords: string[];
  };
  fitAnalysis: {
    fitScore: number;
    matchedSkills: string[];
    partialMatches?: string[];
    missingCriticalSkills: string[];
    missingOptionalSkills: string[];
    strengths: string[];
    recommendations: string[];
    classification?: MatchClassification;
    readinessGuidance?: ReadinessGuidance;
  };
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
}

export type SuggestionStatus = 'pending' | 'accepted' | 'rejected' | 'edited';

export interface ResumeSuggestion {
  id: string;
  section: 'summary' | 'experience' | 'projects' | 'skills' | 'keywords';
  targetId?: string;
  title: string;
  originalText: string;
  suggestedText: string;
  editedText?: string;
  reason: string;
  clarificationPrompt?: string;
  status: SuggestionStatus;
}

export interface ResumeChangeEntry {
  id: string;
  timestamp: string;
  action: string;
  section: string;
  detail: string;
}

export interface ResumeVersion {
  id: string;
  userId: string;
  targetJobId: string | null;
  targetJobTitle?: string;
  versionName: string;
  baseProfile: CareerProfileData;
  updatedProfile: CareerProfileData;
  suggestions: ResumeSuggestion[];
  missingKeywords: string[];
  weakBulletCount: number;
  sectionsNeedingWork: string[];
  changeHistory: ResumeChangeEntry[];
  createdAt: string;
  updatedAt: string;
}

export type SkillProficiency = 'not_started' | 'beginner' | 'intermediate' | 'good' | 'strong';

export interface RoadmapTask {
  id: string;
  title: string;
  type: 'revision' | 'exercise' | 'project' | 'interview_prep';
  skill: string;
  estimatedHours: number;
  resourceTip: string;
  completed: boolean;
  completedAt?: string;
}

export interface RoadmapWeek {
  weekNumber: number;
  theme: string;
  tasks: RoadmapTask[];
}

export interface SkillGapItem {
  skill: string;
  priority: 'critical' | 'optional';
  currentProficiency: SkillProficiency;
  hasInProfile: boolean;
  demonstratedInAssessments: boolean;
}

export interface LearningRoadmap {
  id: string;
  userId: string;
  targetJobId: string | null;
  title: string;
  targetDate: string;
  hoursPerWeek: number;
  skillGaps: SkillGapItem[];
  weeks: RoadmapWeek[];
  progressPercentage: number;
  createdAt: string;
  updatedAt: string;
}

export type InterviewCategory =
  | 'technical'
  | 'hr'
  | 'behavioral'
  | 'project'
  | 'role_specific'
  | 'experience'
  | 'company_specific';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export interface InterviewQuestion {
  id: string;
  userId: string;
  targetJobId: string | null;
  category: InterviewCategory;
  difficulty: DifficultyLevel;
  question: string;
  framework: string;
  sampleAnswer: string;
  evaluating: string;
  followUpQuestions: string[];
  sourceContext: string;
  bookmarked: boolean;
  createdAt: string;
}

export interface AnswerEvaluation {
  overallScore: number;
  criteria: {
    relevance: number;
    technicalCorrectness: number;
    clarity: number;
    structure: number;
    practicalExamples: number;
    completeness: number;
  };
  strengths: string[];
  missingPoints: string[];
  improvedAnswerSuggestion: string;
  starBreakdown?: {
    situation: boolean;
    task: boolean;
    action: boolean;
    result: boolean;
  };
  disclaimer: string;
}

export interface InterviewPracticeEntry {
  id: string;
  questionId: string;
  question: string;
  category: InterviewCategory;
  userAnswer: string;
  evaluation: AnswerEvaluation;
  createdAt: string;
}

export interface MockInterviewTurn {
  id: string;
  question: string;
  category: InterviewCategory;
  isFollowUp: boolean;
  userAnswer: string;
  evaluation: AnswerEvaluation | null;
  answeredAt?: string;
}

export interface MockInterviewSummary {
  averageScore: number;
  turnsCompleted: number;
  recurringWeaknesses: string[];
  strengths: string[];
  recommendedNextPractice: string[];
  disclaimer: string;
}

export interface MockInterviewSession {
  id: string;
  userId: string;
  targetJobId: string | null;
  roleTitle: string;
  categories: InterviewCategory[];
  timeLimitMinutes: number | null;
  turns: MockInterviewTurn[];
  summary: MockInterviewSummary | null;
  status: 'in_progress' | 'completed';
  createdAt: string;
  completedAt: string | null;
}

export type AssessmentCategory =
  | 'quantitative_aptitude'
  | 'logical_reasoning'
  | 'verbal_ability'
  | 'programming_fundamentals'
  | 'dsa'
  | 'oop'
  | 'sql_databases'
  | 'operating_systems'
  | 'computer_networks'
  | 'cs_fundamentals'
  | 'data_science_ml'
  | 'web_development'
  | 'role_specific';

export interface AssessmentQuestion {
  id: string;
  category: AssessmentCategory;
  topic: string;
  difficulty: DifficultyLevel;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AssessmentAttempt {
  id: string;
  userId: string;
  category: AssessmentCategory;
  difficulty: DifficultyLevel | 'mixed';
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  timeTakenSeconds: number;
  questions: AssessmentQuestion[];
  answers: number[];
  weakTopics: string[];
  recommendations: string[];
  createdAt: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

// ==========================================
// Phase 3 Types
// ==========================================

export type WorkArrangement = 'remote' | 'hybrid' | 'onsite';
export type EmploymentType = 'full_time' | 'part_time' | 'internship' | 'contract' | 'freelance';
export type ExperienceRange = 'internship' | 'fresher' | '0-1' | '1-3' | '3-5' | '5-10' | '10+';
export type FreshnessStatus = 'active' | 'unconfirmed' | 'expired';
export type MatchClassification =
  | 'strong_match'
  | 'potential_match'
  | 'stretch_opportunity'
  | 'low_relevance';
export type ReadinessGuidance =
  | 'apply_now'
  | 'improve_resume_first'
  | 'prepare_first'
  | 'consider_another';

export interface AdvancedJobMatch {
  classification: MatchClassification;
  recommendationCategory: string;
  score: number;
  matchedSkills: string[];
  partialMatches: string[];
  missingCriticalSkills: string[];
  missingOptionalSkills: string[];
  experienceSatisfied: boolean;
  educationSatisfied: boolean;
  whyItMatches: string[];
  whatToImprove: string[];
  readinessGuidance: ReadinessGuidance;
  readinessSummary: string;
  suggestedInterviewTopics: string[];
  suggestedResumeActions: string[];
}

export interface DiscoveredJob {
  id: string;
  externalId: string;
  sourceName: string;
  sourceType: 'public_api' | 'company_career_page' | 'user_submitted';
  sourceUrl: string;
  applyUrl: string;
  title: string;
  company: string;
  companyUrl: string;
  industry: string;
  location: string;
  city: string;
  state: string;
  country: string;
  workArrangement: WorkArrangement;
  employmentType: EmploymentType;
  experienceLevel: ExperienceRange;
  salaryMinLpa: number | null;
  salaryMaxLpa: number | null;
  salaryDisplay: string;
  educationRequirements: string;
  description: string;
  extractedRequirements: {
    requiredSkills: string[];
    preferredSkills: string[];
    experienceLevel: string;
    keyResponsibilities: string[];
    domainKeywords: string[];
    softSkills: string[];
    educationRequirements: string;
  };
  publishedAt: string | null;
  deadlineAt: string | null;
  lastCheckedAt: string;
  freshnessStatus: FreshnessStatus;
  verificationStatus: 'source_confirmed' | 'unverified_source';
  suspiciousFlags: string[];
  isFlagged: boolean;
  isSaved?: boolean;
  savedTargetJobId?: string | null;
  match?: AdvancedJobMatch;
}

export interface CompanyIntel {
  id: string;
  name: string;
  industry: string;
  website: string;
  careersUrl: string;
  location: string;
  overview: string;
  sourceName: string;
  sourceDate: string;
  openOpportunitiesCount: number;
  origin?: 'indian' | 'global_in_india' | 'discovered';
  category?: 'it_services' | 'product_startup' | 'global_tech_india' | 'consulting_finance' | 'other';
  headquarters?: string;
  indianLocations?: string[];
  isCurated?: boolean;
  isActivelyHiring?: boolean;
}

export interface JobPreferences {
  userId: string;
  targetRoles: string[];
  preferredIndustries: string[];
  preferredLocations: string[];
  minSalaryLpa: number | null;
  preferredArrangements: WorkArrangement[];
  preferredEmploymentTypes: EmploymentType[];
  noticePeriod: string;
  immediateJoiner: boolean;
  careerGoals: string;
  updatedAt: string;
}

export interface JobAlert {
  id: string;
  userId: string;
  name: string;
  criteria: {
    query?: string;
    roles?: string[];
    locations?: string[];
    skills?: string[];
    minSalaryLpa?: number | null;
  };
  frequency: 'instant' | 'daily' | 'weekly';
  inAppEnabled: boolean;
  emailEnabled: boolean;
  isActive: boolean;
  lastRunAt: string | null;
  createdAt: string;
}

export interface JobAlertNotification {
  id: string;
  alertId: string;
  jobId: string;
  jobTitle: string;
  company: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

// ==========================================
// Phase 6 Unified Career Intelligence Types
// ==========================================

export type SkillEvidenceType =
  | 'claimed'
  | 'project_evidenced'
  | 'assessed'
  | 'interview_observed'
  | 'learning_completed';

export type SkillVerificationLevel =
  | 'claimed_only'
  | 'practical_evidence'
  | 'assessment_verified'
  | 'assessment_needs_review'
  | 'interview_observed'
  | 'interview_needs_review'
  | 'learning_in_progress';

export interface SkillEvidenceRecord {
  id: string;
  userId: string;
  normalizedSkill: string;
  displayName: string;
  evidenceType: SkillEvidenceType;
  sourceModule: string;
  sourceRecordId: string;
  evidenceDetails: string;
  numericScore: number | null;
  verificationLevel: SkillVerificationLevel;
  observedAt: string;
  syncedAt: string;
}

export interface ConsolidatedSkillOverview {
  normalizedSkill: string;
  displayName: string;
  claimed: boolean;
  projectEvidenced: boolean;
  assessed: boolean;
  interviewObserved: boolean;
  learningCompleted: boolean;
  latestAssessmentAccuracy: number | null;
  needsReview: boolean;
  highestClassification:
    | 'assessed'
    | 'project_evidenced'
    | 'interview_observed'
    | 'learning_only'
    | 'claimed_only';
  evidenceCount: number;
  sources: Array<{
    evidenceType: SkillEvidenceType;
    sourceModule: string;
    sourceRecordId: string;
    evidenceDetails: string;
    numericScore: number | null;
    verificationLevel: SkillVerificationLevel;
    observedAt: string;
  }>;
}

export interface SnapshotRecommendation {
  key: string;
  priority: 'high' | 'medium' | 'preparation' | 'application' | 'revision';
  title: string;
  reason: string;
  supportingData: string;
  supportingEvidence: string[];
  sourceModule: string;
  path: string;
  cta: string;
}

export interface CareerSnapshot {
  userId: string;
  version: number;
  generatedAt: string;
  freshnessStatus: 'fresh' | 'stale';
  staleReason: string;
  lastError: string;
  profileSummary: {
    careerStage: CareerStage;
    completionPercentage: number;
    hasActiveResume: boolean;
    resumeFilename: string | null;
    resumeStatus: ResumeProcessingStatus | null;
    educationCount: number;
    workExperienceCount: number;
    projectCount: number;
    certificationCount: number;
  };
  resumeIntelligence: {
    versionsCount: number;
    latestVersionName: string | null;
    claimedSkillsCount: number;
    demonstratedSkillsCount: number;
    unverifiedClaimedSkills: string[];
  };
  skillsOverview: ConsolidatedSkillOverview[];
  evidenceSummary: {
    totalRecords: number;
    uniqueSkillsCount: number;
    claimedSkillsCount: number;
    projectEvidencedSkillsCount: number;
    assessedSkillsCount: number;
    interviewObservedSkillsCount: number;
    learningCompletedSkillsCount: number;
  };
  assessmentSignals: {
    totalAttempts: number;
    avgAccuracy: number | null;
    weakTopics: Array<{
      topic: string;
      normalizedSkill: string;
      latestAccuracy: number | null;
      lastAttemptAt: string;
    }>;
  };
  interviewSignals: {
    completedMockCount: number;
    avgMockScore: number | null;
    technicalKnowledgeAvg: number | null;
    communicationAvg: number | null;
    problemSolvingAvg: number | null;
    practicedQuestionCount: number;
    recurringWeaknesses: string[];
  };
  learningSignals: {
    roadmapsCount: number;
    totalRoadmapTasks: number;
    completedRoadmapTasks: number;
    avgRoadmapProgressPct: number;
    completedResourcesCount: number;
    skillsStatus: Array<{
      skill: string;
      normalizedSkill: string;
      status: 'not_started' | 'started' | 'completed' | 'assessed';
    }>;
  };
  targetJobsSummary: {
    preferredRoles: string[];
    totalTargetJobs: number;
    activeApplications: number;
    jobs: Array<{
      id: string;
      title: string;
      company: string;
      status: JobStatus;
      fitScore: number;
      classification: MatchClassification;
      matchedSkills: string[];
      partialMatches: string[];
      missingCriticalSkills: string[];
    }>;
    recurringMissingSkills: Array<{ skill: string; count: number }>;
    discoveredJobDemandTopSkills: Array<{ skill: string; count: number }>;
  };
  outcomeSignals: {
    submittedCount: number;
    interviewsCount: number;
    offersCount: number;
    rejectedCount: number;
    withdrawnCount: number;
    recordedOutcomesCount: number;
    rejectionNotesCount: number;
    interviewFeedbackCount: number;
    outcomeAdjustedInsights: string[];
    guardrailNote: string;
  };
  roleReadiness: Array<{
    targetRole: string;
    classification:
      | 'Developing'
      | 'Building Competence'
      | 'Demonstrating Readiness'
      | 'Strong Evidence of Alignment';
    evidencePoints: number;
    claimedMatched: string[];
    projectEvidenced: string[];
    assessedMatched: string[];
    interviewObserved: string[];
    learningOnlySkills: string[];
    missingSkills: string[];
    evidenceCitations: string[];
    gaps: string[];
    disclaimer: string;
  }>;
  recommendedNextActions: SnapshotRecommendation[];
}


